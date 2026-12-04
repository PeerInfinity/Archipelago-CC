#!/bin/bash
# remeasure-14 replays (node), after every arm. A = ALL+ (15 names), P = ALL++ (17), M = ALL+ minus the WBA group (11),
# D = no SEEDLING_* env = base defaults at e73fc5cbaf (PKH, PKH_MU, LHM ON; the rest OFF).
cd /home/user/Archipelago-CC
S=/home/user/rm14; C=$S/cap; O=$S/replay; mkdir -p $O
EV=$(dirname "$(readlink -f "$0")")
ALL=$(bash $EV/seq.sh print | sed -n 's/^ALLP=//p' | tr ';' ' ')
P=$(bash $EV/seq.sh print | sed -n 's/^ALLPP=//p' | tr ';' ' ')
M=$(bash $EV/seq.sh print | sed -n 's/^M=//p' | tr ';' ' ')
D="SEEDLING__NONE=1"
RC=$EV/replay-counts.mjs
rc() { tag=$1; envs=$2; shift 2; ( env $envs timeout 1800 node $RC "$@" > $O/counts-$tag.txt 2>&1 ) ; }
rp() { tag=$1; envs=$2; f=$3; id=$4; i=$5; ( env $envs timeout 2400 node scripts/procgen/replay-seedling-solve-request.mjs --requests=$f --id=$id --i=$i --n=3 --live > $O/$tag.txt 2>&1 ) ; }
both() { tag=$1; envname=$2; shift 2; local E1; case $envname in A) E1="$ALL";; P) E1="$P";; M) E1="$M";; esac
  rp $tag-$envname "$E1" "$@" & rp $tag-D "$D" "$@" & rc $tag-$envname "$E1" "$@" & rc $tag-D "$D" "$@" & wait
  echo "[replay] $tag $envname done $(date -u +%T)"; }
# stops
both A5-39-4 A $C/A5.jsonl 39 4
both A5-39-3 A $C/A5.jsonl 39 3
both A5-39-1 A $C/A5.jsonl 39 1
both A1-19-2 A $C/A1.jsonl 19 2
both M1-19-2 M $C/M1.jsonl 19 2
both L1-32-12 A $C/L1.jsonl 32 12
both A2p-32-12 P $C/A2p.jsonl 32 12
# Q1 and the walk's witnesses
both A5-38-3 A $C/A5.jsonl 38 3
both A5-38-4 A $C/A5.jsonl 38 4
both A5-38-2 A $C/A5.jsonl 38 2
both A5-37-7 A $C/A5.jsonl 37 7
both A5-38-13 A $C/A5.jsonl 38 13
both A5-39-2 A $C/A5.jsonl 39 2
both A5-19-2 A $C/A5.jsonl 19 2
both L1-19-2 A $C/L1.jsonl 19 2
both A5-32-11 A $C/A5.jsonl 32 11
echo "[replays] done $(date -u +%FT%TZ)"
