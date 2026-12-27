// Cities to show when you zoom in: name, state, place on the map, people in thousands, county number.
// node build/cities.mjs <geonamescache cities15000.json> site/data/map.json site/data/cities.json   (GeoNames, CC BY 4.0)
import { readFileSync, writeFileSync } from 'node:fs'; import { geoAlbersUsa } from 'd3-geo'; import * as T from 'topojson-client';
const [,, src, mapFile, out] = process.argv, topo = JSON.parse(readFileSync(mapFile)), p = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const feats = T.feature(topo, topo.objects.counties).features.map((f, i) => { const ps = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, xs = ps.flat(2); return { i, s: f.properties.s, ps, x0: Math.min(...xs.map(q => q[0])), x1: Math.max(...xs.map(q => q[0])), y0: Math.min(...xs.map(q => q[1])), y1: Math.max(...xs.map(q => q[1])) }; });
const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const rows = [], skip = new Set(['Brooklyn', 'Queens', 'Manhattan', 'The Bronx', 'Bronx', 'Staten Island']);
for (const c of Object.values(JSON.parse(readFileSync(src)))) {
  if (c.countrycode !== 'US' || c.population < 15000 || skip.has(c.name)) continue;
  const q = p([c.longitude, c.latitude]); if (!q) continue; const [x, y] = q;
  let f = feats.find(f => f.s === c.admin1code && x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && f.ps.some(r => inside(r[0], x, y)));
  if (!f) f = feats.filter(f => f.s === c.admin1code).sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - x, (a.y0 + a.y1) / 2 - y) - Math.hypot((b.x0 + b.x1) / 2 - x, (b.y0 + b.y1) / 2 - y))[0];
  if (f) rows.push([c.name === 'New York City' ? 'New York' : c.name, +x.toFixed(2), +y.toFixed(2), Math.round(c.population / 1000), f.i]);
}
rows.sort((a, b) => b[3] - a[3]); writeFileSync(out, '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]'); console.log(rows.length, 'cities', rows.slice(0, 5));
