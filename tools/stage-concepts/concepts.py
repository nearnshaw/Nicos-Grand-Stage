# Concept renders for the main stage redesign. Headless:
#   Blender -b -P tools/stage-concepts/concepts.py -- <A|B|C> <outdir> [width] [samples]
# Stage-centred coordinates: X across, Y depth (audience at -Y, platform front edge at Y 0), Z up.
# The screen (20.8 x 11.7 m, bottom 0.5 m above the 1 m deck) and the platform depth match the scene.
import bpy, sys, math
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
CONCEPT, OUT = argv[0], argv[1]
WIDTH = int(argv[2]) if len(argv) > 2 else 1600
SAMPLES = int(argv[3]) if len(argv) > 3 else 96

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COL = scene.collection

# ---------------------------------------------------------------- materials
def mat(name, color, metallic=0.0, rough=0.6, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m

WARM = (1.0, 0.62, 0.30)
STEEL = mat('steel', (0.025, 0.025, 0.028), 0.7, 0.45)
ALU = mat('alu', (0.42, 0.43, 0.45), 1.0, 0.38)
GALV = mat('galv', (0.30, 0.31, 0.32), 0.9, 0.5)
CAB = mat('cab', (0.018, 0.018, 0.02), 0.0, 0.75)
GRILLE = mat('grille', (0.07, 0.07, 0.075), 0.8, 0.5)
HORN = mat('horn', (0.006, 0.006, 0.006), 0.0, 0.4)
TOLEX = mat('tolex', (0.015, 0.014, 0.013), 0.0, 0.8)
CLOTH = mat('cloth', (0.085, 0.07, 0.048), 0.0, 0.95)
CONE = mat('cone', (0.045, 0.038, 0.028), 0.0, 0.95)
CREAM = mat('cream', (0.62, 0.55, 0.40), 0.0, 0.6)
BRASS = mat('brass', (0.55, 0.38, 0.14), 1.0, 0.35)
RUBBER = mat('rubber', (0.03, 0.03, 0.032), 0.0, 0.85)
GROUND = mat('ground', (0.035, 0.033, 0.033), 0.0, 0.8)
RUST = mat('scrim', (0.16, 0.05, 0.035), 0.0, 0.9)
CHAR = mat('charcoal', (0.05, 0.05, 0.055), 0.0, 0.9)
PERSON = mat('person', (0.10, 0.11, 0.13), 0.0, 0.8)
PLAYER = mat('player', (0.45, 0.30, 0.20), 0.0, 0.7)
LENS = mat('lens', (1, 1, 1), 0, 0.3, WARM, 30)
LENS_DIM = mat('lensdim', (1, 1, 1), 0, 0.3, WARM, 8)
STRIP = mat('strip', (1, 1, 1), 0, 0.3, WARM, 5)
BULB = mat('bulb', (1, 1, 1), 0, 0.3, (1.0, 0.7, 0.38), 40)
VALVE = mat('valve', (1, 1, 1), 0, 0.3, (1.0, 0.38, 0.08), 12)

def wood_mat():
    m = mat('wood', (0.2, 0.11, 0.05), 0.0, 0.6)
    nt = m.node_tree
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2)
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.inputs['Color1'].default_value = (0.20, 0.105, 0.045, 1)
    br.inputs['Color2'].default_value = (0.13, 0.07, 0.032, 1)
    br.inputs['Mortar'].default_value = (0.01, 0.006, 0.004, 1)
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Mortar Size'].default_value = 0.012
    br.inputs['Brick Width'].default_value = 3.2
    br.inputs['Row Height'].default_value = 0.22
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
    return m
WOOD = wood_mat()

