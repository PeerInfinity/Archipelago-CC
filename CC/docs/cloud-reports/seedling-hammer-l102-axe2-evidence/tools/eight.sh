#!/bin/bash
# usage: eight.sh <root> <tag> [env...] — the 8 residue phases, L102 leg, the l102-clock ON arm, MSG on
S=$S; root=$1; tag=$2; shift 2
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1 SEEDLING_AXE_TURN_SIDE=1 SEEDLING_WALL_LANE_LEASH_STALL=1 MSG=600
for kv in "$@"; do export "$kv"; done
cd $root
for g in "68 74" "75 76" "158 164" "165 166"; do set -- $g; ( for d in $1 $2; do ROOT=$root node $S/tools/ps4.mjs $S/cap/reqL102leg.jsonl $d $d; done > $S/sweep/eight-$tag-$1.jsonl 2>/dev/null ) & done; wait
cat $S/sweep/eight-$tag-*.jsonl | sort -t: -k2 -n > $S/sweep/eight-$tag.jsonl; rm $S/sweep/eight-$tag-*.jsonl; echo DONE
