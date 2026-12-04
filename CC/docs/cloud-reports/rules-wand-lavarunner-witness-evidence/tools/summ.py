# Summarise a game page: the LR hits timeline (tick, LR-player gap), first contact, end.
import json, sys, math, glob
def summ(f, lr_spawn=None):
    d = json.load(open(f)); s = d['samples']; prev = 0; ev = []
    for x in s:
        lrs = [b for b in x['bodies'] if b['c'] == 'LavaRunner' and b.get('on_screen')]
        if lr_spawn: lrs = [b for b in lrs if abs(b['x'] - lr_spawn[0]) < 200]
        if not lrs: continue
        lr = min(lrs, key=lambda b: math.hypot(b['x'] - x['x'], b['y'] - x['y']))
        h = lr['enemy']['hits']
        if h != prev: ev.append(f"t{x['t']}:h{h}@{math.hypot(lr['x']-x['x'], lr['y']-x['y']):.0f}px"); prev = h
    fc = d['contacts'][0] if d['contacts'] else None
    r = d['row']
    return f"{r['tape']} {r['verdict']} maxHits={r['maxHits']} contact={'t%d (%d,%d)' % (fc['t'], fc['x'], fc['y']) if fc else '-'} end=L{(r['end'] or {}).get('level')} lrHits=[{' '.join(ev)}]"
if __name__ == '__main__':
    for f in sorted(sum((glob.glob(a) for a in sys.argv[1:]), [])): print(summ(f))
