#!/usr/bin/env python3
"""Step 3: L40 scans B (re-arrival, k since the boot) and C (continuation, k since flag 7 = the last plan tick).
usage: analyze-l40.py <step3.jsonl> <step3-spinner.jsonl>
DIR (the planner's 2026-12-15 definition): kept answer a refusal with no deadline; offsets +8/+16/+24/+32; last
offset 39 - k (k = ticks since the later of the boot and the last plan tick: B = since the boot, C = since the flag);
offsets at/after the first idle hit never asked (B: none within 200; C: idle tick 71 after the flag, measured);
hitless only. P2 = the brief's P2 (a SpinningAxe's period): it never fires here. P2+spinner = the labelled variant.
"""
import json, sys
cells = {'l40b': {}, 'l40c': {}}
for l in open(sys.argv[1]):
    r = json.loads(l)
    if r['mode'] == 'page': cells[r['base']][r['k']] = r['page']
var = {}
for l in open(sys.argv[2]):
    r = json.loads(l)
    if r['mode'] == 'big':
        q = r['p2']; rw = q['row'] or {}
        base = 'l40b' if r['k'] in (21, 23, 47, 51, 55, 61) and not (r.get('uncapped') or r['base']).get('msg', '') else None
        var.setdefault(r['k'], []).append((q, rw, r))
IDLE_HIT = {'l40b': None, 'l40c': 71}

def dir_of(scan, k):
    p = cells[scan][k]
    if p['ok']: return None
    if not (p['kind'] == 'refusal' and not p.get('deadline')): return 'not asked (rule 1)'
    tr = []
    for d in (8, 16, 24, 32):
        if d > 39 - k: tr.append(f'+{d} cap'); break
        if IDLE_HIT[scan] is not None and k + d >= IDLE_HIT[scan]: tr.append(f'+{d} idle-hit'); break
        c = cells[scan].get(k + d)
        if c is None: tr.append(f'+{d} ?'); break
        if c['ok'] and not c['hits']: return f'+{d} → {c["ticks"]} t 0h'
        tr.append(f'+{d} ' + (f'{c["ticks"]}t {c["hits"]}h' if c['ok'] else '✗'))
    return 'refused: ' + ' / '.join(tr)

for scan in ('l40c', 'l40b'):
    fails = [k for k in sorted(cells[scan]) if not cells[scan][k]['ok']]
    fixed = [k for k in fails if (dir_of(scan, k) or '').startswith('+')]
    print(f'{scan}: {len(cells[scan])} cells, PAGE declines {len(fails)}: {fails}')
    print(f'  DIR (new rule) ships at {len(fixed)}: {fixed}')
    for k in fails: print(f'    k={k}: {dir_of(scan, k)}')
print('\nP2+spinner variant (uncapped one ask; C rows are l40c, B rows marked):')
for k, rows in sorted(var.items()):
    for q, rw, r in rows:
        print(f"  k={k}: gate={rw.get('gate')} solvedAt={rw.get('solvedAt')} work=+{rw.get('work')} → {q['ticks']} t {q['hits']}h; replay={q.get('replay', {}).get('hits')}h")
