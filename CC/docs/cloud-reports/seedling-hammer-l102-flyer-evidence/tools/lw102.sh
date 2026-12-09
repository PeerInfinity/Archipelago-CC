#!/bin/bash
# usage: lw102.sh <tag> <shards> [env...] — lw102.mjs over d 0..179
S=/tmp/claude-0/s/331591565529/scratchpad/w; cd /home/user/Archipelago-CC
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1 SEEDLING_AXE_TURN_SIDE=1 CAP=$S/cap/reqL102leg.jsonl REQ=1
tag=$1; n=$2; shift 2; for kv in "$@"; do export "$kv"; done
for k in $(seq 0 $((n-1))); do ( for d in $(seq $k $n 179); do D=$d node $S/tools/lw102.mjs 2>/dev/null; done > $S/lw/sw-$tag-$k.jsonl ) & done; wait
cat $S/lw/sw-$tag-*.jsonl | python3 -c "import sys,json; r=[json.loads(l) for l in sys.stdin]; r.sort(key=lambda x:x['D']); [print(json.dumps(x)) for x in r]" > $S/lw/sw-$tag.jsonl; echo DONE $tag
