#!/usr/bin/env python3
"""L63's exit (S1.stop L2/requests/7) at k idle ticks in front, four arms, both readings of the cap.
usage: python3 l63-summary.py > results/l63-summary.md
Cap 'unheld': the k idle ticks are unheld (the room ran them with no plan input), so only offsets d with k + d < 40 are
asked. Cap 'plan': the k ticks are played as an earlier plan's ticks, so the schedule starts at unheld 0 (all four
offsets) — and the ask is then a continuation (a refusal's outcome is a re-arrival, not a decline)."""
import json, os
H = os.path.dirname(os.path.abspath(__file__))
rows = [json.loads(l) for l in open(os.path.join(H, 'results', 'l63.jsonl'))]
def show(r):
    if r.get('error'): return 'ERROR ' + r['error'][:60]
    s = r.get('shipped')
    first = r['asks'][0] if r.get('asks') else None
    cut = '' if not first else ('640 cut' if first['passRows'] and first['passRows'][0][3] == 'budget' else 'uncut')
    if s: return f"{s['ticks']} t, {s['hits']} h" + (f" at +{s['offset']}" if s['offset'] else '') + f" [{r['work']} w, {r.get('reasks', 0)} re-asks]"
    return f"stuck: {r['end']} ({(r.get('why') or '')[:22]}) [{r['work']} w, {r.get('reasks', 0)} re-asks; first: {cut}]"
by = {(r['k'], r['arm'], r['cap']): r for r in rows}
ks = sorted({r['k'] for r in rows})
print('| k | neither | P1 | re-ask (cap: unheld) | re-ask (cap: plan) | both (cap: unheld) | both (cap: plan) |')
print('|---|---|---|---|---|---|---|')
for k in ks:
    g = lambda a, c='unheld': show(by[(k, a, c)]) if (k, a, c) in by else ('= unheld' if k == 0 and c == 'plan' else 'not run')
    print(f"| {k} | {g('neither')} | {g('p1')} | {g('reask')} | {g('reask', 'plan')} | {g('both')} | {g('both', 'plan')} |")
print()
for k in ks:
    for a in ('reask', 'both'):
        for c in ('unheld', 'plan'):
            r = by.get((k, a, c))
            if r and r.get('asks'):
                print(f"- k={k} {a} cap={c}: asks " + ', '.join(f"+{x['offset']}@{x['budget']}:{x['work']}w {'ok '+str(x['ticks'])+'t '+str(x['hits'])+'h' if x['ok'] else (x['why'] or '')[:18]} {('cut1' if x['passRows'] and x['passRows'][0][3]=='budget' else '')}" for x in r['asks']))
