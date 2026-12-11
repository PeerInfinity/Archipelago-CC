#!/usr/bin/env python3
"""rules-enemy-weapon-witness: one line per (row, holding run) from rows/<row>/<tag>.summary.json (fightdrive.py) and the game
runs beside it: the verdict under the brief's bar, the YES lines with ticks per page and the gate body's landings/death on the
game, or the contact lines (first contact tick, place and nearest body). Also the hand-authored family under hand-*/.
  python3 tools/summarize.py [--md]"""
import json, glob, os, sys, math, collections, gzip
def jl(p):
    if not os.path.exists(p) and os.path.exists(p + '.gz'): p += '.gz'
    return json.load(gzip.open(p, 'rt') if p.endswith('.gz') else open(p))
def ex(p): return os.path.exists(p) or os.path.exists(p + '.gz')
GATE = {'L40': ('Puncher', (136, 624)), 'L54': ('Jellyfish', (136, 360)), 'L98': ('Jellyfish', (56, 48))}
def body_track(d, cls, spawn):
    out = []; prev = 0; died = None
    for s in d['samples']:
        bs = [b for b in s['bodies'] if b['c'] == cls]
        if not bs: continue
        b = min(bs, key=lambda b: abs(b['x'] - spawn[0]) + abs(b['y'] - spawn[1]))
        if abs(b['x'] - spawn[0]) + abs(b['y'] - spawn[1]) > 260: continue
        h = (b.get('enemy') or {}).get('hits', 0)
        if h != prev: out.append(f"t{s['t']}:{h}@{math.hypot(b['x']-s['x'], b['y']-s['y']):.0f}px"); prev = h
        if died is None and (b.get('anim') == 'die' or b.get('destroy')): died = s['t']
    return out, died
def nearest(d, t):
    s = [s for s in d['samples'] if s['t'] <= t]
    if not s: return None
    s = s[-1]; bs = sorted(((math.hypot(b['x'] - s['x'], b['y'] - s['y']), b['c']) for b in s['bodies'] if b['c'] not in ('WandShot',)), key=lambda x: x[0])
    return f"{bs[0][1]}@{bs[0][0]:.0f}px" if bs else None
rows = []
for sf in sorted(glob.glob('rows/*/*.summary.json')):
    S = json.load(open(sf)); row = sf.split('/')[1]; tag = os.path.basename(sf)[:-13]; d = sf[:-13]
    cls, spawn = GATE[row.split('.')[0]]
    if not os.path.isdir(d) and os.path.isdir(d + '-nofound'): pass
    yes = []
    for n in S.get('yesLines', [])[:2]:
        pages = []
        for k in (1, 2):
            p = f"{d}/{n}.game{k}.json"
            if not ex(p): p = f"{d}-nofound/{n}.game{k}.json"
            if ex(p):
                g = jl(p); tr, died = body_track(g, cls, spawn)
                pages.append({'ticks': g['row']['tick_count'], 'hits': g['row']['maxHits'], 'contactTicks': g['row']['contactTicks'], 'end': g['row']['end'], 'landings': tr, 'died': died})
        yes.append({'line': n, 'pages': pages})
    contacts = []
    for n, v in S.get('byLine', {}).items():
        for k in (1, 2):
            for base in (d, d + '-nofound'):
                p = f"{base}/{n}.game{k}.json"
                if ex(p):
                    g = jl(p); fc = g['row'].get('firstContact')
                    if fc: contacts.append({'line': n, 'page': k, 't': fc['t'], 'at': [fc['x'], fc['y']], 'near': nearest(g, fc['t'])})
    rows.append({'row': row, 'run': tag, 'verdict': S.get('verdict'), 'mode': S.get('mode'), 'model': S.get('model'), 'played': len(S.get('byLine', {})), 'contactLines': S.get('distinctContactLines'), 'yes': yes, 'contacts': contacts})
# the hand-authored family
for hp in sorted(glob.glob('rows/*/hand-*/play.log')):
    d = os.path.dirname(hp); row = d.split('/')[1]; cls, spawn = GATE[row.split('.')[0]]
    rs = [json.loads(l[4:]) for l in open(hp) if l.startswith('ROW ')]
    contacts = []
    for r in rs:
        g = jl(f"{d}/{r['tape']}.game{r['rep']}.json"); fc = g['row'].get('firstContact'); tr, died = body_track(g, cls, spawn)
        contacts.append({'line': r['tape'], 'verdict': r['verdict'], 't': fc and fc['t'], 'near': fc and nearest(g, fc['t']), 'landings': tr, 'died': died})
    rows.append({'row': row, 'run': os.path.basename(d), 'verdict': 'GAME NO' if all(c['verdict'] == 'GAME NO' for c in contacts) and sum(1 for c in contacts if c['t']) >= 4 else 'see lines', 'played': len(rs), 'contactLines': sum(1 for c in contacts if c['t']), 'hand': contacts})
if '--md' in sys.argv:
    for r in rows:
        print(f"### {r['row']} / {r['run']}: **{r['verdict']}** (played {r['played']}, contact lines {r['contactLines']}; model {json.dumps(r.get('model', {}).get('byOutcome') if r.get('model') else None)})")
        for y in r.get('yes', []):
            print(f"- YES `{y['line']}`: " + '; '.join(f"page {i+1}: {p['ticks']} t, hits {p['hits']}, contact ticks {p['contactTicks']}, end ({p['end']['x']:.0f},{p['end']['y']:.0f}) L{p['end']['level']}, landings {' '.join(p['landings'])}, died t{p['died']}" for i, p in enumerate(y['pages'])))
        for c in r.get('contacts', [])[:12]:
            print(f"- contact `{c['line']}` page {c['page']}: t{c['t']} at {c['at']}, nearest {c['near']}")
        for c in r.get('hand', []):
            print(f"- hand `{c['line'].split('.h.')[-1]}`: {c['verdict']}, first contact t{c['t']} ({c['near']}); landings {' '.join(c['landings'])}; died {c['died']}")
        print()
else:
    for r in rows: print(json.dumps(r))