def screen_mat():
    m = bpy.data.materials.new('screen')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    em = nt.nodes.new('ShaderNodeEmission')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 1.5
    mr.inputs['From Max'].default_value = 13.2
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.22
    noise.inputs['Detail'].default_value = 3
    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'ADD'
    sub = nt.nodes.new('ShaderNodeMath')
    sub.operation = 'SUBTRACT'
    sub.inputs[1].default_value = 0.25
    scl = nt.nodes.new('ShaderNodeMath')
    scl.operation = 'MULTIPLY'
    scl.inputs[1].default_value = 0.5
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.55, 0.22, 0.06, 1)
    e[1].position, e[1].color = 1.0, (0.012, 0.018, 0.05, 1)
    for pos, c in ((0.3, (0.42, 0.10, 0.07, 1)), (0.62, (0.09, 0.05, 0.11, 1))):
        el = e.new(pos)
        el.color = c
    L = nt.links.new
    L(geo.outputs['Position'], sep.inputs[0])
    L(sep.outputs['Z'], mr.inputs['Value'])
    L(geo.outputs['Position'], noise.inputs['Vector'])
    L(noise.outputs[0], sub.inputs[0])
    L(sub.outputs[0], scl.inputs[0])
    L(mr.outputs[0], add.inputs[0])
    L(scl.outputs[0], add.inputs[1])
    L(add.outputs[0], ramp.inputs['Fac'])
    L(ramp.outputs['Color'], em.inputs['Color'])
    em.inputs['Strength'].default_value = 1.6
    L(em.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    return m
SCREEN = screen_mat()

# ---------------------------------------------------------------- primitives
PARENT = None
_mesh = {}

def _obj(kind, m):
    key = (kind, m.name)
    if key not in _mesh:
        import bmesh
        bm = bmesh.new()
        if kind == 'box':
            bmesh.ops.create_cube(bm, size=1)
        elif kind == 'cyl':
            bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=1, radius2=1, depth=1)
        elif kind == 'disc':
            bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=1, radius2=1, depth=1)
        elif kind == 'sph':
            bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1)
        me = bpy.data.meshes.new(kind + m.name)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        if kind != 'box':
            for p in me.polygons:
                p.use_smooth = True
        _mesh[key] = me
    o = bpy.data.objects.new(kind, _mesh[key])
    COL.objects.link(o)
    o.parent = PARENT
    return o

def box(size, loc, m, rot=(0, 0, 0)):
    o = _obj('box', m)
    o.scale = size
    o.location = loc
    o.rotation_euler = rot
    return o

def tube(p0, p1, r, m, kind='cyl'):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    o = _obj(kind, m)
    o.scale = (r, r, d.length)
    o.location = (p0 + p1) / 2
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return o

def sphere(loc, r, m):
    o = _obj('sph', m)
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

