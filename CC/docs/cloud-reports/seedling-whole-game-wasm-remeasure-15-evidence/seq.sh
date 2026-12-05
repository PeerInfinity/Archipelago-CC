#!/bin/bash
# remeasure-15 order (interleaved capture ON/OFF, a fresh page per arm):
#   smoke(A,ON,150s), A1(A,ON), P1(P,ON), A2(A,OFF), L1(base,ON), A3(A,OFF), S1(A, --skip-refusals=10, ON)
S=/home/user/rm15
E=$(dirname "$(readlink -f "$0")")
ALLP='SEEDLING_PRESS_KILL_START_WAIT=1;SEEDLING_PRESS_KILL_REFUGE_BOMBS=1;SEEDLING_DASH_STAND_SIGHT=1;SEEDLING_OPP_AIM_CHASERS=1;SEEDLING_HIT_AVOID_STAND_BOMBS=1;SEEDLING_PRESS_KILL_STRIKE_BOMBS=1;SEEDLING_REFUSAL_STAND_BOMBS=1;SEEDLING_HIT_PLAN_RETRY=1;SEEDLING_KILLLOCK_PINNED_SPEAR=1;SEEDLING_WAND_SHOT_TRAP_BODIES=1;SEEDLING_WAND_SHOT_ENEMY_BODIES=1;SEEDLING_AXE_TIMING_SWORD_SWAP=1;SEEDLING_WALK_BLADE_ARM=1;SEEDLING_SPEAR_PRESS_GATE_WAIT=1;SEEDLING_PRESS_GLIDE_FOLLOW=1'
NEW='SEEDLING_PHASE_PARTIAL_PREFIX=1;SEEDLING_PARTIAL_DODGE_REPROBE=1;SEEDLING_BULB_SHOVE=1;SEEDLING_HAMMER_RUNG_STALL_SHARE=1;SEEDLING_APITEM_START_WAIT=1;SEEDLING_MODEL_LIMIT_REFUSAL=1'
A="$ALLP;$NEW"
R=$E/run-arm.sh
[ "${1:-}" = print ] && { echo "A=$A"; echo "P=$ALLP"; echo "NEW=$NEW"; exit; }
[ "${1:-}" = smoke ] && { BUDGET_S=150 bash $R smoke --solver-env="$A" --capture-requests=$S/cap/smoke.jsonl; exit; }
bash $R A1 --solver-env="$A" --capture-requests=$S/cap/A1.jsonl
bash $R P1 --solver-env="$ALLP" --capture-requests=$S/cap/P1.jsonl
bash $R A2 --solver-env="$A"
bash $R L1 --capture-requests=$S/cap/L1.jsonl
bash $R A3 --solver-env="$A"
bash $R S1 --solver-env="$A" --skip-refusals=10 --capture-requests=$S/cap/S1.jsonl
echo "[seq] done $(date -u +%FT%TZ)" >> $S/logs/seq.log
