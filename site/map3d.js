// The map: every county is a block that rises and changes color. All motion runs on the graphics card, so dragging the
// salary stays smooth. Heights and colors live in a small picture (one pixel per county) that is updated on each frame.
function makeMap(canvas, topo, { onHover, onPick, onFrame }) {
  const T = THREE, W = 64, geoms = topo.objects.counties.geometries, n = geoms.length, H = Math.ceil(n / W);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0, 0); renderer.autoClear = false;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const now = new Float32Array(W * H * 4), goal = new Float32Array(n * 4), wait = new Float32Array(n);
  const state = new T.DataTexture(now, W, H, T.RGBAFormat, T.FloatType); state.needsUpdate = true;
  const u = { s: { value: state }, hover: { value: -1 }, picked: { value: -1 }, held: { value: -1 }, pop: { value: 4 }, grow: { value: 0 }, ring: { value: 1 }, thick: { value: 0.55 } };

  // ---- shapes ----
  const feats = topojson.feature(topo, topo.objects.counties).features, pos = [], nor = [], id = [], line = [], lineId = [], rib = [], ribId = [], ribIn = [], box = [], rim = [];
  const edgeOwner = new Map(), ek = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? a + ';' + b : b + ';' + a);
  feats.forEach((f, i) => { const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates; f.polys = polys; for (const p of polys) for (const r of p) for (let k = 1; k < r.length; k++) { const e = ek(r[k - 1], r[k]); edgeOwner.set(e, edgeOwner.has(e) ? [edgeOwner.get(e)[0], i] : [i]); } });
  const area = r => { let a = 0; for (let k = 1; k < r.length; k++) a += r[k - 1][0] * r[k][1] - r[k][0] * r[k - 1][1]; return a; };
  feats.forEach((f, i) => {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, big = 0;
    for (const p of f.polys) {
      const size = Math.abs(area(p[0])), rings = p.map((r, k) => { r = r.slice(0, -1).map(([x, y]) => new T.Vector2(x - 487.5, 305 - y)); if (T.ShapeUtils.isClockWise(r) === (k === 0)) r.reverse(); return r; });
      if (rings[0].length < 3) continue;
      if (size > big) { big = size; x0 = y0 = 1e9; x1 = y1 = -1e9; for (const v of rings[0]) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } }
      const all = rings.flat();
      for (const t of T.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) for (const k of t) { pos.push(all[k].x, all[k].y, 1); nor.push(0, 0, 1); id.push(i); }
      p.forEach((r, k) => { for (let j = 1; j < r.length; j++) {
        const own = edgeOwner.get(ek(r[j - 1], r[j])) || [i], other = own.length > 1 ? (own[0] === i ? own[1] : own[0]) : -1;
        const a = [r[j - 1][0] - 487.5, 305 - r[j - 1][1]], b = [r[j][0] - 487.5, 305 - r[j][1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ccw = (area(r) < 0) === (k === 0) ? 1 : -1, nx = (b[1] - a[1]) / d * ccw, ny = -(b[0] - a[0]) / d * ccw; // points out of the county
        (rim[i] ||= []).push([a, b, nx, ny, other]);
        for (const [q, z] of ccw > 0 ? [[a, 1], [a, 0], [b, 1], [b, 1], [a, 0], [b, 0]] : [[a, 1], [b, 1], [a, 0], [b, 1], [b, 0], [a, 0]]) { pos.push(q[0], q[1], z); nor.push(nx, ny, 0); id.push(i); }
        line.push(a[0], a[1], 1, b[0], b[1], 1); lineId.push(i, i);
        if (other >= 0 && geoms[other].properties.s !== geoms[i].properties.s) { for (const [q, k] of [[a, 0], [b, 0], [a, 1], [b, 0], [b, 1], [a, 1]]) { rib.push(q[0], q[1], 1); ribIn.push(-nx * k, -ny * k, 0); ribId.push(i); } }
      } });
    }
    box.push([(x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0)]);
  });
  const geo = (p, i, m) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('id', new T.Float32BufferAttribute(i, 1)); if (m) g.setAttribute('normal', new T.Float32BufferAttribute(m, 3)); g.boundingSphere = new T.Sphere(new T.Vector3(), 2000); return g; };
  const head = `attribute float id; uniform sampler2D s; uniform float hover, picked, held, pop; varying vec4 c;
    float on(float a){ return step(abs(a - id), .1); }
    float up(){ int i = int(id + .5); vec4 v = texelFetch(s, ivec2(i % ${W}, i / ${W}), 0); c = v; return v.a + pop * (.4 * on(hover) + max(on(picked), on(held))); }`;
  const mat = (vs, fs, more = {}) => new T.ShaderMaterial({ uniforms: u, vertexShader: head + vs, fragmentShader: fs, ...more });
  const blocks = new T.Mesh(geo(pos, id, nor), mat(`varying float light, h, z; varying vec3 tint; void main(){ h = up(); z = position.z; light = normal.z > .5 ? 1. : .70 + .16 * dot(normal.xy, vec2(-.6, -.8)); tint = mix(vec3(1.), vec3(1., .76, .2), max(on(picked), on(held))); c.rgb = mix(c.rgb, vec3(1., .76, .2), .9 * max(on(picked), on(held)) + .28 * on(hover)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, position.z * h, 1.); }`,
    `varying vec4 c; varying float light, h, z; void main(){ vec3 k = c.rgb; float stripe = step(.62, fract((gl_FragCoord.x + gl_FragCoord.y) / 9.)); k = mix(k, k * .9, stripe * (1. - smoothstep(1.1, 1.7, h)) * step(.8, h)); gl_FragColor = vec4(k * light, 1.); }`));
  const glass = { transparent: true, depthWrite: false };
  const lines = new T.LineSegments(geo(line, lineId), mat(`void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, up() + .06, 1.); }`, `void main(){ gl_FragColor = vec4(1., 1., 1., .38); }`, glass));
  const states = new T.Mesh(geo(rib, ribId, ribIn), mat(`uniform float thick; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy + normal.xy * thick, up() + .08, 1.); }`, `void main(){ gl_FragColor = vec4(1., 1., 1., .95); }`, { ...glass, side: T.DoubleSide }));
  const shade = new T.Mesh(blocks.geometry, mat(`void main(){ float h = up() * position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy + vec2(.55, -.75) * h, -.05, 1.); }`, `void main(){ gl_FragColor = vec4(.04, .24, .2, .13); }`, { transparent: true, depthFunc: T.LessDepth, side: T.DoubleSide }));
  const pickMat = mat(`varying vec3 k; void main(){ float i = id + 1.; k = vec3(mod(i, 256.), floor(i / 256.), 0.) / 255.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, position.z * up(), 1.); }`, `varying vec3 k; void main(){ gl_FragColor = vec4(k, 1.); }`);
  const scene = new T.Scene(), under = new T.Scene(); under.add(shade); scene.add(blocks, lines, states); lines.renderOrder = 1; states.renderOrder = 2;

  // ---- the gold line that draws itself around a wage area, and the ripple when you land ----
  const gold = new T.Mesh(new T.BufferGeometry(), mat(`attribute float p; varying float q; void main(){ q = p; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, up() + .1, 1.); }`, `uniform float grow; varying float q; void main(){ if (q > grow) discard; gl_FragColor = vec4(1., .74, .12, 1.); }`, { ...glass, side: T.DoubleSide }));
  const ripple = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, vertexShader: `varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform float ring; varying vec2 q; void main(){ float d = length(q), a = 0.; for (float k = 0.; k < 2.; k++) { float r = ring * 1.25 - k * .22; a += smoothstep(.035, 0., abs(d - r)) * step(0., r) * (1. - smoothstep(.2, 1., r)); } gl_FragColor = vec4(1., .76, .2, a * .85); }` }));
  gold.visible = ripple.visible = false; gold.renderOrder = 3; ripple.renderOrder = 4; scene.add(gold, ripple);
  function outline(ids, high) {
    gold.visible = ids.length > 0; if (!ids.length) return; const own = new Set(ids), p = [], n = [], q = [], w = high * 0.007;
    const mid = ids.reduce((m, i) => [m[0] + box[i][0] / ids.length, m[1] + box[i][1] / ids.length], [0, 0]);
    for (const i of ids) for (const [a, b, nx, ny, other] of rim[i]) if (!own.has(other)) { const c = [a[0] - nx * w, a[1] - ny * w], e = [b[0] - nx * w, b[1] - ny * w], turn = (Math.atan2(a[1] - mid[1], a[0] - mid[0]) / Math.PI + 1) / 2; for (const v of [a, b, c, b, e, c]) { p.push(v[0], v[1], 1); n.push(i); q.push(turn); } }
    gold.geometry.dispose(); gold.geometry = geo(p, n); gold.geometry.setAttribute('p', new T.Float32BufferAttribute(q, 1));
  }

  // ---- camera ----
  const cam = new T.PerspectiveCamera(28, 1, 10, 6000), view = { x: 0, y: 0, d: 2000, t: 0, b: 0 }, to = { x: 0, y: 0, d: 2000, t: 38, b: 0 }; // b: which way you look, in degrees
  let trip = null, near = false, landed = 9, popTo = 4;
  const side = () => { const b = view.b * Math.PI / 180; return [Math.cos(b), -Math.sin(b), Math.sin(b), Math.cos(b)]; }; // screen right and screen up, on the map
  let fit = 2000, deep = true, w = 1, h = 1, sleeping = true, last = 0;
  const place = () => { const t = view.t * Math.PI / 180; const [, , fx, fy] = side(); cam.position.set(view.x - fx * Math.sin(t) * view.d, view.y - fy * Math.sin(t) * view.d, Math.cos(t) * view.d); cam.up.set(fx, fy, 0); cam.lookAt(view.x, view.y, 0); cam.updateMatrixWorld(); };
  // the whole country sits a little west of center, so that all of Alaska fits
  const clampTo = () => { to.d = Math.min(fit, Math.max(fit / 14, to.d)); const k = 1 - to.d / fit; const mid = -30 * Math.max(0, 1 - k * 3); to.x = Math.max(mid - 487 * Math.min(1, k * 1.4), Math.min(mid + 487 * Math.min(1, k * 1.4), to.x)); to.y = Math.max(-300 * Math.min(1, k * 1.4) - 6, Math.min(300 * Math.min(1, k * 1.4) - 6, to.y)); };
  function size() {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; const whole = to.d >= fit * 0.99; w = r.width; h = r.height;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    const half = Math.tan(14 * Math.PI / 180); fit = Math.max(1120 / (2 * half * cam.aspect), (deep ? 560 : 730) / (2 * half)) * 1.03; if (whole) { to.d = fit; to.x = -30; to.y = -6; } clampTo(); wake();
  }
  function draw() { u.thick.value = Math.min(0.55, unit() * 1.5); renderer.clear(); renderer.render(under, cam); renderer.clearDepth(); renderer.render(scene, cam); }
  // for the names on top: where a spot on the map lands on the screen, and how many pixels one map unit takes
  const v3 = new T.Vector3(), pen = { get w() { return w; }, get h() { return h; }, unit: () => 1 / unit(), lift: i => now[i * 4 + 3], pop: () => u.pop.value, get near() { return near; }, get flying() { return !!trip; }, get landed() { return near && landed < 9; }, get far() { return view.d / fit; }, at(x, y, z) { v3.set(x - 487.5, 305 - y, z).project(cam); return [(v3.x + 1) / 2 * w, (1 - v3.y) / 2 * h]; } };
  function step(t) {
    const dt = Math.max(0.001, Math.min(0.05, (t - last) / 1000 || 0.016)); last = t; // a busy browser can hand over a time from before the last one
    let busy = false;
    const k = calm ? 1 : 1 - Math.exp(-dt * 6.5), kc = calm ? 1 : 1 - Math.exp(-dt * 7);
    for (let i = 0; i < n; i++) { if (wait[i] > 0 && !calm) { wait[i] -= dt; busy = true; continue; } for (let j = i * 4; j < i * 4 + 4; j++) { const d = goal[j] - now[j]; if (Math.abs(d) > 0.002) { now[j] += d * k; busy = true; } else now[j] = goal[j]; } }
    if (busy) state.needsUpdate = true;
    if (trip) { // a flight: rise a little, cross, and come down low
      trip.k = calm ? 1 : Math.min(1, trip.k + dt / trip.time); const e = trip.k < 0.5 ? 4 * trip.k ** 3 : 1 - (-2 * trip.k + 2) ** 3 / 2, { from: a, dest: b } = trip;
      for (const q of ['x', 'y', 't', 'b']) view[q] = a[q] + (b[q] - a[q]) * e;
      view.d = Math.min(fit * 1.02, Math.exp(Math.log(a.d) + (Math.log(b.d) - Math.log(a.d)) * e) * (1 + trip.hop * Math.sin(Math.PI * e))); Object.assign(to, view); busy = true;
      if (trip.k > 0.72 && landed > 8 && trip.near) landed = 0;
      if (trip.k === 1) { Object.assign(to, b); trip = null; }
    }
    if (landed < 2.2) { landed += dt; busy = true; u.grow.value = calm ? 1 : Math.min(1, landed / 1.1); u.ring.value = calm ? 1 : Math.min(1, landed / 1.5); ripple.visible = !calm && landed < 1.5; } else if (landed < 8) landed = 8;
    { const d = popTo - u.pop.value; if (Math.abs(d) > 0.01) { u.pop.value += d * k; busy = true; } else u.pop.value = popTo; }
    for (const a of ['x', 'y', 'd', 't', 'b']) { const d = to[a] - view[a]; if (Math.abs(d) > (a === 't' || a === 'b' ? 0.02 : 0.05)) { view[a] += d * kc; busy = true; } else view[a] = to[a]; }
    place(); draw(); onFrame?.(pen); if (busy) requestAnimationFrame(step); else sleeping = true;
  }
  const wake = () => { if (sleeping) { sleeping = false; last = performance.now(); requestAnimationFrame(step); } };

  // ---- which county is under the pointer ----
  const dot = new T.WebGLRenderTarget(1, 1), px = new Uint8Array(4);
  function at(x, y) {
    cam.setViewOffset(w, h, x, y, 1, 1); scene.overrideMaterial = pickMat; const g0 = gold.visible, r0 = ripple.visible; lines.visible = states.visible = gold.visible = ripple.visible = false;
    renderer.setRenderTarget(dot); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(dot, 0, 0, 1, 1, px); renderer.setRenderTarget(null);
    scene.overrideMaterial = null; lines.visible = states.visible = true; gold.visible = g0; ripple.visible = r0; cam.clearViewOffset(); return px[0] + px[1] * 256 - 1;
  }
  const spot = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const unit = () => 2 * view.d * Math.tan(14 * Math.PI / 180) / h;
  const zoom = (f, x = w / 2, y = h / 2) => { const u0 = unit(), d0 = to.d; to.d *= f; to.d = Math.min(fit, Math.max(fit / 14, to.d)); const g = 1 - to.d / d0, [rx, ry, fx, fy] = side(), sx = (x - w / 2) * u0 * g, sy = -(y - h / 2) * u0 * g / Math.cos(view.t * Math.PI / 180); to.x += rx * sx + fx * sy; to.y += ry * sx + fy * sy; clampTo(); wake(); };
  const stop = () => { if (trip) { trip = null; Object.assign(to, view); if (landed > 8 && near) landed = 0; } }; // touching the map ends a flight
  const fingers = new Map(); let moved = 0, apart = 0, asked = 0;
  canvas.addEventListener('pointerdown', e => { fingers.set(e.pointerId, spot(e)); if (fingers.size === 1) moved = 0; apart = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    const p = spot(e), q = fingers.get(e.pointerId);
    if (!q) { if (e.pointerType === 'touch' || asked) return; asked = requestAnimationFrame(() => { asked = 0; const i = at(...p); if (i !== u.hover.value) { u.hover.value = i; canvas.classList.toggle('on', i >= 0); wake(); } onHover(i, ...p); }); return; }
    const dx = p[0] - q[0], dy = p[1] - q[1]; moved += Math.hypot(dx, dy); fingers.set(e.pointerId, p);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) zoom(apart / g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); apart = g; }
    if (moved > 5 && (e.pointerType !== 'touch' || fingers.size === 2)) { canvas.classList.add('drag'); onHover(-1); stop(); const s = unit() / fingers.size, [rx, ry, fx, fy] = side(), sx = -dx * s, sy = dy * s / Math.cos(view.t * Math.PI / 180); to.x += rx * sx + fx * sy; to.y += ry * sx + fy * sy; clampTo(); view.x = to.x; view.y = to.y; wake(); }
  });
  const end = e => { if (fingers.delete(e.pointerId) && e.type === 'pointerup' && moved < 6 && !fingers.size) onPick(at(...spot(e))); apart = 0; canvas.classList.remove('drag'); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { u.hover.value = -1; onHover(-1); wake(); });
  canvas.addEventListener('wheel', e => { if (!e.ctrlKey && to.d >= fit * 0.999 && e.deltaY > 0) return; e.preventDefault(); stop(); zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0022), ...spot(e)); onHover(-1); }, { passive: false });
  canvas.addEventListener('keydown', e => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (m) { to.x += m[0] * to.d * 0.06; to.y += m[1] * to.d * 0.06; clampTo(); wake(); } else if (e.key === '+' || e.key === '=') zoom(0.7); else if (e.key === '-') zoom(1.43); else return; e.preventDefault(); });
  const watch = new ResizeObserver(size); watch.observe(canvas);
  canvas.addEventListener('webglcontextrestored', () => { state.needsUpdate = true; wake(); });

  return {
    n, geoms, wake,
    paint(list, sweep, first) { if (first) list.forEach((v, i) => now.set(v, i * 4)); list.forEach(([r, g, b, up], i) => { goal.set([r, g, b, up], i * 4); wait[i] = sweep ? 0.15 + (box[i][0] + 487) / 975 * 1.1 + Math.random() * 0.12 : 0; }); wake(); },
    mark(picked, held) { u.picked.value = picked; u.held.value = held; wake(); },
    // Fly to a county and lift its whole wage area. Returns how many map units the picture will be high, so that heights can match.
    go(i, ids, right = 0) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const k of ids) { const [x, y, s] = box[k]; x0 = Math.min(x0, x - s / 2); x1 = Math.max(x1, x + s / 2); y0 = Math.min(y0, y - s / 2); y1 = Math.max(y1, y + s / 2); }
      const half = Math.tan(14 * Math.PI / 180), free = Math.max(0.35, (w - right) / w), span = Math.max((y1 - y0) / 0.5, (x1 - x0) / (0.62 * cam.aspect * free)), d = Math.max(fit / 13, Math.min(fit / 3, span / (2 * half))), high = 2 * d * half;
      const own = Math.min(1, high * 0.5 / Math.max(x1 - x0, y1 - y0)), cx = (x0 + x1) / 2 * own + box[i][0] * (1 - own), cy = (y0 + y1) / 2 * own + box[i][1] * (1 - own); // very wide areas: stay with the county
      const b = deep ? (cx < 0 ? -16 : 16) : 0, r = b * Math.PI / 180, off = right / 2 * high / h, down = 42 * high / h / (deep ? 0.6 : 1), dest = { x: cx + Math.cos(r) * off + Math.sin(r) * down, y: cy - Math.sin(r) * off + Math.cos(r) * down, d, t: deep ? 54 : 0, b };
      const way = Math.hypot(dest.x - view.x, dest.y - view.y); near = true; landed = 9; popTo = high * 0.045; u.grow.value = 0; ripple.visible = false;
      trip = { k: 0, from: { ...view }, dest, near: true, hop: Math.min(1.6, way / (Math.min(view.d, d) * 2.2)) * (view.d > fit * 0.8 ? 0.05 : 1), time: Math.min(3, 1.7 + way / 420) };
      outline(ids, high); ripple.position.set(box[i][0], box[i][1], high * 0.16); ripple.scale.setScalar(high * 0.55); wake(); return high;
    },
    center: i => [box[i][0] + 487.5, 305 - box[i][1]],
    leave() { near = false; popTo = 4; gold.visible = ripple.visible = false; wake(); },
    home() { this.leave(); trip = { k: 0, from: { ...view }, dest: { x: -30, y: -6, d: fit, t: deep ? 38 : 0, b: 0 }, hop: 0, time: 1.5 }; wake(); },
    zoom(f) { stop(); zoom(f); }, get away() { return to.d < fit * 0.97; },
    tilt(on) { stop(); deep = on; to.t = on ? (near ? 54 : 38) : 0; to.b = on && near ? (view.x < 0 ? -16 : 16) : 0; size(); wake(); },
    debug: { at, view, to, now, goal },
  };
}
