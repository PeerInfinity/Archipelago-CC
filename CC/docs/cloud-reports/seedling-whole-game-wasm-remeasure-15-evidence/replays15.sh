#!/bin/bash
# remeasure-15 replays (node), after every arm, 4 processes at a time (xargs -P 4): per job, replay-seedling-solve-request.mjs
# --n=3 --live (rp) or replay-counts.mjs (rc), under A (ALL+ ; NEW), P (ALL+), D (no SEEDLING_* = base defaults at 2506a1fd9b).
cd /home/user/Archipelago-CC
S=/home/user/rm15; C=$S/cap; O=$S/replay; mkdir -p $O
EV=$(dirname "$(readlink -f "$0")")
export A=$(bash $EV/seq.sh print | sed -n 's/^A=//p' | tr ';' ' ')
export P=$(bash $EV/seq.sh print | sed -n 's/^P=//p' | tr ';' ' ')
export D="SEEDLING__NONE=1" C O EV
job() { # kind envname arm id i
  local k=$1 en=$2 arm=$3 id=$4 i=$5 envs; envs=${!en}; local tag=$arm-$id-$i-$en
  if [ $k = rp ]; then env $envs timeout 3000 node scripts/procgen/replay-seedling-solve-request.mjs --requests=$C/$arm.jsonl --id=$id --i=$i --n=3 --live > $O/$tag.txt 2>&1
  else env $envs timeout 3000 node $EV/replay-counts.mjs $C/$arm.jsonl $id $i > $O/counts-$tag.txt 2>&1; fi
  echo "[replay] $k $tag rc=$? $(date -u +%T)"
}
export -f job
{
for spec in "A1 40 2 A" "S1 40 2 A" "A1 40 1 A" "A1 39 4 A" "S1 39 4 A" "P1 39 4 P" "P1 39 4 A" "A1 40 0 A" "A1 40 0 P" \
            "A1 39 5 A" "A1 39 6 A" "L1 32 12 A" "A1 32 11 A" "A1 18 8 A" "A1 24 12 A" "A1 38 2 A" "S1 26 8 A" "A1 39 3 A" "A1 38 13 A"; do
  set -- $spec; echo "rp $4 $1 $2 $3"; echo "rp D $1 $2 $3"; echo "rc $4 $1 $2 $3"; echo "rc D $1 $2 $3"
done
for spec in "P1 39 4 P" "A1 40 0 P"; do set -- $spec; echo "rc A $1 $2 $3"; done
} | awk '!seen[$0]++' | xargs -P 4 -L 1 bash -c 'job "$@"' _
echo "[replays] done $(date -u +%FT%TZ)"
