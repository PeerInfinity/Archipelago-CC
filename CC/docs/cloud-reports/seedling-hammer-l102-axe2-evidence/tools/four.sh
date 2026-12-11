#!/bin/bash
# usage: four.sh <root> <tag> [env...] — d = 68, 74, 75, 76 (d+90 behaves identically), L102 leg, the l102-clock ON arm
S=$S; root=$1; tag=$2; shift 2
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1 SEEDLING_AXE_TURN_SIDE=1 SEEDLING_WALL_LANE_LEASH_STALL=1 MSG=${MSG:-300}
for kv in "$@"; do export "$kv"; done
cd $root
for d in ${DS:-68 74 75 76}; do ( ROOT=$root node $S/tools/ps4.mjs ${CAP:-$S/cap/reqL102leg.jsonl} $d $d > $S/sweep/four-$tag-$d.jsonl 2>/dev/null ) & done; wait
cat $S/sweep/four-$tag-*.jsonl > $S/sweep/four-$tag.jsonl; rm $S/sweep/four-$tag-*.jsonl
python3 -c "
import json,sys
for l in open('$S/sweep/four-$tag.jsonl'):
  x=json.loads(l); print('$tag', x['d'], x['ok'], x['budget'], x['work'], x.get('hits'), x.get('level'), x.get('why'))"
