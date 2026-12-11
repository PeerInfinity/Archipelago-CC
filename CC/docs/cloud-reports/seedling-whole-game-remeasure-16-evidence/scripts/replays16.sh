#!/bin/bash
# remeasure-16 replays (node), after every arm, 4 processes at a time: replay-seedling-solve-request.mjs --n=3 --live (rp)
# or replay-counts.mjs (rc), under D (no SEEDLING_* = base defaults at 5b62294334), C (PPP=0;WBA=0) and K (probe: D + KILLLOCK_PINNED_SPEAR=1).
cd /home/user/Archipelago-CC
S=/home/user/rm16; O=$S/replay; mkdir -p $O
export D="SEEDLING__NONE=1" C="SEEDLING_PHASE_PARTIAL_PREFIX=0 SEEDLING_WALK_BLADE_ARM=0" K="SEEDLING_KILLLOCK_PINNED_SPEAR=1" S O
job() { # kind envname arm id i
  local k=$1 en=$2 arm=$3 id=$4 i=$5 envs; envs=${!en}; local tag=$arm-$id-$i-$en f=$S/sub/$arm.sel.jsonl
  if [ $k = rp ]; then env $envs timeout 3000 node scripts/procgen/replay-seedling-solve-request.mjs --requests=$f --id=$id --i=$i --n=3 --live > $O/$tag.txt 2>&1
  else env $envs FULLMSG=1 timeout 3000 node $S/replay-counts.mjs $f $id $i > $O/counts-$tag.txt 2>&1; fi
  echo "[replay] $k $tag rc=$? $(date -u +%T)"
}
export -f job
for a in DJS1 DW CJS; do [ -f sub/$a.sel.jsonl ] || gunzip -k $S/sub/$a.sel.jsonl.gz; done
{
# run env D: stops, legs, hits;   run env C: CJS
for spec in "DJS1 38 13 D" "DJS1 38 15 D" "DJS1 38 17 D" "DJS1 38 19 D" "DJS1 38 12 D" "DW 38 13 D" "DW 38 12 D" \
            "DJS1 37 12 D" "DJS1 37 13 D" "DJS1 37 14 D" "DW 37 7 D" "DW 37 8 D" "DW 37 9 D" \
            "DJS1 5 16 D" "DJS1 24 16 D" "DJS1 38 2 D" "DW 5 7 D" "DW 38 2 D" \
            "CJS 37 10 C" "CJS 37 9 C" "CJS 37 3 C" "CJS 5 16 C" "CJS 26 19 C"; do
  set -- $spec; echo "rp $4 $1 $2 $3"; echo "rc $4 $1 $2 $3"
  if [ $4 = D ]; then echo "rp C $1 $2 $3"; echo "rc C $1 $2 $3"; else echo "rp D $1 $2 $3"; echo "rc D $1 $2 $3"; fi
done
# probe: the L71 Chest stops under KILLLOCK_PINNED_SPEAR=1 (OFF at base)
for spec in "DJS1 38 13" "DJS1 38 19" "DW 38 13"; do set -- $spec; echo "rc K $1 $2 $3"; done
} | awk '!seen[$0]++' | xargs -P 4 -L 1 bash -c 'job "$@"' _
echo "[replays] done $(date -u +%FT%TZ)"
