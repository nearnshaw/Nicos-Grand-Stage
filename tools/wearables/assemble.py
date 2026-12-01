"""Mount a baked low-poly guitar on the Decentraland avatar as a hands_wear wearable.
blender -b AvatarShape_B.blend -P assemble.py -- <cfg_wear.py> <baked.blend> <tex.png> <AvatarShape_A.blend> <out_prefix> [depth]
Outputs <out_prefix>.blend, <out_prefix>.glb, preview renders, thumbnail.
Avatar space (Blender): avatar faces -Y, its left is +X, Z up, metres.
"""
import bpy, bmesh, sys, math, json, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
cfg = {}; exec(open(argv[0]).read(), cfg)
baked, tex_png, shapeA, prefix = argv[1], argv[2], argv[3], argv[4]
DEPTH = float(argv[5]) if len(argv) > 5 and argv[5] != "fit" else None
STRAP_TILE = os.path.join(os.path.dirname(os.path.abspath(argv[0])), cfg["STRAP"]["tile"]); TILE_LEN = cfg["STRAP"]["tile_len"]       # woven strap motif: one repeat, and its length in metres
GUITAR_BONE = "Avatar_Spine1"
SCALE_LEN = 0.694                 # nut -> bridge, identical on every guitar

arm = bpy.data.objects["Armature"]
body_objs = [o for o in bpy.data.objects if o.type == "MESH"]
ref = [o for o in body_objs if "uBody" in o.name][0]

# the other body shape, for fitting only
with bpy.data.libraries.load(shapeA) as (src, dst):
    dst.objects = [n for n in src.objects if "uBody" in n or "lBody" in n]
other = []
for o in dst.objects:
    bpy.context.scene.collection.objects.link(o); o.name = "FIT_" + o.name; other.append(o)
with bpy.data.libraries.load(baked) as (src, dst):
    dst.objects = ["LOW"]
