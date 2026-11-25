"""Helpers for authoring Decentraland emotes on Avatar_File.blend (Blender 5.x)."""
import bpy, math
from mathutils import Vector, Quaternion

arm   = bpy.data.objects['Armature']
vl    = bpy.context.view_layer
scene = bpy.context.scene
BASE  = {}

# Custom props that must be captured, restored and keyed along with the bones.
PROPS = {
    'CTRL_Avatar_UpperBody': ['FK > IK Arm L', 'FK > IK Arm R',
                              'FK > IK Leg L', 'FK > IK Leg R',
                              'IsoRot Arm  FK L', 'IsoRot Arm  FK R'],
    'CTRL_Avatar_Head': ['Inherit Rotation'],
}

def capture_base():
    """Store every pose bone's basis transform + custom props, with Starting_Pose evaluated."""
    scene.frame_set(0)                      # evaluates the Starting_Pose action
    for pb in arm.pose.bones:
        BASE[pb.name] = (pb.location.copy(), pb.rotation_quaternion.copy(),
                         pb.rotation_euler.copy(), pb.scale.copy(),
                         {k: pb[k] for k in PROPS.get(pb.name, [])})

def reset_all():
    """Return every bone to the IDLE pose (not identity) — the baseline every keyframe builds on."""
    for pb in arm.pose.bones:
        loc, rq, re, sc, props = BASE[pb.name]
        pb.location = loc; pb.rotation_quaternion = rq
        pb.rotation_euler = re; pb.scale = sc
        for k, v in props.items():
            pb[k] = v
    vl.update()

def wpos(n):  return arm.matrix_world @ arm.pose.bones[n].head
def wtail(n): return arm.matrix_world @ arm.pose.bones[n].tail

