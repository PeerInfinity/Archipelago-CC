#!/usr/bin/env python3
"""rules-k-too-strict-witness: witness the NO-ARM (naked) pass of one Rule-K row on the game.

  python3 tools/nakeddrive.py <level> <pair> [--suit=1] [--n=2] [--boots=x,y;x,y]

1. MODEL: rowline.mjs --hold=naked (or naked + Dark Suit with --suit=1, for an `And(Dark Suit, ARM)` shape), family g
   (go, waits 0/30/90, lateral offset ±4, two tolerances), every arrival of the source. Lines -> rows/L<l>.<pair>/naked[-suit]/.
2. GAME: n diverse model-clean lines (boot first, then wait 0 first), each on 2 fresh pages (wl.mjs, one fresh p4h page per
   tape, staged from the fresh page's slot array). A line GAME YES on both pages makes the row GAME YES.
3. No clean line, or no line YES on both pages: up to 4 more lines (the furthest, all written) are played once each, as
   NO evidence (contacts).
Writes rows/L<l>.<pair>/naked[-suit]/summary.json and prints SUMMARY <json>.
"""
import json, os, subprocess, sys, re, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(HERE)
lvl, pair = sys.argv[1], sys.argv[2]
opt = dict(a[2:].split('=', 1) for a in sys.argv[3:] if a.startswith('--'))
suit = opt.get('suit') == '1'
n = int(opt.get('n', 2))
hold = 'naked-suit' if suit else 'naked'
D = f'rows/L{lvl}.{pair}/{hold}'
os.makedirs(D, exist_ok=True)
args = ['node', 'tools/rowline.mjs', f'--level={lvl}', f'--pair={pair}', f'--hold={hold}', '--fam=g', f'--out={D}', '--write=all']
if 'boots' in opt: args.append(f"--boots={opt['boots']}")
p = subprocess.run(args, capture_output=True, text=True)
open(f'{D}/search.log', 'w').write(p.stdout + p.stderr)
rows = [json.loads(l[5:]) for l in p.stdout.splitlines() if l.startswith('SRCH ')]
tally = next((json.loads(l[6:]) for l in p.stdout.splitlines() if l.startswith('TALLY ')), None)
geo = [l for l in p.stdout.splitlines() if l.startswith(('GEO', 'ENTRIES'))]
if tally is None: print(p.stderr[-3000:], file=sys.stderr)

def key(name):
    m = re.search(r'\.B(\d+-\d+)\.', name); return m.group(1) if m else name
def diverse(names, k):
    by = collections.OrderedDict()
    for x in sorted(names, key=lambda s: ('.W0.' not in s, '.o0.' not in s, s)): by.setdefault(key(x), []).append(x)
    out = []
    while len(out) < k and any(by.values()):
        for b in list(by):
            if by[b] and len(out) < k: out.append(by[b].pop(0))
    return out
def play(names, repeat):
    if not names: return []
    q = subprocess.run(['node', 'tools/wl.mjs', f'--play={D}', f"--tapes={','.join(names)}", f'--repeat={repeat}'], capture_output=True, text=True)
    open(f'{D}/play.log', 'a').write(q.stdout + q.stderr)
    return [json.loads(l[4:]) for l in q.stdout.splitlines() if l.startswith('ROW ')]

clean = [r['line'] for r in rows if r.get('verdict') == 'MODEL-CLEAN']
game = play(diverse(clean, n), 2)
per = collections.defaultdict(list)
for g in game: per[g['tape']].append(g)
yes = [t for t, gs in per.items() if len(gs) >= 2 and all(g['verdict'] == 'GAME YES' for g in gs)]
extra = []
if len(yes) < n:
    # more clean lines first, then the furthest non-clean ones, once each (NO evidence)
    rest = [x for x in diverse(clean, n + 6) if x not in per][:4]
    if len(rest) < 4:
        far = sorted((r for r in rows if r.get('verdict') != 'MODEL-CLEAN'), key=lambda r: -r.get('ticks', 0))
        rest += [r['line'] for r in far if r['line'] not in per][:4 - len(rest)]
    extra = play(rest, 1)
    for g in extra: per[g['tape']].append(g)
    yes2 = [t for t in rest if t in clean and per[t] and per[t][0]['verdict'] == 'GAME YES']
    if yes2 and len(yes) < n:   # confirm on a 2nd page
        for g in play(yes2[:n - len(yes)], 1): per[g['tape']].append(g)
        yes = [t for t, gs in per.items() if len(gs) >= 2 and all(g['verdict'] == 'GAME YES' for g in gs)]
slim = lambda g: {k: g.get(k) for k in ('tape', 'rep', 'verdict', 'hits', 'maxHits', 'contactTicks', 'firstContact', 'tick_count', 'end', 'atGoal', 'finished')}
summ = {'level': int(lvl), 'pair': pair, 'hold': hold, 'geo': geo, 'model': tally, 'yesLines': yes,
        'verdict': 'GAME YES' if yes else ('GAME NO?' if per else 'UNPLAYED'),
        'game': [slim(g) for gs in per.values() for g in gs]}
json.dump(summ, open(f'{D}/summary.json', 'w'), indent=1)
print('SUMMARY ' + json.dumps({k: summ[k] for k in ('level', 'pair', 'hold', 'verdict', 'yesLines', 'model')}))
for g in summ['game']: print('  ', g['tape'], g['rep'], g['verdict'], 'hits', g['maxHits'], 'ct', g['contactTicks'], 'fc', g['firstContact'], 't', g['tick_count'])