low = dst.objects[0]; bpy.context.scene.collection.objects.link(low)
img = bpy.data.images.load(tex_png); img.pack()
mat = low.data.materials[0]
mat.use_backface_culling = True            # exports as single-sided
[n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE"][0].image = img
bpy.context.view_layer.update()

# ---------------- pose: common target frame for every guitar ----------------
TH, YAW, ROLL = math.radians(30), math.radians(10), math.radians(15)
a_t = Vector((math.cos(TH), 0, math.sin(TH)))             # neck axis: up and to the avatar's left
n_t = Vector((0, -1, 0))                                  # fretboard faces forward
Rz = Matrix.Rotation(-YAW, 3, "Z")                        # headstock swings forward
a_t = Rz @ a_t; n_t = Rz @ n_t
n_t = Matrix.Rotation(-ROLL, 3, a_t) @ n_t                # top edge leans to the player, strings face slightly up
if n_t.z < 0: n_t = Matrix.Rotation(2 * ROLL, 3, a_t) @ n_t
l_t = a_t.cross(n_t)
BRIDGE = Vector((-0.12, 0.0, 1.00))                       # bridge (on the fretboard plane), y set by the depth fit


def frame(N, a, n):
    a = a.normalized(); n = (n - a * n.dot(a)).normalized(); l = a.cross(n)
    return Matrix((l, a, n)).transposed()                 # columns l, a, n


Ns = Vector(cfg["NUT"]); As = Vector(cfg["AXIS"]).normalized()
s = cfg.get("FRAME_LEN", SCALE_LEN) / cfg["SCALE_LEN"]      # FRAME_LEN: a longer instrument (bass) keeps the shared nut, its bridge sits further down
Rs = frame(Ns, As, Vector((0, -1, 0))); Rt = frame(None, a_t, n_t)


def guitar_matrix(depth_y):
    Nt = Vector((BRIDGE.x, depth_y, BRIDGE.z)) + a_t * SCALE_LEN
    return Matrix.Translation(Nt) @ (Rt @ Rs.transposed()).to_4x4() @ Matrix.Scale(s, 4) @ Matrix.Translation(-Ns)


def bvh_world(objs):
    vs = []; fs = []
    for o in objs:
        me = o.data; off = len(vs)
        vs += [o.matrix_world @ v.co for v in me.vertices]
        fs += [tuple(off + i for i in p.vertices) for p in me.polygons]
    return BVHTree.FromPolygons(vs, fs), vs


torso = [o for o in body_objs if "uBody" in o.name or "lBody" in o.name] + other
tbvh, tverts = bvh_world(torso)

# depth fit: start well in front, find the smallest gap body -> guitar along the fretboard normal
M0 = guitar_matrix(-0.6)
gv = [M0 @ v.co for v in low.data.vertices]
gbvh = BVHTree.FromPolygons(gv, [tuple(p.vertices) for p in low.data.polygons])
gap = 9
for p in tverts:
    if p.z < 0.75 or p.z > 1.6 or abs(p.x) > 0.5: continue
    h = gbvh.ray_cast(p, Vector((0, -1, 0)))
    if h[0]: gap = min(gap, h[3])
fit = -0.6 + (gap - cfg.get("GAP", 0.012))
print("FIT depth for this guitar", round(fit, 4))
if DEPTH is None: DEPTH = fit
M = guitar_matrix(DEPTH)
low.data.transform(M); low.matrix_world = Matrix.Identity(4)
for p in low.data.polygons: p.use_smooth = True
print("NUT world", tuple(round(c, 4) for c in M @ Ns), "BRIDGE world", tuple(round(c, 4) for c in (M @ (Ns - As * cfg["SCALE_LEN"]))), "scale", round(s, 4))

# ---------------- extra parts built directly in avatar space ----------------
uvl_name = low.data.uv_layers.active.name
V = []; F = []; UV = []; W = []; FUV = {}          # verts, faces, per-vertex uv, per-vertex weights {bone: w}
# bottom band of the texture (17%): strap tile at the left, flat swatches to the right
TX0, TY0 = 8, 10                                   # tile position in pixels
SW_LEATHER = (0.39, 0.08); SW_DARK = (0.58, 0.08); SW_METAL = (0.84, 0.08)


def tube(pts, r, sides, uv, weights, closed_ends=True):
    base = len(V); n = len(pts)
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        u = t.cross(Vector((0, 0, 1)));
        if u.length < 1e-3: u = t.cross(Vector((1, 0, 0)))
        u.normalize(); v = t.cross(u)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            V.append(p + (u * math.cos(a) + v * math.sin(a)) * r); UV.append(uv); W.append(weights[i] if isinstance(weights, list) else weights)
    for i in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            F.append((base + i * sides + k, base + i * sides + k2, base + (i + 1) * sides + k2, base + (i + 1) * sides + k))
    if closed_ends:
        F.append(tuple(base + k for k in reversed(range(sides))))
        F.append(tuple(base + (n - 1) * sides + k for k in range(sides)))


new_bones = []
if cfg.get("WHAMMY"):
    # The arm swivels in its bridge socket, so on a worn guitar it hangs towards the floor:
    # a short stem out of the bridge, then the arm along "down" projected onto the guitar's top.
    Wc = cfg["WHAMMY"]
    P = M @ Vector(Wc["pivot"])                        # inside the bridge block, so it never floats
    down = Vector((0, 0, -1)); dp = (down - n_t * down.dot(n_t)).normalized()
    wp = [P, P + n_t * Wc["stem"], P + n_t * (Wc["stem"] + 0.010) + dp * 0.014, P + n_t * Wc["tip_height"] + dp * Wc["length"]]
    r = Wc["radius"] * s
    tube(wp, r, 5, SW_METAL, {GUITAR_BONE: 1.0})
    tube([wp[-1], wp[-1] + (wp[-1] - wp[-2]).normalized() * 0.018], r * 1.9, 5, SW_DARK, {GUITAR_BONE: 1.0})
    new_bones = []          # the bar is rigid with the guitar (a spring bone here did not feel natural)
    print("WHAMMY pivot", tuple(round(c, 3) for c in P), "tip", tuple(round(c, 3) for c in wp[-1]))

# ---------------- strap ----------------
S = cfg["STRAP"]
p_top = M @ Vector(S["top_button"]); p_tail = M @ Vector(S["tail_button"])
way = [p_top] + [Vector(p) for p in S["way"]] + [p_tail]


def catmull(P, n_per):
    out = []
    Q = [P[0] + (P[0] - P[1])] + P + [P[-1] + (P[-1] - P[-2])]
    for i in range(1, len(Q) - 2):
        for k in range(n_per):
            t = k / n_per; p0, p1, p2, p3 = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1]); return out


