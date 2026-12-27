#!/usr/bin/env python3
"""Turns the Labor Department's wage files into the small files the page reads.

python build/wages.py <folder with ALC_Export.csv, Geography.csv, oes_soc_occs.csv, xwalk_plus.csv> site/data

Get the folder from https://flag.dol.gov/wage-data/wage-data-downloads (new files every July).
"""
import collections, csv, json, pathlib, sys, unicodedata

plain = lambda s: unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()
src, out = map(pathlib.Path, sys.argv[1:3])
rows = lambda name: csv.DictReader(open(src / name, encoding="latin-1"))

# Places: every county belongs to one wage area
shapes = json.loads((out / "map.json").read_text())["objects"]["counties"]["geometries"]
fips = {(g["properties"]["s"], plain(g["properties"]["n"])): g["id"] for g in shapes}
areas, county, lost = {}, {}, []
for r in rows("Geography.csv"):
    if r["StateAb"] in ("PR", "GU", "VI"):
        continue
    a = areas.setdefault(r["Area"], {"n": r["AreaName"], "c": []})
    key = (r["StateAb"], plain(r["CountyTownName"]))
    if key in fips:
        county[fips[key]] = r["Area"]
    else:
        lost.append((r["StateAb"], r["CountyTownName"]))
order = list(areas)
place = {a: i for i, a in enumerate(order)}
print("areas", len(order), "| counties placed", len(county), "of", len(shapes), "| names not on the map:", lost)
print("counties without a wage area:", [(g["properties"]["n"], g["properties"]["s"]) for g in shapes if g["id"] not in county])

# Wages: levels 2 and 3 are always evenly spaced between 1 and 4, so 1 and 4 are enough
wages, off, kinds = collections.defaultdict(lambda: [None] * len(order)), 0, collections.Counter()
half = lambda a, b, n, d: (2 * (a * d + (b - a) * n) + d) // (2 * d)  # a + (b - a) * n / d, halves up
for r in rows("ALC_Export.csv"):
    if r["Area"] not in place:
        continue
    if not r["Level1"] and not r["Average"]:
        kinds["blank", r["Label"]] += 1
        if r["Label"] == "High Wage":  # the release notes say: issue $115.00 an hour
            wages[r["SocCode"]][place[r["Area"]]] = (11500, 0)
        continue
    yearly, one = r["Label"] == "Annual Wage", not r["Level1"]
    num = lambda s: round(float(s) * (1 if yearly else 100))
    if one:
        v = (num(r["Average"]), 0)
        yearly = float(r["Average"]) > 1000
        if yearly: v = (round(float(r["Average"])), 0)
        kinds[r["Label"], "yearly" if yearly else "hourly"] += 1
    else:
        v = (num(r["Level1"]), num(r["Level4"]))
        off = max(off, abs(half(*v, 1, 3) - num(r["Level2"])), abs(half(*v, 2, 3) - num(r["Level3"])))
        wrong = (half(*v, 1, 3) != num(r["Level2"])) + (half(*v, 2, 3) != num(r["Level3"]))
        kinds["exact" if not wrong else "one unit off"] += 1
        if v[0] > v[1]: kinds["upside down"] += 1
        if v[0] == v[1]: kinds["flat"] += 1
    wages[r["SocCode"]][place[r["Area"]]] = (-1 if yearly else 1) * v[0], v[1]
print("largest error in levels 2 and 3:", off, "| kinds:", dict(kinds))
print("occupations", len(wages), "| with gaps:", sum(None in w for w in wages.values()))

groups = collections.defaultdict(dict)
for code, w in sorted(wages.items()):
    groups[code[:2]][code] = ";".join("" if v is None else f"{v[0]},{v[1]}" if v[1] else str(v[0]) for v in w)
for g, d in groups.items():
    (out / f"w{g}.json").write_text("{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v)}" for k, v in d.items()) + "\n}")

titles = {r["soccode"]: (r["Title"], r["Description"]) for r in rows("oes_soc_occs.csv")}
also = collections.defaultdict(set)
for r in rows("xwalk_plus.csv"):
    also[r["OES_SOCCODE"]].add(r["ONetTitle"]); also[r["TruncOnetCode"]].add(r["ONetTitle"])
jobs = [[c, titles.get(c, (c, ""))[0], titles.get(c, ("", ""))[1].split(". ")[0].rstrip(".") + ".", "|".join(sorted(also[c] - {titles.get(c, ("",))[0]}))] for c in sorted(wages)]
print("no title:", [j[0] for j in jobs if j[0] == j[1]])
dump = lambda rows: "[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]"
(out / "jobs.json").write_text(dump(jobs))
(out / "areas.json").write_text(dump([[a, areas[a]["n"]] for a in order]))
(out / "county-area.json").write_text(json.dumps({k: place[v] for k, v in sorted(county.items())}, separators=(",", ":")))
for f in sorted(out.iterdir()): print(f.name, f.stat().st_size // 1024, "KB", end="; ")
