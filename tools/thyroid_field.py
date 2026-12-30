"""The thyroidectomy field: a full-sized thyroid gland, the neighbours moved to make room for it, and the fascial planes.

Used by tools/author_structures.py. Millimetres; patient LEFT = +x, anterior = +z, up = +y.

Why the gland is built here: the source shell is 2-3 mm thick and sits at the level of the cricoid, with the carotid arteries
touching the trachea, so there is no room for a gland. This module lofts two lobes, an isthmus and a pyramidal lobe around the
model's own airway at the levels shown in Netter plates 87-89 (upper poles on the thyroid cartilage laminae, isthmus over the
2nd-4th tracheal rings, lower poles at the 5th-6th), then moves the strap muscles forward and the carotid sheath sideways just
far enough to clear it. The fascial planes (Netter plates 33-34) are sheets fitted over the structures they cover.
These shapes are schematic: positions and relations follow the atlas, exact millimetres are not measurements.
"""
import math
import numpy as np

# ---------------------------------------------------------------- small tools
ZC_Y = [1380, 1400, 1425, 1440, 1455, 1465, 1475, 1490, 1510]
ZC_Z = [1.0, 3.0, 5.5, 8.0, 10.0, 11.0, 12.0, 13.0, 15.0]
def zc(y): return np.interp(y, ZC_Y, ZC_Z)  # the long axis of the airway: x = 0, z = zc(y)

def polar(p):
    """(angle from straight ahead in degrees, positive to the patient's left; radius) about the airway axis."""
    p = np.atleast_2d(p); z = p[:, 2] - zc(p[:, 1]); return np.degrees(np.arctan2(p[:, 0], z)), np.hypot(p[:, 0], z)

def from_polar(th, r, y):
    th = np.radians(th); y = np.broadcast_to(y, np.broadcast(th, r, y).shape)
    return np.stack(np.broadcast_arrays(r * np.sin(th), y, zc(y) + r * np.cos(th)), -1)

