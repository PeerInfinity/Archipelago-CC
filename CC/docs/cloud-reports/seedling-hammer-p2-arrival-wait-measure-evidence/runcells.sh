#!/bin/bash
# runcells.sh <jobs-file> <out.jsonl> [parallel=4] — each line of <jobs-file>: "<base> <k> <modes> [stride]".
# Runs one cell per process (cell.mjs), N at once, from the repo root. INPUTS = the decoded L40 inputs (kept out of the repo).
cd "$(git rev-parse --show-toplevel)"
E=CC/docs/cloud-reports/seedling-hammer-p2-arrival-wait-measure-evidence
P=${3:-4}
: "${INPUTS:?set INPUTS to the decoded l40-inputs.json}"
grep -v '^#' "$1" | grep -v '^$' | xargs -P "$P" -L 1 bash -c 'node '"$E"'/cell.mjs "$0" "$1" "$2" "${3:-1}" "$INPUTS" >> '"$2"'.part.$$ 2>> '"$2"'.err; cat '"$2"'.part.$$ >> '"$2"'; rm -f '"$2"'.part.$$'
