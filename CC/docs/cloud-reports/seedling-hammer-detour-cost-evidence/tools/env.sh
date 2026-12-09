# source me: set A + the brief's switches
for kv in $(cat /tmp/claude-0/s/906214536437/scratchpad/setA.txt | tr ';' ' '); do export "$kv"; done
export SEEDLING_AXE_PARTIAL_STALL=1 SEEDLING_PHASE_SERIES_PARTIAL=1 SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=1 SEEDLING_PARTIAL_DODGE_REPROBE=1
