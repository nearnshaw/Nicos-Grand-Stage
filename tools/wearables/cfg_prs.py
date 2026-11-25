DROP_PART = ((0.04, -0.07, 0.03), (0.115, -0.03, 0.23))      # the whammy bar (rebuilt separately)
BODY = dict(y=0.035, n=110, ring=0.02, back=0.059,
            front={0: 0.002, 0.005: -0.0009, 0.01: -0.002, 0.015: -0.0039, 0.02: -0.005, 0.03: -0.0065, 0.04: -0.0073, 0.06: -0.0076})
NECK = dict(line=((0.42, -0.0141), (0.82, -0.0075)), depth=0.022, n=12, x=-0.002, zin=0.6)
HARDWARE = dict(y=-0.0107, zmax=0.40, sink=0.005, boxes=[(-0.032, 0.323, 0.05, 0.375, -0.0137)])   # neck pickup (its outline merges with the neck)
HEAD = dict(line=((0.88, 0.0139), (0.98, 0.0587)), thick=0.014, n=22, tuner_cut=0.010)
