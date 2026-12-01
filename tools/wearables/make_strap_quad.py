"""Straighten a strap chunk out of a photo into a tile (strap length along X, 150 px across).
The tile is mapped mirrored end to end, so both ends should sit on a symmetry line of the motif.
python make_strap_quad.py photo out.png TLx,TLy,BLx,BLy,BRx,BRy,TRx,TRy length_over_width"""
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
quad = tuple(float(v) for v in sys.argv[3].split(",")); k = float(sys.argv[4])
rect = im.transform((300, round(300 * k)), Image.QUAD, quad, Image.BICUBIC)
tile = rect.rotate(90, expand=True).resize((round(150 * k), 150), Image.LANCZOS)
tile.save(sys.argv[2])
chk = Image.new("RGB", (tile.size[0] * 4, 150))
for i in range(4): chk.paste(tile if i % 2 == 0 else tile.transpose(Image.FLIP_LEFT_RIGHT), (i * tile.size[0], 0))
chk.save(sys.argv[2].replace(".png", "_x4.png")); print("TILE", tile.size)
