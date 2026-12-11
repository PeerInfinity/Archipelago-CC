import json,sys,collections
for f in sys.argv[1:]:
    rows=[json.loads(l) for l in open(f)]
    c=collections.Counter()
    for r in rows:
        if r['ok']: c['ok hits=%d'%r['hits']]+=1
        else: c['refused '+r.get('why','')]+=1
    print(f.split('/')[-1], len(rows), dict(c))
