#!/usr/bin/env python3
"""rules-k-too-strict-witness: the separation metric D* per atlas row = min over the row's directions of (max over the
direction's arrivals of the naked walk's closest live-chaser distance before arrival, px; a walk that never arrives, or is
hit by ANY source, scores 0). Prints D* for every witnessed row (YES / NO, with pinch), the margin between the classes,
and the LOOSEN list for `NotC2 and D* >= theta`.   python3 tools/dstar.py census/census.json exposure/exposure.json [theta]"""
import json, sys, gzip
open_ = lambda p: gzip.open(p, "rt") if p.endswith(".gz") else open(p)
C = {f"{r['level']} {r['pair']}": r for r in json.load(open_(sys.argv[1]))['rows']}
E = {f"{r['level']} {r['pair']}": r for r in json.load(open_(sys.argv[2]))}
src = open(__file__.replace('dstar.py', 'fit.py')).read()
ns = {'C': C, 'E': E}; exec(src[src.index('YES = {'):src.index('walks = lambda')], ns)
label, dirs = ns['label'], ns['dirs']
theta = float(sys.argv[3]) if len(sys.argv) > 3 else 24
def score(w): return 0 if ('error' in w or w.get('refused') or w.get('tEnd') is None or w.get('allHits')) else w.get('minD', 0)
def dstar(r): return min((max((score(w) for w in E.get(d, {}).get('walks', [])), default=0) for d in dirs(r)), default=0)
rows = sorted(C.values(), key=lambda r: (r['level'], r['pair']))
print('witnessed rows: D* (px), pinch')
for lab in ('YES', 'NO'):
    xs = sorted((round(dstar(r), 1), f"L{r['level']} {r['pair']}", 'PINCH' if r['pinch'] else '') for r in rows if label(r) == lab)
    print(f' {lab}:', xs)
yes_np = [dstar(r) for r in rows if label(r) == 'YES' and not r['pinch']]
no_np = [dstar(r) for r in rows if label(r) == 'NO' and not r['pinch']]
print(f'non-pinch NO max D* = {max(no_np):.1f}; non-pinch YES D* sorted = {sorted(round(x,1) for x in yes_np)}')
lo = [r for r in rows if not r['pinch'] and dstar(r) >= theta]
print(f'\nLOOSEN under NotC2 and D* >= {theta}: {len(lo)} atlas rows')
for r in lo: print(f"  L{r['level']} {r['pair']:14} {'bidir' if r['bidir'] else 'dir':5} D*={dstar(r):6.1f} label={label(r)} {r['shape']}")
