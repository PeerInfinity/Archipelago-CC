#!/bin/bash
# phase5.sh: the r3c9 rows again, booted at the release point 8 px west of lavatrap@144,48's centre, on its tile (the model refuses the
# centre itself), not on LavaRunner@144,72's spawn tile (9,4)
cd "$(dirname "$0")/.."
for hold in ghostspear sword1 shield2; do
  for row in "r3c9-r8c10 DS" "r3c9-r8c8 ARMorDSGS"; do set -- $row
    suit=""; { [ "$2" = DS ] || [ "$hold" != ghostspear ]; } && suit=--suit=1
    echo "JOB rel 78 $1 $hold"; timeout 3000 python3 tools/armdrive.py 78 $1 $hold $suit --boots=9,3 --bootpx=136,48 --fam=g,s,d --sfx=.rel
  done
done
for P in r3c9-r8c10 r3c9-r8c8; do echo "JOB blind rel 78 $P"; tools/blindrow.sh 78 $P .rel --suit=1 --boots=9,3 --bootpx=136,48; done
