#!/usr/bin/env python3
"""pick up to N diverse tape names from a stabline/armline output dir: one per (kill spots, wait, duel) key, the a0 auto-arm first.
python3 tools/pick.py <dir> [N] [--exclude-played]"""
import os, re, sys
d = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else 12
names = sorted(f[:-10] for f in os.listdir(d) if f.endswith('.tape.json'))
if '--exclude-played' in sys.argv: names = [x for x in names if not os.path.exists(f'{d}/{x}.game1.json')]
names.sort(key=lambda x: ('.a12.' in x, x))
seen, out = set(), []
for x in names:
    k = re.sub(r'\.a\d+\.\d+', '', x)
    k2 = re.sub(r'\.W\d+', '', k)
    if k in seen: continue
    seen.add(k); out.append(x)
# round-robin over the spot key so the first N cover the most spots
by = {}
for x in out: by.setdefault(re.sub(r'\.(a\d+\.\d+|W\d+|g\d+|D\d+al|D\d+)', '', x), []).append(x)
pick = []
while len(pick) < n and any(by.values()):
    for k in list(by):
        if by[k] and len(pick) < n: pick.append(by[k].pop(0))
print(','.join(pick))
