#!/bin/bash
# SCRATCH (pkb-wba): every leg's FIRST captured page request (i=0, the arrival's, arm-independent) replayed the page's
# way (page-phase.mjs) under one arm, one fresh process per leg. Usage: legs-replay.sh <arm A|B|C|D> <capture.jsonl> <out.jsonl>
T=$(cd "$(dirname "$0")" && pwd)
A="SEEDLING_AXE_TIMING_SWORD_SWAP=1 SEEDLING_LIGHTS_ROLLOUT_SHARE=1 SEEDLING_PRESS_GLIDE_FOLLOW=1 SEEDLING_SPEAR_PRESS_GATE_WAIT=1 SEEDLING_WALK_BLADE_ARM=1"
case $1 in A) e="$A";; B) e="$A SEEDLING_PRESS_KILL_BOMBS=1";; C) e="PKBWBA_ARM=C";; D) e="SEEDLING_PRESS_KILL_BOMBS=1";; esac
for id in $(node -e 'for (const l of require("fs").readFileSync(process.argv[1],"utf8").split("\n").filter(Boolean)) { const d = JSON.parse(l); if (d.requests?.length) console.log(d.id); }' "$2"); do
  grep -aq "^{\"id\":$id," "$3" 2>/dev/null && continue
  env $e node "$T/page-phase.mjs" --requests="$2" --id=$id ${EXTRA:-} | grep -a '^RESULT ' | sed 's/^RESULT //' >> "$3"
done
