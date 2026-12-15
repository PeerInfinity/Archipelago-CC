#!/usr/bin/env python3
"""Step 2: the L63 table from the scan rows (cell.mjs output). usage: analyze-l63.py <step2.jsonl> [kmax=71]

DIR (the planner's 2026-12-15 definition, emulated from PAGE cells; an ask at k+d IS the PAGE cell k+d: the same
perTick, the same re-derived live):
  - acts only when the kept answer is a refusal with NO deadline (rule 1);
  - offsets +8/+16/+24/+32, hitless plans only; offsets at/after the first idle hit never asked (rule 3);
  - cap: last offset = 39 - e, e = ticks since the later of the boot and the last plan tick (rule 2).
    case U (main): the k ticks were UNHELD room time since the boot -> e = k.
    case P: the k ticks were a plan's own ticks (the plan ended at the ask) -> e = 0.
  - DIR-loose (a counterfactual, NOT the definition): rule 1 widened to any non-solve (a budget cut too).
P2 at page caps / uncapped: read from the cell's own P2 arm (p2 flow / big row).
"""
import json, sys
from collections import defaultdict

rows = defaultdict(dict)
for l in open(sys.argv[1]):
    r = json.loads(l)
    if 'error' in r:
        print('ERROR row', r['k'], r['mode'], r['error'][:200], file=sys.stderr); continue
    rows[r['k']][r['mode']] = r
KMAX = int(sys.argv[2]) if len(sys.argv) > 2 else 71

def v(s):
    if s is None: return '—'
    if s['ok']: return f"{s['ticks']} t {s['hits']}h" + (f" (wait {s['wait']})" if s.get('wait') else '')
    return '✗ cut' if s.get('deadline') or s.get('cut') else '✗ ref'

def idle_stop(k):
    r = rows.get(k, {}).get('idle')
    return r['idleStop']['k'] if r and r.get('idleStop') else None

def dir_cell(k, mode, e, loose=False):
    """DIR after PAGE at k (mode page|pagep1). Returns (text, shipped_d, rework)."""
    base = rows.get(k, {}).get(mode)
    if not base: return ('n/a', None, 0)
    f = base['page']
    if f['ok']: return ('—', None, 0)
    room_refusal = f['kind'] == 'refusal' and not f.get('deadline')
    if not room_refusal and not loose: return ('not asked (budget cut, rule 1)', None, 0)
    stop = idle_stop(k)
    tries, work = [], 0
    for d in (8, 16, 24, 32):
        if d > 39 - e: tries.append(f'+{d} cap'); break
        if stop is not None and d >= stop: tries.append(f'+{d} idle-hit'); break
        c = rows.get(k + d, {}).get(mode)
        if not c: tries.append(f'+{d} ?'); break
        p = c['page']; work += p['work'] or 0
        if p['ok'] and (p['hits'] or 0) == 0:
            return (f"+{d} → {p['ticks']} t 0h", d, work)
        tries.append(f"+{d} {v(p)}")
    return (' / '.join(tries) or 'no offset allowed', None, work)

def p2s(cell, key):
    if not cell: return '—'
    s = cell[key]
    rowp = None
    if key == 'p2' and 'attempts' in s:
        fired = [a['p2'] for a in s['attempts'] if a.get('p2') and a['p2'].get('fired')]
        gates = [a['p2']['gate'] for a in s['attempts'] if a.get('p2') and not a['p2'].get('fired')]
        rowp = fired[-1] if fired else None
        if not fired: return f"{v(s)} [P2 not fired: {'; '.join(sorted(set(gates)))}]" if not s['ok'] else v(s)
    else:
        rowp = s.get('row')
        if not rowp or not rowp.get('fired'): return v(s)
    rp = s.get('replay')
    extra = f", P2 +{rowp['work']} u, {len(rowp['tries'])} tries" + (f", {rowp['ms']/1000:.0f} s" if rowp.get('ms') else '')
    if rp: extra += f"; replay {rp['ticks']} t {rp['hits']}h {rp['deaths']}d L{rp['from']}→L{rp['endLevel']} rows {'=' if rp['rowsMatch'] else '≠'}"
    return v(s) + extra

hdr = ['k', 'PAGE', 'DIR (U: k unheld)', 'DIR (P: k were plan ticks)', 'P2 @ page caps', 'uncapped (one ask)', 'P2 uncapped',
       'PAGE P1', 'DIR P1 (U)', 'P2 @ page P1']
print('| ' + ' | '.join(hdr) + ' |'); print('|' + '---|' * len(hdr))
for k in range(0, KMAX + 1):
    c = rows.get(k, {})
    pg, pp, bg = c.get('page'), c.get('pagep1'), c.get('big')
    out = [str(k), v(pg['page']) + (f" ({pg['page']['work']} u)" if pg else '') if pg else '—',
           dir_cell(k, 'page', k)[0], dir_cell(k, 'page', 0)[0], p2s(pg, 'p2'),
           (v(bg['base']) + f" ({bg['base']['work']} u)") if bg else '—', p2s(bg, 'p2'),
           v(pp['page']) if pp else '—', dir_cell(k, 'pagep1', k)[0], p2s(pp, 'p2')]
    print('| ' + ' | '.join(out) + ' |')

print('\nDIR-loose (counterfactual: rule 1 widened to a budget-cut ending), case U / case P, P1 OFF:')
for k in range(0, KMAX + 1):
    if rows.get(k, {}).get('page') and not rows[k]['page']['page']['ok']:
        print(f"  k={k}: U {dir_cell(k, 'page', k, True)[0]} | P {dir_cell(k, 'page', 0, True)[0]}")

# stride table from the full-pass-only rows (what each P2 try asks), for the uncapped refusing band
full = {k: rows[k]['full']['full'] for k in rows if 'full' in rows[k]}
print('\nP2 stride, derived from full-pass rows (first hitless k+j, j a multiple of s, j < 72; cost = the tries\' units):')
band = [k for k in range(0, KMAX + 1) if rows.get(k, {}).get('big') and not rows[k]['big']['base']['ok']]
print('uncapped refusing band:', band)
for s in (1, 2, 3, 4, 6, 8, 9, 12, 18, 24, 36):
    res = []
    for k in band:
        cost, got = 0, None
        stop = idle_stop(k)
        for j in range(s, 72, s):
            if stop is not None and j >= stop: break
            f = full.get(k + j)
            if f is None: got = '?'; break
            cost += f['work'] or 0
            if f['ok'] and (f['hits'] or 0) == 0: got = j; break
        res.append(f"{k}:{'+'+str(got) if isinstance(got, int) else got or '✗'}/{cost}u")
    print(f"  s={s:2d}: " + '  '.join(res))
