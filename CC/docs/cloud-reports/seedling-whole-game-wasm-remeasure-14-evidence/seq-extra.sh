#!/bin/bash
# remeasure-14 extra arms: no capture-ON ALL+ run passed L40 in the main sequence, so A5 (and A6 only if A5 stops before 38) capture ON.
S=/home/user/rm14
E=$(dirname "$(readlink -f "$0")")
ALLP=$(bash $E/seq.sh print | sed -n 's/^ALLP=//p')
bash $E/run-arm.sh A5 --solver-env="$ALLP" --capture-requests=$S/cap/A5.jsonl
if ! grep -a "\[arm A5\] rc" $S/logs/seq.log | grep -aq " 3[89]/48\| 4[0-9]/48"; then
  bash $E/run-arm.sh A6 --solver-env="$ALLP" --capture-requests=$S/cap/A6.jsonl
fi
echo "[seq-extra] done $(date -u +%FT%TZ)" >> $S/logs/seq.log
