/* ---------- Theatre: a simulation case takes the whole screen ----------
   Inlined into the page by build3d.py (placeholder __PREOP__). Starting a simulation case grows the 3D stage out of its place to
   fill the window; the operating panel floats over it. If the case's first step has an "intro", it plays first: an operating table
   with the patient on it, one animation and one line of text for each thing done before the incision. */
const theatre = { on: false, scrollY: 0 };
const theatrePanelW = () => (window.innerWidth > 760 ? Math.min(380, window.innerWidth - 24) + 12 : 0);
const theatreOffset = h => (theatrePanelW() ? [theatrePanelW() / 2, 0] : [0, h * 0.25]); // the panel sits at the right, or along the bottom on a narrow screen
const eyeLids = []; // the anaesthetised patient's eyes stay closed in the operative field (the atlas has open lids)
function theatreEyes() {
  const show = theatre.on && state.mode === 'surgery' && state.peel === 0 && state.systems.skin;
  if (show && !eyeLids.length) for (const s of [1, -1]) { const g = new THREE.SphereGeometry(1, 24, 16); g.scale(0.0178, 0.0102, 0.0052); g.translate(s * 0.0308, 1.5912, 0.0764); const m = new THREE.Mesh(g); root.add(m); eyeLids.push(m); }
  eyeLids.forEach(m => { m.visible = show; if (show) m.material = materials.skin; });
  needsRender = true;
}
function theatreEnter() {
  if (theatre.on) return;
  const from = stageEl.getBoundingClientRect(); theatre.on = true; theatre.scrollY = window.scrollY;
  document.body.classList.add('theatre'); resize(); theatreEyes();
  if (!reduceMotion.matches && stageEl.animate) {
    const to = stageEl.getBoundingClientRect(); // the stage is now the whole window: reveal it outwards from where it was
    stageEl.animate([{ clipPath: `inset(${from.top - to.top}px ${to.right - from.right}px ${to.bottom - from.bottom}px ${from.left - to.left}px round 18px)` }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 850, easing: 'cubic-bezier(.65,0,.2,1)' });
  }
}
function theatreExit() {
  if (!theatre.on) return;
  preopStop(); theatre.on = false; theatreEyes(); document.body.classList.remove('theatre');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  resize(); window.scrollTo(0, theatre.scrollY); setView('front');
  if (!reduceMotion.matches && stageEl.animate) stageEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450 });
}
function launchCase(id, k) { // open a procedure at step k; simulation cases go to the theatre, and step 1 begins with its intro
  const P = PROCS.find(p => p.id === id); if (!P) return;
  surgStart(id); if (k) surgGo(k);
  if (!P.sim) return;
  document.getElementById('th-title').textContent = P.name; theatreEnter();
  if (!k && P.steps[0].intro) preopStart(P.steps[0].intro); else preopStop();
}

/* ---------- The patient on the table ----------
   World: the table top is y = 0, the patient lies on their back with the head towards -x, so the default camera (+z) sees the
   right side. The patient is built in the atlas's own coordinates (up +y, anterior +z) and laid down by one matrix. Neck
   extension, head turning, the bolster's lift and chest movement are done in the vertex shader of every patient material. */
const PU = { uExt: { value: 0 }, uTurn: { value: 0 }, uLift: { value: 0 }, uBreath: { value: 0 } };
const NECK = new THREE.Vector3(0, 1.452, -0.025), ZBACK = 0.107, DEG = Math.PI / 180;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function poseW(p) { const y = p.y + 0.3 * Math.max(p.z - 0.02, 0) * sstep(1.465, 1.49, p.y); return sstep(1.43, 1.51, y) * (1 - sstep(0.07, 0.12, Math.abs(p.x)) * (1 - sstep(1.49, 1.52, p.y))); }
function poseRotate(v, ref, S) { const w = poseW(ref); return v.applyAxisAngle(new THREE.Vector3(0, 1, 0), S.turn * w).applyAxisAngle(new THREE.Vector3(1, 0, 0), -S.ext * w); }
function posePoint(p, S) { const q = poseRotate(p.clone().sub(NECK), p, S).add(NECK); q.z += S.lift * sstep(0.95, 1.38, p.y); return q; }
const toTable = p => new THREE.Vector3(1.45 - p.y, p.z + ZBACK, -p.x); // atlas coordinates -> table coordinates
const PO_GLSL = `uniform float uExt, uTurn, uLift, uBreath;
float poW(vec3 p){ float y = p.y + 0.3*max(p.z-0.02,0.0)*smoothstep(1.465,1.49,p.y); return smoothstep(1.43,1.51,y)*(1.0-smoothstep(0.07,0.12,abs(p.x))*(1.0-smoothstep(1.49,1.52,p.y))); }
mat3 poRot(vec3 p){ float w=poW(p); float a=-uExt*w, b=uTurn*w; mat3 rx=mat3(1.0,0.0,0.0, 0.0,cos(a),sin(a), 0.0,-sin(a),cos(a)); mat3 ry=mat3(cos(b),0.0,-sin(b), 0.0,1.0,0.0, sin(b),0.0,cos(b)); return rx*ry; }
vec3 poPos(vec3 q, vec3 ref){ vec3 c=vec3(0.0,1.452,-0.025); vec3 r=poRot(ref)*(q-c)+c; r.z+=uLift*smoothstep(0.95,1.38,ref.y); float d=(ref.y-1.28)/0.1; r.z+=uBreath*exp(-d*d)*step(-0.03,ref.z); return r; }
`;
const lin = o => (o.color === undefined ? o : Object.assign({}, o, { color: new THREE.Color(o.color).convertSRGBToLinear() })); // colours are chosen as seen on screen
function poseMat(opts, fill) {
  const m = new THREE.MeshStandardMaterial(lin(Object.assign({ roughness: 0.7, metalness: 0.02 }, opts)));
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, PU); if (fill) sh.uniforms.uFill = fill;
    sh.vertexShader = PO_GLSL + (fill ? 'uniform float uFill;\n' : '') + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = poRot(position) * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (fill ? 'transformed += normal * uFill;\n' : '') + 'transformed = poPos(transformed, position);');
  };
  m.customProgramCacheKey = () => (fill ? 'pose-fill' : 'pose');
  return m;
}
const plain = opts => new THREE.MeshStandardMaterial(lin(Object.assign({ roughness: 0.6, metalness: 0.05 }, opts)));

