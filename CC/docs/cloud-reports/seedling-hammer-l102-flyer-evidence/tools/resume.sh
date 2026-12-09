#!/bin/bash
S=/tmp/claude-0/s/331591565529/scratchpad/w; cd /home/user/Archipelago-CC
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1 SEEDLING_AXE_TURN_SIDE=1 MSG=400 BIG=10240
for r in "25 44" "79 89" "115 134" "169 179"; do set -- $r; node $S/tools/phasesweep2.mjs $S/cap/reqL102leg.jsonl $1 $2 > $S/sweep/l102-base-r$1.jsonl 2>$S/sweep/l102-base-r$1.err & done; wait; echo DONE > $S/sweep/resume.done
