# usage: runcap2.sh <tag> [env...] — every line of req-on9 (request 0, page ladder 640 -> 2560), d 0..29, set A
S=/tmp/claude-0/s/906214536437/scratchpad
cd /home/user/Archipelago-CC
for kv in $(cat $S/setA.txt | tr ';' ' '); do export "$kv"; done
tag=$1; shift; for kv in "$@"; do export "$kv"; done
for line in 0 1 2 3 4 5 6 7 8; do
  LINE=$line REQ=0 BUDGETS=640,2560 node $S/tools/phasesweep3.mjs $S/cap/req-on9.jsonl 0 29 | sed "s/^{/{\"line\":$line,/" > $S/sweep/cap-$tag-$line.jsonl &
  [ $((line % 2)) = 1 ] && wait
done; wait; cat $S/sweep/cap-$tag-*.jsonl > $S/sweep/cap-$tag.jsonl; echo DONE $tag
