#!/bin/bash
# rules-l72-weapon-witness batch W: the Wand with the v2 policy (predictive aim, box-checked steps, stand-and-fight family) on the
# primary rows and r0c11->r2c10 (the composite route's first row, ARM incl. the Wand, no suit); the three other arms + the
# no-arm control on r0c11->r2c10; the Dark-Suit-only control (2 lines) on the primary rows
cd "$(dirname "$0")/.."
while kill -0 "${WAIT_PID:-0}" 2>/dev/null; do sleep 20; done
for pair in r0c11-r2c10 r0c11-r6c17 r0c11-r9c14; do
  python3 tools/fightdrive.py 72 $pair wandonly --stand=1 --sfx=-v2 | grep SUMMARY
done
for h in sword1 ghostspear shield2 naked; do python3 tools/fightdrive.py 72 r0c11-r2c10 $h --first=2 | grep SUMMARY; done
