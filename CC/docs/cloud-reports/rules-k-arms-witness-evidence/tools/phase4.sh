#!/bin/bash
# phase4.sh: the REVERSE direction of the rows whose reverse is not itself one of the 17 (each hold; suit as the shape asks)
cd "$(dirname "$0")/.."
for hold in sword1 ghostspear shield2 wandonly; do
  for row in "77 r18c6-r15c6 ARM" "78 r8c8-r8c10 ARM" "72 r5c4-r11c6 DS" "74 r2c2-r2c11 DS" "74 r8c18-r2c11 ARM"; do
    set -- $row; L=$1; P=$2; S=$3
    [ "$hold" = wandonly ] && [ "$L" = 77 -o "$L" = 78 ] && continue   # the Wand there: rules-k-wand-rows-witness (L77 r18c6 NO, 381 lines); L78 r8c8->r8c10 below
    [ "$hold" = wandonly ] && [ "$P" = r8c18-r2c11 ] && continue        # rules-k-wand-rows-witness: GAME YES
    suit=""; [ "$S" = DS ] && suit=--suit=1
    echo "JOB rev $L $P $hold"; timeout 3000 python3 tools/armdrive.py $L $P $hold $suit --fam=g,s,d
  done
done
echo "JOB blind rev 78 r8c8-r8c10"; tools/blindrow.sh 78 r8c8-r8c10 ""
