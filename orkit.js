/* ---------- Operating-theatre equipment ----------
   Inlined by build3d.py after preop.js. Shapes and sizes follow reports/Thyroidectomy operating room setup.md (kept out of the
   repository). Sourced there: table after the Maquet Meera / STERIS 4085 data sheets (about 206 x 51-55 cm, 5 cm black pads,
   segmented, side rails, column on a castored base); gel shoulder roll about 10 x 8 x 40 cm; gel head ring about 20 cm outer,
   8 cm hole, 5 cm high; Medtronic NIM TriVantage tube (ID 7, OD 9.5 mm, blue cross at the vocal folds, red/blue/green/white
   leads); videolaryngoscope; 22 mm circle-system limbs; 80 and 64 cm lights; Joll thyroid retractor (15.5 cm); Kocher-Langenbeck
   right-angle retractor (blade 70 x 14 mm). Assumed, because no source fixes them: the roll lying lengthwise, the floor plan,
   the anaesthetic screen, Joll proportions taken from a product photograph, and every cart's size.
   Coordinates: table frame (pad top y = 0, head towards -x, patient's right towards +z). */
const FLOOR = -0.9;
const M_ = {}; // shared materials, made on first use
function kitMats() {
  if (M_.pad) return M_;
  Object.assign(M_, {
    pad: plain({ color: 0x1b1e26, roughness: 0.6 }), steel: plain({ color: 0xc6cfde, metalness: 0.45, roughness: 0.33 }),
    white: plain({ color: 0xe8ecf3, roughness: 0.45 }), grey: plain({ color: 0xaab2c0, roughness: 0.5 }), navy: plain({ color: 0x24365e, roughness: 0.6 }),
    dark: plain({ color: 0x2a2f3a, roughness: 0.5 }), gel: plain({ color: 0x3d79d2, roughness: 0.22, metalness: 0.0 }), rubber: plain({ color: 0x333844, roughness: 0.8 }),
    clear: plain({ color: 0xdde9f7, transparent: true, opacity: 0.42, roughness: 0.15, side: THREE.DoubleSide, depthWrite: false }),
    limb: plain({ color: 0xd9e6f4, transparent: true, opacity: 0.86, roughness: 0.35, side: THREE.DoubleSide }), limbB: plain({ color: 0x9dc0ef, transparent: true, opacity: 0.9, roughness: 0.35, side: THREE.DoubleSide }),
    green: plain({ color: 0x1f9d55, roughness: 0.5 }), red: plain({ color: 0xd23b3b, roughness: 0.5 }), blue: plain({ color: 0x2457d6, roughness: 0.4 }), yellow: plain({ color: 0xe2b23a, roughness: 0.5 }),
    black: plain({ color: 0x14161b, roughness: 0.6 }), foam: plain({ color: 0xf2f4f8, roughness: 0.95 }), drape: plain({ color: 0x3f78b8, roughness: 0.95, side: THREE.DoubleSide }),
  });
  return M_;
}
const slabGeo = (w, h, d, r) => { const seg = v => Math.max(2, Math.min(64, Math.ceil(v / r * 0.9))); const g = new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d)), p = g.getAttribute('position'), v = new THREE.Vector3(), inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r), c = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.copy(v).clamp(inner.clone().negate(), inner); v.sub(c).normalize().multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
function put(parent, geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.frustumCulled = false; parent.add(m); return m; }
const slab = (parent, mat, x0, x1, y0, y1, z0, z1, r) => put(parent, slabGeo(x1 - x0, y1 - y0, z1 - z0, r || 0.008), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const cyl = (parent, mat, r, len, x, y, z, axis) => { const g = new THREE.CylinderGeometry(r, r, len, 24); if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2); return put(parent, g, mat, x, y, z); };
const V = p => new THREE.Vector3(p[0], p[1], p[2]);
const line = (parent, mat, pts, r, segs) => put(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => (p.isVector3 ? p : V(p)))), segs || 60, r, 8, false), mat);
function ribbon(parent, mat, pts, width) { // a flat strap along points, its width running along x
  const c = new THREE.CatmullRomCurve3(pts.map(V)), n = 48, pos = [], idx = [];
  for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n); pos.push(p.x - width / 2, p.y, p.z, p.x + width / 2, p.y, p.z); }
  for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = put(parent, g, mat); mat.side = THREE.DoubleSide; return m;
}

function buildTable(scene, tab) { // the column and base stand still; the segmented top (in tab) tilts
  const M = kitMats();
  const seg = (x0, x1, z0, z1) => { slab(tab, M.pad, x0, x1, -0.05, 0, z0, z1, 0.016); slab(tab, M.steel, x0 + 0.012, x1 - 0.012, -0.078, -0.05, z0 + 0.025, z1 - 0.025, 0.006); };
  seg(-0.40, -0.086, -0.19, 0.19); seg(-0.072, 0.552, -0.255, 0.255); seg(0.564, 0.916, -0.255, 0.255); seg(0.928, 1.62, 0.005, 0.255); seg(0.928, 1.62, -0.255, -0.005);
  for (const [x0, x1, w] of [[-0.38, -0.11, 0.19], [-0.05, 0.53, 0.255], [0.58, 0.9, 0.255], [0.95, 1.6, 0.255]]) for (const s of [1, -1]) { slab(tab, M.steel, x0, x1, -0.08, -0.055, s * (w + 0.022) - 0.0045, s * (w + 0.022) + 0.0045, 0.003); for (const x of [x0 + 0.03, x1 - 0.03]) slab(tab, M.steel, x - 0.01, x + 0.01, -0.075, -0.062, Math.min(s * (w - 0.02), s * (w + 0.022)), Math.max(s * (w - 0.02), s * (w + 0.022)), 0.002); }
  slab(tab, M.white, 0.42, 0.86, -0.16, -0.078, -0.17, 0.17, 0.02);
  // padded footboard touching the soles: stops the patient sliding in the head-up tilt
  slab(tab, M.pad, 1.462, 1.505, 0.0, 0.215, -0.22, 0.22, 0.014); for (const s of [1, -1]) slab(tab, M.steel, 1.47, 1.498, -0.072, 0.03, Math.min(s * 0.21, s * 0.284), Math.max(s * 0.21, s * 0.284), 0.004);
  // hand control on its cable
  slab(tab, M.navy, 0.96, 1.035, -0.31, -0.16, 0.3, 0.335, 0.012); slab(tab, M.grey, 0.97, 1.025, -0.2, -0.17, 0.334, 0.338, 0.002);
  line(tab, M.black, [[0.86, -0.075, 0.285], [0.9, -0.14, 0.31], [0.97, -0.12, 0.325], [0.998, -0.163, 0.318]], 0.004);
  // column, pivot and base
  const cx = 0.64;
  cyl(scene, M.grey, 0.055, 0.24, 0.62, -0.115, 0, 'z');
  slab(scene, M.white, cx - 0.12, cx + 0.12, -0.46, -0.11, -0.1, 0.1, 0.018); slab(scene, M.white, cx - 0.15, cx + 0.15, FLOOR + 0.13, -0.44, -0.125, 0.125, 0.022);
  slab(scene, M.dark, cx - 0.07, cx + 0.07, -0.585, -0.5, 0.124, 0.129, 0.002); for (const x of [-0.035, 0, 0.035]) cyl(scene, M.green, 0.007, 0.004, cx + x, -0.545, 0.131, 'z');
  slab(scene, M.navy, cx - 0.5, cx + 0.5, FLOOR + 0.055, FLOOR + 0.105, -0.272, 0.272, 0.022); slab(scene, M.grey, cx - 0.49, cx + 0.49, FLOOR + 0.1, FLOOR + 0.14, -0.262, 0.262, 0.016);
  for (const x of [-0.42, 0.42]) for (const z of [-0.285, 0.285]) { cyl(scene, M.rubber, 0.05, 0.03, cx + x, FLOOR + 0.05, z, 'z'); cyl(scene, M.white, 0.022, 0.033, cx + x, FLOOR + 0.05, z, 'z'); }
}
function gelRollGeo() { // a D-section gel roll lying along the upper spine; its foot end gives a little more under the trunk
  const sh = new THREE.Shape(); sh.moveTo(-0.049, 0); sh.absellipse(0, 0, 0.049, 0.074, Math.PI, 0, true); sh.lineTo(-0.049, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.35, steps: 28, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.004, bevelSegments: 3, curveSegments: 36 });
  g.translate(0, 0.002, -0.175); g.rotateY(Math.PI / 2); const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - 0.38 * sstep(-0.03, 0.17, p.getX(i)))); g.computeVertexNormals(); return g;
}
function headRingGeo() { const g = new THREE.TorusGeometry(0.07, 0.03, 24, 72); g.rotateX(Math.PI / 2); g.scale(1, 0.83, 1); return g; }

