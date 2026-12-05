#!/usr/bin/env python3
"""rules-k-arms-witness: per-ARM re-pricing sketch for Rule K (NOT wired; TIGHTEN only), from class data, no level literal.

The game constants, each from the source (vendor/seedling/src):
  hitsTimerMax 30                      Enemy.as:24 (a landed hit makes a body harmless that long: hitPlayer is gated on
                                       hitsTimer <= 0, Enemy.as:211-221; a new hit needs it <= 0 too, Enemy.as:147)
  LavaRunner hitsMax 2                 LavaRunner.as:41
  per arm: damage, delivery delay, bodies per press
    wand    0.5   7 t  1 (the shot stops on the first Enemy)        WandShot.as:29,116; Player.as:1056-1059 (wandEnd)
    sword1  1     0 t  every body in a 16 x 32 rect, reach 16        Player.as:113-116,899-951 (slash, getSlashRect)
    spear   2     0 t  every body in a 32 x 5 line, no sight gate    Player.as:144-145,954-991 (spear)
    shield2 0.5   0 t  the body the front box touches while moving  Player.as:211,1691-1709 (shieldBump), 1139-1250 (box)
  n(arm) = ceil(hitsMax / damage) landed hits to kill, each >= hitsTimerMax apart.
  player floor speed ~1.15 px/t (tools/speed.mjs: 1.35/1.10/0.85 cycle).

Inputs: classify/classify.json.gz (tools/classify.mjs on the base): per row, reachAll = for each LavaRunner of the level that
reaches a lane cell (crossing + component tiles within 2) in the no-arm stand test, the number of such cells and the
earliest contact tick.

Terms (per row r, per arm a):
  C2(r)       >= 2 bodies with tMin <= hitsTimerMax                           (rules-k-wand-rows-witness)
  E_b(r)      cells_b * 16 / v   (ticks the walk spends in body b's reach)   (the brief's exposure term)
  covers(a,b) n(a) == 1  or  E_b <= hitsTimerMax - delay(a)                  (one landed hit covers b's whole exposure)
  pass(a,r)   covers(a,b) for every b with tMin <= hitsTimerMax + E_b, and (not C2 or multi(a))
python3 tools/perarm.py [--rows] [--witness=table.json]
"""
import gzip, json, os, sys, math, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(gzip.open(f'{HERE}/classify/classify.json.gz'))
HT = 30; HITS_MAX = 2; V = 1.15; TILE = 16
ARMS = {  # damage, delay, multi-body per press
    'wandonly': (0.5, 7, False), 'sword1': (1, 0, True), 'ghostspear': (2, 0, True), 'shield2': (0.5, 0, False)}
def n_of(a): return math.ceil(HITS_MAX / ARMS[a][0])
def terms(r):
    ra = r.get('reachAll', {})
    fast = {b: v for b, v in ra.items() if v['tMin'] <= HT}
    E = {b: v['cells'] * TILE / V for b, v in ra.items()}
    return ra, fast, E
def passes(a, r):
    ra, fast, E = terms(r)
    dmg, delay, multi = ARMS[a]
    if len(fast) >= 2 and not multi: return False, 'C2 single-target'
    for b, v in ra.items():
        if v['tMin'] > HT + E[b]: continue   # the walk is out of its reach before it arrives
        if n_of(a) > 1 and E[b] > HT - delay: return False, f'exposure {b} {E[b]:.0f}t > {HT - delay}t'
    return True, ''
seen = {}
for r in d['rows']:
    k = (r['level'], r['pair'])
    if k in seen: continue
    seen[k] = r
print('distinct rows', len(seen))
moves = {a: [] for a in ARMS}
for k, r in sorted(seen.items()):
    for a in ARMS:
        ok, why = passes(a, r)
        if not ok: moves[a].append((k, r['shape'], why))
for a in ARMS: print(f'{a}: TIGHTEN {len(moves[a])} rows; by level', dict(collections.Counter(k[0] for k, _, _ in moves[a])),
                     '| by reason', dict(collections.Counter(w.split(' ')[0] for _, _, w in moves[a])))
if '--rows' in sys.argv:
    for a in ARMS:
        for k, s, w in moves[a]: print('MOVE', a, k[0], k[1], '|', s, '|', w)
if '--all' in sys.argv:
    for k, r in sorted(seen.items()):
        ra, fast, E = terms(r)
        print('ROW', k[0], k[1], '|', r['shape'], '| C2' if len(fast) >= 2 else '|  -', '|', ' '.join(f"{b.split('@')[1]}:t{v['tMin']}/c{v['cells']}/E{E[b]:.0f}" for b, v in ra.items()))
