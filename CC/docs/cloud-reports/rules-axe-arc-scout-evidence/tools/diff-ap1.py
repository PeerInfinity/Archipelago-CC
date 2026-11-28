"""diff-ap1 — exit/location rule delta between two AP_1 rules.json files (slice rules-axe-arc-scout)."""
import json, sys
def load(p):
    R = json.load(open(p))['regions']['1']
    ex, loc = {}, {}
    for n, r in R.items():
        for e in r.get('exits', []): ex[e['name']] = json.dumps(e.get('access_rule'), sort_keys=True)
        for l in r.get('locations', []): loc[l['name']] = json.dumps(l.get('access_rule'), sort_keys=True)
    return set(R), ex, loc
ra, ea, la = load(sys.argv[1]); rb, eb, lb = load(sys.argv[2])
print(f'regions {len(ra)} -> {len(rb)}; +{sorted(rb - ra)} -{sorted(ra - rb)}')
for kind, a, b in (('exit', ea, eb), ('location', la, lb)):
    for k in sorted(set(a) | set(b)):
        if a.get(k) != b.get(k):
            print(f'{kind} {k}\n   was {a.get(k, "ABSENT")[:300]}\n   now {b.get(k, "ABSENT")[:300]}')
