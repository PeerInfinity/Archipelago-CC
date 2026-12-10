#!/usr/bin/env python3
"""Attribute each game line's first contact to the nearest body at that tick: python3 tools/contacts.py <dir> [<dir>...]
Prints a histogram of (body class, spawn-ish position at contact rounded to a tile) and of the contact tick."""
import json, sys, glob, math, collections
for d in sys.argv[1:]:
    who = collections.Counter(); n = 0; nocontact = 0; lr_hits = collections.Counter()
    for f in glob.glob(f'{d}/*.game1.json'):
        g = json.load(open(f)); n += 1
        fc = g['contacts'][0] if g['contacts'] else None
        mx = max((b.get('enemy', {}).get('hits', 0) or 0) for s in g['samples'] for b in s['bodies'] if b['c'] == 'LavaRunner') if g['samples'] else 0
        lr_hits[mx] += 1
        if not fc: nocontact += 1; continue
        s = next((s for s in g['samples'] if s['t'] >= fc['t']), g['samples'][-1])
        bs = [b for b in s['bodies'] if b['c'] not in ('WandShot', 'Explosion') and b.get('on_screen', True)]
        b = min(bs, key=lambda b: math.hypot(b['x'] - s['x'], b['y'] - s['y'])) if bs else None
        who[(b['c'], int(b['x']) // 16, int(b['y']) // 16, round(math.hypot(b['x'] - s['x'], b['y'] - s['y']))) if b else None] += 1
    print(d, 'lines', n, 'no-contact', nocontact, 'max LR hits landed:', dict(lr_hits))
    for k, v in who.most_common(6): print('   ', v, k)
