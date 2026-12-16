"""rules-no-wand-kills: compare the maze world payloads (preset_sidecars) of two rules files, per sidecar and field.

  mazediff.py <base_rules.json> <variant_rules.json> [--json=<out>]

Per sidecar: which payload fields moved. `tiles` (what a maze player can stand on), `entrance`, `exits`, `items`
(seals and carriers), `obstacles`, `entry_gates` are listed separately from `obstacleLib` (the gates' clear rules).
Sidecars present on one side only are GONE / NEW. Also checks every gate rule change only DROPS the Wand.
"""
import json, sys
def side(p): return json.load(open(p))['preset_sidecars']['1']
args = [a for a in sys.argv[1:] if not a.startswith('--')]
opt = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
B, A = side(args[0]), side(args[1])
res = {'gone': sorted(set(B) - set(A)), 'new': sorted(set(A) - set(B)), 'sidecars': {}, 'non_gate_moves': [], 'gate_changes_not_wand_drop': []}
def items_of(n, acc):
    if isinstance(n, dict):
        if n.get('rule') == 'Has': acc.add((n['args']['item_name'], n['args'].get('count', 1)))
        for v in n.values(): items_of(v, acc)
    elif isinstance(n, list):
        for v in n: items_of(v, acc)
    return acc
for k in sorted(set(B) & set(A)):
    if B[k] == A[k]: continue
    pb, pa = B[k].get('playable_payload', {}), A[k].get('playable_payload', {})
    moved = sorted(f for f in set(pb) | set(pa) if pb.get(f) != pa.get(f))
    other = sorted(f for f in set(B[k]) | set(A[k]) if f != 'playable_payload' and B[k].get(f) != A[k].get(f))
    gates = {}
    lb, la = pb.get('obstacleLib', {}), pa.get('obstacleLib', {})
    for g in sorted(set(lb) | set(la)):
        if lb.get(g) == la.get(g): continue
        gates[g] = {'base': (lb.get(g) or {}).get('name'), 'variant': (la.get(g) or {}).get('name')}
        ib, ia = items_of(lb.get(g), set()), items_of(la.get(g), set())
        if not (ia <= ib and {i for i, _ in ib - ia} <= {'Wand'}):
            res['gate_changes_not_wand_drop'].append((k, g, sorted(ib - ia), sorted(ia - ib)))
    res['sidecars'][k] = {'payload_fields': moved, 'sidecar_fields': other, 'gates': gates}
    if [f for f in moved if f != 'obstacleLib'] or other: res['non_gate_moves'].append((k, moved, other))
if 'json' in opt: json.dump(res, open(opt['json'], 'w'), indent=1)
print('sidecars GONE', res['gone'], 'NEW', res['new'])
for k, v in res['sidecars'].items():
    print(k, v['payload_fields'], v['sidecar_fields'], '|', '; '.join(f"{g}: {x['base']} -> {x['variant']}" for g, x in v['gates'].items()))
print('moves beyond obstacleLib:', res['non_gate_moves'])
print('gate changes that are not a Wand drop:', res['gate_changes_not_wand_drop'])