/* ---- small geometry helpers ---- */
function ringsGeo(rows) { // a closed loft through rings of equal length
  const n = rows[0].length, pos = [], idx = [];
  rows.forEach(r => r.forEach(p => pos.push(p.x, p.y, p.z)));
  for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + (k + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function limbGeo(points, radii) { // a tapered tube along a curve, rounded off at both ends
  const c = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), rows = [], S = 40, C = 6;
  for (let i = -C; i <= S + C; i++) {
    const u = Math.max(0, Math.min(1, i / S)), p = c.getPointAt(u), t = c.getTangentAt(u), f = u * (radii.length - 1), j = Math.max(0, Math.min(radii.length - 2, Math.floor(f)));
    let r = radii[j] + (radii[j + 1] - radii[j]) * (f - j); const e = i < 0 ? -i / C : i > S ? (i - S) / C : 0; if (e) { const a = e * Math.PI / 2; p.addScaledVector(t, (i < 0 ? -1 : 1) * Math.sin(a) * r); r *= Math.max(0.02, Math.cos(a)); }
    const n = new THREE.Vector3(1, 0, 0).addScaledVector(t, -t.x).normalize(), b = new THREE.Vector3().crossVectors(t, n);
    rows.push(Array.from({ length: 20 }, (_, k) => { const a = k / 20 * Math.PI * 2; return p.clone().addScaledVector(n, Math.cos(a) * r).addScaledVector(b, -Math.sin(a) * r); }));
  }
  return ringsGeo(rows);
}
const TORSO = [[0.84, 0.13, 0.03, -0.098], [0.95, 0.17, 0.062, -0.106], [1.08, 0.148, 0.05, -0.098], [1.22, 0.166, 0.074, -0.104], [1.33, 0.19, 0.072, -0.105], [1.395, 0.188, 0.052, -0.104], [1.422, 0.172, 0.043, -0.103], [1.442, 0.134, 0.024, -0.1]]; // y, half width, front z, back z
function torsoAt(y) { let i = 1; while (i < TORSO.length - 1 && y > TORSO[i][0]) i++; const a = TORSO[i - 1], b = TORSO[i], f = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * f); }
function torsoGeo() {
  const rows = [];
  for (let i = 0; i <= 60; i++) {
    const y = 0.84 + (1.442 - 0.84) * i / 60, [hw, zf, zb] = torsoAt(y), zc = (zf + zb) / 2, hz = (zf - zb) / 2, e = 2 / 2.7;
    rows.push(Array.from({ length: 48 }, (_, k) => { const a = k / 48 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return new THREE.Vector3(hw * Math.sign(c) * Math.pow(Math.abs(c), e), y, zc + hz * Math.sign(s) * Math.pow(Math.abs(s), e)); }));
  }
  return ringsGeo(rows);
}
function roundedSlab(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 110, 6, 36), p = g.getAttribute('position'), v = new THREE.Vector3(), inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.copy(v).clamp(inner.clone().negate(), inner); v.sub(c).normalize().multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
function corrugated(curve, segs, rad) {
  const g = new THREE.TubeGeometry(curve, segs, rad, 12, false), p = g.getAttribute('position'), v = new THREE.Vector3();
  for (let j = 0; j <= segs; j++) { const c = curve.getPointAt(j / segs), f = j % 2 ? 1.14 : 0.88; for (let i = 0; i <= 12; i++) { const k = j * 13 + i; v.fromBufferAttribute(p, k).sub(c).multiplyScalar(f).add(c); p.setXYZ(k, v.x, v.y, v.z); } }
  g.computeVertexNormals(); return g;
}
const ARMS = [[0.13, 1.365, -0.05], [0.19, 1.31, -0.058], [0.216, 1.18, -0.065], [0.232, 1.0, -0.07]], ARM_R = [0.052, 0.046, 0.037, 0.029];
const LEGS = [[0.086, 0.9, -0.03], [0.093, 0.5, -0.045], [0.095, 0.09, -0.072]], LEG_R = [0.078, 0.055, 0.034];
const HAND = [[0.232, 1.0, -0.07], [0.237, 0.9, -0.078], [0.238, 0.85, -0.083]], HAND_R = [0.027, 0.022, 0.018];
const side = (pts, s) => pts.map(p => [s * p[0], p[1], p[2]]);
function bodyField(skinGeo) { // highest anterior surface over a 1 cm grid, from the limbs and the skin of the upper chest
  const cell = 0.01, map = new Map(), put = (x, y, z) => { const k = Math.round(x / cell) + ',' + Math.round(y / cell); if (!(map.get(k) >= z)) map.set(k, z); };
  for (const [pts, rad] of [[ARMS, ARM_R], [LEGS, LEG_R], [HAND, HAND_R]]) for (const s of [1, -1]) {
    const c = new THREE.CatmullRomCurve3(side(pts, s).map(p => new THREE.Vector3(...p)));
    for (let i = 0; i <= 120; i++) { const u = i / 120, p = c.getPointAt(u), f = u * (rad.length - 1), j = Math.min(rad.length - 2, Math.floor(f)), r = rad[j] + (rad[j + 1] - rad[j]) * (f - j); for (let dx = -r; dx <= r; dx += cell / 2) put(p.x + dx, p.y, p.z + Math.sqrt(Math.max(0, r * r - dx * dx))); }
  }
  const a = skinGeo.getAttribute('position'); for (let i = 0; i < a.count; i++) if (a.getY(i) < 1.447) put(a.getX(i), a.getY(i), a.getZ(i));
  return (x, y) => { let z = -1; const i = Math.round(x / cell), j = Math.round(y / cell); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const v = map.get((i + di) + ',' + (j + dj)); if (v > z) z = v; } return z; };
}
function drapeHeight(x, y, field) { // the surface a cloth would rest on: trunk, limbs, skin, and otherwise the table
  const ax = Math.abs(x); let z = Math.max(-ZBACK + 0.006, field(x, y));
  if (y >= 0.84) { const [hw, zf, zb] = torsoAt(y); if (ax < hw) z = Math.max(z, (zf + zb) / 2 + (zf - zb) / 2 * Math.pow(1 - Math.pow(ax / hw, 2.7), 1 / 2.7)); }
  return z;
}
function drapeBuild(field) { // rows from the neck to the shins, columns from one side of the table to the other
  const R = 96, C = 72, grid = [];
  for (let r = 0; r <= R; r++) {
    const row = [];
    for (let c = 0; c <= C; c++) {
      const s = c / C * 2 - 1, x = s * 0.41, top = 1.416 + 0.032 * sstep(0.018, 0.072, Math.abs(x)), y = top + (0.34 - top) * r / R, low = drapeHeight(x, y, field); row.push({ x, y, z: low, low, t: r / R });
    }
    grid.push(row);
  }
  for (let k = 0; k < 14; k++) for (let r = 1; r < R; r++) for (let c = 1; c < C; c++) { const g = grid[r][c]; g.z = Math.max(g.low, (grid[r - 1][c].z + grid[r + 1][c].z + grid[r][c - 1].z + grid[r][c + 1].z) / 4); } // cloth bridges hollows
  const flat = grid.flat().map(g => { let x = g.x, z = g.z + 0.0085 + 0.0017 * Math.sin(g.y * 55 + g.x * 23) * Math.sin(g.x * 71); const over = Math.abs(x) - 0.292; if (over > 0) { x = Math.sign(x) * (0.306 + over * 0.12 + 0.005 * Math.sin(g.y * 38) * Math.min(1, over * 14)); z = -ZBACK + 0.002 - over * 1.15; } return { x, y: g.y, z, t: g.t }; });
  const idx = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const a = r * (C + 1) + c; idx.push(a, a + C + 1, a + 1, a + 1, a + C + 1, a + C + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(flat.length * 3), 3)); geo.setIndex(idx);
  return { geo, flat, at: -1 };
}
function drapeSet(D, d) { // d 0..1: the cloth settles in a wave from the feet up to the neck
  if (Math.abs(D.at - d) < 1e-4) return; D.at = d;
  const p = D.geo.getAttribute('position');
  D.flat.forEach((g, i) => { const q = sstep(0, 1, (d - (1 - g.t) * 0.62) / 0.38), up = 1 - q; p.setXYZ(i, g.x * (1 - 0.35 * up), g.y - 0.05 * up, g.z + 0.3 * up + 0.025 * up * Math.sin(g.t * 17 + g.x * 20)); });
  p.needsUpdate = true; D.geo.computeVertexNormals();
}
function rod(parent, color, r) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })); m.renderOrder = 20; parent.add(m); return m; }
function rodSet(m, a, b) { const d = b.clone().sub(a), l = d.length(); m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); }
function arcSet(m, c, r, a0, a1) { if (m.geometry) m.geometry.dispose(); const pts = Array.from({ length: 24 }, (_, k) => { const a = a0 + (a1 - a0) * k / 23; return new THREE.Vector3(c.x + r * Math.cos(a), c.y + r * Math.sin(a), c.z); }); m.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0028, 6, false); }

