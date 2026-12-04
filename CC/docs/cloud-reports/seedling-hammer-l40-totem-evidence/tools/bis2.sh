cd /home/user/Archipelago-CC
C="SEEDLING_PRESS_KILL_START_WAIT SEEDLING_PRESS_KILL_REFUGE_BOMBS SEEDLING_PRESS_KILL_STRIKE_BOMBS SEEDLING_REFUSAL_STAND_BOMBS"
run(){ tag=$1; shift; while [ $(jobs -r | wc -l) -ge 4 ]; do sleep 1; done; ( env "$@" timeout 900 node /tmp/claude-0/s/773982933249/scratchpad/tools/probe.mjs --req=/tmp/claude-0/s/773982933249/scratchpad/req/A5.requests-18-19-24-32.jsonl:32:11 --msglen=300 > /tmp/claude-0/s/773982933249/scratchpad/p/bis2/$tag.txt 2>&1 ) & }
for X in $C; do run minus-${X#SEEDLING_} $(cat /tmp/claude-0/s/773982933249/scratchpad/ALL.env | tr ' ' '\n' | grep -v "^$X=" | tr '\n' ' '); done
set -- $C
for a in 1 2 3 4; do for b in 1 2 3 4; do [ $a -lt $b ] || continue; A=$(eval echo \${$a}); B=$(eval echo \${$b}); run pair-${A#SEEDLING_}+${B#SEEDLING_} $A=1 $B=1; done; done
wait; echo done > /tmp/claude-0/s/773982933249/scratchpad/p/bis2/DONE
