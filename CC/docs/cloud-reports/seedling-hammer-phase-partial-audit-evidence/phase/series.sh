#!/bin/bash
# <leg: l102|l104>: the brief's env, d 0..179 step 10, every driven PHASE partial (own AND series) with its drive's hits
S=/tmp/claude-0/s/734357315480/scratchpad
leg=$1
[ $leg = l102 ] && key='level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64' || key='level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144'
for kv in $(tr ';' ' ' < $S/ev/env-onwba-rp.txt); do export "$kv"; done
export ROOT_DIR=$S/wt STEP=10
cd $S/wt
node $S/tools/phase6.mjs $S/ev/req-rp.jsonl "$key" 0 179 > $S/phase/series-$leg.jsonl 2> $S/phase/series-$leg.err
