import json,sys
for f in sys.argv[1:]:
  print('==', f.split('/')[-1])
  for l in open(f):
    r=json.loads(l)
    plans=r.get('plans') or []
    pl=[(p.get('answer') or p.get('hash'), p.get('ok'), p.get('ticks'), (p.get('modelHits') or {}).get('hits') if isinstance(p.get('modelHits'),dict) else p.get('modelHits')) for p in plans] if isinstance(plans,list) else plans
    rh=r.get('roomHits')
    print(r['id'], r['key'], '| end', r.get('end'), '| answer', r.get('answer'), '| roomHits', json.dumps(rh)[:120], '| plans', json.dumps(pl)[:300])
