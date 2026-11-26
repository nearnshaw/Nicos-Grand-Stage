# Builds the main stage models (concept C, "giant backline") and exports them as GLBs.
#   Blender -b --factory-startup -P tools/stage/build_stage.py -- <outdir> [previewdir]
#
# Authoring coordinates ("stage coordinates"): X across (+X = DCL +x), Y depth (+Y = DCL +z, away
# from the audience), Z up. Each model is turned 180 degrees about Z on export, which is what maps
# these axes onto Decentraland's (DCL = (-blender_x, blender_z, -blender_y)).
# The stage centre is the Stage group's local (8, 0, 9): the middle of the platform's front edge.
# The screen (existing Stage Screen entity) is 20.8 x 11.7 m, bottom at 1.5 m, at stage Y 5.4.
#
# The moving lights are NOT in these models: the scene creates each head's body at the mounts
# printed at the end (src/show/fixtures.ts), so the bodies turn with their beams.
import bpy, bmesh, sys, math, json, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
PREVIEW = argv[1] if len(argv) > 1 else None

# ---------------------------------------------------------------- palette and materials
# name: (group, colour). Three materials in all, sharing one palette texture.
COLORS = {
    'tolex': ('matte', (0.030, 0.028, 0.027)),
    'cab': ('matte', (0.040, 0.040, 0.044)),
    'cloth': ('matte', (0.200, 0.165, 0.110)),
    'cone': ('matte', (0.095, 0.080, 0.058)),
    'cream': ('matte', (0.700, 0.620, 0.450)),
    'rubber': ('matte', (0.055, 0.055, 0.058)),
    'steel': ('matte', (0.050, 0.050, 0.055)),
    'horn': ('matte', (0.012, 0.012, 0.012)),
    'alu': ('metal', (0.560, 0.570, 0.590)),
    'brass': ('metal', (0.720, 0.520, 0.220)),
    'grille': ('metal', (0.130, 0.130, 0.140)),
    'lens': ('glow', (1.000, 0.640, 0.320)),
    'valve': ('glow', (1.000, 0.330, 0.060)),
}
NAMES = list(COLORS)
GRID = 4
TEX = 64

def lin2srgb(c):
    return c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055

