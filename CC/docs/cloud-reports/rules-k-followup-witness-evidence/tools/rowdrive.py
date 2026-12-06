#!/usr/bin/env python3
"""rules-k-wand-rows-witness: witness ONE Rule-K row end to end (model search -> game -> no-Wand control).

  python3 tools/rowdrive.py <level> <pair> [--hold=wandonly] [--fam=g,s] [--boots=x,y;x,y]

1. MODEL: rowline.mjs under the wand-on-chaser hook, holdings <hold>; clean lines are written to rows/<L>.<pair>/<hold>/.
2. GAME (Wand): up to 4 clean lines, chosen for diversity (family x boot first), each on 2 fresh pages (wl.mjs).
   A line that is GAME YES on both pages makes the row GAME YES.
3. If the model found NO clean Wand line: 4 distinct Wand lines (the ones that went furthest, diverse) are played once
   each on the game, to record the contacts (GAME NO evidence needs >= 4 distinct game lines with contacts).
4. CONTROL: every Wand line played is re-staged with no Wand (retape.mjs, same keys, `primary` dropped) and played once;
   the naked model search (family g) also runs, and any naked model-clean line is played on 2 pages.
Prints one JSON summary line (SUMMARY ...) and writes rows/<L>.<pair>/summary.json.
"""
import json, os, subprocess, sys, re, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(HERE)
lvl, pair = sys.argv[1], sys.argv[2]
opt = dict(a[2:].split('=', 1) for a in sys.argv[3:] if a.startswith('--'))
hold = opt.get('hold', 'wandonly')
fam = opt.get('fam', 'g,s')
D = f'rows/L{lvl}.{pair}'
os.makedirs(D, exist_ok=True)
NODE = ['node', '--import', './tools/wand-hit-register.mjs']
ENV = dict(os.environ, WAND_CHASER_HIT='1')

def search(h, f, out, write='clean'):
    args = NODE + ['tools/rowline.mjs', f'--level={lvl}', f'--pair={pair}', f'--hold={h}', f'--fam={f}', f'--out={out}', f'--write={write}']
    if 'boots' in opt: args.append(f"--boots={opt['boots']}")
    p = subprocess.run(args, env=ENV, capture_output=True, text=True)
    rows = [json.loads(l[5:]) for l in p.stdout.splitlines() if l.startswith('SRCH ')]
    tally = next((json.loads(l[6:]) for l in p.stdout.splitlines() if l.startswith('TALLY ')), None)
    geo = next((l for l in p.stdout.splitlines() if l.startswith(('GEO', 'ENTRIES'))), None)
    with open(f'{out}.log', 'w') as fh: fh.write(p.stdout + p.stderr)
    if tally is None: print(p.stderr[-2000:], file=sys.stderr)
    return rows, tally, [l for l in p.stdout.splitlines() if l.startswith(('GEO', 'ENTRIES'))]

def play(d, names, repeat):
    if not names: return []
    p = subprocess.run(['node', 'tools/wl.mjs', f'--play={d}', f"--tapes={','.join(names)}", f'--repeat={repeat}'], capture_output=True, text=True)
    out = [json.loads(l[4:]) for l in p.stdout.splitlines() if l.startswith('ROW ')]
    with open(f'{d}/play.log', 'a') as fh: fh.write(p.stdout + p.stderr)
    return out

def key(name):  # diversity key: family + boot
    m = re.search(r'\.(g|s)\.B(\d+-\d+)', name)
    return m.groups() if m else (name, '')

def diverse(names, n):
    by = collections.OrderedDict()
    for x in names: by.setdefault(key(x), []).append(x)
    pick = []
    while len(pick) < n and any(by.values()):
        for k in list(by):
            if by[k] and len(pick) < n: pick.append(by[k].pop(0))
    return pick

wd = f'{D}/{hold}'
rows, tally, geo = search(hold, fam, wd)
clean = [r['line'] for r in rows if r.get('verdict') == 'MODEL-CLEAN']
summary = {'level': int(lvl), 'pair': pair, 'hold': hold, 'geo': geo, 'model': tally, 'game': [], 'control': [], 'nakedModel': None}
if clean:
    chosen = diverse(clean, 4)
    summary['game'] = play(wd, chosen, 2)
else:
    # no model-clean line: write the furthest-going diverse lines and play them once (GAME NO evidence)
    def depth(r): return (r.get('firstContact') or {}).get('t', r.get('ticks', 0))
    ranked = sorted([r for r in rows if 'line' in r and 'error' not in r], key=lambda r: -depth(r))
    chosen = diverse([r['line'] for r in ranked], 4)
    wa = f'{wd}-nofound'
    os.makedirs(wa, exist_ok=True)
    args = NODE + ['tools/rowline.mjs', f'--level={lvl}', f'--pair={pair}', f'--hold={hold}', f'--fam={fam}', f'--out={wa}', '--write=all', f"--only={','.join(chosen)}"]
    if 'boots' in opt: args.append(f"--boots={opt['boots']}")
    subprocess.run(args, env=ENV, capture_output=True, text=True)
    summary['game'] = play(wa, chosen, 1)
    wd = wa
# control: the played Wand lines with no Wand
cd = f'{D}/ctl'
played = sorted({g['tape'] for g in summary['game'] if 'tape' in g})
for n in played:
    subprocess.run(['node', 'tools/retape.mjs', wd, n, 'naked', cd], capture_output=True, text=True)
summary['control'] = play(cd, [f'ctl.naked.{n}' for n in played], 1)
nrows, ntally, _ = search('naked', 'g', f'{D}/naked')
summary['nakedModel'] = ntally
nclean = [r['line'] for r in nrows if r.get('verdict') == 'MODEL-CLEAN']
if nclean: summary['nakedGame'] = play(f'{D}/naked', diverse(nclean, 3), 2)
def verdict(gs, reps):
    by = collections.defaultdict(list)
    for g in gs: by[g.get('tape')].append(g.get('verdict'))
    yes = [t for t, v in by.items() if len(v) >= reps and all(x == 'GAME YES' for x in v)]
    return yes, by
yes, by = verdict(summary['game'], 2)
summary['wandYesLines'] = yes
summary['wandGameLines'] = {t: v for t, v in by.items()}
cy, cby = verdict(summary['control'], 1)
summary['controlYes'] = cy
ny, _ = verdict(summary.get('nakedGame', []), 2)
summary['nakedYesLines'] = ny
with open(f'{D}/summary.json', 'w') as fh: json.dump(summary, fh, indent=1)
print('SUMMARY', json.dumps({k: summary[k] for k in ['level', 'pair', 'hold', 'model', 'nakedModel', 'wandYesLines', 'controlYes', 'nakedYesLines']} | {'gameRows': [(g.get('tape'), g.get('verdict'), (g.get('firstContact') or {}).get('t')) for g in summary['game']], 'ctlRows': [(g.get('tape'), g.get('verdict')) for g in summary['control']]}))
