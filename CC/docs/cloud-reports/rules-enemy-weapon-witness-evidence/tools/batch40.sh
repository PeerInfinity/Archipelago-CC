#!/bin/bash
# rules-enemy-weapon-witness: L40 r31c8 -> r35c20 (gate (8,39) S, puncher@128,624) x {Ghost Spear, Wand, Sword x1, no arm}.
# Destination tile (16,42) of r35c20 (the hub k, past the puncher's room); the line is done only with the puncher dead or
# beyond its leash. Swim is NOT held (the row's rule does not name it).
cd "$(dirname "$0")/.." || exit 1
for h in ${HOLDS:-ghostspear wandonly sword1 naked}; do
  python3 tools/fightdrive.py 40 r31c8-r35c20 $h --gate=puncher@128,624 --dsttiles=16,42 --watch=Puncher $EXTRA
done
