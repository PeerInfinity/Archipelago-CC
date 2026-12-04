cd /home/user/Archipelago-CC
for N in $(cat /tmp/claude-0/s/773982933249/scratchpad/ALL.env); do while [ $(jobs -r | wc -l) -ge 4 ]; do sleep 1; done
 ( env $N timeout 900 node /tmp/claude-0/s/773982933249/scratchpad/tools/probe.mjs --tag=$N --req=/tmp/claude-0/s/773982933249/scratchpad/req/A5.requests-18-19-24-32.jsonl:32:11 --msglen=200 > /tmp/claude-0/s/773982933249/scratchpad/p/bis/${N%=1}.txt 2>&1 ) & done; wait
