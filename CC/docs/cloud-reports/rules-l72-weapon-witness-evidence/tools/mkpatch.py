#!/usr/bin/env python3
"""rules-l72-weapon-witness: build NOT-WIRED exit patches for tools/reach.mjs.
  mkpatch.py <rules.json> door                  -> L72 r0c11->r6c17 and r0c11->r9c14 = And(Dark Suit, ARM) (the door-fix rule)
  mkpatch.py <rules.json> nowand <levels> [nosuit-from=level_72__r0c11]
        every internal exit on <levels> (comma list): the Wand is removed from each ARM disjunction (an Or/HasAny/HasAnyCount
        that also names the Progressive Sword); with nosuit-from=<region>, that region's direct internal rows (only those named by nosuit-to=a+b, if given; and any nosuit-pairs=x>y+…) lose their
        Has(Dark Suit) conjunct (the game witness: weapon, no suit)
Prints the patch JSON."""
import json, sys, copy
r = json.load(open(sys.argv[1]))['regions']['1']
H = lambda n, c=1: {'rule': 'Has', 'args': {'item_name': n, **({'count': c} if c > 1 else {})}}
ARM = {'rule': 'Or', 'children': [H('Progressive Sword'), H('Ghost Spear'), H('Wand'), H('Progressive Shield', 2)]}
def names(n):
    a = n.get('args', {}); s = set()
    if 'item_name' in a: s.add(a['item_name'])
    s |= set(a.get('item_names', [])); s |= set(a.get('item_counts', {}).keys())
    for c in n.get('children', []): s |= names(c)
    return s
def nowand(n):
    n = copy.deepcopy(n); t = n['rule']; a = n.get('args', {})
    if t == 'Or' and 'Progressive Sword' in names(n):
        n['children'] = [nowand(c) for c in n['children'] if not (c['rule'] == 'Has' and c['args']['item_name'] == 'Wand')]
        return n
    if t == 'HasAny' and 'Progressive Sword' in a.get('item_names', []): a['item_names'] = [x for x in a['item_names'] if x != 'Wand']; return n
    if t == 'HasAnyCount' and 'Progressive Sword' in a.get('item_counts', {}): a['item_counts'].pop('Wand', None); return n
    if 'children' in n: n['children'] = [nowand(c) for c in n['children']]
    return n
def nosuit(n):
    if n['rule'] == 'And':
        ch = [c for c in n['children'] if not (c['rule'] == 'Has' and c['args']['item_name'] == 'Dark Suit')]
        return ch[0] if len(ch) == 1 else {**n, 'children': ch}
    if n['rule'] == 'Has' and n['args']['item_name'] == 'Dark Suit': return copy.deepcopy(ARM)   # the suit-only direct row -> ARM
    return n
out = {}
if sys.argv[2] == 'door':
    for d in ('level_72__r6c17', 'level_72__r9c14'): out[f'level_72__r0c11>{d}'] = {'rule': 'And', 'children': [H('Dark Suit'), ARM]}
else:
    levels = sys.argv[3].split(','); opt = dict(a.split('=', 1) for a in sys.argv[4:])
    for k, reg in r.items():
        lv = next((l for l in levels if k.startswith(f'level_{l}__')), None)
        if not lv: continue
        for e in reg['exits']:
            if not e['connected_region'].startswith(f'level_{lv}__'): continue
            rule = e.get('access_rule') or {'rule': 'True_'}
            new = nowand(rule)
            if opt.get('nosuit-from') == k and ('nosuit-to' not in opt or e['connected_region'].split('__')[1] in opt['nosuit-to'].split('+')): new = nowand(nosuit(new))
            if f"{k.split('__')[1]}>{e['connected_region'].split('__')[1]}" in opt.get('nosuit-pairs', '').split('+'): new = nowand(nosuit(new))
            if new != rule: out[f"{k}>{e['connected_region']}"] = new
print(json.dumps(out, indent=1))
