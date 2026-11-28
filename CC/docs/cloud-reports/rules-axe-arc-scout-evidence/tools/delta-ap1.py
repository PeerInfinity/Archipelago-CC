"""delta-ap1 — the exit/location rule delta between two AP_1 rules.json files, rules shortened (slice rules-axe-arc-scout).
W = the chaser-guard weapon arm (Progressive Sword | Ghost Spear | Wand | Progressive Shield x2). Run: delta-ap1.py <a> <b>"""
import json, sys
W = '(Progressive Sword | Ghost Spear | Wand | Progressive Shieldx2)'
def simp(r):
    if r is None: return 'ABSENT'
    k = r.get('rule')
    if k == 'Has':
        a = r['args']; return a['item_name'] + (f"x{a['count']}" if a.get('count') else '')
    if k in ('And', 'Or'):
        return '(' + (' & ' if k == 'And' else ' | ').join(simp(c) for c in r['children']) + ')'
    return {'True_': 'True', 'False_': 'False'}.get(k, json.dumps(r)[:60])
def load(p):
    R = json.load(open(p))['regions']['1']; ex = {}
    for n, r in R.items():
        for e in r.get('exits', []): ex[e['name']] = e.get('access_rule')
        for l in r.get('locations', []): ex['LOC ' + l['name']] = l.get('access_rule')
    return set(R), ex
ra, a = load(sys.argv[1]); rb, b = load(sys.argv[2])
print(f'regions {len(ra)} -> {len(rb)}; added {sorted(rb - ra)}; removed {sorted(ra - rb)}')
for k in sorted(set(a) | set(b)):
    if json.dumps(a.get(k), sort_keys=True) != json.dumps(b.get(k), sort_keys=True):
        print(f'{k:58s} {simp(a.get(k)).replace(W, "W"):28s} => {simp(b.get(k)).replace(W, "W")}')
