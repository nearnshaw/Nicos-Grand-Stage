"""Guitar-playing emotes for the Decentraland avatar, matched to the guitar wearables.
blender -b Avatar_File.blend -P build_guitar.py -- <stage> <guitar.glb> <out_dir> [clip ...]
stage: pose  -> key + render a few frames of each clip (contact sheets)
       all   -> key every clip, save guitar_emotes.blend, export one *_emote.glb per clip

The wearable guitar is rigid on Avatar_Spine1, so its position follows that bone. Both hands
use the arm IK and are solved every keyframe onto points of the guitar (fretboard / strings).
"""
import bpy, sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from dclrig import *
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index("--") + 1:]
STAGE, GUITAR, OUT = argv[0], argv[1], argv[2]
ONLY = argv[3:]
scene.render.fps = 30

# ---------------- guitar frame, in the wearable's bind pose (world metres) ----------------
TH, YAW, ROLL = math.radians(30), math.radians(10), math.radians(15)
A = Vector((math.cos(TH), 0, math.sin(TH))); Nn = Vector((0, -1, 0))
Rz = Matrix.Rotation(-YAW, 3, "Z"); A = Rz @ A; Nn = Rz @ Nn
N1 = Matrix.Rotation(-ROLL, 3, A) @ Nn
if N1.z < 0: N1 = Matrix.Rotation(ROLL, 3, A) @ Nn
Nn = N1                                   # fretboard normal (out of the strings, towards the audience / up)
UP = A.cross(Nn)
if UP.z < 0: UP = -UP                     # across the strings, towards the bass side (up)
SCALE_LEN = 0.694; K = SCALE_LEN / 0.631      # clip distances were tuned on a 0.631 m scale length
BRIDGE = Vector((-0.12, -0.242, 1.00)); NUT = BRIDGE + A * SCALE_LEN
SP1 = arm.pose.bones["Avatar_Spine1"]
REST_INV = (arm.matrix_world @ SP1.bone.matrix_local).inverted()


def G():
    """Current transform of the guitar (bind world -> posed world)."""
    vl.update(); return (arm.matrix_world @ SP1.matrix) @ REST_INV


def fret_point(d, across=0.0, lift=0.0):      # d metres from the nut towards the body
    return NUT - A * d * K + UP * across * K + Nn * lift


def string_point(d, across=0.0, lift=0.0):    # d metres from the bridge towards the neck
    return BRIDGE + A * d * K + UP * across * K + Nn * lift


# ---------------- hands ----------------
FULL = {"L": "Left", "R": "Right"}


def knuckles(s):
    f = FULL[s]; return (wpos("Avatar_%sHandIndex1" % f) + wpos("Avatar_%sHandPinky1" % f)) / 2


def orient_hand(s, fwd, palm, passes=3):
    """Turn the IK hand so wrist->knuckles points along `fwd` and the palm faces `palm` (world)."""
    ctrl = "CTRL_IK_Avatar_Hand." + s
    fwd = fwd.normalized(); palm = (palm - fwd * palm.dot(fwd)).normalized()
    Md = Matrix((fwd, palm, fwd.cross(palm))).transposed()
    for _ in range(passes):
        vl.update(); f, p, _a = hand_frame(FULL[s])
        p = (p - f * p.dot(f)).normalized()
        Mc = Matrix((f, p, f.cross(p))).transposed()
        ax, ang = (Md @ Mc.inverted()).to_quaternion().to_axis_angle()
        if abs(ang) < 1e-3: break
        rw(ctrl, ax, math.degrees(ang))


def place_hand(s, target, fwd, palm, pole=None):
    """IK hand: orientation from fwd/palm, then the knuckle line onto `target`. Returns the miss (m)."""
    setprop("CTRL_Avatar_UpperBody", "FK > IK Arm " + s, 1.0)
    ctrl = "CTRL_IK_Avatar_Hand." + s
    if pole is not None:
        vl.update(); pc = "CTRL_IK_Avatar_Elbow." + s
        d = Vector(pole) - wpos(pc); move(pc, dx=d.x, dy=d.y, dz=d.z)
    for _ in range(3):
        vl.update(); d = Vector(target) - knuckles(s); move(ctrl, dx=d.x, dy=d.y, dz=d.z)
        orient_hand(s, fwd, palm, passes=2)
    for _ in range(4):
        vl.update(); d = Vector(target) - knuckles(s)
        if d.length < 0.001: break
        move(ctrl, dx=d.x, dy=d.y, dz=d.z)
    vl.update(); return (Vector(target) - knuckles(s)).length


