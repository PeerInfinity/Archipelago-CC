#!/bin/bash
cd "$(dirname "$0")/.."
while kill -0 "${WAITPID:-0}" 2>/dev/null; do sleep 20; done
node tools/wl.mjs --play=rows/L72.r0c11-r6c17-hand --tapes=h.W0.u0.R220.D210,h.W0.u14.R220.D210,h.W0.u14.R235.D190,h.W60.u14.R220.D210,h.W0.u14.R200.D170 --repeat=1 2>&1 | grep '^ROW' > rows/L72.r0c11-r6c17-hand/play.txt
echo BATCH-C-DONE