def smooth01(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def gauss(a, sigma, axis, wrap=False):
    if sigma <= 0: return a
    k = int(3 * sigma) + 1; w = np.exp(-0.5 * (np.arange(-k, k + 1) / sigma) ** 2); w /= w.sum()
    pad = [(0, 0)] * a.ndim; pad[axis] = (k, k); b = np.pad(a, pad, mode="wrap" if wrap else "edge")
    return np.apply_along_axis(lambda r: np.convolve(r, w, mode="valid"), axis, b)

def maxfilter(a, n, axis):
    out = a.copy()
    for s in range(1, n + 1):
        pad = [(0, 0)] * a.ndim; pad[axis] = (s, s); b = np.pad(a, pad, mode="edge")
        sl = [slice(None)] * a.ndim
        sl[axis] = slice(0, a.shape[axis]); out = np.maximum(out, b[tuple(sl)])
        sl[axis] = slice(2 * s, 2 * s + a.shape[axis]); out = np.maximum(out, b[tuple(sl)])
    return out

def sample(v, idx, density=1.5, seed=1):
    """Vertices plus points spread over the triangles (per mm2), so sparse meshes can still be probed."""
    a, b, c = v[idx[:, 0]], v[idx[:, 1]], v[idx[:, 2]]; area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    n = np.minimum(400, np.maximum(1, (area * density).astype(int))); tri = np.repeat(np.arange(len(idx)), n)
    rng = np.random.default_rng(seed); r1 = np.sqrt(rng.random(len(tri))); r2 = rng.random(len(tri))
    return np.vstack([v, (1 - r1)[:, None] * a[tri] + (r1 * (1 - r2))[:, None] * b[tri] + (r1 * r2)[:, None] * c[tri]])

def section(v, idx, y):
    """Segments (n, 2, 2) in (x, z) where the mesh crosses the level y."""
    d = v[:, 1] - y; s = d[idx]; t = idx[(s.min(1) < 0) & (s.max(1) >= 0)]
    if not len(t): return np.zeros((0, 2, 2))
    pts = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        da, db = d[t[:, a]], d[t[:, b]]; hit = (da < 0) != (db < 0)
        f = np.where(hit, da / np.where(da == db, 1, da - db), 0)
        p = v[t[:, a]] + f[:, None] * (v[t[:, b]] - v[t[:, a]]); pts.append(np.where(hit[:, None], p[:, [0, 2]], np.nan))
    pts = np.stack(pts, 1); order = np.argsort(np.isnan(pts[:, :, 0]), axis=1)
    return np.take_along_axis(pts, order[:, :, None], 1)[:, :2]

class Profile:
    """Outer radius of a set of meshes about the airway axis, on a grid of level and angle."""
    YS = np.arange(1380.0, 1510.5, 1.0); TH = np.arange(-180.0, 180.0, 2.0)
    def __init__(self, meshes):
        R = np.full((len(self.YS), len(self.TH)), np.nan)
        dirs = np.stack([np.sin(np.radians(self.TH)), np.cos(np.radians(self.TH))], 1)
        for i, y in enumerate(self.YS):
            segs = np.concatenate([section(v, t, y) for v, t in meshes])
            if not len(segs): continue
            w = segs[:, 0] - np.array([0.0, zc(y)]); e = segs[:, 1] - segs[:, 0]
            for j, d in enumerate(dirs):
                det = e[:, 0] * d[1] - d[0] * e[:, 1]; ok = np.abs(det) > 1e-9
                if not ok.any(): continue
                t = (e[ok, 0] * w[ok, 1] - e[ok, 1] * w[ok, 0]) / det[ok]; u = (d[0] * w[ok, 1] - d[1] * w[ok, 0]) / det[ok]
                good = (u >= -1e-6) & (u <= 1 + 1e-6) & (t > 0)
                if good.any(): R[i, j] = t[good].max()
        rows = [i for i in range(len(self.YS)) if np.isfinite(R[i]).sum() > 8]
        for i in rows:
            ok = np.isfinite(R[i]); R[i] = np.interp(self.TH, self.TH[ok], R[i][ok], period=360)
        for j in range(len(self.TH)): R[:, j] = np.interp(self.YS, self.YS[rows], R[rows, j])
        S = gauss(gauss(R, 1.2, 1, True), 1.2, 0)
        self.R = np.maximum(S, R - 0.35); self.lo, self.hi = self.YS[rows[0]], self.YS[rows[-1]]
    def __call__(self, th, y):
        th = (np.asarray(th, float) + 180.0) % 360.0 - 180.0; th, y = np.broadcast_arrays(th, np.asarray(y, float))
        fi = np.clip(y - self.YS[0], 0, len(self.YS) - 1.001); fj = (th + 180.0) / 2.0
        i = fi.astype(int); j = fj.astype(int) % len(self.TH); j2 = (j + 1) % len(self.TH); a = fi - i; b = fj - np.floor(fj)
        R = self.R
        return (R[i, j] * (1 - b) + R[i, j2] * b) * (1 - a) + (R[i + 1, j] * (1 - b) + R[i + 1, j2] * b) * a

def value_noise(p, scale, seed):
    q = p / scale; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[..., 0] + dx) * 73856093) ^ ((i[..., 1] + dy) * 19349663) ^ ((i[..., 2] + dz) * 83492791) ^ (seed * 2654435761)
                h = (h ^ (h >> 13)) * 1274126177; h = (h ^ (h >> 16)) & 0xFFFF
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                out = out + w * (h / 65535.0)
    return out

def volume(v, t): return float(np.einsum("ij,ij->i", v[t[:, 0]], np.cross(v[t[:, 1]], v[t[:, 2]])).sum() / 6.0)

def loft(rings, closed=True, cap=True):
    """Surface through a stack of rings with equal point counts. closed: each ring is a loop. cap: close both ends."""
    rings = np.asarray(rings, float); m, n = rings.shape[:2]; v = rings.reshape(-1, 3); t = []
    for k in range(m - 1):
        for s in range(n if closed else n - 1):
            s2 = (s + 1) % n; a, b, c, d = k * n + s, k * n + s2, (k + 1) * n + s, (k + 1) * n + s2
            t += [(a, b, c), (b, d, c)]
    if closed and cap:
        v = list(v)
        for k, flip in ((0, True), (m - 1, False)):
            c = len(v); v.append(rings[k].mean(0))
            for s in range(n):
                a, b = k * n + s, k * n + (s + 1) % n; t.append((c, b, a) if flip else (c, a, b))
        v = np.array(v)
    t = np.array(t, np.int64)
    if closed and cap and volume(v - v.mean(0), t) < 0: t = t[:, ::-1]
    return v, t

def ellipsoid(center, axes, radii, rings=14, sides=20):
    """axes: three unit row vectors; radii along them. The second axis is the long (polar) one."""
    R = []
    for i in range(rings + 1):
        th = math.pi * (0.02 + 0.96 * i / rings)
        R.append([center + axes[0] * radii[0] * math.sin(th) * math.cos(p) + axes[1] * radii[1] * math.cos(th) + axes[2] * radii[2] * math.sin(th) * math.sin(p) for p in np.linspace(0, 2 * math.pi, sides, endpoint=False)])
    return loft(R)

