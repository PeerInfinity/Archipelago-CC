#!/usr/bin/env python3
"""rules-k-too-strict-witness: candidate "the arm term is not needed" conditions, scored against EVERY witnessed no-arm
verdict (this slice's game tapes + the three earlier report slices). The unit is the ATLAS ROW (one rule): a bidirectional
row is loosened in both directions, so its label is NO when any direction is NO and YES only when both directions are YES;
a split (directional) row is its own direction.

  python3 tools/fit.py census/census.json exposure/exposure.json [--rows <COND>]

Prints each candidate's confusion matrix (rows), its wrong-YES list (a row the condition would loosen that the game
refuses: an honesty defect), and its margin. --rows <COND> lists every atlas row the condition loosens."""
import json, sys, gzip
import collections
open_ = lambda p: gzip.open(p, "rt") if p.endswith(".gz") else open(p)
C = {f"{r['level']} {r['pair']}": r for r in json.load(open_(sys.argv[1]))['rows']}
E = {f"{r['level']} {r['pair']}": r for r in json.load(open_(sys.argv[2]))}

# ── no-arm verdicts by DIRECTION (holder: nothing beyond what the row's shape requires apart from the arm) ──────────────
YES = {   # GAME YES, >= 1 line x 2 fresh p4h pages, 0 hits, 0 contact ticks (this slice: rows/<L.pair>/naked[-suit]/summary.json)
    '72 r0c11-r2c10', '72 r2c10-r0c11', '72 r11c11-r11c6', '72 r11c6-r11c11', '72 r11c6-r5c4', '72 r5c4-r11c6',
    '73 r0c4-r2c3', '73 r2c3-r0c4', '73 r3c7-r4c4', '73 r4c4-r3c7',
    '74 r1c7-r2c11', '74 r2c11-r1c7', '74 r1c7-r2c2', '74 r2c2-r1c7', '74 r8c18-r2c11', '74 r2c11-r2c2', '74 r2c2-r2c11',
    '75 r11c3-r13c3', '75 r13c3-r11c3', '75 r3c3-r11c3',
    '78 r0c16-r3c12', '78 r3c12-r0c16', '78 r8c8-r8c10',
    '99 r2c7-r8c10', '99 r8c10-r2c7',
}
NO = {    # GAME NO: >= 4 distinct game lines, every one with a contact; cause from tools/contacts.py
    '74 r2c11-r8c18': 'LavaRunner@208,96 (this slice 4/4; wand-rows-witness 4/4)',
    '74 r2c2-r8c1': 'Bulb (this slice 4/4; wand-rows-witness 4/4)',
    '75 r11c3-r3c3': 'LavaRunner@8,112, naked + Dark Suit (this slice 4/4, model 0/96)',
    '77 r15c6-r18c6': 'LavaRunner x2 (this slice 4/4; wand-rows-witness 4/4)',
    '77 r18c6-r15c6': 'LavaRunner x2 (this slice 4/4; wand-rows-witness 4/4)',
    '78 r8c10-r8c8': 'LavaRunner x2 (this slice 4/4; wand-rows-witness 4+4)',
    '78 r4c2-r8c10': 'LavaRunner (this slice 4/4, + suit)', '78 r5c12-r8c8': 'LavaRunner (this slice 4/4, + suit)',
    '78 r6c11-r8c8': 'LavaRunner (this slice 4/4, + suit)', '78 r8c8-r6c9': 'LavaRunner (this slice 4/4, + suit)',
}
NO_INFERRED = {   # the Wand holder is GAME NO (rules-k-arms-witness) and a Wand holder can play every naked line
    '78 r0c2-r6c9', '78 r0c2-r8c10', '78 r3c9-r8c10', '78 r3c9-r8c8', '78 r5c6-r8c10', '78 r5c6-r8c8', '78 r6c9-r8c10', '78 r6c9-r8c8',
}
def dirs(r):
    a, b = r['pair'].split('-')
    return [f"{r['level']} {a}-{b}"] + ([f"{r['level']} {b}-{a}"] if r['bidir'] else [])
def label(r):
    ds = dirs(r)
    if any(d in NO or d in NO_INFERRED for d in ds): return 'NO'
    if all(d in YES for d in ds): return 'YES'
    if any(d in YES for d in ds): return 'YES1'   # one direction of a bidirectional row witnessed YES, the other not
    return None

