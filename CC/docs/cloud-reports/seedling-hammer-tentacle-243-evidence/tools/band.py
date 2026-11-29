import json,sys,collections
rows=sorted((json.loads(l) for l in open(sys.argv[1]) if l.startswith('{')), key=lambda r:r['rng'])
c=collections.Counter()
for r in rows:
  tb=r['tb'][-1] if r['tb'] else None
  h=len(r['hits']) if r['ok'] else None
  cls='refused' if not r['ok'] else ('hit' if h else 'clean'); c[cls]+=1
  print(r['rng'], r['rngSeed'], cls, r['answer'], r['ticks'], r['work'], r['hits'], (tb and (tb['rule'], tb['v'], tb['h'], tb['tried'][:5], len(tb['tried']))), r['passes'], (r['msg'] or '')[:100])
print(dict(c))
