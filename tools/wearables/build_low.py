"""Rebuild a guitar as a low-poly mesh made of extruded section outlines, in guitar space.
blender -b -P build_low.py -- <cfg.py> <high.glb> <out.blend>
Result: objects HIGH (detailed, textured) and LOW (untextured, UV-less) saved in out.blend.
"""
import bpy, bmesh, sys, math, json
import os
HERE = os.path.dirname(os.path.abspath(sys.argv[sys.argv.index("--") + 1]))
sys.path.insert(0, HERE)
from lowlib import *
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
cfg = {}; exec(open(argv[0]).read(), cfg)
bpy.ops.wm.read_factory_settings(use_empty=True)
high = load_high(argv[1])
bpy.context.view_layer.update()
high.data.transform(high.matrix_world); high.matrix_world = Matrix.Identity(4)
if cfg.get("PRE_ROT"):                      # scan leaning back or forward: stand it upright (degrees about X)
    high.data.transform(Matrix.Rotation(math.radians(cfg["PRE_ROT"]), 4, "X"))


def clean_high(test, dark_boxes=()):
    """Delete the faces of HIGH whose centre passes test(x, y, z): straps, stands, hangers fused into the scan.
    dark_boxes: boxes where only faces with a dark texture go (black hanger arms beside light tuners)."""
    bm = bmesh.new(); bm.from_mesh(high.data)
    kill = [f for f in bm.faces if test(*f.calc_center_median())]
    if dark_boxes:
        import numpy as np
        nt = high.data.materials[0].node_tree
        img = [n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"][0].inputs["Base Color"].links[0].from_node.image
        w, h = img.size; px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
        uvl = bm.loops.layers.uv.active
        for f in bm.faces:
            c = f.calc_center_median()
            if any(lo[0] <= c.x <= hi[0] and lo[1] <= c.y <= hi[1] and lo[2] <= c.z <= hi[2] for lo, hi, thr in dark_boxes):
                thr = [t for lo, hi, t in dark_boxes][0]
                u = sum(l[uvl].uv.x for l in f.loops) / len(f.loops); v = sum(l[uvl].uv.y for l in f.loops) / len(f.loops)
                if px[int(v % 1 * h) % h, int(u % 1 * w) % w, :3].max() < thr: kill.append(f)
        kill = list(set(kill))
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(high.data); bm.free(); high.data.update()
    print("CLEAN removed faces", len(kill))


if cfg.get("CLEAN"):
    boxes = [b for b in cfg["CLEAN"] if len(b) == 2]            # (lo, hi) or (lo, hi, darkness threshold)
    clean_high(lambda x, y, z: any(lo[0] <= x <= hi[0] and lo[1] <= y <= hi[1] and lo[2] <= z <= hi[2] for lo, hi in boxes),
               [b for b in cfg["CLEAN"] if len(b) == 3])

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
            if not closed and cfg.get("CLEAN"):       # cleaning leaves holes: finish the chain backwards and close it with a chord
                while True:
                    v = loop[0]; nxt = [f for f in v.link_edges if f in cs]
                    if not nxt: break
                    cs.discard(nxt[0]); loop.insert(0, nxt[0].other_vert(v))
                closed = len(loop) >= 20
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
if B.get("outline"):                        # outline repaired by outline.py (strap removed, cut bottom rebuilt)
    outline = simplify_closed([tuple(p) for p in json.load(open(HERE + "/" + B["outline"]))], B["n"])
else:
    outline = simplify_closed(pl.loops()[0], B["n"])
if cfg.get("CLEAN_OUT"):                    # drop what hangs beside or behind the body
    C = cfg["CLEAN_OUT"]; kx = C.get("keep_x", (0, 0))
    def junk(x, y, z):
        if z > C["zmax"]: return False
        if C.get("ymax") is not None and y > C["ymax"]: return True
        if kx[0] < x < kx[1]: return False
        return not inside((x, z), outline) and dist_to_poly((x, z), outline) > C.get("margin", 0.005)
    clean_high(junk)
    bvh = bvh_of(high)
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
if N.get("straight"):                       # a clean taper: straight lines fitted to both edges of the section
    lp = cand[0]; va = min(p[1] for p in lp); vb = max(p[1] for p in lp)
    if N.get("ztop"): vb = min(vb, npl.to2(Vector((0, y0 + (N["ztop"] - z0) * (y1 - y0) / (z1 - z0), N["ztop"])) + nn * 0.003)[1])
    def xr_at(v):
        xs = [a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) for a, b in zip(lp, lp[1:] + lp[:1]) if (a[1] - v) * (b[1] - v) <= 0 and a[1] != b[1]]
        return (min(xs), max(xs)) if len(xs) >= 2 else None
    def fit(pts):
        for it in range(3):
            n = len(pts); mv = sum(p[0] for p in pts) / n; mx = sum(p[1] for p in pts) / n
            k = sum((p[0] - mv) * (p[1] - mx) for p in pts) / sum((p[0] - mv) ** 2 for p in pts)
            keep = [p for p in pts if abs(mx + k * (p[0] - mv) - p[1]) < 0.002]
            if len(keep) < 6 or len(keep) == n: break
            pts = keep
        return lambda v: mx + k * (v - mv)
    sm = [(va + (vb - va) * (0.12 + 0.76 * i / 29), None) for i in range(30)]
    xm = sum(p[0] for p in lp) / len(lp)
    def sil(v):                               # widest the scan gets at the fretboard, seen from the front
        xl = xr = None
        for w in (-0.0022, -0.001, 0.001):
            c = npl.to3((xm, v), w)
            for sgn in (-1, 1):
                h = bvh.ray_cast(Vector((c.x + sgn * 0.5, c.y, c.z)), Vector((-sgn, 0, 0)))
                if h[0] and abs(h[0].x - xm) < 0.06:
                    if sgn < 0: xl = h[0].x if xl is None else min(xl, h[0].x)
                    else: xr = h[0].x if xr is None else max(xr, h[0].x)
        return (xl, xr) if xl is not None and xr is not None else None
    sm = [(v, sil(v)) for v, _ in sm]; sm = [(v, r) for v, r in sm if r]
    fl = fit([(v, r[0]) for v, r in sm]); fr = fit([(v, r[1]) for v, r in sm])
    neck = [(fl(va), va), (fr(va), va), (fr(vb), vb), (fl(vb), vb)]
    print("NECK straight: width at heel", round(fr(va) - fl(va), 4), "at top", round(fr(vb) - fl(vb), 4))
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
if not cand: print("HEAD loops found (v extent, area cm2):", [(round(max(p[1] for p in l) - min(p[1] for p in l), 3), round(abs(area(l)) * 1e4, 1)) for l in spl.loops()[:8]])
hloop = cand[0]
if S.get("follow"):                         # the plate's section runs on down through the neck wood, and its front face would
    zt = max(p.z for p in nk3)              # come out through the fretboard: stop it at the top of the neck
    tp = [p for p in nk3 if p.z > zt - 0.03]
    vc = spl.to2(Vector((sum(p.x for p in tp) / len(tp), sum(p.y for p in tp) / len(tp), zt)))[1] - S.get("overlap", 0.025)
    out = []
    for a, b in zip(hloop, hloop[1:] + hloop[:1]):
        if a[1] >= vc: out.append(a)
        if (a[1] - vc) * (b[1] - vc) < 0: out.append((a[0] + (b[0] - a[0]) * (vc - a[1]) / (b[1] - a[1]), vc))
    hloop = out
