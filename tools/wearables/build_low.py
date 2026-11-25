"""Rebuild a guitar as a low-poly mesh made of extruded section outlines, in guitar space.
blender -b -P build_low.py -- <cfg.py> <high.glb> <out.blend>
Result: objects HIGH (detailed, textured) and LOW (untextured, UV-less) saved in out.blend.
"""
import bpy, bmesh, sys, math, json
HERE = sys.argv[sys.argv.index("--") + 1].rsplit("/", 1)[0]
sys.path.insert(0, HERE)
from lowlib import *
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
cfg = {}; exec(open(argv[0]).read(), cfg)
bpy.ops.wm.read_factory_settings(use_empty=True)
high = load_high(argv[1])

# drop loose parts listed in the config (e.g. the PRS whammy bar: it is rebuilt with its own bone)
if cfg.get("DROP_PART"):
    lo, hi = cfg["DROP_PART"]
    bm = bmesh.new(); bm.from_mesh(high.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    seen = set(); kill = []
    for f in bm.faces:
        if f in seen: continue
        st = [f]; seen.add(f); c = [f]
        while st:
            g = st.pop()
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: seen.add(h); st.append(h); c.append(h)
        vs = [v.co for g in c for v in g.verts]
        if all(lo[i] <= min(v[i] for v in vs) and max(v[i] for v in vs) <= hi[i] for i in range(3)) and len(c) < 2000:
            kill += c; print("DROP part", len(c))
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(high.data); bm.free()
bvh = bvh_of(high)


class Plane:
    """Section plane; u = +x, v = in-plane 'up', n = normal pointing to the back (+y-ish)."""
    def __init__(self, p0, n):
        self.p0 = Vector(p0); self.n = Vector(n).normalized()
        self.u = Vector((1, 0, 0)); self.v = self.n.cross(self.u).normalized()
        if self.v.z < 0: self.v = -self.v
    def to3(self, uv, w=0.0):
        return self.p0 + self.u * uv[0] + self.v * uv[1] + self.n * w
    def to2(self, p):
        d = Vector(p) - self.p0
        return (d.dot(self.u), d.dot(self.v))
    def loops(self):
        bm = bmesh.new(); bm.from_mesh(high.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=self.p0, plane_no=self.n, dist=1e-7)
        cs = {e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)}; out = []
        while cs:
            e = cs.pop(); loop = [e.verts[0], e.verts[1]]; closed = False
            while True:
                v = loop[-1]; nxt = [f for f in v.link_edges if f in cs]
                if not nxt: break
                f = nxt[0]; cs.discard(f); w = f.other_vert(v)
                if w is loop[0]: closed = True; break
                loop.append(w)
            if closed and len(loop) >= 6:
                out.append([self.to2(v.co) for v in loop])
        bm.free(); out.sort(key=lambda p: -abs(area(p)))
        return out
    def hit(self, uv, from_front=True):
        """Depth w (along n) of the first surface seen from the front (or the back) at uv."""
        o = self.to3(uv, -1.0 if from_front else 1.0); d = self.n if from_front else -self.n
        h = bvh.ray_cast(o, d)
        return (h[0] - self.p0).dot(self.n) if h[0] else None


V = []; F = []; PART = []


def _add(face, want, name):
    """Append a face wound so its normal points along `want`."""
    a, b, c = (Vector(V[i]) for i in face[:3])
    if (b - a).cross(c - a).dot(want) < 0: face = tuple(reversed(face))
    F.append(tuple(face)); PART.append(name)


def slab(plane, poly, wf, wb, name, back_cap=True, steiner=(), back_scale=1.0):
    """Extrude polygon `poly` (2D in plane, any winding) from depth wf(uv) (front) to wb(uv) (back).
    Faces are wound explicitly: front cap faces the front, walls face outward, back cap faces the back."""
    poly = list(poly)
    if area(poly) < 0: poly.reverse()
    n = len(poly); pts = poly + list(steiner)
    base = len(V)
    for p in pts: V.append(tuple(plane.to3(p, wf(p))))
    cu = sum(p[0] for p in poly) / n
    bpts = [((p[0] - cu) * back_scale + cu, p[1]) for p in poly]
    for p, q in zip(poly, bpts): V.append(tuple(plane.to3(q, wb(p))))
    nb = base + len(pts)
    out = delaunay_2d_cdt([Vector(p) for p in pts], [(i, (i + 1) % n) for i in range(n)], [], 3, 1e-7)
    ov, of, orig = out[0], out[2], out[3]
    if len(ov) != len(pts):
        print("WARN cdt added verts in", name, len(ov) - len(pts))
    idx = [o[0] if o else None for o in orig]
    for f in of:
        if all(idx[i] is not None for i in f):
            _add(tuple(base + idx[i] for i in f), -plane.n, name)
    for i in range(n):
        j = (i + 1) % n
        du, dv = poly[j][0] - poly[i][0], poly[j][1] - poly[i][1]
        _add((base + i, base + j, nb + j, nb + i), plane.u * dv - plane.v * du, name)
    if back_cap:
        out = delaunay_2d_cdt([Vector(p) for p in bpts], [(i, (i + 1) % n) for i in range(n)], [], 3, 1e-7)
        idx = [o[0] if o else None for o in out[3]]
        for f in out[2]:
            if all(idx[i] is not None for i in f):
                _add(tuple(nb + idx[i] for i in f), plane.n, name)


