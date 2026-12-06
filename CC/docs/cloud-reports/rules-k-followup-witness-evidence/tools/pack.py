#!/usr/bin/env python3
"""rules-k-arms-witness: pack rows/ for the commit. Per variant directory: keep the tapes + metas of the lines played on the
game (they replay with `wl.mjs --play`), gzip their game traces (<name>.game<k>.json -> .json.gz) and the play logs, and drop
the unplayed model tapes (`armline.mjs` re-creates them: the search is deterministic). The blind bases (naked-base*) keep
only their log. Search logs (rows/*/*.log) are gzipped.  python3 tools/pack.py [--dry]"""
import glob, gzip, os, shutil, sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(HERE)
dry = '--dry' in sys.argv
def gz(p):
    if dry: return
    with open(p, 'rb') as f, gzip.open(p + '.gz', 'wb', compresslevel=9) as g: shutil.copyfileobj(f, g)
    os.remove(p)
kept = dropped = 0
for d in sorted(glob.glob('rows/*/*/')):
    d = d.rstrip('/')
    if os.path.basename(d).startswith('naked-base'):
        if not dry: shutil.rmtree(d)
        continue
    played = {os.path.basename(f).split('.game')[0] for f in glob.glob(f'{d}/*.game*.json')}
    for f in glob.glob(f'{d}/*.tape.json') + glob.glob(f'{d}/*.meta.json'):
        n = os.path.basename(f).rsplit('.', 2)[0]
        if n in played: kept += 1
        else:
            dropped += 1
            if not dry: os.remove(f)
    for f in glob.glob(f'{d}/*.game*.json') + glob.glob(f'{d}/*.log'): gz(f)
for f in glob.glob('rows/*/*.log'): gz(f)
print('kept', kept, 'dropped', dropped)
