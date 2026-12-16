#!/bin/bash
# scan.sh <root> <file> <line> <d0> <d1> <out> [K=4]  (env passes through; REQ default 1)
ROOT=$1 F=$2 L=$3 D0=$4 D1=$5 OUT=$6 K=${7:-4}
S=${S:?set S to the folder holding phasesweep.mjs}
n=$((D1-D0+1)); per=$(( (n+K-1)/K ))
for k in $(seq 0 $((K-1))); do a=$((D0+k*per)); b=$((a+per-1)); [ $b -gt $D1 ] && b=$D1; [ $a -gt $D1 ] && continue
 ROOT=$ROOT LINE=$L node $S/phasesweep.mjs $F $a $b > $OUT.p$k 2>$OUT.e$k & done; wait
cat $(ls $OUT.p* | sort -V) > $OUT; rm -f $OUT.p*
