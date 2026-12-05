#!/usr/bin/env python3
"""rules-k-arms-witness: the row x arm verdict matrix from every rows/<L>.<pair>/<hold>[+suit][<sfx>].summary.json (armdrive.py)
and rows/<L>.<pair>/wandonly-blind<sfx>.summary.json (blindrow.sh).  python3 tools/matrix.py [--detail] [--json=out.json]
Per (row, arm): GAME YES if any variant has a line clean on 2 fresh pages; else GAME NO if any variant has >= 4 distinct game
lines with contacts; else UNWITNESSED. --detail lists every variant (search space: model lines tried / clean, game lines played,
contact lines, the YES line)."""
import json, glob, os, re, sys, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(HERE)
ARMS = ['sword1', 'ghostspear', 'shield2', 'wandonly']
cell = collections.defaultdict(list)
for f in sorted(glob.glob('rows/*/*.summary.json')):
    row = f.split('/')[1]
    base = os.path.basename(f)[:-len('.summary.json')]
    s = json.load(open(f))
    if base.startswith('wandonly-blind'):
        arm, var = 'wandonly', 'blind' + base[len('wandonly-blind'):]
        cell[(row, arm)].append({'var': var, 'verdict': s['verdict'], 'model': None, 'played': s['lines'], 'contact': s['contactLines'], 'yes': s['yes'][:1], 'errors': s['errors']})
        continue
    m = re.match(r'(sword1|ghostspear|shield2|wandonly)(\+suit)?(.*)$', base)
    if not m: continue
    arm, suit, sfx = m.groups()
    tally = s.get('model') or {}
    played = len(s.get('byLine', {}))
    cell[(row, arm)].append({'var': (suit or '') + (sfx or ''), 'verdict': s['verdict'], 'model': f"{tally.get('clean', '?')}/{tally.get('tried', '?')}",
                             'played': played, 'contact': s.get('distinctContactLines'), 'yes': s.get('yesLines', [])[:1], 'mode': s.get('mode'), 'errors': sum(1 for g in s.get('game', []) if g.get('error'))})
def overall(vs):
    if any(v['verdict'] == 'GAME YES' for v in vs): return 'YES'
    if any(v['verdict'] == 'GAME NO' for v in vs): return 'NO'
    return 'UNW' if vs else '—'
rows = sorted({r for r, _ in cell}, key=lambda r: (int(r[1:3]), r))
print('| row | ' + ' | '.join(ARMS) + ' |'); print('|---|' + '---|' * len(ARMS))
out = {}
for r in rows:
    out[r] = {a: {'overall': overall(cell[(r, a)]), 'variants': cell[(r, a)]} for a in ARMS}
    print(f'| {r} | ' + ' | '.join(f"{out[r][a]['overall']}" + (f" ({'/'.join(v['var'] or 'base' for v in cell[(r, a)] if v['verdict'] == 'GAME YES')[:30]})" if out[r][a]['overall'] == 'YES' else '') for a in ARMS) + ' |')
if '--detail' in sys.argv:
    for r in rows:
        for a in ARMS:
            for v in cell[(r, a)]:
                print('DETAIL', r, a, v['var'] or 'base', v['verdict'], 'model', v['model'], 'game lines', v['played'], 'contact', v['contact'], 'err', v['errors'], 'yes', v['yes'])
j = next((x.split('=', 1)[1] for x in sys.argv if x.startswith('--json=')), None)
if j: json.dump(out, open(j, 'w'), indent=1)
