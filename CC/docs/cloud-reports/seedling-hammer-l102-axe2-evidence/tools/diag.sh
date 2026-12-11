#!/bin/bash
# usage: diag.sh <root> <d> [env...]  — diag.mjs on the L102 leg under the l102-clock arm minus the leash switch (= the disarmed ladder)
S=$S; root=$1; d=$2; shift 2
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1 SEEDLING_AXE_TURN_SIDE=1
for kv in "$@"; do export "$kv"; done
cd $root; ROOT=$root node $S/tools/diag.mjs ${CAP:-$S/cap/reqL102leg.jsonl} $d
