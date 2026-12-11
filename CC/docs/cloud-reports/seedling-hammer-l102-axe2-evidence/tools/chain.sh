#!/bin/bash
S=$S
(cd $S/head && node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum > $S/ev/md5-head.txt); echo MD5 $(cat $S/ev/md5-head.txt)
$S/tools/sweep.sh $S/head l102 headon 4 SEEDLING_WALL_LANE_LEASH_STALL=1 SEEDLING_AXE_DOORSTEP_KEEP=1
$S/tools/sweep.sh $S/head l104 headon 4 SEEDLING_WALL_LANE_LEASH_STALL=1 SEEDLING_AXE_DOORSTEP_KEEP=1
$S/tools/sweep.sh $S/base l102 baseon 4 SEEDLING_WALL_LANE_LEASH_STALL=1
$S/tools/sweep.sh $S/base l104 baseon 4 SEEDLING_WALL_LANE_LEASH_STALL=1
echo CHAIN-END
