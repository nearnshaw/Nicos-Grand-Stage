"""Pre-show festoon lights: one row of string lights across the audience area, as a single model.

  festoon-row.glb  a pole on each edge of the pier (46 m apart, 7.5 m tall), a wire sagging 1.8 m
                   between them, and 18 bulbs alternating warm white and amber. Origin on the floor
                   at the middle of the row; the row runs along X. The bulbs are emissive at
                   strength 4 (KHR_materials_emissive_strength), so they bloom like the old
                   code-made bulbs did.

Usage:
  uv run --with trimesh --with numpy python -I tools/make-festoon.py assets/Models/preshow
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np
import trimesh

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

SPAN = 46.0  # pole to pole (the pier is 48 m wide, a metre in from each edge)
POLE_HEIGHT = 7.5
SAG = 1.8
BULB_SPACING = 2.4
EMISSIVE_STRENGTH = 4.0

POLE = [0.12, 0.10, 0.09]
WIRE = [0.05, 0.05, 0.05]
BULBS = [[1.0, 0.72, 0.38], [1.0, 0.5, 0.16]]  # warm white, amber


def material(color, emissive=False):
    return trimesh.visual.material.PBRMaterial(
        baseColorFactor=[*color, 1.0],
        emissiveFactor=color if emissive else [0, 0, 0],
        metallicFactor=0.0,
        roughnessFactor=1.0,
    )


def segment(p0, p1, radius):
    """A thin cylinder from p0 to p1."""
    p0, p1 = np.array(p0), np.array(p1)
    return trimesh.creation.cylinder(radius=radius, segment=[p0, p1], sections=6)


def wire_y(t):
    return POLE_HEIGHT - 0.2 - SAG * (1 - (2 * t - 1) ** 2)


x0 = -SPAN / 2
count = round(SPAN / BULB_SPACING)

poles = trimesh.util.concatenate(
    [segment([x, 0, 0], [x, POLE_HEIGHT, 0], 0.08) for x in (x0, -x0)]
)

wires = []
bulbs = [[], []]
for i in range(count):
    t0, t1 = i / count, (i + 1) / count
    a = [x0 + SPAN * t0, wire_y(t0), 0]
    b = [x0 + SPAN * t1, wire_y(t1), 0]
    wires.append(segment(a, b, 0.02))
    if i == 0:
        continue
    bulb = trimesh.creation.icosphere(subdivisions=1, radius=0.5)
    bulb.apply_scale([0.26, 0.3, 0.26])
    bulb.apply_translation([a[0], a[1] - 0.16, 0])
    bulbs[i % 2].append(bulb)

scene = trimesh.Scene()
for name, mesh, mat in [
    ('poles', poles, material(POLE)),
    ('wire', trimesh.util.concatenate(wires), material(WIRE)),
    ('bulbs_warm', trimesh.util.concatenate(bulbs[0]), material(BULBS[0], True)),
    ('bulbs_amber', trimesh.util.concatenate(bulbs[1]), material(BULBS[1], True)),
]:
    mesh.visual = trimesh.visual.TextureVisuals(material=mat)
    scene.add_geometry(mesh, node_name=name, geom_name=name)

glb = bytearray(scene.export(file_type='glb'))

# Add emissive strength to the emissive materials: rewrite the JSON chunk of the GLB.
json_len = struct.unpack_from('<I', glb, 12)[0]
gltf = json.loads(glb[20:20 + json_len])
for m in gltf['materials']:
    if any(m.get('emissiveFactor', [0, 0, 0])):
        m.setdefault('extensions', {})['KHR_materials_emissive_strength'] = {'emissiveStrength': EMISSIVE_STRENGTH}
gltf.setdefault('extensionsUsed', []).append('KHR_materials_emissive_strength')
new_json = json.dumps(gltf, separators=(',', ':')).encode()
new_json += b' ' * (-len(new_json) % 4)
rest = glb[20 + json_len:]
body = struct.pack('<II', len(new_json), 0x4E4F534A) + new_json + rest
glb = struct.pack('<III', 0x46546C67, 2, 12 + len(body)) + body

(out / 'festoon-row.glb').write_bytes(glb)
print('festoon-row.glb', len(glb), 'bytes,', sum(len(g.faces) for g in scene.geometry.values()), 'triangles')
