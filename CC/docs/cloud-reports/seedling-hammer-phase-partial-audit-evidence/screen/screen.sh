#!/bin/bash
# <arm: on|nopre>: the 9 `single` phase-room legs' first captured request, d 0..179 step 10, instrumented tree
S=/tmp/claude-0/s/734357315480/scratchpad
arm=$1
[ $arm = on ] && envf=$S/ev/env-onwba-rp.txt || envf=$S/ev/env-nopre.txt
for kv in $(tr ';' ' ' < $envf); do export "$kv"; done
export ROOT_DIR=$S/wt STEP=10
cd $S/wt
: > $S/phase/screen-$arm.jsonl
while IFS= read -r key; do
  node $S/tools/phase5.mjs $S/req-phase-on.jsonl "$key" 0 179 | sed "s|^{|{\"key\":\"$key\",|" >> $S/phase/screen-$arm.jsonl 2>> $S/phase/screen-$arm.err
done < $S/single-keys.txt
