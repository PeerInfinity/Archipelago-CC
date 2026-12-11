#!/usr/bin/env python3
"""rules-l72-weapon-witness: fightdrive.py = armdrive.py with the model search swapped for tools/fight.mjs (the generic
fight policy + timing repair). Original header: rules-k-arms-witness: witness ONE (Rule-K row, arm) on the GAME.

  python3 tools/fightdrive.py <level> <pair> <hold> [--suit=1] [--boots=x,y] [--offs=0,-3,3] [--first=3] [--more=12] [--sfx=]

hold: sword1 | ghostspear | shield2 | wandonly.  --suit=1 adds the Dark Suit (only where the row's shape asks it).
1. MODEL: armline.mjs (the auto-arm search; the wand-on-chaser hook stays registered for wandonly), clean lines -> rows/<L>.<pair>/<hold>/.
2. GAME: up to --first (default 3 here, ARM_FIRST; 6 in rules-k-arms-witness) diverse model-clean lines, ONE fresh page each; any GAME YES is replayed on a 2nd fresh page. If none
   is YES on both, up to --more further clean lines the same way. GAME YES = one line clean (0 hits, 0 contact ticks, at the
   destination) on 2 fresh pages.
3. No model-clean line: the 8 furthest-going diverse lines are written and played once each (GAME NO evidence).
Writes rows/<L>.<pair>/<hold>.summary.json and prints SUMMARY {...}.
"""
import json, os, subprocess, sys, re, collections
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(HERE)
lvl, pair, hold = sys.argv[1], sys.argv[2], sys.argv[3]
opt = dict(a[2:].split('=', 1) for a in sys.argv[4:] if a.startswith('--'))
fam = opt.get('fam', 'g,s')
suit = opt.get('suit') == '1'
D = f'rows/L{lvl}.{pair}'
os.makedirs(D, exist_ok=True)
NODE = ['node', '--import', './tools/wand-hit-register.mjs']
# rules-l73-spear-witness: the wand hook's anchor moved on this base (levelRun now carries the WANDCHASERHIT fidelity
# switch); only a wand holding needs it, so it is armed for wandonly alone.
# For the wand the base's own switch is used instead (contactFidelity.js:3320, SEEDLING_WAND_SHOT_CHASER_HIT=1 in node only).
ENV = dict(os.environ, WAND_CHASER_HIT='0', **({'SEEDLING_WAND_SHOT_CHASER_HIT': '1', 'WAND_ICETURRET_ORDER': '1', 'SEEDLING_WAND_SHOT_CHASER_BODIES': '1', 'SEEDLING_WAND_SHOT_ENEMY_BODIES': '1', 'WAND_KILL_EXPLOSION': '1'} if hold == 'wandonly' else {}))
tag = 'fight-' + hold + ('+suit' if suit else '') + ('+swim' if opt.get('swim') == '1' else '') + opt.get('sfx', '')

def sargs(out, write, only=None):
    a = NODE + ['tools/fight.mjs', f'--level={lvl}', f'--pair={pair}', f'--hold={hold}', f'--out={out}', f'--write={write}']
    for k in ('offs', 'stand', 'kmax', 'swim', 'gate', 'dsttiles', 'watch', 'timer', 'exittile', 'avoid'):
        if k in opt: a.append(f"--{k}={opt[k]}")
    if suit: a.append('--suit=1')
    if 'boots' in opt: a.append(f"--boots={opt['boots']}")
    if 'via' in opt: a.append(f"--via={opt['via']}")
    if opt.get('pullstop') == '1': a.append('--pullstop=1')
    for k in ('perp', 'dmax'):
        if k in opt: a.append(f'--{k}={opt[k]}')
    if 'bootpx' in opt: a.append(f"--bootpx={opt['bootpx']}")
    if only: a.append(f"--only={','.join(only)}")
    return a

def play(d, names, repeat=1, base=0):
    if not names: return []
    p = subprocess.run(['node', 'tools/wl.mjs', f'--play={d}', f"--tapes={','.join(names)}", f'--repeat={repeat}', '--par=3', f'--rep-base={base}'], capture_output=True, text=True)
    out = [json.loads(l[4:]) for l in p.stdout.splitlines() if l.startswith('ROW ')]
    with open(f'{d}/play.log', 'a') as fh: fh.write(p.stdout + p.stderr)
    return out

