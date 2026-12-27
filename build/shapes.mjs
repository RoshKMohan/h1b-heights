// Turns Census county shapes into a small, already projected map (Albers USA, 975 x 610).
import { readFileSync, writeFileSync } from 'node:fs';
import { geoAlbersUsa } from 'd3-geo'; import { geoProject } from 'd3-geo-projection';
import { topology } from 'topojson-server'; import * as S from 'topojson-simplify'; import * as C from 'topojson-client';
const src = JSON.parse(readFileSync(process.argv[2])), p = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const keep = src.features.filter(f => +f.properties.STATEFP < 60);
const g = geoProject({ type: 'FeatureCollection', features: keep }, p);
g.features = g.features.filter(f => f.geometry).map(f => ({ type: 'Feature', id: f.properties.GEOID, properties: { n: f.properties.NAMELSAD || f.properties.NAME, s: f.properties.STUSPS || f.properties.STATEFP }, geometry: f.geometry }));
let t = S.presimplify(topology({ counties: g })); t = S.simplify(t, 0.13);
t = C.quantize(t, 2e4); for (const k of Object.keys(t)) if (k === 'bbox') t.bbox = t.bbox.map(v => +v.toFixed(2));
writeFileSync(process.argv[3], JSON.stringify(t)); console.log(t.objects.counties.geometries.length, 'counties', t.arcs.reduce((a, b) => a + b.length, 0), 'points', JSON.stringify(t).length, 'bytes', keep[0].properties, t.objects.counties.geometries.filter(g => !g.type).length, 'lost');
