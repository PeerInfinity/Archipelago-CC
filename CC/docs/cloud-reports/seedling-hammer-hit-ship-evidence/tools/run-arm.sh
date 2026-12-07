#!/usr/bin/env bash
# run-arm.sh <arm-name> <out-dir>   (env: the arm's SEEDLING_* switches, already exported by the caller)
# One arm = three surveys in parallel (different OUT_DIRs): full through end, full through 4.2, route-only through end.
set -u
ARM=$1; OUT=$2; HOOK="$(cd "$(dirname "$0")" && pwd)/hitdump-hook.mjs"
mkdir -p "$OUT"
export NODE_OPTIONS="--import $HOOK"
env | grep -a '^SEEDLING_' | sort > "$OUT/$ARM.env"
node scripts/procgen/survey-seedling-route.mjs --through=end --route=full --timeout=1500 --out="$OUT/$ARM-end-full.json" > "$OUT/$ARM-end-full.log" 2>&1 &
p1=$!
node scripts/procgen/survey-seedling-route.mjs --through=4.2 --route=full --timeout=1500 --out="$OUT/$ARM-4.2-full.json" > "$OUT/$ARM-4.2-full.log" 2>&1 &
p2=$!
node scripts/procgen/survey-seedling-route.mjs --through=end --route=route-only --timeout=1500 --out="$OUT/$ARM-end-routeonly.json" > "$OUT/$ARM-end-routeonly.log" 2>&1 &
p3=$!
wait $p1; echo "end-full rc=$?"; wait $p2; echo "4.2-full rc=$?"; wait $p3; echo "end-routeonly rc=$?"
