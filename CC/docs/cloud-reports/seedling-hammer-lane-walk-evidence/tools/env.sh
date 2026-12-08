export CAP=../cap/reqA.jsonl REQ=1 PREFIX=axe PLANNER='[[136,72],[136,136],[104,136],[104,248],[200,248],[200,152],[312,152],[304,144]]' LEG0='[[136,136],[104,136],[104,232]]' LEG1='[[104,248],[200,248],[200,232]]' LEG2='[[200,152],[312,152],[304,144]]'
for kv in $(cat ../ev/setA.txt | tr ';' ' '); do export "$kv"; done; export SEEDLING_AXE_PARTIAL_STALL=1 SEEDLING_PHASE_SERIES_PARTIAL=1