def curl(s, finger, a1, a2, a3):
    for j, deg in ((1, a1), (2, a2), (3, a3)):
        rl("CTRL_Avatar_Hand%s%d.%s" % (finger, j, s), "Z", S["curl" + s] * deg)


def thumb(s, across, c2, c3):
    rl("CTRL_Avatar_HandThumb1." + s, "X", S["thumbacross" + s] * across)
    rl("CTRL_Avatar_HandThumb2." + s, "Z", S["thumbcurl" + s] * c2)
    rl("CTRL_Avatar_HandThumb3." + s, "Z", S["thumbcurl" + s] * c3)


# ---------------- one full-body pose from parameters ----------------
DEF = dict(stance=0.04, r_fwd=0.0, sway=0.0, shift=0.0, crouch=0.02, lean=4.0, twist=0.0, side=0.0,
           head=6.0, head_turn=12.0, head_tilt=0.0,
           fret=0.08, fret_across=0.0, fret_lift=0.0, wiggle=0.0,          # left hand
           pick=0.10, strum=0.0, pick_lift=0.0, tap=None, tap_lift=0.0,    # right hand
           shoulder_l=0.0, shoulder_r=0.0)
MISS = {}


def pose(tag=None, **kw):
    p = dict(DEF); p.update(kw)
    reset_all()
    # legs stay IK: spread the feet, drop the centre of gravity, the knees bend by themselves
    move("CTRL_IK_Foot.L", dx=p["stance"]); move("CTRL_IK_Foot.R", dx=-p["stance"], dy=-p["r_fwd"])
    move("CTRL_Avatar_UpperBody", dx=p["sway"], dy=p["shift"], dz=-p["crouch"])
    for b, k in (("CTRL_FK_Avatar_Spine", 0.5), ("CTRL_FK_Avatar_Spine1", 0.3), ("CTRL_FK_Avatar_Spine2", 0.2)):
        rl(b, "X", S["spinefwd"] * p["lean"] * k)
    rl("CTRL_FK_Avatar_Spine", "Y", p["twist"]); rl("CTRL_FK_Avatar_Spine", "Z", p["side"])
    rl("CTRL_Avatar_Head", "X", S["headdown"] * p["head"]); rl("CTRL_Avatar_Head", "Y", p["head_turn"]); rl("CTRL_Avatar_Head", "Z", p["head_tilt"])
    rl("CTRL_Avatar_Shoulder.L", "Z", -p["shoulder_l"]); rl("CTRL_Avatar_Shoulder.R", "Z", -p["shoulder_r"])
    g = G(); R3 = g.to_3x3(); a, n, up = R3 @ A, R3 @ Nn, R3 @ UP
    # --- fretting hand: comes from under the neck, fingers curl up and over onto the fretboard
    fp = g @ fret_point(p["fret"], p["fret_across"], 0.0)
    mL = place_hand("L", fp - up * 0.050 + n * (0.022 + p["fret_lift"]), fwd=n * 0.85 + up * 0.35 + a * 0.15, palm=up - n * 0.3,
                    pole=g @ Vector((0.50, 0.05, 0.95)))
    w = p["wiggle"]
    for i, f in enumerate(FINGERS):
        k = math.sin(w + i * 1.7) * 12 if w else 0.0
        curl("L", f, 52 + k, 62 + k * 0.6, 38)
    thumb("L", 10, 15, 10)
    # --- picking hand
    if p["tap"] is None:
        sp = g @ string_point(p["pick"], p["strum"], 0.0)
        mR = place_hand("R", sp + n * (0.040 + p["pick_lift"]), fwd=a * 0.55 - up * 0.75 - n * 0.05, palm=-n + a * 0.15,
                        pole=g @ Vector((-0.50, 0.20, 1.25)))
        for f, c in zip(FINGERS, (38, 44, 48, 52)): curl("R", f, c, c + 10, 30)
        thumb("R", 28, 20, 15)
    else:                                   # two-hand tapping on the fretboard
        tp = g @ fret_point(p["tap"], 0.0, 0.0)
        mR = place_hand("R", tp + up * 0.045 + n * (0.050 + p["tap_lift"]), fwd=-up * 0.8 - n * 0.45 - a * 0.1, palm=-n - up * 0.4,
                        pole=g @ Vector((-0.45, 0.10, 1.35)))
        curl("R", "Index", 18, 25, 15)
        for f in FINGERS[1:]: curl("R", f, 55, 65, 40)
        thumb("R", 25, 20, 15)
    vl.update()
    if tag is not None: MISS[tag] = (round(mL, 3), round(mR, 3))
    return p


