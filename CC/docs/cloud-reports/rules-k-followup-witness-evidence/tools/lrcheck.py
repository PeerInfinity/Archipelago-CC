#!/usr/bin/env python3
"""per game file: each LavaRunner's hits history and death tick (anim 'die' / destroy) and the player's min distance to it
while it was live with hitsTimer 0.   python3 tools/lrcheck.py <game.json>..."""
import json, math, sys
for f in sys.argv[1:]:
    d = json.load(open(f)); S = d['samples']; lr = {}
    for s in S:
        for i, b in enumerate([b for b in s['bodies'] if b['c'] == 'LavaRunner']):
            e = b.get('enemy') or {}
            r = lr.setdefault(i, {'hits': [], 'die': None, 'minD': 999})
            if e.get('hits') and (not r['hits'] or r['hits'][-1][1] != e['hits']): r['hits'].append((s['t'], e['hits']))
            if (b.get('anim') == 'die' or b.get('destroy')) and r['die'] is None: r['die'] = s['t']
            if r['die'] is None and b.get('on_screen') is not False and (e.get('hits_timer') or 0) <= 0:
                r['minD'] = min(r['minD'], round(math.hypot(b['x'] - s['x'], b['y'] - s['y']), 1))
    print(f.split('/')[-1][:90], d['row']['verdict'], {k: v for k, v in lr.items() if v['hits'] or v['minD'] < 40})
