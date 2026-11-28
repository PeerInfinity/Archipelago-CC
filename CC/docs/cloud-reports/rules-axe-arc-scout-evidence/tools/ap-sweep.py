"""ap-sweep — vanilla-placement sphere sweep over an AP_1 rules.json (slice rules-axe-arc-scout).

Fixed point: reachable regions from Menu under the items held; collect every reachable location's item (`location.item`,
the vanilla placement `--canonical-seed 1` uses); repeat. Prints the sphere count, whether Victory is collected, and
each location's sphere, so two rules files can be diffed (`--diff other.json`).
Run: python3 ap-sweep.py <rules.json> [--diff <rules.json>]
"""
import json, sys, collections


def ok(rule, have):
    if rule is None:
        return True
    k = rule['rule']
    if k == 'True_':
        return True
    if k == 'False_':
        return False
    if k == 'Has':
        a = rule['args']
        return have[a['item_name']] >= a.get('count', 1)
    if k == 'And':
        return all(ok(c, have) for c in rule['children'])
    if k == 'Or':
        return any(ok(c, have) for c in rule['children'])
    raise ValueError(k)


def sweep(path):
    R = json.load(open(path))
    regs = R['regions']['1']
    have = collections.Counter(R['starting_items'].get('1', []) if isinstance(R['starting_items'].get('1'), list) else [])
    got = {}
    sphere = 0
    while True:
        seen = {'Menu'}
        q = ['Menu']
        while q:
            r = q.pop()
            for e in regs[r].get('exits', []):
                t = e['connected_region']
                if t not in seen and ok(e.get('access_rule'), have):
                    seen.add(t)
                    q.append(t)
        new = [(l['name'], l.get('item', {}).get('name')) for r in seen for l in regs[r].get('locations', [])
               if l['name'] not in got and ok(l.get('access_rule'), have)]
        if not new:
            break
        sphere += 1
        for n, it in new:
            got[n] = sphere
            if it:
                have[it] += 1
    total = sum(len(r.get('locations', [])) for r in regs.values())
    return {'spheres': sphere, 'collected': len(got), 'total': total, 'victory': have['Victory'] > 0 or any('Victory' in (k or '') for k in have),
            'got': got, 'regions_reached': len(seen), 'regions': len(regs)}


a = sweep(sys.argv[1])
print(f"{sys.argv[1]}: {a['collected']}/{a['total']} locations, {a['spheres']} spheres, victory {a['victory']}, regions reached {a['regions_reached']}/{a['regions']}")
if '--diff' in sys.argv:
    b = sweep(sys.argv[sys.argv.index('--diff') + 1])
    print(f"{sys.argv[sys.argv.index('--diff') + 1]}: {b['collected']}/{b['total']} locations, {b['spheres']} spheres, victory {b['victory']}, regions reached {b['regions_reached']}/{b['regions']}")
    for n in sorted(set(a['got']) | set(b['got'])):
        if a['got'].get(n) != b['got'].get(n):
            print(f"  {n}: sphere {a['got'].get(n)} -> {b['got'].get(n)}")
