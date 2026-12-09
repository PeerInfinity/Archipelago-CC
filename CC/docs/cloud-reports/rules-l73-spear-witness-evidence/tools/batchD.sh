#!/bin/bash
# L73 r0c4->r4c4's And(Dark Suit, ARM) arm: its crossing leaves r0c4 only through the door tile (4,0). Witness it with
# arms that cannot break the rock at (4,3) (Wand, Shield x2), Dark Suit held, lanes kept off the door (AVOID_LINKS=1).
cd "$(dirname "$0")/.."
while kill -0 "${WAITPID:-0}" 2>/dev/null; do sleep 20; done
export AVOID_LINKS=1
for h in wandonly shield2; do
  [ -f "rows/L73.r0c4-r4c4/$h+suit.summary.json" ] && continue
  timeout 3600 python3 tools/armdrive.py 73 r0c4-r4c4 $h --suit=1 2>&1 | grep '^SUMMARY' | sed "s/^/r0c4-r4c4 $h+suit /"
done
echo BATCH-D-DONE
