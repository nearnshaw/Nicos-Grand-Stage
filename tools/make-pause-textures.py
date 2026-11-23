"""Pause for a Little While: the soft particle sprite and the spotlight beam fade.

  soft-dot.png    64×64 white disc whose alpha falls off smoothly to the edge (tinted by the particle color)
  beam-wedge.png  128×512 soft white wedge for the fake light beams: narrow and bright at the top
                  (the lamp end), widening and fading out toward the bottom, with soft sides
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