path = catmull(way, S.get("per", 6))
CLEAR = S.get("clear", 0.016)
# push the path out of both body shapes (a few relaxation passes keep it smooth)
for it in range(12):
    for i in range(1, len(path) - 1):
        p = path[i]
        loc, nor, idx, d = tbvh.find_nearest(p)
        insidev = (p - loc).dot(nor) < 0
        if insidev or d < CLEAR:
            path[i] = loc + nor * CLEAR
    for i in range(2, len(path) - 2):
        path[i] = path[i] * 0.5 + (path[i - 1] + path[i + 1]) * 0.25
for i in range(1, len(path) - 1):
    loc, nor, idx, d = tbvh.find_nearest(path[i])
    if (path[i] - loc).dot(nor) < CLEAR * 0.8: path[i] = loc + nor * CLEAR
# resample so every segment is half a motif repeat long (the texture is mapped mirrored, so it never shows a seam)
def resample(P, step):
    out = [P[0]]; acc = 0.0; i = 0; cur = P[0].copy()
    while i < len(P) - 1:
        d = (P[i + 1] - cur).length
        if acc + d >= step:
            cur = cur + (P[i + 1] - cur).normalized() * (step - acc); out.append(cur.copy()); acc = 0.0
        else:
            acc += d; i += 1; cur = P[i].copy()
    if (out[-1] - P[-1]).length > step * 0.35: out.append(P[-1])
    else: out[-1] = P[-1]
    return out
path = resample(path, TILE_LEN / 2)
gbvh2 = BVHTree.FromPolygons([v.co.copy() for v in low.data.vertices], [tuple(p.vertices) for p in low.data.polygons])
wdt, thk = S.get("width", 0.045) / 2, S.get("thick", 0.004) / 2
L = [0.0]
for a, b in zip(path, path[1:]): L.append(L[-1] + (b - a).length)
tot = L[-1]
blend = S.get("blend", 0.10)             # metres of strap at each end that follow the guitar
base = len(V); n = len(path)
apex = max(range(n), key=lambda i: path[i].z)
for i, p in enumerate(path):
    t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
    loc, nor, idx, d = tbvh.find_nearest(p)
    nor = (p - loc).normalized() if d > 1e-4 else nor
    # near the guitar ends face the strap like the guitar surface instead of the body
    e = min(L[i], tot - L[i])
    if e < 0.06:
        gl, gn, gi, gd = gbvh2.find_nearest(p)
        if gn is not None: nor = nor.lerp(gn, 1 - e / 0.06).normalized()
    side = t.cross(nor).normalized(); nor = side.cross(t).normalized()
    wloc = wdt * (0.45 + 0.55 * min(1, e / 0.05))          # tapers into the buttons
    for su, sn in ((-1, 1), (1, 1), (1, -1), (-1, -1)):
        V.append(p + side * su * wloc + nor * sn * thk)
        UV.append(SW_LEATHER)
        # weights: guitar bone at both ends, shoulder bone over the shoulder, spine chain down the back
        z = p.z
        if i <= apex:
            k = (L[i] / max(L[apex], 1e-6)) ** 1.5
            w = {GUITAR_BONE: 1 - k, "Avatar_LeftShoulder": k}
        else:
            k = (L[i] - L[apex]) / (tot - L[apex])            # 0 at the shoulder, 1 at the tail button
            if k < 0.25:   w = {"Avatar_LeftShoulder": 1 - k / 0.25, "Avatar_Spine2": k / 0.25}
            elif k < 0.6:  w = {"Avatar_Spine2": 1 - (k - 0.25) / 0.35, GUITAR_BONE: (k - 0.25) / 0.35}
            else:          w = {GUITAR_BONE: 1.0}
        W.append({b: x for b, x in w.items() if x > 1e-4})
timg = bpy.data.images.load(STRAP_TILE); TW, THh = timg.size
TEXW = img.size[0]
def tile_uv(u, v):                 # u along the motif 0..1, v across the strap 0..1
    return ((TX0 + u * TW) / TEXW, (TY0 + v * THh) / TEXW)
for i in range(n - 1):
    ua, ub = [(0.0, 0.5), (0.5, 1.0), (1.0, 0.5), (0.5, 0.0)][i % 4]
    if i == n - 2:                 # last, shorter segment
        ub = ua + (ub - ua) * min(1.0, (L[i + 1] - L[i]) / (TILE_LEN / 2))
    for k in range(4):
        k2 = (k + 1) % 4
        F.append((base + i * 4 + k, base + i * 4 + k2, base + (i + 1) * 4 + k2, base + (i + 1) * 4 + k))
        if k == 0:                 # outer face: the woven pattern
            FUV[len(F) - 1] = [tile_uv(ua, 0), tile_uv(ua, 1), tile_uv(ub, 1), tile_uv(ub, 0)]
