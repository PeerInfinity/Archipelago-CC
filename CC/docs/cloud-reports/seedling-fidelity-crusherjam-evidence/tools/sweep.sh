# the hammer's census/sweep.sh method, on this tree: page p4h, the 115 legs; arms by --solver-env
W=/tmp/claude-0/s/179465196740/scratchpad/cen
cd /home/user/Archipelago-CC
P="node scripts/procgen/probe-seedling-divergence-sweep.mjs --legs=$W/phase-legs.jsonl --page=seedling_bot_ap_p4h --host=http://localhost:9798 --wait-for-box=1200"
$P --capture-requests=$W/req-def.jsonl --out=$W/sw-def.jsonl > $W/sw-def.log 2>&1
$P --solver-env='SEEDLING_PARTIAL_DODGE_REPROBE=1' --out=$W/sw-rp.jsonl > $W/sw-rp.log 2>&1
$P --solver-env='SEEDLING_CRUSHER_JAM_AWARE=1' --out=$W/sw-jam.jsonl > $W/sw-jam.log 2>&1
$P --solver-env='SEEDLING_PARTIAL_DODGE_REPROBE=1;SEEDLING_CRUSHER_JAM_AWARE=1' --out=$W/sw-rpjam.jsonl > $W/sw-rpjam.log 2>&1
echo DONE > $W/done
