"""The surroundings' ground: a meadow texture for the Forest's meadow planes (editor: Surroundings > Forest).

  meadow-grass.png  512×512 seamless grass seen from above: broad patches of darker and lighter
                    green, some dry yellowish tufts, and fine blade speckle, so the ground reads as
                    grass from the pier without a visible repeat. Tiled about every 8 m.

Usage:
  uv run --with numpy --with pillow python -I tools/make-preshow-textures.py assets/Images
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

out = Path(sys.argv[1])
SIZE = 512
rng = np.random.default_rng(20261204)


def periodic_noise(scale_px):
    """Smooth noise that wraps at the edges: white noise low-passed in the frequency domain."""
    white = rng.standard_normal((SIZE, SIZE))
    f = np.fft.fftfreq(SIZE)
    fx, fy = np.meshgrid(f, f)
    lowpass = np.exp(-((fx**2 + fy**2) * (scale_px**2)) * 2.0)
    n = np.real(np.fft.ifft2(np.fft.fft2(white) * lowpass))
    return (n - n.mean()) / (n.std() + 1e-9)


patches = periodic_noise(90) * 0.6 + periodic_noise(35) * 0.4  # broad light and dark patches
dry = np.clip((periodic_noise(50) - 0.9) / 1.2, 0, 1)  # a few yellowish dry spots
dry = dry * dry * (3 - 2 * dry) * 0.45  # soft-edged, never fully dry
blades = periodic_noise(1.5)  # fine blade speckle

# Bright for grass: the meadow is mostly seen under dusk skies, where darker greens read as black.
DARK = np.array([0.22, 0.37, 0.13])
LIGHT = np.array([0.44, 0.62, 0.22])
DRY = np.array([0.66, 0.63, 0.30])

t = np.clip(0.5 + patches * 0.25, 0, 1)[..., None]
rgb = DARK * (1 - t) + LIGHT * t
rgb = rgb * (1 - dry[..., None]) + DRY * dry[..., None]
rgb *= (1 + blades * 0.12)[..., None]

img = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8), 'RGB')
img.save(out / 'meadow-grass.png', optimize=True)
print('meadow-grass.png', img.size)
