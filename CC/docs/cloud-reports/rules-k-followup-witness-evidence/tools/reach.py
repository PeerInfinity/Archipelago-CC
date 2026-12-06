#!/usr/bin/env python3
"""Per-row REACH count from classify/classify.json: how many of the row's guards reach a lane cell (stand test contact),
the earliest contact tick, and the class census. python3 tools/reach.py [--rows]"""
import gzip, json, os, sys, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(gzip.open(f'{HERE}/classify/classify.json.gz'))
cnt = collections.Counter(); out = []
for r in d['rows']:
    reach = {g: min((c['contact'] for c in p['cells'] if c['v'].startswith('REACH')), default=None) for g, p in r['guards'].items()}
    nreach = sum(1 for v in reach.values() if v is not None)
    tmin = min((v for v in reach.values() if v is not None), default=None)
    out.append((r['level'], r['pair'], r['shape'], r['cls'], nreach, tmin))
    cnt[(r['cls'], nreach >= 2)] += 1
if '--rows' in sys.argv:
    for o in out: print(*o, sep=' | ')
print('rows', len(out), 'multi-reach (>=2 guards reach the lane):', sum(1 for o in out if o[4] >= 2),
      '| ARM-shape multi-reach:', sum(1 for o in out if o[4] >= 2 and o[2] == 'ARM'))
print('by class:', dict(collections.Counter(o[3] for o in out)))
print('by class x multi:', {f'{k[0]}{"+multi" if k[1] else ""}': v for k, v in sorted(cnt.items())})
