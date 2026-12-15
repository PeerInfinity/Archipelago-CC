// Measure-only probe (slice seedling-hammer-l63-measure): replay one captured leg-37 request of S1 (re-measure-10) at
// whatever switches the environment sets. Run from the repo root:
//   node CC/docs/cloud-reports/seedling-hammer-l63-measure/step1-replay.mjs <i> [budgetWork]
// i=7 is the page's 640 attempt in L63, i=8 its held retry at 2560. Switches: SEEDLING_<NAME>=0|1.
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { replayOnce } from '../../../../scripts/procgen/replay-seedling-solve-request.mjs';
const f = new URL('../../../../frontend/modules/seedlingDemo/fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz', import.meta.url);
const legs = gunzipSync(readFileSync(f)).toString().trim().split('\n').map((l) => JSON.parse(l));
const i = Number(process.argv[2]); const b = process.argv[3];
const req = structuredClone(legs.find((l) => l.id === 37).requests.find((r) => r.i === i).request);
if (b) req.budgetWork = Number(b);
const r = await replayOnce(req);
console.log(JSON.stringify({ i, budget: req.budgetWork, WBA: process.env.SEEDLING_WALK_BLADE_ARM ?? 'default', ok: r.ok, kind: r.kind,
    work: r.work, answer: r.answer, ms: r.ms, passes: r.passes, message: r.message }));
