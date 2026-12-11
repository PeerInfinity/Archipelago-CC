W=/tmp/claude-0/s/973607802044/scratchpad/w
cd /home/user/Archipelago-CC
P="node scripts/procgen/probe-seedling-divergence-sweep.mjs --legs=$W/phase-legs.jsonl --page=seedling_bot_ap_p4h --wait-for-box=1200"
$P --capture-requests=$W/census/req-def.jsonl --out=$W/census/sw-def.jsonl > $W/census/sw-def.log 2>&1
$P --solver-env='SEEDLING_PARTIAL_DODGE_REPROBE=1' --capture-requests=$W/census/req-rp.jsonl --out=$W/census/sw-rp.jsonl > $W/census/sw-rp.log 2>&1
echo DONE > $W/census/done
