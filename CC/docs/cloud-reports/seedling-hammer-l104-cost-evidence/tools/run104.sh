# usage: run104.sh <tag> [extra env assignments...]  — set A + AXE_PARTIAL_STALL + PHASE_SERIES_PARTIAL, 180 phases, page ladder 640/2560
S=/tmp/claude-0/s/319390332591/scratchpad
cd /home/user/Archipelago-CC
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_AXE_PARTIAL_STALL=1 SEEDLING_PHASE_SERIES_PARTIAL=1
tag=$1; shift; for kv in "$@"; do export "$kv"; done
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  node $S/tools/phasesweep2.mjs $S/cap/reqA.jsonl $1 $2 > $S/sweep/l104-$tag-$1.jsonl 2>$S/sweep/l104-$tag-$1.err &
done; wait
cat $S/sweep/l104-$tag-{0,45,90,135}.jsonl > $S/sweep/l104-$tag.jsonl; echo DONE $tag
