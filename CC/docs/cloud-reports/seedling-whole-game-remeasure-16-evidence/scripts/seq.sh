#!/bin/bash
# remeasure-16 order (a fresh page per arm, interleaved runtime/env/capture):
#   smoke(C,JS,ON,150s), D-JS1(D,JS,ON), D-W(D,wasm,ON), C-JS(C,JS,ON), D-JS2(D,JS,OFF)
S=/home/user/rm16
E=$(dirname "$(readlink -f "$0")")
C='SEEDLING_PHASE_PARTIAL_PREFIX=0;SEEDLING_WALK_BLADE_ARM=0'
R=$E/run-arm.sh
[ "${1:-}" = print ] && { echo "C=$C"; exit; }
[ "${1:-}" = smoke ] && { BUDGET_S=150 bash $R smoke --runtime=js --solver-env="$C" --capture-requests=$S/cap/smoke.jsonl; exit; }
bash $R DJS1 --runtime=js --capture-requests=$S/cap/DJS1.jsonl
bash $R DW --runtime=wasm --capture-requests=$S/cap/DW.jsonl
bash $R CJS --runtime=js --solver-env="$C" --capture-requests=$S/cap/CJS.jsonl
bash $R DJS2 --runtime=js
echo "[seq] done $(date -u +%FT%TZ)" >> $S/logs/seq.log
