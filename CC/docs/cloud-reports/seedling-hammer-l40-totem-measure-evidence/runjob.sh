#!/bin/bash
# runjob.sh <arm on|off> <scan> <kFrom> <kTo>
cd /home/user/Archipelago-CC
if [ "$1" = off ]; then export SEEDLING_WALK_BLADE_ARM=0 SEEDLING_WALK_BLADE_ARM_VERB_HOLD=0; fi
node /tmp/claude-0/s/076409250051/scripts/scan.mjs /home/user/Archipelago-CC /tmp/claude-0/s/076409250051/scratchpad/l40-inputs.json "$2" "$3" "$4" > "/tmp/claude-0/s/076409250051/scan/$2-$1-$3-$4.jsonl" 2> "/tmp/claude-0/s/076409250051/scan/$2-$1-$3-$4.err"
