#!/usr/bin/env python3
"""rules-strict-walkins: one line per recorded run in runs/ (row, arm, set, page, clear tick/position/cell, far cells
stood in before the clear, end level:cell, the cells walked with their owners)."""
import json, glob, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
for f in sorted(glob.glob(os.path.join(HERE, '..', 'runs', sys.argv[1] if len(sys.argv) > 1 else '', '*.json'))):
    d = json.load(open(f))
    c = d.get('clear')
    clear = 't%d @(%.1f,%.1f) cell %s' % (c['tick'], c['x'], c['y'], c['cell']) if c else 'NO'
    end = '%s:%s' % (d['end']['level'], d['end']['cell']) if d.get('end') else None
    print(f"{d['row']:10} {d['arm']:19} {d['set'][:3]} p{d['page']} clear={clear:34} far_before_clear={d.get('far_before_clear')} "
          f"end={end} ticks={d['tick_count']} obs={d['obs']} cells={d['cells']}")
