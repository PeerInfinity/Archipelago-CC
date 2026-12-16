#!/usr/bin/env python3
# rules-lava-chain-measure: one row per played run (wl.mjs <name>.game<N>.json) against the model's prediction (<name>.meta.json):
# verdict, ticks, hits, end, and whether the game ended where the model did (|dx|,|dy| < 0.05 px).
#   python3 gamesummary.py <dir>
import json, glob, sys, os, gzip
d = sys.argv[1]
print(f"{'run':48s} {'model':10s} {'game':9s} ticks hits contact_t  end(game)                 end==model  first contact")
for f in sorted(glob.glob(os.path.join(d, '*.game[0-9].json*'))):
    g = json.load(gzip.open(f) if f.endswith('.gz') else open(f)); r = g['row']; name = os.path.basename(f).rsplit('.game', 1)[0]
    m = json.load(open(os.path.join(d, name + '.meta.json')))['model']
    mv = 'YES' if m['reachedAt'] is not None and not m['chainHits'] and not m['otherHits'] else 'NO'
    e = r['end']; same = abs(e['x'] - m['end']['x']) < 0.05 and abs(e['y'] - m['end']['y']) < 0.05
    fc = r.get('firstContact'); fct = fc['t'] if fc else '-'
    print(f"{os.path.basename(f):48s} {('MODEL '+mv):10s} {r['verdict']:9s} {r['tick_count']:5d} {r['maxHits']:4d} {str(fct):>9s}  ({e['x']:.2f},{e['y']:.2f}) L{e['level']:<3d}  {str(same):10s} {json.dumps(fc) if fc else ''}")
