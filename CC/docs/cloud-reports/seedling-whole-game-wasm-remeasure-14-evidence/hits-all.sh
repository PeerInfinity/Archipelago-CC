#!/bin/bash
# remeasure-14: every SOLVED live answer of one capture, replayed under one env by replay-counts.mjs (ticks + hits from the plan's keys).
# usage: hits-all.sh <capture.jsonl> <tag> <envset A|D>
cd /home/user/Archipelago-CC
EV=$(dirname "$(readlink -f "$0")"); C=$1; T=$2
case $3 in A) ENVS=$(bash $EV/seq.sh print | sed -n 's/^ALLP=//p' | tr ';' ' ');; *) ENVS="SEEDLING__NONE=1";; esac
O=/home/user/rm14/hits/$T; mkdir -p $O
python3 -c "
import json,sys
for l in open('$C'):
  r=json.loads(l)
  if r['id']>=1000: continue
  for q in r['requests']:
    if (q['result'] or {}).get('ok'): print(r['id'],q['i'])
" | xargs -P 4 -n 2 sh -c "env $ENVS timeout 1200 node $EV/replay-counts.mjs $C \$0 \$1 2>&1 | grep -a 'result' | sed \"s/^/\$0:\$1 /\" > $O/\$0-\$1.txt"
cat $O/*.txt | sort -t: -k1,1n -k2,2n > /home/user/rm14/hits/$T.all.txt
echo "[hits] $T done $(date -u +%T) $(wc -l < /home/user/rm14/hits/$T.all.txt)"
