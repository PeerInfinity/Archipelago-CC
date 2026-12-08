cd /home/user/Archipelago-CC
for kv in $(cat $SCRATCH/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_AXE_PARTIAL_STALL=1
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  SEEDLING_PHASE_SERIES_PARTIAL=1 BIG=10240 node $SCRATCH/tools/phasesweep2.mjs $SCRATCH/cap/reqA.jsonl $1 $2 > $SCRATCH/sweep/l104-on-$1.jsonl 2>$SCRATCH/sweep/l104-on-$1.err &
done; wait
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  node $SCRATCH/tools/phasesweep2.mjs $SCRATCH/cap/reqA.jsonl $1 $2 > $SCRATCH/sweep/l104-off-$1.jsonl 2>$SCRATCH/sweep/l104-off-$1.err &
done; wait
echo SWEEP-DONE
