import json, struct, sys, collections
def gltf_json(path):
    with open(path, 'rb') as f:
        magic, _v, total = struct.unpack('<III', f.read(12))
        while f.tell() < total:
            length, ctype = struct.unpack('<II', f.read(8)); data = f.read(length)
            if ctype == 0x4E4F534A: return json.loads(data)
for path in sys.argv[1:]:
    g = gltf_json(path); anims = g.get('animations', [])
    paths = collections.Counter(c['target']['path'] for a in anims for c in a['channels'])
    duration = max(g['accessors'][s['input']]['max'][0] for s in anims[0]['samplers'])
    roots = [g['nodes'][i].get('name') for i in g['scenes'][g.get('scene', 0)]['nodes']]
    import os
    print(f"{os.path.basename(path)}: animations={len(anims)} meshes={len(g.get('meshes', []))} nodes={len(g.get('nodes', []))} skins={len(g.get('skins', []))} channels={dict(paths)} duration={duration:.3f}s roots={roots} KB={os.path.getsize(path)//1024}")
    assert len(anims) == 1 and len(g.get('meshes', [])) == 0 and len(g['nodes']) == 63 and 'Armature' in roots
    assert paths['translation'] == paths['rotation'] == paths['scale'] == 62 and duration <= 10 and path.lower().endswith('_emote.glb')
print("ALL OK")
