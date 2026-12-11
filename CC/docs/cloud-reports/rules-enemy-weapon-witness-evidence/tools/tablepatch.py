#!/usr/bin/env python3
"""rules-enemy-weapon-witness: the weapon-effect TABLE's four stricter rules as a NOT-WIRED exit patch for tools/reach.mjs.
The table (origin/tile-weapon-effect scripts/procgen/seedlingWeaponEffect.js) drops, from the row's arm disjunction, every arm
that cannot clear the cut body's class:
  level_40__r31c8>level_40__r35c20  (puncher)    drops Ghost Spear and Wand
  level_54__r20c6>level_54__r18c15  (jellyfish)  drops Wand
  level_54__r20c6>level_54__r27c8   (jellyfish)  drops Wand
  level_98__r2c4>level_98__r3c3     (jellyfish)  drops Wand
  tablepatch.py <rules.json>   -> prints the patch JSON (the base rule with those Has children removed, wherever they sit)"""
import json, sys, copy
DROP = {'level_40__r31c8>level_40__r35c20': {'Ghost Spear', 'Wand'}, 'level_54__r20c6>level_54__r18c15': {'Wand'},
        'level_54__r20c6>level_54__r27c8': {'Wand'}, 'level_98__r2c4>level_98__r3c3': {'Wand'}}
def drop(n, items):
    n = copy.deepcopy(n)
    if 'children' in n:
        n['children'] = [drop(c, items) for c in n['children'] if not (c['rule'] == 'Has' and c['args'].get('item_name') in items)]
    return n
r = json.load(open(sys.argv[1]))['regions']['1']
out = {}
for k, items in DROP.items():
    a, b = k.split('>')
    e = next(e for e in r[a]['exits'] if e['connected_region'] == b)
    out[k] = drop(e['access_rule'], items)
print(json.dumps(out, indent=1))
