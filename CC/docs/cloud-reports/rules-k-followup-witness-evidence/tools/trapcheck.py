#!/usr/bin/env python3
"""per game file: each LavaTrap's anim/hits history (first 'die' tick), the player's jumps (> 6 px in one tick = a reel or a
room restart), the cells walked, and the min distance to each trap while it was alive.  python3 tools/trapcheck.py <game.json>..."""
import json, math, sys
for f in sys.argv[1:]:
    d = json.load(open(f)); S = d['samples']
    traps = {}
    for s in S:
        for b in s['bodies']:
            if b['c'] != 'LavaTrap': continue
            k = (b['x'], b['y']); e = b.get('enemy') or {}
            t = traps.setdefault(k, {'hits': [], 'die': None, 'chomp': [], 'gone': None, 'last': s['t'], 'minD': (999, None)})
            t['last'] = s['t']
            if e.get('hits') and (not t['hits'] or t['hits'][-1][1] != e['hits']): t['hits'].append((s['t'], e['hits']))
            if b.get('anim') == 'die' and t['die'] is None: t['die'] = s['t']
            if b.get('anim') == 'chomp' and (not t['chomp'] or t['chomp'][-1] != s['t'] - 1): t['chomp'].append(s['t'])
            if b.get('anim') != 'die' and t['die'] is None:
                dd = math.hypot(s['x'] - k[0], s['y'] - k[1])
                if dd < t['minD'][0]: t['minD'] = (round(dd, 1), s['t'])
    jumps = [(S[i]['t'], S[i - 1]['x'], S[i - 1]['y'], S[i]['x'], S[i]['y']) for i in range(1, len(S)) if math.hypot(S[i]['x'] - S[i - 1]['x'], S[i]['y'] - S[i - 1]['y']) > 6]
    cells = []
    for s in S:
        c = (int(s['x'] // 16), int(s['y'] // 16))
        if not cells or cells[-1] != c: cells.append(c)
    print(f.split('/')[-1]); print('  row', {k: d['row'].get(k) for k in ('verdict', 'maxHits', 'contactTicks', 'atGoal')})
    for k, t in traps.items(): print('  trap', k, 'hits', t['hits'], 'die@', t['die'], 'chomp@', t['chomp'][:5], 'last seen', t['last'], 'minD alive', t['minD'])
    print('  jumps', jumps[:5]); print('  cells', cells)
