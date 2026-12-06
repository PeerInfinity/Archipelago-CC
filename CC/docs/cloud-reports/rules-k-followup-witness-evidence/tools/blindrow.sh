#!/bin/bash
# blindrow.sh <level> <pair> <sfx> [armline extras: --suit=1 --boots=.. --pullstop=1]: the WAND on a level the model cannot
# shoot in: naked model lanes (family g, all written) -> blind.mjs (1-2 aimed Wand bursts) -> every line once on the GAME
# -> each GAME YES on a 2nd fresh page. Verdict in rows/L<l>.<pair>/wandonly-blind<sfx>.summary.json.
cd "$(dirname "$0")/.."
L=$1; P=$2; SFX=$3; shift 3
D=rows/L$L.$P; B=$D/naked-base$SFX; W=$D/wandonly-blind$SFX
SUIT=""; for a in "$@"; do [ "$a" = --suit=1 ] && SUIT=--suit=1; done
mkdir -p "$B" "$W"
WAND_CHASER_HIT=1 node --import ./tools/wand-hit-register.mjs tools/armline.mjs --level=$L --pair=$P --hold=naked --fam=g --write=all --out=$B "$@" > $B.log 2>&1
node tools/blind.mjs --level=$L --pair=$P --base=$B --out=$W --two=1 --bases=4 $SUIT > $W.log 2>&1
node tools/wl.mjs --play=$W --tapes=ALL --repeat=1 --par=4 > $W/play.log 2>&1
python3 - "$W" <<'PY'
import json, subprocess, sys, collections
W = sys.argv[1]
rows = [json.loads(l[4:]) for l in open(f'{W}/play.log') if l.startswith('ROW ')]
yes1 = [r['tape'] for r in rows if r.get('verdict') == 'GAME YES']
if yes1:
    p = subprocess.run(['node', 'tools/wl.mjs', f'--play={W}', f"--tapes={','.join(yes1[:6])}", '--repeat=1', '--par=3', '--rep-base=1'], capture_output=True, text=True)
    open(f'{W}/play2.log', 'w').write(p.stdout + p.stderr)
    rows2 = [json.loads(l[4:]) for l in p.stdout.splitlines() if l.startswith('ROW ')]
else: rows2 = []
yes = [r['tape'] for r in rows2 if r.get('verdict') == 'GAME YES']
contact = [r['tape'] for r in rows if (r.get('contactTicks') or 0) > 0 or (r.get('maxHits') or 0) > 0]
s = {'dir': W, 'lines': len(rows), 'errors': sum(1 for r in rows if r.get('error')), 'yes1': len(yes1), 'yes': yes, 'contactLines': len(contact),
     'verdict': 'GAME YES' if yes else ('GAME NO' if len(contact) >= 4 else 'UNWITNESSED')}
json.dump(s, open(f'{W}.summary.json', 'w'), indent=1)
print('BLIND-SUMMARY', json.dumps({k: (v[:2] if k == 'yes' else v) for k, v in s.items()}))
PY
