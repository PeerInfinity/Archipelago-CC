#!/usr/bin/env python3
"""rules-k-too-strict-witness: one line per witnessed direction from rows/*/naked*/summary.json (+ the L72 retape replay).
python3 tools/verdicts.py > summary/verdicts.txt"""
import json, glob, os, collections
for f in sorted(glob.glob('rows/*/*/summary.json')):
    s = json.load(open(f)); per = collections.defaultdict(list)
    for g in s['game']: per[g['tape']].append(g)
    yes = [t for t, gs in per.items() if len(gs) >= 2 and all(g['verdict'] == 'GAME YES' for g in gs)]
    if yes:
        t = yes[0]; gs = per[t]
        print(f"L{s['level']} {s['pair']:14} {s['hold']:10} GAME YES  {len(yes)} line(s) x 2 pages, e.g. {t} ticks {gs[0]['tick_count']} hits 0 contact 0 | model {s['model']['clean']}/{s['model']['tried']}")
    else:
        fc = [(g['firstContact'] or {}).get('t') for g in s['game']]
        n = sum(1 for g in s['game'] if g.get('contactTicks'))
        print(f"L{s['level']} {s['pair']:14} {s['hold']:10} {'GAME NO' if n >= 4 else 'UNWITNESSED'}   {n}/{len(s['game'])} lines with contact, first contact t{fc} | model {s['model']['clean'] if s['model'] else '-'}/{s['model']['tried'] if s['model'] else '-'} {s['model']['byOutcome'] if s['model'] else ''}")
for d in glob.glob('rows/*/retape'):
    rows = [json.loads(l[4:]) for l in open(f'{d}/play.log') if l.startswith('ROW ')]
    ok = collections.Counter(r['tape'] for r in rows if r['verdict'] == 'GAME YES')
    print(f"{d}: retaped no-Wand lines (rules-k-wand-rows-witness ctl), GAME YES on 2 pages: {sum(1 for v in ok.values() if v >= 2)} lines, ticks {sorted({r['tick_count'] for r in rows})}")
