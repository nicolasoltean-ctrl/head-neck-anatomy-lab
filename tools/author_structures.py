"""Add the structures that Z-Anatomy lacks (or gets wrong) for thyroid surgery.

  /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 tools/author_structures.py [--extra DIR]

(any Python with numpy will do). Run from the project root, after tools/split_branches.py and before build3d.py. Re-runnable: the
records it removed or moved are kept in meshes/authored_originals.json, untouched copies of the meshes it reshapes in
meshes/pristine/, and its own entries are replaced each time.

What it writes into meshes/ (and meshes/manifest.json, flagged "authored": "drawn" (invented course or shape; the viewer says so)
or "source" (exported from the source model)):
  * a full-sized thyroid gland (lobes, isthmus, pyramidal lobe, tubercles of Zuckerkandl, ligaments of Berry) and the four
    parathyroid glands, fitted around the model's airway (tools/thyroid_field.py);
  * room for that gland: strap muscles carried forward, carotid sheath contents sideways, scalenus anterior and a few lymph nodes
    moved with them;
  * arteries (superior thyroid with its branches, superior laryngeal, infrahyoid, cricothyroid, inferior thyroid, ascending
    cervical), veins (superior, middle and inferior thyroid, the venous plexus on the gland, anterior jugular veins with the
    jugular arch, brachiocephalic veins, superior vena cava), nerves (recurrent laryngeal, superior laryngeal with its internal
    and external branches, ansa cervicalis, phrenic) and the prelaryngeal node;
  * the fascial planes as sheets: infrahyoid fascia and linea alba cervicalis, pretracheal and buccopharyngeal fascia, carotid
    sheaths, prevertebral fascia; the source model's investing fascia moves to the same "fascia" layer;
  * oesophagus and thymus, if --extra points at a folder with oesophagus.bin, thymus-lobe-l.bin, thymus-lobe-r.bin exported by
    tools/export_meshes.py (the source model has them, but they were outside the head-and-neck selection).
Drawn pieces are schematic: courses and relations follow Netter plates 33-34 and 87-89 and the Open Access Atlas thyroidectomy
chapter; their exact millimetres are not measurements.
"""
import hashlib, json, math, pathlib, shutil, struct, sys
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "tools"))
import thyroid_field as F

M = HERE / "meshes"
EXTRA = ("oesophagus", "thymus-lobe-l", "thymus-lobe-r")
SIDES = ((1, "l"), (-1, "r"))

# ---------------------------------------------------------------- mesh files (HNM1, see export_meshes.py)
def read_bin(path):
    b = open(path, "rb").read(); nV, nI = struct.unpack_from("<II", b, 4)
    mn = np.array(struct.unpack_from("<3f", b, 12)); mx = np.array(struct.unpack_from("<3f", b, 24))
    q = np.frombuffer(b, dtype="<i2", count=nV * 3, offset=36).reshape(-1, 3).astype(float)
    v = mn + (q + 32767) / 65534 * (mx - mn)
    idx = np.frombuffer(b, dtype="<u4" if nV > 65535 else "<u2", count=nI, offset=36 + nV * 6).reshape(-1, 3).astype(np.int64)
    return v * 1000.0, idx  # millimetres

def write_bin(path, v_mm, idx):
    v = np.asarray(v_mm, float) / 1000.0; idx = np.asarray(idx, np.int64).reshape(-1)
    n = len(v); mn = v.min(0); mx = v.max(0); rng = np.maximum(mx - mn, 1e-9)
    q = np.round((v - mn) / rng * 65534 - 32767).astype("<i2")
    with open(path, "wb") as f:
        f.write(b"HNM1"); f.write(struct.pack("<II", n, len(idx))); f.write(struct.pack("<6f", *mn, *mx)); f.write(q.tobytes())
        f.write(idx.astype("<u4" if n > 65535 else "<u2").tobytes())
    return {"verts": n, "tris": len(idx) // 3, "bbox": [round(float(x), 4) for x in list(mn) + list(mx)], "bytes": pathlib.Path(path).stat().st_size}

# ---------------------------------------------------------------- tubes
def spline(points, step=0.6):
    P = np.array(points, float)
    if len(P) == 2: P = np.array([P[0], (P[0] * 2 + P[1]) / 3, (P[0] + P[1] * 2) / 3, P[1]])
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1:i + 3]; n = max(2, int(np.linalg.norm(p2 - p1) / step))
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1]); return np.array(out)

