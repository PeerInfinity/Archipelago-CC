import json,sys
on=[json.loads(l) for l in open(sys.argv[1]) if l.strip()]
off=[json.loads(l) for l in open(sys.argv[2]) if l.strip()]
def o(r): return ('ok' if r.get('ok') else 'refused') + (f" hits={r.get('hits')}" if r.get('ok') else '')
for a,b in zip(on,off):
    assert a['key']==b['key'] and a['k']==b['k']
    interesting = a.get('ppAsked') or b.get('ppa') or a.get('ppa') or a.get('hits') or b.get('hits') or a.get('answer')!=b.get('answer') or a.get('ok')!=b.get('ok')
    if not interesting: continue
    print(a['key'], 'req', a['k'])
    print('   ON   ', o(a), a.get('answer'), 'ppAsked', a.get('ppAsked'), 'ppRefused', a.get('ppRefused'), 'inStall', sum(x['inStall'] for x in a.get('ppRows',[])), 'kept/driven', [(x['at'],x['ticks'],len(x.get('hits',[]))) for x in a.get('ppa',[])], 'sp', a.get('spKept'), a.get('spDriven'), (a.get('why') or '')[:100])
    print('   NOPRE', o(b), b.get('answer'), 'kept/driven', [(x['t'],x['at'],x['ticks'],x.get('hits')) for x in b.get('ppa',[])], 'sp', b.get('spKept'), b.get('spDriven'), (b.get('why') or '')[:100])
    if a.get('ppRows'): print('   ON first refused rows', [(r['t'],r['at'],r['ticks'],r['metIdx'],r['met']['ids']) for r in a['ppRows'][:2]])
print('total', len(on), 'ON ok', sum(1 for r in on if r.get('ok')), 'NOPRE ok', sum(1 for r in off if r.get('ok')), 'ON hit plans', sum(1 for r in on if r.get('ok') and r.get('hits')), 'NOPRE hit plans', sum(1 for r in off if r.get('ok') and r.get('hits')))
