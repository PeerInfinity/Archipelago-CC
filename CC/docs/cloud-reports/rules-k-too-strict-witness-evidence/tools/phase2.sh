#!/bin/bash
# phase2.sh: (1) the trap-source rows booted beside the trap, families g,s,d; (2) the r0c2 / r4c2 rows to the first LavaTrap
# pull (--pullstop); (3) the duel family on L74 r2c11-r8c18; (4) L78 r8c8-r6c9 sword1 again (2nd-page confirm); (5) wandonly.
cd "$(dirname "$0")/.."
suitof() { { [ "$1" = DS ] || { [ "$1" = ARMorDSGS ] && [ "$2" != ghostspear ] ; }; } && echo "--suit=1"; }
for hold in sword1 ghostspear shield2; do
  grep -v '^#' tools/traprows.txt | while read L P S B; do echo "JOB trap $L $P $hold"; timeout 3000 python3 tools/armdrive.py $L $P $hold $(suitof $S $hold) --boots=$B --fam=g,s,d; done
  for P in r0c2-r6c9 r0c2-r8c10 r4c2-r8c10; do echo "JOB pull 78 $P $hold"; timeout 3000 python3 tools/armdrive.py 78 $P $hold --suit=1 --pullstop=1 --fam=g,s,d --sfx=.pull; done
  echo "JOB duel 74 r2c11-r8c18 $hold"; timeout 3000 python3 tools/armdrive.py 74 r2c11-r8c18 $hold --fam=d --sfx=.duel
done
echo "JOB r2 78 r8c8-r6c9 sword1"; timeout 3000 python3 tools/armdrive.py 78 r8c8-r6c9 sword1 --suit=1 --sfx=.r2
