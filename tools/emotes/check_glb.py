"""Re-import an exported emote and measure, on every frame, how far the hands sit from the guitar."""
import bpy, sys, math
from mathutils import Vector, Matrix
path = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
bpy.context.scene.render.fps = 30
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
act = bpy.data.actions[0]; ad = rig.animation_data or rig.animation_data_create()
for t in list(ad.nla_tracks): ad.nla_tracks.remove(t)
ad.action, ad.action_slot = act, act.slots[0]
TH, YAW, ROLL = math.radians(30), math.radians(10), math.radians(15)
A = Vector((math.cos(TH), 0, math.sin(TH))); Nn = Vector((0, -1, 0)); Rz = Matrix.Rotation(-YAW, 3, "Z"); A = Rz @ A; Nn = Rz @ Nn
N1 = Matrix.Rotation(-ROLL, 3, A) @ Nn
if N1.z < 0: N1 = Matrix.Rotation(ROLL, 3, A) @ Nn
Nn = N1; UP = A.cross(Nn); UP = -UP if UP.z < 0 else UP
BRIDGE = Vector((-0.12, -0.242, 1.00)); NUT = BRIDGE + A * 0.694
sp = rig.pose.bones["Avatar_Spine1"]; rest_inv = (rig.matrix_world @ sp.bone.matrix_local).inverted()
W = lambda n: rig.matrix_world @ rig.pose.bones[n].head
f0, f1 = (int(x) for x in act.frame_range)
L = []; Rr = []; first = None
for f in range(f0, f1 + 1):
    bpy.context.scene.frame_set(f)
    Gi = ((rig.matrix_world @ sp.matrix) @ rest_inv).inverted()
    kl = Gi @ ((W("Avatar_LeftHandIndex1") + W("Avatar_LeftHandPinky1")) / 2) - NUT
    kr = Gi @ ((W("Avatar_RightHandIndex1") + W("Avatar_RightHandPinky1")) / 2) - BRIDGE
    L.append((kl.dot(UP), kl.dot(Nn), -kl.dot(A))); Rr.append((kr.dot(Nn), kr.dot(A), kr.dot(UP)))
    pose = [tuple(round(c, 4) for c in W(n)) for n in ("Avatar_Head", "Avatar_LeftHand", "Avatar_RightHand", "Avatar_Hips")]
    if f == f0: first = pose
    last = pose
rng = lambda v: (round(min(v), 3), round(max(v), 3))
print("CHECK", path.split("/")[-1], "frames", f0, f1)
print("  left knuckles: below fretboard centre", rng([-x[0] for x in L]), " in front of fretboard", rng([x[1] for x in L]), " from nut", rng([x[2] for x in L]))
print("  right knuckles: above strings", rng([x[0] for x in Rr]), " from bridge", rng([x[1] for x in Rr]), " across", rng([x[2] for x in Rr]))
print("  loop closes:", first == last)
