import json,sys
a,b=[json.load(open(f))['result']['new'] for f in sys.argv[1:3]]
print({k:(len(v) if hasattr(v,'__len__') else v) for k,v in a.items()})
print({k:(len(v) if hasattr(v,'__len__') else v) for k,v in b.items()})
def rows(v): return v if isinstance(v,list) else [[k,x] for k,x in v.items()] if isinstance(v,dict) else [v]
for k in a:
    A={json.dumps(x,ensure_ascii=False,sort_keys=True) for x in rows(a[k])};B={json.dumps(x,ensure_ascii=False,sort_keys=True) for x in rows(b[k])}
    for x in sorted(A-B): print('-',k,x[:500])
    for x in sorted(B-A): print('+',k,x[:500])