# ---------------- clips: parameters as functions of the frame (30 fps, 120 BPM: one beat = 15 frames) ----------------
TAU = 2 * math.pi
def smooth(t, t0, t1):
    x = min(1.0, max(0.0, (t - t0) / (t1 - t0))); return x * x * (3 - 2 * x)
def beat(t, period=15.0, sharp=2.0):      # 1 on the beat, falling to 0 between beats
    return max(0.0, math.cos(TAU * t / period)) ** sharp


def strum(t):                              # 2 s loop: down on the beat, up on the "and"; chord change every two beats
    chord = smooth(t, 27, 31) - smooth(t, 57, 60)
    return dict(stance=0.05, crouch=0.004 + 0.012 * beat(t), sway=0.015 * math.sin(TAU * t / 60), lean=5 + 1.5 * beat(t),
                head=8 + 5 * beat(t), head_turn=14, head_tilt=3 * math.sin(TAU * t / 60),
                fret=0.075 + 0.065 * chord, pick=0.125, strum=0.048 * math.cos(TAU * t / 15), pick_lift=0.008 * math.sin(TAU * t / 15) ** 2)


def riff(t):                               # 2 s loop: low stance, chugging eighth notes, headbang on the beat
    b = beat(t, 15, 3.0)
    move_ = smooth(t, 42, 46) - smooth(t, 57, 60)
    return dict(stance=0.12, crouch=0.065 + 0.045 * b, lean=14 + 8 * b, sway=0.01 * math.sin(TAU * t / 30),
                head=10 + 34 * b, head_turn=6, twist=-4,
                fret=0.11 + 0.07 * move_, pick=0.055, strum=0.020 * math.cos(TAU * t / 7.5), shoulder_r=3)


def solo(t):                               # 4 s loop: high on the neck, lean back, a held bend with vibrato in the second half
    run = 0.34 + 0.05 * math.sin(TAU * t / 40) + 0.015 * math.sin(TAU * t / 10)
    bend = smooth(t, 62, 70) - smooth(t, 104, 112)
    vib = bend * 0.004 * math.sin(TAU * t / 5)
    back = 0.5 - 0.5 * math.cos(TAU * t / 120)                     # 0 -> 1 -> 0
    return dict(stance=0.07, r_fwd=0.10, crouch=0.05 + 0.03 * back, shift=0.03 * back, lean=-6 - 12 * back, twist=6 * back,
                sway=0.02 * math.sin(TAU * t / 120), head=-4 - 14 * back, head_turn=20 - 10 * back, head_tilt=6 * back,
                fret=run * (1 - bend) + 0.37 * bend, fret_across=0.012 * bend + vib, wiggle=(TAU * t / 6) * (1 - bend) + 0.001,
                pick=0.10, strum=0.012 * math.cos(TAU * t / 5) * (1 - 0.8 * bend), shoulder_l=4 * back)


