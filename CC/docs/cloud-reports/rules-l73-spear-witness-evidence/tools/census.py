#!/usr/bin/env python3
"""L72/L73 census: every exit/location rule, evaluated at named holdings.
usage: census.py <rules.json> [levels=72,73]"""
import json, sys
ARMS = ['Progressive Sword', 'Ghost Spear', 'Wand']
def ev(rule, inv):
    t = rule['rule']; a = rule.get('args', {})
    if t == 'True_': return True
    if t == 'False_': return False
    if t == 'Has': return inv.get(a['item_name'], 0) >= a.get('count', 1)
    if t == 'Or': return any(ev(c, inv) for c in rule['children'])
    if t == 'And': return all(ev(c, inv) for c in rule['children'])
    if t == 'HasAny': return any(inv.get(i, 0) >= 1 for i in a['item_names'])
    if t == 'HasAll': return all(inv.get(i, 0) >= 1 for i in a['item_names'])
    if t == 'HasAnyCount': return any(inv.get(i, 0) >= c for i, c in a['item_counts'].items())
    raise ValueError('unknown rule ' + t + json.dumps(rule)[:200])
def fmt(rule):
    t = rule['rule']; a = rule.get('args', {})
    if t == 'True_': return 'True'
    if t == 'Has':
        n = a['item_name'].replace('Progressive ', ''); c = a.get('count', 1)
        return n + (f'x{c}' if c > 1 else '')
    if t in ('Or', 'And'):
        ch = rule['children']
        if t == 'Or' and all(c['rule'] == 'Has' for c in ch): return 'Any(' + ', '.join(fmt(c) for c in ch) + ')'
        return t + '(' + ', '.join(fmt(c) for c in ch) + ')'
    if t == 'HasAnyCount': return 'AnyCount(' + ', '.join(k.replace('Progressive ','')+(f'x{c}' if c>1 else '') for k,c in a['item_counts'].items()) + ')'
    return t + json.dumps(a)
H = {
  'none': {}, 'spear': {'Ghost Spear': 1}, 'suit': {'Dark Suit': 1},
  'suit+spear': {'Dark Suit': 1, 'Ghost Spear': 1}, 'sword': {'Progressive Sword': 1},
  'suit+sword': {'Dark Suit': 1, 'Progressive Sword': 1}, 'wand': {'Wand': 1},
  'suit+wand': {'Dark Suit': 1, 'Wand': 1}, 'shield2': {'Progressive Shield': 2}, 'suit+shield2': {'Dark Suit': 1, 'Progressive Shield': 2},
}
def main():
    r = json.load(open(sys.argv[1]))
    levels = (sys.argv[2] if len(sys.argv) > 2 else '72,73').split(',')
    reg = r['regions']['1']
    print('# holdings:', ' '.join(H))
    for k in sorted(reg):
        if not any(k.startswith(f'level_{l}__') for l in levels): continue
        rows = [(e['name'], e['access_rule']) for e in reg[k]['exits']] + [('LOC ' + l['name'], l.get('access_rule', {'rule': 'True_'})) for l in reg[k].get('locations', [])]
        for name, rule in rows:
            v = {h: ev(rule, inv) for h, inv in H.items()}
            spear_nosuit = v['spear']
            # spear-only = spear passes and no other non-suit single arm is needed (the holding IS spear only)
            tag = []
            if spear_nosuit and not v['none']: tag.append('SPEAR-NOSUIT')
            if spear_nosuit and not v['none'] and not v['sword'] and not v['wand'] and not v['shield2']: tag.append('SPEAR-ONLY-ARM')
            if v['none']: tag.append('FREE')
            print(f"{name}\t{''.join('1' if v[h] else '.' for h in H)}\t{','.join(tag)}\t{fmt(rule)}")
main()
