#!/bin/bash
# ger_trials — SCRATCH (slice rules-er-rewire-census, Q5): Generate.py over seeds with the GER prototype patched in
# (ger_prototype_patch.py), per player file; prints one verdict line per seed. Run inside the THROWAWAY worktree.
#   bash ger_trials.sh <player-yaml-under-Players/Templates> <first> <last>
yaml="$1"; a="$2"; b="$3"
for s in $(seq "$a" "$b"); do
  log=$(mktemp)
  timeout 900 python Generate.py --weights_file_path "Templates/$yaml" --multi 1 --seed "$s" > "$log" 2>&1 </dev/null
  rc=$?
  pairs=$(grep -c "^\[census GER\] .* => " "$log")
  if grep -q "Could not access required locations" "$log"; then v="FILL-ERROR(unbeatable layout)";
  elif grep -q "EntranceRandomizationError" "$log"; then v="ER-ERROR";
  elif [ $rc -eq 0 ]; then v="OK"; else v="FAIL rc=$rc $(grep -E 'Error' "$log" | tail -1 | cut -c1-120)"; fi
  echo "$yaml seed $s: $v; $pairs pairing line(s)"
  rm -f "$log"
done
