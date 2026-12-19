"""Demasiado: the falling leaf, the flame-jet sprite sheet, the thumpers' shockwave ring and the ringed planet.

  leaf.png         128×128 pale leaf (tinted by the particle color): pointed oval blade, soft serrated edge,
                   darker midrib and side veins, a short stem
  flare-flame.png  512×512 sprite sheet, 4×4 frames of 128 px: a flickering flame tongue, white-hot
                   core fading to a soft rim; each frame bends and stretches differently (additive blend)
  shock-ring.png   256×256 white ring with soft inner and outer edges (tinted by the material)
  planet-bands.png 1024×512 equirectangular gas-giant surface: cream, gold, amber and rust bands
                   with turbulent edges and a pale storm, for the epic section's planet (sphere UVs)
  planet-ring.png  1024×1024 planetary ring seen from above: many fine bands with gaps between
                   0.6 and 0.98 of the radius, transparent inside and out
  string-blur.png  64×512 a vibrating guitar string as the eye sees it: a spindle, widest in the
                   middle, brightest along its two edges where the string turns back (strings.ts)
  glow-line.png    32×256 a soft glowing line, fading at both ends (the strings' cores)
  feather.png      64×512 one feather of the wings of fire: a long blade, pointed at the top (the
                   tip), with a bright quill and softer barbs (wings.ts)
  hero-beam.png    64×256 the pillar of light on the guitarist: solid at the bottom, fading out
                   toward the top, soft across (heroLight.ts)
Usage:
  uv run --with numpy --with pillow python -I tools/make-demasiado-textures.py assets/Images
"""
import sys
import numpy as np
from pathlib import Path
from PIL import Image

out = Path(sys.argv[1])
rng = np.random.default_rng(7)


def grid(n):
    c = (np.arange(n) + 0.5) / n * 2 - 1
    return np.meshgrid(c, c)  # x right, y down


