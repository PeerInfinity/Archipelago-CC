"""List every exit/location rule of a Seedling rules file that holds an Or with the Wand
beside the Sword or the Ghost Spear (the 'Wand kill' rows). Usage: wandrows.py <rules.json> [--json]"""
import json, sys
def items(n):
    return n.get('args', {}).get('item_name') if n.get('rule') == 'Has' else None
def ors(n, out):
    if isinstance(n, dict):
        if n.get('rule') == 'Or':
            its = {items(c) for c in n.get('children', [])}
            if 'Wand' in its and ({'Progressive Sword', 'Ghost Spear'} & its):
                out.append(sorted(i for i in its if i) )
        for v in n.values(): ors(v, out)
    elif isinstance(n, list):
        for v in n: ors(v, out)
def rows(path):
    d = json.load(open(path))
    res = []
    for reg in d['regions']['1'].values():
        for kind, key in (('exit', 'exits'), ('loc', 'locations')):
            for e in reg.get(key, []):
                o = []; ors(e.get('access_rule'), o)
                if o: res.append({'region': reg['name'], 'kind': kind, 'name': e['name'], 'ors': o, 'rule': e.get('access_rule')})
    return res
if __name__ == '__main__':
    r = rows(sys.argv[1])
    if '--json' in sys.argv: print(json.dumps(r, indent=1)); sys.exit()
    for x in r: print(x['kind'], x['name'], x['ors'])
    print('TOTAL', len(r))
