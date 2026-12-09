// MEASURE-ONLY: wall ms of one solveAnytime per budget (after a warm-up solve), units spent, ms per unit.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, ...ds] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const budgets = (process.env.BUDGETS ?? '640,2560').split(',').map(Number);
function solve(d, budget) {
  const req = JSON.parse(JSON.stringify(row.requests[Number(process.env.REQ ?? 1)].request));
  req.budgetWork = budget; req.staging.seam.time += d;
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
  const levelSource = levelSourceFromAtlas(source.records);
  const t0 = performance.now(); const a = solveAnytime({ ...tape, source, levelSource }, { passes }); const ms = performance.now() - t0;
  return { ok: a.ok, work: a.work, ms: Math.round(ms) };
}
solve(Number(ds[0]), 640);
for (const d of ds.map(Number)) for (const b of budgets) { const r = solve(d, b); console.log(JSON.stringify({ d, budget: b, ...r, msPerUnit: +(r.ms / r.work).toFixed(2) })); }