def truss(p0, p1, w=0.5, m=ALU, rc=0.035, rd=0.02):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    u = d.normalized()
    a = Vector((1, 0, 0)) if abs(u.z) > 0.9 else u.cross(Vector((0, 0, 1))).normalized()
    b = u.cross(a).normalized()
    cs = [a * sx * w / 2 + b * sy * w / 2 for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    for c in cs:
        tube(p0 + c, p1 + c, rc, m)
    n = max(1, round(d.length / w))
    seg = d.length / n
    for i in range(4):
        c0, c1 = cs[i], cs[(i + 1) % 4]
        for k in range(n + 1):
            tube(p0 + c0 + u * seg * k, p0 + c1 + u * seg * k, rd, m)
        for k in range(n):
            s, e = (c0, c1) if k % 2 == 0 else (c1, c0)
            tube(p0 + s + u * seg * k, p0 + e + u * seg * (k + 1), rd, m)

def scaffold(x0, x1, y0, y1, h, bay=2.0, lift=2.0, m=GALV, r=0.035):
    nx = max(1, round((x1 - x0) / bay))
    xs = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    nz = round(h / lift)
    for x in xs:
        for y in (y0, y1):
            tube((x, y, 0), (x, y, h), r, m)
    for k in range(1, nz + 1):
        z = k * lift
        for y in (y0, y1):
            tube((x0, y, z), (x1, y, z), r, m)
        for x in xs:
            tube((x, y0, z), (x, y1, z), r, m)
    for k in range(nz):
        for i in range(nx):
            if (i + k) % 2 == 0:
                tube((xs[i], y1, k * lift), (xs[i + 1], y1, (k + 1) * lift), r * 0.8, m)
        for x in (x0, x1):
            ya, yb = (y0, y1) if k % 2 == 0 else (y1, y0)
            tube((x, ya, k * lift), (x, yb, (k + 1) * lift), r * 0.8, m)

def fixture(pos, target, power=0, lens=LENS, size=1.0, spot=38):
    pos, target = Vector(pos), Vector(target)
    d = (target - pos).normalized()
    tube(pos - d * 0.25 * size, pos + d * 0.25 * size, 0.17 * size, STEEL)
    tube(pos + d * 0.25 * size, pos + d * 0.27 * size, 0.15 * size, lens, 'disc')
    tube(pos, pos + Vector((0, 0, 0.35 * size)), 0.03 * size, STEEL)
    if power:
        l = bpy.data.lights.new('spot', 'SPOT')
        l.energy = power
        l.color = WARM
        l.spot_size = math.radians(spot)
        l.spot_blend = 0.6
        l.shadow_soft_size = 0.15
        o = bpy.data.objects.new('spot', l)
        COL.objects.link(o)
        o.parent = PARENT
        o.location = pos + d * 0.35 * size
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = d.to_track_quat('-Z', 'Y')

def blinder(pos, size=1.0):
    # 2 x 2 audience blinder facing the crowd
    x, y, z = pos
    box((0.9 * size, 0.3 * size, 0.9 * size), pos, STEEL)
    for dx in (-0.21, 0.21):
        for dz in (-0.21, 0.21):
            tube((x + dx * size, y - 0.15 * size, z + dz * size), (x + dx * size, y - 0.17 * size, z + dz * size),
                 0.17 * size, LENS_DIM, 'disc')

# ---------------------------------------------------------------- audio gear (front faces -Y)
def pa_cab(w, h, d):
    box((w, d, h), (0, 0, 0), CAB)
    box((w * 0.9, 0.03, h * 0.8), (0, -d / 2 - 0.01, 0), GRILLE)
    for s in (-1, 1):
        box((0.04, d * 0.7, h * 0.92), (s * (w / 2 + 0.02), 0, 0), ALU)

def line_array(top, n, w=2.0, h=0.55, d=0.8, a0=2.0, step=2.6):
    p = Vector(top)
    box((w * 0.9, d * 1.1, 0.14), p + Vector((0, 0, 0.07)), STEEL)  # flying frame
    for i in range(n):
        ang = math.radians(a0 + step * i)
        down = Vector((0, math.sin(ang), -math.cos(ang)))
        c = p + down * h / 2
        with within(group(c, (ang, 0, 0))):
            pa_cab(w, h * 0.96, d)
        p = p + down * h
    return p

def sub(w, h, d, loc):
    with within(group(loc)):
        box((w, d, h), (0, 0, h / 2), CAB)
        box((w * 0.9, 0.04, h * 0.86), (0, -d / 2 - 0.01, h / 2), GRILLE)

def horn_cab(w, h, d, loc):
    with within(group(loc)):
        box((w, d, h), (0, 0, h / 2), CAB)
        box((w * 0.86, 0.05, h * 0.36), (0, -d / 2 - 0.005, h * 0.74), HORN)
        box((w * 0.9, 0.02, h * 0.42), (0, -d / 2 - 0.02, h * 0.74), ALU)
        box((w * 0.82, 0.04, h * 0.34), (0, -d / 2 - 0.03, h * 0.74), HORN)
        box((w * 0.9, 0.04, h * 0.44), (0, -d / 2 - 0.01, h * 0.26), GRILLE)

def amp_cab(w, h, d, loc, cones=False):
    with within(group(loc)):
        box((w, d, h), (0, 0, h / 2), TOLEX)
        gw, gh = w * 0.88, h * 0.86
        t = w * 0.012
        box((gw, t, gh), (0, -d / 2 - t / 2, h / 2), CLOTH)
        for s in (-1, 1):  # cream piping around the grille
            box((gw, t * 2, t * 1.5), (0, -d / 2 - t, h / 2 + s * gh / 2), CREAM)
            box((t * 1.5, t * 2, gh), (s * gw / 2, -d / 2 - t, h / 2), CREAM)
        if cones:
            for sx in (-1, 1):
                for sz in (-1, 1):
                    c = Vector((sx * gw * 0.24, -d / 2 - t, h / 2 + sz * gh * 0.24))
                    tube(c, c + Vector((0, -t * 0.4, 0)), min(gw, gh) * 0.2, CONE, 'disc')
                    tube(c, c + Vector((0, -t * 0.6, 0)), min(gw, gh) * 0.07, TOLEX, 'disc')
        for sx in (-1, 1):  # corner protectors
            for sz in (0, 1):
                box((w * 0.07, d * 1.02, w * 0.07), (sx * w * 0.47, 0, sz * h + (0.035 * w if sz == 0 else -0.035 * w)), STEEL)

def amp_head(w, h, d, loc, glow=False):
    with within(group(loc)):
        box((w, d, h), (0, 0, h / 2), TOLEX)
        t = w * 0.012
        box((w * 0.9, t, h * 0.3), (0, -d / 2 - t / 2, h * 0.28), BRASS)
        box((w * 0.9, t, h * 0.34), (0, -d / 2 - t / 2, h * 0.7), CLOTH)
        box((w * 0.9, t * 2, t * 1.5), (0, -d / 2 - t, h * 0.49), CREAM)
        n = 8
        for i in range(n):
            x = -w * 0.36 + w * 0.6 * i / (n - 1)
            tube((x, -d / 2 - t, h * 0.28), (x, -d / 2 - t * 4, h * 0.28), h * 0.055, TOLEX)
        sphere((w * 0.4, -d / 2 - t * 2, h * 0.28), h * 0.04, VALVE)
        if glow:
            for i in range(4):
                x = -w * 0.2 + w * 0.4 * i / 3
                tube((x, -d / 2 - t * 1.2, h * 0.6), (x, -d / 2 - t * 1.2, h * 0.8), h * 0.05, VALVE)

def full_stack(loc, s=1.0, cones=False, glow=False):
    x, y, z = loc
    amp_cab(0.77 * s, 0.75 * s, 0.36 * s, (x, y, z), cones)
    amp_cab(0.77 * s, 0.75 * s, 0.36 * s, (x, y, z + 0.75 * s), cones)
    amp_head(0.74 * s, 0.3 * s, 0.24 * s, (x, y, z + 1.5 * s), glow)

def combo(loc, s=1.0):
    x, y, z = loc
    amp_cab(0.68 * s, 0.5 * s, 0.28 * s, (x, y, z))
    box((0.6 * s, 0.01, 0.07 * s), (x, y - 0.14 * s - 0.008, z + 0.455 * s), BRASS)

def wedge(loc):
    with within(group(loc, (math.radians(-35), 0, 0))):
        box((0.6, 0.45, 0.35), (0, 0, 0.2), CAB)
        box((0.54, 0.02, 0.3), (0, 0.235, 0.2), GRILLE)

def person(loc, m=PERSON, h=1.75):
    x, y, z = loc
    tube((x, y, z), (x, y, z + h * 0.82), 0.2, m)
    sphere((x, y, z + h * 0.82), 0.2, m)
    sphere((x, y, z + h * 0.93), 0.13, m)

# ---------------------------------------------------------------- shared pieces
def screen(frame_m=STEEL):
    box((20.8, 0.05, 11.7), (0, 5.6, 7.35), SCREEN)
    box((21.3, 0.3, 12.2), (0, 5.8, 7.35), frame_m)

def crowd():
    import random
    random.seed(4)
    for i in range(26):
        person((random.uniform(-14, 14), random.uniform(-16, -4), 0))
    person((-0.6, 2.2, 1.0), PLAYER)

def ground():
    box((120, 120, 0.2), (0, 0, -0.1), GROUND)

# ================================================================ A  Festival rig
def concept_a():
    PW = 30.0
    box((PW, 6, 0.9), (0, 3, 0.45), STEEL)
    box((PW + 0.1, 6.1, 0.1), (0, 3, 0.95), WOOD)
    box((PW, 0.03, 0.05), (0, -0.07, 0.86), STRIP)
    for i, (h, y) in enumerate(((0.25, -1.2), (0.5, -0.8), (0.75, -0.4))):
        box((5, 0.4, h), (0, y, h / 2), STEEL)
        box((5.04, 0.42, 0.04), (0, y, h), WOOD)
    screen()
    # ground-support roof: four towers and a rectangle of truss
    TX, TZ, YF, YB = PW / 2 + 0.6, 17.0, -0.4, 6.2
    for sx in (-1, 1):
        for y in (YF, YB):
            truss((sx * TX, y, 0), (sx * TX, y, TZ + 0.6), 0.7)
            box((1.3, 1.3, 0.12), (sx * TX, y, 0.06), STEEL)
        truss((sx * TX, YF, TZ), (sx * TX, YB, TZ), 0.6)
    for y in (YF, YB):
        truss((-TX, y, TZ), (TX, y, TZ), 0.6)
    truss((-TX, 2.9, TZ), (TX, 2.9, TZ), 0.6)
    n = 12
    for i in range(n):
        x = -13 + 26 * i / (n - 1)
        fixture((x, YF, TZ - 0.75), (x * 0.55, 3.0, 1.0), power=42000 if i % 3 == 1 else 0)
    for i in range(8):
        x = -12 + 24 * i / 7
        fixture((x, 2.9, TZ - 0.75), (x * 0.8, 2.5, 1.0), lens=LENS_DIM)
    # PA wings: mast, cantilever, flown line array, sub stack, tower lights
    for sx in (-1, 1):
        with within(group((sx * 20.0, 0.8, 0), (0, 0, math.radians(-12 * sx)))):
            truss((0, 0, 0), (0, 0, 19.0), 1.2, rc=0.05, rd=0.028)
            box((2.4, 2.4, 0.15), (0, 0, 0.075), STEEL)
            for a in range(4):
                ang = math.pi / 4 + a * math.pi / 2
                tube((math.cos(ang) * 0.6, math.sin(ang) * 0.6, 5.0), (math.cos(ang) * 3.0, math.sin(ang) * 3.0, 0), 0.05, ALU)
            truss((0, 0.9, 18.4), (0, -3.2, 18.4), 0.6)
            tube((0, 0, 19.0), (0, -3.0, 18.7), 0.03, STEEL)
            line_array((0, -2.6, 18.0), 12)
            for r in range(2):
                for c in range(3):
                    sub(1.4, 1.1, 1.3, ((c - 1) * 1.45, -2.4, r * 1.12))
            for z in (7.0, 10.0, 13.0):
                fixture((-sx * 0.9, -0.3, z), (-sx * 12, 2, 1.0), power=30000 if z == 10.0 else 0)
            blinder((0, -0.75, 15.5))
    # backline on the wings, clear of the screen
    for sx in (-1, 1):
        for i in range(4):
            full_stack((sx * (11.4 + i * 0.85), 4.6, 1.0), 1.0, cones=False)
        combo((sx * 10.2, 4.4, 1.0))
    for x in (-3, 0.8, 4):
        wedge((x, 0.7, 1.0))

# ================================================================ B  Scaffold and wall of sound
def concept_b():
    box((24, 5.6, 0.75), (0, 3.2, 0.375), CHAR)
    box((24.2, 6.2, 0.12), (0, 3, 0.94), WOOD)
    for i in range(13):  # scaffold understructure showing at the front
        x = -12 + 2 * i
        tube((x, 0.05, 0), (x, 0.05, 0.9), 0.035, GALV)
        if i < 12:
            tube((x, 0.05, 0.05 if i % 2 else 0.85), (x + 2, 0.05, 0.85 if i % 2 else 0.05), 0.025, GALV)
    tube((-12, 0.05, 0.85), (12, 0.05, 0.85), 0.035, GALV)
    # road cases as steps
    for (w, d, h, y) in ((2.4, 0.7, 0.33, -1.1), (2.4, 0.7, 0.66, -0.4)):
        box((w, d, h), (0, y, h / 2), CHAR)
        for s in (-1, 1):
            box((0.04, d + 0.02, h + 0.02), (s * w / 2, y, h / 2), ALU)
        box((w + 0.02, d + 0.02, 0.03), (0, y, h), ALU)
    screen()
    H = 20.0
    for sx in (-1, 1):
        with within(group((sx * 15.7, 0, 0), (0, 0, math.radians(-8 * sx)))):
            scaffold(-3, 3, 0.4, 3.4, H)
            # ground-stacked wall of sound inside the scaffold face
            for r in range(3):
                for c in range(3):
                    sub(1.9, 1.5, 1.6, ((c - 1) * 1.95, 0.9, r * 1.52))
            for r in range(4):
                for c in range(3):
                    horn_cab(1.9, 1.5, 1.3, ((c - 1) * 1.95, 0.9, 4.56 + r * 1.52))
            box((6.0, 0.04, 0.12), (0, 0.05, 4.5), GALV)
            # scrims on the upper bays
            box((5.9, 0.03, 5.6), (0, 0.38, 14.9), RUST)
            box((0.03, 2.9, 5.6), (sx * 3.0, 1.9, 14.9), CHAR)
            box((6.3, 3.3, 0.08), (0, 1.9, H + 0.04), CHAR)
            # lights clamped to the scaffold
            for i in range(5):
                x = -2.4 + 1.2 * i
                fixture((x, 0.25, H - 0.5), (-sx * (8 + x), 3, 1.0), power=36000 if i == 2 else 0)
            for z in (11.2, 13.5, 16.0, 18.2):
                fixture((-sx * 3.2, 0.2, z), (-sx * 13, 3, 1.0), power=26000 if z == 13.5 else 0, lens=LENS_DIM)
            blinder((0, 0.2, 12.0), 1.2)
    # truss over the screen between the scaffolds
    truss((-12.8, 4.9, 14.6), (12.8, 4.9, 14.6), 0.6)
    for i in range(10):
        x = -10.8 + 21.6 * i / 9
        fixture((x, 4.9, 13.85), (x * 0.6, 2.2, 1.0), power=30000 if i in (2, 7) else 0)
    # festoon bulbs swagged across the top
    for (ya, za, sag) in ((1.0, H, 3.2), (2.6, H, 4.6)):
        pts = []
        for i in range(41):
            t = i / 40
            pts.append(Vector((-13.0 + 26.0 * t, ya, za - sag * 4 * t * (1 - t))))
        for i in range(40):
            tube(pts[i], pts[i + 1], 0.012, STEEL)
            sphere(pts[i] + Vector((0, 0, -0.12)), 0.075, BULB)
    # wall of stacks along the back, low enough to leave the screen clear in the middle
    for sx in (-1, 1):
        for i in range(6):
            full_stack((sx * (6.6 + i * 0.84), 4.8, 1.0), 1.0)
    for x in (-3, 0.8, 4):
        wedge((x, 0.9, 1.0))

# ================================================================ C  Giant backline
def concept_c():
    PW = 24.0
    box((PW, 6, 1.0), (0, 3, 0.5), TOLEX)
    box((PW - 0.2, 5.8, 0.02), (0, 3, 1.01), RUBBER)
    e = 0.09  # road-case edging
    for z in (e / 2, 1.0 - e / 2):
        box((PW + 0.04, e, e), (0, -0.01, z), ALU)
        for s in (-1, 1):
            box((e, 6.04, e), (s * PW / 2, 3, z), ALU)
    for i in range(9):
        x = -PW / 2 + PW * i / 8
        box((e, e, 1.0), (x, -0.01, 0.5), ALU)
        if i < 8:
            box((0.3, 0.03, 0.22), (x + PW / 16, -0.02, 0.55), ALU)
            box((0.18, 0.04, 0.1), (x + PW / 16, -0.03, 0.55), STEEL)
    for i, (h, y) in enumerate(((0.33, -1.0), (0.66, -0.5))):
        box((4, 0.5, h), (0, y, h / 2), TOLEX)
        box((4.04, 0.54, 0.04), (0, y, h), ALU)
    # the screen sits in an amp-cabinet frame
    box((20.8, 0.05, 11.7), (0, 5.6, 7.35), SCREEN)
    box((22.2, 0.7, 13.1), (0, 6.0, 7.35), TOLEX)
    for s in (-1, 1):
        box((21.1, 0.08, 0.08), (0, 5.62, 7.35 + s * 5.93), CREAM)
        box((0.08, 0.08, 11.94), (s * 10.48, 5.62, 7.35), CREAM)
        for sz in (-1, 1):
            box((0.7, 0.74, 0.7), (s * 10.8, 6.0, 7.35 + sz * 6.25), BRASS)
    # giant stacks: two 4x12 cabinets and a head, with a lighting and PA mast behind
    S = 6.0
    for sx in (-1, 1):
        with within(group((sx * 15.6, 2.6, 0), (0, 0, math.radians(-14 * sx)))):
            full_stack((0, 0, 0), S, cones=True, glow=True)
            truss((0, 1.7, 0), (0, 1.7, 21.0), 0.9, rc=0.05, rd=0.028)
            box((1.8, 1.8, 0.15), (0, 1.7, 0.075), STEEL)
            truss((0, 2.3, 20.2), (0, -2.6, 20.2), 0.6)
            line_array((0, -2.1, 19.8), 9, w=2.2)
            truss((-2.6, 1.7, 17.6), (2.6, 1.7, 17.6), 0.5)
            for i in range(5):
                x = -2.2 + 1.1 * i
                fixture((x, 1.4, 16.95), (-sx * (9 + x), 1, 1.0), power=40000 if i == 2 else 0)
            # warm wash on the grille from a bar at the base
            for x in (-1.6, 0, 1.6):
                fixture((x, -2.6, 0.3), (x, -1.2, 6.0), power=900, lens=LENS_DIM, size=0.8, spot=70)
    # bar over the screen
    truss((-11.4, 5.2, 14.6), (11.4, 5.2, 14.6), 0.5)
    for sx in (-1, 1):
        truss((sx * 11.4, 5.2, 0), (sx * 11.4, 5.2, 14.85), 0.5)
    for i in range(10):
        x = -10 + 20 * i / 9
        fixture((x, 5.2, 13.95), (x * 0.6, 2.2, 1.0), power=30000 if i in (2, 7) else 0)
    # normal-size backline, low and to the sides
    for sx in (-1, 1):
        full_stack((sx * 9.2, 4.7, 1.0))
        full_stack((sx * 10.1, 4.7, 1.0))
        combo((sx * 7.9, 4.6, 1.0), 1.2)
    for x in (-3, 0.8, 4):
        wedge((x, 0.9, 1.0))

# ---------------------------------------------------------------- build, light, render
ground()
crowd()
{'A': concept_a, 'B': concept_b, 'C': concept_c}[CONCEPT]()

world = bpy.data.worlds.new('dusk')
scene.world = world
world.use_nodes = True
nt = world.node_tree
bg = nt.nodes['Background']
geo = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
ramp = nt.nodes.new('ShaderNodeValToRGB')
el = ramp.color_ramp.elements
el[0].position, el[0].color = 0.0, (0.16, 0.07, 0.035, 1)
el[1].position, el[1].color = 0.5, (0.006, 0.01, 0.028, 1)
m = el.new(0.12)
m.color = (0.05, 0.035, 0.05, 1)
nt.links.new(geo.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = 1.0

sun = bpy.data.lights.new('fill', 'SUN')
sun.energy = 0.9
sun.color = (0.75, 0.82, 1.0)
sun.angle = math.radians(25)
so = bpy.data.objects.new('fill', sun)
COL.objects.link(so)
so.rotation_euler = Euler((math.radians(62), 0, math.radians(-28)))

# light haze so the beams read
hz = bpy.data.materials.new('haze')
hz.use_nodes = True
hnt = hz.node_tree
hnt.nodes.remove(hnt.nodes['Principled BSDF'])
vs = hnt.nodes.new('ShaderNodeVolumeScatter')
vs.inputs['Density'].default_value = 0.0035
vs.inputs['Anisotropy'].default_value = 0.4
hnt.links.new(vs.outputs[0], hnt.nodes['Material Output'].inputs['Volume'])
PARENT = None
box((70, 50, 26), (0, 0, 13), hz)

scene.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = 'GPU'
except Exception as ex:
    print('GPU setup failed', ex)
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.volume_bounces = 0
scene.cycles.max_bounces = 4
scene.render.resolution_x = WIDTH
scene.render.resolution_y = int(WIDTH * 9 / 16)
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass

VIEWS = {
    'hero': ((-11, -36, 3.2), (0.5, 3, 9.6), 22),
    'side': ((5.5, -15, 2.6), (-14.5, 2.5, 7.6), 22),
}
cam = bpy.data.cameras.new('cam')
co = bpy.data.objects.new('cam', cam)
COL.objects.link(co)
scene.camera = co
only = argv[4].split(',') if len(argv) > 4 else list(VIEWS)
for name in only:
    pos, tgt, lens = VIEWS[name]
    cam.lens = lens
    co.location = pos
    co.rotation_mode = 'QUATERNION'
    co.rotation_quaternion = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y')
    scene.render.filepath = f'{OUT}/concept-{CONCEPT}-{name}.png'
    bpy.ops.render.render(write_still=True)
    print('WROTE', scene.render.filepath)
