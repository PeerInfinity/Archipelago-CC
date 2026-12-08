#!/bin/bash
# usage: lw.sh <tag> [env...]  — lanewalk over d 0..179 in 4 shards
cd /tmp/claude-0/s/264793625923/scratchpad/tools; . ./env.sh; tag=$1; shift; for kv in "$@"; do export "$kv"; done
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r
  ( for d in $(seq $1 $2); do D=$d node lanewalk.mjs 2>/dev/null; done > ../sweep/lw-$tag-$1.jsonl ) &
done; wait; cat ../sweep/lw-$tag-{0,45,90,135}.jsonl > ../sweep/lw-$tag.jsonl; echo DONE $tag