def shred(t):                              # 4 s loop: runs up and down the neck, whip forward, two-hand tapping, throw back
    fwd = smooth(t, 40, 52) - smooth(t, 96, 110)                   # lean back -> forward (tapping) -> back
    tapping = 56 <= t < 96
    run = 0.27 + 0.13 * math.sin(TAU * t / 20)
    d = dict(stance=0.15, crouch=0.12 + 0.03 * beat(t, 15) + 0.04 * fwd, shift=0.04 * (1 - fwd) - 0.02 * fwd,
             lean=-20 * (1 - fwd) + 20 * fwd, twist=8 * (1 - fwd) - 4 * fwd, sway=0.02 * math.sin(TAU * t / 60),
             head=-22 * (1 - fwd) + (18 + 22 * beat(t, 7.5, 2)) * fwd, head_turn=14 * math.sin(TAU * t / 10) * (1 - fwd) + 8,
             head_tilt=5 * math.sin(TAU * t / 15), fret=run if not tapping else 0.22 + 0.03 * math.sin(TAU * t / 10),
             wiggle=TAU * t / 4 + 0.001, pick=0.085, strum=0.016 * math.cos(TAU * t / 3.75), shoulder_l=5, shoulder_r=4)
    if tapping:
        d.update(tap=0.33 + 0.02 * math.sin(TAU * t / 20), tap_lift=0.022 * (0.5 + 0.5 * math.cos(TAU * t / 5)))
    return d


def chill(t):                              # 4 s loop: relaxed and upright, slow sway, eyes on the fretboard, one soft note per beat
    notes = [(0, 0.20), (30, 0.245), (45, 0.20), (60, 0.155), (90, 0.215), (105, 0.26), (120, 0.20)]   # (frame, metres from the nut)
    fret = notes[0][1]
    for (_, a), (f1, b) in zip(notes, notes[1:]):
        fret += (b - a) * smooth(t, f1 - 5, f1)
    hold = smooth(t, 62, 68) - smooth(t, 82, 88)                   # the long note gets a little vibrato
    slow = math.sin(TAU * t / 120)
    return dict(stance=0.05, crouch=0.006 + 0.006 * (0.5 - 0.5 * math.cos(TAU * t / 60)), sway=0.025 * slow, side=2.0 * slow,
                twist=3 * slow, lean=3, head=14 + 4 * math.sin(TAU * t / 60), head_turn=22, head_tilt=4 * slow,
                fret=fret, fret_across=0.003 * hold * math.sin(TAU * t / 7.5), wiggle=(TAU * t / 24) * (1 - hold) + 0.001,
                pick=0.115, strum=0.012 * math.sin(TAU * t / 120) + 0.008 * math.cos(TAU * t / 15),
                pick_lift=0.006 * math.sin(TAU * t / 30) ** 2)


CLIPS = {"guitar_chill": (chill, 120, 2), "guitar_strum": (strum, 60, 2), "guitar_riff": (riff, 60, 2), "guitar_solo": (solo, 120, 2), "guitar_shred": (shred, 120, 1)}

# ---------------- preview: mount the wearable on this rig ----------------
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=GUITAR)
new = [o for o in bpy.data.objects if o not in before]
gm = [o for o in new if o.type == "MESH"][0]
gm.parent = arm; gm.matrix_parent_inverse = Matrix.Identity(4); gm.matrix_basis = Matrix.Identity(4)
for m in gm.modifiers:
    if m.type == "ARMATURE": m.object = arm
for o in new:
    if o is not gm: bpy.data.objects.remove(o, do_unlink=True)
gm.name = "PreviewGuitar"; gm.color = (0.75, 0.45, 0.15, 1)
arm.name = "Armature"
vl.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")

cam = setup_render()
scene.display.shading.color_type = "OBJECT"
for o in bpy.data.objects:
    if o.type == "MESH" and o.name.startswith("ShapeB"): o.hide_render = False; o.color = (0.8, 0.72, 0.62, 1)
    if o.type == "MESH" and o.name.startswith("ShapeA"): o.hide_render = True
    if o.name in ("Ground_Reference", "Knee") or o.name.startswith("WGT"): o.hide_render = True
