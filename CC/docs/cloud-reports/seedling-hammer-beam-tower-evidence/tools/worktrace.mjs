// MEASURE-ONLY: one shifted solve; dump the ladder rows (rung, previews, stall, partial) the answer carries.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, d, b] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[Number(process.env.REQ ?? 1)].request)); req.budgetWork = Number(b ?? 2560); req.staging.seam.time += Number(d);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const a = solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) }, { passes });
console.log('ok', a.ok, 'work', a.work, 'keys', Object.keys(a), a.plan ? Object.keys(a.plan) : '');
const esc = a.plan?.escalations ?? a.escalations ?? a.plan?.trace ?? [];
for (const e of (Array.isArray(esc) ? esc : [])) console.log(JSON.stringify(e).slice(0, 300));
