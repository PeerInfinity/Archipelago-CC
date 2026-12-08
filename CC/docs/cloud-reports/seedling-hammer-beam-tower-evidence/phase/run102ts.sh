cd /home/user/Archipelago-CC
for kv in $(cat $SCRATCH/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_AXE_TURN_SIDE=1
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  SEEDLING_PHASE_SERIES_PARTIAL=1 node $SCRATCH/tools/phasesweep2.mjs $SCRATCH/cap/reqL102.jsonl $1 $2 > $SCRATCH/sweep/l102ts-on-$1.jsonl 2>&1 &
done; wait
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  node $SCRATCH/tools/phasesweep2.mjs $SCRATCH/cap/reqL102.jsonl $1 $2 > $SCRATCH/sweep/l102ts-off-$1.jsonl 2>&1 &
done; wait
echo SWEEPTS-DONE
