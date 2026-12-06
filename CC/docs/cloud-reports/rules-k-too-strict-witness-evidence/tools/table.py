#!/usr/bin/env python3
"""Per-row table from rows/*/summary.json + classify/classify.json: python3 tools/table.py"""
import gzip, json, glob, os, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cls = json.load(gzip.open(f'{HERE}/classify/classify.json.gz'))
def rowcls(l, pair):
    a, b = pair.split('-')
    for r in sorted(cls['rows'], key=lambda r: r['pair'] != f'{a}->{b}'):
        if r['level'] == l and r['pair'] in (f'{a}->{b}', f'{b}->{a}'):
            return r['cls'], r['shape'], ', '.join(f"{g.split('@')[1]}:{p['cls']}" for g, p in r['guards'].items())
    return '?', '?', ''
print('| Level | Pair | Guard(s): class | Row class | Shape | Model Wand clean/tried | GAME (Wand) | Control (no Wand) | Naked model clean/tried |')
print('|---|---|---|---|---|---|---|---|---|')
for f in sorted(glob.glob(f'{HERE}/rows/*/summary.json'), key=lambda f: (int(f.split('/L')[-1].split('.')[0]), f)):
    s = json.load(open(f))
    c, shape, gs = rowcls(s['level'], s['pair'])
    gl = s.get('wandGameLines', {})
    nyes = len(s['wandYesLines'])
    if nyes: g = f"**GAME YES** ({nyes} line(s) × 2 pages)"
    else:
        contact = sum(1 for v in gl.values() if any(x == 'GAME NO' for x in v))
        g = f"no YES: {contact}/{len(gl)} game lines GAME NO"
    ctl_rows = s.get('control', [])
    cy = len(s['controlYes']); ny = len(s.get('nakedYesLines', []))
    ctl = f"{'**PASSES**' if cy or ny else 'GAME NO'} (retape {cy}/{len(ctl_rows)} YES; naked-search {ny} YES)"
    m = s['model'] or {}; nm = s['nakedModel'] or {}
    print(f"| {s['level']} | {s['pair']} | {gs} | {c} | {shape} | {m.get('clean')}/{m.get('tried')} | {g} | {ctl} | {nm.get('clean')}/{nm.get('tried')} |")
