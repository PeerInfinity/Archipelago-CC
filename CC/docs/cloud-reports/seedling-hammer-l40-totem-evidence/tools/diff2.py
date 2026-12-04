import json,sys
sys.path.insert(0,'/tmp/claude-0/s/773982933249/scratchpad/tools')
from diffstage import load, flat
specs=sys.argv[1:]
reqs=[load(s) for s in specs]
P=[set((p['level'],p['tag']) for p in r['staging']['persistence']) for r in reqs]
print('persistence sizes',[len(p) for p in P])
for j in range(1,len(P)): print('pers +',sorted(P[j]-P[0]),' -',sorted(P[0]-P[j]))
for r in reqs: r['staging'].pop('persistence')
fl=[flat({k:v for k,v in r.items() if k not in('source','capabilities')}) for r in reqs]
for k in sorted(set().union(*fl)):
    vals=[f.get(k,'<none>') for f in fl]
    if len(set(vals))>1: print(k,' | '.join(v[:150] for v in vals))
