#!/bin/bash
# remeasure-15 probes, ONE process at a time (solo walls): (1) the stop request A1 40:2 under A at larger budgets;
# (2) the L40 chest retry 19:2 of A1 and P1 under A (HRSS ON) and P (HRSS OFF): node wall + HRSS counters;
# (3) A1 32:11 under P (does it need the new names?).
cd /home/user/Archipelago-CC
S=/home/user/rm15; C=$S/cap; O=$S/replay
EV=$(dirname "$(readlink -f "$0")")
A=$(bash $EV/seq.sh print | sed -n 's/^A=//p' | tr ';' ' ')
P=$(bash $EV/seq.sh print | sed -n 's/^P=//p' | tr ';' ' ')
r() { local tag=$1 envs=$2; shift 2; local t0=$(date +%s); env $envs timeout 3600 node $EV/replay-counts.mjs "$@" > $O/probe-$tag.txt 2>&1; echo "[probe] $tag rc=$? wall=$(( $(date +%s)-t0 ))s $(date -u +%T)"; }
r A1-40-2-A-b10240 "$A" $C/A1.jsonl 40 2 10240
r A1-40-2-A-b40960 "$A" $C/A1.jsonl 40 2 40960
r A1-19-2-A "$A" $C/A1.jsonl 19 2
r A1-19-2-P "$P" $C/A1.jsonl 19 2
r P1-19-2-A "$A" $C/P1.jsonl 19 2
r P1-19-2-P "$P" $C/P1.jsonl 19 2
r A1-32-11-P "$P" $C/A1.jsonl 32 11
r A1-39-4-P "$P" $C/A1.jsonl 39 4
echo "[probes] done $(date -u +%FT%TZ)"