# ---------------------------------------------------------------- the gland
LOBE_Y = [1429.0, 1431.0, 1434.0, 1438.0, 1444.0, 1451.0, 1458.0, 1465.0, 1471.0, 1477.0, 1482.0, 1485.0, 1486.8]
LOBE_A = [70.0, 54.0, 42.0, 32.0, 25.0, 23.0, 30.0, 41.0, 49.0, 57.0, 66.0, 73.0, 80.0]      # anteromedial border (degrees from straight ahead)
LOBE_B = [86.0, 96.0, 106.0, 116.0, 123.0, 127.0, 126.0, 121.0, 115.0, 108.0, 101.0, 95.0, 90.0]  # posterolateral border
LOBE_T = [0.8, 3.6, 6.0, 8.2, 9.6, 10.2, 9.6, 8.4, 7.0, 5.6, 4.0, 2.6, 0.8]                   # greatest thickness (mm)
ISTH = (1436.5, 1454.0, 36.0, 4.6)  # lower border, upper border, half width in degrees, thickness

class Gland:
    def __init__(self, air, oes):
        self.air, self.oes = air, oes
        self.y = np.linspace(LOBE_Y[0], LOBE_Y[-1], 100)
        def curve(tab):
            c = gauss(np.interp(self.y, LOBE_Y, tab), 1.6, 0); c[0], c[-1] = tab[0], tab[-1]; return c
        self.a, self.b, self.t = curve(LOBE_A), curve(LOBE_B), curve(LOBE_T)
        # envelope of the whole gland on the profile grid, for making room around it
        TH = np.arange(0.0, 182.0, 2.0); self.env = {}
        for s in (1, -1):
            Y, T = np.meshgrid(Profile.YS, TH, indexing="ij"); E = self.outer(s * T, Y)
            self.env[s] = maxfilter(maxfilter(E, 2, 0), 2, 1)
    def inner(self, th, y):
        a = self.air(th, y); w = smooth01(92.0, 104.0, np.abs(th)); return a + w * np.maximum(self.oes(th, y) - a, 0) + 0.45
    def lobe_shape(self, s): return np.clip(1 - np.abs(2 * s - 1) ** 2.4, 0, 1) ** 0.55 * (0.84 + 0.30 * s)
    def lobe_par(self, y): return np.interp(y, self.y, self.a), np.interp(y, self.y, self.b), np.interp(y, self.y, self.t)
    def outer(self, th, y):
        """Outer radius of the gland at signed angle th and level y; 0 where there is no gland."""
        th, y = np.broadcast_arrays(np.asarray(th, float), np.asarray(y, float)); at = np.abs(th); base = self.inner(th, y)
        a, b, t = self.lobe_par(y); s = (at - a) / np.maximum(b - a, 1)
        lobe = np.where((y >= LOBE_Y[0]) & (y <= LOBE_Y[-1]) & (s >= 0) & (s <= 1), base + 0.6 + t * self.lobe_shape(np.clip(s, 0, 1)), 0)
        v = (y - ISTH[0]) / (ISTH[1] - ISTH[0])
        isth = np.where((v >= 0) & (v <= 1) & (at <= ISTH[2]), base + 0.55 + ISTH[3] * np.clip(1 - np.abs(2 * v - 1) ** 3, 0, 1) ** 0.5, 0)
        return np.maximum(lobe, isth)
    def room(self, side, th, y):
        """Envelope radius (with a little neighbourhood) at |angle| th, level y, on one side."""
        fi = np.clip(np.asarray(y) - Profile.YS[0], 0, len(Profile.YS) - 1).astype(int); fj = np.clip(np.abs(th) / 2.0, 0, 90).round().astype(int)
        return self.env[side][fi, fj]
    def surface(self, th, y, lift=0.6):
        """Point on the gland's front/outer surface at signed angle th, level y (clamped onto the gland), lifted outward."""
        th = float(th); y = float(np.clip(y, LOBE_Y[0] + 0.7, LOBE_Y[-1] - 0.7)); r = float(self.outer(th, y))
        if r <= 0:
            a, b, _ = self.lobe_par(y); sg = 1.0 if th >= 0 else -1.0; th = sg * float(np.clip(abs(th), a + 1, b - 1)); r = float(self.outer(th, y))
        return from_polar(th, r + lift, y)
    def lumps(self, pts, outward, amount):
        """Lobules: rounded bumps divided by shallow grooves."""
        n1 = np.abs(value_noise(pts, 4.6, 11) - 0.5) * 2; n2 = np.abs(value_noise(pts, 2.2, 23) - 0.5) * 2
        d = 1.15 * (n1 ** 0.55 - 0.55) + 0.45 * (n2 ** 0.6 - 0.52)
        return pts + outward * (d * amount)[..., None]
    def _slab(self, ys, lo, hi, thick, n=46):
        rings = []
        for y, a, b, t in zip(ys, lo, hi, thick):
            s = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, n)); th = a + (b - a) * s
            base = self.inner(th, y); prof = np.clip(1 - np.abs(2 * s - 1) ** 2.4, 0, 1) ** 0.55
            shp = self.lobe_shape(s) if t[1] else prof ** 0.35
            out = from_polar(th, base + 0.6 + t[0] * shp, y)
            radial = out - from_polar(th, base, y); radial /= np.maximum(np.linalg.norm(radial, axis=1, keepdims=True), 1e-9)
            out = self.lumps(out, radial, np.clip(prof * 1.2, 0, 1) * min(1.0, t[0] / 3.0))
            inn = from_polar(th[::-1][1:-1], base[::-1][1:-1], y)
            rings.append(np.vstack([out, inn]))
        return loft(rings)
    def lobe(self, side):
        lo, hi = (self.a, self.b) if side > 0 else (-self.b, -self.a)
        if side > 0: return self._slab(self.y, lo, hi, [(t, True) for t in self.t])
        rings = []  # the right lobe is built with its own angles so that the thicker posterolateral part stays posterolateral
        for y, a, b, t in zip(self.y, self.a, self.b, self.t):
            s = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, 46)); th = -(a + (b - a) * s)
            base = self.inner(th, y); prof = np.clip(1 - np.abs(2 * s - 1) ** 2.4, 0, 1) ** 0.55
            out = from_polar(th, base + 0.6 + t * self.lobe_shape(s), y)
            radial = out - from_polar(th, base, y); radial /= np.maximum(np.linalg.norm(radial, axis=1, keepdims=True), 1e-9)
            out = self.lumps(out, radial, np.clip(prof * 1.2, 0, 1) * min(1.0, t / 3.0))
            rings.append(np.vstack([out, from_polar(th[::-1][1:-1], base[::-1][1:-1], y)]))
        return loft(rings)
    def isthmus(self):
        ys = np.linspace(ISTH[0], ISTH[1], 30); v = (ys - ISTH[0]) / (ISTH[1] - ISTH[0])
        t = 0.5 + (ISTH[3] - 0.5) * np.clip(1 - np.abs(2 * v - 1) ** 3, 0, 1) ** 0.5
        return self._slab(ys, np.full_like(ys, -ISTH[2]), np.full_like(ys, ISTH[2]), [(x, False) for x in t], n=40)
    def pyramidal(self):
        ys = np.linspace(1450.0, 1480.0, 34); c = np.interp(ys, [1450, 1465, 1480], [13.0, 11.0, 7.0])
        w = np.interp(ys, [1450, 1458, 1472, 1480], [12.0, 9.0, 6.0, 2.5]); t = np.interp(ys, [1450, 1455, 1470, 1480], [3.6, 3.2, 2.2, 0.5])
        return self._slab(ys, c - w, c + w, [(x, False) for x in t], n=18)
    def frame(self, th, y):
        """Unit vectors at (th, y): outward from the airway, up, around."""
        a = math.radians(th); out = np.array([math.sin(a), 0.0, math.cos(a)]); up = np.array([0.0, 1.0, 0.0]); return np.array([out, up, np.cross(out, up)])
    def parathyroid(self, side, which):
        th, y, radii = {"superior": (116.0, 1468.0, (1.35, 3.3, 2.3)), "inferior": (101.0, 1436.5, (1.3, 3.0, 2.2))}[which]
        c = self.surface(side * th, y, 0.85)
        if which == "superior": c = c + np.array([side * -0.8, 0.0, -2.6])  # at the back edge of the lobe, behind the coronal plane of the recurrent laryngeal nerve
        return ellipsoid(c, self.frame(side * th, y), radii)
    def zuckerkandl(self, side):
        th, y = side * 122.0, 1457.5; r = float(self.outer(th, y)); c = from_polar(th, r + 0.3, y)
        v, t = ellipsoid(c, self.frame(th, y), (2.6, 4.6, 2.8)); n = (v - c) / np.linalg.norm(v - c, axis=1, keepdims=True)
        return self.lumps(v, n, np.full(len(v), 0.5)), t
    def berry(self, side):
        """A short dense band from the back of the lobe to the side of the cricoid and first two rings."""
        rows = []
        for y in np.linspace(1453.5, 1466.0, 12):
            _, b, _ = self.lobe_par(y); row = []
            for u in np.linspace(0, 1, 8):
                th = side * (b + 3.0 - 27.0 * u); r = float(self.air(th, y)) + 0.5 + (1 - u) ** 1.6 * 2.8
                row.append(from_polar(th, r + 0.35 * math.sin(math.pi * u), y))
            rows.append(row)
        return loft(rows, closed=False)

