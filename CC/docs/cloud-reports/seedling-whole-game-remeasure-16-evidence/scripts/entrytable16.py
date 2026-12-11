# entrytable16.py <capture.jsonl[.gz]> <entry...>: per request: goal, retry, budget, outcome, answer, work, per-pass (ticks, modelHits, ms)
import json,sys,gzip
f=sys.argv[1]; op=gzip.open if f.endswith('.gz') else open; want=set(map(int,sys.argv[2:]))
for l in op(f,'rt'):
    r=json.loads(l)
    if r['id'] not in want: continue
    for q in r['requests']:
        res=q.get('result') or {}
        ps=';'.join(f"{p.get('pass')}:{'ok' if p.get('ok') else p.get('kind')} t={p.get('ticks')} h={(p.get('modelHits') or {}).get('hits')} {round((p.get('ms') or 0)/1000,1)}s w={p.get('work')}" for p in (res.get('passes') or []))
        print(f"{r['id']}:{q['i']} {q['goal']} r{q['retry']} b{q['request'].get('budgetWork')} {'SOLVED' if res.get('ok') else 'REFUSED'} {res.get('answer')} work={res.get('work')} | {ps}")
