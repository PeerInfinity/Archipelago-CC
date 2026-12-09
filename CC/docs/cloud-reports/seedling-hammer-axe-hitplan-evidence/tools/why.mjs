// MEASURE-ONLY. Needs a TEMPORARY per-reason counter (globalThis.__AXPR) inside axePartialOf; the committed module has none.
// MEASURE-ONLY: phase.mjs's solve at one d and budget, then prints the axePartialOf rejection counters.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, key, dS, bS] = process.argv.slice(2);
let row = null;
for (const l of readFileSync(file, 'utf8').split('\n')) { if (!l || !l.includes(key)) continue; const r = JSON.parse(l); if (r.key === key) { row = r; break; } }
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[0].request));
req.budgetWork = Number(bS); req.staging.seam.time += Number(dS);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const a = solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) }, { passes });
console.log(JSON.stringify({ d: Number(dS), ok: a.ok, work: a.work, why: globalThis.__AXPR ?? {} }));