SHOTS = os.path.join(OUT, "shots"); os.makedirs(SHOTS, exist_ok=True)
VIEWS2 = {"front": ((0.5, -2.7, 1.45), (0.05, -0.2, 1.05)), "q": ((2.0, -1.9, 1.5), (0.05, -0.2, 1.05)),
          "side": ((-2.8, -0.3, 1.2), (0, -0.2, 1.05)), "top": ((0.1, -0.9, 3.3), (0.1, -0.25, 1.0))}


def build(name):
    fn, n, step = CLIPS[name]
    act = new_action(name)
    worst = (0, 0); toe = 9
    frames = list(range(1, n + 2, step))
    for f in frames:
        t = (f - 1) % n                      # the last key repeats the first: the loop closes
        pose(**fn(t)); key_all(f, deform=(f == 1 or f == n + 1))
        mL = (g_target_miss("L"), g_target_miss("R"))
        toe = min(toe, wpos("Avatar_LeftToeBase").z, wpos("Avatar_RightToeBase").z)
    bad = in_area()
    print("CLIP", name, "frames", n + 1, "keys", len(frames), "min toe z", round(toe, 3), "area", bad or "ok")
    return act, n + 1


def g_target_miss(s):
    return 0


def check(name, frames):
    fn, n, step = CLIPS[name]
    for f in frames:
        p = pose(tag="%s@%d" % (name, f), **fn((f - 1) % n))
        hl, hr, hd = wpos("Avatar_LeftHand"), wpos("Avatar_RightHand"), wpos("Avatar_Head")
        g = G(); fp = g @ fret_point(p["fret"]); tipL = wpos("Avatar_LeftHandMiddle4")
        print("POSE %s f%03d miss L/R %s  fingertip->fretboard %.3f  hands apart %.2f  head-handL %.2f  toes %.3f %.3f  area %s" % (
            name, f, MISS["%s@%d" % (name, f)], (tipL - fp).length, (hl - hr).length, (hl - hd).length,
            wpos("Avatar_LeftToeBase").z, wpos("Avatar_RightToeBase").z, in_area() or "ok"))
        print("     hips", [round(c, 3) for c in wpos("Avatar_Hips")], "spine2", [round(c, 3) for c in wpos("Avatar_Spine2")], "head", [round(c, 3) for c in wpos("Avatar_Head")], "kneeL", [round(c, 3) for c in wpos("Avatar_LeftLeg")])


if STAGE == "pose":
    arm.animation_data.action = None
    for name, (fn, n, step) in CLIPS.items():
        if ONLY and name not in ONLY: continue
        fr = [1, 1 + n // 8, 1 + n // 4, 1 + n // 2, 1 + (5 * n) // 8, 1 + (3 * n) // 4]
        check(name, fr)
        for f in fr:
            pose(**fn((f - 1) % n))
            for v, (loc, tgt) in VIEWS2.items():
                aim(cam, loc, tgt); scene.render.filepath = "%s/%s_%03d_%s.png" % (SHOTS, name, f, v)
                bpy.ops.render.render(write_still=True)
    sys.exit(0)

# ---------------- full build ----------------
built = {}
for name in CLIPS:
    if ONLY and name not in ONLY: continue
    built[name] = build(name)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "guitar_emotes.blend"))

bpy.ops.object.mode_set(mode="OBJECT")
if bpy.data.actions.get("Starting_Pose"): bpy.data.actions.remove(bpy.data.actions["Starting_Pose"])
for o in list(bpy.data.objects):
    if o.name != "Armature": bpy.data.objects.remove(o, do_unlink=True)
for name, (act, last) in built.items():
    arm.animation_data.action = act; arm.animation_data.action_slot = act.slots[0]
    scene.frame_start = 1; scene.frame_end = last; scene.frame_set(1)
    for o in scene.objects: o.select_set(o == arm)
    vl.objects.active = arm
    path = os.path.join(OUT, name + "_emote.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_def_bones=True,
                              export_force_sampling=True, export_frame_step=1, export_frame_range=True,
                              export_animation_mode="ACTIVE_ACTIONS", export_animations=True, export_anim_slide_to_zero=True,
                              export_apply=False, export_materials="NONE", export_cameras=False, export_lights=False, export_yup=True)
    print("EXPORTED", path, os.path.getsize(path))
