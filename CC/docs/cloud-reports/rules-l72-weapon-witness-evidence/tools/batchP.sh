#!/bin/bash
# rules-l72-weapon-witness batch P: the two primary rows x the four arms (no Dark Suit), then the controls
cd "$(dirname "$0")/.."
for pair in r0c11-r6c17 r0c11-r9c14; do
  for h in sword1 ghostspear shield2 wandonly naked; do
    [ "$pair" = r0c11-r6c17 ] && [ "$h" = sword1 ] && continue   # already run (summary kept)
    python3 tools/fightdrive.py 72 $pair $h | grep SUMMARY
  done
done
