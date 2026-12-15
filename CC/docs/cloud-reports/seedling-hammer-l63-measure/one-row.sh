#!/bin/bash
# One row of the l63-measure matrix: one-row.sh <arm> <base> <swap> <caps> [out.jsonl]. arm = default | wba0 | wba0atss0 | env:SEEDLING_X=1[,SEEDLING_Y=0]
cd "$(git rev-parse --show-toplevel)"
export SURVEY_BOOT="${SURVEY_BOOT:-.cache/seedling-survey/through-end/views/step-184-boot.json}"
export A5_REQUESTS="${A5_REQUESTS:-}"  # re-measure-14 A5.requests-37-38-39.jsonl.gz (history repo), only for base a5:<i>
P=${OUT_DIR:-.cache/l63-measure}; mkdir -p "$P"
arm=$1; base=$2; swap=$3; caps=$4; OUT=${5:-$P/matrix.jsonl}
case $arm in env:*) e="${arm#env:}"; e="${e//,/ }";; default) e="";; wba0) e="SEEDLING_WALK_BLADE_ARM=0";; wba0atss0) e="SEEDLING_WALK_BLADE_ARM=0 SEEDLING_AXE_TIMING_SWORD_SWAP=0";; esac
out=$(env $e timeout 900 node CC/docs/cloud-reports/seedling-hammer-l63-measure/step2-matrix.mjs $base $swap $caps 2>$P/err-$arm-$base-$swap-$caps.txt); rc=$?
[ -z "$out" ] && out="{\"base\":\"$base\",\"swap\":\"$swap\",\"caps\":\"$caps\",\"verdict\":\"TIMEOUT-or-ERROR rc=$rc\"}"
echo "{\"arm\":\"$arm\",${out#\{}" >> $OUT
