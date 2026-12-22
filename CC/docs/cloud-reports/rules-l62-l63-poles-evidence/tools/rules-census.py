#!/usr/bin/env python3
"""Census of two rules.json files: every changed exit, location, region, item and event (old -> new).
Usage: rules-census.py OLD.json NEW.json"""
import json, sys

def load(p):
    r = json.load(open(p))
    reg = r['regions']
    reg = reg.get('1', reg)
    items = r['items']; items = items.get('1', items)
    pool = r.get('itempool_counts', {}); pool = pool.get('1', pool)
    return reg, items, pool

def j(x):
    return json.dumps(x, sort_keys=True)

a, ai, ap = load(sys.argv[1]); b, bi, bp = load(sys.argv[2])
n = 0
for rn in sorted(set(a) | set(b)):
    if rn not in a or rn not in b:
        print(f'REGION {"added" if rn in b else "removed"}: {rn}'); n += 1; continue
    ea = {e['name']: e for e in a[rn].get('exits', [])}; eb = {e['name']: e for e in b[rn].get('exits', [])}
    for en in sorted(set(ea) | set(eb)):
        x, y = ea.get(en), eb.get(en)
        if j(x) != j(y):
            n += 1
            print(f'EXIT {en}\n  old {j(x and x.get("access_rule"))}\n  new {j(y and y.get("access_rule"))}')
    la = {l['name']: l for l in a[rn].get('locations', [])}; lb = {l['name']: l for l in b[rn].get('locations', [])}
    for ln in sorted(set(la) | set(lb)):
        x, y = la.get(ln), lb.get(ln)
        if j(x) != j(y):
            n += 1
            print(f'LOCATION {rn} :: {ln}\n  old {j(x)}\n  new {j(y)}')
for it in sorted(set(ai) | set(bi)):
    if j(ai.get(it)) != j(bi.get(it)) or ap.get(it) != bp.get(it):
        n += 1
        print(f'ITEM {it}: old {j(ai.get(it))} pool {ap.get(it)}\n  new {j(bi.get(it))} pool {bp.get(it)}')
print(f'== {n} change(s)')
