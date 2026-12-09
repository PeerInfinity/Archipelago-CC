# MEASURE-ONLY: compare two phase sweeps (base vs head) of one leg: outcome classes and per-d answer changes.
import json, sys, collections
def load(f): return {r['d']: r for r in map(json.loads, open(f))}
def cls(r):
    if r['ok']: return 'solved hitless L%s' % r['level'] if r['hits'] == 0 else 'solved HIT(%d) L%s' % (r['hits'], r['level'])
    return 'refused ' + str(r.get('why'))[:40]
a, b = load(sys.argv[1]), load(sys.argv[2])
for name, x in (('base', a), ('head', b)):
    print(name, dict(collections.Counter(cls(r) for r in x.values())), 'axeKept>0:', sum(1 for r in x.values() if r.get('axeKept')))
same = [d for d in a if d in b and a[d]['ok'] == b[d]['ok'] and a[d].get('answer') == b[d].get('answer') and a[d].get('why') == b[d].get('why')]
print('identical rows', len(same), '/', len(set(a) & set(b)))
for d in sorted(set(a) & set(b)):
    if d not in same: print('  d', d, 'base:', cls(a[d]), a[d].get('answer'), a[d].get('axeKept'), '| head:', cls(b[d]), b[d].get('answer'), b[d].get('axeKept'))
