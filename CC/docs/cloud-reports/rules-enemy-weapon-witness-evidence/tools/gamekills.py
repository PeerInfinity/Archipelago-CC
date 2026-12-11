#!/usr/bin/env python3
"""rules-l72-weapon-witness: per game run (<name>.game<k>.json from wl.mjs --play), the chaser events on the GAME:
each LavaRunner (named by where it was at its first sample, i.e. its spawn) -> the tick of every hit it took
(enemy.hits rising), the tick it started its die animation or vanished, plus the run's ticks / hits / contact ticks / end.
usage: gamekills.py <game.json>... [--json]"""
import json, sys, gzip
CLS = next((a[6:] for a in sys.argv if a.startswith('--cls=')), 'LavaRunner')   # rules-enemy-weapon-witness: the watched class
def load(p):
    return json.load(gzip.open(p) if p.endswith('.gz') else open(p))
def kills(d):
    # identity by continuity: each sample's LavaRunners are matched to the tracked body nearest its last position
    tr = []   # {spawn, last, hits:[(t,h)], died, h}
    for s in d['samples']:
        lrs = [b for b in s['bodies'] if b['c'] == CLS]
        used = set()
        for b in lrs:
            best = None
            for j, k in enumerate(tr):
                if j in used or k.get('gone'): continue
                dd = abs(k['last'][0] - b['x']) + abs(k['last'][1] - b['y'])
                if dd <= 24 and (best is None or dd < best[0]): best = (dd, j)
            if best is None: tr.append({'spawn': (round(b['x'] - 8), round(b['y'] - 8)), 'last': (b['x'], b['y']), 'hits': [], 'died': None, 'h': 0}); j = len(tr) - 1
            else: j = best[1]
            used.add(j); k = tr[j]; k['last'] = (b['x'], b['y'])
            h = (b.get('enemy') or {}).get('hits', 0)
            if h > k['h']: k['h'] = h; k['hits'].append((s['t'], h))
            if (b.get('anim') == 'die' or b.get('destroy')) and k['died'] is None: k['died'] = s['t']
        for j, k in enumerate(tr):
            if j not in used:
                k['gone'] = True
                if k['died'] is None: k['died'] = s['t']
    return [{CLS.lower(): f"{k['spawn'][0]},{k['spawn'][1]}", 'hitAt': [f't{t}:{h}' for t, h in k['hits']], 'diedAt': k['died']} for k in tr if k['hits'] or k['died'] is not None]
if __name__ == '__main__':
    for p in [a for a in sys.argv[1:] if not a.startswith('--')]:
        d = load(p); r = d['row']
        e = r.get('end') or {}
        print(json.dumps({'run': p.split('/')[-1], 'verdict': r.get('verdict'), 'ticks': r.get('tick_count'), 'hits': r.get('maxHits'), 'contactTicks': r.get('contactTicks'),
                          'firstContact': r.get('firstContact'), 'end': [e.get('level'), round(e.get('x', 0), 1), round(e.get('y', 0), 1), f"tile {int(e.get('x', 0)//16)},{int(e.get('y', 0)//16)}"], 'kills': kills(d)}))
