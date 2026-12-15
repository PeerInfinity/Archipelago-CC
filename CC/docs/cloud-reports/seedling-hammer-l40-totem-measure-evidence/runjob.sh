#!/bin/bash
# runjob.sh <arm on|off> <scan> <kFrom> <kTo> — run from the repo root; SCRATCH = where the decoded inputs and scan output live
SCRATCH="${SCRATCH:?set SCRATCH to the scratch directory holding l40-inputs.json and scan/}"
if [ "$1" = off ]; then export SEEDLING_WALK_BLADE_ARM=0 SEEDLING_WALK_BLADE_ARM_VERB_HOLD=0; fi
node "$SCRATCH/scan.mjs" "$PWD" "$SCRATCH/l40-inputs.json" "$2" "$3" "$4" > "$SCRATCH/scan/$2-$1-$3-$4.jsonl" 2> "$SCRATCH/scan/$2-$1-$3-$4.err"
