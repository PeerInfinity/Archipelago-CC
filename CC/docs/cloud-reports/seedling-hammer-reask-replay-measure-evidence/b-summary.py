#!/usr/bin/env python3
"""(b)'s four arms from results/b-*.jsonl. usage: python3 b-summary.py > results/b-summary.md

THE ARM RULE (an arm not run equals the arm it cannot differ from):
  P1     ran where neither's first ATTEMPT had its first pass cut by the budget and a held retry followed (`p1Eligible`).
         Elsewhere P1 = neither (`heldRetryPasses` returns the same list unless that first pass's limit is 'budget').
  re-ask ran where neither did not end in a plan (declined / failed / re-arrival). Elsewhere re-ask = neither (the
         schedule opens only on a room refusal, `jsRuntimeSolver.refused` → `roomRefusal`).
  both   ran where P1's answer was not a plan (the schedule may open on it), or where the re-ask arm's schedule asked
         a re-ask whose first attempt was budget-cut in its first pass (P1 acts inside it). Elsewhere both = P1 where
         P1 ran, else = re-ask.
"""
import json, os, collections
H = os.path.dirname(os.path.abspath(__file__))
def load(arm):
    p = os.path.join(H, 'results', f'b-{arm}.jsonl')
    return {json.loads(l)['fp']: json.loads(l) for l in open(p)} if os.path.exists(p) else {}
N, P, Q, B = load('neither'), load('p1'), load('reask'), load('both')
def arm(fp, a):
    if a == 'neither': return N[fp], 'ran'
    if a == 'p1': return (P[fp], 'ran') if fp in P else (N[fp], '= neither')
    if a == 'reask': return (Q[fp], 'ran') if fp in Q else (N[fp], '= neither')
    if fp in B: return B[fp], 'ran'
    if fp in P: return P[fp], '= P1'
    if fp in Q: return Q[fp], '= re-ask'
    return N[fp], '= neither'
def v(r):
    if r.get('error'): return ('error', None, None)
    s = r.get('shipped')
    return ('solved', s['ticks'], s['hits']) if s else ('stuck', None, None)
def show(r):
    if r.get('error'): return 'ERROR'
    s = r.get('shipped')
    if s: return f"{s['ticks']} t, {s['hits']} h" + (f" (+{s['offset']})" if s['offset'] else '')
    return f"stuck: {r['end']} ({(r.get('why') or '').replace('|', '/')[:40]})"
def cmp(n, x):
    a, b = v(n), v(x)
    if a == b: return 'unchanged'
    if a[0] == 'stuck' and b[0] == 'solved': return 'better: stuck → solved'
    if a[0] == 'solved' and b[0] == 'stuck': return 'worse: solved → stuck'
    if a[0] == b[0] == 'solved':
        if b[2] < a[2]: return 'better: hits removed'
        if b[2] > a[2]: return 'worse: hits added'
        if b[1] < a[1]: return 'better: shorter'
        if b[1] > a[1]: return 'worse: longer'
    return 'unchanged' if a == b else f'other {a}→{b}'
fps = sorted(N, key=lambda f: N[f]['name'])
import re
def short(f):
    n = re.sub(r'/request$', '', N[f]['name'])
    n = re.sub(r'(\.jsonl?\.gz|\.jsonl?)(?=L\d|/|$)', '', n)
    n = re.sub(r'/requests/0$', '', n)
    return re.sub(r'[.-]request(?=$|L\d|/)', '', n)
print('## Every request that any arm changes, or that is not a plan under "neither"\n')
print('| request | neither | P1 | re-ask | both | work N / P1 / RA / both | re-asks RA / both |')
print('|---|---|---|---|---|---|---|')
for f in fps:
    rows = {a: arm(f, a) for a in ('neither', 'p1', 'reask', 'both')}
    if all(cmp(N[f], rows[a][0]) == 'unchanged' for a in ('p1', 'reask', 'both')) and N[f].get('shipped'): continue
    cell = lambda a: show(rows[a][0]) + ('' if rows[a][1] == 'ran' or a == 'neither' else f' {rows[a][1]}')
    print(f"| {short(f)} | {cell('neither')} | {cell('p1')} | {cell('reask')} | {cell('both')} | "
          f"{rows['neither'][0].get('work')} / {rows['p1'][0].get('work')} / {rows['reask'][0].get('work')} / {rows['both'][0].get('work')} | "
          f"{rows['reask'][0].get('reasks', 0)} / {rows['both'][0].get('reasks', 0)} |")
print()
for a, label in (('p1', 'P1 alone'), ('reask', 're-ask alone'), ('both', 'both')):
    groups = collections.defaultdict(list)
    for f in fps:
        groups[cmp(N[f], arm(f, a)[0])].append(f)
    print(f'### {label} against neither')
    for g in sorted(groups):
        if g == 'unchanged': print(f'- unchanged: {len(groups[g])}'); continue
        items = '; '.join(f"{short(f)} ({show(N[f])} → {show(arm(f, a)[0])})" for f in groups[g])
        print(f'- {g} ({len(groups[g])}): {items}')
    print()
print('### the interaction: both against each switch alone')
for f in fps:
    b, p, q = arm(f, 'both')[0], arm(f, 'p1')[0], arm(f, 'reask')[0]
    if v(b) != v(p) or v(b) != v(q):
        print(f"- {short(f)}: neither {show(N[f])}; P1 {show(p)}; re-ask {show(q)}; both {show(b)} (both vs P1: {cmp(p, b)}; both vs re-ask: {cmp(q, b)})")
print()
print('### the set')
print(f"- requests: {len(N)}; neither solved {sum(1 for f in N if N[f].get('shipped'))}; arms run: P1 {len(P)}, re-ask {len(Q)}, both {len(B)}")
print(f"- live digest at the ask: matches the capture {sum(1 for f in N if N[f].get('liveMatches') is True)}, differs {sum(1 for f in N if N[f].get('liveMatches') is False)} "
      f"({', '.join(short(f) for f in fps if N[f].get('liveMatches') is False)}), no digest captured {sum(1 for f in N if N[f].get('liveMatches') is None)}")
print(f"- room source: {dict(collections.Counter(N[f]['sourceKind'].split(' [')[0] for f in N))}")
print(f"- seconds (4 processes on 4 cores): neither total {sum(N[f]['solveMs'] for f in N)/1000:.0f} s")