head = simplify_closed(hloop, S["n"])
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
v0 = spl.to2(mid_top)[1] - S.get("overlap", 0.025)     # how far down inside the neck it starts (small when the head tilts back: the plate would come out through the fretboard)
vmin = min(p[1] for p in head); v1 = vmin; v = vmin
while v < vmin + 0.09:                                # run up past the LAST place the plate is narrower than the neck
    r = xrange_at(head, v)
    if r is None or r[0] > nxl - 0.001 or r[1] < nxr + 0.001: v1 = v
    v += 0.002
v1 += 0.006
r = xrange_at(head, v1) or (nxl, nxr)
bridge = [(nxl, v0), (nxr, v0), (max(nxr, r[1]), v1), (min(nxl, r[0]), v1)]
if S.get("follow"):
    hx0 = min(p[0] for p in head) - 0.003; hx1 = max(p[0] for p in head) + 0.003     # tuner keys stick out beyond this
    L = []; R = []; K = S.get("follow_n", 7)
    for k in range(K + 1):
        v = v0 + (v1 - v0) * k / K
        c = spl.to3(((nxl + nxr) / 2, v)); xl = nxl; xr = nxr
        if k > 0:
            for j in range(9):                                  # silhouette of the wood at this height, over its whole depth
                y = c.y - 0.030 + 0.006 * j
                for sgn in (-1, 1):
                    o = Vector((c.x + sgn * 0.5, y, c.z))
                    for tries in range(4):
                        h = bvh.ray_cast(o, Vector((-sgn, 0, 0)))
                        if not h[0]: break
                        if hx0 <= h[0].x <= hx1:
                            if sgn < 0: xl = min(xl, h[0].x)
                            else: xr = max(xr, h[0].x)
                            break
                        o = h[0] + Vector((-sgn * 1e-4, 0, 0))   # a tuner key: look behind it
        L.append((xl, v)); R.append((xr, v))
    for side in (L, R):                                         # light smoothing, the scan's edge is bumpy
        for it in range(2):
            for i in range(1, len(side) - 1):
                side[i] = ((side[i - 1][0] + 2 * side[i][0] + side[i + 1][0]) / 4, side[i][1])
    L[-1] = (min(L[-1][0], r[0]), v1); R[-1] = (max(R[-1][0], r[1]), v1)
    bridge = L + R[::-1]
