# usage: run102.sh <tag> [extra env...] — set A + AXE_TURN_SIDE + PHASE_SERIES_PARTIAL, L102 leg, 180 phases, page ladder
S=/tmp/claude-0/s/319390332591/scratchpad
cd /home/user/Archipelago-CC
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_AXE_TURN_SIDE=1 SEEDLING_PHASE_SERIES_PARTIAL=1
tag=$1; shift; for kv in "$@"; do export "$kv"; done
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  node $S/tools/phasesweep2.mjs $S/cap/reqL102.jsonl $1 $2 > $S/sweep/l102-$tag-$1.jsonl 2>$S/sweep/l102-$tag-$1.err &
done; wait
cat $S/sweep/l102-$tag-{0,45,90,135}.jsonl > $S/sweep/l102-$tag.jsonl; echo DONE $tag
