import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const fx = JSON.parse(gunzipSync(readFileSync('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/fixtures/hammer-l103-axe/l103-leg-request.json.gz')).toString());
const row = JSON.parse(readFileSync(process.argv[2], 'utf8').split('\n')[0]);
const a = JSON.stringify(fx.request), b = JSON.stringify(row.requests[1].request);
console.log('fixture == reqA request[1]:', a === b, fx.request.staging.seam.time, row.requests[1].request.staging.seam.time, Object.keys(fx));
