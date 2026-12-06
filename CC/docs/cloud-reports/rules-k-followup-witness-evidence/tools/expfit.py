#!/usr/bin/env python3
"""rules-k-followup-witness Q3: test candidate thresholds of the no-arm-walk exposure (exposure.mjs) against EVERY witnessed Wand
verdict of rules-k-wand-rows-witness and rules-k-arms-witness (direction as witnessed). NOT wired; TIGHTEN only (a term can
only drop the Wand disjunct).
python3 tools/expfit.py exposure/exposure.json [--rows]"""
import json, sys, collections
d = json.load(open(sys.argv[1]))
YES = ['72 r0c11-r2c10', '72 r11c11-r11c6', '73 r0c4-r2c3', '73 r3c7-r4c4', '74 r1c7-r2c11', '74 r1c7-r2c2', '74 r2c2-r8c1',
       '74 r8c18-r2c11', '75 r11c3-r13c3', '75 r3c3-r11c3', '78 r0c16-r3c12', '99 r2c7-r8c10',             # wand-rows-witness
       '72 r11c6-r5c4', '74 r2c11-r2c2', '78 r8c8-r8c10', '72 r5c4-r11c6', '74 r2c2-r2c11']                  # arms-witness
NO = ['74 r2c11-r8c18', '77 r15c6-r18c6', '77 r18c6-r15c6', '78 r8c10-r8c8',                                 # wand-rows-witness
      '78 r0c2-r6c9', '78 r0c2-r8c10', '78 r3c9-r8c10', '78 r3c9-r8c8', '78 r4c2-r8c10', '78 r5c12-r8c8', '78 r5c6-r8c10',
      '78 r5c6-r8c8', '78 r6c11-r8c8', '78 r6c9-r8c10', '78 r6c9-r8c8', '78 r8c8-r6c9']                     # arms-witness (Wand col.)
NOT_K = ['80 r8c4-r9c5']   # GAME NO by the LavaTrap pit, not a K defect: listed, not fitted
by = {f"{r['level']} {r['pair']}": r for r in d}
def agg(r, key, how):
    v = [w.get(key) for w in r['walks'] if 'error' not in w and w.get(key) is not None]
    return None if not v else (min(v) if how == 'min' else max(v))
def single(r):   # one body (or none) touched on every walk
    return all(len(w.get('bodies', [])) <= 1 for w in r['walks'] if 'error' not in w)
print('witnessed rows found:', sum(k in by for k in YES + NO), 'of', len(YES + NO), '| missing', [k for k in YES + NO if k not in by])
for key in ('ELR', 'E', 'E24LR'):
    for how in ('min', 'max'):
        print(f'\n== {key} aggregated by {how} over arrivals')
        print('  YES:', sorted((agg(by[k], key, how), k) for k in YES if k in by))
        print('  NO :', sorted((agg(by[k], key, how), k, 'C2' if by[k]['c2'] else '1b') for k in NO if k in by))
        cand = sorted({v for r in d for v in [agg(r, key, how)] if v is not None})
        best = []
        for th in cand:
            # TERM: drop the Wand on a row (atlas pair, either direction) whose exposure > th in a direction
            moved = lambda k: (agg(by[k], key, how) or 0) > th
            caughtNO = [k for k in NO if k in by and moved(k)]
            wrongYES = [k for k in YES if k in by and moved(k)]
            best.append((th, len(caughtNO), len(wrongYES), [k for k in NO if k in by and not moved(k)], wrongYES))
        for th, c, w, miss, wy in best:
            if w == 0: last0 = (th, c, miss); 
        # the lowest threshold with no wrong YES, and how many NO it catches
        ok = [b for b in best if b[2] == 0]
        th0 = min(ok, key=lambda b: b[0]) if ok else None
        if th0: print(f'  lowest th with 0 wrong-YES: E > {th0[0]}: catches {th0[1]}/{len(NO)} NO; misses {th0[3]}')
        for th in (23, 30, 45, 53, 60, 90):
            b = max([x for x in best if x[0] <= th] or [best[0]], key=lambda x: x[0])
            print(f'  E > {th}: catches {b[1]} NO, wrong YES {b[2]} {b[4]}')
if '--rows' in sys.argv:
    th = float(sys.argv[sys.argv.index('--rows') + 1]) if len(sys.argv) > sys.argv.index('--rows') + 1 else 53
    key, how = 'ELR', 'min'
    pairs = collections.defaultdict(list)
    for r in d: pairs[(r['level'], r['atlasPair'])].append(r)
    moved = []
    for (lv, ap), rs in sorted(pairs.items()):
        hit = [r for r in rs if (agg(r, key, how) or 0) > th]
        if hit: moved.append((lv, ap, rs[0]['shape'], rs[0]['c2'], [(r['pair'], agg(r, key, how), single(r)) for r in rs]))
    print(f'\nROWS moved by E({how}) > {th}: {len(moved)} atlas rows (C2 already: {sum(1 for m in moved if m[3])})')
    for m in moved: print(' ', m)
