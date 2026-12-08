# MEASURE-ONLY: compare a base sweep and an ON sweep (phasesweep2 rows), optional lane-walk classes.
import json,collections,sys
base={r['d']:r for r in map(json.loads,open(sys.argv[1]))}
on={r['d']:r for r in map(json.loads,open(sys.argv[2]))}
lw={r['D']:r for r in map(json.loads,open(sys.argv[3]))} if len(sys.argv)>3 else None
def cat(r):
  if r['ok']: return 'solved'
  if 'big' not in r: return 'refused'
  return 'cost' if r['big'].get('ok') else 'refused'
c=collections.Counter(); ex=collections.defaultdict(list)
for d in range(180):
  k=(cat(base[d]), 'ON-ok' if on[d]['ok'] else 'ON-no:'+str(on[d].get('why'))[:30]) + ((('lane' if lw[d]['ok'] else 'nolane'),) if lw else ())
  c[k]+=1; ex[k].append(d)
for k,v in sorted(c.items()): print(k,v,ex[k][:40])
S=lambda m:sum(1 for r in m.values() if r['ok'])
print('base solved',S(base),'ON solved',S(on),'ON hits>0',sum(o['ok'] and o['hits']>0 for o in on.values()),'deaths',sum(o['ok'] and o['deaths']>0 for o in on.values()))
print('identical OFF answers',sum(1 for d in range(180) if base[d]['ok'] and on[d]['ok'] and base[d]['answer']==on[d]['answer']),'lost',[d for d in range(180) if base[d]['ok'] and not on[d]['ok']])
print('changed',[d for d in range(180) if base[d]['ok'] and on[d]['ok'] and base[d]['answer']!=on[d]['answer']])
print('budgets', dict(collections.Counter(o['budget'] for o in on.values() if o['ok'])), 'levels', dict(collections.Counter(o.get('level') for o in on.values() if o['ok'])), 'work max', max(o['work'] for o in on.values() if o['ok']))
print('ON refusals', dict(collections.Counter((o.get('why'),o.get('deadline')) for o in on.values() if not o['ok'])))
