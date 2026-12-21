#!/usr/bin/env python3
"""rules-strict-walkins: for every NO-row run in runs/, measure the player's hitbox against the chest (APChest.as:55-58:
16x16 Solid at the chest tile; :75 the probe line one pixel under its bottom edge, inset m=2 from the left and 2m from the
right). Player hitbox: Player.as:295/432, setHitbox(4, 5, 2, 2) -> x-2..x+2, y-2..y+3.
Prints per run: ticks the player's box stood on the chest's top face (bottom edge within 0.5 px of the chest top, x
overlapping the chest), the deepest the box ever got (max bottom edge while overlapping the chest's columns), the probe
line's y, and whether the box ever touched that line (it must, for the chest to open)."""
import json, glob, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
rows = {r['id']: r for r in json.load(open(os.path.join(HERE, 'rows.json')))}
for f in sorted(glob.glob(os.path.join(HERE, '..', 'runs', '*.json'))):
    d = json.load(open(f))
    row = rows[d['row']]
    if 'chest' not in row['event']:
        continue
    cx, cy = [int(v) for v in row['event'].split('@')[1].split(' ')[0].split(',')]
    line_y, lx0, lx1 = cy + 16 + 1, cx + 2, cx + 16 - 4
    on_top = 0
    deepest = None
    touched = []
    for t, lvl, x, y in d['trail']:
        if lvl != row['level']:
            continue
        over = x + 2 > cx and x - 2 < cx + 16
        if over and abs((y + 3) - cy) <= 0.5:
            on_top += 1
        if over:
            deepest = max(deepest or -1e9, y + 3)
        if x + 2 >= lx0 and x - 2 <= lx1 and y - 2 <= line_y <= y + 3:
            touched.append(t)
    print(f"{d['row']:9} {d['arm']:18} {d['set'][:3]} p{d['page']} cleared={d['cleared']!s:5} on_top_ticks={on_top:3} "
          f"deepest_bottom_over_chest={deepest if deepest is None else round(deepest, 2)} chest_top={cy} probe_line_y={line_y} "
          f"touched_line_at={touched[:3] if touched else 'never'}")
