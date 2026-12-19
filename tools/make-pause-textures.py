"""Pause for a Little While: the soft particle sprite and the spotlight beam fade.

  soft-dot.png    64×64 white disc whose alpha falls off smoothly to the edge (tinted by the particle color)
  beam-wedge.png  128×512 soft white wedge for the fake light beams: narrow and bright at the top
                  (the lamp end), widening and fading out toward the bottom, with soft sides
  aurora-curtain.png  256×256 white curtain of light for the calm parts' aurora (aurora.ts): soft
                  vertical streaks, brightest a little above the bottom edge and fading out upward,
                  nothing at the sides
  confetti.png    64×64 soft white four-point sparkle, a piece of confetti (confetti.ts)
Usage:
  uv run --with numpy --with pillow python -I tools/make-pause-textures.py assets/Images
"""
import sys, numpy as np
from pathlib import Path
from PIL import Image
out = Path(sys.argv[1])
n = 64
c = (np.arange(n) + 0.5) / n * 2 - 1
r = np.sqrt(c[None, :] ** 2 + c[:, None] ** 2)
alpha = np.clip(1 - r, 0, 1) ** 2.2  # no hard rim anywhere
rgba = np.zeros((n, n, 4), np.uint8)
rgba[..., :3] = 255
rgba[..., 3] = (alpha * 255).astype(np.uint8)
Image.fromarray(rgba).save(out / 'soft-dot.png')
h, w = 512, 128
t = (np.arange(h) + 0.5) / h  # 0 at the top row (the lamp) → 1 at the far end
u = np.abs((np.arange(w) + 0.5) / w * 2 - 1)  # 0 on the beam axis → 1 at the image edge
half = 0.06 + 0.94 * t  # beam half-width, as a fraction of the image half-width
side = np.clip(1 - u[None, :] / half[:, None], 0, 1) ** 1.4
along = (1 - t) ** 1.3 * np.clip(t / 0.02, 0, 1)
alpha = side * along[:, None]
wedge = np.zeros((h, w, 4), np.uint8)
wedge[..., :3] = 255
wedge[..., 3] = (alpha * 255).astype(np.uint8)
Image.fromarray(wedge).save(out / 'beam-wedge.png')

# The aurora's curtain. Streaks: a few smooth sine waves across the width, fixed so the file is
# the same on every run.
n = 256
u = (np.arange(n) + 0.5) / n
v = (np.arange(n) + 0.5) / n  # 0 at the top row → 1 at the bottom
streaks = 0.55 + 0.2 * np.sin(u * 2 * np.pi * 3 + 0.6) + 0.15 * np.sin(u * 2 * np.pi * 7 + 2.1) + 0.1 * np.sin(u * 2 * np.pi * 13 + 4.4)
sides = np.clip(np.minimum(u, 1 - u) / 0.3, 0, 1)
sides = sides * sides * (3 - 2 * sides)
up = 1 - v  # 0 at the bottom → 1 at the top
# A quick rise from the bottom edge, then a long fade to nothing at the top.
vertical = np.clip(up / 0.1, 0, 1) ** 1.5 * np.clip(1 - up, 0, 1) ** 2.2
# The streaks reach different heights, like the rays of a real curtain.
reach = 0.75 + 0.25 * np.sin(u * 2 * np.pi * 5 + 1.3)
vertical2 = np.clip(up[:, None] / 0.1, 0, 1) ** 1.5 * np.clip(1 - up[:, None] / reach[None, :], 0, 1) ** 2.0
alpha = np.clip(vertical2 * (streaks * sides)[None, :] * 1.25, 0, 1)
curtain = np.zeros((n, n, 4), np.uint8)
curtain[..., :3] = 255
curtain[..., 3] = (alpha * 255).astype(np.uint8)
Image.fromarray(curtain).save(out / 'aurora-curtain.png')

# A piece of confetti (owner, 2026-12-19: a sprite, not a plain shape): a soft four-point sparkle,
# a bright round core with four tapering points and a faint halo.
n = 64
c = ((np.arange(n) + 0.5) / n * 2 - 1)
x = np.abs(c[None, :])
y = np.abs(c[:, None])
r = np.sqrt(x ** 2 + y ** 2)
core = np.exp(-(r / 0.16) ** 2)
points = np.exp(-(y / (0.05 + 0.02 * x)) ** 2) * np.clip(1 - x, 0, 1) ** 2.5 + np.exp(-(x / (0.05 + 0.02 * y)) ** 2) * np.clip(1 - y, 0, 1) ** 2.5
halo = 0.22 * np.clip(1 - r, 0, 1) ** 2.5
alpha = np.clip(core + 0.8 * points + halo, 0, 1) * np.clip((1 - r) / 0.1, 0, 1)
piece = np.zeros((n, n, 4), np.uint8)
piece[..., :3] = 255
piece[..., 3] = (alpha * 255).astype(np.uint8)
Image.fromarray(piece).save(out / 'confetti.png')