def tube(points, radii, sides=10, step=0.6, line=None):
    """Tube through waypoints (mm). radii: [(u, r)] along the length, u 0..1. line: use these points as they are."""
    line = spline(points, step) if line is None else np.asarray(line, float); n = len(line)
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1); u = np.concatenate([[0], np.cumsum(seg)]); u /= u[-1]
    rr = np.interp(u, [a for a, _ in radii], [b for _, b in radii])
    T = np.gradient(line, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    a = np.array([0.0, 0.0, 1.0]) - T[0][2] * T[0]
    if np.linalg.norm(a) < 1e-3: a = np.array([1.0, 0, 0]) - T[0][0] * T[0]
    a /= np.linalg.norm(a); verts = []
    for k in range(n):
        a = a - (a @ T[k]) * T[k]; a /= max(np.linalg.norm(a), 1e-12)  # carry the frame along without twisting
        b = np.cross(T[k], a)
        for s in range(sides):
            t = 2 * math.pi * s / sides; verts.append(line[k] + rr[k] * (math.cos(t) * a + math.sin(t) * b))
    idx = []
    for k in range(n - 1):
        for s in range(sides):
            s2 = (s + 1) % sides; p, q, r, t = k * sides + s, k * sides + s2, (k + 1) * sides + s, (k + 1) * sides + s2
            idx += [p, q, r, q, t, r]
    for end, first in ((0, True), (n - 1, False)):  # close the ends
        c = len(verts); verts.append(line[end] + (-T[end] if first else T[end]) * rr[end] * 0.6)
        base = end * sides
        for s in range(sides):
            s2 = (s + 1) % sides; idx += [c, base + s2, base + s] if first else [c, base + s, base + s2]
    return np.array(verts), np.array(idx).reshape(-1, 3)

def merge(parts):
    v, t, n = [], [], 0
    for pv, pt in parts:
        v.append(pv); t.append(np.asarray(pt).reshape(-1, 3) + n); n += len(pv)
    return np.vstack(v), np.vstack(t)

def mirror(pts, s): return [[s * x, y, z] for x, y, z in pts]
nerve = lambda u0, u1: [(0, u0), (0.12, u0 * 1.12), (0.85, u1 * 1.08), (1, u1 * 0.7)]
taper = lambda a, b: [(0, a), (1, b)]

# ---------------------------------------------------------------- the manifest
class Model:
    def __init__(self):
        self.path = M / "manifest.json"; man = json.load(open(self.path)); self.orig_path = M / "authored_originals.json"
        self.originals = json.load(open(self.orig_path)) if self.orig_path.exists() else {}
        self.extras = {m["id"]: m for m in man["meshes"] if m["id"] in EXTRA}
        recs = {m["id"]: m for m in man["meshes"] if not m.get("authored")}
        for oid, rec in self.originals.items(): recs[oid] = dict(rec)  # undo what an earlier run removed or moved
        self.man, self.recs, self.new = man, recs, []
        (M / "pristine").mkdir(exist_ok=True); self.log_path = M / "pristine" / "warped.json"
        self.log = json.load(open(self.log_path)) if self.log_path.exists() else {}
    def read(self, oid):
        """The mesh as exported, even if an earlier run (finished or not) reshaped it."""
        keep = M / "pristine" / f"{oid}.bin"; now = hashlib.sha1((M / f"{oid}.bin").read_bytes()).hexdigest()
        if keep.exists() and now in self.log.get(oid, []): return read_bin(keep)
        shutil.copy(M / f"{oid}.bin", keep); self.log[oid] = []; return read_bin(keep)
    def reshape(self, oid, v, t):
        rec = self.recs[oid]; rec.update(write_bin(M / f"{oid}.bin", v, t)); rec["warped"] = True; rec["polys"] = rec["tris"]
        self.log.setdefault(oid, []).append(hashlib.sha1((M / f"{oid}.bin").read_bytes()).hexdigest()); self.log[oid] = self.log[oid][-4:]
        json.dump(self.log, open(self.log_path, "w"))
    def remove(self, oid):
        if oid in self.recs:
            self.originals.setdefault(oid, self.recs[oid]); del self.recs[oid]
    def move_layer(self, oid, system, tier, **more):
        if oid in self.recs:
            self.originals.setdefault(oid, dict(self.recs[oid])); self.recs[oid].update({"system": system, "tier": tier, **more})
    def put(self, oid, label, side, system, tier, vi, kind="MESH", authored="drawn", **more):
        assert oid not in self.recs, f"{oid} is a mesh of the source model: give the drawn one its own id"
        v, t = vi; rec = write_bin(M / f"{oid}.bin", v, t)
        rec.update({"id": oid, "name": label, "color": None, "label": label, "side": side, "system": system, "tier": tier, "kind": kind, "polys": rec["tris"], "authored": authored, **more}); self.new.append(rec)
    def ids(self, prefix): return [i for i in self.recs if i.startswith(prefix)]
    def save(self):
        self.man["meshes"] = list(self.recs.values()) + self.new
        json.dump(self.man, open(self.path, "w")); json.dump(self.originals, open(self.orig_path, "w"))

# ---------------------------------------------------------------- driver
def main():
    extra = pathlib.Path(sys.argv[sys.argv.index("--extra") + 1]) if "--extra" in sys.argv else None
    mod = Model()
    if extra:  # oesophagus and thymus, exported from the source model; keep the part from the thoracic inlet upwards
        for oid, label, side in (("oesophagus", "Oesophagus", "m"), ("thymus-lobe-l", "Thymus", "l"), ("thymus-lobe-r", "Thymus", "r")):
            p = extra / f"{oid}.bin"
            if not p.exists(): print("missing", p); continue
            v, i = read_bin(p); keep = i[v[i][:, :, 1].mean(1) >= 1352.0]
            used = np.unique(keep); remap = -np.ones(len(v), int); remap[used] = np.arange(len(used))
            mod.put(oid, label, side, "viscera", 4, (v[used], remap[keep]), "CURVE" if oid == "oesophagus" else "MESH", "source")
    else:
        for oid in EXTRA:
            if oid in mod.extras: mod.new.append(mod.extras[oid])
            else: print("note:", oid, "is not in the manifest; pass --extra")

    air = F.Profile([mod.read(i) for i in ("trachea", "cricoid-cartilage", "thyroid-cartilage")])
    oes_mesh = read_bin(M / "oesophagus.bin"); oes = F.Profile([oes_mesh])
    G = F.Gland(air, oes)

    # ---- make room: carotid sheaths sideways
    sheath, vessels = {}, {}
    for s, sd in SIDES:
        cca_id = ("left" if s > 0 else "right") + "-common-carotid-artery"
        sheath[sd] = F.Sheath(mod.read(cca_id), G, s)
        ids = [cca_id, f"external-carotid-artery-{sd}", f"internal-carotid-artery-{sd}", f"internal-jugular-vein-{sd}",
               f"anterior-inferior-jugular-nodes-{sd}", f"inferior-deep-lateral-cervical-nodes-{sd}", f"lateral-superior-jugular-node-{sd}"] + mod.ids(f"vagus-nerve-x-{sd}")
        for oid in ids:
            if oid not in mod.recs: continue
            v, t = mod.read(oid); moved = sheath[sd].move(v)
            if np.abs(moved - v).max() < 0.05: continue
            mod.reshape(oid, moved, t)
        vessels[sd] = {k: read_bin(M / f"{i}.bin") for k, i in (("cca", cca_id), ("ica", f"internal-carotid-artery-{sd}"), ("eca", f"external-carotid-artery-{sd}"), ("ijv", f"internal-jugular-vein-{sd}"))}
        vagus = [read_bin(M / f"{i}.bin") for i in mod.ids(f"vagus-nerve-x-{sd}")]
        vessels[sd]["points"] = np.vstack([F.sample(*vessels[sd][k], 2.0) for k in ("cca", "ica", "eca", "ijv")] + [p[0] for p in vagus])
        print(f"carotid sheath {sd}: moved up to {sheath[sd].peak:.1f} mm")

    outline = {sd: F.sheath_outline(vessels[sd]["points"], s) for s, sd in SIDES}

    # ---- strap muscles forward, and the muscles that cross the sheath off it
    straps = {}
    for s, sd in SIDES:
        ids = [f"{n}-muscle-{sd}" for n in ("sternohyoid", "sternothyroid", "omohyoid", "thyrohyoid")] + [f"thyroid-nodes-{sd}"]
        ids = [i for i in ids if i in mod.recs]; meshes = [mod.read(i) for i in ids]
        move, peak = F.push_out([m for i, m in zip(ids, meshes) if "muscle" in i], G, s, 2.1)
        for oid, (v, t) in zip(ids, meshes):
            w = move(v)
            if "muscle" in oid: w = F.out_of_sheath(w, outline[sd], s, (-s * 0.2, 1.0))
            mod.reshape(oid, w, t)
        scm = f"sternocleidomastoid-muscle-{sd}"; v, t = mod.read(scm); mod.reshape(scm, F.out_of_sheath(v, outline[sd], s, (s * 0.75, 0.66), give=1.2), t)
        straps[sd] = np.vstack([F.sample(*read_bin(M / f"{i}.bin"), 2.0) for i in ids if "muscle" in i])
        print(f"strap muscles {sd}: carried up to {peak:.1f} mm forward")
    for s, sd in SIDES:
        oid = f"scalenus-anterior-muscle-{sd}"; v, t = mod.read(oid)
        mod.reshape(oid, F.clear_of(v, vessels[sd]["points"], 1.0, (s * 0.35, -1.0)), t)

    # ---- lymph nodes that the full-sized gland would swallow
    def below_isthmus(c):
        y = c[1] - 22.0; x = c[0] * 0.6; r = float(air(0, y)) + 2.1; return np.array([x, y, F.zc(y) + math.sqrt(max(r * r - x * x, 4.0))])
    def beside_trachea(c):
        th = math.copysign(139.0, c[0]); r = float(G.inner(th, c[1])) + 1.7; return F.from_polar(th, r, c[1])
    for oid, place in (("pretracheal-nodes-l", below_isthmus), ("pretracheal-nodes-r", below_isthmus), ("paratracheal-cervical-nodes", beside_trachea)):
        v, t = mod.read(oid); mod.reshape(oid, F.relocate(v, t, place), t); mod.recs[oid]["on"] = "airway"  # they stay on the airway when the lobe is turned

    # ---- the gland and its parts
    mod.remove("thyroid-gland")
    for s, sd in SIDES:  # source meshes that drawn ones replace: pea-sized parathyroids, short vessel stumps, jugular veins that ran behind the straps
        for n in ("superior-parathyroid-gland", "inferior-parathyroid-gland", "inferior-thyroid-artery", "superior-thyroid-vein", "anterior-jugular-vein"): mod.remove(f"{n}-{sd}")
        mod.put(f"thyroid-gland-{sd}", "Thyroid gland", sd, "viscera", 4, G.lobe(s), mat="thyroid")
        mod.put(f"superior-parathyroid-{sd}", "Superior parathyroid gland", sd, "viscera", 4, G.parathyroid(s, "superior"), mat="parathyroid", on=f"thyroid-gland-{sd}")
        mod.put(f"inferior-parathyroid-{sd}", "Inferior parathyroid gland", sd, "viscera", 4, G.parathyroid(s, "inferior"), mat="parathyroid", on=f"thyroid-gland-{sd}")
        mod.put(f"tubercle-of-zuckerkandl-{sd}", "Tubercle of Zuckerkandl", sd, "viscera", 4, G.zuckerkandl(s), mat="thyroid", on=f"thyroid-gland-{sd}")
        mod.put(f"ligament-of-berry-{sd}", "Ligament of Berry", sd, "viscera", 4, G.berry(s), mat="ligament")
    mod.put("thyroid-isthmus", "Isthmus of thyroid gland", "m", "viscera", 4, G.isthmus(), mat="thyroid")
    mod.put("thyroid-pyramidal-lobe", "Pyramidal lobe of thyroid gland", "m", "viscera", 4, G.pyramidal(), mat="thyroid")

    def on_gland(s, pts, lift=0.9): return [G.surface(s * th, y, lift) for th, y in pts]
    def at(th, y, off): return F.from_polar(th, float(air(th, y)) + off, y)  # off mm outside the airway
    def centre(mesh, y):
        v = F.sample(*mesh, 2.0); q = v[np.abs(v[:, 1] - y) < 1.2]
        c = (q.max(0) + q.min(0)) / 2; return np.array([c[0], y, c[2]]), float(np.linalg.norm(q[:, [0, 2]] - c[[0, 2]], axis=1).mean())
    def front_of(points, x, y, reach=2.2, default=None):
        q = points[(np.abs(points[:, 0] - x) < reach) & (np.abs(points[:, 1] - y) < reach)]
        return float(q[:, 2].max()) if len(q) else default
    strap_all = np.vstack([straps["l"], straps["r"]])
    def before_straps(x, y, gap):
        for reach in (2.2, 4.0, 7.0, 11.0):
            z = front_of(strap_all, x, y, reach)
            if z is not None: return z + gap
        return float(F.zc(y) + air(0, y) + 8)

    # ---- arteries, veins, nerves, side by side
    brach = {}
    for s, sd in SIDES:
        ijv_v = vessels[sd]["ijv"]; low = ijv_v[0][ijv_v[0][:, 1] < ijv_v[0][:, 1].min() + 4]; sub = mod.read(("left" if s > 0 else "right") + "-subclavian-vein")[0]
        med = sub[np.abs(sub[:, 0]) < np.abs(sub[:, 0]).min() + 5]; brach[sd] = (low.mean(0) + med.mean(0)) / 2
    right_bcv = [brach["r"] + [0, 1.5, 0], (-19.0, 1399.0, 21.5), (-15.0, 1387.0, 26.0), (-12.5, 1376.0, 28.0)]
    left_bcv = [brach["l"] + [0, 1.5, 0], (17.0, 1401.0, 25.0), (7.0, 1393.5, 30.0), (-3.0, 1385.5, 31.5), (-12.5, 1376.0, 28.0)]
    mod.put("brachiocephalic-vein-r", "Brachiocephalic vein", "r", "vein", 3, tube(right_bcv, [(0, 5.2), (1, 6.0)], 16), "CURVE")
    mod.put("brachiocephalic-vein-l", "Brachiocephalic vein", "l", "vein", 3, tube(left_bcv, [(0, 5.0), (1, 5.8)], 16), "CURVE")
    mod.put("superior-vena-cava", "Superior vena cava", "m", "vein", 3, tube([(-12.5, 1376.0, 28.0), (-14.5, 1364.0, 27.0), (-16.0, 1348.0, 24.0)], [(0, 7.6), (1, 8.2)], 18), "CURVE")
    line_r, line_l = spline(right_bcv), spline(left_bcv)
    def into(line, y): return line[int(np.argmin(np.abs(line[:, 1] - y)))] + [0, 0, 1.0]

    for s, sd in SIDES:
        art = lambda oid, label, vi, **k: mod.put(oid, label, sd, "artery", 3, vi, "CURVE", **k)
        vein = lambda oid, label, vi, **k: mod.put(oid, label, sd, "vein", 3, vi, "CURVE", **k)
        nrv = lambda oid, label, vi, **k: mod.put(oid, label, sd, "nerve", 3, vi, "CURVE", **k)
        lobe_id = f"thyroid-gland-{sd}"; a = lambda y: float(G.lobe_par(y)[0]); b = lambda y: float(G.lobe_par(y)[1])
        ijv, cca = vessels[sd]["ijv"], vessels[sd]["cca"]; V = vessels[sd]["points"]; V = V[V[:, 0] * s > 8]

        # superior thyroid artery: first branch of the external carotid, down to the upper pole, then over the gland
        dx, dz = sheath[sd].at(np.array(1488.4)); root = np.array([s * 31.0 + dx, 1488.6, 1.4 + dz])
        pole = G.surface(s * 80, 1485.4, 1.6)
        sta = [root, root * 0.66 + pole * 0.34 + [s * 0.6, 3.0, 3.0], root * 0.3 + pole * 0.7 + [s * 0.4, 2.6, 2.2], pole]
        art(f"superior-thyroid-artery-{sd}", "Superior thyroid artery", tube(sta, taper(1.7, 1.45)))
        front = [pole] + on_gland(s, [(a(y) + 6.0, y) for y in (1480, 1473, 1466, 1459, 1454.5)]) + on_gland(s, [(20, 1453.0), (4, 1452.4)])
        art(f"superior-thyroid-artery-{sd}-ant", "Superior thyroid artery", tube(front, taper(1.2, 0.45)), on=lobe_id)
        back = [pole] + on_gland(s, [(b(y) - 6.0, y) for y in (1481, 1475, 1469)])
        art(f"superior-thyroid-artery-{sd}-post", "Superior thyroid artery", tube(back, taper(1.0, 0.45)), on=lobe_id)
        side_br = [pole] + on_gland(s, [(0.5 * (a(y) + b(y)) + w, y) for y, w in ((1479, 3), (1473, -4), (1467, 2), (1461, -3))])
        art(f"superior-thyroid-artery-{sd}-lat", "Superior thyroid artery", tube(side_br, taper(0.8, 0.25)), on=lobe_id)
        j = spline(sta)[len(spline(sta)) // 3]
        sla = [j, (s * 19.5, 1496.8, 11.5), (s * 16.5, 1499.6, 17.5), (s * 14.2, 1498.6, 24.0)]
        art(f"superior-laryngeal-artery-{sd}", "Superior laryngeal artery", tube(sla, taper(0.85, 0.5)))
        art(f"infrahyoid-artery-{sd}", "Infrahyoid artery", tube([sla[1], (s * 18.6, 1494.4, 20.0), (s * 12.5, 1492.0, 31.0), (s * 3.5, 1491.2, 35.6)], taper(0.55, 0.3)))
        p0 = G.surface(s * (a(1469.5) + 6), 1469.5, 1.0)
        art(f"cricothyroid-artery-{sd}", "Cricothyroid artery", tube([p0, at(s * 31, 1469.6, 1.7), at(s * 18, 1469.0, 1.5), at(s * 2, 1468.6, 1.5)], taper(0.65, 0.35)))

        # inferior thyroid artery: thyrocervical trunk, up, then medially behind the carotid sheath to the back of the lobe
        tc = F.sample(*read_bin(M / f"thyrocervical-trunk-{sd}.bin"), 3.0); top = tc[tc[:, 1] > tc[:, 1].max() - 1.5].mean(0)
        c, rad = centre(cca, 1459.5); entry = G.surface(s * 120, 1458.0, 1.2)
        behind = np.array([c[0], 1459.8, c[2] - rad - 2.6])
        ita = [top, (s * 39.5, 1442.0, -3.0), (s * 37.0, 1452.5, -5.5), behind + [s * 6.0, -0.6, 0.0], behind, (behind + entry) / 2 + [0, 0.8, -2.0], entry]
        art(f"inferior-thyroid-artery-course-{sd}", "Inferior thyroid artery", tube(ita, [(0, 1.55), (1, 1.15)], 12))
        low_br = [entry] + on_gland(s, [(117, 1451), (111, 1445), (103, 1440.5)], 1.0) + [G.surface(s * 90, 1438.0, 0.9)]
        art(f"inferior-thyroid-artery-{sd}-low", "Inferior thyroid artery", tube(low_br, taper(0.9, 0.35)), on=lobe_id)
        up_br = [entry] + on_gland(s, [(120, 1462.5), (117, 1467.0), (108, 1471.5)], 1.0)
        art(f"inferior-thyroid-artery-{sd}-up", "Inferior thyroid artery", tube(up_br, taper(0.8, 0.3)), on=lobe_id)
        cap_br = [entry] + on_gland(s, [(103, 1456.0), (84, 1453.5), (68, 1455.0)], 0.9)
        art(f"inferior-thyroid-artery-{sd}-cap", "Inferior thyroid artery", tube(cap_br, taper(0.7, 0.25)), on=lobe_id)
        scal = np.vstack([F.sample(*read_bin(M / f"{n}-{sd}.bin"), 1.0) for n in ("scalenus-anterior-muscle", "longus-colli-muscle")])
        asc = [top + [0, 0.5, 0]] + [(s * x, y, front_of(scal, s * x, y, 3.0, -3.0) + 0.9) for x, y in ((33.5, 1442), (30.0, 1453), (27.5, 1466), (26.0, 1479), (24.5, 1490))]
        art(f"ascending-cervical-artery-{sd}", "Ascending cervical artery", tube(asc, taper(0.9, 0.4)))

        # superior thyroid vein: upper pole to the internal jugular vein, with the superior laryngeal vein joining it
        ci, ri = centre(ijv, 1497.0); end = ci + np.array([-s * 0.45 * ri, 0, 0.72 * ri])
        start = G.surface(s * 63, 1479.0, 1.0)
        stv = [start, G.surface(s * 72, 1484.6, 2.4), (s * 24.5, 1490.5, 13.0), (end + np.array([s * 24.5, 1490.5, 13.0])) / 2 + [0, 2.2, 1.4], end]
        vein(f"superior-thyroid-vein-course-{sd}", "Superior thyroid vein", tube(stv, taper(1.35, 2.2), 12))
        vein(f"superior-laryngeal-vein-{sd}", "Superior laryngeal vein", tube([(s * 14.0, 1497.0, 25.0), (s * 19.0, 1495.5, 19.0), stv[2]], taper(0.6, 0.9)))

        # middle thyroid vein: straight from the side of the lobe, in front of the carotid, to the internal jugular vein
        p = G.surface(s * 97, 1458.5, 0.6); c, rad = centre(cca, 1461.0); ci, ri = centre(ijv, 1462.0)
        mid = np.array([c[0] + s * 0.8, 1460.6, c[2] + rad + 1.7])
        vein(f"middle-thyroid-vein-{sd}", "Middle thyroid vein", tube([p, mid, ci + np.array([-s * 0.55 * ri, 0, 0.62 * ri])], [(0, 1.6), (1, 2.25)], 12))

        # inferior thyroid veins: from the isthmus and lower pole down the front of the trachea to the brachiocephalic veins
        line = line_r if s < 0 else line_l
        def front(x, y, gap=2.1):
            r = float(air(0, y)) + gap; return (x, y, float(F.zc(y)) + math.sqrt(max(r * r - x * x, 1.0)))
        i1 = [G.surface(s * 9, 1438.0, 0.6), front(s * 7.0, 1430.0), front(s * 6.2, 1420.0, 3.0), (s * 7.5, 1409.0, 24.0), into(line_l, 1393.6) if s > 0 else into(line_r, 1390.0)]
        i2 = [G.surface(s * 54, 1431.8, 0.6), (s * 9.5, 1424.0, 20.0), (s * 13.0, 1414.0, 21.5), into(line, 1401.0)]
        vein(f"inferior-thyroid-veins-{sd}-a", "Inferior thyroid veins", tube(i1, taper(1.25, 1.9)))
        vein(f"inferior-thyroid-veins-{sd}-b", "Inferior thyroid veins", tube(i2, taper(1.15, 1.7)))

        # the venous plexus on the surface of the gland: a few smooth tributaries, each traceable to the thyroid vein it drains to
        # (thickest where it joins that vein), with no random twigs
        def trib(path, r0=0.8, r1=0.38): return tube([G.surface(s * t, h, 0.65) for t, h in path], taper(r0, r1), 8, 0.5)
        mid_a, mid_b = (a(1462) + b(1462)) / 2, (a(1448) + b(1448)) / 2
        parts = [trib([(97, 1458.5), (88, 1462.0), (0.5 * (88 + mid_a), 1465.5), (mid_a - 6, 1468.0)]),      # middle thyroid vein, upper tributary
                 trib([(97, 1458.5), (88, 1454.0), (0.5 * (88 + mid_b), 1450.0), (mid_b - 8, 1447.0)]),      # middle thyroid vein, lower tributary
                 trib([(63, 1479.0), (60, 1474.5), (a(1470) + 14, 1470.0), (a(1464) + 12, 1464.0)]),        # superior thyroid vein, anterior tributary
                 trib([(63, 1479.0), (72, 1475.5), (82, 1472.5)], 0.7, 0.36),                               # superior thyroid vein, lateral tributary
                 trib([(54, 1431.8), (53, 1436.5), (a(1441) + 14, 1441.0), (a(1447) + 12, 1447.0)]),        # inferior thyroid vein, anterior tributary
                 trib([(54, 1431.8), (64, 1435.0), (76, 1438.0), (88, 1441.5)], 0.7, 0.36)]                 # inferior thyroid vein, lateral tributary
        vein(f"thyroid-venous-plexus-{sd}", "Thyroid venous plexus", merge(parts), on=lobe_id)
        parts = [trib([(9, 1438.0), (8, 1443.0), (6, 1448.5)], 0.7, 0.36)]
        vein(f"thyroid-venous-plexus-isthmus-{sd}", "Thyroid venous plexus", merge(parts), on="thyroid-isthmus")

        # anterior jugular vein: paramedian, in front of the strap muscles, then deep to sternocleidomastoid at the root of the neck
        ajv = [(s * x, y, before_straps(s * x, y, 2.6)) for x, y in ((5.5, 1497), (6.8, 1483), (7.4, 1468), (7.0, 1453), (7.6, 1438), (8.0, 1426))]
        ajv += [(s * 15.0, 1418.5, before_straps(s * 15.0, 1418.5, 2.0)), (s * 27.0, 1414.0, 24.0), (s * 38.0, 1412.5, 16.0)]
        vein(f"anterior-jugular-vein-course-{sd}", "Anterior jugular vein", tube(ajv, [(0, 0.8), (0.7, 1.35), (1, 1.6)]))
        if s > 0: mod.put("jugular-venous-arch", "Jugular venous arch", "m", "vein", 3, tube([(8.0, 1425.5, before_straps(8, 1425.5, 2.6)), (0.0, 1423.0, before_straps(0, 1423, 3.0)), (-8.0, 1425.5, before_straps(-8, 1425.5, 2.6))], taper(0.95, 0.95)), "CURVE")

        # recurrent laryngeal nerve: right one round the subclavian artery, left one round the aortic arch; up the tracheo-oesophageal
        # groove behind the ligament of Berry; into the larynx behind the cricothyroid joint
        groove = [F.from_polar(s * th, float(G.inner(s * th, y)) + off, y) for th, y, off in ((139, 1428, 1.0), (139, 1438, 1.0), (138, 1448, 1.0), (134, 1456, 1.1), (130, 1461.5, 0.9))]
        entry = [(s * 9.6, 1465.4, 3.6), (s * 9.1, 1469.4, 4.9)]
        if s > 0: path = [(10.7, 1355.5, -13.4), (11.2, 1368, -16.6), (10.9, 1390, -14.8), (11.0, 1410, -9.5)] + groove + entry
        else: path = [(-17.6, 1412.8, -3.6), (-15.8, 1405.8, -1.6), (-12.8, 1403.4, -4.0), (-11.2, 1409.0, -7.2), (-11.4, 1418.0, -6.6)] + groove + entry
        nrv(f"recurrent-laryngeal-nerve-{sd}", "Recurrent laryngeal nerve", tube(path, nerve(0.95, 0.75)))
        # superior laryngeal nerve from the vagus; internal branch to the thyrohyoid membrane, external branch to cricothyroid
        sln = mirror([(25.6, 1514, 2.6), (22.6, 1508.8, 3.4), (20.2, 1504.6, 4.2)], s)
        iln = mirror([(20.2, 1504.6, 4.2), (17.4, 1503.0, 8.6), (15.2, 1501.4, 14.0), (14.0, 1500.2, 20.0), (13.4, 1498.6, 24.4)], s)
        eln = mirror([(20.2, 1504.6, 4.2), (18.4, 1495.5, 6.0)], s) + [at(s * 70, 1486.5, 1.15), at(s * 58, 1479.5, 1.0), at(s * 45, 1472.5, 1.2), at(s * 33, 1466.5, 1.4)]
        nrv(f"superior-laryngeal-nerve-{sd}", "Superior laryngeal nerve", tube(sln, taper(0.8, 0.75)))
        nrv(f"internal-laryngeal-nerve-{sd}", "Internal laryngeal nerve", tube(iln, nerve(0.7, 0.5)))
        nrv(f"external-laryngeal-nerve-{sd}", "External laryngeal nerve", tube(eln, nerve(0.6, 0.42)), on="airway")  # it lies on the larynx, so it stays there when the upper pole is drawn aside

        # ansa cervicalis: superior root down the front of the carotid sheath, inferior root round the jugular vein, branches to the straps
        def on_sheath(y, w=0.5, gap=1.5):
            c, rad = centre(cca, min(y, 1486)); ci, ri = centre(ijv, y); x = c[0] * (1 - w) + ci[0] * w
            z = front_of(V, x, y, 3.0, max(c[2] + rad, ci[2] + ri)); return np.array([x, y, z + gap])
        loop = on_sheath(1449.0, 0.55)
        sup = [(s * 29.0, 1523.0, 11.0), on_sheath(1503, 0.35), on_sheath(1488, 0.3), on_sheath(1474, 0.35), on_sheath(1461, 0.45), loop]
        ci, ri = centre(ijv, 1478.0)
        inf = [(s * 36.0, 1517.0, -8.0), (s * 40.5, 1499.0, -1.0), ci + np.array([s * (ri + 1.6), 0, 1.0]), on_sheath(1462, 1.15, 1.6), loop]
        br = [[loop, (s * 19.0, 1446.0, before_straps(s * 19, 1446, -1.2)), (s * 12.5, 1442.5, before_straps(s * 12.5, 1442.5, -0.6))],
              [loop, (s * 18.0, 1437.0, before_straps(s * 18, 1437, -1.8)), (s * 12.0, 1427.0, before_straps(s * 12, 1427, -0.8))],
              [loop, loop + np.array([s * 5.0, -9.0, 0.5]), (s * 40.0, 1431.0, 19.0)]]
        nrv(f"ansa-cervicalis-{sd}", "Ansa cervicalis", merge([tube(sup, taper(0.65, 0.55)), tube(inf, taper(0.6, 0.55))] + [tube(p, taper(0.45, 0.28), 7) for p in br]))
        # phrenic nerve: down the front of scalenus anterior, from lateral to medial, into the chest behind the subclavian vein
        sc = F.sample(*read_bin(M / f"scalenus-anterior-muscle-{sd}.bin"), 3.0)
        ph = [(s * x, y, front_of(sc, s * x, y, 3.2, 0.0) + 0.9) for x, y in ((27.5, 1491), (31.0, 1478), (34.0, 1464), (35.0, 1450), (34.0, 1437), (30.5, 1426), (27.0, 1417))]
        ph += [(s * 23.0, 1405.0, 6.0), (s * 21.0, 1390.0, 12.0)]
        nrv(f"phrenic-nerve-{sd}", "Phrenic nerve", tube(ph, nerve(0.85, 0.75)))

    # ---- the prelaryngeal (Delphian) node on the cricothyroid ligament
    nodes = []
    for (x, y, r) in ((1.0, 1470.2, (1.9, 2.5, 1.4)), (-2.4, 1474.4, (1.2, 1.6, 1.0))):
        z = float(F.zc(y) + air(0, y)) + 1.5; nodes.append(F.ellipsoid(np.array([x, y, z]), np.eye(3), r, 9, 14))
    mod.put("prelaryngeal-node", "Prelaryngeal (Delphian) node", "m", "lymph", 3, merge(nodes), on="airway")

    # ---- fascial planes
    mid = {}
    for s, sd in SIDES:
        geo, mid[sd] = F.infrahyoid_fascia(straps[sd], s)
        mod.put(f"infrahyoid-fascia-{sd}", "Infrahyoid fascia", sd, "fascia", 2, geo, mat="fascia")
        nerve_off = 2.4
        mod.put(f"pretracheal-fascia-{sd}", "Pretracheal fascia", sd, "fascia", 4, F.visceral_sleeve(G, nerve_off, 0.0, s * 132.0), mat="fascia")
        mod.put(f"carotid-sheath-{sd}", "Carotid sheath", sd, "fascia", 3, F.carotid_sheath(outline[sd]), mat="fascia")
        mod.move_layer(f"superficial-investing-cervical-fascia-{sd}", "fascia", 1, mat="fascia")
    mod.put("linea-alba-cervicalis", "Linea alba cervicalis", "m", "fascia", 2, F.linea_alba(mid["l"], mid["r"]), mat="fascia")
    mod.put("buccopharyngeal-fascia", "Buccopharyngeal fascia", "m", "fascia", 4, F.visceral_sleeve(G, nerve_off, 132.0, 228.0), mat="fascia")
    back = [f"vertebra-{n}" for n in ("c3", "c4", "c5", "c6", "c7", "t1")] + [f"{n}-{sd}" for n in ("longus-colli-muscle", "longus-capitis-muscle", "scalenus-anterior-muscle", "scalenus-medius-muscle") for sd in "lr"] + [i for i in mod.recs if i.startswith("intervertebral-disc-c")]
    pts = np.vstack([F.sample(*read_bin(M / f"{i}.bin"), 0.8) for i in back if i in mod.recs])
    ahead = np.vstack([F.sample(*oes_mesh, 1.5)] + [F.sample(*F.carotid_sheath(outline[sd]), 1.0) for s, sd in SIDES])
    mod.put("prevertebral-fascia", "Prevertebral fascia", "m", "fascia", 5, F.prevertebral_fascia(pts, ahead), mat="fascia")

    mod.save()
    print("authored", len(mod.new), "meshes;", sum(1 for m in mod.new if m["system"] in ("nerve", "artery", "vein")), "tubes;", sum(1 for m in mod.new if m["system"] == "fascia"), "fascial sheets")

if __name__ == "__main__":
    main()
