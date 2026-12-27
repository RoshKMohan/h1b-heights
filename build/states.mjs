// Finds the best spot for each state's name. node build/states.mjs site/data/map.json site/data/states.json
import { readFileSync, writeFileSync } from 'node:fs';
import * as T from 'topojson-client'; import polylabel from 'polylabel';
const topo = JSON.parse(readFileSync(process.argv[2])), all = topo.objects.counties.geometries, by = {};
all.forEach((g, i) => (by[g.properties.s] ||= []).push([g, i]));
const area = r => { let a = 0; for (let k = 1; k < r.length; k++) a += r[k - 1][0] * r[k][1] - r[k][0] * r[k - 1][1]; return Math.abs(a / 2); };
const inside = (rs, x, y) => rs.reduce((c, r) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; }, false);
const out = Object.entries(by).map(([s, list]) => {
  const big = T.merge(topo, list.map(l => l[0])).coordinates.sort((a, b) => area(b[0]) - area(a[0]))[0];
  const ys = big[0].map(p => p[1]), xs = big[0].map(p => p[0]), [px, py] = polylabel(big, 0.5);
  // among rows near the middle, take the one with the longest clear stretch, since names are wide
  let best = [0, px, py]; const y0 = Math.min(...ys), y1 = Math.max(...ys), high = Math.min(5, (y1 - y0) / 5);
  const run = (y, x) => { let a = x, b = x; while (inside(big, a, y) && a > x - 200) a -= 0.5; while (inside(big, b, y) && b < x + 200) b += 0.5; return [a, b]; };
  for (let y = y0 + (y1 - y0) * 0.25; y < y0 + (y1 - y0) * 0.75; y += 1) for (let x = Math.min(...xs); x < Math.max(...xs); x += 4) if (inside(big, x, y)) { const r = [run(y - high, x), run(y, x), run(y + high, x)], a = Math.max(...r.map(q => q[0])), b = Math.min(...r.map(q => q[1])), w = b - a - Math.abs(y - (y0 + y1) / 2) * 0.35; if (w > best[0]) best = [w, (a + b) / 2, y, b - a]; }
  const [, x, y, w = 0] = best, home = list.find(([g]) => { const f = T.feature(topo, g).geometry, ps = f.type === 'Polygon' ? [f.coordinates] : f.coordinates; return ps.some(p => inside(p, x, y)); });
  return [s, +x.toFixed(1), +y.toFixed(1), +w.toFixed(1), home ? home[1] : list[0][1]];
});
writeFileSync(process.argv[3], '[\n' + out.map(o => JSON.stringify(o)).join(',\n') + '\n]'); console.log(out.length, out.filter(o => o[3] < 40).map(o => o.join(' ')).join(' | '));
