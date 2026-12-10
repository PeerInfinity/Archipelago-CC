#!/usr/bin/env python3
"""rules-l72-chain-witness: build a hand-authored line = a prior GAME-YES prefix tape (r0c11 -> r11c11, one arm, no Dark Suit,
staged from the fresh page's slot array by rules-l72-weapon-witness) + key segments, as <out>/<name>.tape.json + .meta.json
(goal: r9c14's component cells, read from the atlas row, for wl.mjs --play).

  python3 tools/mkline.py <prefix.tape.json> <out dir> <name> "<seg>;<seg>;..." [--cut=T]   seg = key+key:ticks  (key '-' = wait)
--cut=T keeps the prefix's first T ticks only (inputs clipped at T), e.g. a prior line cut where it first reaches the chain box.
"""
import json, sys, os
pre, out, name, segs = sys.argv[1:5]
t = json.load(open(pre))
cut = next((int(a[6:]) for a in sys.argv[5:] if a.startswith('--cut=')), None)
tick = t['tick_count'] if cut is None else cut
inputs = [dict(i, to=min(i['to'], tick)) for i in t['inputs'] if i['from'] < tick]
base = tick
for seg in [s for s in segs.split(';') if s.strip()]:
    keys, n = seg.rsplit(':', 1); n = int(n)
    for k in keys.split('+'):
        if k != '-':
            inputs.append({'key': k, 'from': tick, 'to': tick + n})
    tick += n
t['inputs'] = inputs; t['tick_count'] = tick; t['name'] = name
os.makedirs(out, exist_ok=True)
json.dump(t, open(os.path.join(out, name + '.tape.json'), 'w'))
json.dump({'level': 72, 'pair': 'r11c11-r9c14', 'dst': [[14, 9], [15, 9]], 'exitOk': False, 'prefix': os.path.basename(pre), 'segments': segs,
           'prefixTicks': base, 'cut': cut}, open(os.path.join(out, name + '.meta.json'), 'w'))
print(name, 'ticks', tick)