def swatch_uv(name):
    i = NAMES.index(name)
    return ((i % GRID + 0.5) / GRID, (i // GRID + 0.5) / GRID)

def make_materials():
    img = bpy.data.images.new('stage-palette', TEX, TEX)
    px = [0.0] * (TEX * TEX * 4)
    cell = TEX // GRID
    for i, n in enumerate(NAMES):
        c = COLORS[n][1]
        for y in range(cell):
            for x in range(cell):
                o = (((i // GRID) * cell + y) * TEX + (i % GRID) * cell + x) * 4
                px[o:o + 4] = (lin2srgb(c[0]), lin2srgb(c[1]), lin2srgb(c[2]), 1.0)
    img.pixels = px
    img.filepath_raw = OUT + '/stage-palette.png'
    img.file_format = 'PNG'
    img.save()
    img.pack()
    mats = {}
    for g, (metal, rough) in {'matte': (0.0, 0.8), 'metal': (1.0, 0.4), 'glow': (0.0, 0.5)}.items():
        m = bpy.data.materials.new('stage-' + g)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        t.interpolation = 'Closest'
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Metallic'].default_value = metal
        b.inputs['Roughness'].default_value = rough
        if g == 'glow':
            nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
            b.inputs['Emission Strength'].default_value = 2.5
        m.use_backface_culling = True
        mats[g] = m
    return mats

# ---------------------------------------------------------------- primitives
COL = None
PARENT = None
MATS = None
_mesh = {}
TRIS = {'box': 12}

def _obj(kind, color):
    key = (kind, color)
    if key not in _mesh:
        bm = bmesh.new()
        if kind == 'box':
            bmesh.ops.create_cube(bm, size=1)
        elif kind == 'tube':  # lacing: six sides, open ends (the ends sit inside a joint)
            bmesh.ops.create_cone(bm, cap_ends=False, segments=6, radius1=1, radius2=1, depth=1)
        elif kind == 'cyl':
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=1, radius2=1, depth=1)
        elif kind == 'disc':
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=20, radius1=1, radius2=1, depth=1)
        elif kind == 'sph':
            bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=1)
        uv = bm.loops.layers.uv.new('UVMap')
        u, v = swatch_uv(color)
        for f in bm.faces:
            f.smooth = kind != 'box'
            for l in f.loops:
                l[uv].uv = (u, v)
        me = bpy.data.meshes.new(kind + color)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(MATS[COLORS[color][0]])
        _mesh[key] = me
    o = bpy.data.objects.new(kind, _mesh[key])
    COL.objects.link(o)
    o.parent = PARENT
    return o

def box(size, loc, color, rot=(0, 0, 0)):
    o = _obj('box', color)
    o.scale = size
    o.location = loc
    o.rotation_euler = rot
    return o

def tube(p0, p1, r, color, kind='tube'):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    o = _obj(kind, color)
    o.scale = (r, r, d.length)
    o.location = (p0 + p1) / 2
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return o

def sphere(loc, r, color):
    o = _obj('sph', color)
    o.scale = (r, r, r)
    o.location = loc
    return o

def group(loc=(0, 0, 0), rot=(0, 0, 0)):
    e = bpy.data.objects.new('grp', None)
    COL.objects.link(e)
    e.location = loc
    e.rotation_euler = rot
    e.parent = PARENT
    return e

class within:
    def __init__(self, e):
        self.e = e
    def __enter__(self):
        global PARENT
        self.prev, PARENT = PARENT, self.e
    def __exit__(self, *a):
        global PARENT
        PARENT = self.prev

def truss(p0, p1, w=0.5, color='alu', rc=0.035, rd=0.02):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    u = d.normalized()
    a = Vector((1, 0, 0)) if abs(u.z) > 0.9 else u.cross(Vector((0, 0, 1))).normalized()
    b = u.cross(a).normalized()
    cs = [a * sx * w / 2 + b * sy * w / 2 for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    for c in cs:
        tube(p0 + c, p1 + c, rc, color, 'cyl')
    n = max(1, round(d.length / w))
    seg = d.length / n
    for i in range(4):
        c0, c1 = cs[i], cs[(i + 1) % 4]
        for k in range(n + 1):
            tube(p0 + c0 + u * seg * k, p0 + c1 + u * seg * k, rd, color)
        for k in range(n):
            s, e = (c0, c1) if k % 2 == 0 else (c1, c0)
            tube(p0 + s + u * seg * k, p0 + e + u * seg * (k + 1), rd, color)

def par_can(pos, target, size=1.0):
    # a fixed can with a warm lens, hung from above
    pos, target = Vector(pos), Vector(target)
    d = (target - pos).normalized()
    tube(pos - d * 0.22 * size, pos + d * 0.22 * size, 0.15 * size, 'steel', 'cyl')
    tube(pos + d * 0.22 * size, pos + d * 0.235 * size, 0.125 * size, 'lens', 'disc')
    tube(pos, pos + Vector((0, 0, 0.4 * size)), 0.025 * size, 'steel')

MOUNTS = []  # moving-head mounts: (kind, position in the model's own stage-style coordinates)

def yoke(pos, hang=True, r=0.34):
    # the fixed half of a moving head: a U-shaped yoke; the head itself is made by the scene
    x, y, z = pos
    s = 1 if hang else -1
    tube((x - r, y, z), (x - r, y, z + s * 0.36), 0.035, 'steel', 'cyl')
    tube((x + r, y, z), (x + r, y, z + s * 0.36), 0.035, 'steel', 'cyl')
    box((2 * r + 0.07, 0.1, 0.07), (x, y, z + s * 0.38), 'steel')
    if hang:
        tube((x, y, z + 0.4), (x, y, z + 0.62), 0.04, 'steel', 'cyl')
    else:
        box((0.5, 0.4, 0.14), (x, y, z - 0.47), 'steel')

# ---------------------------------------------------------------- audio gear (front faces -Y)
def pa_cab(w, h, d):
    box((w, d, h), (0, 0, 0), 'cab')
    box((w * 0.9, 0.04, h * 0.8), (0, -d / 2 - 0.01, 0), 'grille')
    for s in (-1, 1):
        box((0.04, d * 0.7, h * 0.92), (s * (w / 2 + 0.02), 0, 0), 'alu')

def line_array(top, n, w=2.0, h=0.55, d=0.8, a0=2.0, step=2.6):
    p = Vector(top)
    box((w * 0.9, d * 1.1, 0.14), p + Vector((0, 0, 0.07)), 'steel')
    for i in range(n):
        ang = math.radians(a0 + step * i)
        down = Vector((0, math.sin(ang), -math.cos(ang)))
        with within(group(p + down * h / 2, (ang, 0, 0))):
            pa_cab(w, h * 0.94, d)
        p = p + down * h

def amp_cab(w, h, d, loc, giant=False):
    with within(group(loc)):
        box((w, d, h), (0, 0, h / 2), 'tolex')
        gw, gh = w * 0.88, h * 0.86
        t = max(w * 0.012, 0.012)
        box((gw, t, gh), (0, -d / 2 - t / 2, h / 2), 'cloth')
        for s in (-1, 1):  # cream piping around the grille
            box((gw + t * 1.5, t * 2, t * 1.5), (0, -d / 2 - t, h / 2 + s * gh / 2), 'cream')
            box((t * 1.5, t * 2, gh - t * 1.5), (s * gw / 2, -d / 2 - t, h / 2), 'cream')
        if giant:
            for sx in (-1, 1):
                for sz in (-1, 1):
                    c = Vector((sx * gw * 0.24, -d / 2 - t, h / 2 + sz * gh * 0.24))
                    tube(c, c + Vector((0, -t * 0.5, 0)), min(gw, gh) * 0.2, 'cone', 'disc')
                    tube(c, c + Vector((0, -t * 0.9, 0)), min(gw, gh) * 0.07, 'tolex', 'disc')
            k = w * 0.075
            for sx in (-1, 1):  # corner protectors
                for sz in (-1, 1):
                    box((k, d + 0.06, k), (sx * (w / 2 - k / 2 + 0.03), 0, h / 2 + sz * (h / 2 - k / 2 + 0.03)), 'steel')
            for sx in (-1, 1):  # side handles
                box((0.05, d * 0.3, h * 0.12), (sx * (w / 2 + 0.025), 0, h * 0.62), 'steel')

def amp_head(w, h, d, loc, giant=False):
    with within(group(loc)):
        box((w, d, h), (0, 0, h / 2), 'tolex')
        t = max(w * 0.012, 0.012)
        box((w * 0.9, t, h * 0.3), (0, -d / 2 - t / 2, h * 0.28), 'brass')
        box((w * 0.9, t, h * 0.34), (0, -d / 2 - t / 2, h * 0.7), 'cloth')
        box((w * 0.9, t * 2, t * 1.5), (0, -d / 2 - t, h * 0.49), 'cream')
        n = 8
        for i in range(n):
            x = -w * 0.36 + w * 0.6 * i / (n - 1)
            tube((x, -d / 2 - t, h * 0.28), (x, -d / 2 - t * 4, h * 0.28), h * 0.055, 'tolex', 'cyl')
        sphere((w * 0.4, -d / 2 - t * 2, h * 0.28), h * 0.045, 'valve')
        if giant:
            for i in range(4):  # valves glowing behind the cloth
                x = -w * 0.2 + w * 0.4 * i / 3
                tube((x, -d / 2 - t * 1.6, h * 0.6), (x, -d / 2 - t * 1.6, h * 0.8), h * 0.05, 'valve', 'cyl')
            box((w * 0.5, 0.12, 0.1), (0, 0, h + 0.05), 'steel')  # carry handle

def full_stack(loc, s=1.0, giant=False):
    x, y, z = loc
    amp_cab(0.77 * s, 0.75 * s, 0.36 * s, (x, y, z), giant)
    amp_cab(0.77 * s, 0.75 * s, 0.36 * s, (x, y, z + 0.75 * s), giant)
    amp_head(0.74 * s, 0.3 * s, 0.24 * s, (x, y, z + 1.5 * s), giant)

def combo(loc, s=1.0):
    x, y, z = loc
    amp_cab(0.68 * s, 0.5 * s, 0.28 * s, (x, y, z))
    box((0.6 * s, 0.012, 0.07 * s), (x, y - 0.14 * s - 0.02, z + 0.455 * s), 'brass')

def wedge(loc):
    with within(group(loc, (math.radians(-35), 0, 0))):
        box((0.6, 0.45, 0.35), (0, 0, 0.2), 'cab')
        box((0.54, 0.02, 0.3), (0, 0.235, 0.2), 'grille')

COLLIDERS = []  # (size, centre, yaw) boxes, in the model's coordinates

def collider(size, loc):
    COLLIDERS.append((Vector(size), Vector(loc)))

# ---------------------------------------------------------------- the four models
SCREEN_Y = 5.4
TOWER_X, TOWER_Y, TOWER_YAW = 15.6, 2.6, 14.0  # tower origin and its turn toward the middle
S = 6.0  # the giant stack is a full stack six times over

def platform():
    PW = 24.0
    box((PW, 6, 1.0), (0, 3, 0.5), 'tolex')
    box((PW - 0.24, 5.76, 0.02), (0, 3, 1.012), 'rubber')
    e = 0.1  # road-case edging, standing proud of the panels
    for z in (e / 2 - 0.0, 1.0 - e / 2 + 0.014):
        for y in (-0.015, 6.015):
            box((PW + 0.06, e, e), (0, y, z), 'alu')
        for s in (-1, 1):
            box((e, 6.06, e), (s * (PW / 2 + 0.015 - 0.0), 3, z + 0.002), 'alu')
    for i in range(9):
        x = -PW / 2 + PW * i / 8
        box((e * 0.9, e * 0.9, 0.82), (x, -0.012, 0.507), 'alu')
        if i < 8:  # recessed latches
            box((0.34, 0.03, 0.24), (x + PW / 16, -0.012, 0.55), 'alu')
            box((0.2, 0.04, 0.11), (x + PW / 16, -0.022, 0.55), 'steel')
    for s in (-1, 1):
        for y in (0.0, 6.0):  # ball corners
            for z in (0.06, 0.97):
                sphere((s * PW / 2, y, z), 0.13, 'alu')
    # steps, as stacked flight cases
    for h, y in ((0.33, -1.05), (0.66, -0.5)):
        d = 0.55 if h < 0.5 else 0.6
        box((4, d, h), (0, y, h / 2), 'tolex')
        box((4.06, d + 0.06, 0.04), (0, y, h + 0.01), 'alu')
        for s in (-1, 1):
            box((0.05, d + 0.04, h), (s * 2.0, y, h / 2), 'alu')
        collider((4.06, d + 0.06, h + 0.03), (0, y, (h + 0.03) / 2))
    collider((PW + 0.1, 6.1, 1.022), (0, 3, 0.511))
    # floor mounts for the two uplights
    for s in (-1, 1):
        p = (s * 11.2, 3.0, 1.62)
        yoke(p, hang=False)
        MOUNTS.append(('floor', p))
    # the two sky spots at the front corners
    for s in (-1, 1):
        p = (s * 11.2, 0.6, 1.62)
        yoke(p, hang=False)
        MOUNTS.append(('luna', p))

def screen_frame():
    y0 = SCREEN_Y
    box((21.0, 0.4, 11.9), (0, y0 + 0.27, 7.35), 'steel')  # backing, just behind the screen
    # amp-cabinet surround: outer 22.3 x 13.2, opening 20.9 x 11.8
    for s in (-1, 1):
        box((22.3, 0.8, 0.7), (0, y0 + 0.2, 7.35 + s * 6.25), 'tolex')
        box((0.7, 0.8, 11.82), (s * 10.8, y0 + 0.2, 7.35), 'tolex')
        box((21.0, 0.07, 0.07), (0, y0 - 0.21, 7.35 + s * 5.96), 'cream')
        box((0.07, 0.07, 11.99), (s * 10.51, y0 - 0.21, 7.35), 'cream')
        for sz in (-1, 1):
            box((0.8, 0.88, 0.8), (s * 10.79, y0 + 0.2, 7.35 + sz * 6.24), 'brass')
    collider((22.3, 0.8, 13.2), (0, y0 + 0.2, 7.35))
    # lighting bar over the screen on two legs
    by, bz = y0 - 0.75, 15.0
    truss((-11.9, by, bz), (11.9, by, bz), 0.5)
    for s in (-1, 1):
        truss((s * 11.9, by, 0), (s * 11.9, by, bz + 0.25), 0.5)
        box((1.0, 1.0, 0.1), (s * 11.9, by, 0.05), 'steel')
        collider((0.6, 0.6, bz), (s * 11.9, by, bz / 2))
    for x in (-10, -5, 0, 5, 10):
        p = (x, by, bz - 0.88)
        yoke(p)
        MOUNTS.append(('bar', p))
    for x in (-7.5, -2.5, 2.5, 7.5):
        par_can((x, by, bz - 0.65), (x * 0.7, 2.0, 1.0))

def amp_tower():
    full_stack((0, 0, 0), S, giant=True)
    collider((0.77 * S + 0.1, 0.36 * S + 0.2, 1.8 * S), (0, 0, 0.9 * S))
    my = 1.75
    truss((0, my, 0), (0, my, 21.0), 0.9, rc=0.05, rd=0.028)
    box((1.8, 1.8, 0.15), (0, my, 0.075), 'steel')
    collider((1.0, 1.0, 21.0), (0, my, 10.5))
    truss((0, my + 0.6, 20.2), (0, -2.6, 20.2), 0.6)
    tube((0, my, 21.0), (0, -2.4, 20.5), 0.025, 'steel')
    line_array((0, -2.1, 19.8), 9, w=2.2)
    truss((-2.6, my, 17.6), (2.6, my, 17.6), 0.5)
    for x in (-2.1, 2.1):
        p = (x, my - 0.05, 16.72)
        yoke(p)
        MOUNTS.append(('tower', p))
    par_can((0, my - 0.3, 16.95), (0, -8, 2.0))
    # a bar of small cans washing the grille from the ground
    box((4.0, 0.12, 0.1), (0, -2.5, 0.05), 'steel')
    for x in (-1.5, 0, 1.5):
        pos, tgt = Vector((x, -2.5, 0.32)), Vector((x, -1.1, 5.0))
        d = (tgt - pos).normalized()
        tube(pos - d * 0.2, pos + d * 0.2, 0.14, 'steel', 'cyl')
        tube(pos + d * 0.2, pos + d * 0.215, 0.115, 'lens', 'disc')

def backline():
    for s in (-1, 1):
        full_stack((s * 9.0, 4.55, 1.022))
        full_stack((s * 9.85, 4.55, 1.022))
        combo((s * 7.7, 4.5, 1.022), 1.2)
        collider((1.75, 0.5, 1.8), (s * 9.42, 4.55, 1.9))
        collider((0.85, 0.4, 0.6), (s * 7.7, 4.5, 1.3))
    for x in (-3, 0.8, 4):
        wedge((x, 0.9, 1.022))

MODELS = {'stage-platform': platform, 'stage-screen-frame': screen_frame, 'stage-amp-tower': amp_tower,
          'stage-backline': backline}

# ---------------------------------------------------------------- build and export
def build(name, fn):
    global COL, PARENT, MATS
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mesh.clear()
    COLLIDERS.clear()
    MOUNTS.clear()
    PARENT = None
    COL = bpy.context.scene.collection
    MATS = make_materials()
    fn()
    bpy.context.view_layer.update()
    objs = [o for o in COL.objects if o.type == 'MESH']
    for o in COL.objects:
        o.select_set(o.type == 'MESH')
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.join()
    model = bpy.context.view_layer.objects.active
    model.name = name
    model.data.name = name
    for o in [o for o in COL.objects if o.type == 'EMPTY']:
        bpy.data.objects.remove(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    cols = []
    for i, (size, loc) in enumerate(COLLIDERS):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        # baked into the vertices: a transform set on a new object is not in its matrix_world yet
        for v in bm.verts:
            v.co = Vector((v.co.x * size.x, v.co.y * size.y, v.co.z * size.z)) + loc
        me = bpy.data.meshes.new(f'{name}_{i}_collider')
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(f'{name}_{i}_collider', me)
        COL.objects.link(o)
        cols.append(o)
    # stage coordinates -> Blender axes that export to Decentraland the right way round
    turn = Matrix.Rotation(math.pi, 4, 'Z')
    for o in [model] + cols:
        o.matrix_world = turn @ o.matrix_world
    bpy.context.view_layer.update()
    for o in [model] + cols:
        o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    model.data.calc_loop_triangles()
    tris = len(model.data.loop_triangles)
    bb = [model.matrix_world @ Vector(c) for c in model.bound_box]
    lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', export_format='GLB', export_apply=True,
                              export_cameras=False, export_lights=False, export_yup=True, export_animations=False)
    info = {'tris': tris, 'colliders': len(cols),
            'dcl_min': [round(-hi.x, 2), round(lo.z, 2), round(-hi.y, 2)],
            'dcl_max': [round(-lo.x, 2), round(hi.z, 2), round(-lo.y, 2)],
            'mounts': [(k, [round(c, 3) for c in p]) for k, p in MOUNTS]}
    if PREVIEW:
        render_preview(name, model, cols, lo, hi)
    return info

def render_preview(name, model, cols, lo, hi):
    for o in cols:
        o.hide_render = True
    sc = bpy.context.scene
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.08, 0.09, 0.12, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    COL.objects.link(sun)
    # after the turn the audience side is +Y
    sun.rotation_euler = (math.radians(-60), 0, math.radians(25))
    c = (lo + hi) / 2
    size = max((hi - lo).x, (hi - lo).z)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    COL.objects.link(cam)
    cam.data.lens = 35
    cam.location = c + Vector((-size * 0.45, size * 1.25, size * 0.12))
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (c - cam.location).to_track_quat('-Z', 'Y')
    sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = 1280, 900
    sc.render.filepath = f'{PREVIEW}/{name}.png'
    bpy.ops.render.render(write_still=True)

report = {}
for name, fn in MODELS.items():
    report[name] = build(name, fn)
os.remove(OUT + '/stage-palette.png')  # packed into each GLB
print('REPORT ' + json.dumps(report))
