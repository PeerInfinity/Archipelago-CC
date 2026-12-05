#!/usr/bin/env python3
"""Re-pricing sketch census (NOT wired): which Rule-K rows would DROP the Wand from their arm under
  C2: >= 2 distinct chasers reach a lane cell within hitsTimerMax (30 ticks, `Enemy.as:24,141-181,211-221`) of a fresh stand
      (one Wand hit shields ONE body for 30 ticks; the press cadence (>= 8 ticks, `Player.as:1593-1601`) plus the 7-tick shot
      delay cannot shield two at once), and, for comparison,
  A : >= 2 distinct chasers reach a lane cell at all.
python3 tools/reprice.py [--rows]"""
import gzip, json, os, sys, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(gzip.open(f'{HERE}/classify/classify.json.gz'))
HT = 30
seen = {}
for r in d['rows']:
    k = (r['level'], r['pair'])
    ra = r.get('reachAll', {})
    fast = sorted(v['tMin'] for v in ra.values() if v['tMin'] <= HT)
    seen[k] = (r['shape'], len(ra), len(fast), fast)
c2 = [k for k, v in seen.items() if v[2] >= 2]; a = [k for k, v in seen.items() if v[1] >= 2]
print('distinct rows', len(seen), '| C2 moves', len(c2), '| A moves', len(a))
print('C2 by level', dict(collections.Counter(k[0] for k in c2)))
print('C2 by shape', dict(collections.Counter(seen[k][0] for k in c2)))
if '--rows' in sys.argv:
    for k in sorted(c2): print('C2', k[0], k[1], seen[k][0], seen[k][3])
