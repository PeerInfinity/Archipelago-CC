"""seedling-hammer-reask-cuts-measure — the tables, from the case rows (run/case.mjs). usage:
    python3 summary.py <out-dir holding l75.jsonl asks.jsonl fix.jsonl> > summary.md
Every number here is computed from those rows; nothing is typed in.
Words: SOLVED = the page's solver ended with a plan in hand. STUCK = any other end (forced re-arrival, decline, failure).
A first ask's END is the last answer at the first ask moment: ok, a ROOM REFUSAL (today's rule: refusal, no deadline),
a CUT (refusal with a deadline), or other. A schedule OPENS when the arm's solver wrote an idleReasks row whose end is not
'no later moment is open'.
"""
import gzip, json, statistics, sys
from collections import defaultdict, Counter
from pathlib import Path

D = Path(sys.argv[1])
HERE = Path(__file__).resolve().parent
ARMS = ['off', 'on', 'cuts']


def load(name):
    p, z = D / name, D / (name + '.gz')
    if p.exists(): text = p.read_text()
    elif z.exists(): text = gzip.open(z, 'rt').read()
    else: return []
    return [json.loads(l) for l in text.splitlines() if l.strip()]


asks_in = {}
for l in gzip.open(HERE.parent / 'inputs' / 'game-asks.jsonl.gz', 'rt'):
    e = json.loads(l)
    q = e['request']
    g = dict(q['solverGoal'])
    tgt = g.get('exit') or g.get('pit') or g.get('placement') or g.get('tag') or g.get('at')
    asks_in[e['id']] = {'route': f"L{q['staging']['boot']['level']} {g['kind']} {json.dumps(tgt, separators=(',', ':'))}",
                        'games': e['games'], 'recorded': e['recorded']}


def solved(r): return r.get('end') == 'solved'


def shipped(r):
    s = r.get('shipped') or {}
    return s


def opened(r):
    x = r.get('reask')
    return bool(x) and x.get('end') != 'no later moment is open'


def cell(r):
    if 'error' in r: return 'ERROR'
    if solved(r):
        s = shipped(r)
        return f"solved +{s['offset']}, {s['ticks']} t, {s.get('hits')} h"
    return f"{r['end']} ({r['firstEnd']})"


def stats(xs):
    if not xs: return 'none'
    return f"n {len(xs)}, median {statistics.median(xs):g}, worst {max(xs):g}, total {sum(xs):g}"


def by_case(rows):
    m = defaultdict(dict)
    for r in rows: m[(r['src'], r['id'], r['k'])][r['arm']] = r
    return m


