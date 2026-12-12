W=/tmp/claude-0/s/179465196740/scratchpad/cen
cd /home/user/Archipelago-CC
until [ -f $W/done2 ]; do sleep 20; done
P="node scripts/procgen/probe-seedling-divergence-sweep.mjs --legs=$W/all-legs.jsonl --ids=577,707,724,715 --page=seedling_bot_ap_p4h --host=http://localhost:9798 --wait-for-box=1200"
$P --capture-requests=$W/mv-req-def.jsonl --out=$W/mv-def.jsonl > $W/mv-def.log 2>&1
$P --solver-env='SEEDLING_CRUSHER_JAM_AWARE=1' --capture-requests=$W/mv-req-jam.jsonl --out=$W/mv-jam.jsonl > $W/mv-jam.log 2>&1
echo DONE > $W/done3
