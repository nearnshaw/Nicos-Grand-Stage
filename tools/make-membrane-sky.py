"""Eucalidian Membrane's climax sky: a quasicrystal interference lattice on the sky sphere.

Equirectangular 2:1 panorama (the Skybox texture format), five-fold (icosahedral) symmetry.
Usage:
  uv run --with numpy --with pillow python -I tools/make-membrane-sky.py assets/Images/membrane-sky.jpg
"""
import sys, numpy as np
from PIL import Image
W, H = 2048, 1024
lon = (np.arange(W) + 0.5) / W * 2 * np.pi - np.pi
lat = np.pi / 2 - (np.arange(H) + 0.5) / H * np.pi
LON, LAT = np.meshgrid(lon, lat)
d = np.stack([np.cos(LAT) * np.sin(LON), np.sin(LAT), np.cos(LAT) * np.cos(LON)], -1)
phi = (1 + 5 ** 0.5) / 2
ax = np.array([[0, 1, phi], [0, 1, -phi], [1, phi, 0], [1, -phi, 0], [phi, 0, 1], [-phi, 0, 1]], float)
ax /= np.linalg.norm(ax, axis=1, keepdims=True)
v = sum(np.cos(22 * d @ a + k * 0.7) for k, a in enumerate(ax))  # -6..6
v2 = sum(np.cos(7 * d @ a) for a in ax)  # a larger lattice behind it
lines = np.exp(-np.abs(np.sin(v * 1.3)) * 9)  # thin bright contour lines
big = np.exp(-np.abs(np.sin(v2 * 0.9)) * 14)
cells = (np.sin(v * 0.55) + 1) / 2
hue = (v / 12 + 0.5 + LON / (2 * np.pi)) % 1
def hsv(h, s, val):
    i = np.floor(h * 6).astype(int) % 6; f = h * 6 - np.floor(h * 6)
    p, q, t = val * (1 - s), val * (1 - f * s), val * (1 - (1 - f) * s)
    r = np.choose(i, [val, q, p, p, t, val]); g = np.choose(i, [t, val, val, q, p, p]); b = np.choose(i, [p, p, t, val, val, q])
    return np.stack([r, g, b], -1)
up = np.clip(LAT / (np.pi / 2), -1, 1)
base = np.stack([0.05 + 0.04 * cells, 0.02 + 0.02 * cells, 0.12 + 0.10 * cells], -1)  # deep indigo cells
glow = hsv(hue, 0.8, 1.0) * lines[..., None] * 1.5 + hsv((hue + 0.5) % 1, 0.5, 1.0) * big[..., None] * 0.8
horizon = np.exp(-(LAT / 0.12) ** 2)[..., None] * np.array([0.35, 0.12, 0.45])  # violet band at the horizon
img = base + glow + horizon
img *= (0.35 + 0.65 * np.clip(up + 0.4, 0, 1))[..., None]  # darker below the horizon
rng = np.random.default_rng(5)
stars = rng.random((H, W)) > 0.9993
img[stars] = np.maximum(img[stars], 0.9)
Image.fromarray((np.clip(img, 0, 1) ** (1 / 1.1) * 255).astype(np.uint8)).save(sys.argv[1], quality=88)
