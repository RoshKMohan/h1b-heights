#!/usr/bin/env python3
"""Makes the town list for the search box, with populations so that the best known place comes first.

pip install geonamescache shapely
python build/places.py county-shapes.json national_place_by_county2020.txt site/data

Cities and populations: GeoNames (CC BY 4.0). Smaller places: US Census Bureau.
"""
import csv, json, pathlib, re, sys
import geonamescache, shapely
from shapely.geometry import shape

shapes, src, out = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3])
home = json.loads((out / "county-area.json").read_text())
feats = [f for f in json.load(open(shapes))["features"] if f["properties"]["GEOID"] in home]
tree, ids = shapely.STRtree([shape(f["geometry"]) for f in feats]), [f["properties"]["GEOID"] for f in feats]
state = {f["properties"]["GEOID"]: f["properties"]["STUSPS"] for f in feats}
rows, seen, moved = {}, set(), 0
for c in geonamescache.GeonamesCache(min_city_population=500).get_cities().values():
    if c["countrycode"] != "US" or c["admin1code"] not in state.values():
        continue
    p = shapely.Point(c["longitude"], c["latitude"])
    i = next((i for i in tree.query(p, "intersects") if state[ids[i]] == c["admin1code"]), None)
    if i is None:  # on the water's edge: take the nearest county of the same state
        i = next(iter(sorted((j for j in tree.query(p.buffer(0.4)) if state[ids[j]] == c["admin1code"]), key=lambda j: tree.geometries[j].distance(p))), None); moved += 1
        if i is None: continue
    k = c["name"], c["admin1code"]
    if c["population"] > rows.get(k, ("", -1))[1]: rows[k] = ids[i], c["population"]
    seen.add((k[0].lower(), k[1]))
END = r"( (city|town|village|borough|CDP|municipality|urban county|metropolitan government|consolidated government|unified government|city and borough|metro government))+$"
for r in csv.DictReader(open(src, encoding="utf-8", errors="replace"), delimiter="|"):
    f = r["STATEFP"] + r["COUNTYFP"]; n = re.sub(END, "", re.sub(r" \(.*\)$", "", r["PLACENAME"]))
    if f in home and (n.lower(), r["STATE"]) not in seen and (n, r["STATE"]) not in rows: rows[n, r["STATE"]] = f, 0
lines = sorted(f"{n}|{s}|{f}|{round(p / 100)}" for (n, s), (f, p) in rows.items())
(out / "places.json").write_text("[\n" + ",\n".join(json.dumps(l, ensure_ascii=False) for l in lines) + "\n]")
print(len(lines), "places,", moved, "moved to the nearest county,", (out / "places.json").stat().st_size // 1024, "KB")
