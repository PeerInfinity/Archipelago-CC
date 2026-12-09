#!/bin/bash
# one sweep: <tree: base|head> <arm: on|off> <leg: l102|l104>
S=/tmp/claude-0/s/567385903836/scratchpad
tree=$1; arm=$2; leg=$3
[ $tree = base ] && export ROOT_DIR=$S/base || export ROOT_DIR=/home/user/Archipelago-CC
[ $arm = on ] && envf=$S/ev/env-onwba-rp.txt || envf=$S/ev/env-rp-noaxp.txt
[ $leg = l102 ] && key='level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64' || key='level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144'
for kv in $(tr ';' ' ' < $envf); do export "$kv"; done
cd $ROOT_DIR
node $S/tools/phase2.mjs $S/ev/req-rp.jsonl "$key" 0 179 > $S/phase/$leg-$arm-$tree.jsonl 2> $S/phase/$leg-$arm-$tree.err
