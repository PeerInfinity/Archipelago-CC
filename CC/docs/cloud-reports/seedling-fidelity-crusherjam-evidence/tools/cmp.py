import json,sys
from collections import Counter
W='/tmp/claude-0/s/179465196740/scratchpad/cen/'
pre=sys.argv[1]; arms=sys.argv[2:]
def load(a):
    d={}
    for l in open(W+f'{pre}-{a}.jsonl'):
        j=json.loads(l); d[j['id']]=j
    return d
A={a:load(a) for a in arms}
for a in arms:
    v=A[a].values()
    print(a, len(A[a]), dict(Counter(j.get('end') for j in v)), 'roomHits>0', [ (j['id'],j['key'][:40]) for j in v if ((j.get('roomHits') or {}).get('max') or 0)>0], 'solverEnv', dict(Counter(str(j.get('solverEnv')) for j in v)))
for x,y in [(arms[i],arms[j]) for i in range(len(arms)) for j in range(i+1,len(arms))]:
    mv=[k for k in A[x] if A[x][k].get('end')!=A[y].get(k,{}).get('end')]
    hm=[k for k in A[x] if ((A[y].get(k,{}).get('roomHits') or {}).get('max') or 0) > ((A[x][k].get('roomHits') or {}).get('max') or 0)]
    print(f'{x} -> {y}: end movers {len(mv)}; roomHits up {len(hm)} {hm}')
    for k in mv:
        a,b=A[x][k],A[y].get(k,{})
        print(f'    {k} {a["key"]} | {a.get("end")} seam {a.get("seamTime")} -> {b.get("end")} seam {b.get("seamTime")} | {(b.get("failed") or a.get("failed") or "")[:140]}')
