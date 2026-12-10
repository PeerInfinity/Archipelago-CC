#!/bin/bash
# usage: one.sh <root> <leg> <d0> <d1> [env...]
root=$1; leg=$2; d0=$3; d1=$4; shift 4
cd /home/user/Archipelago-CC
for kv in $(cat /tmp/claude-0/s/953312001866/scratchpad/w/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1
if [ $leg = l104 ]; then export SEEDLING_AXE_PARTIAL_STALL=1; CAP=/tmp/claude-0/s/953312001866/scratchpad/w/cap/reqA.jsonl; else export SEEDLING_AXE_TURN_SIDE=1; CAP=/tmp/claude-0/s/953312001866/scratchpad/w/cap/reqL102leg.jsonl; fi
for kv in "$@"; do export "$kv"; done
ROOT=$root node /tmp/claude-0/s/953312001866/scratchpad/w/tools/ps4.mjs $CAP $d0 $d1
