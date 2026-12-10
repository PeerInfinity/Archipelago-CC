#!/bin/bash
# one instrumented sweep (the scratch worktree with the AUDIT-TEMP instrument): <arm: on|nopre> <leg: l102|l104>
S=/tmp/claude-0/s/734357315480/scratchpad
arm=$1; leg=$2
[ $arm = on ] && envf=$S/ev/env-onwba-rp.txt || envf=$S/ev/env-nopre.txt
[ $leg = l102 ] && key='level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64' || key='level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144'
for kv in $(tr ';' ' ' < $envf); do export "$kv"; done
export ROOT_DIR=$S/wt
cd $S/wt
node $S/tools/phase4.mjs ${REQ:-$S/ev/req-rp.jsonl} "$key" ${D0:-0} ${D1:-179} > $S/phase/$leg-$arm${SUF:-}.jsonl 2> $S/phase/$leg-$arm${SUF:-}.err
