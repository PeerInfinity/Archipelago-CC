#!/bin/bash
# rules-enemy-weapon-witness: L54 r20c6 -> r27c8 = And(Swim, ARM). Swim held. r27c8's one atlas tile (8,27) is a SpinningAxe's
# pivot (`type="Solid"`, a 12x12 hit rect at its centre, SpinningAxe.as:19-58), so the goal is r27c8's own out_ exit, the
# teleporter (8,29) (-> L52). The lane passes the axe on its east side (col 9), trailing the arm (rate -2: clockwise on screen).
# Timing repair: waits 6..180 (one 180-tick turn), up to 3 waypoints back, depth 3.
cd "$(dirname "$0")/.." || exit 1
export REPAIR_DEPTH=3 REPAIR_BACK=3 REPAIR_WAITS=$(seq -s, 6 6 180)
for h in ${HOLDS:-wandonly ghostspear naked}; do
  T=""; [ "$h" = wandonly ] && T="--timer=1"
  python3 tools/fightdrive.py 54 r20c6-r27c8 $h --swim=1 --gate=jellyfish@136,360 --watch=Jellyfish --exittile=8,29 "--avoid=7,25;7,26;7,27;7,28;6,25;6,26;6,27" $T
done
# the row-2 pocket variant (queued after batch54b.sh): the lane avoids (7,20) so the fight happens at row 1's pocket stance
export REPAIR_DEPTH=3 REPAIR_BACK=3 REPAIR_WAITS=$(seq -s, 6 6 180)
python3 tools/fightdrive.py 54 r20c6-r27c8 wandonly --swim=1 --gate=jellyfish@136,360 --watch=Jellyfish --exittile=8,29 "--avoid=7,20;7,25;7,26;7,27;7,28;6,25;6,26;6,27" --timer=1 --sfx=-pocket
