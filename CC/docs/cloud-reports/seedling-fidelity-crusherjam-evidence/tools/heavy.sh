D=/tmp/claude-0/s/179465196740/scratchpad/d3
cd /home/user/Archipelago-CC
while read f; do
  case "$f" in *.train.*) C=vitest.train.config.js;; *) C=vitest.slow.config.js;; esac
  b=$(basename $f .js)
  SEEDLING_CRUSHER_JAM_AWARE=1 timeout 3600 npx vitest run --config $C "$f" --reporter=json --outputFile=$D/h-$b.json > $D/h-$b.log 2>&1
  echo "$f rc=$? $(python3 $D/pairs.py $D/h-$b.json 2>&1)" >> $D/heavy-on.txt
done < $D/heavy.txt
echo DONE >> $D/heavy-on.txt
