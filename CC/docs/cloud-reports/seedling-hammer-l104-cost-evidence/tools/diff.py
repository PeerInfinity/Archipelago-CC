import json,sys
a={r['d']:r for r in map(json.loads,open(sys.argv[1]))}; b={r['d']:r for r in map(json.loads,open(sys.argv[2]))}
ok=lambda r: r['ok'] and r.get('hits',1)==0
print('A ok',sum(r['ok'] for r in a.values()),'hitless',sum(ok(r) for r in a.values()),'| B ok',sum(r['ok'] for r in b.values()),'hitless',sum(ok(r) for r in b.values()), 'n',len(a),len(b))
gain=[d for d in b if b[d]['ok'] and not a[d]['ok']]; lost=[d for d in a if a[d]['ok'] and not b[d]['ok']]
same=[d for d in a if a[d]['ok'] and b[d]['ok'] and a[d].get('answer')==b[d].get('answer')]
diff=[d for d in a if a[d]['ok'] and b[d]['ok'] and a[d].get('answer')!=b[d].get('answer')]
print('gained',len(gain),sorted(gain)); print('lost',lost); print('both ok same answer',len(same),'different answer',diff)
print('gained hits',[ (d,b[d]['hits'],b[d]['work'],b[d]['budget']) for d in sorted(gain)])
print('B refusals',sorted(d for d in b if not b[d]['ok']))
print('B refusal whys',{w:sum(1 for r in b.values() if not r['ok'] and r.get('why')==w) for w in set(r.get('why') for r in b.values() if not r['ok'])})