def section(title, rows, route_of, total_label):
    out = [f'## {title}', '']
    m = by_case(rows)
    errs = [r for r in rows if 'error' in r]
    missing = [c for c, a in m.items() if set(a) != set(ARMS)]
    out.append(f'Cases {len(m)}, rows {len(rows)}, errors {len(errs)}, cases missing an arm {len(missing)}.')
    for r in errs: out.append(f"- ERROR {r['id']} {r['arm']} k={r['k']}: {r['error'][:200]}")
    live = Counter(a['off'].get('liveMatches') for a in m.values() if 'off' in a)
    out.append(f'Live digest matches (off, k = 0 only): {dict(live)}.')
    out.append('')
    # how off ends
    off_end = Counter((a['off']['end'], a['off'].get('firstEnd')) for a in m.values() if 'off' in a and 'error' not in a['off'])
    out.append('**off: how each ask ended** (end, first ask end): ' + ', '.join(f'{e} / {f}: {n}' for (e, f), n in sorted(off_end.items())))
    out.append('')
    stuck = {c: a for c, a in m.items() if 'off' in a and not solved(a['off'])}
    out.append(f'**Stuck under off: {len(stuck)}.** By first-ask end: '
               + ', '.join(f'{k}: {v}' for k, v in Counter(a['off']['firstEnd'] for a in stuck.values()).items()))
    # can it act
    rr = [a for a in stuck.values() if a['off']['firstEnd'] == 'room-refusal']
    ct = [a for a in stuck.values() if a['off']['firstEnd'] == 'cut']
    out.append(f"- room refusals {len(rr)}: a schedule opened under on in {sum(opened(a.get('on', {})) for a in rr)}; "
               f"closed by the cap or hit stop in {sum(1 for a in rr if (a.get('on', {}).get('reask') or {}).get('end') == 'no later moment is open')}; "
               f"no schedule row at all in {sum(1 for a in rr if not (a.get('on', {}).get('reask')))} (a schedule already spent, or the refusal was not the ask's last word).")
    out.append(f"- cuts {len(ct)}: a schedule opened under on+cuts in {sum(opened(a.get('cuts', {})) for a in ct)}; "
               f"closed by the cap or hit stop in {sum(1 for a in ct if (a.get('cuts', {}).get('reask') or {}).get('end') == 'no later moment is open')}; "
               f"no schedule row in {sum(1 for a in ct if not (a.get('cuts', {}).get('reask')))}. Under on, a cut opened a schedule in {sum(opened(a.get('on', {})) for a in ct)}.")
    closed = Counter()
    for a in stuck.values():
        for arm in ('on', 'cuts'):
            x = (a.get(arm) or {}).get('reask')
            if x and x.get('end') == 'no later moment is open':
                closed[(arm, 'hit stop' if x.get('hitAt') is not None and x['unheld'] + 8 < 40 else 'cap')] += 1
    out.append(f'- closed schedules, by what closed them (arm, reason): {dict(closed)}')
    out.append('')
    # gains / harm
    for arm in ('on', 'cuts'):
        gains = [(c, a) for c, a in stuck.items() if arm in a and solved(a[arm])]
        routes = Counter(route_of(c) for c, _ in gains)
        out.append(f"**Gains, {arm}: {len(gains)} asks, {len(routes)} routes.**")
        for c, a in gains:
            s = shipped(a[arm]); rp = s.get('replay', {})
            out.append(f"- {route_of(c)} [{c[1]} k={c[2]}]: off {cell(a['off'])} → {arm} solved +{s['offset']}, {s['ticks']} t, "
                       f"model {s.get('hits')} h, replay {rp.get('hits')} h {rp.get('deaths')} d{'' if rp.get('endMatches') else ' END MISMATCH'}; "
                       f"{a[arm]['reasks']} re-ask(s), re-ask work {a[arm]['reaskWork']}, {a[arm]['reaskMs'] / 1000:.1f} s")
        harm = []
        for c, a in m.items():
            if arm not in a or 'off' not in a: continue
            o, x = a['off'], a[arm]
            if solved(o) and not solved(x): harm.append((c, 'lost solve', cell(o), cell(x)))
            elif solved(o) and solved(x):
                so, sx = shipped(o), shipped(x)
                if (sx.get('hits') or 0) > (so.get('hits') or 0): harm.append((c, 'added hit', cell(o), cell(x)))
                if sx['ticks'] > so['ticks']: harm.append((c, 'longer plan', cell(o), cell(x)))
                if sx['ticks'] != so['ticks'] or sx['offset'] != so['offset']: harm.append((c, 'changed plan', cell(o), cell(x)))
            elif not solved(o) and not solved(x) and o['end'] != x['end']: harm.append((c, 'changed outcome', cell(o), cell(x)))
        out.append(f'**Harm, {arm}: {len(harm)}.**')
        for c, what, co, cx in harm: out.append(f'- {route_of(c)} [{c[1]} k={c[2]}]: {what}: off {co} → {arm} {cx}')
        out.append('')
    # cost when it does not help
    for arm in ('on', 'cuts'):
        fail = [a[arm] for a in m.values() if arm in a and a[arm].get('reasks', 0) > 0 and not solved(a[arm])]
        win = [a[arm] for a in m.values() if arm in a and a[arm].get('reasks', 0) > 0 and solved(a[arm])]
        out.append(f'**Cost, {arm}, schedules that shipped nothing ({len(fail)}):** work {stats([r["reaskWork"] for r in fail])}; '
                   f'idle ticks {stats([r["reaskIdleTicks"] for r in fail])}; re-asks {stats([r["reasks"] for r in fail])}; '
                   f'solve seconds {stats([round(r["reaskMs"] / 1000, 1) for r in fail])}.')
        out.append(f'  Schedules that shipped ({len(win)}): work {stats([r["reaskWork"] for r in win])}; seconds {stats([round(r["reaskMs"] / 1000, 1) for r in win])}.')
        extra = sum(a[arm]['work'] - a['off']['work'] for a in m.values() if arm in a and 'off' in a and 'work' in a[arm] and 'work' in a['off'])
        out.append(f'  Total work over {total_label}, {arm} minus off: {extra}.')
    out.append('')
    # every re-ask plan: model vs own replay
    bad = []
    n = 0
    for r in rows:
        if solved(r):
            s = shipped(r); rp = s.get('replay')
            n += 1
            if not rp or rp.get('endMatches') is not True or rp['hits'] + rp['deaths'] != (s.get('hits') or 0):
                bad.append(r)
    out.append(f'**Own replay of every shipped plan ({n}, all arms):** {n - len(bad)} agree with the model (same end, same hits).')
    for r in bad: out.append(f"- {r['id']} {r['arm']} k={r['k']}: model {shipped(r).get('hits')} h, replay {shipped(r).get('replay')}")
    out.append('')
    return out, m


