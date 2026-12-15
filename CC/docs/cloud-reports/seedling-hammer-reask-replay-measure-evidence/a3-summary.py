#!/usr/bin/env python3
"""A3's table and counts from results/a3.jsonl. usage: python3 a3-summary.py > results/a3-summary.md

OFF's continuation verdict is the OFF run's own (`off.contEnd`, recorded when ON's first attempt was not a plan;
else ON's first ask solved, which OFF asks identically). a3-run.mjs's `offOutcome` read only the first ATTEMPT,
so for a 640 cut that the held retry solved (86422, 86431, 86433) it wrongly ran OFF's re-arrival; those rows'
`off.rearr` are ignored here (the page would not re-arrive)."""
import json, os, collections
H = os.path.dirname(os.path.abspath(__file__))
rows = [json.loads(l) for l in open(os.path.join(H, 'results', 'a3.jsonl'))]
arr = {r['clock']: r for r in rows if r.get('stage') == 'arrival'}
cases = sorted((r for r in rows if r.get('idle') is not None), key=lambda r: (r['clock'], r['idle']))
REC = {(86420, 5): 'R1', (86460, 6): 'R2'}  # the two RECORDED cases; every other (clock, idle) is constructed

def off_outcome(c):
    if 'off' not in c: return 'first stay'
    if c['off']['contEnd'] == 'solved': return 'first stay'
    return 'after one re-arrival' if c['off']['rearr']['end'] == 'solved' else 'not within one re-arrival'

def shipped(c):
    if c['outcome'] == 'first stay':
        s = c['cont']['shipped']; st = c['cont']
    elif c['outcome'] == 'after one re-arrival':
        s = c['rearr']['shipped']; st = c['rearr']
    else: return None
    return s, st

print('Rows in **bold** are the two recorded games; every other row is constructed (clock and/or idle count).')
print()
print('| clock (phase) | idle | ON outcome | stage that solved: offset, ticks, hits | ON work (cont + re-arr) | ON solve s | OFF outcome |')
print('|---|---|---|---|---|---|---|')
for c in cases:
    s = shipped(c)
    work = c['cont']['work'] + (c['rearr']['work'] if c.get('rearr') else 0)
    ms = c['cont']['ms'] + (c['rearr']['ms'] if c.get('rearr') else 0)
    where = '—' if s is None else f"+{s[0]['offset']}, {s[0]['ticks']} t, {s[0]['hits']} h"
    k = (c['clock'], c['idle'])
    tag = f" **{REC[k]}**" if k in REC else ''
    print(f"| {c['clock']} ({c['phase']}){tag} | {c['idle']} | {c['outcome']} | {where} | {work} | {ms/1000:.1f} | {off_outcome(c)} |")

def counts(sel):
    on = collections.Counter(c['outcome'] for c in sel)
    off = collections.Counter(off_outcome(c) for c in sel)
    return on, off
print()
on, off = counts(cases)
print(f"ALL 40 cases: ON {dict(on)}; OFF {dict(off)}")
con, coff = counts([c for c in cases if (c['clock'], c['idle']) not in REC])
print(f"38 constructed cases: ON {dict(con)}; OFF {dict(coff)}")
for idle in (5, 6):
    o, f = counts([c for c in cases if c['idle'] == idle])
    print(f"idle {idle} (20 clocks): ON {dict(o)}; OFF {dict(f)}")
# per clock: both idle counts
per = collections.Counter()
peroff = collections.Counter()
for clk in sorted(arr):
    cs = [c for c in cases if c['clock'] == clk]
    per[' / '.join(c['outcome'] for c in cs)] += 1
    peroff[' / '.join(off_outcome(c) for c in cs)] += 1
print(f"per clock (idle 5 / idle 6), 20 clocks: ON {dict(per)}")
print(f"per clock (idle 5 / idle 6), 20 clocks: OFF {dict(peroff)}")
# offsets and hits of what ON shipped
offs = collections.Counter(); hits = collections.Counter()
for c in cases:
    s = shipped(c)
    if s: offs[(c['outcome'], s[0]['offset'])] += 1; hits[s[0]['hits']] += 1
print(f"ON shipped at (stage, offset): {dict(offs)}; hits of the shipped plan: {dict(hits)}")
# the arrival asks
a = collections.Counter((r['arrival']['end'], r['flagAt'], r['planTicks'], tuple(x['work'] for x in r['arrival']['asks'])) for r in arr.values())
print(f"arrival asks (20 clocks): {dict(a)}; seconds {min(r['arrival']['ms'] for r in arr.values())/1000:.1f}-{max(r['arrival']['ms'] for r in arr.values())/1000:.1f}")
# re-ask counts on the continuation
ra = collections.Counter(len({x['offset'] for x in c['cont']['asks']}) - 1 for c in cases)
print(f"continuation re-asks made (ON): {dict(sorted(ra.items()))}")