def lerp_profile(prof, d):
    ks = sorted(prof)
    if d <= ks[0]: return prof[ks[0]]
    for a, b in zip(ks, ks[1:]):
        if d <= b: return prof[a] + (prof[b] - prof[a]) * (d - a) / (b - a)
    return prof[ks[-1]]


# ---------- body ----------
B = cfg["BODY"]
pl = Plane((0, B["y"], 0), (0, 1, 0))
outline = simplify_closed(pl.loops()[0], B["n"])
ring = []
if B.get("ring"):
    d = B["ring"]
    for i in range(0, len(outline), B.get("ring_step", 2)):
        a = Vector(outline[i - 1]); b = Vector(outline[i]); c = Vector(outline[(i + 1) % len(outline)])
        t = (c - a).normalized(); nrm = Vector((-t.y, t.x))          # inward for CCW
        p = tuple(b + nrm * d)
        if inside(p, outline) and dist_to_poly(p, outline) > d * 0.85 and all((Vector(p) - Vector(q)).length > d * 0.5 for q in ring):
            ring.append(p)
xs = [p[0] for p in outline]; zs = [p[1] for p in outline]
g = B.get("grid", 0.07); x = min(xs)
while x < max(xs):
    z = min(zs)
    while z < max(zs):
        p = (x, z)
        if inside(p, outline) and dist_to_poly(p, outline) > (B.get("ring", 0.02) * 1.8):
            ring.append(p)
        z += g
    x += g
prof = B["front"]
slab(pl, outline, lambda p: lerp_profile(prof, dist_to_poly(p, outline)) - B["y"], lambda p: B["back"] - B["y"], "body", steiner=ring)
print("BODY outline", len(outline), "steiner", len(ring), "faces", len(F))

# ---------- neck ----------
N = cfg["NECK"]          # front line: (z0, y0) -> (z1, y1) on the fretboard surface
(z0, y0), (z1, y1) = N["line"]
tv = Vector((0, y1 - y0, z1 - z0)).normalized(); nn = Vector((0, tv.z, -tv.y))     # normal pointing back
if nn.y < 0: nn = -nn
npl = Plane(Vector((0, y0, z0)) + nn * 0.003, nn)
cand = [l for l in npl.loops() if inside(npl.to2(Vector((N.get("x", 0), y0, N.get("zin", 0.6))) + nn * 0.003), l)]
neck = simplify_closed(cand[0], N["n"])
slab(npl, neck, lambda p: -0.003, lambda p: N["depth"], "neck", back_scale=N.get("back_scale", 0.6))
print("NECK loop", len(cand[0]), "->", len(neck), "faces", len(F))

# ---------- hardware on the top ----------
H = cfg["HARDWARE"]
hpl = Plane((0, H["y"], 0), (0, 1, 0))
nk3 = [npl.to3(p) for p in neck]
used = 0
for l in hpl.loops():
    a = abs(area(l))
    cx = sum(p[0] for p in l) / len(l); cz = sum(p[1] for p in l) / len(l)
    if a < H.get("min_area", 1.5e-4) or cz > H["zmax"] or not inside((cx, cz), outline):
        continue
    if any(lo[0] < cx < hi[0] and lo[1] < cz < hi[1] for lo, hi in H.get("skip", [])):
        continue
    k = 6 if a < 1.2e-3 else 8
    poly = simplify_closed(l, k)
    hs = [hpl.hit(p) for p in [(cx, cz)] + list(poly)]
    hs = [h for h in hs if h is not None]
    top = min(max(median(hs), -0.02), -0.002) if hs else -0.004
    top = min(top, -0.003)
    slab(hpl, poly, lambda p, t=top: t, lambda p: H["sink"], "hw", back_cap=False)
    used += 1
    print("HW loop area cm2", round(a * 1e4, 1), "centre", round(cx, 3), round(cz, 3), "top", round(H["y"] + top, 4), "pts", k)
