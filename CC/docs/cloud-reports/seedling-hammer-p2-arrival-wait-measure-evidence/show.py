import json,sys
for l in open(sys.argv[1]):
    r=json.loads(l)
    if 'error' in r: print(r['base'],r['k'],r['mode'],'ERROR',r['error'][:300]); continue
    if 'page' in r:
        p=r['page'];q=r['p2']
        print(r['base'],r['k'],r['mode'],'PAGE',p['ok'],p['ticks'],p['hits'],p['work'],p['answer'],'[',' / '.join(a['passes'] for a in p['attempts']),'] | P2',q['ok'],q['ticks'],q['hits'],q['wait'],[ {kk:a['p2'].get(kk) for kk in ('fired','gate','solvedAt','work','cut')} for a in q['attempts'] if a.get('p2')], q.get('replay',{}).get('hits'), r['ms'])
        if not p['ok']: print('    msg:',p['msg'][:200])
    elif 'base' in r and isinstance(r.get('base'),dict) or r['mode']=='big':
        b=r['base'];q=r['p2'];print(r['base'] if isinstance(r['base'],str) else '',r['k'],'BIG',b['ok'],b['ticks'],b['hits'],b['work'],b['passes'],'| P2',q['ok'],q['ticks'],q['wait'],{kk:(q['row'] or {}).get(kk) for kk in ('fired','gate','solvedAt','work','cut','idleStop')}, r['ms'])
    elif r['mode']=='full': f=r['full']; print(r['base'],r['k'],'FULL',f['ok'],f['ticks'],f['hits'],f['work'],f['answer'],(f['msg'] or '')[:80],r['ms'])
    else: print(r['base'],r['k'],r['mode'],r.get('idleStop'),r['ms'])
