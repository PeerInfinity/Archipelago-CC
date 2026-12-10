#!/usr/bin/env python3
"""rules-l73-spear-witness: per game run (<dir>/*.game<n>.json), the verdict, hits, contact ticks, the first contact and the
nearest body to the player at that tick (the body that made it).   python3 tools/contactsof.py <dir> [<dir>...]"""
import json, glob, gzip, math, sys
for d in sys.argv[1:]:
    for f in sorted(glob.glob(f'{d}/*.game*.json*')):
        g = json.load(gzip.open(f) if f.endswith('.gz') else open(f)); r = g['row']; fc = r.get('firstContact'); near = ''
        if fc:
            s = [x for x in g['samples'] if x['t'] <= fc['t']][-1:]
            if s:
                s = s[0]; b = sorted(s['bodies'], key=lambda b: math.hypot(b['x'] - s['x'], b['y'] - s['y']))[:1]
                near = ' '.join(f"{x['c']}({x['x']},{x['y']}) d={math.hypot(x['x'] - s['x'], x['y'] - s['y']):.1f}" for x in b)
        print(f"{f.split('/')[-1].replace('.json.gz','').replace('.json','')}\t{r.get('verdict')}\thits={r.get('maxHits')}\tct={r.get('contactTicks')}\tfirst={fc and (fc['t'], fc['x'], fc['y'])}\t{near}\tend={r.get('end')}")
