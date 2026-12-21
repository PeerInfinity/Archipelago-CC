#!/bin/bash
# Certifier ER arm, one seed at a time (0 = vanilla control). Run from the repo root.
# Each seed needs ~4 GB per shard worker; seeds run sequentially to stay inside the container.
set -u
OUT=${OUT:-.cache/census/certify}
mkdir -p "$OUT"
for s in ${SEEDS:-0 1 2 3 5 6 4 7 8}; do
  timeout 1800 node CC/docs/cloud-reports/rules-er-rewire-census-evidence/tools/certify-seed.mjs --seed=$s --shards=3 --heap=4096 --out="$OUT" > "$OUT/seed-$s.log" 2>&1
  echo EXIT $? >> "$OUT/seed-$s.log"
done
