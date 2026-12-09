#!/bin/bash
# usage: sweep.sh <leg: l104|l102> <tag> [extra env assignments...]
S=/tmp/claude-0/s/331591565529/scratchpad/w
cd /home/user/Archipelago-CC
leg=$1; tag=$2; shift 2
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1
if [ $leg = l104 ]; then export SEEDLING_AXE_PARTIAL_STALL=1; CAP=$S/cap/reqA.jsonl; else export SEEDLING_AXE_TURN_SIDE=1; CAP=$S/cap/reqL102leg.jsonl; fi
for kv in "$@"; do export "$kv"; done
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  node $S/tools/${SWEEPER:-phasesweep2.mjs} $CAP $1 $2 > $S/sweep/$leg-$tag-$1.jsonl 2>$S/sweep/$leg-$tag-$1.err &
done; wait
cat $S/sweep/$leg-$tag-{0,45,90,135}.jsonl > $S/sweep/$leg-$tag.jsonl
echo DONE $leg $tag
