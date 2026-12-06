#!/bin/bash
# phase3.sh: the Wand on the 14 C2 rows not yet witnessed by rules-k-wand-rows-witness (model search on L72 / L74; blind game
# search on L78, whose WandShots levelRun refuses)
cd "$(dirname "$0")/.."
echo "JOB wand 72 r11c6-r5c4"; timeout 3000 python3 tools/armdrive.py 72 r11c6-r5c4 wandonly --suit=1 --fam=g,s,d
echo "JOB wand 74 r2c11-r2c2"; timeout 3000 python3 tools/armdrive.py 74 r2c11-r2c2 wandonly --suit=1 --fam=g,s,d
for P in r5c12-r8c8 r6c11-r8c8 r8c8-r6c9; do echo "JOB blind 78 $P"; tools/blindrow.sh 78 $P "" --suit=1; done
for P in r0c2-r6c9 r0c2-r8c10 r4c2-r8c10; do echo "JOB blind 78 $P pull"; tools/blindrow.sh 78 $P .pull --suit=1 --pullstop=1; done
grep -v '^#' tools/traprows.txt | while read L P S B; do echo "JOB blind 78 $P trap"; tools/blindrow.sh 78 $P "" --suit=1 --boots=$B; done