cut = S.get("cut", 0.005)
slab(spl, bridge, lambda p: -cut - 0.0005, lambda p: S["thick"] - cut + 0.004, "head")
print("BRIDGE neck width", round(nxr - nxl, 4), "from v", round(v0, 3), "to", round(v1, 3), "top width", round(bridge[2][0] - bridge[3][0], 4), "faces", len(F))
# tuners: section just behind the plate
tpl = Plane(Vector((0, y0, z0)) + hn * (S["thick"] + S.get("tuner_cut", 0.006)), hn)
nt = 0
for l in tpl.loops():
    a = abs(area(l))
    if a < S.get("tuner_amin", 0.4e-4) or a > S.get("tuner_amax", 12e-4): continue
    cz = sum(p[1] for p in l) / len(l)
    if cz < S.get("tuner_vmin", 0.0): continue
    poly = simplify_closed(l, S.get("tuner_n", 5))
    print("TUNER area cm2", round(a * 1e4, 1), "centre", round(sum(p[0] for p in l) / len(l), 3), round(cz, 3))
    slab(tpl, poly, lambda p: -S.get("tuner_cut", 0.006) - 0.002, lambda p: S.get("tuner_depth", 0.012), "tuner", back_scale=0.8)
    nt += 1
print("TUNERS", nt, "faces", len(F))

# tuner keys the plate section misses (paddles standing at another depth): boxes sized from the scan, front view (x0, z0, x1, z1)
for (xa, za, xb, zb) in cfg.get("KEYS", []):
    cx, cz = (xa + xb) / 2, (za + zb) / 2
    hf = bvh.ray_cast(Vector((cx, -1, cz)), Vector((0, 1, 0))); hb = bvh.ray_cast(Vector((cx, 1, cz)), Vector((0, -1, 0)))
    if not hf[0] or not hb[0]: print("KEY not found at", cx, cz); continue
    ya, yb = hf[0].y, max(hb[0].y, hf[0].y + 0.004)
    bv, bf = box((xa, ya, za), (xb, yb, zb)); base = len(V); V += bv; cen = Vector((cx, (ya + yb) / 2, cz))
    for f in bf:
        fc = sum((Vector(bv[i]) for i in f), Vector()) / 4
        _add(tuple(base + i for i in f), fc - cen, "tuner")
    print("KEY", round(cx, 3), round(cz, 3), "depth", round(ya, 4), round(yb, 4))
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
