#!/bin/bash
# Sword controls on the rock passages (r0c4->r4c4, r2c5->r4c4): the auto-arm never slashed the rock, so the first run was
# UNWITNESSED (stuck). Re-run with BREAK_PRESS=1 (press facing a blocked walk) and lanes off the door (AVOID_LINKS=1).
cd "$(dirname "$0")/.."
while kill -0 "${WAITPID:-0}" 2>/dev/null; do sleep 20; done
export AVOID_LINKS=1 BREAK_PRESS=1
for p in r0c4-r4c4 r2c5-r4c4; do timeout 3600 python3 tools/armdrive.py 73 $p sword1 --sfx=-break 2>&1 | grep '^SUMMARY' | sed "s/^/$p sword1-break /"; done
echo BATCH-E-DONE
