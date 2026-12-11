#!/usr/bin/env python3
"""rules-l72-weapon-witness: for each game run, the first contact's tick / place and the nearest LavaRunner then (LavaChains are
not Mobiles, so a contact with no LavaRunner within 14 px is reported as 'no runner near: chain/lava/other').
usage: contactbody.py <game.json(.gz)>..."""
import sys, json, math
sys.path.insert(0, __import__('os').path.dirname(__file__))
from gamekills import load
for p in sys.argv[1:]:
    d = load(p); c = (d.get('contacts') or [None])[0]
    if not c: print(p.split('/')[-1], 'no contact'); continue
    s = min(d['samples'], key=lambda s: abs(s['t'] - c['t']))
    lr = sorted(((math.hypot(b['x'] - s['x'], b['y'] - s['y']), b['x'], b['y']) for b in s['bodies'] if b['c'] == 'LavaRunner' and b.get('anim') != 'die'), key=lambda z: z[0])
    who = f"LavaRunner at ({lr[0][1]:.0f},{lr[0][2]:.0f}) d={lr[0][0]:.1f}" if lr and lr[0][0] <= 14 else 'no runner near: chain/lava/other'
    print(p.split('/')[-1][-70:], f"t{c['t']} L{c['level']} ({c['x']},{c['y']}) tile {c['x']//16},{c['y']//16}", who)
