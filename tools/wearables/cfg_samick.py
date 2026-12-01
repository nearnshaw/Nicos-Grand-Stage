BODY = dict(y=0.012, n=110, ring=0.02, back=0.0245,
            front={0: -0.006, 0.006: -0.0105, 0.02: -0.012})
NECK = dict(line=((0.42, -0.0305), (0.79, -0.0308)), depth=0.028, n=12, x=-0.02, zin=0.6, straight=True, ztop=0.808)
HARDWARE = dict(y=-0.016, zmax=0.33, sink=0.005)
HEAD = dict(line=((0.86, -0.0149), (0.98, 0.0122)), thick=0.014, n=30, tuner_cut=0.010, follow=True, overlap=0.004)
FRETBOARD = dict(nut=(-0.028, -0.0308, 0.803), axis=(-0.0373, 0.0, 1.0), scale=0.628, frets=24, inlays=[1, 3, 5, 7, 9, 12, 15, 17, 19, 21, 24])   # sharkfins, as on the real guitar
