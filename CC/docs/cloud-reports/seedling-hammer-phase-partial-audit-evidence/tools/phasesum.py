import json,sys,collections
on=[json.loads(l) for l in open(sys.argv[1]) if l.strip()]
off=[json.loads(l) for l in open(sys.argv[2]) if l.strip()]
n=min(len(on),len(off)); on,off=on[:n],off[:n]
bykey=collections.defaultdict(lambda: collections.Counter())
def cls(r):
    if r['ok']: return 'hit' if r['hits'] else 'hitless'
    w=str(r.get('why'))
    return 'ref:'+('gate' if 'danger map forbids' in w else w[:40])
for a,b in zip(on,off):
    assert a['d']==b['d'] and a.get('key')==b.get('key')
    k=a.get('key','-')
    c=bykey[k]
    c['n']+=1
    c['ON '+cls(a)]+=1; c['OFF '+cls(b)]+=1
    if a.get('answer')!=b.get('answer') or a['ok']!=b['ok']: c['differ']+=1
    c['ON ppRefused>0']+= a.get('ppRefused',0)>0
    c['ON ppRefused inStall rows']+= sum(x['inStall'] for x in a.get('ppRows',[]))
    c['ON ppRows']+= len(a.get('ppRows',[]))
    c['ON kept own']+= len(a.get('ppa',[])); c['ON kept own w/ hit']+= sum(1 for x in a.get('ppa',[]) if x.get('hits'))
    c['OFF kept own']+= len(b.get('ppa',[])); c['OFF kept own w/ hit']+= sum(1 for x in b.get('ppa',[]) if x.get('hits'))
    c['OFF hit-from-own-stall']+= sum(1 for x in b.get('ppa',[]) for h in x.get('hits',[]) if x['at']<=h['i']<x['at']+x['ticks'])
    if b['ok'] and b['hits']: c['OFF hit plan w/ own-stall hit']+= any(x.get('hits') for x in b.get('ppa',[]))
for k,c in bykey.items():
    print(k); print('   ', dict(sorted(c.items())))
