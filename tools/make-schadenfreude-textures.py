"""Schadenfreude's textures: the alien glyph sheet, the mothership's underside and the cosmos sky.

Writes into the folder given (assets/Images):
  alien-glyphs.png   4 x 4 sheet of made-up glyphs, white on transparent (tinted in the scene)
  mothership.png     the ship's underside: a disc of concentric hull rings, a ring of lamps, a bright core
  schaden-sky.jpg    equirectangular 2:1 panorama: a warped nebula, a spiral eye, ringed worlds

Usage:
  uv run --with numpy --with pillow python -I tools/make-schadenfreude-textures.py assets/Images
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out = Path(sys.argv[1])
rng = np.random.default_rng(1977)


def hsv(h, s, v):
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)


# ── Glyph sheet: each glyph is strokes between points of a 3 x 4 lattice, plus dots and arcs ──
def glyphs():
    cell, n = 256, 4
    img = Image.new("L", (cell * n, cell * n), 0)
    d = ImageDraw.Draw(img)
    for k in range(n * n):
        ox, oy = (k % n) * cell, (k // n) * cell
        pts = [(ox + 64 + 64 * i, oy + 40 + 58 * j) for j in range(4) for i in range(3)]
        w = 15
        at = int(rng.integers(0, 12))
        for _ in range(int(rng.integers(3, 6))):
            i, j = at % 3, at // 3
            step = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1)][int(rng.integers(0, 6))]
            ni, nj = min(2, max(0, i + step[0])), min(3, max(0, j + step[1]))
            nxt = nj * 3 + ni
            if nxt != at:
                d.line([pts[at], pts[nxt]], fill=255, width=w)
                d.ellipse([pts[nxt][0] - w / 2, pts[nxt][1] - w / 2, pts[nxt][0] + w / 2, pts[nxt][1] + w / 2], fill=255)
                at = nxt
        for _ in range(int(rng.integers(1, 3))):  # dots
            p = pts[int(rng.integers(0, 12))]
            d.ellipse([p[0] - 13, p[1] - 13, p[0] + 13, p[1] + 13], fill=255)
        if rng.random() < 0.6:  # an arc or a ring around one lattice point
            p = pts[int(rng.integers(3, 9))]
            r = 34
            a0 = int(rng.integers(0, 360))
            d.arc([p[0] - r, p[1] - r, p[0] + r, p[1] + r], a0, a0 + int(rng.integers(150, 360)), fill=255, width=11)
    a = np.asarray(img.filter(ImageFilter.GaussianBlur(1.2)), float) / 255
    halo = np.asarray(img.filter(ImageFilter.GaussianBlur(9)), float) / 255
    alpha = np.clip(a + 0.45 * halo, 0, 1)
    rgba = np.dstack([np.ones_like(alpha)] * 3 + [alpha])
    Image.fromarray((rgba * 255).astype(np.uint8), "RGBA").resize((512, 512), Image.LANCZOS).save(out / "alien-glyphs.png")


# ── Mothership underside ──
def mothership():
    s = 1024
    y, x = np.mgrid[0:s, 0:s]
    u, v = (x - s / 2 + 0.5) / (s / 2), (y - s / 2 + 0.5) / (s / 2)
    r = np.hypot(u, v)
    a = np.arctan2(v, u)
    hull = 0.10 + 0.05 * np.cos(r * 60) ** 8  # fine concentric plating
    hull += 0.06 * (np.cos(a * 24) ** 40) * (r > 0.3)  # radial seams
    rgb = np.stack([hull * 0.75, hull * 0.9, hull], -1)
    # A bright core and three glowing channels.
    core = np.exp(-((r / 0.16) ** 2))
    rgb += core[..., None] * np.array([0.7, 1.0, 0.85])
    for rr, wd, col in [(0.34, 0.012, (0.2, 1.0, 0.7)), (0.58, 0.01, (0.9, 0.3, 1.0)), (0.93, 0.02, (0.3, 0.9, 1.0))]:
        rgb += np.exp(-(((r - rr) / wd) ** 2))[..., None] * np.array(col)
    # The ring of lamps: 20 round lamps near the rim.
    lamps = np.zeros_like(r)
    for k in range(20):
        ang = 2 * np.pi * k / 20
        lamps += np.exp(-(((u - 0.78 * np.cos(ang)) ** 2 + (v - 0.78 * np.sin(ang)) ** 2) / 0.045 ** 2))
    rgb += lamps[..., None] * np.array([1.0, 0.95, 0.6])
    alpha = np.clip((1.0 - r) / 0.01, 0, 1)
    rgba = np.dstack([np.clip(rgb, 0, 1), alpha])
    Image.fromarray((rgba * 255).astype(np.uint8), "RGBA").save(out / "mothership.png")


# ── Cosmos sky ──
def sky():
    w, h = 2048, 1024
    lon = (np.arange(w) + 0.5) / w * 2 * np.pi - np.pi
    lat = np.pi / 2 - (np.arange(h) + 0.5) / h * np.pi
    LON, LAT = np.meshgrid(lon, lat)
    d = np.stack([np.cos(LAT) * np.sin(LON), np.sin(LAT), np.cos(LAT) * np.cos(LON)], -1)

    # Warped nebula: sums of sines on the sphere, fed back into themselves (seamless at the wrap).
    def field(freq, seed):
        r = np.random.default_rng(seed)
        acc = np.zeros((h, w))
        p = d.copy()
        for o in range(5):
            ax = r.normal(size=(3, 3))
            q = p @ ax.T * freq * (1.7 ** o)
            acc += np.sin(q[..., 0] + 1.7 * np.sin(q[..., 1])) * np.cos(q[..., 2]) / (1.5 ** o)
            p = p + 0.25 * np.stack([np.sin(q[..., 1]), np.sin(q[..., 2]), np.sin(q[..., 0])], -1) / (1.6 ** o)
        return acc

    n1, n2, n3 = field(1.6, 3), field(2.3, 8), field(4.1, 21)
    dens = np.clip(0.5 + 0.38 * n1, 0, 1) ** 1.6
    hue = (0.42 + 0.22 * n2 + 0.08 * n3) % 1  # greens through violets and magenta
    img = hsv(hue, 0.85, 1.0) * dens[..., None] * 0.85
    fil = np.exp(-np.abs(np.sin(n3 * 2.2 + n1 * 3)) * 7)  # bright filaments
    img += hsv((hue + 0.45) % 1, 0.6, 1.0) * fil[..., None] * 0.55 * dens[..., None]

    # The spiral eye, straight ahead above the stage (the stage is toward +z: lon 0), 38 degrees up.
    def spot(lon0, lat0):
        c = np.array([np.cos(lat0) * np.sin(lon0), np.sin(lat0), np.cos(lat0) * np.cos(lon0)])
        e1 = np.cross(c, [0, 1, 0]); e1 /= np.linalg.norm(e1)
        e2 = np.cross(e1, c)
        ang = np.arccos(np.clip(d @ c, -1, 1))
        return ang, np.arctan2(d @ e2, d @ e1)

    ang, th = spot(0.0, np.radians(40))
    arms = (np.cos(3 * th - 9 * np.log(ang + 0.02)) * 0.5 + 0.5) ** 3
    disc = np.exp(-((ang / 0.42) ** 2))
    img += (hsv((0.85 + 0.25 * ang) % 1, 0.7, 1.0) * (arms * disc)[..., None]) * 1.3
    img += np.exp(-((ang / 0.035) ** 2))[..., None] * np.array([1.0, 1.0, 0.8]) * 1.6  # pupil of light
    img *= (1 - 0.92 * np.exp(-(((ang - 0.085) / 0.03) ** 2)))[..., None]  # dark ring round it

    # Ringed worlds and moons scattered round the sky.
    for lon0, lat0, rad, hue0, ringed in [(-1.9, 0.5, 0.11, 0.08, True), (2.3, 0.75, 0.07, 0.55, False), (1.1, 0.28, 0.045, 0.95, True), (-0.85, 0.95, 0.035, 0.3, False), (3.0, 0.2, 0.09, 0.7, True)]:
        ang, th = spot(lon0, lat0)
        px, py = ang * np.cos(th), ang * np.sin(th)
        body = np.clip((rad - ang) / 0.004, 0, 1)
        shade = np.clip(0.25 + 0.9 * (px * 0.6 + py * 0.5) / rad + 0.5, 0.05, 1.2)
        bands = 0.8 + 0.2 * np.sin(py / rad * 9 + 2 * np.sin(px / rad * 3))
        img = img * (1 - body[..., None]) + hsv(np.full_like(ang, hue0), 0.6, 1.0) * (body * shade * bands)[..., None]
        if ringed:
            rr = np.hypot(px, py / 0.28)  # a tilted ring
            ring = np.exp(-(((rr - rad * 1.75) / (rad * 0.22)) ** 2)) * (0.6 + 0.4 * np.sin(rr / rad * 40))
            front = (py < 0) | (ang > rad)
            img += hsv(np.full_like(ang, (hue0 + 0.1) % 1), 0.35, 1.0) * (ring * front)[..., None] * 0.9

    stars = rng.random((h, w)) > 0.9986
    img[stars] = np.maximum(img[stars], rng.random((int(stars.sum()), 1)) * 0.7 + 0.3)
    up = np.clip(LAT / (np.pi / 2), -1, 1)
    img += np.exp(-((LAT / 0.1) ** 2))[..., None] * np.array([0.1, 0.5, 0.3])  # sickly green band at the horizon
    img *= (0.3 + 0.7 * np.clip(up + 0.45, 0, 1))[..., None]  # darker below the horizon
    Image.fromarray((np.clip(img, 0, 1) ** (1 / 1.15) * 255).astype(np.uint8)).save(out / "schaden-sky.jpg", quality=88)


glyphs()
mothership()
sky()
