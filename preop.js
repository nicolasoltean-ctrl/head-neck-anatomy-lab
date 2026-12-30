/* ---------- Theatre: a simulation case takes the whole screen ----------
   Inlined into the page by build3d.py (placeholder __PREOP__). Starting a simulation case grows the 3D stage out of its place to
   fill the window; the operating panel floats over it. If the case's first step has an "intro", it plays first: an operating table
   with the patient on it, one animation and one line of text for each thing done before the incision. */
const theatre = { on: false, scrollY: 0 };
const theatrePanelW = () => (window.innerWidth > 760 ? Math.min(380, window.innerWidth - 24) + 12 : 0);
const theatreOffset = h => (theatrePanelW() ? [theatrePanelW() / 2, 0] : [0, h * 0.25]); // the panel sits at the right, or along the bottom on a narrow screen
function theatreEnter() {
  if (theatre.on) return;
  const from = stageEl.getBoundingClientRect(); theatre.on = true; theatre.scrollY = window.scrollY;
  document.body.classList.add('theatre'); resize();
  if (!reduceMotion.matches && stageEl.animate) {
    const to = stageEl.getBoundingClientRect(); // the stage is now the whole window: reveal it outwards from where it was
    stageEl.animate([{ clipPath: `inset(${from.top - to.top}px ${to.right - from.right}px ${to.bottom - from.bottom}px ${from.left - to.left}px round 18px)` }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 850, easing: 'cubic-bezier(.65,0,.2,1)' });
  }
}
function theatreExit() {
  if (!theatre.on) return;
  preopStop(); theatreAnatomy(false); theatre.on = false; document.body.classList.remove('theatre');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  resize(); window.scrollTo(0, theatre.scrollY); setView('front');
  if (!reduceMotion.matches && stageEl.animate) stageEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450 });
}
function launchCase(id, k) { // open a procedure at step k; simulation cases go to the theatre, and step 1 begins with its intro
  const P = PROCS.find(p => p.id === id); if (!P) return;
  surgStart(id); if (k) surgGo(k);
  if (!P.sim || !P.steps[0].intro) return;
  document.getElementById('th-title').textContent = P.name; theatreEnter(); preop.intro = P.steps[0].intro;
  if (!k) preopStart(P.steps[0].intro); else preopStop();
  preopBuild().then(() => { if (!theatre.on || !surg.proc || surg.proc.id !== id || theatre.posed) return; theatreAnatomy(true); surgApply(); });
}

/* ---------- The patient on the table ----------
   World: the table top is y = 0, the patient lies on their back with the head towards -x, so the default camera (+z) sees the
   right side. The patient is built in the atlas's own coordinates (up +y, anterior +z) and laid down by one matrix. Neck
   extension, head turning, the bolster's lift and chest movement are done in the vertex shader of every patient material. */
