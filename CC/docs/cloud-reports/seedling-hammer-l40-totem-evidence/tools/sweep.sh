cd /home/user/Archipelago-CC
run(){ K=$1; timeout 900 node /tmp/claude-0/s/773982933249/scratchpad/tools/probe.mjs --tag=idle$K --req=/tmp/claude-0/s/773982933249/scratchpad/req/L1.requests-19-32.jsonl:32:12 --idle=$K --passes=dashless --budget=0 --msglen=200 > /tmp/claude-0/s/773982933249/scratchpad/p/sw/i$K.txt 2>&1; }
for K in $(seq 13 2 61) 75 90; do while [ $(jobs -r | wc -l) -ge 4 ]; do sleep 1; done; run $K & done; wait
