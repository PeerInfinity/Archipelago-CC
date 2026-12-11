#!/bin/bash
# rules-enemy-weapon-witness: L54 r20c6 -> r18c15 (no Swim: the row's Or names Swim as its own way) and L98 r2c4 -> r3c3,
# each x {Wand (timer-aware lines too), Ghost Spear (control), no arm (control)}. The line is done only in the destination
# with the cut jellyfish dead or beyond its 160 px leash.
cd "$(dirname "$0")/.." || exit 1
for h in ${HOLDS:-wandonly ghostspear naked}; do
  T=""; [ "$h" = wandonly ] && T="--timer=1"
  python3 tools/fightdrive.py 54 r20c6-r18c15 $h --gate=jellyfish@136,360 --watch=Jellyfish $T
  python3 tools/fightdrive.py 98 r2c4-r3c3 $h --gate=jellyfish@56,48 --watch=Jellyfish $T
done
