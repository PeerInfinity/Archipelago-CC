#!/bin/bash
# usage: arm.sh <tag> "<d list>" [env...] — armemu.mjs (REST=1) per d; summary line per d
S=/tmp/claude-0/s/331591565529/scratchpad/w; cd /home/user/Archipelago-CC
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1 SEEDLING_AXE_TURN_SIDE=1 CAP=$S/cap/reqL102leg.jsonl REST=1
tag=$1; ds=$2; shift 2; for kv in "$@"; do export "$kv"; done
for d in $ds; do D=$d node $S/tools/armemu.mjs 2>/dev/null > $S/lw/arm-$tag-$d.txt; echo "d=$d clean=$(grep -a -c 'CLEANCUT\|REST' $S/lw/arm-$tag-$d.txt) first=$(grep -a -m1 SOLVED $S/lw/arm-$tag-$d.txt | cut -d: -f1) flyer=$(grep -a -c 'HIT flyer' $S/lw/arm-$tag-$d.txt)"; done > $S/lw/arm-$tag.sum
echo DONE
