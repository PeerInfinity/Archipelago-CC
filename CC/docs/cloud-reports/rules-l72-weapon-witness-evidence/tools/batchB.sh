#!/bin/bash
# Witness B: L72 from the real arrival (tile 11,1) to r6c17 (Dark Suit) and r9c14 (Dark Suit + each single arm).
cd "$(dirname "$0")/.."
while kill -0 "${WAITPID:-0}" 2>/dev/null; do sleep 20; done
node tools/wl.mjs --play=rows/L72.door --tapes=door.up30,door.up8.right40,door.upright40,door.right14.up20.right20,door.stand60 --repeat=2 2>&1 | grep '^ROW' > rows/L72.door/play.txt
export AVOID_LINKS=1
run() { p=$1; shift; s=$(echo "$*" | sed 's/ --suit=1/+suit/;s/ --boots=[^ ]*//;s/ --fam=[^ ]*//'); [ -f "rows/L72.$p/$s.summary.json" ] && { echo "SKIP $p $s"; return; }
  timeout 3600 python3 tools/armdrive.py 72 $p "$@" 2>&1 | grep '^SUMMARY' | sed "s/^/$p $s /"; }
run r0c11-r6c17 naked --suit=1 --boots=11,1 --fam=g
for h in ghostspear sword1 wandonly shield2; do run r0c11-r9c14 $h --suit=1 --boots=11,1; done
echo BATCH-B-DONE
