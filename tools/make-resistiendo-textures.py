"""Resistiendo: the pendulum's blade, the eyes in the dark, the giant eye and the floor's veins.

  pendulum-blade.png  512×256 crescent blade, dark steel with a bright honed edge along its lower arc
                      (also its emissive texture, so a glint lights the edge, not the body)
  eyeshine.png        64×64   one eye catching light in the dark: soft oval glow, hot core, faint pupil,
                      white (tinted by the material)
  beast-eye.png       512×256 the giant eye's white: a pointed almond, bloodshot amber, a dark lid rim
  beast-iris.png      256×256 its iris: fiery striations around a black vertical slit, round cutout
  beast-lids.png      1024×1024 its eyelids in 32 frames (4 columns × 8 rows of 256×128, read left to
                      right, top to bottom), closed to open. Each frame covers the white's almond (drawn
                      4 % larger) except the opening, an almond of the same shape scaled to the frame's
                      openness, so the lids close over a round iris instead of squashing it
  veins.png           1024×1024 a cracked-ground network of thin glowing lines, white on transparent,
                      fading out toward the edges so the floor plane has no visible border
Usage:
  uv run --with numpy --with pillow python -I tools/make-resistiendo-textures.py assets/Images
"""
import sys
import numpy as np
from pathlib import Path
from PIL import Image

out = Path(sys.argv[1])
rng = np.random.default_rng(23)


def save(alpha, rgb, name):
    rgba = np.zeros(alpha.shape + (4,), np.uint8)
    rgba[..., :3] = np.clip(rgb * 255, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(out / name)


def smooth_noise(h, w, cells, octaves=4):
    """Value noise summed over octaves, 0..1."""
    total = np.zeros((h, w))
    amp, norm = 1.0, 0.0
    for o in range(octaves):
        cy, cx = cells * 2 ** o + 1, cells * 2 ** o + 1
        g = rng.random((cy + 1, cx + 1))
        ys = np.linspace(0, cy - 1, h, endpoint=False)
        xs = np.linspace(0, cx - 1, w, endpoint=False)
        y0, x0 = ys.astype(int), xs.astype(int)
        fy, fx = ys - y0, xs - x0
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0] * (1 - fx) + g[y0][:, x0 + 1] * fx
        b = g[y0 + 1][:, x0] * (1 - fx) + g[y0 + 1][:, x0 + 1] * fx
        total += amp * (a * (1 - fy)[:, None] + b * fy[:, None])
        norm += amp
        amp *= 0.5
    return total / norm


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ── Pendulum blade: the region inside the lower circle and outside the upper one ──
H, W = 256, 512
y, x = np.mgrid[0:H, 0:W].astype(float)
# The lower circle is the more curved one, so the two arcs meet at the horns, 250 px either side.
outer = np.hypot(x - 256, y + 72) - 300  # < 0 inside; its arc is the blade's honed lower edge
inner = np.hypot(x - 256, y + 875) - 1000  # > 0 outside; its arc is the blade's back
alpha = smoothstep(1.5, -1.5, outer) * smoothstep(-1.5, 1.5, inner)
edge = np.exp(-np.maximum(0, -outer) / 7)  # bright band along the lower arc
grain = smooth_noise(H, W, 24) * 0.25
body = 0.16 + grain * 0.5 + 0.12 * (1 - y / H)
shade = np.clip(body + edge * 0.85, 0, 1)
rgb = np.stack([shade * 0.92, shade * 0.96, shade * 1.0], -1)
save(alpha, rgb, 'pendulum-blade.png')

# ── Eyeshine: an animal's eyes catching light in the dark. A soft oval glow with a hot core and a
# faint pupil shadow, white (tinted by the material); no hard outline ──
S = 64
y, x = np.mgrid[0:S, 0:S].astype(float)
dx, dy = (x - 31.5) / 31.5, (y - 31.5) / 31.5
r = np.hypot(dx / 0.8, dy)  # slightly taller than wide
core = smoothstep(0.42, 0.3, r)
halo = np.exp(-(r / 0.42) ** 2 * 1.6) * 0.7
pupil = np.exp(-(dx / 0.1) ** 2 - (dy / 0.35) ** 2) * 0.35
glint = np.exp(-((dx + 0.12) ** 2 + (dy + 0.14) ** 2) / 0.006) * 0.6
alpha = np.clip(np.maximum(core, halo) * smoothstep(1.0, 0.75, np.hypot(dx, dy)), 0, 1)
bright = np.clip(core * (1 - pupil) + halo * 0.6 + glint, 0, 1)
save(alpha, np.stack([bright] * 3, -1), 'eyeshine.png')

# ── The giant eye's white: pointed almond (half-height 1 − u²), amber, bloodshot, dark rim ──
H, W = 256, 512
y, x = np.mgrid[0:H, 0:W].astype(float)
u = (x - 255.5) / 254
v = (y - 127.5) / 126
almond = np.clip(1 - u * u, 0, 1)
inside = (np.abs(v) <= almond) & (np.abs(u) < 1)
depth = np.where(inside, 1 - np.abs(v) / np.maximum(almond, 1e-3), 0)  # 1 at the centre line, 0 at the lid
n = smooth_noise(H, W, 10)
veins = np.zeros((H, W))
for _ in range(26):  # bloodshot veins creeping in from the lids
    side = rng.choice([-1, 1])
    px, py = rng.uniform(-0.95, 0.95), side * 1.0
    for step in range(60):
        cx, cy = 255.5 + px * 254, 127.5 + py * 126
        veins += np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * 2.2 ** 2)) * (1 - step / 60)
        px += rng.normal(0, 0.012)
        py -= side * 0.012 + rng.normal(0, 0.006)
