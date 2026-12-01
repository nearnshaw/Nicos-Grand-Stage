PRE_ROT = 1.3
CLEAN = [((-1, -1, -1), (-0.098, -0.047, 0.52)), ((-1, -1, -1), (1, 1, 0.072))]      # strap hanging in front of the body, stand hook
CLEAN_OUT = dict(zmax=0.52, margin=0.004, keep_x=(-0.035, 0.045), ymax=0.012)
BODY = dict(y=-0.02, outline="outline_bajo.json", n=110, ring=0.02, back=0.002,
            front={0: -0.038, 0.006: -0.043, 0.02: -0.0445})
NECK = dict(line=((0.44, -0.0550), (0.84, -0.0513)), depth=0.024, n=12, x=0.003, zin=0.65)
HARDWARE = dict(y=-0.049, zmax=0.29, sink=0.005)
HEAD = dict(line=((0.89, -0.022), (0.98, 0.0164)), thick=0.02, n=30, tuner_cut=0.010, follow=True, overlap=0.004, tuner_amax=30e-4, tuner_amin=1.5e-4, tuner_n=8)
BAKE = dict(redo=[((-1, -1, 0.07), (-0.098, -0.03, 0.52))])                           # body top that the strap covered
KEYS = [(-0.047, 0.950, -0.026, 0.964), (-0.054, 0.9226, -0.028, 0.9365), (-0.065, 0.892, -0.031, 0.9017)]   # bass-side tuner keys
