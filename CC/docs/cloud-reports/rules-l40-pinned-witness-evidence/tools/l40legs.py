#!/usr/bin/env python3
"""Per survey leg that enters an L40 region: the arm items held entering (from `items held entering`), and whether
that state is in P2's tightened (no-arm) set. python3 l40legs.py <survey --derive-only output>"""
import re, sys
txt = open(sys.argv[1]).read().split('\nLEG ')
for blk in txt[1:]:
    head = blk.splitlines()[0]
    m = re.search(r'regions: (.*)', blk)
    if not m or 'level_40' not in m.group(1): continue
    held = re.search(r'items held entering: \{(.*)\}', blk).group(1)
    items = [s.strip() for s in held.split(',')]
    arm = {k: sum(1 for s in items if s == k) for k in ('Progressive Sword', 'Ghost Spear', 'Wand', 'Progressive Shield')}
    armed = arm['Progressive Sword'] or arm['Ghost Spear'] or arm['Wand'] or arm['Progressive Shield'] >= 2
    l40 = [r for r in m.group(1).split(' > ') if r.startswith('level_40')]
    print(f"LEG {head[:60]:60s} arm={arm} armed={'YES' if armed else 'NO (in the tightened set)'} fire={'Fire' in items} L40: {' > '.join(l40)}")
