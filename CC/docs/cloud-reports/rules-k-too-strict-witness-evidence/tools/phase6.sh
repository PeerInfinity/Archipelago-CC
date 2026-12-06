#!/bin/bash
# phase6.sh: a WIDER auto-arm window (an anticipatory stab/slash: the spear's stab lasts ~10 ticks, `Player.as:410`, and is
# tested every 2nd tick, `:954-991`) on the (row, arm) pairs the default window left without a clean line
cd "$(dirname "$0")/.."
echo "JOB wide 74 r2c11-r8c18 ghostspear"; timeout 3000 python3 tools/armdrive.py 74 r2c11-r8c18 ghostspear --fam=g,s,d --perp=18 --dmax=48 --sfx=.wide
echo "JOB wide 74 r2c11-r8c18 sword1"; timeout 3000 python3 tools/armdrive.py 74 r2c11-r8c18 sword1 --fam=g,s,d --perp=20 --dmax=30 --sfx=.wide
for P in r0c2-r6c9 r0c2-r8c10; do echo "JOB wide pull 78 $P sword1"; timeout 3000 python3 tools/armdrive.py 78 $P sword1 --suit=1 --pullstop=1 --fam=g,s,d --perp=20 --dmax=30 --sfx=.pullwide; done
for row in "r3c9-r8c10 --suit=1" "r3c9-r8c8"; do set -- $row; echo "JOB wide rel 78 $1 ghostspear"; timeout 3000 python3 tools/armdrive.py 78 $1 ghostspear $2 --boots=9,3 --bootpx=136,48 --fam=g,s,d --perp=18 --dmax=48 --sfx=.relwide; done
for P in r3c9-r8c10 r3c9-r8c8; do echo "JOB wide rel 78 $P sword1"; timeout 3000 python3 tools/armdrive.py 78 $P sword1 --suit=1 --boots=9,3 --bootpx=136,48 --fam=g,s,d --perp=20 --dmax=30 --sfx=.relwide; done
