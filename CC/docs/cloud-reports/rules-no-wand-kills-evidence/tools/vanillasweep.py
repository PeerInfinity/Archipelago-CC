"""rules-no-wand-kills: sweep a rules file from an EMPTY inventory with its own (vanilla) items: a location's item is
collected when its rule holds. Prints the order the Wand, the Sword, the Ghost Spear, Shield x2 and The Seed are
collected (sweep round), the Wand location's rule, and whether every location is collected (a self-lock is a
location never collected). vanillasweep.py <rules.json>..."""
import json, sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from compare import ev
for p in sys.argv[1:]:
    d = json.load(open(p)); regs = d['regions']['1']; inv = {}; seen = set(d['start_regions']['1']['default']); got = {}; rnd = 0
    changed = True
    while changed:
        changed = False; rnd += 1
        st = list(seen)
        while st:
            for e in regs[st.pop()].get('exits', []):
                if e['connected_region'] not in seen and ev(e.get('access_rule'), inv): seen.add(e['connected_region']); st.append(e['connected_region'])
        new = []
        for r in list(seen):
            for l in regs[r].get('locations', []):
                if l['name'] not in got and ev(l.get('access_rule'), inv): new.append(l)
        for l in new:
            got[l['name']] = rnd; changed = True
            it = (l.get('item') or {}).get('name')
            if it: inv[it] = inv.get(it, 0) + 1; inv.setdefault(f'__first_{it}', rnd)
    total = sum(len(r.get('locations', [])) for r in regs.values())
    firsts = {k[8:]: v for k, v in inv.items() if k.startswith('__first_') and k[8:] in ('Wand', 'Progressive Sword', 'Ghost Spear', 'Progressive Shield', 'The Seed', 'Fire', 'Fire Wand Fusion')}
    wl = [l for r in regs.values() for l in r.get('locations', []) if (l.get('item') or {}).get('name') == 'Wand']
    print(p, f'{len(got)}/{total} locations, {len(seen)}/{len(regs)} regions, rounds {rnd}; first collected (round):', firsts)
    for l in wl: print('   Wand at', l['name'], 'round', got.get(l['name']), 'rule', json.dumps(l.get('access_rule'))[:200])
    miss = sorted(set(l['name'] for r in regs.values() for l in r.get('locations', [])) - set(got))
    if miss: print('   NOT COLLECTED:', miss)
