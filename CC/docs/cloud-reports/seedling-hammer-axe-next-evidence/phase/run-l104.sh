cd /home/user/Archipelago-CC
K='level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144'
run() { arm=$1; envf=$2; a=$3; b=$4; ( for kv in $(tr ';' ' ' < $envf); do export "$kv"; done; node $S/tools/phase.mjs $S/req-$arm.jsonl "$K" $a $b > $S/phase/$arm-$a.jsonl 2> $S/phase/$arm-$a.err ) }
run onwba $S/env-onwba.txt 0 89 & run onwba $S/env-onwba.txt 90 179 & run rp $S/env-onwba-rp.txt 0 89 & run rp $S/env-onwba-rp.txt 90 179 &
wait; echo PHASE-DONE > $S/phase/done
