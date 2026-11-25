"""Luna Roja: the red moon and its halo.

  moon-red.png    1024×512 equirectangular moon surface: pale red-orange highlands, darker rust maria,
                  scattered craters with bright rims and a few ray systems (the source for the disc)
  moon-disc.png   512×512 the moon as seen from Earth: that surface projected onto a disc, with gentle limb
                  darkening and a soft transparent edge (a camera-facing plane in the scene)
  moon-halo.png   256×256 soft glow, white (tinted by the material), peaking at the moon's limb: the plane is
                  2.4 moon radii wide, so the limb sits at 0.83 of its half-width
Usage:
  uv run --with numpy --with pillow python -I tools/make-luna-textures.py assets/Images
"""
import sys
import numpy as np
from pathlib import Path
from PIL import Image

out = Path(sys.argv[1])
rng = np.random.default_rng(11)


def save(alpha, rgb, name):
    rgba = np.zeros(alpha.shape + (4,), np.uint8)
    rgba[..., :3] = np.clip(rgb * 255, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(out / name)


def smooth_noise(h, w, cells, octaves=5):
    """Tileable-in-x value noise, summed over octaves, 0..1."""
    total = np.zeros((h, w))
    amp = 1.0
    norm = 0.0
    for o in range(octaves):
        cy, cx = cells * 2 ** o // 2 + 1, cells * 2 ** o
        g = rng.random((cy + 1, cx))
        g = np.concatenate([g, g[:, :1]], axis=1)  # wrap around the sphere
        ys = np.linspace(0, cy, h, endpoint=False)
        xs = np.linspace(0, cx, w, endpoint=False)
        y0, x0 = ys.astype(int), xs.astype(int)
        fy, fx = ys - y0, xs - x0
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0] * (1 - fx) + g[y0][:, x0 + 1] * fx
        b = g[y0 + 1][:, x0] * (1 - fx) + g[y0 + 1][:, x0 + 1] * fx
        total += amp * (a * (1 - fy[:, None]) + b * fy[:, None])
        norm += amp
        amp *= 0.5
    return total / norm


def moon():
    h, w = 512, 1024
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi
    lon = (np.arange(w) + 0.5) / w * 2 * np.pi
    lon_g, lat_g = np.meshgrid(lon, lat)
    p = np.stack([np.cos(lat_g) * np.cos(lon_g), np.cos(lat_g) * np.sin(lon_g), np.sin(lat_g)], -1)

    # Maria: large dark basins from low-frequency noise.
    n = smooth_noise(h, w, 4, 4)
    maria = np.clip((n - 0.52) * 5, 0, 1)
    shade = 1 - 0.6 * maria
    shade *= 0.9 + 0.2 * smooth_noise(h, w, 32, 3)

    # Craters: dark floor, bright rim, measured as angular distance on the sphere.
    for _ in range(160):
        c = rng.normal(size=3)
        c /= np.linalg.norm(c)
        r = 0.012 + 0.09 * rng.random() ** 3
        d = np.arccos(np.clip(p @ c, -1, 1)) / r
        floor = np.clip(1 - d, 0, 1) ** 0.5
        rim = np.exp(-((d - 1) / 0.18) ** 2)
        shade *= 1 - 0.18 * floor
        shade += 0.16 * rim * (1 - maria * 0.5)
    # A few ray systems from young craters.
    for _ in range(3):
        c = rng.normal(size=3)
        c /= np.linalg.norm(c)
        d = np.arccos(np.clip(p @ c, -1, 1))
        ang = np.arctan2(p @ np.cross(c, [0, 0, 1]), p @ np.cross(c, np.cross(c, [0, 0, 1])))
        rays = np.clip(np.cos(ang * 13 + rng.random() * 6) * np.cos(ang * 7), 0, 1) ** 6
        shade += 0.12 * rays * np.exp(-d / 0.5) * (d > 0.04)

    shade = np.clip(shade, 0, 1.2)
    light = np.array([1.0, 0.42, 0.24])  # highlands: coral-orange
    dark = np.array([0.5, 0.09, 0.05])  # maria: deep blood-rust
    t = np.clip(shade, 0, 1)[..., None]
    rgb = dark + (light - dark) * t
    rgb *= (0.85 + 0.3 * np.clip(shade - 0.6, 0, 1))[..., None]
    save(np.ones((h, w)), rgb, 'moon-red.png')
    return np.clip(rgb, 0, 1)


def disc(surface):
    n = 512
    sh, sw = surface.shape[:2]
    c = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(c, -c)  # y up
    r2 = x * x + y * y
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    lat = np.arcsin(np.clip(y, -1, 1))
    lon = np.arctan2(x, z) + np.pi  # the face toward the viewer
    u = (lon / (2 * np.pi) * sw).astype(int) % sw
    v = ((0.5 - lat / np.pi) * sh).astype(int).clip(0, sh - 1)
    rgb = surface[v, u] * (0.72 + 0.28 * np.sqrt(z))[..., None]
    r = np.sqrt(r2)
    a = np.clip((1 - r) / 0.012, 0, 1)
    save(a, rgb, 'moon-disc.png')


def halo():
    n = 256
    c = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(c, c)
    r = np.sqrt(x * x + y * y)
    limb = 1 / 1.2
    a = np.where(r < limb, 1.0, np.exp(-((r - limb) / 0.09) ** 2))
    a *= np.clip((1 - r) / 0.1, 0, 1)
    save(a * 0.85, np.ones((n, n, 3)), 'moon-halo.png')


disc(moon())
halo()
