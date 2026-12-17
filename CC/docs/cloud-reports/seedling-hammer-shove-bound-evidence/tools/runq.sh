#!/bin/bash
# runq.sh <jobsfile> <outdir> <P>: each line "<tag> <args...>" -> node meas.mjs args > outdir/tag.jsonl
J=$1; O=$2; P=${3:-3}
S=$(cd "$(dirname "$0")" && pwd)
cat "$J" | xargs -P "$P" -L 1 bash -c 'tag=$0; node '"$S"'/meas.mjs "$@" > '"$O"'/$tag.jsonl 2> '"$O"'/$tag.err'
echo ALLDONE > "$O"/ALLDONE