/* ---- the scene ---- */
const preop = { on: false, scene: null, cam: null, inset: null, o: null, ready: null, intro: null, i: 0, u: 0, hold: 0, playing: true, ended: false, leaving: null, raf: 0, last: 0, time: 0, dragAz: 0, dragEl: 0, E1: 24 * DEG, E2: 19 * DEG };
function preopBuild() {
  if (preop.ready) return preop.ready;
  preop.ready = Promise.all(['skin', 'bone', 'viscera', 'vein'].map(k => loadSystem(k))).then(() => {
    const scene = new THREE.Scene(), o = {};
    preop.scene = scene; preop.cam = new THREE.PerspectiveCamera(32, 1, 0.02, 30); preop.inset = new THREE.PerspectiveCamera(26, 1, 0.02, 5);
    scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x6e7ea6, 0.82));
    const k = new THREE.DirectionalLight(0xffffff, 0.86); k.position.set(0.3, 1.6, 0.9); scene.add(k);
    const r = new THREE.DirectionalLight(0x6f9dff, 0.7); r.position.set(-1.1, 0.4, -1.2); scene.add(r);
    const w = new THREE.DirectionalLight(0xffe8d4, 0.18); w.position.set(1.2, 0.2, 1.1); scene.add(w);
    // floor shadow and the fixed pedestal
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g2 = cv.getContext('2d'), gr = g2.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(30,52,96,.34)'); gr.addColorStop(1, 'rgba(30,52,96,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.6, -0.765, 0); scene.add(shadow);
    const steel = plain({ color: 0xaeb9ce, metalness: 0.35, roughness: 0.38 }), pad = plain({ color: 0x33415f, roughness: 0.72 });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.63, 32), steel); col.position.set(0.62, -0.43, 0); scene.add(col);
    const foot = new THREE.Mesh(roundedSlab(0.76, 0.05, 0.44, 0.022), steel); foot.position.set(0.62, -0.74, 0); scene.add(foot);
    // the table top turns about a point under its middle
    const tilt = new THREE.Group(); tilt.position.set(0.62, -0.1, 0); scene.add(tilt); const tab = new THREE.Group(); tab.position.set(-0.62, 0.1, 0); tilt.add(tab); o.tilt = tilt; o.tab = tab;
    const top = new THREE.Mesh(roundedSlab(1.94, 0.07, 0.57, 0.03), pad); top.position.set(0.6, -0.04, 0); tab.add(top);
    const frameB = new THREE.Mesh(roundedSlab(1.82, 0.045, 0.49, 0.012), steel); frameB.position.set(0.6, -0.098, 0); tab.add(frameB);
    for (const z of [-0.292, 0.292]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.7, 12), steel); rail.rotation.z = Math.PI / 2; rail.position.set(0.6, -0.1, z); tab.add(rail); }
    // the patient
    const pt = new THREE.Group(); pt.matrixAutoUpdate = false; pt.matrix.makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)).setPosition(1.45, ZBACK, 0); tab.add(pt); o.pt = pt;
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; pt.add(m); return m; };
    const tone = new THREE.Color(TONES[state.tone].hex);
    o.skinGeo = (splash && splash.geo) || sculptGeometry([...meshes.values()].filter(m => m.userData.system === 'skin'));
    o.skinSolid = poseMat({ color: tone, roughness: 0.63, side: THREE.DoubleSide }); o.skinGhost = poseMat({ color: tone, roughness: 0.55, transparent: true, opacity: 0.3, depthWrite: false });
    o.skin = add(o.skinGeo, o.skinSolid);
    const gown = poseMat({ color: 0xc3d4ef, roughness: 0.9, side: THREE.DoubleSide }); o.gown = gown; o.gownGhost = poseMat({ color: 0xc3d4ef, roughness: 0.9, transparent: true, opacity: 0.4, depthWrite: false }); const flesh = poseMat({ color: tone, roughness: 0.65 });
    o.body = [add(torsoGeo(), gown)];
    o.body[0].userData.gown = true;
    for (const s of [1, -1]) {
      o.body.push(add(limbGeo(side(LEGS, s), LEG_R), gown));
      o.body.push(add(limbGeo([[s * 0.095, 0.08, -0.07], [s * 0.095, 0.035, -0.058], [s * 0.096, 0.02, -0.005]], [0.034, 0.036, 0.026]), flesh));
      o.body.push(add(limbGeo(side(ARMS, s), ARM_R), gown)); o.body[o.body.length - 1].userData.gown = true;
      o.body.push(add(limbGeo(side(HAND, s), HAND_R), flesh));
    }
    // airway and neck veins from the atlas
    o.airway = []; for (const [id, colr] of [['trachea', 0xd897b3], ['thyroid-cartilage', 0xe7dcc2], ['cricoid-cartilage', 0xd9ccb0], ['hyoid-bone', 0xe7dcc2], ['mandible', 0xe9e0cc], ['epiglottis', 0xd897b3]]) { const m = meshes.get(id); if (m) o.airway.push(add(m.geometry, poseMat(id === 'trachea' ? { color: colr, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false } : { color: colr, side: THREE.DoubleSide }))); } // the trachea is see-through, so the tube and cuff show inside it
    o.fill = { value: 0 }; o.veinMat = poseMat({ color: 0x2f5fd0, roughness: 0.4, side: THREE.DoubleSide }, o.fill);
    o.veins = []; for (const n of ['anterior-jugular-vein', 'external-jugular-vein', 'internal-jugular-vein']) for (const s of ['l', 'r']) { const m = meshes.get(n + '-' + s); if (m) o.veins.push(add(m.geometry, o.veinMat)); }
    // closed eyes, held with tape
    const lid = poseMat({ color: tone.clone().multiplyScalar(0.93), transparent: true }); o.lid = lid; const tape = poseMat({ color: 0xf4f6fb, roughness: 0.45, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    o.eyes = []; for (const s of [1, -1]) { const e = new THREE.SphereGeometry(1, 24, 16); e.scale(0.0178, 0.0102, 0.0052); e.translate(s * 0.0308, 1.5912, 0.0764); o.eyes.push(add(e, lid)); const t = new THREE.PlaneGeometry(0.034, 0.0075, 12, 1), p = t.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, s * 0.0308 + x, 1.5905 + y + x * s * 0.12, 0.0838 - x * x * 9); } t.computeVertexNormals(); o.eyes.push(add(t, tape)); }
    // endotracheal tube, cuff, connector, breathing circuit
    const path = [[0, 1.612, 0.17], [0, 1.569, 0.151], [0.002, 1.541, 0.121], [0.003, 1.5295, 0.095], [0.002, 1.5355, 0.068], [0, 1.531, 0.044], [0, 1.514, 0.027], [0, 1.494, 0.019], [0, 1.476, 0.016], [0, 1.456, 0.0125], [0, 1.436, 0.0095], [0, 1.419, 0.0065]].map(p => new THREE.Vector3(...p));
    const curve = new THREE.CatmullRomCurve3(path);
    o.tube = add(new THREE.TubeGeometry(curve, 150, 0.0049, 14, false), poseMat({ color: 0xcfe0fd, roughness: 0.28, transparent: true, opacity: 0.93, side: THREE.DoubleSide }));
    const cuff = new THREE.SphereGeometry(1, 24, 16); cuff.scale(0.0088, 0.012, 0.0088);
    o.cuff = new THREE.Mesh(cuff, plain({ color: 0x7fb2ff, transparent: true, opacity: 0.62, roughness: 0.3 })); o.cuff.position.copy(curve.getPointAt(0.945)); o.cuff.rotation.x = 0.18; pt.add(o.cuff);
    const con = new THREE.CylinderGeometry(0.0092, 0.0078, 0.026, 18); con.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangentAt(0).negate()))); con.translate(0, 1.616, 0.173);
    o.conn = add(con, poseMat({ color: 0x2f66e0, roughness: 0.4 }));
    const hose = new THREE.CatmullRomCurve3([[0, 1.622, 0.176], [0.002, 1.668, 0.19], [0.016, 1.755, 0.168], [0.045, 1.84, 0.085], [0.075, 1.905, -0.035], [0.11, 1.93, -0.2], [0.16, 1.925, -0.42], [0.22, 1.9, -0.68]].map(p => new THREE.Vector3(...p)));
    o.hose = add(corrugated(hose, 150, 0.0098), poseMat({ color: 0x9db8e8, roughness: 0.5, side: THREE.DoubleSide }));
    const strip = new THREE.PlaneGeometry(0.056, 0.0085, 24, 1), sp = strip.getAttribute('position'); for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i); sp.setXYZ(i, x, 1.536 + y + x * 0.1, 0.1015 - x * x * 17 + 0.0035 * Math.exp(-x * x / 0.000036)); } strip.computeVertexNormals(); o.strip = add(strip, tape);
    // induction mask (only used before the head moves, so it needs no pose)
    o.mask = new THREE.Group(); const mm = plain({ color: 0xbcd6ff, transparent: true, opacity: 0.45, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false }), rimm = plain({ color: 0x5d8ee8, roughness: 0.5, transparent: true });
    const dome = new THREE.SphereGeometry(0.042, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2); dome.rotateX(Math.PI / 2); dome.scale(0.9, 1.2, 0.85); const rimg = new THREE.TorusGeometry(0.042, 0.0062, 12, 48); rimg.scale(0.9, 1.2, 1); const port = new THREE.CylinderGeometry(0.011, 0.013, 0.026, 20); port.rotateX(Math.PI / 2); port.translate(0, 0, 0.044);
    o.maskMats = [mm, rimm]; o.mask.add(new THREE.Mesh(dome, mm), new THREE.Mesh(rimg, rimm), new THREE.Mesh(port, rimm)); o.mask.position.set(0, 1.536, 0.094); pt.add(o.mask);
    // shoulder bolster and head ring, in table coordinates
    const towel = plain({ color: 0x3b6bd4, roughness: 0.92 });
    o.bolster = new THREE.Group(); const roll = new THREE.CylinderGeometry(0.034, 0.034, 0.47, 40); roll.rotateX(Math.PI / 2); o.bolster.add(new THREE.Mesh(roll, towel));
    for (const z of [-0.236, 0.236]) for (const rr of [0.012, 0.024]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0022, 8, 40), plain({ color: 0x9fbcf5 })); ring.position.z = z; o.bolster.add(ring); }
    tab.add(o.bolster);
    const torus = new THREE.TorusGeometry(0.058, 0.021, 20, 56); torus.rotateX(Math.PI / 2); o.ring = new THREE.Mesh(torus, plain({ color: 0x5f86d8, roughness: 0.34 })); tab.add(o.ring);
    // where the back of the head is, and how far the neck must be extended for it to rest in the ring
    const a = o.skinGeo.getAttribute('position'); const occ = new THREE.Vector3(0, 1.6, 0);
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); if (Math.abs(x) < 0.02 && y > 1.55 && y < 1.66 && z < occ.z) occ.set(x, y, z); }
    const height = e => toTable(posePoint(occ, { ext: e, turn: 0, lift: 0.065 })).y;
    const solve = h => { let lo = 0, hi = 0.6; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (height(m) > h) lo = m; else hi = m; } return Math.max(8 * DEG, Math.min(28 * DEG, lo)); };
    preop.E1 = solve(0.006); preop.E2 = Math.min(preop.E1 - 3 * DEG, solve(0.024)); o.ringX = toTable(posePoint(occ, { ext: preop.E2, turn: 0, lift: 0.065 })).x;
    // surgical drapes: one over the body, one wrapped round the head
    const cloth = poseMat({ color: 0x3f78b8, roughness: 0.95, side: THREE.DoubleSide });
    o.drape = drapeBuild(bodyField(o.skinGeo)); o.drapeMesh = add(o.drape.geo, cloth);
    const nr = o.skinGeo.getAttribute('normal'), si = o.skinGeo.index.array, wp = [], wi = [], seen = new Map();
    for (let t = 0; t < si.length; t += 3) {
      let y = 0, z = 0, x = 0; for (let e = 0; e < 3; e++) { x += a.getX(si[t + e]) / 3; y += a.getY(si[t + e]) / 3; z += a.getZ(si[t + e]) / 3; }
      if (!(y > 1.627 - 0.5 * Math.max(0, -z - 0.005) * (Math.abs(x) < 0.07 ? 1 : 0.25))) continue;
      for (let e = 0; e < 3; e++) { const v = si[t + e]; let j = seen.get(v); if (j === undefined) { j = wp.length / 3; seen.set(v, j); wp.push(a.getX(v) + nr.getX(v) * 0.0042, a.getY(v) + nr.getY(v) * 0.0042, a.getZ(v) + nr.getZ(v) * 0.0042); } wi.push(j); }
    }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setIndex(wi); wg.computeVertexNormals();
    o.wrapMat = poseMat({ color: 0x4a86c8, roughness: 0.95, side: THREE.DoubleSide, transparent: true }); o.wrap = add(wg, o.wrapMat);
    // angle markers
    o.extA = rod(tab, 0x7a89a8, 0.0022); o.extB = rod(tab, 0x1e5eea, 0.0032); o.extArc = new THREE.Mesh(undefined, o.extB.material); o.extArc.renderOrder = 20; tab.add(o.extArc);
    o.tiltA = rod(scene, 0x7a89a8, 0.004); o.tiltB = rod(scene, 0x1e5eea, 0.0055); o.tiltArc = new THREE.Mesh(undefined, o.tiltB.material); o.tiltArc.renderOrder = 20; scene.add(o.tiltArc);
    preop.o = o;
  });
  preop.ready.catch(() => { preop.ready = null; });
  return preop.ready;
}

