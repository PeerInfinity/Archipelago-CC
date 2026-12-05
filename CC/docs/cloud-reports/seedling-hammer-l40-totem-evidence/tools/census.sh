cd /home/user/Archipelago-CC
while IFS=$'\t' read -r f li ri; do for m in off on; do
  while [ $(jobs -r | wc -l) -ge 4 ]; do sleep 1; done
  ( timeout 1200 node /tmp/claude-0/s/773982933249/scratchpad/tools/fxsolve.mjs "$f" $li $ri $m >> /tmp/claude-0/s/773982933249/scratchpad/census-$m.jsonl 2>> /tmp/claude-0/s/773982933249/scratchpad/census-err.log || echo "{\"f\":\"$f\",\"mode\":\"$m\",\"error\":\"exit $?\"}" >> /tmp/claude-0/s/773982933249/scratchpad/census-$m.jsonl ) &
done; done < /tmp/claude-0/s/773982933249/scratchpad/fxcp.tsv; wait; echo DONE > /tmp/claude-0/s/773982933249/scratchpad/census.done
