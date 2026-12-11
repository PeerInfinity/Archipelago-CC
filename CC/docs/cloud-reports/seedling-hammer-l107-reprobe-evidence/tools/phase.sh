# usage: phase.sh <tag> [K=V ...] — d 0..179 in 4 chunks on the wt tree
W=/tmp/claude-0/s/973607802044/scratchpad/w; export ROOT=/tmp/claude-0/s/973607802044/scratchpad/wt
tag=$1; shift; for kv in "$@"; do export "$kv"; done
for r in "0 44" "45 89" "90 134" "135 179"; do set -- $r; node $W/tools/solve.mjs $W/req-def.jsonl $1 $2 > $W/phase/$tag-$1.jsonl 2>$W/phase/$tag-$1.err & done; wait
cat $W/phase/$tag-{0,45,90,135}.jsonl > $W/phase/$tag.jsonl; rm $W/phase/$tag-*.jsonl; echo DONE $tag