function buildPositioningAids(tab, field) { // strap above the knees, arm guards, knee and heel supports, warming blanket, diathermy plate
  const M = kitMats(), aids = new THREE.Group(); tab.add(aids);
  for (const s of [1, -1]) { // rigid arm guards holding the arms tucked at the sides
    const guard = plain({ color: 0xaab4c6, roughness: 0.4 }); slab(aids, guard, 0.24, 0.62, -0.045, 0.068, s * 0.282 - 0.004, s * 0.282 + 0.004, 0.003);
    for (const x of [0.33, 0.52]) ribbon(aids, plain({ color: 0x24365e, roughness: 0.8 }), [[x, 0.066, s * 0.282], [x, 0.082, s * 0.248], [x, 0.074, s * 0.208], [x, 0.028, s * 0.18]], 0.035);
  }
  const strap = plain({ color: 0x1f3158, roughness: 0.85 }); // 5 cm above the knees
  const arc = [[-0.068, 0.285], [0.035, 0.237], [0.11, 0.17], [0.141, 0.1], [0.12, 0.035], [0.105, 0]]; ribbon(aids, strap, arc.map(([y, z]) => [0.9, y, z]).concat(arc.slice(0, -1).reverse().map(([y, z]) => [0.9, y, -z])), 0.075);
  for (const s of [1, -1]) slab(aids, M.grey, 0.88, 0.92, -0.09, -0.055, s * 0.282 - 0.012, s * 0.282 + 0.012, 0.004);
  cyl(aids, plain({ color: 0xe9eef7, roughness: 0.95 }), 0.028, 0.4, 0.99, 0.026, 0, 'z'); // small pillow behind the knees
  for (const s of [1, -1]) { const heel = new THREE.TorusGeometry(0.034, 0.017, 12, 32, Math.PI * 2); heel.rotateX(Math.PI / 2); put(aids, heel, M.gel, 1.37, 0.014, s * 0.095); }
  return aids;
}
function buildWarmingBlanket(add, field) { // lower-body forced-air blanket, quilted, with its hose off the foot of the table
  const R = 54, C = 40, pos = [], idx = [];
  for (let r = 0; r <= R; r++) for (let c = 0; c <= C; c++) {
    const y = 0.82 - 0.79 * r / R, s = c / C * 2 - 1, x = s * 0.27, quilt = 0.0085 * Math.abs(Math.sin(c / C * Math.PI * 7) * Math.sin(r / R * Math.PI * 9));
    pos.push(x, y, drapeHeight(x, y, field) + 0.0045 + quilt);
  }
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const a = r * (C + 1) + c; idx.push(a, a + C + 1, a + 1, a + 1, a + C + 1, a + C + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return add(g, poseMat({ color: 0xcfdcee, roughness: 0.9, side: THREE.DoubleSide }));
}
function buildWarmerUnit(scene, tab) {
  const M = kitMats(); line(tab, M.limb, [[1.38, 0.07, 0.16], [1.55, 0.14, 0.25], [1.72, 0.0, 0.3], [1.74, -0.3, 0.34]], 0.022, 70);
  slab(scene, M.white, 1.7, 2.0, FLOOR + 0.08, FLOOR + 0.36, 0.25, 0.52, 0.03); slab(scene, M.dark, 1.76, 1.94, FLOOR + 0.24, FLOOR + 0.32, 0.518, 0.524, 0.002);
}

/* ---- airway: nerve-monitoring tube, mask, breathing circuit ---- */
const TUBE_PATH = [[0, 1.612, 0.17], [0, 1.569, 0.151], [0.002, 1.541, 0.121], [0.003, 1.5295, 0.095], [0.002, 1.5355, 0.068], [0, 1.531, 0.044], [0, 1.514, 0.027], [0, 1.494, 0.019], [0, 1.476, 0.016], [0, 1.456, 0.0125], [0, 1.436, 0.0095], [0, 1.419, 0.0065]];
function buildEmgTube(add, pt) { // NIM TriVantage: clear PVC, electrodes below a blue cross-band that sits at the vocal folds
  const M = kitMats(), curve = new THREE.CatmullRomCurve3(TUBE_PATH.map(V)), N = 160, o = {};
  o.curve = curve;
  o.tube = add(new THREE.TubeGeometry(curve, N, 0.00475, 16, false), poseMat({ color: 0xe3edfb, roughness: 0.16, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }));
  let tc = 0.7; for (let i = 0; i <= 400; i++) { const t = 0.45 + 0.55 * i / 400; if (Math.abs(curve.getPointAt(t).y - 1.4765) < Math.abs(curve.getPointAt(tc).y - 1.4765)) tc = t; }
  o.tCords = tc;
  const part = (a, b, rad, mat, off) => { const pts = []; for (let i = 0; i <= 16; i++) { const t = a + (b - a) * i / 16, p = curve.getPointAt(t); if (off) { const d = curve.getTangentAt(t), n = new THREE.Vector3(1, 0, 0), m = new THREE.Vector3().crossVectors(d, n).normalize(); p.addScaledVector(n, Math.cos(off) * 0.0047).addScaledVector(m, Math.sin(off) * 0.0047); } pts.push(p); } return add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, rad, off ? 6 : 16, false), mat); };
  o.band = part(tc - 0.006, tc + 0.006, 0.0052, poseMat({ color: 0x1f4fd8, roughness: 0.35 }));
  o.electrodes = [0.5, 2.1, 3.7, 5.3].map(a => part(tc - 0.05, tc + 0.05, 0.00062, poseMat({ color: 0x20242f, roughness: 0.4 }), a));
  o.marks = [0.12, 0.17, 0.22].map(t => part(t, t + 0.0035, 0.0049, poseMat({ color: 0x20242f, roughness: 0.5 })));
  const cuff = new THREE.SphereGeometry(1, 28, 18); cuff.scale(0.0095, 0.0145, 0.0095);
  o.cuff = new THREE.Mesh(cuff, plain({ color: 0xeaf2ff, transparent: true, opacity: 0.55, roughness: 0.15, depthWrite: false })); o.cuff.position.copy(curve.getPointAt(0.93)); o.cuff.rotation.x = 0.18; o.cuff.frustumCulled = false; pt.add(o.cuff);
  // 15 mm connector, pilot balloon and its line
  const con = new THREE.CylinderGeometry(0.0082, 0.0076, 0.024, 20); con.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangentAt(0).negate()))); con.translate(0, 1.6225, 0.1765);
  o.conn = add(con, poseMat({ color: 0xf0f4fb, roughness: 0.3 }));
  o.pilot = [add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.003, 1.563, 0.147], [0.016, 1.575, 0.143], [0.034, 1.585, 0.13], [0.047, 1.592, 0.114]].map(V)), 40, 0.0008, 6, false), poseMat({ color: 0xbcd3f5 }))];
  const bal = new THREE.SphereGeometry(1, 18, 12); bal.scale(0.0075, 0.0095, 0.0048); bal.translate(0.0505, 1.5945, 0.109); o.pilot.push(add(bal, poseMat({ color: 0x6d9cf0, roughness: 0.25, transparent: true, opacity: 0.92 })));
  return o;
}
function buildFaceMask(pt) { // clear adult mask: soft cushion, narrow over the bridge of the nose, hook ring around a 22 mm port
  const M = kitMats(), g = new THREE.Group(); pt.add(g); const mats = [];
  const clear = plain({ color: 0xdcebff, transparent: true, opacity: 0.34, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }), cush = plain({ color: 0xbfd8f8, transparent: true, opacity: 0.72, roughness: 0.25, depthWrite: false }), ring = plain({ color: 0x2f9e6a, roughness: 0.4, transparent: true }), port = plain({ color: 0xeef3fa, roughness: 0.3, transparent: true });
  const shape = (v, k) => { const up = Math.max(0, v.y / k); v.x *= 1 - 0.42 * up; }; // teardrop: narrower towards the nose
  const warp = geo => { const p = geo.getAttribute('position'), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); shape(v, 0.058); p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals(); return geo; };
  const dome = new THREE.SphereGeometry(0.043, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2); dome.rotateX(Math.PI / 2); dome.scale(0.95, 1.33, 0.82); put(g, warp(dome), clear);
  const rim = new THREE.TorusGeometry(0.043, 0.0095, 14, 60); rim.scale(0.95, 1.33, 0.85); put(g, warp(rim), cush);
  const neck = new THREE.CylinderGeometry(0.0112, 0.013, 0.022, 28); neck.rotateX(Math.PI / 2); put(g, neck, port, 0, -0.006, 0.043);
  put(g, new THREE.TorusGeometry(0.0165, 0.0028, 10, 40), ring, 0, -0.006, 0.037);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, pin = new THREE.CylinderGeometry(0.0017, 0.0017, 0.012, 8); pin.rotateX(Math.PI / 2); put(g, pin, ring, Math.cos(a) * 0.0165, -0.006 + Math.sin(a) * 0.0165, 0.045); }
  // pre-oxygenation runs through the same circuit: filter and Y-piece sit on the mask's port, the two limbs join them (buildLinks)
  const hme = plain({ color: 0xeef4fd, transparent: true, opacity: 0.82, roughness: 0.2 }), cyl = (r, h) => { const c = new THREE.CylinderGeometry(r, r, h, 32); c.rotateX(Math.PI / 2); return c; };
  put(g, cyl(0.027, 0.034), hme, 0, -0.006, 0.071); put(g, cyl(0.0277, 0.008), ring, 0, -0.006, 0.071); put(g, cyl(0.0115, 0.022), port, 0, -0.006, 0.098);
  for (const s of [1, -1]) put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.006, 0.105], [s * 0.006, 0.002, 0.116], [s * 0.013, 0.012, 0.122]].map(V)), 14, 0.0112, 14, false), port);
  mats.push(clear, cush, ring, port, hme);
  return { group: g, mats, base: mats.map(m => m.opacity) };
}
function screenTexture() { // anaesthetic monitor: ECG, plethysmograph, capnograph
  const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#070b12'; g.fillRect(0, 0, 512, 320);
  const trace = (y, colour, f) => { g.strokeStyle = colour; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= 360; x += 2) { const v = f((x % 90) / 90); if (x) g.lineTo(14 + x, y - v); else g.moveTo(14, y - v); } g.stroke(); };
  trace(72, '#46e27c', t => (t > 0.42 && t < 0.46 ? -7 : t >= 0.46 && t < 0.5 ? 44 : t >= 0.5 && t < 0.54 ? -12 : t > 0.68 && t < 0.82 ? 9 * Math.sin((t - 0.68) / 0.14 * Math.PI) : t > 0.24 && t < 0.34 ? 5 * Math.sin((t - 0.24) / 0.1 * Math.PI) : 0));
  trace(165, '#52d3f5', t => (t < 0.2 ? 38 * t / 0.2 : 38 * Math.exp(-(t - 0.2) * 3.2) + (t > 0.45 && t < 0.58 ? 7 : 0)) - 8);
  g.save(); g.scale(1, 1); g.strokeStyle = '#f4d44e'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= 360; x += 2) { const t = (x % 180) / 180, v = t < 0.45 ? 0 : t < 0.5 ? 42 * (t - 0.45) / 0.05 : t < 0.9 ? 42 + 6 * (t - 0.5) / 0.4 : t < 0.94 ? 48 * (0.94 - t) / 0.04 : 0; if (x) g.lineTo(14 + x, 270 - v); else g.moveTo(14, 270); } g.stroke(); g.restore();
  g.font = '600 46px system-ui, sans-serif'; g.textAlign = 'right';
  g.fillStyle = '#46e27c'; g.fillText('68', 498, 72); g.fillStyle = '#52d3f5'; g.fillText('99', 498, 160); g.fillStyle = '#f4d44e'; g.fillText('38', 498, 252);
  g.fillStyle = '#e8eefb'; g.font = '600 24px system-ui, sans-serif'; g.fillText('NIBP 118/72', 498, 304);
  g.font = '500 15px system-ui, sans-serif'; g.fillStyle = '#8b97b0'; g.fillText('HR', 498, 24); g.fillText('SpO2 %', 498, 112); g.fillText('EtCO2 mmHg', 498, 204);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
}
const PORTS = { insp: [-0.8, -0.02, -0.52], exp: [-0.8, -0.12, -0.52], monitor: [-0.8, 0.3, -0.5], nim: [-0.47, -0.1, 0.34], iv: [-0.47, 0.62, -0.66], warmer: [1.74, -0.3, 0.34], esu: [1.24, -0.02, -1.19], nimcart: [-0.86, -0.12, 1.5], suction: [0.12, -0.08, 1.1] };
function buildAnaesthesia(scene) { // machine at the head of the table on the patient's left, drip stand, nerve-monitor interface box
  const M = kitMats();
  slab(scene, M.white, -1.32, -0.82, FLOOR + 0.12, -0.2, -0.86, -0.42, 0.035); slab(scene, M.grey, -1.34, -0.8, -0.2, -0.16, -0.88, -0.4, 0.012);
  for (const y of [-0.58, -0.4]) { slab(scene, M.grey, -0.822, -0.815, y - 0.01, y + 0.01, -0.76, -0.52, 0.002); }
  for (const x of [-1.27, -0.87]) for (const z of [-0.81, -0.47]) { cyl(scene, M.rubber, 0.05, 0.035, x, FLOOR + 0.05, z, 'z'); cyl(scene, M.steel, 0.018, 0.09, x, FLOOR + 0.1, z); }
  slab(scene, M.white, -1.3, -0.9, -0.16, 0.18, -0.84, -0.5, 0.025);
  cyl(scene, M.clear, 0.075, 0.2, -1.02, 0.29, -0.76); cyl(scene, M.black, 0.058, 0.11, -1.02, 0.25, -0.76); cyl(scene, M.white, 0.085, 0.02, -1.02, 0.4, -0.76);
  const head = new THREE.Group(); head.position.set(-0.93, 0.43, -0.55); head.rotation.y = 0.95; scene.add(head);
  slab(head, M.dark, -0.19, 0.19, -0.125, 0.125, -0.025, 0.012, 0.008); put(head, new THREE.PlaneGeometry(0.35, 0.222), new THREE.MeshBasicMaterial({ map: screenTexture() }), 0, 0, 0.0135);
  cyl(scene, M.steel, 0.016, 0.3, -0.97, 0.24, -0.58);
  for (const p of [PORTS.insp, PORTS.exp]) cyl(scene, M.dark, 0.019, 0.045, p[0] - 0.012, p[1], p[2], 'x');
  // drip stand and bag
  const ivx = -0.47, ivz = -0.68; cyl(scene, M.steel, 0.012, 1.82, ivx, FLOOR + 0.93, ivz); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; line(scene, M.grey, [[ivx, FLOOR + 0.09, ivz], [ivx + 0.24 * Math.cos(a), FLOOR + 0.03, ivz + 0.24 * Math.sin(a)]], 0.011, 8); }
  line(scene, M.steel, [[ivx, FLOOR + 1.8, ivz], [ivx + 0.07, FLOOR + 1.84, ivz], [ivx + 0.07, FLOOR + 1.78, ivz]], 0.004, 20);
  slab(scene, plain({ color: 0xd8ecff, transparent: true, opacity: 0.6, roughness: 0.15, depthWrite: false }), ivx + 0.02, ivx + 0.12, 0.66, 0.86, ivz - 0.022, ivz + 0.022, 0.02); cyl(scene, M.clear, 0.011, 0.055, ivx + 0.07, 0.62, ivz);
  // nerve monitor patient interface box, clamped near the head of the table
  slab(scene, M.grey, -0.54, -0.42, -0.14, -0.07, 0.31, 0.37, 0.014); for (const [i, m] of [M.red, M.blue, M.green, M.white].entries()) cyl(scene, m, 0.006, 0.008, -0.52 + i * 0.027, -0.068, 0.34);
}
function buildLights(scene) { // two ceiling-mounted LED operating lights, about 80 and 64 cm across
  const M = kitMats(), g = new THREE.Group(); scene.add(g);
  for (const [r, x, y, z] of [[0.36, 0.5, 1.5, 0.62], [0.29, -0.62, 1.58, -0.5]]) {
    const h = new THREE.Group(); h.position.set(x, y, z); h.lookAt(0.2, 0.45, 0); g.add(h);
    const dome = new THREE.CylinderGeometry(r * 0.9, r, 0.085, 56); dome.rotateX(-Math.PI / 2); put(h, dome, M.white, 0, 0, -0.02);
    put(h, new THREE.TorusGeometry(r, 0.018, 12, 64), M.grey, 0, 0, 0.022);
    const lens = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff6e8, emissiveIntensity: 0.85, roughness: 0.4 });
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; put(h, new THREE.CircleGeometry(r * 0.15, 24), lens, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, 0.026); }
    const grip = new THREE.CylinderGeometry(0.018, 0.026, 0.13, 20); grip.rotateX(Math.PI / 2); put(h, grip, M.steel, 0, 0, 0.09);
    line(g, M.white, [[x, y + 0.03, z], [x * 1.35, y + 0.34, z * 1.35], [x * 0.5, y + 0.52, z * 0.5], [0, y + 0.95, 0]], 0.028, 50);
  }
  return g;
}
function buildMayo(scene) { // instrument stand across the lower legs, with a drape and a laid-out set
  const M = kitMats(), g = new THREE.Group(); scene.add(g);
  const x = 0.9, y = 0.2; // over the thighs, which drop with the head-up tilt
  slab(g, M.drape, x - 0.2, x + 0.2, y - 0.025, y, -0.27, 0.27, 0.01); slab(g, M.drape, x - 0.2, x + 0.2, y - 0.11, y - 0.02, 0.255, 0.272, 0.004); slab(g, M.drape, x - 0.2, x + 0.2, y - 0.11, y - 0.02, -0.272, -0.255, 0.004);
  line(g, M.steel, [[x, y - 0.03, 0.26], [x, y - 0.1, 0.44], [x, FLOOR + 0.1, 0.46]], 0.015, 40); slab(g, M.steel, x - 0.22, x + 0.22, FLOOR + 0.05, FLOOR + 0.08, 0.2, 0.6, 0.008);
  for (let i = 0; i < 9; i++) { const zx = -0.21 + i * 0.052, L = 0.13 + (i % 3) * 0.018; line(g, M.steel, [[x - L / 2, y + 0.006, zx], [x, y + 0.006, zx], [x + L / 2 - 0.02, y + 0.006, zx + 0.004], [x + L / 2, y + 0.006, zx + 0.012]], 0.0032, 24); if (i > 2) for (const s of [1, -1]) put(g, new THREE.TorusGeometry(0.0105, 0.0027, 8, 24), M.steel, x - L / 2 - 0.008, y + 0.006, zx + s * 0.011).rotation.x = Math.PI / 2; }
  return g;
}
/* Leads and hoses that join the moving patient to things standing on the floor: rebuilt when the table or neck moves. */
function buildLinks(scene) {
  const M = kitMats();
  const L = [ // from (atlas coordinates on the patient), to (port), sag, radius, material, corrugated, shown from (state key)
    { id: 'insp', a: [0.012, 1.757, 0.185], to: 'insp', sag: 0.05, via: [0.05, 0.12, -0.18], r: 0.0108, m: M.limb, ribbed: true, key: 'circuit' },
    { id: 'exp', a: [-0.012, 1.757, 0.185], to: 'exp', sag: 0.09, via: [-0.05, 0.05, -0.2], r: 0.0108, m: M.limbB, ribbed: true, key: 'circuit' },
    { id: 'minsp', a: [0.013, 1.544, 0.212], mask: true, to: 'insp', sag: 0.04, via: [0.05, 0.1, -0.16], r: 0.0108, m: M.limb, ribbed: true, key: 'maskA' },
    { id: 'mexp', a: [-0.013, 1.544, 0.212], mask: true, to: 'exp', sag: 0.08, via: [-0.05, 0.05, -0.18], r: 0.0108, m: M.limbB, ribbed: true, key: 'maskA' },
    { id: 'capno', a: [0.02, 1.715, 0.205], to: 'monitor', sag: 0.1, r: 0.0017, m: M.yellow, key: 'circuit' },
    { id: 'nimr', a: [-0.002, 1.607, 0.172], to: 'nim', sag: -0.02, via: [-0.13, 0, 0.04], r: 0.0012, m: M.red, key: 'circuit' },
    { id: 'niml', a: [0.002, 1.607, 0.172], to: 'nim', sag: 0.0, via: [-0.13, 0, 0.055], r: 0.0012, m: M.blue, key: 'circuit' },
    { id: 'nimg', a: [-0.044, 1.357, 0.069], to: 'nim', sag: 0.02, via: [0, -0.02, 0.2], r: 0.0011, m: M.green, key: 'circuit', patient: true },
    { id: 'nims', a: [-0.064, 1.353, 0.068], to: 'nim', sag: 0.05, via: [0, -0.02, 0.22], r: 0.0011, m: M.white, key: 'circuit', patient: true },
    { id: 'ecgr', a: [-0.152, 1.39, 0.044], to: 'monitor', sag: 0.14, via: [0, -0.12, 0.24], r: 0.0012, m: M.white, patient: true },
    { id: 'ecgl', a: [0.152, 1.39, 0.044], to: 'monitor', sag: 0.14, via: [0, -0.06, -0.14], r: 0.0012, m: M.black, patient: true },
    { id: 'ecgf', a: [0.115, 1.232, 0.072], to: 'monitor', sag: 0.18, via: [0, -0.04, -0.22], r: 0.0012, m: M.red, patient: true },
    { id: 'plate', a: [-0.158, 0.72, -0.005], to: 'esu', sag: 0.2, via: [0.1, -0.1, 0.25], r: 0.0022, m: M.grey, patient: true },
    { id: 'nimbox', tab: true, a: [-0.45, -0.105, 0.37], to: 'nimcart', sag: 0.22, r: 0.0028, m: M.dark },
    { id: 'sucker', a: [-0.1, 1.345, 0.095], to: 'suction', sag: 0.02, via: [0.05, 0.1, 0.12], r: 0.0042, m: M.clear, key: 'drape' },
    { id: 'pencil', a: [0.095, 1.335, 0.098], to: 'esu', sag: 0.05, via: [0.2, 0.16, -0.2], r: 0.0018, m: M.blue, key: 'drape' },
    { id: 'bp', a: [0.196, 1.2, -0.02], to: 'monitor', sag: 0.24, via: [0, 0.05, -0.2], r: 0.0042, m: M.dark, patient: true },
    { id: 'spo2', a: [0.238, 0.832, -0.07], to: 'monitor', sag: 0.34, via: [0, 0.0, -0.32], r: 0.0012, m: M.grey, patient: true },
    { id: 'iv', a: [0.226, 0.9, -0.058], to: 'iv', sag: 0.16, via: [0.0, 0.12, -0.3], r: 0.0017, m: M.clear, patient: true },
  ];
  L.forEach(l => { l.mesh = put(scene, new THREE.BufferGeometry(), l.m); });
  return { list: L, key: '' };
}
function linksSet(links, S) {
  const key = [S.tilt, S.ext, S.lift, S.mask].map(v => v.toFixed(4)).join();
  const seeThrough = S.skinA < 0.98, draped = S.drape > 0.9; links.list.forEach(l => { l.mesh.visible = (!l.key || S[l.key] > 0.5) && !(l.patient && (seeThrough || draped)); }); // chest leads are not seen through the head, or under the drape
  if (links.key === key) return; links.key = key;
  for (const l of links.list) {
    const at = l.mask ? [l.a[0], l.a[1], l.a[2] + 0.12 * (1 - S.mask)] : l.a, a = l.tab ? preop.o.tab.localToWorld(V(at)) : preopWorld(V(at), S), b = V(PORTS[l.to]), mid = a.clone().lerp(b, 0.5); mid.y -= l.sag; if (l.via) mid.add(V(l.via));
    const head = l.tab ? new THREE.Vector3(0, -0.4, 1).normalize() : preopWorld(V([at[0], at[1] + 0.07, at[2]]), S).sub(a).normalize(), first = a.clone().addScaledVector(head, l.ribbed ? 0.07 : 0.02);
    const c = new THREE.CatmullRomCurve3([a, first, mid, b.clone().add(V([0.1, 0, 0])), b], false, 'centripetal');
    l.mesh.geometry.dispose(); l.mesh.geometry = l.ribbed ? corrugated(c, 170, l.r) : new THREE.TubeGeometry(c, 70, l.r, 7, false);
  }
}
function buildCircuitHead(add) { // catheter mount, heat-and-moisture exchange filter and Y-piece on the tube
  const M = kitMats(), parts = [];
  const mount = new THREE.CatmullRomCurve3([[0, 1.633, 0.181], [0, 1.652, 0.19], [0, 1.678, 0.193]].map(V));
  parts.push(add(corrugated(mount, 26, 0.0096), poseMat({ color: 0xdbe7f6, transparent: true, opacity: 0.85, roughness: 0.35, side: THREE.DoubleSide })));
  const filt = new THREE.CylinderGeometry(0.029, 0.029, 0.036, 36); filt.translate(0, 1.697, 0.1935); parts.push(add(filt, poseMat({ color: 0xeef4fd, transparent: true, opacity: 0.82, roughness: 0.2 })));
  const label = new THREE.CylinderGeometry(0.0297, 0.0297, 0.008, 36); label.translate(0, 1.697, 0.1935); parts.push(add(label, poseMat({ color: 0x35a06c, roughness: 0.4 })));
  const stem = new THREE.CylinderGeometry(0.0115, 0.0115, 0.028, 20); stem.translate(0, 1.729, 0.1925); parts.push(add(stem, poseMat({ color: 0xe8eef8 })));
  for (const s of [1, -1]) parts.push(add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 1.738, 0.192], [s * 0.006, 1.748, 0.189], [s * 0.013, 1.759, 0.185]].map(V)), 14, 0.0112, 14, false), poseMat({ color: 0xe8eef8 })));
  const port = new THREE.CylinderGeometry(0.003, 0.003, 0.014, 10); port.rotateZ(Math.PI / 2); port.translate(0.031, 1.707, 0.1995); parts.push(add(port, poseMat({ color: 0xf2c84a })));
  const foam = slabGeo(0.066, 0.04, 0.082, 0.012); foam.translate(0, 1.68, 0.125); parts.push(add(foam, poseMat({ color: 0xdfe8f6, roughness: 0.98 }))); // padding on the forehead takes the weight of the circuit
  return parts;
}
function buildPatientMonitoring(add, field) { // applied before induction, clear of the neck
  const M = kitMats(), out = [];
  const disc = (x, y, colour) => { const z = drapeHeight(x, y, field) + 0.0025, g = new THREE.CylinderGeometry(0.021, 0.021, 0.0035, 28); g.rotateX(Math.PI / 2); g.translate(x, y, z); out.push(add(g, poseMat({ color: 0xf6f8fc, roughness: 0.9 }))); const n = new THREE.SphereGeometry(0.006, 12, 8); n.translate(x, y, z + 0.0045); out.push(add(n, poseMat({ color: colour }))); };
  disc(-0.152, 1.39, 0xf4f4f4); disc(0.152, 1.39, 0x1b1d22); disc(0.115, 1.232, 0xd23b3b); // ECG white, black, red
  for (const [x, y, colour] of [[-0.044, 1.36, 0x2e9e58], [-0.064, 1.356, 0xf4f4f4]]) { const z = drapeHeight(x, y, field) + 0.0015, tp = new THREE.BoxGeometry(0.017, 0.015, 0.001); tp.translate(x, y, z); out.push(add(tp, poseMat({ color: 0xeef4ff, transparent: true, opacity: 0.7 }))); const hub = new THREE.BoxGeometry(0.0055, 0.011, 0.004); hub.translate(x, y, z + 0.0025); out.push(add(hub, poseMat({ color: colour }))); } // the nerve monitor's ground and return needles, upper chest, placed before the prep
  const cuff = limbGeo([[0.178, 1.262, -0.06], [0.19, 1.2, -0.063], [0.205, 1.145, -0.066]], [0.047, 0.0465, 0.044]); out.push(add(cuff, poseMat({ color: 0x27406f, roughness: 0.85 })));
  const probe = new THREE.BoxGeometry(0.014, 0.036, 0.02); probe.translate(0.238, 0.832, -0.072); out.push(add(probe, poseMat({ color: 0x8793ab })));
  const dress = new THREE.BoxGeometry(0.028, 0.04, 0.004); dress.translate(0.226, 0.905, -0.052); out.push(add(dress, poseMat({ color: 0xeef6ff, transparent: true, opacity: 0.75 })));
  for (const s of [1, -1]) { // intermittent compression sleeves on the calves
    out.push(add(limbGeo(side([[0.0936, 0.455, -0.031], [0.0943, 0.32, -0.043], [0.0948, 0.2, -0.057]], s), [0.0585, 0.0505, 0.0435]), poseMat({ color: 0xbfd9f4, roughness: 0.95 })));
    const bl = new THREE.SphereGeometry(1, 20, 12); bl.scale(0.025, 0.085, 0.007); bl.translate(s * 0.094, 0.325, 0.0095); out.push(add(bl, poseMat({ color: 0x7ea2d8, roughness: 0.8 })));
  }
  const wrap = (y0, y1, a0, a1, r, colour, metal) => { const pos = [], idx = [], n = 20; for (let j = 0; j <= 1; j++) for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pos.push(-(0.0902 + r * Math.sin(a)), j ? y1 : y0, -0.03 + r * Math.cos(a)); } for (let i = 0; i < n; i++) idx.push(i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); out.push(add(g, poseMat({ color: colour, metalness: metal || 0, roughness: 0.5, side: THREE.DoubleSide }))); };
  wrap(0.655, 0.79, -0.12, 1.62, 0.0712, 0x3a6fc4); wrap(0.665, 0.78, -0.04, 1.54, 0.0718, 0xc9d3e2, 0.4); // split return plate, anterolateral right thigh
  return out;
}

