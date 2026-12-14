W=/tmp/claude-0/s/179465196740/scratchpad/cen
cd /home/user/Archipelago-CC
node $W/nodecensus.mjs $W/req-def.jsonl > $W/nc-def.jsonl 2>$W/nc-def.err
SEEDLING_CRUSHER_JAM_AWARE=1 node $W/nodecensus.mjs $W/req-def.jsonl > $W/nc-jam.jsonl 2>$W/nc-jam.err
SEEDLING_PARTIAL_DODGE_REPROBE=1 node $W/nodecensus.mjs $W/req-def.jsonl > $W/nc-rp.jsonl 2>$W/nc-rp.err
SEEDLING_PARTIAL_DODGE_REPROBE=1 SEEDLING_CRUSHER_JAM_AWARE=1 node $W/nodecensus.mjs $W/req-def.jsonl > $W/nc-rpjam.jsonl 2>$W/nc-rpjam.err
echo DONE > $W/nc-done
