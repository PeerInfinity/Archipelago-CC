cd /home/user/Archipelago-CC
for kv in $(cat $SCRATCH/ev/setA.txt | tr ';' ' '); do export "$kv"; done
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  SEEDLING_PHASE_SERIES_PARTIAL=1 BIG=10240 node $SCRATCH/tools/phasesweep2.mjs $SCRATCH/cap/reqL102.jsonl $1 $2 > $SCRATCH/sweep/l102-on-$1.jsonl 2>$SCRATCH/sweep/l102-on-$1.err &
done; wait
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  node $SCRATCH/tools/phasesweep2.mjs $SCRATCH/cap/reqL102.jsonl $1 $2 > $SCRATCH/sweep/l102-off-$1.jsonl 2>$SCRATCH/sweep/l102-off-$1.err &
done; wait
echo SWEEP102-DONE
