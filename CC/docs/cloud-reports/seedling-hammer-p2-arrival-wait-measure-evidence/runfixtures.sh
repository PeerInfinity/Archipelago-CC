#!/bin/bash
# runfixtures.sh <requests.jsonl (enumerate.mjs)> <out.jsonl> [parallel=4] — one fixture-cell.mjs process per request.
cd "$(git rev-parse --show-toplevel)"
E=CC/docs/cloud-reports/seedling-hammer-p2-arrival-wait-measure-evidence
python3 -c "
import json,sys
for l in open(sys.argv[1]):
    r=json.loads(l); print(r['file'], r['path'], r['id'])" "$1" | xargs -P "${3:-4}" -L 1 bash -c 'timeout 3600 node '"$E"'/fixture-cell.mjs "$0" "$1" "$2" > '"$2"'.part.$$ 2>> '"$2"'.err || echo "{\"id\":\"$2\",\"file\":\"$0\",\"path\":\"$1\",\"error\":\"exit $?\"}" >> '"$2"'.part.$$; cat '"$2"'.part.$$ >> '"$2"'; rm -f '"$2"'.part.$$'