print("STRAP length", round(tot, 3), "segments", n - 1)
# strap buttons
for p in (p_top, p_tail):
    loc, gn, gi, gd = gbvh2.find_nearest(p)
    tube([loc, loc + gn * 0.012], 0.007, 5, SW_METAL, {GUITAR_BONE: 1.0})

# ---------------- merge into one mesh ----------------
me = low.data
bm = bmesh.new(); bm.from_mesh(me)
uvl = bm.loops.layers.uv.active
bv = [bm.verts.new(v) for v in V]
for fi, f in enumerate(F):
    try:
        nf = bm.faces.new([bv[i] for i in f])
    except ValueError:
        continue
    for ci, (l, i) in enumerate(zip(nf.loops, f)): l[uvl].uv = FUV[fi][ci] if fi in FUV else UV[i]
    nf.smooth = True
bm.verts.ensure_lookup_table()
extra0 = len(bm.verts) - len(V)
bmesh.ops.triangulate(bm, faces=bm.faces)
bm.normal_update()
bm.to_mesh(me); bm.free()
low.name = cfg["NAME"]; me.name = cfg["NAME"]
for a in list(me.attributes):
    if a.name == "part": me.attributes.remove(a)

# bones
if new_bones:
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    inv = arm.matrix_world.inverted()
    for name, head, tail, parent in new_bones:
        eb = arm.data.edit_bones.new(name)
        eb.head = inv @ head; eb.tail = inv @ tail; eb.parent = arm.data.edit_bones[parent]; eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")

# skin
# the base meshes store their vertices in the armature's own space (cm, Y up): do the same
low.data.transform(arm.matrix_world.inverted()); low.data.update()
low.parent = arm; low.matrix_parent_inverse = Matrix.Identity(4)
md = low.modifiers.new("Armature", "ARMATURE"); md.object = arm
groups = {}
def grp(nm):
    if nm not in groups: groups[nm] = low.vertex_groups.new(name=nm)
    return groups[nm]
grp(GUITAR_BONE).add(list(range(extra0)), 1.0, "REPLACE")
for i, w in enumerate(W):
    tw = sum(w.values())
    for b, x in w.items(): grp(b).add([extra0 + i], x / tw, "REPLACE")
print("GROUPS", sorted(groups))

# paint the swatch strip of the texture (strap leather, metal, dark knob)
px = list(img.pixels[:]); Wd, Hd = img.size
BAND = int(Hd * 0.165)
def swatch(u0, u1, col):
    for y in range(0, BAND):
        for x in range(int(u0 * Wd), int(u1 * Wd)):
            k = (y * Wd + x) * 4; px[k:k + 3] = col
swatch(0.0, 0.49, (0.02, 0.02, 0.022)); swatch(0.49, 0.68, (0.03, 0.03, 0.03)); swatch(0.68, 1.0, (0.55, 0.56, 0.58))
tp = list(timg.pixels[:])
PAD = 6                             # repeat the tile's edge pixels around it so mip-mapping does not bleed
for y in range(-PAD, THh + PAD):
    for x in range(-PAD, TW + PAD):
        sx = min(TW - 1, max(0, x)); sy = min(THh - 1, max(0, y))
        k = ((TY0 + y) * Wd + TX0 + x) * 4; j = (sy * TW + sx) * 4
        px[k:k + 3] = tp[j:j + 3]
img.pixels[:] = px; img.update(); img.pack()
png = prefix + "_tex.png"; img.filepath_raw = png; img.file_format = "PNG"; img.save()

# sharp edges where the slabs turn
bpy.context.view_layer.objects.active = low
for o in bpy.data.objects: o.select_set(o is low)
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
tris = len(me.polygons)
print("TRIS", tris, "VERTS", len(me.vertices))
bpy.ops.wm.save_as_mainfile(filepath=prefix + ".blend")

# ---------------- export ----------------
for o in bpy.data.objects: o.select_set(o is low or o is arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(filepath=prefix + ".glb", export_format="GLB", use_selection=True, export_skins=True,
                          export_animations=False, export_morph=False, export_materials="EXPORT",
                          export_image_format="JPEG", export_jpeg_quality=88,
                          export_cameras=False, export_lights=False, export_yup=True, export_apply=False)
print("EXPORTED", prefix + ".glb", os.path.getsize(prefix + ".glb"))
