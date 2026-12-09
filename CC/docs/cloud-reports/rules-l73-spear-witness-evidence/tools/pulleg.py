#!/usr/bin/env python3
"""rules-k-arms-witness: the PULL LEG of a row whose lane crosses another LavaTrap's always-pull tiles. Reads every
<dir>/*.game<k>.json and counts the game lines that end on <tile> (the trap the game reeled the player into, which, with the
Dark Suit, releases it there: `LavaTrap.as` update `attached` / `Player.hasDarkSuit`) with 0 hits and 0 contact ticks.
python3 tools/pulleg.py <tile x,y> <dir> [<dir>...]"""
import json, sys, glob, collections
tx, ty = map(int, sys.argv[1].split(','))
for d in sys.argv[2:]:
    by = collections.defaultdict(list)
    for f in sorted(glob.glob(f'{d}/*.game*.json')):
        g = json.load(open(f)); r = g['row']; e = r.get('end') or {}
        at = e and int(e['x']) // 16 == tx and int(e['y']) // 16 == ty
        by[r['tape']].append(bool(at and r.get('maxHits') == 0 and r.get('contactTicks') == 0))
    clean2 = [t for t, v in by.items() if len(v) >= 2 and all(v)]
    clean1 = [t for t, v in by.items() if any(v)]
    print(json.dumps({'dir': d, 'tile': [tx, ty], 'lines': len(by), 'cleanAtTrap1page': len(clean1), 'cleanAtTrap2pages': len(clean2), 'example': (clean2 or clean1)[:1]}))
