"""Bake HIGH's base colour onto LOW. blender -b low.blend -P bake.py -- out.blend out.png [size]"""
import bpy, sys, math
argv = sys.argv[sys.argv.index("--") + 1:]
out_blend, out_png = argv[0], argv[1]; SIZE = int(argv[2]) if len(argv) > 2 else 1024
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
img = bpy.data.images.new("guitar_tex", SIZE, SIZE, alpha=False)
mat = bpy.data.materials.new("Guitar_MAT"); mat.use_nodes = True
nt = mat.node_tree; tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img
bsdf = nt.nodes["Principled BSDF"]; nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.6; bsdf.inputs["Metallic"].default_value = 0.0
nt.nodes.active = tex
low.data.materials.clear(); low.data.materials.append(mat)
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4
high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
bpy.ops.object.bake(type="EMIT", use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=0.06, margin=24, use_clear=True)
img.filepath_raw = out_png; img.file_format = "PNG"; img.save()
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
print("BAKED", out_png)