def key(name):
    # diversity key: the fight parameters, without the repair suffix
    return (re.sub(r"\.p\d+-\d+", "", name).split('.f.')[-1],)

def diverse(names, n, skip=()):
    by = collections.OrderedDict()
    for x in names:
        if x not in skip: by.setdefault(key(x), []).append(x)
    pick = []
    while len(pick) < n and any(by.values()):
        for k in list(by):
            if by[k] and len(pick) < n: pick.append(by[k].pop(0))
    return pick

wd = f'{D}/{tag}'
os.makedirs(wd, exist_ok=True)
p = subprocess.run(sargs(wd, 'clean'), env=ENV, capture_output=True, text=True)
with open(f'{wd}.log', 'w') as fh: fh.write(p.stdout + p.stderr)
rows = [json.loads(l[5:]) for l in p.stdout.splitlines() if l.startswith('SRCH ')]
tally = next((json.loads(l[6:]) for l in p.stdout.splitlines() if l.startswith('TALLY ')), None)
geo = [l for l in p.stdout.splitlines() if l.startswith(('GEO', 'ENTRIES'))]
if tally is None: print(p.stderr[-1500:], file=sys.stderr)
clean = [r['line'] for r in rows if r.get('verdict') == 'MODEL-CLEAN']
summary = {'level': int(lvl), 'pair': pair, 'hold': hold, 'suit': suit, 'geo': geo, 'model': tally, 'game': []}
yes = []
def run_batch(names):
    g1 = play(wd, names, 1)
    summary['game'] += g1
    cand = [g['tape'] for g in g1 if g.get('verdict') == 'GAME YES']
    if cand:
        summary['game'] += play(wd, cand[:4], 1, base=1)   # the 2nd fresh page writes <name>.game2.json
        for n in cand[:4]:
            vs = [g.get('verdict') for g in summary['game'] if g.get('tape') == n]
            if len(vs) >= 2 and all(v == 'GAME YES' for v in vs): yes.append(n)
if clean:
    first = diverse(clean, int(opt.get('first', os.environ.get('ARM_FIRST', 3))))
    run_batch(first)
    if not yes:
        more = diverse(clean, int(opt.get('more', os.environ.get('ARM_MORE', 12))), skip=set(first))
        run_batch(more)
    summary['mode'] = 'model-clean'
else:
    def depth(r): return (r.get('firstContact') or {}).get('t', r.get('ticks', 0))
    ranked = sorted([r for r in rows if 'line' in r and 'error' not in r], key=lambda r: -depth(r))
    chosen = diverse([r['line'] for r in ranked], 8)
    wa = f'{wd}-nofound'; os.makedirs(wa, exist_ok=True)
    subprocess.run(sargs(wa, 'all', chosen), env=ENV, capture_output=True, text=True)
    wd = wa
    summary['mode'] = 'no-model-clean'
    run_batch(chosen)   # the game judges: a line the model calls contact (or refuses at a trap) can be clean on the game
summary['yesLines'] = yes
by = collections.defaultdict(list)
for g in summary['game']: by[g.get('tape')].append((g.get('verdict'), g.get('maxHits'), g.get('contactTicks'), (g.get('firstContact') or {}).get('t'), g.get('error')))
summary['byLine'] = by
nContact = sum(1 for t, v in by.items() if any((x[2] or 0) > 0 or (x[1] or 0) > 0 for x in v))
summary['verdict'] = 'GAME YES' if yes else ('GAME NO' if nContact >= 4 else 'UNWITNESSED')
summary['distinctContactLines'] = nContact
with open(f'{D}/{tag}.summary.json', 'w') as fh: json.dump(summary, fh, indent=1)
print('SUMMARY', json.dumps({'level': lvl, 'pair': pair, 'hold': tag, 'model': tally, 'verdict': summary['verdict'], 'yes': yes[:2],
                             'played': len(by), 'contactLines': nContact, 'errors': sum(1 for g in summary['game'] if g.get('error'))}))
