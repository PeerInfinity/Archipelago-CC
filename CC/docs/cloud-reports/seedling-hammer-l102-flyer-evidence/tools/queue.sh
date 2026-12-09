#!/bin/bash
S=/tmp/claude-0/s/331591565529/scratchpad/w
until [ -f $S/sweep/l102-on2.jsonl ]; do sleep 30; done
$S/tools/sweepn.sh l104 off 2 >/dev/null 2>&1 &
$S/tools/sweepn.sh l104 on2 2 SEEDLING_WALL_LANE_LEASH_STALL=1 >/dev/null 2>&1 &
wait; echo done > $S/sweep/l104.done
