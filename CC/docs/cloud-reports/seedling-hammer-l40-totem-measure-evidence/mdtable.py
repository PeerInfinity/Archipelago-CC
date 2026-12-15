import json,glob,sys
d=sys.argv[1]; kmax=int(sys.argv[2]) if len(sys.argv)>2 else 45
rows=[json.loads(l) for f in glob.glob(d+'/*.jsonl') for l in open(f)]
ABBR={'press-corner(HAMMER_PHASE_RUNG)':'corner','press-no-cell':'no-cell','hold-in-bomb-reach(MOVING_WAIT)':'bomb-hold','deadline':'deadline','other':'ladder-exhausted'}
def cell(x):
    if not x: return '·'
    if x['ok']: return f"**{x['ticks']}t {x['hits']}h**"
    return 'D ' + ABBR.get(x['kind'], x['kind'])
T={}
for r in rows:
    x = r.get('cont') if r['scan'] in 'AC' else r.get('rearrival')
    if r['scan']=='A' and not r.get('cont'): x = r.get('arrival') if r.get('arrival') and not r['arrival']['ok'] else None
    T[(r['scan'],r['k'],r['arm'])]=x
print('| k | A cont, WBA on | A cont, WBA off | B re-arrival, WBA on | B re-arrival, WBA off | C cont, WBA on | C cont, WBA off |')
print('|---|---|---|---|---|---|---|')
for k in range(0,kmax+1):
    cs=[cell(T.get((s,k,a))) for s in 'ABC' for a in ('WBA-on','WBA-off')]
    if all(c=='·' for c in cs): continue
    print(f'| {k} | ' + ' | '.join(cs) + ' |')
# summary
for s in 'ABC':
    for a in ('WBA-on','WBA-off'):
        ks=[k for k in range(0,kmax+1) if T.get((s,k,a))]
        fail=[k for k in ks if not T[(s,k,a)]['ok']]
        hit=[k for k in ks if T[(s,k,a)]['ok'] and (T[(s,k,a)]['hits'] or 0)>0]
        print(f'{s} {a}: {len(ks)} cells, {len(fail)} declined: {fail}; solved with hits: {hit}', file=sys.stderr)
diff=[(s,k) for s in 'ABC' for k in range(0,kmax+1) if (s,k,'WBA-on') in T and (s,k,'WBA-off') in T and cell(T[(s,k,'WBA-on')])!=cell(T[(s,k,'WBA-off')])]
print('WBA on != off cells:', diff, file=sys.stderr)
