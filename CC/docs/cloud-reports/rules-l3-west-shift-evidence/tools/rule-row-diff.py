import json,sys
a,b=[json.load(open(f)) for f in sys.argv[1:3]]
def flat(d,p=''):
    o={}
    R=d['regions']['1']
    for r,v in R.items():
        for e in v['exits']: o['EXIT '+e['name']]=(json.dumps(e['access_rule']),e['connected_region'])
        for l in v['locations']: o['LOC '+l['name']]=(json.dumps(l['access_rule']),json.dumps(l.get('item')))
        o['REGION '+r]=()
    return o
A,B=flat(a),flat(b)
for k in sorted(set(A)|set(B)):
    if A.get(k)!=B.get(k): print(k,'\n   old',A.get(k),'\n   new',B.get(k))
for k in set(a)|set(b):
    if k!='regions' and a.get(k)!=b.get(k): print('TOPKEY differs',k)
