import bpy, sys
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
g = [o for o in bpy.data.objects if o.type == "MESH" and o.name.endswith("_Guitar")][0]
for o in bpy.data.objects:
    if o.type == "MESH": o.hide_render = o is not g
sc = bpy.context.scene; sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "TEXTURE"
sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 256
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
pts = [g.matrix_world @ v.co for v in g.data.vertices]
c = sum(pts, Vector()) / len(pts); r = max((p - c).length for p in pts)
cd = bpy.data.cameras.new("cam"); cd.type = "ORTHO"; cd.ortho_scale = r * 1.9; cd.clip_start = 0.01
cam = bpy.data.objects.new("cam", cd); sc.collection.objects.link(cam); sc.camera = cam
d = Vector((0.35, -1, 0.3)).normalized(); cam.location = c + d * 4; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
sc.render.filepath = argv[0]; bpy.ops.render.render(write_still=True)