def rl(n, axis, deg):
    """Rotate control bone `n` about one of its OWN local axes ('X'/'Y'/'Z' or a vector)."""
    if isinstance(axis, str):
        axis = {'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis]
    pb = arm.pose.bones[n]
    q = Quaternion(axis, math.radians(deg))
    if pb.rotation_mode == 'QUATERNION':
        pb.rotation_quaternion = pb.rotation_quaternion @ q
    else:
        pb.rotation_euler = (pb.rotation_euler.to_quaternion() @ q).to_euler(pb.rotation_mode)

def rw(n, axis, deg):
    """Rotate control bone `n` about a WORLD axis (Z up, avatar faces -Y, avatar's left is +X)."""
    if isinstance(axis, str):
        axis = {'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis]
    vl.update()
    pb = arm.pose.bones[n]
    M = (arm.matrix_world @ pb.matrix).to_3x3().normalized()
    rl(n, M.inverted() @ Vector(axis), deg)   # world axis -> this bone's local frame

def move(n, dx=0, dy=0, dz=0):
    """Translate control bone `n` by world METRES (dx: avatar left, dy: back, dz: up)."""
    vl.update()
    pb = arm.pose.bones[n]
    # pose_bone.location lives in the bone's REST frame (parent pose x rest), NOT in its rotated
    # frame: strip the bone's own basis, or a control that has been rotated (an IK hand, a yawed
    # COG) translates the wrong way. `rw()` is different — a post-multiplied rotation does act in
    # the rotated frame, so it keeps `pb.matrix` as is.
    M = (arm.matrix_world @ pb.matrix @ pb.matrix_basis.inverted()).to_3x3().normalized()
    pb.location += (M.inverted() @ Vector((dx, dy, dz))) * 100.0   # armature scale is 0.01

def setprop(n, key, value):
    arm.pose.bones[n][key] = value

def key_all(frame, deform=False):
    """Key every control bone (and its custom props); pass deform=True on the first/last frame."""
    vl.update()
    for pb in arm.pose.bones:
        if not pb.name.startswith('CTRL_') and not (deform and pb.bone.use_deform):
            continue
        pb.keyframe_insert('location', frame=frame)
        pb.keyframe_insert('rotation_quaternion' if pb.rotation_mode == 'QUATERNION'
                           else 'rotation_euler', frame=frame)
        pb.keyframe_insert('scale', frame=frame)
        for k in PROPS.get(pb.name, []):
            pb.keyframe_insert('["%s"]' % k, frame=frame)

def new_action(name):
    """Blender 4.4+/5 slotted actions. `Action.fcurves` no longer exists — curves live in
    act.layers[0].strips[0].channelbags[...]."""
    act = bpy.data.actions.new(name)
    slot = act.slots.new('OBJECT', 'Avatar_Animation')
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = act
    arm.animation_data.action_slot = slot
    act.use_fake_user = True
    return act


LEG_CTRL = ('CTRL_FK_Avatar_UpLeg', 'CTRL_FK_Avatar_Leg', 'CTRL_FK_Avatar_Foot', 'CTRL_FK_Avatar_ToeBase',
            'CTRL_IK_Foot', 'CTRL_IK_Foot_Roll', 'CTRL_IK_Foot_ToeTip', 'CTRL_IK_Avatar_ToeBase', 'CTRL_Avatar_Knee')

def mirror_side(src='L'):
    """Paste X-Flipped every CTRL_*.src onto the other side, then negate X and Z (rotation and
    location) on the pasted upper-body controls. Legs/feet are right straight from the paste."""
    dst = 'R' if src == 'L' else 'L'
    ub = arm.pose.bones['CTRL_Avatar_UpperBody']
    for limb in ('Arm', 'Leg'):
        ub['FK > IK %s %s' % (limb, dst)] = ub['FK > IK %s %s' % (limb, src)]
    vl.objects.active = arm
    if arm.mode != 'POSE':
        bpy.ops.object.mode_set(mode='POSE')
    vl.update()            # the flipped paste is computed from the EVALUATED pose — never paste un-updated
    for pb in arm.pose.bones:                                   # Blender 5: select on the pose bone
        pb.select = pb.name.startswith('CTRL_') and pb.name.endswith('.' + src)
    bpy.ops.pose.copy()
    bpy.ops.pose.paste(flipped=True, selected_mask=False)
    for pb in arm.pose.bones:
        if pb.name.startswith('CTRL_') and pb.name.endswith('.' + dst) and pb.name[:-2] not in LEG_CTRL:
            q, l = pb.rotation_quaternion, pb.location
            pb.rotation_quaternion = Quaternion((q.w, -q.x, q.y, -q.z))   # negate X and Z, keep Y
            pb.location = Vector((-l.x, l.y, -l.z))
    vl.update()


def auto_sign(bone, axis, metric, prep=None):
    """+1 if a positive rotation about `axis` increases `metric`, else -1."""
    reset_all()
    if prep: prep()                      # e.g. switch legs to FK first
    vl.update(); before = metric()
    rl(bone, axis, 15)
    vl.update(); after = metric()
    reset_all()
    return 1 if after > before else -1

def auto_sign_pm(pose_fn, metric, deg=50):
    """+1 if pose_fn(+deg) scores higher on `metric` than pose_fn(-deg). Compares a bend each way
    instead of before/after, so a joint that already sits bent in the idle cannot fool it."""
    reset_all(); pose_fn(deg);  vl.update(); plus  = metric()
    reset_all(); pose_fn(-deg); vl.update(); minus = metric()
    reset_all()
    return 1 if plus > minus else -1

def hand_frame(full, rig=None):
    """(fwd, palm, across) unit vectors of one hand in its CURRENT pose. palm = normal of the knuckle
    plane pointing out of the palm (to the thumb's side); across = index knuckle -> pinky knuckle."""
    rig = rig or arm
    W = lambda b: rig.matrix_world @ rig.pose.bones['Avatar_%sHand%s' % (full, b)].head
    h, i1, p1 = W(''), W('Index1'), W('Pinky1')
    fwd, across = ((i1 + p1) / 2 - h).normalized(), (p1 - i1).normalized()
    n = fwd.cross(across).normalized()
    return fwd, (n if (W('Thumb1') - i1).dot(n) > 0 else -n), across

FINGERS = ('Index', 'Middle', 'Ring', 'Pinky')
capture_base()                       # reset_all() needs the idle snapshot
S = {}
for s, full in (('L', 'Left'), ('R', 'Right')):
    # elbow flexion: does the hand move forward (-Y in world) ?
    S['elbow' + s] = auto_sign('CTRL_FK_Avatar_ForeArm.' + s, 'X',
                               lambda: -wpos('Avatar_%sHand' % full).y)
    reset_all(); _, n, _ = hand_frame(full)
    # finger curl = local Z: the tip must move to the PALM side. Not "closer to the wrist" -- a
    # sideways swing (local X) shortens that distance too, and that test passed on the wrong axis.
    S['curl' + s] = auto_sign_pm(
        lambda d: [rl('CTRL_Avatar_HandIndex%d.%s' % (k, s), 'Z', d) for k in (1, 2, 3)],
        lambda: wpos('Avatar_%sHandIndex4' % full).dot(n))
    # thumb curl = local Z on Thumb2/3, same metric
    S['thumbcurl' + s] = auto_sign_pm(
        lambda d: [rl('CTRL_Avatar_HandThumb%d.%s' % (k, s), 'Z', d) for k in (2, 3)],
        lambda: wpos('Avatar_%sHandThumb4' % full).dot(n), 35)
    # thumb across the palm = local X on Thumb1 (sign differs per side): tip toward the pinky knuckle
    S['thumbacross' + s] = auto_sign_pm(
        lambda d: rl('CTRL_Avatar_HandThumb1.' + s, 'X', d),
        lambda: -(wpos('Avatar_%sHandThumb4' % full) - wpos('Avatar_%sHandPinky1' % full)).length, 35)

# head down: the top of the head tips forward (-Y); spine forward: the neck moves forward (-Y)
S['headdown'] = auto_sign('CTRL_Avatar_Head', 'X', lambda: -wtail('Avatar_Head').y)
S['spinefwd'] = auto_sign('CTRL_FK_Avatar_Spine', 'X', lambda: -wpos('Avatar_Neck').y)

def elbow(s, deg): rl('CTRL_FK_Avatar_ForeArm.' + s, 'X', S['elbow' + s] * deg)

def fist(s, k=1.0):
    """Closed fist on side s; k scales it (0 = the idle hand). Values checked in hand close-ups."""
    for f in FINGERS:
        for j, deg in ((1, 60), (2, 70), (3, 45)):              # the middle joint bends most
            rl('CTRL_Avatar_Hand%s%d.%s' % (f, j, s), 'Z', S['curl' + s] * deg * k)
    rl('CTRL_Avatar_HandThumb1.' + s, 'X', S['thumbacross' + s] * 35 * k)
    for j, deg in ((2, 30), (3, 45)):
        rl('CTRL_Avatar_HandThumb%d.%s' % (j, s), 'Z', S['thumbcurl' + s] * deg * k)


def ik_hand(s, target, rot=(0, 0, 0), pole=None):
    """Hand control to a WORLD position (metres), then rotated about world axes (degrees)."""
    setprop('CTRL_Avatar_UpperBody', 'FK > IK Arm ' + s, 1.0)
    vl.update()
    ctrl = 'CTRL_IK_Avatar_Hand.' + s
    d = Vector(target) - wpos(ctrl)
    move(ctrl, dx=d.x, dy=d.y, dz=d.z)          # needs the REST-frame move() above
    # rot: (x, y, z) applied in X, Y, Z order, or an ordered list such as [('Z', -90), ('X', 45)]
    steps = rot if rot and isinstance(rot[0], (tuple, list)) else list(zip('XYZ', rot))
    for axis, deg in steps:
        if deg: rw(ctrl, axis, deg)
    if pole is not None:
        vl.update(); pc = 'CTRL_IK_Avatar_Elbow.' + s
        d = Vector(pole) - wpos(pc); move(pc, dx=d.x, dy=d.y, dz=d.z)


def solve_tip(s, target, finger='Index', passes=6, tol=0.01):
    """Move the IK hand until the fingertip reaches `target`; returns the remaining miss in metres."""
    full = 'Left' if s == 'L' else 'Right'
    tip = 'Avatar_%sHand%s4' % (full, finger)
    for _ in range(passes):
        vl.update()
        d = Vector(target) - wpos(tip)
        if d.length < 0.001:
            break
        move('CTRL_IK_Avatar_Hand.' + s, dx=d.x, dy=d.y, dz=d.z)
    vl.update()
    miss = (Vector(target) - wpos(tip)).length
    if miss > tol:
        print('WARN solve_tip %s: fingertip %.3f m short of the target (out of reach?)' % (s, miss))
    return miss


def in_area():
    """Violations of the animation area: root within ±1 m horizontally, every deform bone
    inside the 4 x 4 x 4 m Animation_Area_Reference box (X, Y in [-2, 2], Z in [0, 4])."""
    vl.update()
    bad = []
    h = wpos('Avatar_Hips')
    if abs(h.x) > 1.0 or abs(h.y) > 1.0:
        bad.append(('ROOT', tuple(round(v, 2) for v in h)))
    for pb in arm.pose.bones:
        if not pb.bone.use_deform:
            continue
        for p in (wpos(pb.name), wtail(pb.name)):
            if abs(p.x) > 2.0 or abs(p.y) > 2.0 or p.z < 0.0 or p.z > 4.0:
                bad.append((pb.name, tuple(round(v, 2) for v in p)))
    return bad

def report(tag):
    vl.update()
    r3 = lambda v: [round(x, 3) for x in v]
    print('POSE', tag,
          'head', r3(wpos('Avatar_Head')), 'handL', r3(wpos('Avatar_LeftHand')),
          'handR', r3(wpos('Avatar_RightHand')), 'toeL', r3(wpos('Avatar_LeftToeBase')),
          'area', in_area() or 'ok')
    # assertions worth making:
    #   toe world z >= 0                                  (feet above the floor)
    #   |hand - head| >= 0.3                              (limb not passing through the skull)
    #   |handL - handR| >= 0.10                           (hands not interpenetrating)
    #   in_area() == []                                   (root ±1 m, everything inside the 4 m box)


def setup_render():
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x = scene.render.resolution_y = 480
    scene.render.image_settings.file_format = 'PNG'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'SINGLE'
    scene.display.shading.single_color = (0.8, 0.7, 0.6)
    for o in bpy.data.objects:                       # hide reference geometry
        if o.name.startswith('ShapeB') or o.name in ('Animation_Area_Reference',
                                                     'Root_Animation_Area'):
            o.hide_render = True
    cam = bpy.data.objects.new('AuthorCam', bpy.data.cameras.new('AuthorCam'))
    scene.collection.objects.link(cam); scene.camera = cam
    return cam

def aim(cam, loc, target):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

def render(path, frame=None):
    if frame is not None:
        scene.frame_set(frame)                       # re-evaluates the action — see the RULE
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

VIEWS = {'front':   ((1.7, -2.3, 1.45), (0, -0.25, 0.85)),   # front three-quarter
         'frontal': ((0,  -2.6, 1.30),  (0, -0.20, 1.05)),
         'side':    ((2.9, -0.3, 1.15), (0, -0.25, 0.85)),
         'top':     ((0,  -0.35, 3.4),  (0, -0.30, 1.00))}


def finger_report(full, rig=None):
    """{finger: (fwd, palm, side)} in cm: fingertip minus knuckle, in the hand's current frame."""
    rig = rig or arm
    W = lambda b: rig.matrix_world @ rig.pose.bones['Avatar_%sHand%s' % (full, b)].head
    fwd, n, across = hand_frame(full, rig)
    return {f: tuple(round((W(f + '4') - W(f + '1')).dot(v) * 100, 1) for v in (fwd, n, across))
            for f in FINGERS + ('Thumb',)}


import os
def hand_closeups(full, out_dir, dist=0.55):
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.hide_render = o.name != 'ShapeB_Hands_BaseMesh'
    vl.update()
    fwd, n, across = hand_frame(full)
    c = wpos('Avatar_%sHandMiddle1' % full)
    scene.camera.data.lens = 85
    for name, d in (('back', -n), ('palm', n), ('thumbside', -across), ('tips', fwd)):
        aim(scene.camera, c + d * dist, c)
        scene.render.filepath = os.path.join(out_dir, '%s_%s.png' % (full, name))
        bpy.ops.render.render(write_still=True)