# ---------------------------------------------------------------- making room
def push_out(meshes, gland, side, margin, y_lo=1408.0, y_hi=1500.0):
    """A radial displacement field (level x angle) that carries a group of sheet muscles outside the gland, keeping their layers."""
    TH = np.arange(0.0, 182.0, 2.0); need = np.zeros((len(Profile.YS), len(TH)))
    for v, t in meshes:
        p = sample(v, t, 1.0); p = p[(p[:, 0] * side > 0) & (p[:, 1] > y_lo) & (p[:, 1] < y_hi)]
        if not len(p): continue
        th, r = polar(p); env = gland.room(side, th, p[:, 1]); d = np.where(env > 0, env + margin - r, 0)
        i = np.clip((p[:, 1] - Profile.YS[0]).round().astype(int), 0, len(Profile.YS) - 1); j = np.clip((np.abs(th) / 2).round().astype(int), 0, len(TH) - 1)
        np.maximum.at(need, (i, j), np.maximum(d, 0))
    f = maxfilter(maxfilter(need, 4, 0), 3, 1); f = gauss(gauss(f, 2.6, 0), 2.4, 1)
    f = np.maximum(f, gauss(gauss(need, 0.8, 0), 0.8, 1))
    def move(v):
        v = v.copy(); sel = (v[:, 0] * side > 0) & (v[:, 1] > y_lo - 8) & (v[:, 1] < y_hi + 8)
        th, r = polar(v[sel]); fi = np.clip(v[sel, 1] - Profile.YS[0], 0, len(Profile.YS) - 1.001); fj = np.clip(np.abs(th) / 2, 0, len(TH) - 1.001)
        i = fi.astype(int); j = fj.astype(int); a = fi - i; b = fj - j
        d = (f[i, j] * (1 - b) + f[i, j + 1] * b) * (1 - a) + (f[i + 1, j] * (1 - b) + f[i + 1, j + 1] * b) * a
        d *= np.minimum(1.0, np.abs(v[sel, 0]) / 3.5 + 0.35)
        q = from_polar(th, r + d, v[sel, 1]); v[sel] = q; return v
    return move, float(f.max())

