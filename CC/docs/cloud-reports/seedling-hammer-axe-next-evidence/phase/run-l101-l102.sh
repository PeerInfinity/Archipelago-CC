cd /home/user/Archipelago-CC
run() { arm=$1; envf=$2; key=$3; tag=$4; ( for kv in $(tr ';' ' ' < $envf); do export "$kv"; done; node $S/tools/phase.mjs $S/req-$arm.jsonl "$key" 0 179 > $S/phase/$tag-$arm-0.jsonl 2> $S/phase/$tag-$arm.err ) }
A='level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64'; B='level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96'
run onwba $S/env-onwba.txt "$A" l102 & run rp $S/env-onwba-rp.txt "$A" l102 & run onwba $S/env-onwba.txt "$B" l101 & run rp $S/env-onwba-rp.txt "$B" l101 &
wait; echo done > $S/phase/done2
