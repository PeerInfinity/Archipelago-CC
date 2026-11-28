#!/bin/bash
# remeasure-13 replays (node). A = ALL+, N = ALL+ minus PGF, D = no SEEDLING_* env = base defaults at 5a5a2af4a3 (LHM etc. ON; the 17 OFF).
cd /home/user/Archipelago-CC
S=/tmp/claude-0/-home-user-Archipelago-CC/7041f168-a394-59fa-8cd8-f5a162bca5cc/scratchpad; C=$S/cap; O=$S/replay; mkdir -p $O
ALL="SEEDLING_PRESS_KILL_START_WAIT=1 SEEDLING_PRESS_KILL_REFUGE_BOMBS=1 SEEDLING_DASH_STAND_SIGHT=1 SEEDLING_OPP_AIM_CHASERS=1 SEEDLING_HIT_AVOID_STAND_BOMBS=1 SEEDLING_PRESS_KILL_STRIKE_BOMBS=1 SEEDLING_REFUSAL_STAND_BOMBS=1 SEEDLING_HIT_PLAN_RETRY=1 SEEDLING_KILLLOCK_PINNED_SPEAR=1 SEEDLING_PRESS_KILL_HOLD=1 SEEDLING_PRESS_KILL_HOLD_MODEL_UNDO=1 SEEDLING_WAND_SHOT_TRAP_BODIES=1 SEEDLING_WAND_SHOT_ENEMY_BODIES=1 SEEDLING_AXE_TIMING_SWORD_SWAP=1 SEEDLING_WALK_BLADE_ARM=1 SEEDLING_SPEAR_PRESS_GATE_WAIT=1 SEEDLING_PRESS_GLIDE_FOLLOW=1"
N="${ALL% SEEDLING_PRESS_GLIDE_FOLLOW=1}"; D="SEEDLING__NONE=1"
RC=/home/user/Archipelago-CC/CC/docs/cloud-reports/seedling-whole-game-wasm-remeasure-13-evidence/replay-counts.mjs
rc() { tag=$1; envs=$2; shift 2; ( env $envs node $RC "$@" > $O/counts-$tag.txt 2>&1 ) ; }
rp() { tag=$1; envs=$2; f=$3; id=$4; i=$5; ( env $envs node scripts/procgen/replay-seedling-solve-request.mjs --requests=$f --id=$id --i=$i --n=3 --live > $O/$tag.txt 2>&1 ) ; }
both() { tag=$1; envname=$2; shift 2; local E1; case $envname in A) E1="$ALL";; N) E1="$N";; esac
  rp $tag-$envname "$E1" "$@" & rp $tag-D "$D" "$@" & rc $tag-$envname "$E1" "$@" & rc $tag-D "$D" "$@" & wait; }
# stops
both A1-39-2 A $C/A1.jsonl 39 2
both A1-39-1 A $C/A1.jsonl 39 1
both L1-37-8 A $C/L1.jsonl 37 8
both N1-38-2 N $C/N1.jsonl 38 2
both N1-38-2 A $C/N1.jsonl 38 2
# hits
both N1-38-3 N $C/N1.jsonl 38 3
both A1-38-2 A $C/A1.jsonl 38 2
both L1-18-11 A $C/L1.jsonl 18 11
both A1-5-7 A $C/A1.jsonl 5 7
both A1-24-3 A $C/A1.jsonl 24 3
both A1-26-7 A $C/A1.jsonl 26 7
# switch witnesses: 18:11, 19:1/19:2, 37:7 (L63 exit), 37:8 (L65->L68, WBA), 38:12/38:13 (L71, KPS)
both A1-18-11 A $C/A1.jsonl 18 11
both A1-19-1 A $C/A1.jsonl 19 1
both A1-19-2 A $C/A1.jsonl 19 2
both A1-37-7 A $C/A1.jsonl 37 7
both A1-37-8 A $C/A1.jsonl 37 8
both A1-38-12 A $C/A1.jsonl 38 12
both A1-38-13 A $C/A1.jsonl 38 13
echo "[replays] done $(date -u +%FT%TZ)"
