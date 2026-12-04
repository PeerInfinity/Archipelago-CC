#!/bin/bash
# census arms: the route survey on the chain-room steps, base defaults ± the two switches
cd /home/user/Archipelago-CC
S=/tmp/claude-0/s/220064844471/scratchpad/survey
ONLY=193,196,198,200,201,202,204,232
arm() { tag=$1; shift; ( env "$@" timeout 5400 node scripts/procgen/survey-seedling-route.mjs --through=end --only=$ONLY --out=$S/$tag.json > $S/$tag.log 2>&1; echo "rc $?" >> $S/$tag.log ) ; }
arm off SEEDLING__NONE=1 &
arm pre SEEDLING_PHASE_PARTIAL_PREFIX=1 &
arm rep SEEDLING_PARTIAL_DODGE_REPROBE=1 &
arm both SEEDLING_PHASE_PARTIAL_PREFIX=1 SEEDLING_PARTIAL_DODGE_REPROBE=1 &
wait
echo done > $S/DONE
