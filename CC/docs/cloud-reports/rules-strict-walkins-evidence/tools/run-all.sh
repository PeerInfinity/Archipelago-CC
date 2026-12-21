#!/bin/bash
# Every arm of every row, 2 fresh pages each, on the AP-delivered set; then the first arm of each row once on the vanilla
# built-in rooms. Writes runs/<row>-<arm>-<set>-p<n>.json and tapes/<row>-<arm>.tape.json; the console log to runs/run-all.log.
cd "$(dirname "$0")/.."
T=tools/walkin.mjs
for row in $(node $T --list | awk '{print $1}'); do
  for arm in $(node $T --list | awk -v r=$row '$1==r{print $NF}' | tr ',' ' '); do
    node $T --row=$row --arm=$arm --pages=2 --set=delivered --out=runs
  done
done
for ra in L25-r2c7:N1-down-x102 L25-r3c2:N1-down-x104 L11-r0c2:N1-down-centre L38-r0c9:N1-down-centre L101-r4c9:yes L60-r5c9:yes; do
  node $T --row=${ra%%:*} --arm=${ra#*:} --pages=1 --set=vanilla --out=runs
done
mv runs/*.tape.json tapes/
