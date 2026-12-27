// ZIP code -> county. node build/zips.mjs <codes.json> site/data/map.json site/data/zips.json   (points from the npm package "zipcodes", BSD)
import { readFileSync, writeFileSync } from 'node:fs'; import { geoAlbersUsa } from 'd3-geo'; import * as T from 'topojson-client';
const [,, src, mapFile, out] = process.argv, topo = JSON.parse(readFileSync(mapFile)), p = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const feats = T.feature(topo, topo.objects.counties).features.map(f => { const ps = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, xs = ps.flat(2); return { id: f.id, s: f.properties.s, ps, x0: Math.min(...xs.map(q => q[0])), x1: Math.max(...xs.map(q => q[0])), y0: Math.min(...xs.map(q => q[1])), y1: Math.max(...xs.map(q => q[1])) }; });
const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const by = {}; let n = 0, near = 0;
for (const z of Object.values(JSON.parse(readFileSync(src)))) {
  if (!/^\d{5}$/.test(z.zip)) continue; const q = p([z.longitude, z.latitude]), own = feats.filter(f => f.s === z.state); if (!q || !own.length) continue; const [x, y] = q;
  let f = own.find(f => x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && f.ps.some(r => inside(r[0], x, y)));
  if (!f) { const far = f => Math.min(...f.ps.flatMap(r => r[0]).map(v => Math.hypot(v[0] - x, v[1] - y))); f = own.reduce((a, b) => (far(b) < far(a) ? b : a)); if (far(f) > 6) continue; near++; } // just off the coast
  (by[f.id] ||= []).push(z.zip); n++;
}
writeFileSync(out, JSON.stringify(Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.sort().join(' ')])))); console.log(n, 'zips', near, 'snapped');
