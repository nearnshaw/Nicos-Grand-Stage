"""Ibanez strap: one repeat of the woven motif (diamond centre to diamond centre) from the photo.
python make_strap_ib.py photo.png out_tile.png"""
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
quad = (252, 330, 196, 1150, 432, 1150, 532, 330)          # strap edges in the photo: TL, BL, BR, TR
rect = im.transform((240, 820), Image.QUAD, quad, Image.BICUBIC)
tile = rect.crop((0, 375, 240, 625)).rotate(90, expand=True)   # both ends on a diamond centre: mirrors cleanly
LEN = 0.052                                                 # metres per repeat on a 4.5 cm strap
tile = tile.resize((round(150 * LEN / 0.045), 150), Image.LANCZOS)
tile.save(sys.argv[2])
chk = Image.new("RGB", (tile.size[0] * 4, 150))
for i in range(4): chk.paste(tile if i % 2 == 0 else tile.transpose(Image.FLIP_LEFT_RIGHT), (i * tile.size[0], 0))
chk.save(sys.argv[2].replace(".png", "_x4.png")); print("TILE", tile.size, "metres", LEN)
