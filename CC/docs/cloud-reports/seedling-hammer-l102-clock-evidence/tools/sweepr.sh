#!/bin/bash
# usage: sweepn.sh <leg> <tag> <shards> [env...]  — phasesweep3 over 0..179 in n strided shards (no BIG)
S=/tmp/claude-0/s/953312001866/scratchpad/w; cd /home/user/Archipelago-CC
leg=$1; tag=$2; n=$3; shift 3
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1
if [ $leg = l104 ]; then export SEEDLING_AXE_PARTIAL_STALL=1; CAP=$S/cap/reqA.jsonl; else export SEEDLING_AXE_TURN_SIDE=1; CAP=$S/cap/reqL102leg.jsonl; fi
for kv in "$@"; do export "$kv"; done
for k in $(seq 0 $((n-1))); do ( for d in $(seq $k $n 179); do ROOT=${ROOT:-/home/user/Archipelago-CC} node $S/tools/ps4.mjs $CAP $d $d; done > $S/sweep/$leg-$tag-s$k.jsonl 2>/dev/null ) & done; wait
cat $S/sweep/$leg-$tag-s*.jsonl | python3 -c "import sys,json; r=[json.loads(l) for l in sys.stdin]; r.sort(key=lambda x:x['d']); [print(json.dumps(x)) for x in r]" > $S/sweep/$leg-$tag.jsonl; echo DONE $leg $tag
