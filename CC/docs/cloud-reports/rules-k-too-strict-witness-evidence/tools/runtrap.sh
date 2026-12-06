#!/bin/bash
# runtrap.sh <holds>: the trap-source rows of tools/traprows.txt, booted beside the trap
cd "$(dirname "$0")/.."
for hold in $1; do
  grep -v '^#' tools/traprows.txt | while read L P S B; do
    suit=""; { [ "$S" = DS ] || { [ "$S" = ARMorDSGS ] && [ "$hold" != ghostspear ]; }; } && suit="--suit=1"
    echo "JOB $L $P $hold $suit boot=$B $(date +%T)"
    timeout 3000 python3 tools/armdrive.py "$L" "$P" "$hold" $suit "--boots=$B"
  done
done
