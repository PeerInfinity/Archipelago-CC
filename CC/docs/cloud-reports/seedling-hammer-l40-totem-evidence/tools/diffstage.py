import json,sys
def load(spec):
    f,ident,i=spec.split(':')
    if f.endswith('.request.json'):
        return json.load(open(f))['request']
    for l in open(f):
        d=json.loads(l)
        if str(d['id'])==ident:
            for r in d['requests']:
                if str(r['i'])==i: return r['request']
    raise SystemExit('nf '+spec)
def flat(o,p='',out=None):
    if out is None: out={}
    if isinstance(o,dict):
        for k,v in o.items(): flat(v,p+'.'+k,out)
    elif isinstance(o,list) and len(o)<=40 and all(not isinstance(x,(dict,list)) for x in o):
        out[p]=json.dumps(o)
    elif isinstance(o,list):
        for j,v in enumerate(o): flat(v,p+f'[{j}]',out)
    else: out[p]=json.dumps(o)
    return out
if __name__=="__main__":
    specs=sys.argv[1:]
    reqs=[load(s) for s in specs]
    for r in reqs: print({k:(v if not isinstance(v,(dict,list)) else type(v).__name__+str(len(v))) for k,v in r.items() if k!='staging'})
    fl=[flat({k:v for k,v in r.items() if k not in('live',)}) for r in reqs]
    keys=sorted(set().union(*fl))
    for k in keys:
        vals=[f.get(k,'<none>') for f in fl]
        if len(set(vals))>1: print(k, ' | '.join(v[:120] for v in vals))
    