#!/bin/bash
# usage: sweep.sh <root> <leg l102|l104> <tag> <shards> [env...] — ps4 over d 0..179 in strided shards; the l102-clock arms
S=$S; root=$1; leg=$2; tag=$3; n=$4; shift 4
for kv in $(cat $S/ev/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_BEAM_WALL_LANE=1
if [ $leg = l104 ]; then export SEEDLING_AXE_PARTIAL_STALL=1; CAP=$S/cap/reqA.jsonl; else export SEEDLING_AXE_TURN_SIDE=1; CAP=$S/cap/reqL102leg.jsonl; fi
for kv in "$@"; do export "$kv"; done
cd $root
for k in $(seq 0 $((n-1))); do ( for d in $(seq $k $n 179); do ROOT=$root node $S/tools/ps4.mjs $CAP $d $d; done > $S/sweep/$leg-$tag-s$k.jsonl 2>/dev/null ) & done; wait
cat $S/sweep/$leg-$tag-s*.jsonl | python3 -c "import sys,json; r=[json.loads(l) for l in sys.stdin]; r.sort(key=lambda x:x['d']); [print(json.dumps(x)) for x in r]" > $S/sweep/$leg-$tag.jsonl; rm $S/sweep/$leg-$tag-s*.jsonl; echo DONE $leg $tag $(wc -l < $S/sweep/$leg-$tag.jsonl)
