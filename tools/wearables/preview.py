import bpy, sys
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
out = argv[0]
for o in bpy.data.objects:
    if o.name.startswith("FIT_"): o.hide_render = True
sc = bpy.context.scene; sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "TEXTURE"; sc.display.shading.show_cavity = True
sc.display.shading.show_backface_culling = True
sc.render.resolution_x = 600; sc.render.resolution_y = 800
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.6, 0.6, 0.65)
cd = bpy.data.cameras.new("cam"); cd.type = "ORTHO"; cd.ortho_scale = 2.0; cd.clip_start = 0.01
cam = bpy.data.objects.new("cam", cd); sc.collection.objects.link(cam); sc.camera = cam
views = {"front": (0, -1, 0.05), "q": (0.6, -1, 0.25), "side": (-1, 0, 0.05), "back": (0.3, 1, 0.2), "top": (0, -0.35, 1)}
for k, d in views.items():
    d = Vector(d).normalized(); cam.location = Vector((0, 0, 1.15)) + d * 4; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = f"{out}_{k}.png"; bpy.ops.render.render(write_still=True)
