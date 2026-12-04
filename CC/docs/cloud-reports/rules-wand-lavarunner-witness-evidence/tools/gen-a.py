# family A (r2c2, from boot (64,64)): shot 1 west at once; then cycles of [retreat RET ticks along DIR, face FACE 2 ticks
# with primary on the first, stand] timed so the next shot meets the LavaRunner as its 30-tick i-frames end.
import json, sys, itertools
out = {}
for dirn, ret, face in itertools.product(['right', 'down', 'down+right'], [14, 17, 20], ['left']):
    segs = [[['left'], 1], [['primary'], 1]]          # shot 1 (spawns ~t8, meets the LR ~t10)
    segs += [[[], 2]]
    for k in range(3):
        segs += [[dirn.split('+'), ret], [[face], 1], [[face, 'primary'], 1], [[], 30 - ret - 2]]
    segs += [[[], 60]]
    out[f'a.{dirn}.r{ret}.{face}'] = {'hold': 'wand-noshield', 'boot': {'level': 74, 'x': 64, 'y': 64}, 'chaser': 'lavarunner', 'equip': 'wand', 'segs': segs}
json.dump(out, open(sys.argv[1], 'w'), indent=0)
