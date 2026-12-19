"""Tossa de Mar: seagulls, sun glints on the water, dolphins, a sailboat and the old town on its headland.

  gull-flap.png     1024×256 sheet, 4 × 2 frames of 256×128: a seagull seen from below and ahead, one
                    wingbeat (frame 0 wings high, frame 4 wings low, back up through 5-7). White body and
                    inner wing, grey outer wing, black tips. Frame 2 is the glide pose (the gull "M").
  sun-glint.png     64×64 white four-point sparkle with a soft core (tinted by the particle color)
  sun-glint-soft.png  the same out of focus (How Deep Is Your Love)
  dolphin.png       512×256 a dolphin in profile, nose to the right: blue-grey back, pale belly
  sailboat.png      256×256 a small sailboat in profile, backlit: dark hull and sails with a warm rim
  tossa-headland.png 2048×256 the Vila Vella on its headland across the bay: wooded slope, the walls and
                    round towers along the ridge, the lighthouse on the point, white houses below; hazy
                    blue-violet, brighter along the top where the low sun catches it
Usage:
  uv run --with numpy --with pillow python -I tools/make-tossa-textures.py assets/Images
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out = Path(sys.argv[1])
rng = np.random.default_rng(5)
SS = 4  # supersampling for smooth edges


def canvas(w, h):
    return Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))


def down(img, w, h):
    return img.resize((w, h), Image.LANCZOS)


# ── Seagull wingbeat ──

def gull_frame(phase):
    """phase 0..1 over one wingbeat; 0 = wings high."""
    w, h = 256, 128
    img = canvas(w, h)
    d = ImageDraw.Draw(img)
    s = SS
    cx, cy = w / 2 * s, h * 0.55 * s
    beat = math.cos(phase * 2 * math.pi)  # 1 high, -1 low
    shoulder = math.radians(8 + 30 * beat)  # inner wing angle above horizontal
    wrist = math.radians(-18 + 26 * beat * 0.6)  # outer wing angle (the "M" droops the hand)
    inner, outer = 46 * s, 62 * s
    for side in (-1, 1):
        sx, sy = cx + side * 6 * s, cy - 2 * s
        ex = sx + side * inner * math.cos(shoulder)
        ey = sy - inner * math.sin(shoulder)
        tx = ex + side * outer * math.cos(wrist)
        ty = ey - outer * math.sin(wrist)
        # Inner wing: broad, white-grey.
        chord_in, chord_out = 15 * s, 10 * s
        d.polygon([(sx, sy - chord_in * 0.45), (ex, ey - chord_out * 0.5), (ex, ey + chord_out * 0.55), (sx, sy + chord_in * 0.6)], fill=(236, 238, 242, 255))
        # Outer wing: narrowing to the tip, grey, the last third black.
        mx, my = ex + (tx - ex) * 0.62, ey + (ty - ey) * 0.62
        d.polygon([(ex, ey - chord_out * 0.5), (mx, my - 4 * s), (mx, my + 5 * s), (ex, ey + chord_out * 0.55)], fill=(196, 200, 208, 255))
        d.polygon([(mx, my - 4 * s), (tx, ty), (mx, my + 5 * s)], fill=(30, 30, 34, 255))
        # A soft grey trailing edge on the inner wing.
        d.line([(sx, sy + chord_in * 0.6), (ex, ey + chord_out * 0.55)], fill=(170, 174, 182, 255), width=2 * s)
    # Body (seen from below and ahead): a white oval, a pale head, a yellow beak.
    d.ellipse([cx - 9 * s, cy - 10 * s, cx + 9 * s, cy + 14 * s], fill=(246, 246, 248, 255))
    d.ellipse([cx - 6 * s, cy - 18 * s, cx + 6 * s, cy - 6 * s], fill=(250, 250, 252, 255))
    d.polygon([(cx - 2 * s, cy - 17 * s), (cx + 2 * s, cy - 17 * s), (cx, cy - 23 * s)], fill=(232, 190, 60, 255))
    # Tail.
    d.polygon([(cx - 6 * s, cy + 12 * s), (cx + 6 * s, cy + 12 * s), (cx + 4 * s, cy + 22 * s), (cx - 4 * s, cy + 22 * s)], fill=(236, 236, 240, 255))
    return down(img, w, h)


sheet = Image.new('RGBA', (1024, 256), (0, 0, 0, 0))
for i in range(8):
    frame = gull_frame(i / 8)
    sheet.paste(frame, ((i % 4) * 256, (i // 4) * 128))
sheet.save(out / 'gull-flap.png')

# ── Sun glint ──

n = 64
y, x = np.mgrid[0:n, 0:n] + 0.5
u, v = (x - n / 2) / (n / 2), (y - n / 2) / (n / 2)
r = np.hypot(u, v)
core = np.exp(-(r / 0.16) ** 2)
rays = np.exp(-(np.abs(u) / 0.045) ** 2) * np.clip(1 - np.abs(v), 0, 1) ** 2.2
rays += np.exp(-(np.abs(v) / 0.045) ** 2) * np.clip(1 - np.abs(u), 0, 1) ** 2.2
glow = np.exp(-(r / 0.45) ** 2) * 0.25
a = np.clip(core + rays * 0.9 + glow, 0, 1)
rgba = np.zeros((n, n, 4), np.uint8)
rgba[..., :3] = 255
rgba[..., 3] = (a * 255).astype(np.uint8)
Image.fromarray(rgba, 'RGBA').save(out / 'sun-glint.png')

# The same glint out of focus, for How Deep Is Your Love (owner, 2026-12-19: the crisp one was too
# sharp for that song): a wider core, short faint rays, more halo.
core = np.exp(-(r / 0.3) ** 2) * 0.8
rays = np.exp(-(np.abs(u) / 0.13) ** 2) * np.clip(1 - np.abs(v) / 0.75, 0, 1) ** 2.2
rays += np.exp(-(np.abs(v) / 0.13) ** 2) * np.clip(1 - np.abs(u) / 0.75, 0, 1) ** 2.2
glow = np.exp(-(r / 0.55) ** 2) * 0.35
a = np.clip(core + rays * 0.3 + glow, 0, 1) * np.clip((1 - r) / 0.15, 0, 1)
rgba[..., 3] = (a * 255).astype(np.uint8)
Image.fromarray(rgba, 'RGBA').save(out / 'sun-glint-soft.png')

# ── Dolphin ──

def smooth_path(points, n=200):
    """Catmull-Rom through the control points, returned as pixel tuples."""
    P = np.array(points, float)
    P = np.vstack([P[0], P, P[-1]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n // (len(P) - 3), endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2])
    return [(float(x) * SS, float(y) * SS) for x, y in out]


def dolphin():
    w, h = 512, 256
    s = SS
    # Profile, nose to the right: the short beak, the melon, the back, the tail stock, then the belly.
    back = [(452, 134), (430, 128), (412, 122), (404, 112), (380, 100), (330, 92), (270, 94), (200, 106), (140, 120), (96, 128), (74, 130)]
    belly = [(74, 136), (100, 140), (150, 150), (220, 162), (290, 166), (350, 160), (400, 148), (430, 140), (452, 136)]
    img = canvas(w, h)
    d = ImageDraw.Draw(img)
    outline = smooth_path(back) + smooth_path(belly)
    d.polygon(outline, fill=(88, 106, 128, 255))
    # Pale belly and throat.
    pale = [(440, 138), (400, 146), (340, 156), (270, 160), (210, 156), (260, 150), (330, 146), (390, 138), (430, 136)]
    d.polygon(smooth_path(pale), fill=(200, 208, 216, 255))
    # Dorsal fin: tall, swept back.
    d.polygon(smooth_path([(270, 96), (250, 70), (226, 50), (214, 48), (222, 66), (218, 90), (205, 104)]), fill=(76, 92, 112, 255))
    # Pectoral flipper.
    d.polygon(smooth_path([(352, 152), (334, 172), (318, 186), (322, 172), (336, 152)]), fill=(76, 92, 112, 255))
    # Tail flukes.
    d.polygon(smooth_path([(80, 130), (52, 112), (26, 98), (36, 118), (44, 133), (36, 150), (26, 170), (52, 154), (80, 136)]), fill=(80, 96, 116, 255))
    # Eye and mouth line.
    d.ellipse([414 * s, 126 * s, 420 * s, 132 * s], fill=(20, 24, 30, 255))
    d.line([(452 * s, 135 * s), (424 * s, 137 * s)], fill=(60, 72, 88, 255), width=s)
    img = img.filter(ImageFilter.GaussianBlur(0.6 * s))
    return down(img, w, h)


dolphin().save(out / 'dolphin.png')

# ── Sailboat (backlit) ──

def sailboat():
    w, h = 256, 256
    s = SS
    img = canvas(w, h)
    d = ImageDraw.Draw(img)
    dark = (34, 28, 40, 255)
    rim = (255, 170, 90, 255)
    # Hull.
    hull = [(52 * s, 196 * s), (212 * s, 196 * s), (190 * s, 222 * s), (76 * s, 222 * s)]
    d.polygon(hull, fill=dark)
    # Mast.
    d.rectangle([126 * s, 40 * s, 130 * s, 198 * s], fill=dark)
    # Mainsail (aft, toward the left) and jib (forward).
    d.polygon([(124 * s, 44 * s), (124 * s, 188 * s), (62 * s, 188 * s)], fill=(60, 48, 62, 255))
    d.polygon([(132 * s, 52 * s), (132 * s, 188 * s), (200 * s, 190 * s)], fill=(70, 56, 68, 255))
    # Warm rim along the sails' sunward edges.
    d.line([(124 * s, 44 * s), (62 * s, 188 * s)], fill=rim, width=3 * s)
    d.line([(132 * s, 52 * s), (200 * s, 190 * s)], fill=rim, width=3 * s)
    d.line([(52 * s, 196 * s), (212 * s, 196 * s)], fill=rim, width=2 * s)
    return down(img, w, h)


sailboat().save(out / 'sailboat.png')

# ── The headland: Tossa's Vila Vella ──

def headland():
    w, h = 2048, 256
    # Ridge height (pixels from the bottom) along the strip: rising from the bay on the left to the
    # headland, a dip, the walled hill and the point, dropping into the sea on the right.
    xs = np.arange(w)
    k = xs / w
    ridge = 14 + 26 * np.clip((k - 0.04) / 0.4, 0, 1) ** 1.4
    ridge += 92 * np.exp(-((k - 0.66) / 0.12) ** 2)
    ridge += 52 * np.exp(-((k - 0.87) / 0.05) ** 2)
    ridge *= np.clip((0.985 - k) / 0.05, 0, 1) ** 0.6  # the cliff at the point
    ridge *= np.clip(k / 0.04, 0, 1)
    ridge += np.convolve(rng.normal(0, 1.6, w), np.ones(9) / 9, 'same')
    ridge = np.maximum(ridge, 0)
    top = ridge.copy()

    def structure(x0, x1, height):
        top[x0:x1] = np.maximum(top[x0:x1], ridge[x0:x1].max() + height)

    # The walls: a crenellated run along the ridge with round towers.
    wall_start, wall_end = int(0.5 * w), int(0.84 * w)
    for x in range(wall_start, wall_end):
        crest = ridge[x] + 13
        if (x // 6) % 2 == 0:
            crest += 3
        top[x] = max(top[x], crest)
    for tx in np.linspace(wall_start + 20, wall_end - 30, 7):
        tx = int(tx)
        tw = 22
        structure(tx - tw // 2, tx + tw // 2, 30 + (tx % 3) * 4)
        for mx in range(tx - tw // 2, tx + tw // 2, 7):
            top[mx:mx + 3] += 4
    # The church tower and the lighthouse on the point.
    structure(int(0.64 * w), int(0.64 * w) + 14, 40)
    lx = int(0.872 * w)
    structure(lx - 7, lx + 7, 58)
    structure(lx - 12, lx + 12, 40)

    Y = np.arange(h)[:, None]
    hgt = h - Y  # height above the bottom, per row
    solid = hgt <= top[None, :]
    a = solid.astype(float)
    # Haze: blue-violet, warmer and lighter along the top edge where the low sun catches it.
    depth = np.clip((top[None, :] - hgt) / 40, 0, 1)
    base = np.array([0.36, 0.38, 0.52])
    lit = np.array([0.95, 0.72, 0.52])
    rgb = base[None, None, :] * (0.8 + 0.2 * depth[..., None]) + (lit - base)[None, None, :] * (1 - depth[..., None]) ** 3 * 0.6
    # Houses: small pale blocks low on the slope, with a few warm windows.
    house = np.zeros((h, w), bool)
    for _ in range(140):
        hx = int(rng.uniform(0.2, 0.56) * w)
        hw, hh = int(rng.uniform(4, 9)), int(rng.uniform(4, 7))
        base_y = int(rng.uniform(2, max(4, ridge[hx] * 0.55)))
        y0, y1 = h - base_y - hh, h - base_y
        house[max(0, y0):y1, hx:hx + hw] = True
    house &= solid
    rgb[house] = rgb[house] * 0.4 + np.array([0.82, 0.78, 0.76]) * 0.6
    # Pines on the slope: darker dabs.
    for _ in range(700):
        px = int(rng.uniform(0.04, 0.97) * w)
        py = h - int(rng.uniform(0, ridge[px]))
        r = rng.uniform(1.2, 3)
        yy, xx = np.ogrid[-6:7, -6:7]
        m = (xx ** 2 + yy ** 2) <= r * r
        ys, xs2 = slice(max(0, py - 6), min(h, py + 7)), slice(max(0, px - 6), min(w, px + 7))
        sub = m[: ys.stop - ys.start, : xs2.stop - xs2.start] & solid[ys, xs2]
        rgb[ys, xs2][sub] *= 0.9
    # Soften the silhouette a touch.
    img = Image.fromarray(np.dstack([np.clip(rgb * 255, 0, 255), a * 255]).astype(np.uint8), 'RGBA')
    return img.filter(ImageFilter.GaussianBlur(0.7))


headland().save(out / 'tossa-headland.png')
print('wrote', [p.name for p in sorted(out.glob('*')) if p.stem in ('gull-flap', 'sun-glint', 'dolphin', 'sailboat', 'tossa-headland')])
