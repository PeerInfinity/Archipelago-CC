#!/bin/bash
# <arm: on|nopre>: every captured request of the phase-room page sweep, solved as captured in the instrumented tree
S=/tmp/claude-0/s/734357315480/scratchpad
arm=$1
[ $arm = on ] && envf=$S/ev/env-onwba-rp.txt || envf=$S/ev/env-nopre.txt
for kv in $(tr ';' ' ' < $envf); do export "$kv"; done
export ROOT_DIR=$S/wt
cd $S/wt
node $S/tools/legreplay.mjs $S/req-phase-on.jsonl > $S/legs/legs-$arm.jsonl 2> $S/legs/legs-$arm.err