lines = ['# reask-cuts measure: computed tables', '']
# step 2, level 75
l75 = load('l75.jsonl')
if l75:
    sec, m = section('Level 75, 60 arrival moments (k = extra idle ticks)', l75, lambda c: f'L75 k={c[2]}', 'the 60 moments')
    lines += sec
    lines.append('| k range | off solved | on solved | on+cuts solved |')
    lines.append('|---|---|---|---|')
    for lo, hi in ((0, 24), (25, 59), (0, 59)):
        cs = [a for c, a in m.items() if lo <= c[2] <= hi]
        lines.append(f"| {lo}–{hi} ({len(cs)}) | " + ' | '.join(str(sum(solved(a[x]) for a in cs)) for x in ARMS) + ' |')
    lines.append('')
    lines.append('| k | off | on | on+cuts |')
    lines.append('|---|---|---|---|')
    for c in sorted(m, key=lambda c: c[2]):
        a = m[c]
        lines.append(f'| {c[2]} | ' + ' | '.join(cell(a[x]) for x in ARMS) + ' |')
    lines.append('')

asks = load('asks.jsonl')
if asks:
    route = lambda c: asks_in[c[1]]['route']
    sec, m = section('The 202 game asks', asks, route, 'the 202')
    lines += sec
    # per route table
    per = defaultdict(lambda: Counter())
    for c, a in m.items():
        for x in ARMS:
            if x in a: per[route(c)][x] += solved(a[x])
        per[route(c)]['n'] += 1
    lines.append('| route | asks | off solved | on solved | on+cuts solved |')
    lines.append('|---|---|---|---|---|')
    for rt in sorted(per, key=lambda s: (int(s.split()[0][1:]), s)):
        p = per[rt]
        lines.append(f"| {rt} | {p['n']} | {p['off']} | {p['on']} | {p['cuts']} |")
    lines.append('')
    tot = Counter()
    for c, a in m.items():
        for x in ARMS: tot[x] += solved(a.get(x, {}))
    lines.append(f"Totals solved of {len(m)}: off {tot['off']}, on {tot['on']}, on+cuts {tot['cuts']}.")
    lines.append('')

fix = load('fix.jsonl')
if fix:
    names = {}
    for r in fix: names[r['id']] = r['name']
    sec, m = section('The 114 recorded requests of the earlier measure', fix, lambda c: names.get(c[1], c[1]), 'the 114')
    lines += sec
    earlier = {r['fp']: r for r in (json.loads(l) for l in (HERE.parent / 'earlier' / 'b-neither.jsonl').read_text().splitlines() if l.strip())}
    moved = []
    for c, a in m.items():
        e = earlier.get(c[1]); o = a.get('off')
        if not e or not o: moved.append((c, 'no earlier row' if not e else 'no off row')); continue
        es = e.get('end') == 'solved'
        if es != solved(o): moved.append((c, f"{e.get('end')} → {o['end']}"))
        elif es and (e['shipped']['ticks'] != o['shipped']['ticks'] or (e['shipped'].get('hits') or 0) != (o['shipped'].get('hits') or 0)):
            moved.append((c, f"{e['shipped']['ticks']} t {e['shipped'].get('hits')} h → {o['shipped']['ticks']} t {o['shipped'].get('hits')} h"))
        elif not es and e.get('end') != o['end']: moved.append((c, f"{e.get('end')} → {o['end']}"))
    lines.append(f'**off now against the earlier "neither" (b-neither.jsonl): {len(moved)} of {len(m)} moved.**')
    for c, what in moved: lines.append(f"- {names.get(c[1], c[1])} [{c[1]}]: {what}")
    lines.append('')

print('\n'.join(lines))
