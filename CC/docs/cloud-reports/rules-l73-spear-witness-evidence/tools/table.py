#!/usr/bin/env python3
"""rules-l73-spear-witness: the answer table, one line per (level, direction, holding), off rows/*/<hold>.summary.json and
the gzipped game runs: verdict, the GAME YES lines (2 fresh pages each, their ticks / hits / contact ticks), or the NO
lines' count and first-contact bodies.   python3 tools/table.py > summary/table.txt"""
import json, glob, gzip, os, math, collections
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
for sf in sorted(glob.glob('rows/L*.r*/*.summary.json')):
    d = json.load(open(sf)); row = os.path.basename(os.path.dirname(sf)); hold = os.path.basename(sf)[:-13]
    runs = collections.defaultdict(list)
    for gf in [g for sub in (hold, hold + '-nofound') for g in glob.glob(os.path.join(os.path.dirname(sf), sub, '*.game*.json.gz'))]:
        g = json.load(gzip.open(gf)); r = g['row']; tape = os.path.basename(gf).split('.game')[0]
        body = ''
        fc = r.get('firstContact')
        if fc:
            s = [x for x in g['samples'] if x['t'] <= fc['t']][-1:]
            if s:
                s = s[0]; b = sorted(s['bodies'], key=lambda b: math.hypot(b['x'] - s['x'], b['y'] - s['y']))[:1]
                body = ','.join(f"{x['c']}@t{fc['t']}" for x in b)
        runs[tape].append((r['verdict'], r.get('tick_count'), r.get('maxHits'), r.get('contactTicks'), body))
    yes = [(t, v) for t, v in runs.items() if t in (d.get('yesLines') or d.get('yes') or [])]
    DOOR = {'L73': ('B4-0', 'B2-9'), 'L72': ('B11-0', 'B0-16')}[row[:3]]
    if any(any(b + '.' in t for b in DOOR) for t, _ in yes): print('WARN door-tile boot among YES lines', row, hold)
    if d['verdict'] == 'GAME YES':
        det = '; '.join(f"{t.split('.', 2)[2]} x{len(v)} pages, {v[0][1]} t, hits {max(x[2] for x in v)}, ct {max(x[3] for x in v)}" for t, v in yes)
    else:
        bodies = collections.Counter(x[4].split('@')[0] for v in runs.values() for x in v if x[4])
        nocontact = sum(1 for v in runs.values() for x in v if not x[4])
        det = f"{sum(len(v) for v in runs.values())} game runs ({len(runs)} lines): contacts by {dict(bodies)}; {nocontact} runs without contact (stuck / short of dst)"
    m = d.get('model') or {}
    print(f"{row}\t{hold}\t{d['verdict']}\tmodel {m.get('clean')}/{m.get('tried')} clean\t{det}")
