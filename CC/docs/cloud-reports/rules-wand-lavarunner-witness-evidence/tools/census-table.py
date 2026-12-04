# Census: Rule K rows where the Wand is an admitted arm. Reads atlas-k-on.json / atlas-k-off.json (census-dump.mjs).
import json, sys, re
d = sys.argv[1]
on = json.load(open(f'{d}/atlas-k-on.json')); off = json.load(open(f'{d}/atlas-k-off.json'))
ARM = {'Progressive Sword', 'Ghost Spear', 'Wand', 'Progressive Shield'}
def has_arm(r):
    if not isinstance(r, dict): return False
    if r.get('rule') == 'Or':
        names = {c.get('args', {}).get('item_name') for c in r['children'] if c.get('rule') == 'Has'}
        if ARM <= names: return True
    return any(has_arm(c) for c in r.get('children', []) or [])
def txt(r):
    if r is None: return 'True'
    if r['rule'] == 'Has':
        a = r['args']; return a['item_name'] + (f"×{a['count']}" if a.get('count', 1) > 1 else '')
    if r['rule'] == 'Or' and has_arm(r) and len(r['children']) == 4: return 'ARM'
    return r['rule'] + '(' + ', '.join(txt(c) for c in r.get('children', [])) + ')'
out = []
for k, r in sorted(on['rows'].items(), key=lambda kv: (int(re.match(r'level_(\d+)', kv[0]).group(1)), kv[0])):
    lvl = int(re.match(r'level_(\d+)', k).group(1))
    if str(lvl) not in on['guards'] or not on['guards'][str(lvl)]: continue
    if not has_arm(r): continue
    o = off['rows'].get(k, 'ABSENT')
    kmade = o == 'ABSENT' or json.dumps(o, sort_keys=True) != json.dumps(r, sort_keys=True)
    out.append((lvl, k.split(':')[1], txt(r), 'ABSENT' if o == 'ABSENT' else txt(o), kmade))
for g in sorted(on['guards'], key=int):
    for b in on['guards'][g]: print(f"guard L{g} {b['body']} faster={b['faster']} cut={len(b['cut'])}")
print(len(out), 'rows with the arm in a guarded level;', sum(1 for x in out if x[4]), 'differ from the K-off build')
for x in out: print(*x, sep=' | ')
