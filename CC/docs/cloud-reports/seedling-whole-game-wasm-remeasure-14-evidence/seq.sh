#!/bin/bash
# remeasure-14 order: smoke, A2(OFF), A1(ON), A2p(ON), A3(OFF), M1(ON), L1(ON), A4(OFF), B1, P1(ON)
# PKH and PKH_MU are dropped from ALL+: at e73fc5cbaf both read `!== '0'` (landed ON), so `=1` would be a no-op.
S=/home/user/rm14
E=$(dirname "$(readlink -f "$0")")
ALLP='SEEDLING_PRESS_KILL_START_WAIT=1;SEEDLING_PRESS_KILL_REFUGE_BOMBS=1;SEEDLING_DASH_STAND_SIGHT=1;SEEDLING_OPP_AIM_CHASERS=1;SEEDLING_HIT_AVOID_STAND_BOMBS=1;SEEDLING_PRESS_KILL_STRIKE_BOMBS=1;SEEDLING_REFUSAL_STAND_BOMBS=1;SEEDLING_HIT_PLAN_RETRY=1;SEEDLING_KILLLOCK_PINNED_SPEAR=1;SEEDLING_WAND_SHOT_TRAP_BODIES=1;SEEDLING_WAND_SHOT_ENEMY_BODIES=1;SEEDLING_AXE_TIMING_SWORD_SWAP=1;SEEDLING_WALK_BLADE_ARM=1;SEEDLING_SPEAR_PRESS_GATE_WAIT=1;SEEDLING_PRESS_GLIDE_FOLLOW=1'
ALLPP="$ALLP;SEEDLING_TB_WEAPON_ARMS=1;SEEDLING_TENTACLE_HITLESS_GRID=1"
M="${ALLP%;SEEDLING_AXE_TIMING_SWORD_SWAP=1;SEEDLING_WALK_BLADE_ARM=1;SEEDLING_SPEAR_PRESS_GATE_WAIT=1;SEEDLING_PRESS_GLIDE_FOLLOW=1}"
R=$E/run-arm.sh
[ "${1:-}" = smoke ] && { BUDGET_S=150 bash $R smoke --solver-env="$ALLP" --capture-requests=$S/cap/smoke.jsonl; exit; }
[ "${1:-}" = print ] && { echo "ALLP=$ALLP"; echo "ALLPP=$ALLPP"; echo "M=$M"; exit; }
bash $R A2 --solver-env="$ALLP"
bash $R A1 --solver-env="$ALLP" --capture-requests=$S/cap/A1.jsonl
bash $R A2p --solver-env="$ALLPP" --capture-requests=$S/cap/A2p.jsonl
bash $R A3 --solver-env="$ALLP"
bash $R M1 --solver-env="$M" --capture-requests=$S/cap/M1.jsonl
bash $R L1 --capture-requests=$S/cap/L1.jsonl
bash $R A4 --solver-env="$ALLP"
bash $R B1 --solver-env="$ALLP" --runtime=js
bash $R P1 --solver-env="$ALLP" --skip-refusals=10 --capture-requests=$S/cap/P1.jsonl
echo "[seq] done $(date -u +%FT%TZ)" >> $S/logs/seq.log
