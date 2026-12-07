cd /tmp/claude-0/s/908718170335/scratchpad
for kv in $(cat setA.txt | tr ';' ' '); do export "$kv"; done
mkdir -p phase
for mode in on off; do
  for r in "0 44" "45 89" "90 134" "135 179"; do
    set -- $r
    if [ $mode = on ]; then SEEDLING_AXE_PARTIAL_STALL=1 node tools/phasesweep.mjs req-A.jsonl $1 $2 > phase/$mode-$1.jsonl 2>phase/$mode-$1.err & else node tools/phasesweep.mjs req-A.jsonl $1 $2 > phase/$mode-$1.jsonl 2>phase/$mode-$1.err & fi
  done
  wait
done
echo PHASE-DONE
