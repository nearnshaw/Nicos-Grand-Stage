"""Clean a body section outline: drop strap/stand remains and rebuild a bottom the scan cut off.
uv run --with shapely --with pillow python outline.py sections.json <plane y> out.json op [op ...]
ops:  sub:x0,z0,x1,z1 (remove a box)   open:r (drop parts thinner than 2r)   ring:r (the section is a hollow shell: thicken it by r)   close:r,shrink (bridge gaps up to 2r, fill the inside, shrink)
      bottom:zc,zbot,n (below zc the outline becomes a superellipse reaching down to zbot)"""
import sys, json, math
from shapely.geometry import Polygon, LineString, box
from shapely.ops import unary_union
d = json.load(open(sys.argv[1])); loops = d["sec"][sys.argv[2]]; out = sys.argv[3]
def biggest(g):
    if g.geom_type == "Polygon": return g
    return max(g.geoms, key=lambda p: p.area)
loop = max(loops, key=lambda l: abs(Polygon(l).area) if len(l) > 3 else 0)
P = biggest(Polygon(loop).buffer(0))
for op in sys.argv[4:]:
    k, a = (op.split(":") + [""])[:2]; a = [float(v) for v in a.split(",") if v]
    if k == "sub": P = biggest(P.difference(box(*a)))
    elif k == "open": P = biggest(P.buffer(-a[0]).buffer(a[0]))
    elif k == "ring":
        P = biggest(LineString(loop + loop[:1]).buffer(a[0]))
    elif k == "close": P = biggest(Polygon(biggest(P.buffer(a[0])).exterior).buffer(-a[0] - (a[1] if len(a) > 1 else 0)))
    elif k == "bottom":
        zc, zb, n = a
        xs = P.intersection(LineString([(-1, zc), (1, zc)])).bounds; xl, xr = xs[0], xs[2]
        cx, hw, b = (xl + xr) / 2, (xr - xl) / 2, zc - zb
        arc = []
        for i in range(0, 65):
            t = math.pi + math.pi * i / 64; c, s = math.cos(t), math.sin(t)
            arc.append((cx + hw * math.copysign(abs(c) ** (2 / n), c), zc - b * abs(s) ** (2 / n)))
        P = biggest(unary_union([P.intersection(box(-1, zc, 1, 2)), Polygon(arc + [(xr, zc + 0.002), (xl, zc + 0.002)])]).buffer(0.0005).buffer(-0.0005))
    print(op, "-> area cm2", round(P.area * 1e4, 1), "bounds", [round(v, 3) for v in P.bounds])
pts = list(P.exterior.coords)[:-1]
json.dump(pts, open(out, "w"))
from PIL import Image, ImageDraw
SC = 1500; im = Image.new("RGB", (int(0.44 * SC), int(0.6 * SC)), "white"); dr = ImageDraw.Draw(im)
Pt = lambda x, z: ((x + 0.22) * SC, im.size[1] - (z + 0.02) * SC)
dr.line([Pt(*p) for p in loop + loop[:1]], fill=(255, 160, 160), width=1)
dr.line([Pt(*p) for p in pts + pts[:1]], fill=(0, 0, 200), width=2)
im.save(out.replace(".json", ".png"))
