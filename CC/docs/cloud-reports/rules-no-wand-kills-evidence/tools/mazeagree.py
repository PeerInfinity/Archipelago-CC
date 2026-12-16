"""rules-no-wand-kills: from a derived-rules probe output (`derived-rules.json`, probe-seedling-derived-rules.mjs), the rows
the maze engine DERIVES for the classified Wand rows: does any maze-derived rule hold under a Wand-only holding where the
rules file's own rule does not? mazeagree.py <derived-rules.json> <rules.json> [<base rules.json>]"""
import json, sys, itertools
sys.path.insert(0, __import__('os').path.dirname(__file__))
from compare import ev, items_of, load
from wandrows import rows as wand_rows
D = json.load(open(sys.argv[1])); _, R = load(sys.argv[2])
wand = {(w['region'], w['name']) for w in wand_rows(sys.argv[3] if len(sys.argv) > 3 else sys.argv[2])}
out = {'rows': 0, 'derived_admits_wand_only_where_rule_does_not': [], 'derived_names_wand': [], 'verdicts': {}}
for r in D['rows']:
    name = r['name'] if r['kind'] != 'pair' else None
    key = (r['region'], r['name'])
    hit = key in wand or any(k[0] == r['region'] and r.get('target') and k[1].endswith(f"-> {r.get('target')}") for k in wand)
    if not hit: continue
    out['rows'] += 1
    out['verdicts'][r['verdict']] = out['verdicts'].get(r['verdict'], 0) + 1
    d = r.get('derived'); a = r.get('ap')
    if 'Wand' in json.dumps(d): out['derived_names_wand'].append(f"{r['key']} @{r.get('arrival')}")
    acc = items_of(d, {}); items_of(a, acc)
    names = sorted(acc)
    for combo in itertools.product(*[range(acc[k] + 1) for k in names]):
        inv = dict(zip(names, combo))
        if inv.get('Wand', 0) and not inv.get('Progressive Sword', 0) and not inv.get('Ghost Spear', 0) and inv.get('Progressive Shield', 0) < 2:
            if ev(d, inv) and a is not None and not ev(a, inv):
                out['derived_admits_wand_only_where_rule_does_not'].append((r['key'], r.get('arrival'), inv)); break
print(json.dumps(out, indent=1)[:3000])
