PRE_ROT = 4
CLEAN = [((-1, -1, -1), (-0.137, 1, 0.125))]                                          # strap beside the lower bout
CLEAN_OUT = dict(zmax=0.47, margin=0.004, keep_x=(-0.025, 0.05), ymax=0.004)
BODY = dict(y=-0.035, outline="outline_ib7.json", n=110, ring=0.02, back=-0.002,
            front={0: -0.047, 0.006: -0.052, 0.02: -0.0535})
NECK = dict(line=((0.42, -0.0604), (0.78, -0.0573)), depth=0.028, n=12, x=0.01, zin=0.6)
HARDWARE = dict(y=-0.058, zmax=0.31, sink=0.005)
HEAD = dict(line=((0.81, -0.0495), (0.97, -0.031)), thick=0.016, n=22, tuner_cut=0.010)
BAKE = dict(redo=[((-1, -1, -1), (1, 1, 0.05)), ((-1, -1, 0.05), (-0.098, -0.04, 0.26))])   # rebuilt bottom, top under the strap
