CLEAN = [((-0.065, -1, 0.845), (-0.018, 1, 0.91), 0.2), ((0.018, -1, 0.845), (0.065, 1, 0.91), 0.2)]   # wall hanger arms
CLEAN_OUT = dict(zmax=0.56, margin=0.004, keep_x=(-0.03, 0.035), ymax=0.049)
BODY = dict(y=0.0, outline="outline_ac.json", n=90, ring=0.03, back=0.02,                       # thinner than the real box (0.047) so it sits against the player
            front={0: -0.034, 0.008: -0.039, 0.03: -0.040, 0.1: -0.0425})
NECK = dict(line=((0.44, -0.0536), (0.80, -0.0524)), depth=0.024, n=12, x=0.002, zin=0.65)
HARDWARE = dict(y=-0.046, zmax=0.30, sink=0.005, min_area=1, boxes=[(-0.075, 0.218, 0.078, 0.258, -0.049)])   # bridge only
HEAD = dict(line=((0.86, -0.0342), (0.98, 0.0122)), thick=0.016, n=30, tuner_cut=0.010, follow=True, overlap=0.004, tuner_amax=30e-4, tuner_n=6)
BAKE = dict(mirror_x=0.003, redo=[((0.06, -1, -1), (1, 1, 0.125)), ((-1, -1, -1), (1, 1, 0.075)), ((-1, -0.03, 0.08), (-0.10, 1, 0.5))])   # cut corner, rebuilt bottom, side under the strap
