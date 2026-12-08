#!/bin/bash
# SCRATCH (pkb-wba): leg <id>'s captured request at seams LO..LO+54 (one period + a 10-seam overlap) under one arm,
# one fresh process per seam (page-phase.mjs, the page's ladder). Usage: phase-census.sh <arm A|B|C|D> <requests> <id> <lo> <out.jsonl>
T=$(cd "$(dirname "$0")" && pwd)
A="SEEDLING_AXE_TIMING_SWORD_SWAP=1 SEEDLING_LIGHTS_ROLLOUT_SHARE=1 SEEDLING_PRESS_GLIDE_FOLLOW=1 SEEDLING_SPEAR_PRESS_GATE_WAIT=1 SEEDLING_WALK_BLADE_ARM=1"
case $1 in A) e="$A";; B) e="$A SEEDLING_PRESS_KILL_BOMBS=1";; C) e="PKBWBA_ARM=C";; D) e="SEEDLING_PRESS_KILL_BOMBS=1";; esac
for s in $(seq $4 $(( $4 + 54 ))); do
  grep -aq "\"seam\":$s," "$5" 2>/dev/null && continue
  env $e node "$T/page-phase.mjs" --requests="$2" --id="$3" --seam=$s ${EXTRA:-} | grep -a '^RESULT ' | sed 's/^RESULT //' >> "$5"
done