/* ---- the beats: what each line of the intro does. u runs 0..1; earlier beats are applied complete, so any moment can be shown ---- */
const seg = (u, a, b) => sstep(a, b, u);
const PRE_ANIM = {
  intubate: { dur: 9, cam: [[0, 0.22, { t: [-0.115, 0.15, 0], az: 0.2, el: 0.17, d: 1.02 }]], set(u, S) {
    S.maskA = seg(u, 0.07, 0.14) * (1 - seg(u, 0.37, 0.45)); S.mask = seg(u, 0.1, 0.27) * (1 - seg(u, 0.35, 0.45)); S.eyes = seg(u, 0.3, 0.33);
    S.skinA = 1 - 0.67 * seg(u, 0.4, 0.5); S.tube = seg(u, 0.5, 0.77); S.cuff = seg(u, 0.77, 0.83); S.circuit = seg(u, 0.83, 0.91); S.vent = seg(u, 0.88, 0.96); } },
  bolster: { dur: 6, cam: [[0, 0.25, { t: [-0.02, 0.1, 0], az: 0.16, el: 0.2, d: 1.22 }]], set(u, S) {
    S.bolster = seg(u, 0.24, 0.5); S.lift = 0.065 * seg(u, 0.46, 0.7); S.ext = preop.E1 * seg(u, 0.5, 0.84); S.extMark = seg(u, 0.62, 0.72); } },
  ring: { dur: 5, cam: [[0, 0.28, { t: [-0.13, 0.07, 0], az: -0.5, el: 0.3, d: 0.98 }]], set(u, S) {
    S.ring = seg(u, 0.24, 0.55); S.ext = preop.E1 + (preop.E2 - preop.E1) * seg(u, 0.5, 0.76); } },
  tilt: { dur: 7.5, cam: [[0, 0.2, { t: [0.42, 0.1, 0], az: 0.02, el: 0.05, d: 3.55 }]], set(u, S) {
    S.tiltMark = seg(u, 0.18, 0.24); S.inset = seg(u, 0.12, 0.2); S.tilt = 30 * DEG * seg(u, 0.26, 0.64); S.fill = 1 - seg(u, 0.36, 0.9); } },
  drape: { dur: 9, cam: [[0, 0.16, { t: [0.34, 0.08, 0], az: 0.66, el: 0.6, d: 2.5 }], [0.53, 0.66, { t: [-0.12, 0.13, 0], az: -0.62, el: 0.72, d: 0.98 }]], set(u, S) {
    S.drape = seg(u, 0.1, 0.52); S.wrap = seg(u, 0.5, 0.6); S.turn = u > 0.66 ? 0.6 * Math.sin(Math.PI * 2 * Math.min(1, (u - 0.66) / 0.32)) : 0; } },
  noabx: { dur: 5.5, cam: [[0, 0.4, { t: [0.4, 0.07, 0], az: 0.46, el: 0.36, d: 3.0 }]], set(u, S) { S.abx = seg(u, 0.18, 0.72); } },
};
const PRE_START = { t: [0.3, 0.07, 0], az: 0.52, el: 0.34, d: 2.7 };
function preopState(i, u) {
  const B = preop.intro.beats, S = { mask: 0, maskA: 0, eyes: 0, skinA: 1, tube: 0, cuff: 0, circuit: 0, vent: 0, bolster: 0, lift: 0, ext: 0, extMark: 0, ring: 0, tiltMark: 0, inset: 0, tilt: 0, fill: 1, drape: 0, wrap: 0, turn: 0, abx: 0 };
  for (let k = 0; k < i; k++) PRE_ANIM[B[k].anim].set(1, S);
  Object.assign(S, { maskA: 0, skinA: 1, extMark: 0, tiltMark: 0, inset: 0, abx: 0 }); // these belong to their own beat only
  PRE_ANIM[B[i].anim].set(u, S); return S;
}
function preopCamSpec(i, u) {
  const B = preop.intro.beats; let c = PRE_START;
  for (let k = 0; k < i; k++) { const keys = PRE_ANIM[B[k].anim].cam; c = keys[keys.length - 1][2]; }
  for (const [a, b, to] of PRE_ANIM[B[i].anim].cam) { const f = sstep(a, b, u); if (f > 0) c = { t: c.t.map((v, j) => v + (to.t[j] - v) * f), az: c.az + (to.az - c.az) * f, el: c.el + (to.el - c.el) * f, d: c.d + (to.d - c.d) * f }; }
  return c;
}
function preopPose(S) { // put the scene into a state
  const o = preop.o;
  PU.uExt.value = S.ext; PU.uTurn.value = S.turn; PU.uLift.value = S.lift; PU.uBreath.value = S.vent * 0.0075 * (0.5 - 0.5 * Math.cos(preop.time * 2.1));
  o.tilt.rotation.z = -S.tilt;
  o.bolster.visible = S.bolster > 0.001; o.bolster.position.set(0.1, 0.035 + 0.05 * (1 - sstep(0.7, 1, S.bolster)), 0.8 * (1 - S.bolster));
  o.ring.visible = S.ring > 0.001; o.ring.position.set(o.ringX - 0.42 * (1 - S.ring), 0.021, 0);
  const n = Math.floor(S.tube * 150); o.tube.visible = n > 0; o.tube.geometry.setDrawRange(0, n * 14 * 6);
  o.conn.visible = S.tube > 0.02; o.hose.visible = S.circuit > 0.001; o.hose.geometry.setDrawRange(0, Math.floor(S.circuit * 150) * 12 * 6);
  o.cuff.visible = S.cuff > 0.001 && S.skinA < 0.98; o.cuff.scale.setScalar(Math.max(0.001, S.cuff)); o.strip.visible = S.circuit > 0.5;
  o.eyes.forEach(m => { m.visible = S.eyes > 0.5; });
  o.mask.visible = S.maskA > 0.001; o.mask.position.z = 0.094 + 0.12 * (1 - S.mask); o.maskMats[0].opacity = 0.45 * S.maskA; o.maskMats[1].opacity = S.maskA;
  const ghost = S.skinA < 0.98; o.skin.material = ghost ? o.skinGhost : o.skinSolid; o.skinGhost.opacity = S.skinA; o.lid.opacity = ghost ? S.skinA : 1; o.body.forEach(m => { if (m.userData.gown) m.material = ghost ? o.gownGhost : o.gown; }); o.gownGhost.opacity = 0.35 + 0.65 * Math.max(0, (S.skinA - 0.33) / 0.67); o.airway.forEach(m => { m.visible = ghost; }); o.veins.forEach(m => { m.visible = false; });
  o.body[0].visible = S.drape < 0.985; // once the drape is down nothing of the gown should show at the neck
  o.drapeMesh.visible = S.drape > 0.001; if (o.drapeMesh.visible) drapeSet(o.drape, S.drape);
  o.wrap.visible = S.wrap > 0.001; o.wrapMat.opacity = S.wrap; o.wrapMat.transparent = true;
  // extension: the line of the head before and after
  const showE = S.extMark > 0.01; o.extA.visible = o.extB.visible = o.extArc.visible = showE;
  if (showE) { const c = toTable(posePoint(NECK, S)); c.z = 0.15; const L = 0.36, e1 = c.clone().add(new THREE.Vector3(-L, 0, 0)), e2 = c.clone().add(new THREE.Vector3(-L * Math.cos(S.ext), -L * Math.sin(S.ext), 0)); rodSet(o.extA, c, e1); rodSet(o.extB, c, e2); arcSet(o.extArc, c, 0.29, Math.PI, Math.PI + Math.max(0.01, S.ext)); }
  // tilt: the table against the horizontal
  const showT = S.tiltMark > 0.01; o.tiltA.visible = o.tiltB.visible = o.tiltArc.visible = showT;
  if (showT) { const c = new THREE.Vector3(0.62, -0.1, 0.34), L = 1.16; rodSet(o.tiltA, c, c.clone().add(new THREE.Vector3(-L, 0, 0))); rodSet(o.tiltB, c, c.clone().add(new THREE.Vector3(-L * Math.cos(S.tilt), L * Math.sin(S.tilt), 0))); arcSet(o.tiltArc, c, 0.98, Math.PI - Math.max(0.01, S.tilt), Math.PI); }
  preop.scene.updateMatrixWorld(true);
}
const preopWorld = (p, S) => preop.o.tab.localToWorld(toTable(posePoint(p, S)));
const preopEl = id => document.getElementById(id);
function preopScreen(v, w, h) { const q = v.clone().project(preop.cam); return [(q.x + 1) / 2 * w, (1 - q.y) / 2 * h]; }
function preopRender() {
  if (!preop.o) return;
  const S = preopState(preop.i, preop.u), c = preopCamSpec(preop.i, preop.u), cam = preop.cam, w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
  preopPose(S);
  const fit = Math.max(1, Math.min(2.4, 1.45 / (w / h))), t = preop.o.tab.localToWorld(new THREE.Vector3(...c.t)), az = c.az + preop.dragAz, el = Math.max(-0.05, Math.min(1.45, c.el + preop.dragEl)), d = c.d * fit;
  cam.aspect = w / h; cam.up.set(0, 1, 0); cam.position.set(t.x + d * Math.cos(el) * Math.sin(az), t.y + d * Math.sin(el), t.z + d * Math.cos(el) * Math.cos(az)); cam.lookAt(t); cam.setViewOffset(w, h, 0, h * 0.11, w, h); cam.updateMatrixWorld(true);
  renderer.setClearColor(0x000000, 0); renderer.render(preop.scene, cam);
  // labels that sit on the scene
  const tag = (id, show, v) => { const e = preopEl(id); e.hidden = !show; if (show) { const [x, y] = preopScreen(v, w, h), half = e.offsetWidth / 2 + 8; e.style.left = Math.max(half, Math.min(w - half, x)) + 'px'; e.style.top = y + 'px'; } };
  tag('po-angle', S.tiltMark > 0.5, new THREE.Vector3(0.62 - 1.06 * Math.cos(S.tilt / 2), -0.1 + 1.06 * Math.sin(S.tilt / 2), 0.34)); preopEl('po-angle').textContent = Math.round(S.tilt / DEG) + '° head-up';
  tag('po-ext', S.extMark > 0.5, preop.o.tab.localToWorld(toTable(posePoint(NECK, S)).add(new THREE.Vector3(-0.37, -0.02, 0.15))));
  const abx = preopEl('po-abx'); abx.toggleAttribute('hidden', preop.ended || preop.intro.beats[preop.i].anim !== 'noabx'); if (!abx.hasAttribute('hidden')) { preopEl('po-ring').style.strokeDashoffset = 327 * (1 - Math.min(1, S.abx / 0.65)); preopEl('po-slash').style.strokeDashoffset = 102 * (1 - Math.max(0, (S.abx - 0.65) / 0.35)); }
  // a close view of the neck veins while the table tilts
  const box = preopEl('po-inset'); box.hidden = S.inset < 0.5;
  if (!box.hidden) {
    const narrow = w < 700, s = Math.round(Math.min(w * (narrow ? 0.46 : 0.26), h * 0.36)), x = w - s - (narrow ? 12 : 36), y = narrow ? 64 : 76, o = preop.o, ic = preop.inset;
    box.style.cssText = `left:${x}px;top:${y}px;width:${s}px;height:${s}px`; preopEl('po-fill').style.height = (18 + 82 * S.fill) + '%';
    o.fill.value = -0.0004 + 0.0019 * S.fill; o.veinMat.color.setHex(0x2f5fd0).lerp(new THREE.Color(0x8ea9dc), 1 - S.fill).convertSRGBToLinear();
    o.skin.material = o.skinGhost; o.skinGhost.opacity = 0.24; o.body.forEach(m => { m.visible = false; }); o.bolster.visible = false; o.ring.visible = false; o.veins.forEach(m => { m.visible = true; }); o.airway.forEach(m => { m.visible = true; });
    const hidden = [o.tiltA, o.tiltB, o.tiltArc]; hidden.forEach(m => { m.visible = false; });
    const at = preopWorld(new THREE.Vector3(0, 1.462, 0.008), S), front = preopWorld(new THREE.Vector3(0, 1.462, 0.108), S).sub(at).normalize(), up = preopWorld(new THREE.Vector3(0, 1.51, 0.008), S).sub(at).normalize();
    ic.position.copy(at).addScaledVector(front, 0.43); ic.up.copy(up); ic.lookAt(at);
    renderer.setScissorTest(true); renderer.setViewport(x, h - y - s, s, s); renderer.setScissor(x, h - y - s, s, s); renderer.setClearColor(isDark() ? 0x111c34 : 0xe4ecfa, 1); renderer.render(preop.scene, ic);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.setClearColor(0x000000, 0); o.body.forEach(m => { m.visible = true; }); o.body[0].visible = S.drape < 0.985;
  }
  preopBars();
}

