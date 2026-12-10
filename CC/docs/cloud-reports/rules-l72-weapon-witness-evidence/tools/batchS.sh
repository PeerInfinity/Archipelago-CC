#!/bin/bash
# rules-l72-weapon-witness batch S: the other direct r0c11 rows and the reverse rows into r0c11, x the four arms (no suit)
cd "$(dirname "$0")/.."
while kill -0 "${WAIT_PID:-0}" 2>/dev/null; do sleep 20; done
for pair in r0c11-r10c8 r0c11-r11c11 r0c11-r11c6 r0c11-r16c0 r0c11-r5c4 r0c11-r9c10 r0c11-r9c12 r6c17-r0c11 r9c14-r0c11; do
  for h in sword1 ghostspear shield2 wandonly; do
    python3 tools/fightdrive.py 72 $pair $h --first=2 --more=6 | grep SUMMARY
  done
done
