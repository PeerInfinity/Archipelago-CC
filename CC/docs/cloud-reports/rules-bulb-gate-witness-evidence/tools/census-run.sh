#!/bin/bash
# $1 = label, $2 = BULB_PROTO value ('' = base)
set -u
W=/tmp/claude-0/s/411806890179/scratchpad/wt; O=/tmp/claude-0/s/411806890179/scratchpad/census/$1; mkdir -p "$O"
cd "$W"
git checkout -q -- frontend/modules/flashPanel/atlases/seedling-playthrough.json frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json frontend/presets/seedling_er/AP_1/AP_1_rules.json
[ -f "$O/../table.json" ] || cp frontend/modules/flashPanel/atlases/seedling-playthrough-derived-rules.json "$O/../table.json"
if [ "${3:-notable}" = notable ]; then rm -f frontend/modules/flashPanel/atlases/seedling-playthrough-derived-rules.json; fi
BULB_PROTO="$2" node scripts/procgen/make-seedling-playthrough-rules.mjs --quiet > "$O/rules.log" 2>&1; echo "rules exit $?" >> "$O/rules.log"
BULB_PROTO="$2" node scripts/procgen/make-seedling-er-preset.mjs > "$O/er.log" 2>&1; echo "er exit $?" >> "$O/er.log"
cp frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json "$O/AP_1.json"; cp frontend/presets/seedling_er/AP_1/AP_1_rules.json "$O/ER.json"; cp frontend/modules/flashPanel/atlases/seedling-playthrough.json "$O/atlas.json"
cp "$O/../table.json" frontend/modules/flashPanel/atlases/seedling-playthrough-derived-rules.json
git checkout -q -- frontend/modules/flashPanel/atlases/seedling-playthrough.json frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json frontend/presets/seedling_er/AP_1/AP_1_rules.json
for f in "$O/rules.log" "$O/er.log"; do tail -n 2 "$f"; done
