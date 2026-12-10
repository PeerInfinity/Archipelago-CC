#!/bin/bash
# Witness A: every L73 direction a Ghost-Spear-only (no suit) holding satisfies, three holdings each.
cd "$(dirname "$0")/.."
PAIRS="r0c4-r1c6 r1c6-r0c4 r0c4-r2c3 r2c3-r0c4 r0c4-r2c5 r2c5-r0c4 r0c4-r4c4 r4c4-r0c4 r1c6-r2c5 r2c5-r1c6 r2c3-r2c5 r2c5-r2c3 r2c3-r4c4 r4c4-r2c3 r2c5-r4c4 r4c4-r2c5 r3c7-r4c4 r4c4-r3c7 r3c7-r5c7 r5c7-r3c7 r4c4-r5c7 r5c7-r4c4 r5c7-r8c2 r8c2-r5c7"
for p in $PAIRS; do
  for h in "ghostspear" "ghostspear --suit=1" "sword1"; do
    s=$(echo $h | sed 's/ --suit=1/+suit/')
    [ -f "rows/L73.$p/$s.summary.json" ] && { echo "SKIP $p $s"; continue; }
    timeout 2400 python3 tools/armdrive.py 73 $p $h 2>&1 | grep '^SUMMARY' | sed "s/^/$p $s /"
  done
done
echo BATCH-A-DONE