class Sheath:
    """Sideways shift, level by level, that moves one carotid sheath clear of its lobe; the vessels and vagus move together."""
    def __init__(self, cca, gland, side):
        p = sample(*cca, 3.0); ys = np.arange(1416.0, 1500.5, 1.0); s = np.zeros(len(ys)); d = np.zeros((len(ys), 2))
        circ = np.array([[math.cos(a), math.sin(a)] for a in np.linspace(0, 2 * math.pi, 40, endpoint=False)])
        for k, y in enumerate(ys):
            q = p[np.abs(p[:, 1] - y) < 1.0]
            if len(q) < 6: continue
            c = (q[:, [0, 2]].max(0) + q[:, [0, 2]].min(0)) / 2; rad = float(np.linalg.norm(q[:, [0, 2]] - c, axis=1).mean())
            out = c - np.array([0.0, zc(y)]); out /= np.linalg.norm(out); out = out + np.array([0.0, 0.12]); out /= np.linalg.norm(out); d[k] = out
            for step in np.arange(0, 18.01, 0.25):
                ring = c + step * out + circ * (rad + 1.9); pts = np.column_stack([ring[:, 0], np.full(len(ring), y), ring[:, 1]])
                th, r = polar(pts); env = gland.room(side, th, pts[:, 1])
                if not np.any((env > 0) & (r < env)): break
            s[k] = step
        ok = np.abs(d).sum(1) > 0
        for a in range(2): d[:, a] = np.interp(ys, ys[ok], d[ok, a])
        s = gauss(maxfilter(s, 4, 0), 3.0, 0); s *= smooth01(1413.0, 1432.0, ys) * (1 - smooth01(1484.0, 1503.0, ys))
        self.ys, self.sx, self.sz, self.side, self.peak = ys, s * d[:, 0], s * d[:, 1], side, float(s.max())
    def at(self, y):
        inside = (y > self.ys[0]) & (y < self.ys[-1]); return np.where(inside, np.interp(y, self.ys, self.sx), 0), np.where(inside, np.interp(y, self.ys, self.sz), 0)
    def move(self, v):
        v = v.copy(); dx, dz = self.at(v[:, 1]); w = smooth01(9.0, 15.0, v[:, 0] * self.side); v[:, 0] += dx * w; v[:, 2] += dz * w; return v

