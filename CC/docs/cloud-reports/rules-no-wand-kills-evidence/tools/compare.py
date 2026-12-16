"""rules-no-wand-kills: compare a Seedling rules file against its base, row by row (truth table) and by reach.

  compare.py <base_rules.json> <variant_rules.json> [--holdings=N] [--seed=S] [--json=<out>]

Rows (every exit and location, keyed kind|region|name): SAME / STRICTER / LOOSER / INCOMPARABLE by an exhaustive truth
table over the items both rules name (each item from 0 to the largest count either names), GONE (base only), NEW
(variant only). Rows flagged `wand` are the base rows holding an Or with the Wand beside the Sword or the Ghost Spear.

Reach: a fixpoint from the start region (exits, then locations; an event location grants its own item), per holding.
Holdings: every item, every item less one, every single item, and N random sub-multisets of the item pool (seeded).
"""
import itertools, json, random, sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from wandrows import rows as wand_rows

def load(p):
    d = json.load(open(p))
    regs = d['regions']['1']
    out = {}
    for r in regs.values():
        for kind, key in (('exit', 'exits'), ('loc', 'locations')):
            for e in r.get(key, []):
                out[f"{kind}|{r['name']}|{e['name']}"] = e
    return d, out

def items_of(n, acc):
    if isinstance(n, dict):
        if n.get('rule') == 'Has':
            a = n['args']; acc[a['item_name']] = max(acc.get(a['item_name'], 0), a.get('count', 1))
        for v in n.values(): items_of(v, acc)
    elif isinstance(n, list):
        for v in n: items_of(v, acc)
    return acc

def ev(n, inv):
    if n is None: return True
    r = n['rule']
    if r == 'True_': return True
    if r == 'False_': return False
    if r == 'Has': return inv.get(n['args']['item_name'], 0) >= n['args'].get('count', 1)
    if r == 'And': return all(ev(c, inv) for c in n['children'])
    if r == 'Or': return any(ev(c, inv) for c in n['children'])
    raise ValueError(r)

def classify(a, b):
    acc = {}; items_of(a, acc); items_of(b, acc)
    names = sorted(acc)
    if len(names) > 16: return 'TOO-WIDE'
    lost = gained = 0
    for combo in itertools.product(*[range(acc[k] + 1) for k in names]):
        inv = dict(zip(names, combo))
        x, y = ev(a, inv), ev(b, inv)
        if x and not y: lost += 1
        if y and not x: gained += 1
    return 'SAME' if not lost and not gained else 'STRICTER' if not gained else 'LOOSER' if not lost else 'INCOMPARABLE'

def reach(d, holding):
    regs = d['regions']['1']
    start = d['start_regions']['1']['default']
    inv = dict(holding)
    seen = set(start); got = set(); changed = True
    while changed:
        changed = False
        frontier = list(seen)
        while frontier:
            r = regs[frontier.pop()]
            for e in r.get('exits', []):
                t = e['connected_region']
                if t not in seen and ev(e.get('access_rule'), inv):
                    seen.add(t); frontier.append(t); changed = True
        for rn in list(seen):
            for l in regs[rn].get('locations', []):
                if l['name'] not in got and ev(l.get('access_rule'), inv):
                    got.add(l['name']); changed = True
                    it = l.get('item') or {}
                    if it.get('type') == 'Event': inv[it['name']] = inv.get(it['name'], 0) + 1
    return got, seen

def pool(d):
    return {k: v for k, v in d['itempool_counts']['1'].items() if not k.startswith('L') or ' flag ' not in k}

def holdings(d, n, seed):
    P = pool(d); names = sorted(P)
    hs = [('all', dict(P))]
    for k in names: hs.append((f'all-{k}', {**P, k: P[k] - 1}))
    for k in names: hs.append((f'only-{k}', {k: P[k]}))
    rng = random.Random(seed)
    for i in range(n):
        p = rng.random()
        hs.append((f'rand{i}', {k: sum(rng.random() < p for _ in range(P[k])) for k in names}))
    return hs

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
    n = int(opt.get('holdings', 600)); seed = int(opt.get('seed', 1))
    (bd, B), (vd, V) = load(args[0]), load(args[1])
    wand = {f"{w['kind']}|{w['region']}|{w['name']}" for w in wand_rows(args[0])}
    res = {'rows': {}, 'counts': {}}
    for k in sorted(set(B) | set(V)):
        if k not in V: c = 'GONE'
        elif k not in B: c = 'NEW'
        else: c = classify(B[k].get('access_rule'), V[k].get('access_rule'))
        if c != 'SAME' or k in wand:
            res['rows'][k] = {'class': c, 'wand': k in wand,
                              'base': B.get(k, {}).get('access_rule'), 'variant': V.get(k, {}).get('access_rule')}
        res['counts'][c] = res['counts'].get(c, 0) + 1
    moved_outside = [k for k, r in res['rows'].items() if r['class'] != 'SAME' and not r['wand']]
    res['moved_outside_wand_set'] = moved_outside
    res['wand_rows'] = len(wand)
    res['wand_row_classes'] = {}
    for k in wand:
        c = res['rows'][k]['class']; res['wand_row_classes'][c] = res['wand_row_classes'].get(c, 0) + 1
    # reach
    hs = holdings(bd, n, seed)
    lostby = {}; gained = []; full = None; seedlost = []
    for name, h in hs:
        gb, rb = reach(bd, h); gv, rv = reach(vd, h)
        if name == 'all': full = {'base': len(gb), 'variant': len(gv), 'regions_base': len(rb), 'regions_variant': len(rv)}
        for l in gb - gv: lostby.setdefault(l, []).append(name)
        if gv - gb: gained.append((name, sorted(gv - gb)))
        if 'Level 115 - The Seed' in gb and 'Level 115 - The Seed' not in gv: seedlost.append(name)
    hmap = dict(hs); losers = sorted({h for v in lostby.values() for h in v})
    has = lambda h, k, c=1: hmap[h].get(k, 0) >= c
    fused = lambda h: has(h, 'Wand') and has(h, 'Fire') and has(h, 'Fire Wand Fusion')
    common = {
        'losing_holdings': len(losers),
        'hold_Wand': sum(has(h, 'Wand') for h in losers),
        'hold_no_Sword_no_GhostSpear': sum(not has(h, 'Progressive Sword') and not has(h, 'Ghost Spear') for h in losers),
        'hold_Wand_and_no_Sword_no_GhostSpear': sum(has(h, 'Wand') and not has(h, 'Progressive Sword') and not has(h, 'Ghost Spear') for h in losers),
        'hold_fused_Wand': sum(fused(h) for h in losers),
    }
    res['reach'] = {'holdings': len(hs), 'random': n, 'all_items': full, 'losers_have': common,
                    'lost': {l: {'count': len(v), 'examples': v[:6]} for l, v in sorted(lostby.items())},
                    'gained': gained, 'the_seed_lost_under': len(seedlost), 'the_seed_lost_examples': seedlost[:8]}
    if 'json' in opt: json.dump(res, open(opt['json'], 'w'), indent=1)
    print('rows:', res['counts'], '| wand rows', len(wand), res['wand_row_classes'])
    print('moved outside the wand set:', moved_outside)
    print('reach:', res['reach']['holdings'], 'holdings; all items', full)
    for l, v in res['reach']['lost'].items(): print('  LOST', l, v['count'], v['examples'][:3])
    print('  losing holdings have:', common)
    print('  gained:', gained[:5]); print('  The Seed lost under', len(seedlost), seedlost[:5])

if __name__ == '__main__': main()
