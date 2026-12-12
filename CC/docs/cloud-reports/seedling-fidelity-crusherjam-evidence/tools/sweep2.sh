# the crusher rooms outside the 115 (L41, L42): the same four arms, requests captured
W=/tmp/claude-0/s/179465196740/scratchpad/cen
cd /home/user/Archipelago-CC
until [ -f $W/done ]; do sleep 20; done
P="node scripts/procgen/probe-seedling-divergence-sweep.mjs --legs=$W/all-legs.jsonl --ids=364,365,366,864 --page=seedling_bot_ap_p4h --host=http://localhost:9798 --wait-for-box=1200"
$P --capture-requests=$W/cr-req-def.jsonl --out=$W/cr-def.jsonl > $W/cr-def.log 2>&1
$P --solver-env='SEEDLING_CRUSHER_JAM_AWARE=1' --capture-requests=$W/cr-req-jam.jsonl --out=$W/cr-jam.jsonl > $W/cr-jam.log 2>&1
$P --solver-env='SEEDLING_PARTIAL_DODGE_REPROBE=1' --out=$W/cr-rp.jsonl > $W/cr-rp.log 2>&1
$P --solver-env='SEEDLING_PARTIAL_DODGE_REPROBE=1;SEEDLING_CRUSHER_JAM_AWARE=1' --out=$W/cr-rpjam.jsonl > $W/cr-rpjam.log 2>&1
echo DONE > $W/done2
