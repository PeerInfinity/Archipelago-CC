# Candidate timing changes scored from the scan (a re-ask after d more idle ticks IS cell k+d: same perTick, same live).
import json,glob,sys
rows=[json.loads(l) for f in glob.glob(sys.argv[1]+'/*.jsonl') for l in open(f)]
T={}
for r in rows:
    x = r.get('cont') if r['scan'] in 'AC' else r.get('rearrival')
    T[(r['scan'],r['k'],r['arm'])]=x
KMAX={'B':61,'C':78}
def ok(s,k,a):
    x=T.get((s,k,a)); return None if x is None else x['ok']
def work(s,k,a):
    x=T.get((s,k,a)); return sum(x['work']) if x else None
arm='WBA-on'
print('## C1 — a bounded idle b before the first input (scan A: arrival ask at b, continuation +5 as recorded)')
A={k:T.get(('A',k,arm)) for k in range(46)}
print('  b solving the chain:', [k for k in range(46) if A[k] and A[k]['ok']])
print('  b declining:', [k for k in range(46) if A[k] and not A[k]['ok']])
print('## C2 — the continuation asked at the goal tick (scan C k=0):', T[('C',0,arm)]['ok'], T[('C',0,arm)]['ticks'], 't', T[('C',0,arm)]['hits'], 'h')
print('## C3 — re-ask after a room refusal, standing still, at offsets (total idle since the declined ask < 40)')
for S in (4, 8, 12, 16, 20):
    offs=[S*i for i in range(1,40) if S*i<40]
    for s in ('B','C'):
        fails=[k for k in range(46) if ok(s,k,arm) is False]
        fixed=[]; unfixed=[]; extra=[]; unknown=[]
        for k in fails:
            got=None; n=0; w=0
            for o in offs:
                v=ok(s,k+o,arm)
                if v is None: got='?'; break
                n+=1; w+=work(s,k+o,arm)
                if v: got=o; break
            if got=='?': unknown.append(k)
            elif got is None: unfixed.append(k); extra.append(n)
            else: fixed.append((k,got)); extra.append(n)
        print(f'  S={S:2d} offsets {offs}: scan {s}: {len(fails)} failing moments; fixed {len(fixed)}, not fixed {len(unfixed)} {unfixed}, unknown(>scan) {unknown}; re-asks per failing moment max {max(extra) if extra else 0}')
        if S==16: print('     fixed at:', fixed)
# hits on solved re-asks
print('## hits on the cells C3(S=16) ships:')
for s in ('B','C'):
    for k in range(46):
        if ok(s,k,arm) is False:
            for o in (16,32):
                x=T.get((s,k+o,arm))
                if x and x['ok']:
                    if x['hits']: print('   ',s,k,'->',k+o,x['ticks'],'t',x['hits'],'h')
                    break
# WBA difference across the whole extended scan
diff=[(s,k) for (s,k,a) in T if a=='WBA-on' and (s,k,'WBA-off') in T and (T[(s,k,'WBA-on')]['ok'],T[(s,k,'WBA-on')]['ticks'],T[(s,k,'WBA-on')]['kind'])!=(T[(s,k,'WBA-off')]['ok'],T[(s,k,'WBA-off')]['ticks'],T[(s,k,'WBA-off')]['kind'])]
print('WBA on vs off differing cells (whole extended scan, %d pairs):'%sum(1 for (s,k,a) in T if a=='WBA-on' and (s,k,'WBA-off') in T), diff)
print('## C3 at S=8, detail (WBA on): failing k -> shipped offset, plan, hits, declined re-asks before it, their work')
for s in ('B','C'):
    for k in range(46):
        if ok(s,k,arm) is False:
            tried=[]; ship=None
            for o in (8,16,24,32):
                x=T.get((s,k+o,arm))
                if x is None: ship='?'; break
                if x['ok'] and not x['hits']: ship=(o,x['ticks'],x['hits']); break
                tried.append((o, 'hit-plan' if x['ok'] else x['kind'][:12], sum(x['work'])))
            print(f'   {s} k={k:2d}: ship {ship}; before it {tried}')