walks = lambda r: [w for d in dirs(r) for w in E.get(d, {}).get('walks', [])]
ok = lambda w: 'error' not in w and not w.get('refused') and w.get('tEnd') is not None   # a model refusal is unmeasured: never loosens
COND = {
    'C2-false (production NotC2)':    lambda r: not r['pinch'],
    'STAND none (no body touches a still player on the lane, 300 t)': lambda r: r['minReach'] is None,
    'LANE OFF CUT (no standable lane cell is a K cut cell; cut cells lie in the runRange leash)': lambda r: r['laneOnCut'] == 0,
    'STAND > 30':  lambda r: r['minReach'] is None or r['minReach'] > 30,
    'STAND > 60':  lambda r: r['minReach'] is None or r['minReach'] > 60,
    'STAND > 90':  lambda r: r['minReach'] is None or r['minReach'] > 90,
    'EXP0 some arrival (each dir)': lambda r: all(any(ok(w) and w['E'] == 0 for w in E.get(d, {}).get('walks', [])) for d in dirs(r)),
    'EXP0 every arrival (no chaser contact on the naked walk)': lambda r: bool(walks(r)) and all(ok(w) and w['E'] == 0 for w in walks(r)),
    'EXP0-any-source every arrival (no hit of ANY source)': lambda r: bool(walks(r)) and all(ok(w) and not w.get('allHits') for w in walks(r)),
    'EXP24 every arrival (no chaser within 24 px before arrival)': lambda r: bool(walks(r)) and all(ok(w) and w['E24'] == 0 for w in walks(r)),
    'EXP0 every arrival AND STAND > 30': lambda r: bool(walks(r)) and all(ok(w) and w['E'] == 0 for w in walks(r)) and (r['minReach'] is None or r['minReach'] > 30),
    'SOME0 NotC2 (each dir: some arrival, naked walk has no chaser contact; and not a pinch)': lambda r: (not r['pinch']) and all(any(ok(w) and w['E'] == 0 for w in E.get(d, {}).get('walks', [])) for d in dirs(r)),
    'SOME24 NotC2 (each dir: some arrival, naked walk, no chaser within 24 px; not a pinch)': lambda r: (not r['pinch']) and all(any(ok(w) and w['E24'] == 0 for w in E.get(d, {}).get('walks', [])) for d in dirs(r)),
    'SOMEANY24 NotC2 (each dir: some arrival, no hit of any source, minD >= 24; not a pinch)': lambda r: (not r['pinch']) and all(any(ok(w) and not w.get('allHits') and w.get('minD', 0) >= 24 for w in E.get(d, {}).get('walks', [])) for d in dirs(r)),
    'EXPANY every arrival AND minD >= 24 px': lambda r: bool(walks(r)) and all(ok(w) and not w.get('allHits') and w.get('minD', 0) >= 24 for w in walks(r)),
}
def margin(r):
    ws = walks(r)
    return min((w.get('minD', 0) for w in ws), default=None)
rows = list(C.values())
for name, f in COND.items():
    m = collections.Counter(); wrong = []; caught = []
    for r in rows:
        lab = label(r); c = f(r)
        m[(lab, c)] += 1
        if lab == 'NO' and c: wrong.append(f"L{r['level']} {r['pair']}")
    k = lambda lab, c: m[(lab, c)]
    print(f"\n== {name}")
    print(f"   loosens {sum(1 for r in rows if f(r))}/{len(rows)} atlas rows")
    print(f"   witnessed YES (both dirs) : cond TRUE {k('YES', True):2}  FALSE {k('YES', False):2}")
    print(f"   witnessed YES (one dir)   : cond TRUE {k('YES1', True):2}  FALSE {k('YES1', False):2}")
    print(f"   witnessed NO              : cond TRUE {k('NO', True):2}  FALSE {k('NO', False):2}   <- TRUE here = WRONG-YES {wrong}")
    print(f"   unwitnessed               : cond TRUE {k(None, True):2}  FALSE {k(None, False):2}")
    ys = [(margin(r), f"L{r['level']} {r['pair']}") for r in rows if label(r) in ('YES', 'YES1') and not f(r)]
    if ys: print(f"   witnessed YES it misses: {sorted(ys, key=lambda x: (x[0] is None, x[0]))}")
if '--rows' in sys.argv:
    name = sys.argv[sys.argv.index('--rows') + 1]
    f = next(v for k, v in COND.items() if k.startswith(name))
    print(f'\n== LOOSEN rows under {name}')
    for r in rows:
        if f(r):
            ws = walks(r)
            print(f"L{r['level']} {r['pair']:14} {('bidir' if r['bidir'] else 'dir'):5} {r['shape']:60} label={label(r)} minReach={r['minReach']} minD={margin(r)} tEnd={[w.get('tEnd') for w in ws]}")