/* ---- videolaryngoscope: curved blade into the vallecula, screen facing the anaesthetist at the head ---- */
function flatBar(parent, mat, pts, width, thick, face, segs) { // a flat bar along a curve; 'face' is the direction its broad face looks
  const c = new THREE.CatmullRomCurve3(pts.map(p => (p.isVector3 ? p : V(p))), false, 'centripetal'), n = segs || 40, pos = [], idx = [];
  for (let i = 0; i <= n; i++) { const u = i / n, p = c.getPointAt(u), t = c.getTangentAt(u), s = new THREE.Vector3().crossVectors(face, t).normalize(), f = new THREE.Vector3().crossVectors(t, s).normalize();
    for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { const q = p.clone().addScaledVector(s, a * width / 2).addScaledVector(f, b * thick / 2); pos.push(q.x, q.y, q.z); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
  idx.push(0, 1, 2, 0, 2, 3, n * 4, n * 4 + 2, n * 4 + 1, n * 4, n * 4 + 3, n * 4 + 2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const flat = g.toNonIndexed(); flat.computeVertexNormals(); return put(parent, flat, mat);
}
const between = (parent, mat, a, b, r, r2) => { const A = V(a), d = V(b).sub(A), g = new THREE.CylinderGeometry(r2 || r, r, d.length(), 20); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))); g.translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2); return put(parent, g, mat); };
function glottisTexture() { const c = document.createElement('canvas'); c.width = 256; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#7a2f33'; g.fillRect(0, 0, 256, 200); const r = g.createRadialGradient(128, 100, 10, 128, 100, 120); r.addColorStop(0, '#e0908a'); r.addColorStop(1, '#5a1c22'); g.fillStyle = r; g.fillRect(0, 0, 256, 200); g.fillStyle = '#16070a'; g.beginPath(); g.moveTo(128, 52); g.lineTo(162, 156); g.lineTo(94, 156); g.closePath(); g.fill(); g.strokeStyle = '#f3ead9'; g.lineWidth = 9; g.lineCap = 'round'; for (const x of [162, 94]) { g.beginPath(); g.moveTo(128, 50); g.lineTo(x, 158); g.stroke(); } const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; }
function buildScope(pt) {
  const M = kitMats(), g = new THREE.Group(); pt.add(g);
  const blade = plain({ color: 0x9fb4d6, roughness: 0.25, transparent: true, opacity: 0.9 });
  flatBar(g, blade, [[0, 1.5225, 0.12], [0, 1.521, 0.098], [0, 1.5195, 0.076], [0, 1.5145, 0.056], [0, 1.505, 0.043], [0, 1.4975, 0.039]], 0.017, 0.0036, new THREE.Vector3(0, 1, 0), 40);
  between(g, M.dark, [0, 1.5225, 0.118], [0, 1.506, 0.172], 0.0085, 0.0125); between(g, M.dark, [0, 1.506, 0.17], [0, 1.4915, 0.216], 0.0135);
  const head = new THREE.Group(); head.position.set(0, 1.486, 0.238); head.rotation.x = -0.28; g.add(head);
  slab(head, M.dark, -0.036, 0.036, -0.011, 0.009, -0.027, 0.029, 0.006); const sc = put(head, new THREE.PlaneGeometry(0.058, 0.046), new THREE.MeshBasicMaterial({ map: glottisTexture() }), 0, 0.0096, 0.001); sc.rotation.x = -Math.PI / 2; sc.rotation.z = Math.PI;
  return g;
}

/* ---- retractors, in the operating position (posed atlas coordinates, already lifted) ---- */
function buildJoll(pt, field) { // upper and lower arm, each ending in a ratcheted clip in the middle of a skin flap; a screw spreads them; the frame lies flat to the patient's left
  const g = new THREE.Group(); pt.add(g);
  const steel = plain({ color: 0xd4dbe6, metalness: 0.78, roughness: 0.28 }), dim = plain({ color: 0x9aa4b6, metalness: 0.7, roughness: 0.45 });
  const surf = (x, y) => posePoint(new THREE.Vector3(x, y, Math.max(-0.06, field(x, y))), { ext: preop.E2, turn: 0, lift: LIFT });
  const w = woundShape(1, 0, 0), top = surf(0, w.cy + w.h), bot = surf(0, w.cy - w.h); top.z += 0.0035; bot.z += 0.0035;
  const mid = (top.y + bot.y) / 2, zc = Math.max(top.z, bot.z) + 0.004, X = 0.126;
  let zp = -1; for (let x = 0.03; x <= X; x += 0.006) for (const dy of [-0.052, -0.03, 0, 0.03, 0.052]) { if (x > 0.1 && Math.abs(dy) > 0.035) continue; zp = Math.max(zp, zc + (surf(x, mid + dy).z + 0.0045 - zc) * (X - 0.03) / Math.max(0.012, x - 0.03)); }
  zp = Math.min(zp, zc + 0.004);
  const P = (x, y) => new THREE.Vector3(x, y, zc + (zp - zc) * Math.max(0, x - 0.03) / (X - 0.03)); // a point in the plane of the frame
  const n = new THREE.Vector3().crossVectors(new THREE.Vector3(X - 0.03, 0, zp - zc), new THREE.Vector3(0, 1, 0)).normalize(); if (n.z < 0) n.negate();
  for (const [s, tip] of [[1, top], [-1, bot]]) {
    const J = P(0.036, tip.y + s * 0.001);
    flatBar(g, steel, [J, P(0.058, mid + s * 0.046), P(0.078, mid + s * 0.0535), P(0.098, mid + s * 0.044), P(0.114, mid + s * 0.022), P(X, mid + s * 0.003)], 0.0095, 0.0028, n, 48);
    // the clip: two curved jaws round a teardrop eye, meeting on the flap
    for (const k of [1, -1]) { const e = tip.clone().lerp(J, 0.5); e.y += k * 0.0072; e.z += 0.0045; line(g, steel, [J, e, tip.clone().add(new THREE.Vector3(0.006, k * 0.0022, 0.0015)), tip.clone().add(new THREE.Vector3(-0.0005, 0, -0.0022))], 0.00135, 28); }
    cyl(g, dim, 0.0034, 0.005, J.x, J.y, J.z, 'z');
    for (const k of [1, -1]) { flatBar(g, steel, [J, J.clone().add(new THREE.Vector3(0.011, k * 0.0065, 0.001)), J.clone().add(new THREE.Vector3(0.021, k * 0.0075, 0.001))], 0.0036, 0.0016, n, 10); for (let i = 0; i < 4; i++) cyl(g, dim, 0.0007, 0.004, J.x + 0.013 + i * 0.0023, J.y + k * 0.0092, J.z + 0.001, 'y'); }
  }
  put(g, new THREE.CylinderGeometry(0.0062, 0.0062, 0.006, 20), dim).position.copy(P(X, mid)); // bottom pivot
  // transverse screw about 4 cm above the pivot, with its knurled barrel and lock nut
  const xs = X - 0.04, a = P(xs, mid - 0.0495), b = P(xs, mid + 0.0495), on = v => v.clone().addScaledVector(n, 0.0035);
  between(g, steel, on(a).toArray(), on(b).toArray(), 0.0017);
  for (const [y0, y1, r] of [[-0.033, -0.016, 0.0029], [0.018, 0.035, 0.0029], [-0.009, 0.009, 0.0066], [0.0105, 0.015, 0.0048]]) between(g, r > 0.004 ? dim : steel, on(P(xs, mid + y0)).toArray(), on(P(xs, mid + y1)).toArray(), r);
  for (let i = 0; i < 18; i++) { const t = i / 18 * Math.PI * 2, side_ = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize(), off = side_.multiplyScalar(Math.cos(t) * 0.0067).addScaledVector(n, Math.sin(t) * 0.0067); between(g, steel, on(P(xs, mid - 0.0085)).add(off).toArray(), on(P(xs, mid + 0.0085)).add(off).toArray(), 0.0006); }
  return g;
}
function buildRightAngle(pt, field) { // Kocher-Langenbeck: a 14 mm blade turned down into the wound under the strap muscles, loop handle out over the drape
  const g = new THREE.Group(); pt.add(g);
  const steel = plain({ color: 0xdfe5ee, metalness: 0.8, roughness: 0.2 });
  const surf = (x, y) => posePoint(new THREE.Vector3(x, y, Math.max(-0.06, field(x, y))), { ext: preop.E2, turn: 0, lift: LIFT });
  const w = woundShape(1, 0, 0), edge = surf(-w.w, w.cy + 0.002), far = surf(-0.13, w.cy - 0.012);
  const at = (dx, dy, dz) => edge.clone().add(new THREE.Vector3(dx, dy, dz)), up = new THREE.Vector3(0, 1, 0);
  const along = new THREE.CatmullRomCurve3([at(0.0075, 0, -0.027), at(0.0025, 0, -0.0285), at(-0.0005, 0, -0.014), at(-0.0015, 0, 0.0015), at(-0.007, 0, 0.0065)], false, 'centripetal');
  const face = new THREE.Vector3(0, 0, 0);
  { const pts = along.getPoints(30), pos = [], idx = []; for (const p of pts) pos.push(p.x, p.y - 0.007, p.z, p.x, p.y + 0.007, p.z); for (let i = 0; i < pts.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setIndex(idx); gg.computeVertexNormals(); const m = plain({ color: 0xdfe5ee, metalness: 0.8, roughness: 0.2, side: THREE.DoubleSide }); put(g, gg, m); }
  const hx = far.x - edge.x, hy = far.y - edge.y, hz = Math.max(0.006, far.z - edge.z + 0.012), H = t => at(hx * t, hy * t, 0.0065 + (hz - 0.0065) * t);
  const n = new THREE.Vector3(0, 0, 1);
  flatBar(g, steel, [at(-0.007, 0, 0.0065), H(0.22), H(0.55)], 0.0085, 0.003, n, 20);
  const c = H(0.78), d = H(1).sub(H(0.55)).normalize(), s = new THREE.Vector3().crossVectors(n, d).normalize(), L = H(1).distanceTo(H(0.55)) / 2;
  const loop = []; for (let i = 0; i <= 24; i++) { const t = Math.PI + i / 24 * Math.PI * 2; loop.push(c.clone().addScaledVector(d, Math.cos(t) * L).addScaledVector(s, Math.sin(t) * 0.0155)); }
  line(g, steel, loop, 0.0028, 60);
  return g;
}

/* ---- the anaesthetic screen and what stands round the room ---- */
function buildScreen(tab) { // a bar on two poles clamped to the side rails, with a drape hung from it between the field and the anaesthetist
  const M = kitMats(), g = new THREE.Group(); tab.add(g); const x = -0.118, top = 0.5, low = 0.272;
  for (const z of [-0.305, 0.305]) { cyl(g, M.steel, 0.0095, top + 0.1, x, (top - 0.1) / 2, z); slab(g, M.steel, x - 0.022, x + 0.022, -0.1, -0.045, z - 0.02, z + 0.02, 0.005); }
  cyl(g, M.steel, 0.0085, 0.63, x, top, 0, 'z');
  const cloth = plain({ color: 0x3f78b8, roughness: 0.95, side: THREE.DoubleSide, transparent: true }), geo = new THREE.PlaneGeometry(0.58, top - low, 60, 12), p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i), k = (top - low) / 2 - v; p.setXYZ(i, x + 0.011 + 0.006 * Math.sin(u * 70) * Math.min(1, k * 9), (top + low) / 2 + v, u); } geo.computeVertexNormals(); put(g, geo, cloth);
  const hem = new THREE.CylinderGeometry(0.0125, 0.0125, 0.58, 16); hem.rotateX(Math.PI / 2); put(g, hem, cloth, x, top, 0);
  return { group: g, mat: cloth };
}
function nimTexture() { const c = document.createElement('canvas'); c.width = 400; c.height = 260; const g = c.getContext('2d'); g.fillStyle = '#0a1020'; g.fillRect(0, 0, 400, 260); g.font = '600 18px system-ui, sans-serif'; g.fillStyle = '#9fb0d0'; g.fillText('LEFT VOCAL FOLD', 14, 28); g.fillText('RIGHT VOCAL FOLD', 14, 150);
  for (const [y, colour, spike] of [[82, '#4a8cff', 0], [204, '#ff5a52', 1]]) { g.strokeStyle = colour; g.lineWidth = 3; g.beginPath(); for (let x = 14; x <= 386; x += 2) { let v = Math.sin(x * 0.31) * 1.6 + Math.sin(x * 0.83) * 1.1; if (spike && x > 150 && x < 186) v = x < 162 ? (x - 150) * 3.4 : x < 174 ? 40 - (x - 162) * 6.4 : -37 + (x - 174) * 3.1; if (x > 14) g.lineTo(x, y - v); else g.moveTo(x, y - v); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; }
function buildRoom(scene) { // nerve monitor in the surgeon's line of sight, diathermy more than 3 m from it, suction, back table beyond the feet
  const M = kitMats(), g = new THREE.Group(); scene.add(g);
  const trolley = (x, z, w, d, h) => { for (const dx of [-1, 1]) for (const dz of [-1, 1]) { cyl(g, M.steel, 0.011, h, x + dx * (w / 2 - 0.02), FLOOR + 0.06 + h / 2, z + dz * (d / 2 - 0.02)); cyl(g, M.rubber, 0.035, 0.026, x + dx * (w / 2 - 0.02), FLOOR + 0.035, z + dz * (d / 2 - 0.02), 'z'); } for (const f of [0.18, 1]) slab(g, M.white, x - w / 2, x + w / 2, FLOOR + 0.06 + h * f - 0.018, FLOOR + 0.06 + h * f, z - d / 2, z + d / 2, 0.006); };
  // nerve monitor: white-framed landscape touchscreen with a tubular handle
  trolley(-0.9, 1.52, 0.42, 0.4, 0.72); cyl(g, M.grey, 0.018, 0.36, -0.9, FLOOR + 0.96, 1.52);
  const scr = new THREE.Group(); scr.position.set(-0.9, 0.34, 1.52); scr.rotation.y = Math.PI * 0.86; g.add(scr); slab(scr, M.white, -0.2, 0.2, -0.14, 0.14, -0.03, 0.012, 0.016); put(scr, new THREE.PlaneGeometry(0.355, 0.232), new THREE.MeshBasicMaterial({ map: nimTexture() }), 0, 0, 0.0135);
  line(scr, M.grey, [[-0.2, 0.08, -0.02], [-0.18, 0.2, -0.02], [0.18, 0.2, -0.02], [0.2, 0.08, -0.02]], 0.011, 40);
  // diathermy and vessel-sealing generator
  trolley(1.28, -1.34, 0.46, 0.4, 0.74); slab(g, M.grey, 1.09, 1.47, -0.098, 0.07, -1.5, -1.19, 0.02); slab(g, M.dark, 1.12, 1.44, -0.07, 0.045, -1.192, -1.186, 0.002); [M.yellow, M.blue, M.white].forEach((m, i) => cyl(g, m, 0.016, 0.008, 1.17 + i * 0.1, -0.035, -1.184, 'z'));
  // suction canisters on their stand
  cyl(g, M.steel, 0.013, 0.78, 0.2, FLOOR + 0.42, 1.14); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; line(g, M.grey, [[0.2, FLOOR + 0.07, 1.14], [0.2 + 0.2 * Math.cos(a), FLOOR + 0.03, 1.14 + 0.2 * Math.sin(a)]], 0.01, 8); }
  for (const x of [0.12, 0.28]) { cyl(g, M.clear, 0.062, 0.24, x, -0.22, 1.12); cyl(g, plain({ color: 0x9d3a34, roughness: 0.4, transparent: true, opacity: 0.8 }), 0.058, 0.035, x, -0.32, 1.12); cyl(g, M.white, 0.067, 0.022, x, -0.088, 1.12); }
  // back table beyond the foot of the operating table
  trolley(2.22, -0.46, 0.7, 1.46, 0.82); slab(g, M.drape, 1.84, 2.6, -0.02, 0.0, -1.23, 0.31, 0.006); for (const z of [-1.222, 0.302]) slab(g, M.drape, 1.84, 2.6, -0.46, -0.008, z - 0.006, z + 0.006, 0.003); for (const x of [1.848, 2.592]) slab(g, M.drape, x - 0.006, x + 0.006, -0.46, -0.008, -1.23, 0.31, 0.003);
  for (let i = 0; i < 12; i++) line(g, M.steel, [[1.96, 0.007, -1.05 + i * 0.062], [2.1 + (i % 4) * 0.016, 0.007, -1.046 + i * 0.062]], 0.0036, 6);
  put(g, new THREE.CylinderGeometry(0.085, 0.062, 0.055, 32, 1, true), plain({ color: 0xc6cfde, metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide }), 2.4, 0.028, -0.88); for (let i = 0; i < 5; i++) slab(g, M.foam, 2.3, 2.42, 0.001 + i * 0.006, 0.006 + i * 0.006, -0.12, 0.02, 0.002);
  return g;
}