def save(alpha, rgb, name):
    rgba = np.zeros(alpha.shape + (4,), np.uint8)
    rgba[..., :3] = (np.clip(rgb, 0, 1) * 255).astype(np.uint8)
    rgba[..., 3] = (np.clip(alpha, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(rgba).save(out / name)


# ── Leaf ──
n = 128
x, y = grid(n)
v = -y  # along the leaf: -1 stem end → +1 tip
half = 0.48 * np.sqrt(np.clip(1 - v**2, 0, 1)) * (1 - 0.25 * v)  # pointed oval, wider near the stem
teeth = 0.035 * np.sin((v + 1) * 22)
edge = half + teeth * (half > 0.05)
blade = np.clip((edge - np.abs(x)) / 0.04, 0, 1) * (v > -0.86) * (v < 0.97)
stem = np.clip((0.022 - np.abs(x)) / 0.012, 0, 1) * (v <= -0.8) * (v > -0.99)
alpha = np.maximum(blade, stem)
vein = np.clip(1 - np.abs(x) / 0.02, 0, 1)
side =np.clip(1 - np.abs(((v - np.abs(x) * 0.8) % 0.3) - 0.15) / 0.02, 0, 1) * (np.abs(x) < edge - 0.04)
shade = 1 - 0.35 * np.maximum(vein, side * 0.6) - 0.15 * np.abs(x) / 0.5
save(alpha, np.stack([shade] * 3, -1), 'leaf.png')

# ── Flame sprite sheet ──
tile, cols = 128, 4
sheet_a = np.zeros((tile * cols, tile * cols))
sheet_rgb = np.zeros((tile * cols, tile * cols, 3))
x, y = grid(tile)
up = -y  # -1 bottom (base of the flame) → +1 top
for f in range(cols * cols):
    ph = f / (cols * cols) * 2 * np.pi
    bend = 0.12 * np.sin(ph + up * 2.5) * (up + 1) / 2 + 0.05 * np.sin(3 * ph + up * 6) * (up + 1) / 2
    stretch = 1 + 0.12 * np.sin(2 * ph)
    t = np.clip((up + 1) / 2 / stretch, 0, 1.2)  # 0 base → 1 tip
    width = 0.42 * np.sqrt(np.clip(t, 0, 1)) * np.clip(1 - t, 0, 1) ** 0.8 * 2.6 + 0.02
    d = np.abs(x - bend) / np.maximum(width, 1e-3)
    body = np.clip(1 - d, 0, 1) ** 1.2 * np.clip(1 - (t - 0.75) / 0.3, 0, 1) * np.clip((up + 0.98) / 0.08, 0, 1)
    flick = 1 + 0.15 * np.sin(9 * x + 7 * up + 5 * ph)
    a = np.clip(body * flick, 0, 1)
    core = np.clip(1 - d / 0.45, 0, 1) * np.clip(1 - t / 0.7, 0, 1)
    rgb = np.stack([np.ones_like(a), 0.55 + 0.45 * core, 0.25 + 0.75 * core**1.5], -1)
    r, c = divmod(f, cols)
    sheet_a[r * tile:(r + 1) * tile, c * tile:(c + 1) * tile] = a
    sheet_rgb[r * tile:(r + 1) * tile, c * tile:(c + 1) * tile] = rgb
save(sheet_a, sheet_rgb, 'flare-flame.png')

# ── Shockwave ring ──
n = 256
x, y = grid(n)
r = np.sqrt(x**2 + y**2)
ring = np.clip(1 - np.abs(r - 0.86) / 0.1, 0, 1) ** 1.6 + 0.25 * np.clip(1 - np.abs(r - 0.7) / 0.18, 0, 1) ** 2
save(np.clip(ring, 0, 1) * (r < 0.99), np.ones((n, n, 3)), 'shock-ring.png')

# ── Planet ──
h, w = 512, 1024
lat = (np.arange(h) + 0.5) / h  # 0 north pole → 1 south pole
lon = (np.arange(w) + 0.5) / w * 2 * np.pi
LAT, LON = np.meshgrid(lat, lon, indexing='ij')
warp = 0.012 * np.sin(LON * 3 + LAT * 40) + 0.008 * np.sin(LON * 7 - LAT * 90) + 0.004 * np.sin(LON * 19 + LAT * 200)
b = LAT + warp
palette = np.array([[0.96, 0.9, 0.74], [0.92, 0.74, 0.45], [0.8, 0.55, 0.28], [0.62, 0.36, 0.2], [0.95, 0.82, 0.55], [0.72, 0.48, 0.3]])
bands = np.sin(b * 38) * 0.5 + np.sin(b * 91 + 1.3) * 0.3 + np.sin(b * 17 + 0.4) * 0.6
idx = (bands - bands.min()) / (bands.max() - bands.min()) * (len(palette) - 1)
i0 = np.floor(idx).astype(int)
i1 = np.minimum(i0 + 1, len(palette) - 1)
f = (idx - i0)[..., None]
rgb = palette[i0] * (1 - f) + palette[i1] * f
storm = np.exp(-(((LON - 4.0) / 0.22) ** 2 + ((LAT - 0.62) / 0.035) ** 2))
rgb = rgb * (1 - 0.6 * storm[..., None]) + np.array([1, 0.95, 0.85]) * 0.6 * storm[..., None]
rgb *= (0.75 + 0.25 * np.sin(LAT * np.pi))[..., None]  # darker toward the poles
save(np.ones((h, w)), rgb, 'planet-bands.png')

n = 1024
x, y = grid(n)
r = np.sqrt(x**2 + y**2)
fine = 0.55 + 0.25 * np.sin(r * 260) + 0.2 * np.sin(r * 97 + 1.1)
gaps = np.clip(np.abs(r - 0.8) / 0.012, 0, 1) * np.clip(np.abs(r - 0.69) / 0.006, 0, 1)
inside = np.clip((r - 0.6) / 0.02, 0, 1) * np.clip((0.98 - r) / 0.02, 0, 1)
a = np.clip(fine, 0, 1) * gaps * inside * (0.55 + 0.45 * np.clip((r - 0.6) / 0.25, 0, 1))
tone = np.stack([0.95 + 0 * r, 0.82 - 0.15 * (r - 0.6), 0.6 - 0.2 * (r - 0.6)], -1)
save(a, tone, 'planet-ring.png')


def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ── Vibrating string ──
W, H = 64, 512
yy, xx = np.mgrid[0:H, 0:W]
ax = np.abs((xx + 0.5) / W * 2 - 1)
t = (yy + 0.5) / H
half = 0.04 + 0.92 * np.sin(np.pi * t)  # the standing wave's envelope
u = ax / half
blur = smooth(1.0, 0.9, u) * (0.3 + 0.7 * u**3)
save(blur * smooth(0, 0.03, t) * smooth(1, 0.97, t), np.ones((H, W, 3)), 'string-blur.png')

# ── Glowing line ──
W, H = 32, 256
yy, xx = np.mgrid[0:H, 0:W]
ax = np.abs((xx + 0.5) / W * 2 - 1)
t = (yy + 0.5) / H
line = np.exp(-((ax / 0.16) ** 2)) + 0.35 * np.exp(-((ax / 0.55) ** 2))
save(np.clip(line, 0, 1) * smooth(0, 0.06, t) * smooth(1, 0.94, t), np.ones((H, W, 3)), 'glow-line.png')

# ── Feather ──
W, H = 64, 512
yy, xx = np.mgrid[0:H, 0:W]
ax = np.abs((xx + 0.5) / W * 2 - 1)
t = 1 - (yy + 0.5) / H  # 0 at the root (image bottom), 1 at the tip (image top)
half = 0.06 + 0.9 * np.sin(np.pi * np.clip(t, 0, 1) ** 0.75) ** 0.8
u = ax / half
vane = smooth(1.0, 0.7, u) * (0.35 + 0.3 * (1 - u))
barbs = 0.12 * np.sin(60 * t + 9 * u) * smooth(1.0, 0.5, u)
quill = np.exp(-((ax / 0.07) ** 2)) * smooth(1.0, 0.8, t)
save(np.clip(vane + barbs + 0.6 * quill, 0, 1) * smooth(0, 0.03, t), np.ones((H, W, 3)), 'feather.png')

# ── Hero beam ──
W, H = 64, 256
yy, xx = np.mgrid[0:H, 0:W]
ax = np.abs((xx + 0.5) / W * 2 - 1)
t = 1 - (yy + 0.5) / H  # 0 at the bottom, 1 at the top
beam = np.exp(-((ax / 0.22) ** 2)) + 0.4 * np.exp(-((ax / 0.6) ** 2))
save(np.clip(beam, 0, 1) * (1 - smooth(0.15, 1.0, t)) * smooth(1.0, 0.85, ax), np.ones((H, W, 3)), 'hero-beam.png')
