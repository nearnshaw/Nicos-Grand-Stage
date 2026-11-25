"""Helpers to rebuild a low-poly guitar from a detailed scan-like mesh.
Guitar space (as in the source GLBs, Blender axes): x across, y depth (front = -y), z up (headstock).
"""
import bpy, bmesh, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt, intersect_point_line


def load_high(path):
    bpy.ops.import_scene.gltf(filepath=path)
    o = [o for o in bpy.context.selected_objects if o.type == "MESH"][0]
    o.name = "HIGH"
    return o


def section_loops(o, y):
    """Closed loops (lists of (x, z)) of the mesh section at depth y, largest area first."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, y, 0), plane_no=(0, 1, 0), dist=1e-7)
    cut = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
    cs = set(cut); loops = []
    while cs:
        e = cs.pop(); loop = [e.verts[0], e.verts[1]]
        while True:
            v = loop[-1]
            nxt = [f for f in v.link_edges if f in cs]
            if not nxt:
                break
            f = nxt[0]; cs.discard(f); loop.append(f.other_vert(v))
            if loop[-1] is loop[0]:
                loop.pop(); break
        pts = [(v.co.x, v.co.z) for v in loop]
        if len(pts) > 8:
            loops.append(pts)
    bm.free()
    loops.sort(key=lambda p: -abs(area(p)))
    return loops


def area(p):
    return 0.5 * sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))


def simplify_closed(pts, n):
    """Reduce a closed polygon to n points: repeatedly drop the vertex whose removal changes area least."""
    pts = list(pts)
    def cost(i):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
        return abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]))
    while len(pts) > n:
        i = min(range(len(pts)), key=cost)
        pts.pop(i)
    if area(pts) < 0:
        pts.reverse()
    return pts


def dist_to_poly(p, poly):
    best = 9
    P = Vector((p[0], p[1], 0))
    for i in range(len(poly)):
        a = Vector((*poly[i], 0)); b = Vector((*poly[(i + 1) % len(poly)], 0))
        q, t = intersect_point_line(P, a, b)
        best = min(best, (P - a.lerp(b, min(1, max(0, t)))).length)
    return best


def inside(p, poly):
    c = False; x, z = p
    for i in range(len(poly)):
        (x0, z0), (x1, z1) = poly[i], poly[(i + 1) % len(poly)]
        if (z0 > z) != (z1 > z) and x < x0 + (z - z0) * (x1 - x0) / (z1 - z0):
            c = not c
    return c


def bvh_of(o):
    dg = bpy.context.evaluated_depsgraph_get()
    return BVHTree.FromObject(o, dg)


def front_y(bvh, x, z):
    h = bvh.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
    return h[0].y if h[0] else None


def back_y(bvh, x, z):
    h = bvh.ray_cast(Vector((x, 1, z)), Vector((0, -1, 0)))
    return h[0].y if h[0] else None


def median(v):
    v = sorted(v); return v[len(v) // 2]


def new_obj(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def box(lo, hi):
    x0, y0, z0 = lo; x1, y1, z1 = hi
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    return v, f


def cyl_y(c, r, y0, y1, n=6):
    """Short cylinder along y (knob): centre (x, z), from depth y0 (front) to y1."""
    v = []; f = []
    for y in (y0, y1):
        for i in range(n):
            a = 2 * math.pi * i / n
            v.append((c[0] + r * math.cos(a), y, c[1] + r * math.sin(a)))
    for i in range(n):
        j = (i + 1) % n
        f.append((i, j, n + j, n + i))
    f.append(tuple(range(n)))             # front cap
    return v, f
