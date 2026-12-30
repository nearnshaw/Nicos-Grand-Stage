"""Swallows over the venue before the show (src/show/swallows.ts).

  swallow.png   1024×512 sheet, 4 × 2 frames of 256×256: a swallow's silhouette seen from straight
                below, head up, in dark blue-black. Long pointed crescent wings, a deeply forked tail.
                Row 0, one wingbeat: 0 wings wide open (the glide), 1 and 3 half raised, 2 fully raised
                (the wings foreshortened, hands forward). Row 1, wing shapes: 4 swept back, 5 tucked
                for a dive (an arrow, tail closed), 6 spread forward to brake (tail fanned), 7 one wing
                swept (the image's left wing, the bird's right seen from below) in a hard turn.
Usage:
  uv run --with numpy --with pillow python -I tools/make-swallow-textures.py assets/Images
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

out = Path(sys.argv[1])
SS = 4  # supersampling for smooth edges
CELL = 256
INK = (16, 18, 28, 255)


def bezier(p0, p1, p2, t):
    a = (1 - t) ** 2
    b = 2 * (1 - t) * t
    c = t ** 2
    return np.array([a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]])


def wing(d, cx, cy, side, span, wrist_sweep, tip_sweep):
    """One wing, as a crescent: a curved spine from the shoulder through the wrist to the tip, with a
    chord that narrows to a point. Sweeps are degrees back from straight out (negative = forward)."""
    s = SS
    root = np.array([cx + side * 7 * s, cy - 8 * s])
    a1, a2 = math.radians(wrist_sweep), math.radians(tip_sweep)
    l1, l2 = 36 * s * span, 54 * s * span  # shortish, a swallow's wing rather than a swift's sickle
    wrist = root + np.array([side * l1 * math.cos(a1), l1 * math.sin(a1)])
    tip = wrist + np.array([side * l2 * math.cos(a2), l2 * math.sin(a2)])
    lead, trail = [], []
    n = 40
    for i in range(n + 1):
        t = i / n
        p = bezier(root, wrist, tip, t)
        q = bezier(root, wrist, tip, min(1, t + 0.01)) - bezier(root, wrist, tip, max(0, t - 0.01))
        q /= np.linalg.norm(q) + 1e-9
        back = np.array([-q[1], q[0]]) * side  # the normal toward the tail
        if back[1] < 0:
            back = -back
        chord = (42 * (1 - t) ** 0.7 + 0.6) * s  # broad, the hand narrowing late
        lead.append(tuple(p - back * chord * 0.25))
        trail.append(tuple(p + back * chord * 0.75))
    d.polygon(lead + trail[::-1], fill=INK)


def tail(d, cx, cy, fork):
    """The forked tail: a short wedge splitting into two long streamers, `fork` degrees off the axis,
    with a deep notch between them."""
    s = SS
    base = cy + 14 * s
    for side in (-1, 1):
        a = math.radians(fork)
        length = 64 * s
        tx = cx + side * (6 * s + length * math.sin(a))
        ty = base + length * math.cos(a)
        notch = (cx, base + 26 * s)
        d.polygon([(cx, base - 4 * s), (cx + side * 7.5 * s, base), (tx + side * 1.2 * s, ty), (tx - side * 1.8 * s, ty - 5 * s), notch], fill=INK)


def body(d, cx, cy):
    """A stout teardrop: the round head flowing into a broad chest, narrowing to the tail."""
    s = SS
    d.ellipse([cx - 8 * s, cy - 42 * s, cx + 8 * s, cy - 26 * s], fill=INK)  # head
    d.polygon([(cx - 7.8 * s, cy - 33 * s), (cx - 10.5 * s, cy - 14 * s), (cx - 9 * s, cy + 2 * s), (cx - 6 * s, cy + 16 * s),
               (cx + 6 * s, cy + 16 * s), (cx + 9 * s, cy + 2 * s), (cx + 10.5 * s, cy - 14 * s), (cx + 7.8 * s, cy - 33 * s)], fill=INK)
    d.polygon([(cx - 2.5 * s, cy - 41 * s), (cx + 2.5 * s, cy - 41 * s), (cx, cy - 46 * s)], fill=INK)  # beak


def frame(left, right, fork):
    """left / right: (span, wrist_sweep, tip_sweep) for the image's left and right wing."""
    img = Image.new('RGBA', (CELL * SS, CELL * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy = CELL / 2 * SS, CELL * 0.43 * SS
    wing(d, cx, cy, -1, *left)
    wing(d, cx, cy, 1, *right)
    tail(d, cx, cy, fork)
    body(d, cx, cy)
    return img.resize((CELL, CELL), Image.LANCZOS)


OPEN = (1.0, 4, 26)
FRAMES = [
    (OPEN, OPEN, 9),  # 0 wings wide open
    ((0.8, 0, 30), (0.8, 0, 30), 9),  # 1 half raised
    ((0.55, -12, 8), (0.55, -12, 8), 9),  # 2 fully raised, hands forward
    ((0.8, 8, 40), (0.8, 8, 40), 9),  # 3 half raised, coming back
    ((0.88, 24, 56), (0.88, 24, 56), 7),  # 4 swept back
    ((0.66, 44, 76), (0.66, 44, 76), 3),  # 5 tucked for a dive
    ((1.0, -10, 10), (1.0, -10, 10), 22),  # 6 spread forward to brake
    ((0.7, 36, 66), OPEN, 12),  # 7 one wing swept
]

sheet = Image.new('RGBA', (CELL * 4, CELL * 2), (0, 0, 0, 0))
for i, (left, right, fork) in enumerate(FRAMES):
    sheet.paste(frame(left, right, fork), ((i % 4) * CELL, (i // 4) * CELL))
sheet.save(out / 'swallow.png')
print('wrote', out / 'swallow.png')