veins = np.clip(veins, 0, 1)
base = np.stack([0.95 * depth + 0.3, 0.62 * depth + 0.12, 0.12 * depth + 0.03], -1) * (0.8 + 0.4 * n[..., None])
base = base * (1 - veins[..., None] * 0.8) + veins[..., None] * np.array([0.7, 0.04, 0.02])
lid = smoothstep(0.25, 0.0, depth)[..., None]  # the rim darkens into the lid
rgb = base * (1 - lid * 0.92)
alpha = inside.astype(float)
save(alpha, rgb, 'beast-eye.png')

# ── Its iris: fiery striations, a vertical slit pupil, round cutout ──
S = 256
y, x = np.mgrid[0:S, 0:S].astype(float)
dx, dy = (x - 127.5) / 126, (y - 127.5) / 126
r = np.hypot(dx, dy)
a = np.arctan2(dy, dx)
stri = 0.5 + 0.5 * np.sin(a * 60 + smooth_noise(S, S, 6) * 9)
heat = np.clip(1.1 - r * 0.9, 0, 1)
rgb = np.stack([1.0 * heat + 0.15, 0.55 * heat * (0.6 + 0.4 * stri), 0.06 * heat], -1)
rgb *= (0.75 + 0.25 * stri)[..., None]
ring = smoothstep(0.86, 1.0, r)  # dark limbal ring
rgb *= (1 - ring * 0.85)[..., None]
slit_w = 0.16 * np.sqrt(np.clip(1 - dy * dy, 0, 1))  # a vertical slit, pointed at both ends
pupil = smoothstep(0.02, -0.02, np.abs(dx) - slit_w)
rgb *= (1 - pupil * 0.97)[..., None]
alpha = (r <= 1).astype(float)
save(alpha, rgb, 'beast-iris.png')

# ── Its eyelids: 32 frames from closed to open ──
FW, FH, COLS, ROWS = 256, 128, 4, 8
y, x = np.mgrid[0:FH, 0:FW].astype(float)
u = (x - 127.5) / 125.5
v = (y - 63.5) / 61.5
s = 1 / 1.04  # the white's almond inside the lids' plane
big = smoothstep(0.02, -0.02, np.abs(v) - np.clip(1 - u * u, 0, 1)) * (np.abs(u) < 1)
white_h = s * np.clip(1 - (u / s) ** 2, 0, 1)  # the white's half-height at u
skin_n = smooth_noise(FH, FW, 12)
sheet_rgb = np.zeros((FH * ROWS, FW * COLS, 3))
sheet_a = np.zeros((FH * ROWS, FW * COLS))
for i in range(COLS * ROWS):
    k = i / (COLS * ROWS - 1)
    edge = np.abs(v) - k * white_h  # > 0 on the lid
    lid = big * smoothstep(-0.015, 0.015, edge)
    if k == 0:
        lid = big
    rim = np.exp(-np.maximum(0, edge) / 0.05) * (k > 0)  # wet red rim along the lids' edge
    folds = 0.5 + 0.5 * np.sin(edge * 90 + skin_n * 6)  # creases following the edge
    shade = 0.06 + 0.05 * skin_n + 0.02 * folds
    seam = np.exp(-(v / 0.03) ** 2) * (1 - k) * 0.6  # where the closed lids meet
    rgb = np.stack([shade * 1.6 + rim * 0.45, shade * 0.7 + rim * 0.07, shade * 0.6 + rim * 0.04], -1)
    rgb *= (1 - seam)[..., None]
    r0, c0 = (i // COLS) * FH, (i % COLS) * FW
    sheet_rgb[r0:r0 + FH, c0:c0 + FW] = rgb
    sheet_a[r0:r0 + FH, c0:c0 + FW] = lid
save(sheet_a, sheet_rgb, 'beast-lids.png')

# ── Veins in the ground: Voronoi cracks (F2 − F1 small), warped, fading toward the edges ──
S = 1024
y, x = np.mgrid[0:S, 0:S].astype(float) / S
warp = 0.035
wx = x + (smooth_noise(S, S, 4) - 0.5) * warp * 2
wy = y + (smooth_noise(S, S, 4) - 0.5) * warp * 2
pts = rng.random((150, 2))
f1 = np.full((S, S), 9.0)
f2 = np.full((S, S), 9.0)
for px, py in pts:
    d = np.hypot(wx - px, wy - py)
    f2 = np.where(d < f1, f1, np.minimum(f2, d))
    f1 = np.minimum(f1, d)
crack = f2 - f1
line = np.exp(-crack / 0.0035)  # thin bright core
halo = np.exp(-crack / 0.012) * 0.35
flicker = 0.55 + 0.45 * smooth_noise(S, S, 8)  # some cracks glow more than others
edge = np.clip(1 - np.hypot(x - 0.5, y - 0.5) / 0.5, 0, 1) ** 0.7
alpha = np.clip((line + halo) * flicker * edge, 0, 1)
save(alpha, np.ones((S, S, 3)), 'veins.png')

print('wrote', [p.name for p in sorted(out.glob('*.png')) if p.stem in
                ('pendulum-blade', 'eyeshine', 'beast-eye', 'beast-iris', 'beast-lids', 'veins')])
