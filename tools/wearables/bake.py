"""Bake HIGH's base colour onto LOW. blender -b low.blend -P bake.py -- out.blend out.png [size]"""
import bpy, sys, math
import json
import numpy as np
from mathutils import kdtree
argv = sys.argv[sys.argv.index("--") + 1:]
out_blend, out_png = argv[0], argv[1]; SIZE = int(argv[2]) if len(argv) > 2 else 1024
OPT = {}
if len(argv) > 3: exec(open(argv[3]).read(), OPT)          # the guitar's cfg: optional BAKE = dict(ray=, mirror_x=, redo=[boxes])
OPTALL = OPT; OPT = OPT.get("BAKE", {})
high = bpy.data.objects["HIGH"]; low = bpy.data.objects["LOW"]
# HIGH: emit its base colour (a diffuse bake would turn metallic parts black)
for m in high.data.materials:
    nt = m.node_tree; bsdf = [n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"][0]
    src = bsdf.inputs["Base Color"].links[0].from_socket
    em = nt.nodes.new("ShaderNodeEmission"); nt.links.new(src, em.inputs["Color"])
    outn = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"][0]
    nt.links.new(em.outputs[0], outn.inputs["Surface"])
# LOW: UVs
bpy.context.view_layer.objects.active = low
for o in bpy.data.objects: o.select_set(o is low)
for p in low.data.polygons: p.use_smooth = True
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.006, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")
uv = low.data.uv_layers.active.data
STRIP = 0.17                              # bottom strip of the texture is kept for flat swatches (strap, metal)
for l in uv: l.uv = (l.uv[0], STRIP + l.uv[1] * (1 - STRIP))
img = bpy.data.images.new("guitar_tex", SIZE, SIZE, alpha=True)
mat = bpy.data.materials.new("Guitar_MAT"); mat.use_nodes = True
nt = mat.node_tree; tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img
bsdf = nt.nodes["Principled BSDF"]; nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.6; bsdf.inputs["Metallic"].default_value = 0.0
nt.nodes.active = tex
low.data.materials.clear(); low.data.materials.append(mat)
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4
high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
bpy.ops.object.bake(type="EMIT", use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=OPT.get("ray", 0.06), margin=0, use_clear=True)
col = np.array(img.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)
# where is every texel on LOW? bake position + normal as a search key
key_img = bpy.data.images.new("key", SIZE, SIZE, alpha=True, float_buffer=True, is_data=True)
kmat = bpy.data.materials.new("key"); kmat.use_nodes = True; knt = kmat.node_tree
geo = knt.nodes.new("ShaderNodeNewGeometry"); add = knt.nodes.new("ShaderNodeVectorMath"); add.operation = "MULTIPLY_ADD"
knt.links.new(geo.outputs["True Normal"], add.inputs[0]); add.inputs[1].default_value = (0.03, 0.03, 0.03); knt.links.new(geo.outputs["Position"], add.inputs[2])
em = knt.nodes.new("ShaderNodeEmission"); knt.links.new(add.outputs[0], em.inputs["Color"])
knt.links.new(em.outputs[0], [n for n in knt.nodes if n.type == "OUTPUT_MATERIAL"][0].inputs["Surface"])
ktex = knt.nodes.new("ShaderNodeTexImage"); ktex.image = key_img; knt.nodes.active = ktex
low.data.materials.clear(); low.data.materials.append(kmat)
high.select_set(False)
bpy.ops.object.bake(type="EMIT", use_selected_to_active=False, margin=0, use_clear=True)
key = np.array(key_img.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)
low.data.materials.clear(); low.data.materials.append(mat)
island = np.abs(key[:, :, :3]).sum(axis=2) > 1e-7
valid = island & (col[:, :, 3] > 0.5)
for lo, hi in OPT.get("redo", []):          # regions whose bake is known to be wrong (strap shadow, cut edge)
    k = key[:, :, :3]
    valid &= ~((k[:, :, 0] >= lo[0]) & (k[:, :, 0] <= hi[0]) & (k[:, :, 1] >= lo[1]) & (k[:, :, 1] <= hi[1]) & (k[:, :, 2] >= lo[2]) & (k[:, :, 2] <= hi[2]))
todo = np.argwhere(island & ~valid); src = np.argwhere(valid)
print("BAKE texels", int(island.sum()), "without a source", len(todo))
if len(todo):
    step = max(1, len(src) // 150000); src = src[::step]
    kd = kdtree.KDTree(len(src))
    for i, (y, x) in enumerate(src): kd.insert(key[y, x, :3], i)
    kd.balance(); mx = OPT.get("mirror_x")
    for y, x in todo:
        p = key[y, x, :3]; co, i, d = kd.find(p)
        if mx is not None:                  # the other half of a symmetric body is a better source than a neighbour
            co2, i2, d2 = kd.find((2 * mx - p[0], p[1], p[2]))
            if d2 < d * 0.7 or d2 < 0.004: i = i2
        sy, sx = src[i]; col[y, x] = col[sy, sx]
FB = OPTALL.get("FRETBOARD")
if FB:                                      # the scan's inlays and frets are wrong: paint the fretboard from its real layout
    a = np.array(FB["axis"], np.float32); a /= np.linalg.norm(a)
    nf = np.array((0, -1, 0), np.float32); nf -= a * nf.dot(a); nf /= np.linalg.norm(nf)
    lx = np.array((1, 0, 0), np.float32); lx -= a * lx.dot(a); lx /= np.linalg.norm(lx)
    P = key[:, :, :3] - 0.03 * nf - np.array(FB["nut"], np.float32)
    d = -(P @ a); x = P @ lx; off = P @ nf
    scale = FB["scale"]; fret = [scale * (1 - 2 ** (-n / 12)) for n in range(FB.get("frets", 24) + 1)]
    NUTW = 0.007
    sel = island & (np.abs(off) < 0.002) & (d > -NUTW) & (d < fret[-1] + 0.002) & (np.abs(x) < 0.05)
    ds = d[sel]; xs = x[sel]
    bins = np.linspace(0.02, fret[-1] - 0.02, 40); lo = []; hi = []; mid = []
    for b0, b1 in zip(bins, bins[1:]):
        m = (ds >= b0) & (ds < b1)
        if m.sum() > 20: lo.append(xs[m].min()); hi.append(xs[m].max()); mid.append((b0 + b1) / 2)
    pl = np.polyfit(mid, lo, 1); ph = np.polyfit(mid, hi, 1)
    wl = np.polyval(pl, d); wr = np.polyval(ph, d); wid = wr - wl
    u = (x - wl) / wid
    ts = float(np.sqrt(fret[-1] * wid[sel].mean() / sel.sum()))            # metres per texel
    print("FRETBOARD texels", int(sel.sum()), "mm per texel", round(ts * 1000, 2))
    def cover(dist, half): return np.clip((half - dist) / ts + 0.5, 0, 1)   # soft-edged stripe
    rng = np.random.default_rng(3)
    grain = 1 + 0.25 * np.sin(u * 90 + 3 * np.sin(d * 40)) * np.sin(u * 37 + 1.3)
    c = np.array(FB.get("wood", (0.21, 0.13, 0.11)), np.float32) * grain[:, :, None]
    def mix(col_, w): return c * (1 - w[:, :, None]) + np.array(col_, np.float32) * w[:, :, None]
    for n in FB["inlays"]:                                                 # sharkfin: wide at the nut-side fret, straight edge on the bass side
        d0, d1 = fret[n - 1], fret[n]; t = (d - d0 - 0.0025) / (d1 - d0 - 0.0055); uu = (u - 0.13) / 0.74
        w = np.minimum(np.minimum(cover(-t * (d1 - d0), 0), cover(-uu * wid, 0)), cover((uu + t - 1) * wid * 0.7, 0))
        c = mix(np.array((0.86, 0.89, 0.87)), w * (0.85 + 0.15 * np.sin(u * 23 + d * 300)))
    for n in range(1, len(fret)): c = mix((0.80, 0.80, 0.76), cover(np.abs(d - fret[n]), 0.0011))
    bw = FB.get("binding", 0.0022)
    c = mix(FB.get("binding_col", (0.87, 0.79, 0.56)), np.maximum(cover(u * wid, bw), cover((1 - u) * wid, bw)))
    c = mix((0.07, 0.07, 0.075), cover(np.abs(d + NUTW / 2), NUTW / 2))  # nut
    ns = FB.get("strings", 6)
    for i in range(ns):
        us = 0.11 + 0.78 * i / (ns - 1)
        c = mix((0.74, 0.74, 0.73), 0.85 * cover(np.abs(u - us) * wid, 0.00055 - 0.00005 * i))
    col[sel, :3] = c[sel]
filled = island.copy(); col[:, :, 3] = 1.0
for it in range(24):                        # margin: grow the islands into the gutters
    grow = np.zeros_like(filled); acc = np.zeros_like(col[:, :, :3]); cnt = np.zeros(filled.shape, np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        f = np.roll(filled, (dy, dx), (0, 1)); c = np.roll(col[:, :, :3], (dy, dx), (0, 1))
        acc += c * f[:, :, None]; cnt += f
    new = (~filled) & (cnt > 0)
    col[new, :3] = acc[new] / cnt[new][:, None]; filled |= new
col[~filled, :3] = 0.0
img.pixels.foreach_set(col.ravel()); img.update()
bpy.data.images.remove(key_img)
img.filepath_raw = out_png; img.file_format = "PNG"; img.save()
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
print("BAKED", out_png)
