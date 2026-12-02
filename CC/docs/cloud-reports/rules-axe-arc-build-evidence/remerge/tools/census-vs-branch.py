# rules-remerge-axe: the producer's census on the merge vs the branch's (rules-axe-arc-build's producer-census.json), per direction
# of every transit: verdict, walk clean/members per corridor, dash verdict and members; gate steps per level.
import json, sys
a = {r['level']: r for r in json.load(open(sys.argv[1]))}   # branch
b = {r['level']: r for r in json.load(open(sys.argv[2]))}   # merge
moves = 0
for L in sorted(set(a) | set(b)):
    ra, rb = a.get(L), b.get(L)
    if not ra or not rb: print(f'L{L}: present only in', 'branch' if ra else 'merge'); moves += 1; continue
    print(f"L{L}: gate steps {len(ra['gates'])} -> {len(rb['gates'])}; reported {[x['transit'] for x in ra['reported']]} -> {[x['transit'] for x in rb['reported']]}")
    if json.dumps(ra['gates'], sort_keys=True) != json.dumps(rb['gates'], sort_keys=True): print('  GATES DIFFER'); moves += 1
    for xa, xb in zip(ra['rows'], rb['rows']):
        if xa['axe']['id'] != xb['axe']['id'] or len(xa['transits']) != len(xb['transits']): print('  AXE/TRANSIT SET DIFFERS'); moves += 1; continue
        if xa['zone'] != xb['zone']: print(f"  {xa['axe']['id']} zone differs {len(xa['zone'])} -> {len(xb['zone'])}"); moves += 1
        for ta, tb in zip(xa['transits'], xb['transits']):
            for d in ('A->B', 'B->A'):
                va, vb = ta['dirs'][d], tb['dirs'][d]
                ca = [(c['cells'][0], c['walk']['clean'], c['walk']['members']) for c in va['corridors']]
                cb = [(c['cells'][0], c['walk']['clean'], c['walk']['members']) for c in vb['corridors']]
                da = va.get('dash') and (va['dash']['clean'], [(m['every'], m['clean'], m['members']) for m in va['dash']['members']])
                db = vb.get('dash') and (vb['dash']['clean'], [(m['every'], m['clean'], m['members']) for m in vb['dash']['members']])
                same = va['verdict'] == vb['verdict'] and (bool(da and da[0]) == bool(db and db[0]))
                if not same: moves += 1
                print(f"  {xa['axe']['id']} {ta['A']['tile']}<->{ta['B']['tile']} {d}: {va['verdict']} -> {vb['verdict']}"
                      f"{'' if ca == cb else f' corridors {ca} -> {cb}'}"
                      f"{'' if da == db else f' dash {da} -> {db}'}{'' if same else '   <<< VERDICT MOVE'}")
print('VERDICT MOVES:', moves)
