"""5 años después: the liquid light show's oil blobs and the rain.

  oil-blobs.png   1024×1024 four oil blobs (2 × 2 cells of 512×512), white on transparent so the
                  material tints them: a soft, wobbly outline, a bright film along the rim and a
                  marbled inside, like the projected oil of a 70s light show
  rain-streak.png 128×128 one falling drop: a thin vertical streak, brightest low down, fading at
                  both ends (a particle billboard, square, so the streak is narrow in it)
  bokeh.png       128×128 an out-of-focus light: a flat soft disc with a brighter rim (cityLights.ts)
  sun-ray.png     128×512 one ray of a 70s sunburst: narrow and bright at the bottom (the base),
                  widening and fading toward the top (the tip); a plane's +Y is the image's top
  ripple-ring.png 256×256 a ripple: a thin soft ring with a fainter one inside it (ripples.ts)
Usage:
  uv run --with numpy --with pillow python -I tools/make-anos-textures.py assets/Images
"""
import sys
import numpy as np
from pathlib import Path
from PIL import Image

out = Path(sys.argv[1])
rng = np.random.default_rng(5)


def save(alpha, rgb, name):
    rgba = np.zeros(alpha.shape + (4,), np.uint8)
    rgba[..., :3] = np.clip(rgb * 255, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(out / name)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def smooth_noise(h, w, cells, octaves=4):
    """Value noise summed over octaves, 0..1."""
    total = np.zeros((h, w))
    amp, norm = 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        g = rng.random((c + 2, c + 2))
        ys = np.linspace(0, c, h, endpoint=False)
        xs = np.linspace(0, c, w, endpoint=False)
        y0, x0 = ys.astype(int), xs.astype(int)
        fy, fx = smoothstep(0, 1, ys - y0)[:, None], smoothstep(0, 1, xs - x0)[None, :]
        a = g[y0][:, x0] * (1 - fx) + g[y0][:, x0 + 1] * fx
        b = g[y0 + 1][:, x0] * (1 - fx) + g[y0 + 1][:, x0 + 1] * fx
        total += amp * (a * (1 - fy) + b * fy)
        norm += amp
        amp *= 0.5
    return total / norm


# ── Oil blobs ──
C = 512
sheet_a = np.zeros((2 * C, 2 * C))
sheet_v = np.zeros((2 * C, 2 * C))
yy, xx = np.mgrid[0:C, 0:C]
u, v = (xx + 0.5) / C * 2 - 1, (yy + 0.5) / C * 2 - 1
r = np.hypot(u, v)
ang = np.arctan2(v, u)
for k in range(4):
    # A wobbly outline: a few low harmonics of the angle, different for each blob.
    edge = 0.72
    for n in (2, 3, 4, 5):
        edge = edge + rng.uniform(0.05, 0.12) / (n - 1) * np.cos(n * ang + rng.uniform(0, 2 * np.pi))
    d = r / edge  # 1 on the outline
    body = 1 - smoothstep(0.72, 1.02, d)
    rim = np.exp(-(((d - 0.88) / 0.09) ** 2))
    marble = smooth_noise(C, C, 2, 3) + 0.5 * smooth_noise(C, C, 4, 2)
    # Contour bands of the marbling, bent by the distance from the middle: oil swirling in water.
    swirl = 0.5 + 0.5 * np.sin(14 * marble + 4 * d)
    inside = 0.5 + 0.35 * swirl + 0.15 * (1 - d)
    value = np.clip(inside * body + 0.35 * rim, 0, 1)
    alpha = np.clip(body * (0.5 + 0.4 * swirl) + 0.25 * rim, 0, 1) * smoothstep(1.06, 0.92, d)
    oy, ox = (k // 2) * C, (k % 2) * C
    sheet_a[oy:oy + C, ox:ox + C] = alpha
    sheet_v[oy:oy + C, ox:ox + C] = value
save(sheet_a, np.stack([sheet_v] * 3, -1), 'oil-blobs.png')

# ── Rain streak ──
S = 128
yy, xx = np.mgrid[0:S, 0:S]
x = (xx + 0.5) / S - 0.5
y = (yy + 0.5) / S  # 0 top, 1 bottom
across = np.exp(-((x / 0.012) ** 2))
along = smoothstep(0.04, 0.5, y) * smoothstep(0.98, 0.82, y)
alpha = across * along
save(alpha, np.ones((S, S, 3)), 'rain-streak.png')

# ── Bokeh ──
S = 128
yy, xx = np.mgrid[0:S, 0:S]
r = np.hypot((xx + 0.5) / S * 2 - 1, (yy + 0.5) / S * 2 - 1)
disc = smoothstep(0.94, 0.8, r)
rim = np.exp(-(((r - 0.8) / 0.07) ** 2))
save(np.clip(disc * 0.5 + rim * 0.4, 0, 1) * smoothstep(0.98, 0.9, r), np.ones((S, S, 3)), 'bokeh.png')

# ── Sunburst ray ──
W, H = 128, 512
yy, xx = np.mgrid[0:H, 0:W]
x = (xx + 0.5) / W * 2 - 1  # -1..1 across
t = 1 - (yy + 0.5) / H  # 0 at the base (image bottom), 1 at the tip (image top)
half = 0.1 + 0.85 * t  # the ray's half-width along its length
across = smoothstep(1.0, 0.55, np.abs(x) / half)
along = smoothstep(0.0, 0.04, t) * (1 - smoothstep(0.35, 1.0, t)) ** 1.3
save(across * along, np.ones((H, W, 3)), 'sun-ray.png')

# ── Ripple ring ──
S = 256
yy, xx = np.mgrid[0:S, 0:S]
r = np.hypot((xx + 0.5) / S * 2 - 1, (yy + 0.5) / S * 2 - 1)
ring = np.exp(-(((r - 0.88) / 0.035) ** 2)) + 0.45 * np.exp(-(((r - 0.64) / 0.03) ** 2))
save(np.clip(ring, 0, 1), np.ones((S, S, 3)), 'ripple-ring.png')
