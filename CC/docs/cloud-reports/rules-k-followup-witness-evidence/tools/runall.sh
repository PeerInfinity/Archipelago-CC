#!/bin/bash
# runall.sh <holds> <dir: fwd|rev> : every row of tools/rows.txt x each hold; suit only where the shape asks it
# (DS: always; ARMorDSGS: unless the hold is ghostspear; ARM: never)
cd "$(dirname "$0")/.."
for hold in $1; do
  grep -v '^#' tools/rows.txt | while read L P S; do
    [ "$2" = rev ] && P="$(echo "$P" | awk -F- '{print $2"-"$1}')"
    suit=""; { [ "$S" = DS ] || { [ "$S" = ARMorDSGS ] && [ "$hold" != ghostspear ]; }; } && suit="--suit=1"
    echo "JOB $L $P $hold $suit $(date +%T)"
    timeout 3000 python3 tools/armdrive.py "$L" "$P" "$hold" $suit
  done
done