def clear_of(v, obstacle, gap, direction):
    """Move vertices of v that come within gap of the obstacle's points along direction (x, z), smoothly by level."""
    ys = np.arange(1405.0, 1505.0, 2.0); s = np.zeros(len(ys)); d = np.asarray(direction, float); d /= np.linalg.norm(d)
    ob = obstacle
    for k, y in enumerate(ys):
        a = v[np.abs(v[:, 1] - y) < 2.0]; b = ob[np.abs(ob[:, 1] - y) < 2.0]
        if not len(a) or not len(b): continue
        a = a[::max(1, len(a) // 160)]; b = b[::max(1, len(b) // 400)]
        for step in np.arange(0, 12.01, 0.5):
            m = a[:, [0, 2]] + d * step
            if np.sqrt(((m[:, None, :] - b[None, :, [0, 2]]) ** 2).sum(2)).min() >= gap: break
        s[k] = step
    s = gauss(maxfilter(s, 2, 0), 2.0, 0); out = v.copy(); m = np.interp(v[:, 1], ys, s, left=0, right=0); out[:, 0] += m * d[0]; out[:, 2] += m * d[1]; return out

def components(t, n):
    root = np.arange(n)
    def find(a):
        while root[a] != a: root[a] = root[root[a]]; a = root[a]
        return a
    for a, b, c in t:
        ra, rb, rc = find(a), find(b), find(c); root[rb] = ra; root[find(rc)] = ra
    return np.array([find(i) for i in range(n)])

def relocate(v, t, place):
    """Move each separate lump of a mesh (a lymph node) as a whole: place(centre) -> new centre."""
    lab = components(t, len(v)); out = v.copy()
    for k in np.unique(lab):
        m = lab == k; c = (v[m].max(0) + v[m].min(0)) / 2; out[m] = v[m] + (place(c) - c)
    return out

# ---------------------------------------------------------------- fascial planes
def sheet(grid, valid):
    """Triangles over a (rows, cols, 3) grid, keeping the cells whose four corners are valid."""
    rows, cols = valid.shape; ids = -np.ones(valid.shape, int); ids[valid] = np.arange(valid.sum()); v = grid[valid]; t = []
    for i in range(rows - 1):
        for j in range(cols - 1):
            a, b, c, d = ids[i, j], ids[i, j + 1], ids[i + 1, j], ids[i + 1, j + 1]
            if min(a, b, c, d) >= 0: t += [(a, b, c), (b, d, c)]
    return v, np.array(t, np.int64)

def front_surface(points, xs, ys, reach=1.8):
    """Greatest z of the points in a small box around each (x, y); nan where there is nothing."""
    Z = np.full((len(ys), len(xs)), np.nan)
    for i, y in enumerate(ys):
        row = points[np.abs(points[:, 1] - y) < reach]
        for j, x in enumerate(xs):
            m = np.abs(row[:, 0] - x) < reach
            if m.any(): Z[i, j] = row[m, 2].max()
    return Z

def fill_rows(Z):
    Z = Z.copy(); x = np.arange(Z.shape[1])
    for i in range(Z.shape[0]):
        ok = np.isfinite(Z[i])
        if ok.any(): Z[i] = np.interp(x, x[ok], Z[i][ok])
    good = np.isfinite(Z[:, 0]); yi = np.arange(Z.shape[0])
    for j in range(Z.shape[1]): Z[:, j] = np.interp(yi, yi[good], Z[good, j])
    return Z

def infrahyoid_fascia(strap_points, side):
    """The muscular fascia over the front of the strap muscles of one side, from the midline out."""
    ax = np.arange(0.9, 33.0, 1.3); ys = np.arange(1398.0, 1496.5, 1.5); p = strap_points[strap_points[:, 0] * side > 0].copy(); p[:, 0] = np.abs(p[:, 0])
    raw = front_surface(p, ax, ys, 1.7); found = np.isfinite(raw)
    reach = np.array([ax[np.where(r)[0].max()] if r.any() else 0 for r in found]); reach = gauss(maxfilter(reach, 2, 0), 2.0, 0)
    Z = fill_rows(raw); S = gauss(gauss(Z, 1.4, 0), 1.2, 1); Z = np.maximum(S, Z - 0.3) + 0.95
    valid = (ax[None, :] <= reach[:, None] + 1.0) & (reach[:, None] > 4)
    grid = np.stack([np.broadcast_to(side * ax, Z.shape), np.broadcast_to(ys[:, None], Z.shape), Z], -1)
    return sheet(grid, valid), (ys, Z[:, 0])

def linea_alba(left, right):
    ys, zl = left; _, zr = right; z = (zl + zr) / 2 + 0.3; xs = np.linspace(-1.7, 1.7, 7)
    grid = np.array([[[x, y, zz - 0.12 * x * x / 2] for x in xs] for y, zz in zip(ys, z)])
    keep = (ys >= 1404) & (ys <= 1492); return sheet(grid[keep], np.ones((keep.sum(), len(xs)), bool))

def visceral_sleeve(gland, rln_r_extra, th0, th1):
    """Pretracheal / buccopharyngeal fascia: a sleeve round airway, gland, oesophagus and recurrent nerves."""
    ys = np.arange(1399.0, 1492.5, 1.5); full = np.arange(-180.0, 180.0, 3.0)
    Y, T = np.meshgrid(ys, full, indexing="ij")
    base = gland.inner(T, Y) - 0.45
    r = np.maximum(base, gland.outer(T, Y))
    r = np.maximum(r, np.where((np.abs(T) > 112) & (np.abs(T) < 160) & (Y < 1468), base + rln_r_extra, 0))
    S = gauss(gauss(maxfilter(maxfilter(r, 1, 0), 1, 1), 1.6, 0), 2.2, 1, True); r = np.maximum(S, r) + 1.05; r = gauss(gauss(r, 0.8, 0), 0.9, 1, True)
    th = np.linspace(th0, th1, int(abs(th1 - th0) / 3.0) + 2)
    grid = np.array([from_polar(th, np.interp(th, full, r[i], period=360), y) for i, y in enumerate(ys)])
    return sheet(grid, np.ones(grid.shape[:2], bool))

def hull(pts):
    pts = sorted(map(tuple, pts))
    def half(seq):
        h = []
        for p in seq:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0: h.pop()
            h.append(p)
        return h
    lo = half(pts); up = half(reversed(pts)); return np.array(lo[:-1] + up[:-1])

SHEATH_PAD = 1.05

def sheath_outline(points, side, y0=1418.0, y1=1495.0, n=56):
    """Level by level, the outline round one side's carotid, jugular vein and vagus: (levels, centres, radii by angle, directions)."""
    p = points[(points[:, 0] * side > 10)]; ys = np.arange(y0, y1 + 0.1, 1.5); rings, levels = [], []
    ang = np.linspace(0, 2 * math.pi, n, endpoint=False); dirs = np.stack([np.cos(ang), np.sin(ang)], 1)
    for y in ys:
        q = p[np.abs(p[:, 1] - y) < 1.2][:, [0, 2]]
        if len(q) < 12: continue
        h = hull(q); c = h.mean(0); rr = np.zeros(n)
        for k, d in enumerate(dirs):
            best = 0.0
            for a, b in zip(h, np.roll(h, -1, 0)):
                e = b - a; det = e[0] * d[1] - d[0] * e[1]
                if abs(det) < 1e-9: continue
                w = a - c; t = (e[0] * w[1] - e[1] * w[0]) / det; u = (d[0] * w[1] - d[1] * w[0]) / det
                if -1e-6 <= u <= 1 + 1e-6 and t > best: best = t
            rr[k] = best
        rings.append(np.concatenate([c, rr])); levels.append(y)
    R = gauss(np.array(rings), 1.6, 0)
    return np.array(levels), R[:, :2], R[:, 2:], dirs

def carotid_sheath(outline, pad=SHEATH_PAD):
    levels, C, R, dirs = outline
    out = [[[c[0] + d[0] * (r + pad), y, c[1] + d[1] * (r + pad)] for d, r in zip(dirs, row)] for y, c, row in zip(levels, C, R)]
    return loft(out, closed=True, cap=False)

def out_of_sheath(v, outline, side, direction, gap=0.6, give=None):
    """Carry a muscle that runs into a carotid sheath out of it along one direction (x, z). Everything in line along that
    direction moves together, so the muscle keeps its thickness; with give (mm), its far surface moves no further than that
    and the muscle flattens over the sheath instead (for a muscle with skin close in front of it)."""
    levels, C, R, dirs = outline; d = np.asarray(direction, float); d /= np.linalg.norm(d); n = R.shape[1]
    idx = np.where((v[:, 0] * side > 8) & (v[:, 1] > levels[0] - 6) & (v[:, 1] < levels[-1] + 6))[0]
    if not len(idx): return v
    y = v[idx, 1]; c = np.stack([np.interp(y, levels, C[:, k]) for k in (0, 1)], 1); rr = np.stack([np.interp(y, levels, R[:, k]) for k in range(n)], 1)
    fade = np.minimum(smooth01(levels[0] - 1, levels[0] + 5, y), 1 - smooth01(levels[-1] - 5, levels[-1] + 1, y))
    need = np.zeros(len(idx)); left = np.ones(len(idx), bool)
    for step in np.arange(0.0, 18.0, 0.35):
        rel = v[idx][:, [0, 2]] + d * step - c; a = (np.arctan2(rel[:, 1], rel[:, 0]) % (2 * math.pi)) / (2 * math.pi) * n
        i = a.astype(int) % n; f = a - np.floor(a); edge = rr[np.arange(len(idx)), i] * (1 - f) + rr[np.arange(len(idx)), (i + 1) % n] * f + SHEATH_PAD + gap
        inside = np.hypot(rel[:, 0], rel[:, 1]) < edge; need[left & ~inside] = step; left &= inside
        if not left.any(): break
    need *= fade
    across = v[idx][:, [0, 2]] @ np.array([-d[1], d[0]]); fy = (y - y.min()) / 1.6; fq = (across - across.min()) / 1.6
    grid = np.zeros((int(fy.max()) + 2, int(fq.max()) + 2)); np.maximum.at(grid, (fy.round().astype(int), fq.round().astype(int)), need)
    f = maxfilter(maxfilter(grid, 2, 0), 2, 1); f = gauss(gauss(f, 1.8, 0), 1.8, 1); f = np.maximum(f, gauss(gauss(grid, 0.6, 0), 0.6, 1))
    i = fy.astype(int); j = fq.astype(int); a = fy - i; b = fq - j
    s = (f[i, j] * (1 - b) + f[i, j + 1] * b) * (1 - a) + (f[i + 1, j] * (1 - b) + f[i + 1, j + 1] * b) * a
    if give is not None:
        p = v[idx][:, [0, 2]] @ d; hi = np.full(grid.shape, -1e9); lo = np.full(grid.shape, 1e9); key = (fy.round().astype(int), fq.round().astype(int))
        np.maximum.at(hi, key, p); np.minimum.at(lo, key, p); has = hi > -1e8
        hi = maxfilter(maxfilter(hi, 2, 0), 2, 1); lo = -maxfilter(maxfilter(np.where(has, -lo, -1e9), 2, 0), 2, 1)
        top, deep = hi[key], lo[key]; thick = np.maximum(top - deep, 1.0); w = np.clip((top - p) / thick, 0, 1)
        s = np.minimum(s, give) + np.minimum(np.maximum(s - give, 0), 0.8 * thick) * w
    out = v.copy(); out[idx, 0] += s * d[0]; out[idx, 2] += s * d[1]; return out

def prevertebral_fascia(points, in_front):
    """Over the vertebrae and the muscles on them, and behind everything in in_front (oesophagus, carotid sheaths)."""
    xs = np.arange(-44.0, 44.5, 1.8); ys = np.arange(1388.0, 1508.5, 2.0)
    raw = front_surface(points, xs, ys, 2.4); Z = fill_rows(raw)
    Z = -maxfilter(-maxfilter(Z, 7, 1), 7, 1)  # the fascia bridges the gaps between longus colli and the scalenes
    S = gauss(gauss(Z, 1.6, 0), 1.6, 1); Z = np.maximum(S, Z - 0.4) + 0.9
    for i, y in enumerate(ys):
        o = in_front[np.abs(in_front[:, 1] - y) < 2.5]
        if not len(o): continue
        for j, x in enumerate(xs):
            m = np.abs(o[:, 0] - x) < 2.5
            if m.any(): Z[i, j] = min(Z[i, j], o[m, 2].min() - 1.3)
    Z = gauss(gauss(Z, 0.9, 0), 0.9, 1)
    grid = np.stack([np.broadcast_to(xs, Z.shape), np.broadcast_to(ys[:, None], Z.shape), Z], -1)
    return sheet(grid, np.ones(Z.shape, bool))