for (xa, za, xb, zb, ty) in H.get("boxes", []):
    slab(hpl, [(xa, za), (xb, za), (xb, zb), (xa, zb)], lambda p, t=ty - H["y"]: t, lambda p: H["sink"], "hw", back_cap=False)
    used += 1
print("HARDWARE parts", used, "faces", len(F))

# ---------- headstock ----------
S = cfg["HEAD"]
(z0, y0), (z1, y1) = S["line"]
tv = Vector((0, y1 - y0, z1 - z0)).normalized(); hn = Vector((0, tv.z, -tv.y))
if hn.y < 0: hn = -hn
spl = Plane(Vector((0, y0, z0)) + hn * S.get("cut", 0.005), hn)
cand = [l for l in spl.loops() if max(p[1] for p in l) - min(p[1] for p in l) > 0.08]
head = simplify_closed(cand[0], S["n"])
slab(spl, head, lambda p: -S.get("cut", 0.005), lambda p: S["thick"] - S.get("cut", 0.005), "head")
print("HEAD loop", len(cand[0]), "->", len(head), "faces", len(F))
# bridge between neck and headstock: the wood is never narrower than the neck there.
# Built in the headstock plane: starts inside the top of the neck at full neck width and widens into the plate.
def xrange_at(poly, v):
    xs = []
    for i in range(len(poly)):
        (x0, v0), (x1, v1) = poly[i], poly[(i + 1) % len(poly)]
        if (v0 - v) * (v1 - v) <= 0 and v0 != v1:
            xs.append(x0 + (x1 - x0) * (v - v0) / (v1 - v0))
    return (min(xs), max(xs)) if len(xs) >= 2 else None
ztop = max(p.z for p in nk3)
top = [p for p in nk3 if p.z > ztop - 0.03]
nxl, nxr = min(p.x for p in top), max(p.x for p in top)
mid_top = Vector(((nxl + nxr) / 2, sum(p.y for p in top) / len(top), ztop))
v0 = spl.to2(mid_top)[1] - 0.025                      # 2.5 cm down inside the neck
vmin = min(p[1] for p in head); v1 = vmin; v = vmin
while v < vmin + 0.09:                                # run up past the LAST place the plate is narrower than the neck
    r = xrange_at(head, v)
    if r is None or r[0] > nxl - 0.001 or r[1] < nxr + 0.001: v1 = v
    v += 0.002
v1 += 0.006
r = xrange_at(head, v1) or (nxl, nxr)
bridge = [(nxl, v0), (nxr, v0), (max(nxr, r[1]), v1), (min(nxl, r[0]), v1)]
cut = S.get("cut", 0.005)
slab(spl, bridge, lambda p: -cut - 0.0005, lambda p: S["thick"] - cut + 0.004, "head")
print("BRIDGE neck width", round(nxr - nxl, 4), "from v", round(v0, 3), "to", round(v1, 3), "top width", round(bridge[2][0] - bridge[3][0], 4), "faces", len(F))
# tuners: section just behind the plate
tpl = Plane(Vector((0, y0, z0)) + hn * (S["thick"] + S.get("tuner_cut", 0.006)), hn)
nt = 0
for l in tpl.loops():
    a = abs(area(l))
    if a < 0.4e-4 or a > 12e-4: continue
    cz = sum(p[1] for p in l) / len(l)
    if cz < S.get("tuner_vmin", 0.0): continue
    poly = simplify_closed(l, 5)
    slab(tpl, poly, lambda p: -S.get("tuner_cut", 0.006) - 0.002, lambda p: S.get("tuner_depth", 0.012), "tuner", back_scale=0.8)
    nt += 1
print("TUNERS", nt, "faces", len(F))

low = new_obj("LOW", V, F)
me = low.data
att = me.attributes.new("part", "INT", "FACE")
names = sorted(set(PART))
for i, p in enumerate(PART): att.data[i].value = names.index(p)
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.triangulate(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
print("LOW tris", len(me.polygons), "parts", names)
json.dump({"parts": names}, open(argv[2] + ".json", "w"))
bpy.ops.wm.save_as_mainfile(filepath=argv[2])
