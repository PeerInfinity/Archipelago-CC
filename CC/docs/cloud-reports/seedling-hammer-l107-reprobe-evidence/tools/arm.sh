# usage: arm.sh <envfile|-> <reqfile> d0 d1 [extra K=V...]  — runs solve.mjs under that env (defaults when '-')
W=/tmp/claude-0/s/973607802044/scratchpad/w
envf=$1; req=$2; a=$3; b=$4; shift 4
if [ "$envf" != - ]; then for kv in $(cat $envf | tr ';' ' '); do export "$kv"; done; fi
for kv in "$@"; do export "$kv"; done
node $W/tools/solve.mjs $req $a $b
