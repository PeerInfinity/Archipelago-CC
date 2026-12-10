#!/usr/bin/env python3
"""rules-l72-weapon-witness: the answer table, off the committed runs (rows/L72.<pair>/fight-<hold>*.summary.json + game runs).
GAME YES = >=1 line clean (0 hits, 0 contact ticks, ends in the destination) on 2 fresh pages.
GAME NO  = >=4 distinct played lines whose FIRST contact is on L72 (a line that walked into L73 and met its bulb does not count).
Verdicts against the current rule (AP_1, seedling_playthrough; identical on er/maze, census/) and the door-fix rule
And(Dark Suit, ARM) for r0c11->r6c17 / r0c11->r9c14 (other rows: unchanged).
usage: python3 tools/table.py [--md]"""
import json, glob, gzip, os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(HERE)
from gamekills import kills, load
import math
ENTS = [json.loads(l) for l in open('geo/L72-entities.txt')]
DOOR_TO = {(e['x'] // 16, e['y'] // 16): int(e['attrs']['to']) for e in ENTS if e['type'] == 'teleporter'}
def runner_at_contact(g):
    c = (g.get('contacts') or [None])[0]
    if not c: return None
    s = min(g['samples'], key=lambda s: abs(s['t'] - c['t']))
    return any(b['c'] == 'LavaRunner' and b.get('anim') != 'die' and math.hypot(b['x'] - s['x'], b['y'] - s['y']) <= 14 for b in s['bodies'])

RULES = json.load(open('../../../../frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'))['regions']['1']
def ev(rule, inv):
    t = rule['rule']; a = rule.get('args', {})
    if t == 'True_': return True
    if t == 'False_': return False
    if t == 'Has': return inv.get(a['item_name'], 0) >= a.get('count', 1)
    if t == 'Or': return any(ev(c, inv) for c in rule['children'])
    if t == 'And': return all(ev(c, inv) for c in rule['children'])
    if t == 'HasAny': return any(inv.get(i, 0) >= 1 for i in a['item_names'])
    if t == 'HasAnyCount': return any(inv.get(i, 0) >= c for i, c in a['item_counts'].items())
    raise ValueError(t)
INV = {'sword1': {'Progressive Sword': 1}, 'ghostspear': {'Ghost Spear': 1}, 'shield2': {'Progressive Shield': 2}, 'wandonly': {'Wand': 1}, 'naked': {}}
ARM = {'rule': 'Or', 'children': [{'rule': 'Has', 'args': {'item_name': n, **({'count': 2} if n == 'Progressive Shield' else {})}} for n in ('Progressive Sword', 'Ghost Spear', 'Wand', 'Progressive Shield')]}
DOOR = {'rule': 'And', 'children': [{'rule': 'Has', 'args': {'item_name': 'Dark Suit'}}, ARM]}
def rule_of(pair):
    a, b = pair.split('-')
    for e in RULES[f'level_72__{a}']['exits']:
        if e['connected_region'] == f'level_72__{b}': return e.get('access_rule') or {'rule': 'True_'}
def grade(rule_ok, game):
    if game == 'UNWITNESSED': return 'UNWITNESSED'
    g = game == 'GAME YES'
    if game.startswith('GAME NO'): g = False
    return 'EQUAL' if g == rule_ok else ('RULE STRICTER' if g else 'RULE LOOSER')
rows = []
for sf in sorted(glob.glob('rows/L72.*/fight-*.summary.json')):
    S = json.load(open(sf)); pair = S['pair']; hold = S['hold']; tag = os.path.basename(sf)[:-13]
    d = os.path.join(os.path.dirname(sf), tag + ('-nofound' if S.get('mode') == 'no-model-clean' else ''))
    runs = sorted(glob.glob(f'{d}/*.game*.json*'))
    per = {}
    for p in runs:
        g = load(p); r = g['row']; name = re.sub(r'\.game\d+\.json(\.gz)?$', '', os.path.basename(p))
        fc = (g.get('contacts') or [None])[0]
        meta = json.load(open(f'{d}/{name}.meta.json')) if os.path.exists(f'{d}/{name}.meta.json') else {}
        v = r.get('verdict'); e = r.get('end') or {}
        # an exit only counts through the destination component's own door (to that door's target level)
        if v == 'GAME YES' and e.get('level') != 72:
            tos = {DOOR_TO[tuple(t)] for t in meta.get('dst', []) if tuple(t) in DOOR_TO}
            if e.get('level') not in tos: v = 'GAME NO (left by another door)'
        per.setdefault(name, []).append({'verdict': v, 'runner': runner_at_contact(g), 'ticks': r.get('tick_count'), 'hits': r.get('maxHits'), 'ct': r.get('contactTicks'),
            'fcLevel': fc and fc.get('level'), 'fcT': fc and fc.get('t'), 'end': r.get('end'), 'kills': kills(g)})
    yes = [n for n, v in per.items() if len(v) >= 2 and all(x['verdict'] == 'GAME YES' for x in v)]
    contact72 = [n for n, v in per.items() if any((x['ct'] or 0) > 0 and x['fcLevel'] == 72 for x in v)]
    runner72 = [n for n, v in per.items() if any((x['ct'] or 0) > 0 and x['fcLevel'] == 72 and x['runner'] for x in v)]
    # BLOCKED: >=4 distinct lines, 0 contacts, all ending within 3 px of one point on L72 short of the destination
    # ... and only where the stop has a SOURCE reason: the player's box (`Player.as:295,432`: x-2..x+2, y-2..y+3) touches a
    # LavaChain's Solid box (`LavaChain.as`: type "Solid", setHitbox(16,16,8,8) about (_x+8,_y+8) = [_x,_x+16] x [_y,_y+16])
    def on_chain(e):
        return any(c['x'] - 1 <= e['x'] + 2 and e['x'] - 2 <= c['x'] + 17 and c['y'] - 1 <= e['y'] + 3 and e['y'] - 2 <= c['y'] + 17 for c in ENTS if c['type'] == 'lavachain')
    ends = [(n, x['end']) for n, v in per.items() for x in v if (x['ct'] or 0) == 0 and x['end'] and x['end'].get('level') == 72 and x['verdict'] != 'GAME YES' and on_chain(x['end'])]
    blocked = []
    for n, e in ends:
        near = {m for m, f in ends if abs(f['x'] - e['x']) <= 3 and abs(f['y'] - e['y']) <= 3}
        if len(near) > len(blocked): blocked = sorted(near); bpt = (round(e['x']), round(e['y']))
    inside = lambda e: any(c['x'] < e['x'] < c['x'] + 16 and c['y'] < e['y'] < c['y'] + 16 for c in ENTS if c['type'] == 'lavachain')
    if len(blocked) >= 4 and inside({'x': bpt[0], 'y': bpt[1]}): blocked = []; nostart = True
    else: nostart = False
    game = 'NO VALID START (boot inside a LavaChain Solid box)' if nostart and not yes else 'GAME YES' if yes else ('GAME NO' if len(runner72) >= 4 else ('GAME NO (blocked)' if len(blocked) >= 4 else 'UNWITNESSED'))
    inv = dict(INV[hold.split('+')[0]]);
    if S.get('suit'): inv['Dark Suit'] = 1
    rule = rule_of(pair)
    door = DOOR if pair in ('r0c11-r6c17', 'r0c11-r9c14') else rule
    ex = per[yes[0]] if yes else None
    rows.append({'pair': pair, 'hold': tag.replace('fight-', ''), 'game': game, 'played': len(per), 'yesLines': len(yes), 'contactLinesL72': len(contact72), 'runnerContactLines': len(runner72), 'blockedAt': (bpt, len(blocked)) if len(blocked) >= 4 else None,
        'ticks': [x['ticks'] for x in ex] if ex else sorted({x['fcT'] for v in per.values() for x in v if x['fcT'] is not None})[:6],
        'kills': ex[0]['kills'] if ex else None, 'example': yes[0] if yes else (contact72[0] if contact72 else None),
        'rule': ev(rule, inv), 'vsRule': grade(ev(rule, inv), game), 'vsDoor': grade(ev(door, inv), game)})
if '--md' in sys.argv:
    print('| Row | Holding (no suit unless +suit) | GAME | lines played / YES lines (2 pages) / L72-contact lines / of them LavaRunner contacts | ticks (YES: per page; NO: first-contact ticks) | kill on the game | vs current rule | vs door-fix rule |')
    print('|---|---|---|---|---|---|---|---|')
    for r in rows:
        k = '; '.join(f"lavarunner@{x['lavarunner']} hits {','.join(x['hitAt'])} dead t{x['diedAt']}" for x in (r['kills'] or []) if x['diedAt']) or '—'
        print(f"| {r['pair']} | {r['hold']} | **{r['game']}** | {r['played']} / {r['yesLines']} / {r['contactLinesL72']} / {r['runnerContactLines']}{' (blocked at ' + str(r['blockedAt'][0]) + ' x' + str(r['blockedAt'][1]) + ')' if r['blockedAt'] else ''} | {r['ticks']} | {k} | {r['vsRule']} | {r['vsDoor']} |")
else:
    for r in rows: print(json.dumps(r))