/* ---- playing it ---- */
function preopBars() { const bars = preopEl('po-bars').children; for (let k = 0; k < bars.length; k++) bars[k].firstChild.style.width = (preop.ended || k < preop.i ? 100 : k === preop.i ? preop.u * 100 : 0) + '%'; }
function preopText() {
  const I = preop.intro, n = I.beats.length;
  preopEl('po-count').textContent = preop.ended ? 'Ready' : `${preop.i + 1} / ${n}`;
  const t = preopEl('po-text'); t.innerHTML = ''; const s = document.createElement('span'); s.textContent = preop.ended ? I.done : I.beats[preop.i].text; t.appendChild(s);
  preopEl('po-back').hidden = preop.ended; preopEl('po-play').hidden = preop.ended; preopEl('po-next').hidden = preop.ended; preopEl('po-skip').hidden = preop.ended;
  preopEl('po-replay').hidden = !preop.ended; preopEl('po-begin').hidden = !preop.ended; preopEl('po-begin').textContent = I.begin;
  preopEl('po-back').disabled = preop.i === 0; preopEl('po-play').textContent = preop.playing ? 'Pause' : 'Play';
}
function preopGo(k) {
  const n = preop.intro.beats.length; preop.dragAz = preop.dragEl = 0; preop.hold = 0;
  if (k >= n) { preop.ended = true; preop.i = n - 1; preop.u = 1; } else { preop.ended = false; preop.i = Math.max(0, k); preop.u = reduceMotion.matches ? 1 : 0; }
  preopText(); preopRender(); if (preop.ended) preopEl('po-begin').focus({ preventScroll: true });
}
function preopTick(ts) {
  if (!preop.on) return; preop.raf = requestAnimationFrame(preopTick);
  const dt = Math.max(0, Math.min(0.05, (ts - preop.last) / 1000)); preop.last = ts; preop.time += dt;
  if (preop.leaving) { preopLeaveFrame(dt); return; }
  if (!preop.o) return;
  if (preop.playing && !preop.ended && !reduceMotion.matches) {
    const dur = PRE_ANIM[preop.intro.beats[preop.i].anim].dur;
    if (preop.u < 1) preop.u = Math.min(1, preop.u + dt / dur); else { preop.hold += dt; if (preop.hold > 1.2) preopGo(preop.i + 1); }
  }
  preopRender();
}
function preopStart(intro) {
  preop.intro = intro; preop.on = true; preop.leaving = null; preop.ended = false; preop.playing = !reduceMotion.matches; preop.i = 0; preop.u = 0; preop.hold = 0; preop.time = 0;
  document.body.classList.add('preop-on'); const el = preopEl('preop'); el.hidden = false; el.classList.remove('leaving'); canvas.style.opacity = '';
  preopEl('po-bars').innerHTML = intro.beats.map((b, k) => `<button data-beat="${k}" aria-label="${esc(b.text)}"><i></i></button>`).join('');
  resize(); preopText(); preopEl('po-text').firstChild.textContent = preop.o ? intro.beats[0].text : 'Preparing the theatre…';
  renderer.clear();
  preopBuild().then(() => { if (!preop.on || preop.intro !== intro) return; preopText(); preop.last = performance.now(); preopRender(); }, err => { console.error(err); preopStop(); });
  cancelAnimationFrame(preop.raf); preop.last = performance.now(); preop.raf = requestAnimationFrame(preopTick);
}
function preopStop() {
  if (!preop.on) return; preop.on = false; preop.leaving = null; cancelAnimationFrame(preop.raf);
  document.body.classList.remove('preop-on'); preopEl('preop').hidden = true; canvas.style.opacity = ''; renderer.setScissorTest(false); renderer.setClearColor(0x000000, 0); resize(); needsRender = true;
}
function preopLeave() { // swing round to the surgeon's view of the neck, then hand over to the operative field
  if (!preop.on || preop.leaving) return;
  if (!preop.o || reduceMotion.matches) { preopStop(); return; }
  const cam = preop.cam, w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, from = cam.position.clone(), up0 = cam.up.clone();
  const look0 = from.clone().add(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(from.distanceTo(preop.o.tab.localToWorld(new THREE.Vector3(...preopCamSpec(preop.i, preop.u).t)))));
  preop.i = preop.intro.beats.length - 1; preop.u = 1; const S = preopState(preop.i, 1); preopPose(S);
  const sp = Math.sin(orbit.phi), dir = new THREE.Vector3(sp * Math.sin(orbit.theta), Math.cos(orbit.phi), sp * Math.cos(orbit.theta)), tg = orbit.target;
  const at = preopWorld(tg, S), rot = v => preop.o.tab.localToWorld(toTable(poseRotate(v.clone(), tg, S).add(new THREE.Vector3(0, 0, 0)))).sub(preop.o.tab.localToWorld(toTable(new THREE.Vector3()))).normalize();
  const to = at.clone().addScaledVector(rot(dir), orbit.dist), up1 = rot(new THREE.Vector3(0, 1, 0));
  preop.leaving = { t: 0, from, to, look0, look1: at, up0, up1, off: theatreOffset(h), S, fading: false };
  preopEl('preop').classList.add('leaving');
}
function preopLeaveFrame(dt) {
  const L = preop.leaving, cam = preop.cam; L.t = Math.min(1, L.t + dt / 1.5); const f = sstep(0, 1, L.t), w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
  preopPose(L.S); preopEl('po-inset').hidden = true; preopEl('po-abx').setAttribute('hidden', ''); preopEl('po-angle').hidden = true; preopEl('po-ext').hidden = true;
  cam.aspect = w / h; cam.position.lerpVectors(L.from, L.to, f); cam.up.lerpVectors(L.up0, L.up1, f).normalize(); cam.lookAt(L.look0.clone().lerp(L.look1, f)); cam.setViewOffset(w, h, L.off[0] * f, h * 0.11 * (1 - f) + L.off[1] * f, w, h); cam.updateMatrixWorld(true);
  renderer.render(preop.scene, cam);
  if (L.t >= 1 && !L.fading) { L.fading = true; canvas.style.transition = 'opacity .3s'; canvas.style.opacity = '0'; setTimeout(() => { if (preop.leaving !== L) return; preopStop(); canvas.style.opacity = '0'; renderer.render(scene, camera); requestAnimationFrame(() => { canvas.style.transition = 'opacity .5s'; canvas.style.opacity = '1'; setTimeout(() => { canvas.style.transition = ''; canvas.style.opacity = ''; }, 550); }); }, 310); }
}
document.getElementById('preop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || preop.leaving) return;
  if (b.id === 'po-back') preopGo(preop.i - 1); else if (b.id === 'po-next') { preop.playing = !reduceMotion.matches; preopGo(preop.i + 1); }
  else if (b.id === 'po-play') { preop.playing = !preop.playing; b.textContent = preop.playing ? 'Pause' : 'Play'; }
  else if (b.id === 'po-skip' || b.id === 'po-begin') preopLeave(); else if (b.id === 'po-replay') { preop.playing = !reduceMotion.matches; preopGo(0); }
  else if (b.dataset.beat !== undefined) preopGo(+b.dataset.beat);
});
{ let held = null; const el = document.getElementById('preop'); // drag to look round the patient
  el.addEventListener('pointerdown', e => { if (e.target.closest('button') || e.target.closest('.po-foot')) return; held = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (!held) return; preop.dragAz -= (e.clientX - held[0]) * 0.006; preop.dragEl += (e.clientY - held[1]) * 0.004; held = [e.clientX, e.clientY]; if (preop.o) preopRender(); });
  el.addEventListener('pointerup', () => { held = null; }); el.addEventListener('pointercancel', () => { held = null; });
}
document.getElementById('th-exit').addEventListener('click', () => { surgLeave(); });
document.getElementById('th-full').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); });
if (!document.fullscreenEnabled) document.getElementById('th-full').hidden = true;

