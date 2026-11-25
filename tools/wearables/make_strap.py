"""Cut one repeat of the strap's woven motif out of the photo, straightened.
python make_strap.py photo.png out_tile.png  -> tile (strap length along X) that repeats end to end; prints its length in metres."""
import sys
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
quad = (283, 70, 243, 1270, 478, 1270, 440, 70)          # strap edges in the photo: TL, BL, BR, TR
Wd, Ht = 220, 1200
rect = im.transform((Wd, Ht), Image.QUAD, quad, Image.BICUBIC)
a = np.asarray(rect.convert("L"), float)[:, Wd // 4: 3 * Wd // 4]
# best single repeat: start row y0 and period p that make the two ends match and the next repeat match too
best = None
for p in range(300, 440, 2):
    for y0 in range(250, 700 - 0, 6):
        if y0 + 2 * p > Ht: continue
        A = a[y0:y0 + p]; B = a[y0 + p:y0 + 2 * p][:p]
        n = min(len(A), len(B)); d = np.abs(A[:n] - B[:n]).mean()
        if best is None or d < best[0]: best = (d, p, y0)
d, p, y0 = best
print("period px", p, "start", y0, "mismatch", round(d, 1))
t = np.asarray(rect.crop((0, y0, Wd, y0 + p)), float)
nxt = np.asarray(rect.crop((0, y0 + p, Wd, y0 + p + 16)), float)
for i in range(16):                                       # make the end flow into the start
    w = (i + 1) / 17
    t[i] = t[i] * w + nxt[i] * (1 - w)
tile = Image.fromarray(np.clip(t, 0, 255).astype("uint8")).rotate(90, expand=True)
strap_w = 0.045; length_m = strap_w * p / Wd
Hh = 150; tile = tile.resize((round(Hh * p / Wd), Hh), Image.LANCZOS)
tile.save(out)
chk = Image.new("RGB", (tile.size[0] * 3, Hh))
for i in range(3): chk.paste(tile, (i * tile.size[0], 0))
chk.save(out.replace(".png", "_x3.png"))
print("TILE", tile.size, "metres", round(length_m, 4))