const LIFT = 0.078; // how far the shoulder roll raises the upper back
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
const SKINU = { uWin: { value: new THREE.Vector3(0, 1.437, 0.0035) }, uWinX: { value: 0 }, uMark: { value: 0 }, uCut: { value: 0 }, uShut: { value: 0 }, uDress: { value: 0 }, uPrep: { value: 0 } };
const INC = 0.026; // half the incision: a curve of about 5 cm, two fingerbreadths above the sternal notch, concave towards the chin
function woundShape(o, dx, dy) { const f = sstep(0.1, 1, o); return { cx: dx * f, cy: 1.437 + 0.011 * o + dy * f, w: o > 0.001 ? INC + 0.0095 * f : 0, h: 0.0032 + 0.0233 * f }; } // from a gaping cut to the retractor's diamond: about 7 cm across and, with the neck extended, 7-8 cm head to foot
const FIELD_GLSL = `if (uPrep > 0.001 && vP.y < 1.545 && vP.z > -0.075) { float d = length(vec2(vP.x * 0.9, vP.y - 1.45)); float k = smoothstep(0.0, 0.02, uPrep * 0.23 - d + 0.004 * sin(vP.x * 380.0 + vP.y * 150.0)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.0, 0.56, 0.2) + vec3(0.08, 0.02, 0.0), 0.62 * k); } // alcoholic chlorhexidine, tinted orange, from the lower lip to the nipple line
if (vP.z > 0.0 && vP.y > 1.34 && vP.y < 1.52) { // the operative field, drawn on the skin in its resting coordinates
  float arc = abs(vP.y - (1.437 + 3.0 * vP.x * vP.x));
  if (uWin.x > 0.001 && vP.z < 0.062) { float r = pow(pow(abs(vP.x - uWinX) / uWin.x, 1.6) + pow(abs(vP.y - uWin.y) / uWin.z, 1.6), 0.625); if (r < 1.0) discard; float rim = (r - 1.0) * min(uWin.x, uWin.z); if (rim < 0.0021) diffuseColor.rgb = vec3(0.70, 0.43, 0.07); else if (rim < 0.0031) diffuseColor.rgb = vec3(0.40, 0.07, 0.05); }
  else if (abs(vP.x) < ${INC.toFixed(4)}) { if (uShut > 0.5) { if (arc < 0.0006) diffuseColor.rgb = vec3(0.30, 0.07, 0.06); } else if (uCut > 0.5) { if (arc < 0.0011) diffuseColor.rgb = vec3(0.20, 0.008, 0.008); } else if (uMark > 0.5 && arc < 0.00065) diffuseColor.rgb = vec3(0.07, 0.012, 0.2); }
  if (uDress > 0.5 && abs(vP.x) < 0.034 && arc < 0.0085) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.8, 0.84), arc < 0.0032 && abs(vP.x) < 0.03 ? 0.94 : 0.38); // light dressing: a narrow pad under clear film
}`;
function skinMat(opts, trim) { // trim: the neck's skin stops here and the chest sheet takes over, which hides its ragged lower edge
  const m = poseMat(opts), posed = m.onBeforeCompile;
  m.onBeforeCompile = sh => { posed(sh); Object.assign(sh.uniforms, SKINU); sh.vertexShader = 'varying vec3 vP;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvP = position;'); sh.fragmentShader = 'varying vec3 vP;\nuniform vec3 uWin; uniform float uWinX, uMark, uCut, uShut, uDress, uPrep;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + (trim ? 'if (vP.y < 1.416 && vP.z > 0.0) discard;\n' : '') + FIELD_GLSL); };
  m.customProgramCacheKey = () => (trim ? 'pose-skin-neck' : 'pose-skin'); return m;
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
function torsoGeo(y0, y1, grow) {
  const rows = [];
  for (let i = 0; i <= 60; i++) {
    const y = y0 + (y1 - y0) * i / 60, [w, f, b] = torsoAt(y), hw = w + (grow || 0), zf = f + (grow || 0), zb = b - (grow || 0), zc = (zf + zb) / 2, hz = (zf - zb) / 2, e = 2 / 2.7;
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
const LEGS = [[0.086, 0.9, -0.03], [0.093, 0.5, -0.03], [0.095, 0.09, -0.07]], LEG_R = [0.078, 0.055, 0.034]; // knees a little bent over a pillow
const HAND = [[0.232, 1.0, -0.07], [0.237, 0.9, -0.078], [0.238, 0.85, -0.083]], HAND_R = [0.027, 0.022, 0.018];
const side = (pts, s) => pts.map(p => [s * p[0], p[1], p[2]]);
function chestSurface(skinGeo) { // fits the skin of the lower neck over the atlas, and makes the skin of the upper chest (bare once the gown is pulled down)
  const cell = 0.006, X0 = -0.174, Y0 = 1.254, NX = 59, NY = 36, high = new Float32Array(NX * NY).fill(-0.2), key = (x, y) => Math.round(x / cell) + ',' + Math.round(y / cell);
  meshes.forEach(m => { const sys = m.userData.system; if (sys !== 'muscle' && sys !== 'bone') return; const p = m.userData.atlas || m.geometry.getAttribute('position').array; for (let i = 0; i < p.length; i += 3) { const c = Math.round((p[i] - X0) / cell), r = Math.round((p[i + 1] - Y0) / cell), z = p[i + 2]; if (c < 0 || r < 0 || c >= NX || r >= NY || z < 0) continue; if (z > high[r * NX + c]) high[r * NX + c] = z; } });
  const filter = (src, reach, f) => { const out = new Float32Array(src.length); for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) { const v = []; for (let dr = -reach; dr <= reach; dr++) for (let dc = -reach; dc <= reach; dc++) v.push(src[Math.max(0, Math.min(NY - 1, r + dr)) * NX + Math.max(0, Math.min(NX - 1, c + dc))]); out[r * NX + c] = f(v); } return out; };
  let top = filter(high, 2, v => Math.max(...v)); for (let k = 0; k < 2; k++) top = filter(top, 2, v => v.reduce((a, b) => a + Math.max(b, -0.02), 0) / v.length); // spread, then smoothed, so the skin does not take on every ridge below it
  const cover = (x, y) => { const fx = Math.max(0, Math.min(NX - 1.001, (x - X0) / cell)), fy = Math.max(0, Math.min(NY - 1.001, (y - Y0) / cell)), c = Math.floor(fx), r = Math.floor(fy), u = fx - c, w = fy - r, at = (i, j) => top[(r + j) * NX + c + i]; return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - w) + (at(0, 1) * (1 - u) + at(1, 1) * u) * w + 0.0034; }; // the least the skin must be, in front of muscle and bone
  const skin = skinGeo.clone(), a = skin.getAttribute('position'), low = new Map();
  for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); if (y > 1.446 || z < 0.012) continue; const lift = Math.max(0, cover(x, y) - z) * (1 - sstep(1.43, 1.446, y)); if (lift) a.setZ(i, z + lift); const k = key(x, y); if (y >= 1.414 && !(low.get(k) <= a.getZ(i))) low.set(k, a.getZ(i)); }
  skin.computeVertexNormals();
  const C = 60, R = 40, g = [];
  for (let r = 0; r <= R; r++) for (let c = 0; c <= C; c++) {
    const y = 1.278 + (1.43 - 1.278) * r / R, [hw, zf, zb] = torsoAt(y), x = (c / C * 2 - 1) * Math.min(0.15, hw * 0.97);
    const base = (zf + zb) / 2 + (zf - zb) / 2 * Math.pow(1 - Math.pow(Math.abs(x) / hw, 2.7), 1 / 2.7) + 0.0014, need = Math.max(base, cover(x, y));
    g.push({ x, y, need, z: need, under: low.get(key(x, y)) });
  }
  for (let k = 0; k < 80; k++) for (let r = 1; r < R; r++) for (let c = 1; c < C; c++) { const i = r * (C + 1) + c; g[i].z = Math.max(g[i].need, (g[i - 1].z + g[i + 1].z + g[i - C - 1].z + g[i + C + 1].z) / 4); }
  g.forEach(v => { if (v.under !== undefined) v.z = Math.min(v.z, v.under - 0.0012); }); // where the neck's skin already covers, the chest sheet passes just beneath it
  const idx = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const i = r * (C + 1) + c; idx.push(i, i + 1, i + C + 1, i + 1, i + C + 2, i + C + 1); }
  const chest = new THREE.BufferGeometry(); chest.setAttribute('position', new THREE.Float32BufferAttribute(g.flatMap(v => [v.x, v.y, v.z]), 3)); chest.setIndex(idx); chest.computeVertexNormals();
  return { skin, chest };
}
function bodyField(skinGeo, chest) { // highest anterior surface over a 1 cm grid, from the limbs and the skin of the upper chest
  const cell = 0.01, map = new Map(), put = (x, y, z) => { const k = Math.round(x / cell) + ',' + Math.round(y / cell); if (!(map.get(k) >= z)) map.set(k, z); };
  for (const [pts, rad] of [[ARMS, ARM_R], [LEGS, LEG_R], [HAND, HAND_R]]) for (const s of [1, -1]) {
    const c = new THREE.CatmullRomCurve3(side(pts, s).map(p => new THREE.Vector3(...p)));
    for (let i = 0; i <= 120; i++) { const u = i / 120, p = c.getPointAt(u), f = u * (rad.length - 1), j = Math.min(rad.length - 2, Math.floor(f)), r = rad[j] + (rad[j + 1] - rad[j]) * (f - j); for (let dx = -r; dx <= r; dx += cell / 2) put(p.x + dx, p.y, p.z + Math.sqrt(Math.max(0, r * r - dx * dx))); }
  }
  for (const geo of [skinGeo, chest]) { const a = geo.getAttribute('position'); for (let i = 0; i < a.count; i++) if (a.getY(i) < 1.512) put(a.getX(i), a.getY(i), a.getZ(i)); }
  for (const s of [1, -1]) for (let y = 0.89; y < 1.35; y += cell / 2) for (const x of [0.272, 0.281, 0.289]) put(s * x, y, -0.018); // the arm guards
  return (x, y) => { let z = -1; const i = Math.round(x / cell), j = Math.round(y / cell); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const v = map.get((i + di) + ',' + (j + dj)); if (v > z) z = v; } return z; };
}
function drapeHeight(x, y, field) { // the surface a cloth would rest on: trunk, limbs, skin, and otherwise the table
  const ax = Math.abs(x); let z = Math.max(-ZBACK + 0.006, field(x, y));
  if (y >= 0.84) { const [hw, zf, zb] = torsoAt(y); if (ax < hw) z = Math.max(z, (zf + zb) / 2 + (zf - zb) / 2 * Math.pow(1 - Math.pow(ax / hw, 2.7), 1 / 2.7)); }
  return z;
}
function skinTop(skinGeo, chest) { // the skin itself on a 4 mm grid: where the sheet is stuck down, it must not ride on the coarser height map and stand off the neck
  const cell = 0.004, map = new Map();
  for (const geo of [skinGeo, chest]) { const a = geo.getAttribute('position'); for (let i = 0; i < a.count; i++) { const y = a.getY(i), z = a.getZ(i); if (y < 1.3 || y > 1.52 || z < -0.05) continue; const k = Math.round(a.getX(i) / cell) + ',' + Math.round(y / cell); if (!(map.get(k) >= z)) map.set(k, z); } }
  return (x, y) => { const i = Math.round(x / cell), j = Math.round(y / cell); let z = map.get(i + ',' + j); if (z !== undefined) return z; let s = 0, n = 0; for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) { const v = map.get((i + di) + ',' + (j + dj)); if (v !== undefined) { s += v; n++; } } return n ? s / n : undefined; };
}
function drapeBuild(field, top) { // the thyroid sheet: rows from the neck to the shins, columns from one side of the table to the other
  const R = 120, C = 96, grid = [];
  for (let r = 0; r <= R; r++) {
    const row = [];
    for (let c = 0; c <= C; c++) {
      const s = c / C * 2 - 1, x = s * 0.43, top = 1.508 - 0.012 * sstep(0.075, 0.15, Math.abs(x)), y = top + (0.12 - top) * r / R, low = drapeHeight(x, y, field) + (y < 0.83 && Math.abs(x) < 0.28 ? 0.012 : 0); row.push({ x, y, z: low, low, t: r / R });
    }
    grid.push(row);
  }
  for (let k = 0; k < 14; k++) for (let r = 1; r < R; r++) for (let c = 1; c < C; c++) { const g = grid[r][c]; g.z = Math.max(g.low, (grid[r - 1][c].z + grid[r + 1][c].z + grid[r][c - 1].z + grid[r][c + 1].z) / 4); } // cloth bridges hollows
  const flat = grid.flat().map(g => { const hug = (1 - sstep(1.2, 2.1, inWindow(g.x, g.y))) * (1 - sstep(0.07, 0.1, Math.abs(g.x))), on = top(g.x, g.y), stuck = on === undefined ? g.low + 0.0055 : on + 0.0034; let x = g.x, z = g.z + 0.0085 + (stuck - g.z - 0.0085) * hug + 0.0017 * (1 - hug) * Math.sin(g.y * 55 + g.x * 23) * Math.sin(g.x * 71); /* round the window the sheet is stuck down to the skin */ const over = Math.abs(x) - 0.292; if (over > 0) { x = Math.sign(x) * (0.306 + over * 0.14 + 0.005 * Math.sin(g.y * 38) * Math.min(1, over * 14)); z = Math.min(z, -ZBACK + 0.002 - over * 1.7); } return { x, y: g.y, z, t: g.t }; });
  const idx = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const a = r * (C + 1) + c; idx.push(a, a + C + 1, a + 1, a + 1, a + C + 1, a + C + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(flat.length * 3), 3)); geo.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(flat.flatMap(g => [g.x, g.y, g.z])), 3)); geo.setIndex(idx);
  return { geo, flat, at: -1 };
}
const WIN = { x: 0.066, y: 1.4415, h: 0.0555, p: 1.35 }; // the drape's diamond window, corners and sides a little rounded so it clears the wound however it is drawn; about 13 cm across
const inWindow = (x, y) => Math.pow(Math.pow(Math.abs(x) / WIN.x, WIN.p) + Math.pow(Math.abs(y - WIN.y) / WIN.h, WIN.p), 1 / WIN.p);
function drapeMat(opts, attr) { // a drape cloth with the window cut out; the skin-hugging surround (not the sheet) carries the adhesive border
  const m = poseMat(opts), posed = m.onBeforeCompile;
  m.onBeforeCompile = sh => { posed(sh); sh.vertexShader = (attr ? 'attribute vec3 rest;\n' : '') + 'varying vec3 vR;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>\nvR = ${attr ? 'rest' : 'position'};`); sh.fragmentShader = 'varying vec3 vR;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\nfloat k = pow(pow(abs(vR.x) / ${WIN.x.toFixed(4)}, ${WIN.p.toFixed(2)}) + pow(abs(vR.y - ${WIN.y.toFixed(4)}) / ${WIN.h.toFixed(4)}, ${WIN.p.toFixed(2)}), ${(1 / WIN.p).toFixed(4)}); if (vR.z > -0.06) { if (k < ${attr ? '1.065' : '1.0'}) discard; ${attr ? '' : 'if (k < 1.075) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.42, 0.68), 0.65); '}}`); };
  m.customProgramCacheKey = () => 'pose-drape-' + (attr ? 'a' : 'p'); return m;
}
function skinPiece(skinGeo, keep, lift) { // part of the skin surface, raised a little: caps, towels and film that hug the patient
  const a = skinGeo.getAttribute('position'), nr = skinGeo.getAttribute('normal'), si = skinGeo.index.array, wp = [], wi = [], seen = new Map();
  for (let t = 0; t < si.length; t += 3) {
    let x = 0, y = 0, z = 0; for (let e = 0; e < 3; e++) { x += a.getX(si[t + e]) / 3; y += a.getY(si[t + e]) / 3; z += a.getZ(si[t + e]) / 3; }
    if (!keep(x, y, z)) continue;
    for (let e = 0; e < 3; e++) { const v = si[t + e]; let j = seen.get(v); if (j === undefined) { j = wp.length / 3; seen.set(v, j); wp.push(a.getX(v) + nr.getX(v) * lift, a.getY(v) + nr.getY(v) * lift, a.getZ(v) + nr.getZ(v) * lift); } wi.push(j); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); g.setIndex(wi); g.computeVertexNormals(); return g;
}
const scalp = (x, y, z) => y > 1.627 - 0.5 * Math.max(0, -z - 0.005) * (1 - 0.75 * sstep(0.055, 0.085, Math.abs(x)));
function scalpMat(opts) { // caps and head wraps: the piece is cut a little large and trimmed here, so its edge is smooth
  const m = poseMat(opts), posed = m.onBeforeCompile;
  m.onBeforeCompile = sh => { posed(sh); sh.vertexShader = 'varying vec3 vS;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvS = position;'); sh.fragmentShader = 'varying vec3 vS;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (vS.y < 1.627 - 0.5 * max(0.0, -vS.z - 0.005) * (1.0 - 0.75 * smoothstep(0.055, 0.085, abs(vS.x)))) discard;'); };
  m.customProgramCacheKey = () => 'pose-scalp'; return m;
}
const nearScalp = (x, y, z) => scalp(x, y + 0.016, z);
function drapeSet(D, d) { // d 0..1: the cloth settles in a wave from the feet up to the neck
  if (Math.abs(D.at - d) < 1e-4) return; D.at = d;
  const p = D.geo.getAttribute('position');
  D.flat.forEach((g, i) => { const q = sstep(0, 1, (d - (1 - g.t) * 0.62) / 0.38), up = 1 - q; p.setXYZ(i, g.x * (1 - 0.35 * up), g.y - 0.05 * up, g.z + 0.3 * up + 0.025 * up * Math.sin(g.t * 17 + g.x * 20)); });
  p.needsUpdate = true; D.geo.computeVertexNormals();
}
function rod(parent, color, r) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })); m.renderOrder = 20; parent.add(m); return m; }
function rodSet(m, a, b) { const d = b.clone().sub(a), l = d.length(); m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); }
function arcSet(m, c, r, a0, a1) { if (m.geometry) m.geometry.dispose(); const pts = Array.from({ length: 24 }, (_, k) => { const a = a0 + (a1 - a0) * k / 23; return new THREE.Vector3(c.x + r * Math.cos(a), c.y + r * Math.sin(a), c.z); }); m.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0028, 6, false); }

const BOWL = { n: 72, rings: [[1.15, 0, 0x9a5348], [1.42, 0.45, 0x8a463d], [1.55, 1, 0x7d3e37], [0.8, 1, 0x70362f], [0.02, 1, 0x6a332d]] }; // [size against the skin opening, depth 0..1, colour]
function woundBowl() { // the walls and floor of the wound, hung from just under the skin edge and flaring beneath the flaps down to the prevertebral muscle, so no view into the opening passes through the patient
  const N = BOWL.n, R = BOWL.rings.length, col = [], idx = [];
  BOWL.rings.forEach(([, , hex], r) => { const c = new THREE.Color(hex).convertSRGBToLinear(); for (let k = 0; k < N; k++) { const f = 1 + 0.08 * Math.sin(k * 2.9 + r * 1.7) + 0.05 * Math.sin(k * 7.1 + r); col.push(c.r * f, c.g * f, c.b * f); } });
  for (let r = 0; r < R - 1; r++) for (let k = 0; k < N; k++) { const a = r * N + k, b = r * N + (k + 1) % N; idx.push(a, a + N, b, b, a + N, b + N); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(R * N * 3), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return { geo: g, key: '' };
}
function bowlSet(B, w, top) { // fit the bowl to the opening as it is now
  const key = [w.cx, w.cy, w.w, w.h].map(v => v.toFixed(4)).join(); if (B.key === key) return; B.key = key;
  const N = BOWL.n, p = B.geo.getAttribute('position');
  BOWL.rings.forEach(([size, deep], r) => {
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), y = Math.min(1.505, w.cy + size * w.h * Math.sign(s) * Math.pow(Math.abs(s), 1.25)), half = 0.076 - 0.024 * sstep(1.42, 1.49, y);
      const x = Math.max(-half, Math.min(half, w.cx + size * w.w * Math.sign(c) * Math.pow(Math.abs(c), 1.25))), skin = top(x, y), under = skin === undefined ? 0.008 : skin - 0.004; // never outside the neck
      const floor = -0.025 + 0.016 * sstep(0.028, half, Math.abs(x));
      p.setXYZ(r * N + k, x, y, deep ? Math.min(under - 0.006, under + (floor - under) * deep) : under);
    }
  });
  p.needsUpdate = true; B.geo.computeVertexNormals(); B.geo.computeBoundingSphere();
}

/* ---- the scene ---- */
const preop = { on: false, scene: null, cam: null, inset: null, o: null, ready: null, intro: null, i: 0, u: 0, hold: 0, playing: true, ended: false, leaving: null, raf: 0, last: 0, time: 0, dragAz: 0, dragEl: 0, E1: 24 * DEG, E2: 19 * DEG };
function preopBuild() {
  if (preop.ready) return preop.ready;
  preop.ready = Promise.all(['skin', 'bone', 'viscera', 'vein', 'muscle'].map(k => loadSystem(k))).then(() => {
    const scene = new THREE.Scene(), o = {};
    preop.scene = scene; preop.cam = new THREE.PerspectiveCamera(32, 1, 0.02, 30); preop.inset = new THREE.PerspectiveCamera(26, 1, 0.02, 5);
    scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x6e7ea6, 0.82));
    const k = new THREE.DirectionalLight(0xffffff, 0.86); k.position.set(0.3, 1.6, 0.9); scene.add(k);
    const r = new THREE.DirectionalLight(0x6f9dff, 0.7); r.position.set(-1.1, 0.4, -1.2); scene.add(r);
    const w = new THREE.DirectionalLight(0xffe8d4, 0.18); w.position.set(1.2, 0.2, 1.1); scene.add(w);
    // floor shadow, then the table: its column stands still and the segmented top turns about a point under the middle
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g2 = cv.getContext('2d'), gr = g2.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(30,52,96,.34)'); gr.addColorStop(1, 'rgba(30,52,96,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.2, FLOOR + 0.002, -0.1); scene.add(shadow);
    const tilt = new THREE.Group(); tilt.position.set(0.62, -0.1, 0); scene.add(tilt); const tab = new THREE.Group(); tab.position.set(-0.62, 0.1, 0); tilt.add(tab); o.tilt = tilt; o.tab = tab;
    buildTable(scene, tab);
    // the patient
    const pt = new THREE.Group(); pt.matrixAutoUpdate = false; pt.matrix.makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)).setPosition(1.45, ZBACK, 0); tab.add(pt); o.pt = pt;
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; pt.add(m); return m; };
    const tone = new THREE.Color(TONES[state.tone].hex);
    const surface = chestSurface((splash && splash.geo) || sculptGeometry([...meshes.values()].filter(m => m.userData.system === 'skin'))); o.skinGeo = surface.skin;
    o.skinSolid = skinMat({ color: tone, roughness: 0.63, side: THREE.DoubleSide }, true); o.chestSkin = skinMat({ color: tone, roughness: 0.63, side: THREE.DoubleSide }); o.skinGhost = poseMat({ color: tone, roughness: 0.55, transparent: true, opacity: 0.3, depthWrite: false });
    o.skin = add(o.skinGeo, o.skinSolid);
    // in theatre the atlas is drawn only where intact skin is not in front: this copy marks those pixels, so nothing retracted under a flap shows through it
    const cover = skinMat({ color: tone, side: THREE.FrontSide }, true); Object.assign(cover, { colorWrite: false, depthWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    o.skinCover = add(o.skinGeo, cover); o.skinCover.renderOrder = 900; o.skinCover.visible = false;
    const gown = poseMat({ color: 0xc3d4ef, roughness: 0.9, side: THREE.DoubleSide }); o.gown = gown; o.gownGhost = poseMat({ color: 0xc3d4ef, roughness: 0.9, transparent: true, opacity: 0.4, depthWrite: false }); const flesh = poseMat({ color: tone, roughness: 0.65 });
    o.body = [add(torsoGeo(0.84, 1.292, 0.0022), gown)]; // the gown is pulled down, leaving the neck and upper chest bare for the prep
    o.body[0].userData.gown = true;
    const chest = surface.chest; o.chest = [add(chest, o.chestSkin), add(torsoGeo(1.281, 1.414, 0), o.chestSkin)];
    o.top = skinTop(o.skinGeo, chest); o.bowl = woundBowl(); o.bed = add(o.bowl.geo, poseMat({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })); o.bed.visible = false;
    for (const s of [1, -1]) {
      o.body.push(add(limbGeo(side(LEGS, s), LEG_R), gown));
      o.body.push(add(limbGeo([[s * 0.095, 0.08, -0.07], [s * 0.095, 0.035, -0.058], [s * 0.096, 0.02, -0.005]], [0.034, 0.036, 0.026]), flesh));
      o.body.push(add(limbGeo(side(ARMS, s), ARM_R), gown)); o.body[o.body.length - 1].userData.gown = true;
      o.body.push(add(limbGeo(side(HAND, s), HAND_R), flesh));
    }
    // airway and neck veins from the atlas
    o.airway = []; for (const [id, colr] of [['trachea', 0xd897b3], ['thyroid-cartilage', 0xe7dcc2], ['cricoid-cartilage', 0xd9ccb0], ['hyoid-bone', 0xe7dcc2], ['mandible', 0xe9e0cc], ['epiglottis', 0xd897b3]]) { const m = meshes.get(id); if (m) o.airway.push(add(m.geometry.clone(), poseMat(id === 'trachea' ? { color: colr, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false } : { color: colr, side: THREE.DoubleSide }))); } // the trachea is see-through, so the tube and cuff show inside it
    o.fill = { value: 0 }; o.veinMat = poseMat({ color: 0x2f5fd0, roughness: 0.4, side: THREE.DoubleSide }, o.fill);
    o.veins = []; for (const n of ['anterior-jugular-vein', 'external-jugular-vein', 'internal-jugular-vein']) for (const s of ['l', 'r']) { const m = meshes.get(n + '-' + s); if (m) o.veins.push(add(m.geometry.clone(), o.veinMat)); }
    // closed eyes, held with tape
    const lid = poseMat({ color: tone.clone().multiplyScalar(0.93), transparent: true }); o.lid = lid; const tape = poseMat({ color: 0xf4f6fb, roughness: 0.45, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    o.eyes = []; o.pads = []; const pad = poseMat({ color: 0xf0f4fb, roughness: 0.98, transparent: true, opacity: 0.93 }); for (const s of [1, -1]) { const pd = new THREE.SphereGeometry(1, 24, 14); pd.scale(0.021, 0.0145, 0.0038); pd.translate(s * 0.0315, 1.591, 0.0866); o.pads.push(add(pd, pad)); const e = new THREE.SphereGeometry(1, 24, 16); e.scale(0.0178, 0.0102, 0.0052); e.translate(s * 0.0308, 1.5912, 0.0764); o.eyes.push(add(e, lid)); const t = new THREE.PlaneGeometry(0.034, 0.0075, 12, 1), p = t.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, s * 0.0308 + x, 1.5905 + y + x * s * 0.12, 0.0838 - x * x * 9); } t.computeVertexNormals(); o.eyes.push(add(t, tape)); }
    // nerve-monitoring tube, its tape, the breathing system and the induction mask
    const emg = buildEmgTube(add, pt); Object.assign(o, { emg, tube: emg.tube, cuff: emg.cuff, conn: emg.conn });
    o.circuit = buildCircuitHead(add);
    const strip = new THREE.PlaneGeometry(0.058, 0.0095, 24, 1), sp = strip.getAttribute('position'); for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i); sp.setXYZ(i, x, 1.536 + y + x * 0.1, 0.1015 - x * x * 17 + 0.0038 * Math.exp(-x * x / 0.000036)); } strip.computeVertexNormals(); o.strip = add(strip, poseMat({ color: 0xd9c3a3, roughness: 0.8, side: THREE.DoubleSide }));
    const mk = buildFaceMask(pt); o.mask = mk.group; o.maskMats = mk.mats; o.maskBase = mk.base; o.mask.position.set(0, 1.532, 0.09);
    o.scope = buildScope(pt);
    // gel shoulder roll and gel head ring, in table coordinates
    o.bolster = put(tab, gelRollGeo(), kitMats().gel); o.ring = put(tab, headRingGeo(), kitMats().gel);
    // where the back of the head is, and how far the neck must be extended for it to rest in the ring
    const a = o.skinGeo.getAttribute('position'); const occ = new THREE.Vector3(0, 1.6, 0);
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); if (Math.abs(x) < 0.02 && y > 1.55 && y < 1.66 && z < occ.z) occ.set(x, y, z); }
    const height = e => toTable(posePoint(occ, { ext: e, turn: 0, lift: LIFT })).y;
    const solve = h => { let lo = 0, hi = 0.6; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (height(m) > h) lo = m; else hi = m; } return Math.max(8 * DEG, Math.min(28 * DEG, lo)); };
    preop.E1 = solve(0.022); preop.E2 = Math.min(preop.E1 - 3 * DEG, solve(0.032)); o.ringX = toTable(posePoint(occ, { ext: preop.E2, turn: 0, lift: LIFT })).x; // the occiput sinks a little into the ring
    // theatre cap over the hair from the start; then skin prep, head drape, towels round neck and chin, and the thyroid sheet
    const field0 = bodyField(o.skinGeo, chest), cloth = drapeMat({ color: 0x3f78b8, roughness: 0.95, side: THREE.DoubleSide }, true);
    o.cap = add(skinPiece(o.skinGeo, nearScalp, 0.0038), scalpMat({ color: 0xaecbee, roughness: 0.95, side: THREE.DoubleSide }));
    o.drape = drapeBuild(field0, o.top); o.drapeMesh = add(o.drape.geo, cloth);
    o.wrapMat = scalpMat({ color: 0x4a86c8, roughness: 0.95, side: THREE.DoubleSide, transparent: true }); o.wrap = add(skinPiece(o.skinGeo, nearScalp, 0.0075), o.wrapMat);
    // the window's adhesive surround hugs the neck, so nothing is seen under the edge of the sheet
    o.frameMat = drapeMat({ color: 0x3c74b2, roughness: 0.96, side: THREE.DoubleSide, transparent: true }); o.frame = add(skinPiece(o.skinGeo, (x, y, z) => y > 1.416 && y < 1.515 && z > -0.066 && Math.abs(x) < 0.11 && inWindow(x, y) > 0.7 && inWindow(x, y) < 2.1, 0.0044), o.frameMat);
    o.frame2 = add(skinPiece(chest, (x, y) => y > 1.3 && y < 1.42 && Math.abs(x) < 0.13 && inWindow(x, y) > 0.7 && inWindow(x, y) < 2.1, 0.0036), o.frameMat);
    const towel = poseMat({ color: 0x8dbbe4, roughness: 1 }); o.towels = [1, -1].map(s => add(limbGeo([[s * 0.07, 1.512, -0.052], [s * 0.098, 1.47, -0.034], [s * 0.138, 1.447, -0.022]], [0.0145, 0.017, 0.016]), towel)); // soak up the runoff; removed before draping
    o.swab = new THREE.Group(); put(o.swab, slabGeo(0.034, 0.022, 0.014, 0.005), plain({ color: 0xd9822f, roughness: 0.95 })); put(o.swab, new THREE.CylinderGeometry(0.0045, 0.0045, 0.12, 12), kitMats().white, 0, 0.016, 0.055).rotation.x = 1.1; pt.add(o.swab);
    // positioning aids, warming blanket, monitoring on the patient, and what stands round the table
    o.aids = buildPositioningAids(tab, field0); o.blanket = buildWarmingBlanket(add, field0); buildWarmerUnit(scene, tab);
    o.monitoring = buildPatientMonitoring(add, field0); buildAnaesthesia(scene); buildRoom(scene); o.links = buildLinks(scene); o.lights = buildLights(scene); o.mayo = buildMayo(scene); o.screen = buildScreen(tab);
    o.retractor = buildJoll(pt, field0); o.rblade = buildRightAngle(pt, field0); o.retractor.visible = o.rblade.visible = false;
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
    S.skinA = 1 - 0.67 * seg(u, 0.4, 0.5); S.scope = seg(u, 0.4, 0.5) * (1 - seg(u, 0.79, 0.87)); S.tube = seg(u, 0.5, 0.77); S.cuff = seg(u, 0.77, 0.83); S.circuit = seg(u, 0.83, 0.91); S.vent = seg(u, 0.88, 0.96); } },
  bolster: { dur: 6, cam: [[0, 0.25, { t: [-0.03, 0.1, 0], az: -0.28, el: 0.26, d: 1.2 }]], set(u, S) {
    S.see = seg(u, 0.14, 0.26) * (1 - seg(u, 0.9, 1)); S.bolster = seg(u, 0.24, 0.5); S.lift = LIFT * seg(u, 0.46, 0.7); S.ext = preop.E1 * seg(u, 0.5, 0.84); S.extMark = seg(u, 0.62, 0.72); } },
  ring: { dur: 5, cam: [[0, 0.28, { t: [-0.13, 0.07, 0], az: -0.5, el: 0.3, d: 0.98 }]], set(u, S) {
    S.ring = seg(u, 0.24, 0.55); S.ext = preop.E1 + (preop.E2 - preop.E1) * seg(u, 0.5, 0.76); S.tape = seg(u, 0.8, 0.87); S.pads = seg(u, 0.87, 0.93); } }, // the tube moves as the neck extends, so it is checked and taped afterwards
  tilt: { dur: 7.5, cam: [[0, 0.2, { t: [0.32, -0.02, 0], az: 0.04, el: 0.07, d: 4.35 }]], set(u, S) {
    S.tiltMark = seg(u, 0.18, 0.24); S.inset = seg(u, 0.12, 0.2); S.tilt = 30 * DEG * seg(u, 0.26, 0.64); S.fill = 1 - seg(u, 0.36, 0.9); } },
  drape: { dur: 12, cam: [[0, 0.1, { t: [-0.02, 0.2, 0], az: 0.5, el: 0.62, d: 1.05 }], [0.22, 0.36, { t: [0.34, 0.08, 0], az: 0.66, el: 0.62, d: 2.55 }], [0.64, 0.74, { t: [-0.1, 0.15, 0], az: -0.22, el: 0.82, d: 1.05 }]], set(u, S) {
    S.swab = u > 0.03 && u < 0.21 ? (u - 0.03) / 0.18 : -1; S.towels = seg(u, 0.01, 0.04) * (1 - seg(u, 0.23, 0.26)); S.prep = seg(u, 0.05, 0.2); S.wrap = seg(u, 0.24, 0.32); S.drape = seg(u, 0.32, 0.64); S.turn = u > 0.74 ? 0.55 * Math.sin(Math.PI * 2 * Math.min(1, (u - 0.74) / 0.25)) : 0; } },
  noabx: { dur: 5.5, cam: [[0, 0.4, { t: [0.15, 0.1, 0], az: 0.42, el: 0.4, d: 3.9 }]], set(u, S) { S.screen = seg(u, 0.12, 0.34); S.abx = seg(u, 0.18, 0.72); } }, // the screen goes up once the head has been shown free
};
const PRE_START = { t: [0.15, 0.0, 0], az: 0.5, el: 0.34, d: 3.7 };
function preopState(i, u) {
  const B = preop.intro.beats, S = { mask: 0, maskA: 0, eyes: 0, skinA: 1, tube: 0, cuff: 0, circuit: 0, vent: 0, bolster: 0, lift: 0, ext: 0, extMark: 0, ring: 0, tiltMark: 0, inset: 0, tilt: 0, fill: 1, drape: 0, wrap: 0, turn: 0, abx: 0, prep: 0, swab: -1, see: 0, scope: 0, tape: 0, pads: 0, towels: 0, screen: 0 };
  for (let k = 0; k < i; k++) PRE_ANIM[B[k].anim].set(1, S);
  Object.assign(S, { maskA: 0, skinA: 1, extMark: 0, tiltMark: 0, inset: 0, abx: 0, swab: -1, see: 0, scope: 0, towels: 0 }); // these belong to their own beat only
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
  PU.uExt.value = S.ext; PU.uTurn.value = S.turn; PU.uLift.value = S.lift; PU.uBreath.value = S.vent * 0.0065 * (0.5 - 0.5 * Math.cos(preop.time * 2.1));
  SKINU.uWin.value.x = 0; SKINU.uWinX.value = 0; SKINU.uMark.value = SKINU.uCut.value = SKINU.uShut.value = SKINU.uDress.value = 0; SKINU.uPrep.value = S.prep; o.retractor.visible = o.rblade.visible = o.bed.visible = false;
  o.tilt.rotation.z = -S.tilt;
  o.bolster.visible = S.bolster > 0.001; o.bolster.position.set(0.11, 0.05 * (1 - sstep(0.7, 1, S.bolster)), 0.85 * (1 - S.bolster));
  o.ring.visible = S.ring > 0.001; o.ring.position.set(o.ringX - 0.45 * (1 - S.ring), 0.0242, 0);
  const n = Math.floor(S.tube * 160); o.tube.visible = n > 0; o.tube.geometry.setDrawRange(0, n * 16 * 6);
  o.emg.band.visible = S.tube > o.emg.tCords; o.emg.electrodes.forEach(m => { m.visible = S.tube > o.emg.tCords + 0.04; }); o.emg.marks.forEach(m => { m.visible = S.tube > 0.23; }); o.emg.pilot.forEach(m => { m.visible = S.tube > 0.9; });
  o.conn.visible = S.tube > 0.02; o.circuit.forEach(m => { m.visible = S.circuit > 0.35; });
  o.cuff.visible = S.cuff > 0.001 && S.skinA < 0.98; o.cuff.scale.setScalar(Math.max(0.001, S.cuff)); o.strip.visible = S.tape > 0.5; o.pads.forEach(m => { m.visible = S.pads > 0.5; });
  o.scope.visible = S.scope > 0.001; o.scope.position.set(0, -0.035 * (1 - S.scope), 0.12 * (1 - S.scope));
  o.screen.group.visible = S.screen > 0.01; o.screen.mat.opacity = S.screen; o.towels.forEach(m => { m.visible = S.towels > 0.5; });
  o.eyes.forEach(m => { m.visible = S.eyes > 0.5; });
  o.mask.visible = S.maskA > 0.001; o.mask.position.z = 0.09 + 0.12 * (1 - S.mask); o.maskMats.forEach((m, k) => { m.opacity = o.maskBase[k] * S.maskA; });
  const ghost = S.skinA < 0.98, under = S.see > 0.02; o.skin.material = ghost ? o.skinGhost : o.skinSolid; o.skinGhost.opacity = ghost ? S.skinA : 1 - 0.58 * S.see; o.lid.opacity = ghost ? S.skinA : 1; o.chest.forEach(m => { m.material = ghost || under ? o.skinGhost : o.chestSkin; }); o.body.forEach(m => { if (m.userData.gown) m.material = ghost || under ? o.gownGhost : o.gown; }); o.gownGhost.opacity = ghost ? 0.35 + 0.65 * Math.max(0, (S.skinA - 0.33) / 0.67) : 1 - 0.62 * S.see; o.aids.visible = S.see < 0.4; // the trunk turns see-through while the roll goes under it o.airway.forEach(m => { m.visible = ghost; }); o.veins.forEach(m => { m.visible = false; });
  o.monitoring.forEach(m => { m.visible = !ghost && S.drape < 0.9; }); o.cap.visible = !ghost;
  o.body[0].visible = S.drape < 0.985; // once the drape is down nothing of the gown should show at the neck
  o.drapeMesh.visible = S.drape > 0.001; if (o.drapeMesh.visible) drapeSet(o.drape, S.drape);
  o.wrap.visible = S.wrap > 0.001; o.wrapMat.opacity = S.wrap; o.frame.visible = o.frame2.visible = S.drape > 0.8; o.frameMat.opacity = sstep(0.8, 1, S.drape);
  o.swab.visible = S.swab >= 0; if (o.swab.visible) { const k = S.swab, p = posePoint(new THREE.Vector3(0.052 * Math.sin(k * 21), 1.505 - 0.1 * k, 0.074 - 0.02 * k), S); o.swab.position.copy(p); }
  o.mayo.visible = S.drape > 0.9;
  // extension: the line of the head before and after
  const showE = S.extMark > 0.01; o.extA.visible = o.extB.visible = o.extArc.visible = showE;
  if (showE) { const c = toTable(posePoint(NECK, S)); c.z = 0.15; const L = 0.36, e1 = c.clone().add(new THREE.Vector3(-L, 0, 0)), e2 = c.clone().add(new THREE.Vector3(-L * Math.cos(S.ext), -L * Math.sin(S.ext), 0)); rodSet(o.extA, c, e1); rodSet(o.extB, c, e2); arcSet(o.extArc, c, 0.29, Math.PI, Math.PI + Math.max(0.01, S.ext)); }
  // tilt: the table against the horizontal
  const showT = S.tiltMark > 0.01; o.tiltA.visible = o.tiltB.visible = o.tiltArc.visible = showT;
  if (showT) { const c = new THREE.Vector3(0.62, -0.1, 0.34), L = 1.16; rodSet(o.tiltA, c, c.clone().add(new THREE.Vector3(-L, 0, 0))); rodSet(o.tiltB, c, c.clone().add(new THREE.Vector3(-L * Math.cos(S.tilt), L * Math.sin(S.tilt), 0))); arcSet(o.tiltArc, c, 0.98, Math.PI - Math.max(0.01, S.tilt), Math.PI); }
  preop.scene.updateMatrixWorld(true); linksSet(o.links, S); preop.scene.updateMatrixWorld(true);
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
  preopEl('po-ext').textContent = 'Neck extended ' + Math.round(S.ext / DEG) + '°'; tag('po-ext', S.extMark > 0.5, preop.o.tab.localToWorld(toTable(posePoint(NECK, S)).add(new THREE.Vector3(-0.37, -0.02, 0.15))));
  const abx = preopEl('po-abx'); abx.toggleAttribute('hidden', preop.ended || preop.intro.beats[preop.i].anim !== 'noabx'); if (!abx.hasAttribute('hidden')) { preopEl('po-ring').style.strokeDashoffset = 327 * (1 - Math.min(1, S.abx / 0.65)); preopEl('po-slash').style.strokeDashoffset = 102 * (1 - Math.max(0, (S.abx - 0.65) / 0.35)); }
  // a close view of the neck veins while the table tilts
  const box = preopEl('po-inset'); box.hidden = S.inset < 0.5;
  if (!box.hidden) {
    const narrow = w < 700, s = Math.round(Math.min(w * (narrow ? 0.46 : 0.26), h * 0.36)), x = w - s - (narrow ? 12 : 36), y = narrow ? 64 : 76, o = preop.o, ic = preop.inset;
    box.style.cssText = `left:${x}px;top:${y}px;width:${s}px;height:${s}px`; preopEl('po-fill').style.height = (18 + 82 * S.fill) + '%';
    o.fill.value = -0.0004 + 0.0019 * S.fill; o.veinMat.color.setHex(0x2f5fd0).lerp(new THREE.Color(0x8ea9dc), 1 - S.fill).convertSRGBToLinear();
    o.skin.material = o.skinGhost; o.skinGhost.opacity = 0.24; o.chest.concat(o.body, o.pads).forEach(m => { m.visible = false; }); o.scope.visible = o.screen.group.visible = false; o.bolster.visible = false; o.ring.visible = false; o.cap.visible = false; o.aids.visible = false; o.blanket.visible = false; o.monitoring.forEach(m => { m.visible = false; }); o.links.list.forEach(l => { l.mesh.visible = false; }); o.veins.forEach(m => { m.visible = true; }); o.airway.forEach(m => { m.visible = true; });
    const hidden = [o.tiltA, o.tiltB, o.tiltArc]; hidden.forEach(m => { m.visible = false; });
    const at = preopWorld(new THREE.Vector3(0, 1.462, 0.008), S), front = preopWorld(new THREE.Vector3(0, 1.462, 0.108), S).sub(at).normalize(), up = preopWorld(new THREE.Vector3(0, 1.51, 0.008), S).sub(at).normalize();
    ic.position.copy(at).addScaledVector(front, 0.43); ic.up.copy(up); ic.lookAt(at);
    renderer.setScissorTest(true); renderer.setViewport(x, h - y - s, s, s); renderer.setScissor(x, h - y - s, s, s); renderer.setClearColor(isDark() ? 0x111c34 : 0xe4ecfa, 1); renderer.render(preop.scene, ic);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.setClearColor(0x000000, 0); o.chest.concat(o.body).forEach(m => { m.visible = true; }); o.body[0].visible = S.drape < 0.985; o.aids.visible = o.blanket.visible = true;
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
  camera.updateMatrixWorld(true);
  const to = opWorld(camera.position.clone(), S), at = opWorld(orbit.target.clone(), S), up1 = opWorld(orbit.target.clone().add(camera.up), S).sub(at).normalize();
  preop.leaving = { t: 0, from, to, look0, look1: at, up0, up1, off: theatreOffset(h), S, fading: false };
  preopEl('preop').classList.add('leaving');
}
function preopLeaveFrame(dt) {
  const L = preop.leaving, cam = preop.cam; L.t = Math.min(1, L.t + dt / 1.5); const f = sstep(0, 1, L.t), w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
  preopPose(L.S); preopEl('po-inset').hidden = true; preopEl('po-abx').setAttribute('hidden', ''); preopEl('po-angle').hidden = true; preopEl('po-ext').hidden = true;
  cam.aspect = w / h; cam.position.lerpVectors(L.from, L.to, f); cam.up.lerpVectors(L.up0, L.up1, f).normalize(); cam.lookAt(L.look0.clone().lerp(L.look1, f)); cam.setViewOffset(w, h, L.off[0] * f, h * 0.11 * (1 - f) + L.off[1] * f, w, h); cam.updateMatrixWorld(true);
  renderer.render(preop.scene, cam);
  if (L.t >= 1) preopStop(); // the operative view is the same patient seen from the same place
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
/* ---------- Operating: the atlas anatomy inside the draped patient ----------
   After the intro the operation happens on the same patient. The intro's scene (table, drapes, tube, skin) is drawn first,
   then the atlas anatomy on top of it with a shared depth buffer, through a camera mapped from the atlas's coordinates into the
   table's. The atlas neck is extended to match the patient (its resting positions are kept and restored on leaving), and the
   skin is opened where the operation has opened it. */
const offMat = new THREE.MeshBasicMaterial({ visible: false }); // atlas skin: not drawn in theatre, but still there to be clicked
function poseAtlasMesh(m) {
  const g = m.geometry, p = g.getAttribute('position'); if (m.userData.atlas || !p) return;
  const a = p.array; m.userData.atlas = a.slice(); const v = new THREE.Vector3(), S = { ext: preop.E2, turn: 0, lift: 0 }; let moved = false;
  for (let i = 0; i < a.length; i += 3) { if (a[i + 1] < 1.43) continue; v.set(a[i], a[i + 1], a[i + 2]); const w = poseW(v); if (!w) continue; const al = -S.ext * w, c = Math.cos(al), s = Math.sin(al), y = a[i + 1] - NECK.y, z = a[i + 2] - NECK.z; a[i + 1] = NECK.y + y * c - z * s; a[i + 2] = NECK.z + y * s + z * c; moved = true; }
  if (!moved) return; p.needsUpdate = true; const n = g.getAttribute('normal'); if (n) m.userData.atlasN = n.array.slice(); // the upright normals are smoothed across neighbouring skin pieces: keep them to put back
  g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
}
function unposeAtlasMesh(m) {
  const u = m.userData; if (!u.atlas) return; const g = m.geometry, p = g.getAttribute('position'); p.array.set(u.atlas); p.needsUpdate = true;
  if (u.atlasN) { const n = g.getAttribute('normal'); n.array.set(u.atlasN); n.needsUpdate = true; }
  delete u.atlas; delete u.atlasN; g.computeBoundingSphere(); g.computeBoundingBox();
}
function theatreAnatomy(on) {
  if (!!theatre.posed === on) return;
  physReset(false); tissue.recs.forEach(r => { r.base.fill(0); r.user.fill(0); r.perm.fill(0); r.fol.fill(0); tApply(r); }); tissue.recs.clear(); tissue.binds.clear();
  theatre.posed = on;
  meshes.forEach(on ? poseAtlasMesh : unposeAtlasMesh);
  applyVisibility(); updateCamera(true);
}
const theatrePoint = p => (theatre.posed ? posePoint(p, { ext: preop.E2, turn: 0, lift: 0 }) : p); // an atlas coordinate, as it lies in theatre
const operating = () => theatre.on && theatre.posed && !preop.on && state.mode === 'surgery' && !!preop.o;
function opWorld(p, S) { p.z += S.lift; return p.applyMatrix4(preop.o.pt.matrix).applyMatrix4(preop.o.tab.matrixWorld); } // atlas position (neck already extended) -> theatre world
function opState() { const S = preopState(preop.intro.beats.length - 1, 1); S.vent = 0; S.turn = 0; S.abx = 0; return S; }
const field = { open: 0, mark: 0, cut: 0, shut: 0, retractor: 0, rblade: 0, dressing: 0, dx: 0, dy: 0 };
function fieldTarget() { // what the finished tasks have done to the skin, and where this step's hand-held retractors have drawn the window
  const P = surg.proc, f = { open: 0, mark: 0, cut: 0, shut: 0, retractor: 0, rblade: 0, dressing: 0, dx: 0, dy: 0 }; if (!P) return f;
  const W = (P.steps[surg.i] || {}).window; if (W) { f.dx = W[0]; f.dy = W[1]; }
  P.steps.forEach((s, k) => { if (k > surg.i) return; (s.tasks || []).forEach((t, j) => { if (k < surg.i || j < surg.t) Object.assign(f, t.field || {}); }); });
  return f;
}
function opTick() { // ease the field towards its state
  if (!operating()) return;
  const f = fieldTarget(); for (const k of ['mark', 'cut', 'shut', 'retractor', 'rblade', 'dressing']) field[k] = f[k];
  for (const [k, tol] of [['open', 0.002], ['dx', 0.0002], ['dy', 0.0002]]) { const d = f[k] - field[k]; if (Math.abs(d) > tol) { field[k] += reduceMotion.matches ? d : d * 0.09; needsRender = true; } else field[k] = f[k]; }
}
function fieldApply() {
  const o = preop.o, w = woundShape(field.open, field.dx, field.dy); SKINU.uWin.value.set(w.w, w.cy, w.h); SKINU.uWinX.value = w.cx; o.bed.visible = field.open > 0.001; if (o.bed.visible) bowlSet(o.bowl, w, o.top);
  SKINU.uMark.value = field.mark; SKINU.uCut.value = field.cut; SKINU.uShut.value = field.shut; SKINU.uDress.value = field.dressing;
  for (const [m, on] of [[o.retractor, field.retractor], [o.rblade, field.rblade]]) { m.visible = on > 0.5 && !field.shut && field.open > 0.5; m.position.set(field.dx, field.dy, 0); }
}
const opCam = new THREE.PerspectiveCamera(); opCam.matrixAutoUpdate = false;
function renderOperating() {
  const S = opState(), o = preop.o; preopPose(S);
  o.airway.forEach(m => { m.visible = false; }); o.veins.forEach(m => { m.visible = false; }); o.cuff.visible = false; o.mask.visible = false;
  o.extA.visible = o.extB.visible = o.extArc.visible = o.tiltA.visible = o.tiltB.visible = o.tiltArc.visible = false; o.skin.material = o.skinSolid; o.lights.visible = false;
  fieldApply(); camera.updateMatrixWorld(true);
  const M = new THREE.Matrix4().multiplyMatrices(o.tab.matrixWorld, o.pt.matrix).multiply(new THREE.Matrix4().makeTranslation(0, 0, S.lift));
  opCam.projectionMatrix.copy(camera.projectionMatrix); opCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse); opCam.matrix.multiplyMatrices(M, camera.matrixWorld); opCam.matrixWorldNeedsUpdate = true;
  o.skinCover.visible = true; renderer.setClearColor(0x000000, 0); renderer.render(preop.scene, opCam); o.skinCover.visible = false;
  const used = new Set(); meshes.forEach(m => { if (m.visible) used.add(m.material); });
  used.forEach(mt => Object.assign(mt, { stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0 }));
  renderer.autoClear = false; renderer.render(scene, camera); renderer.autoClear = true; used.forEach(mt => { mt.stencilWrite = false; }); o.lights.visible = true;
}
function visibleThroughSkin(hit) { // in theatre, only what the opened wound shows can be touched (the skin itself always can)
  if (!operating()) return true; const u = hit.object.userData; if (u.system === 'skin') return true;
  const o = field.open; if (o < 0.05) return false;
  const a = camera.position, b = hit.point, zs = 0.047, t = (zs - a.z) / (b.z - a.z); if (!(t > 0 && t < 1.2)) return true; // looking along the surface: allow
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, w = woundShape(o, field.dx, field.dy); return Math.hypot((x - w.cx) / (w.w * 1.45), (y - w.cy) / (w.h * 1.45 + 0.012)) < 1;
}
document.getElementById('th-exit').addEventListener('click', () => { surgLeave(); });
document.getElementById('th-full').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); });
if (!document.fullscreenEnabled) document.getElementById('th-full').hidden = true;

