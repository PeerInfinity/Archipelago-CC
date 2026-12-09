# usage: runleg.sh <104|102> <tag> [extra env...] — set A + the leg's switches + PHASE_DODGE_ASK_PER_PREVIEW, 180 phases,
# page ladder 640 -> 2560, NCH chunks (default 2)
S=/tmp/claude-0/s/906214536437/scratchpad
cd /home/user/Archipelago-CC
for kv in $(cat $S/setA.txt | tr ';' ' '); do export "$kv"; done
leg=$1; tag=$2; shift 2
export SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_PARTIAL_DODGE_REPROBE=1
if [ $leg = 104 ]; then export SEEDLING_AXE_PARTIAL_STALL=1; F=$S/cap/reqA.jsonl; else export SEEDLING_AXE_TURN_SIDE=1; F=$S/cap/reqL102.jsonl; fi
for kv in "$@"; do export "$kv"; done
NCH=${NCH:-2}; step=$((180 / NCH)); parts=""
for ((i=0; i<NCH; i++)); do a=$((i*step)); b=$((a+step-1));
  node $S/tools/phasesweep2.mjs $F $a $b > $S/sweep/l$leg-$tag-$a.jsonl 2>$S/sweep/l$leg-$tag-$a.err & parts="$parts $S/sweep/l$leg-$tag-$a.jsonl"
done; wait
cat $parts > $S/sweep/l$leg-$tag.jsonl; echo DONE $leg $tag
