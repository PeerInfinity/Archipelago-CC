// MEASURE-ONLY: the pushable fire block's live box over the arrival staging + the OFF plan.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const row = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { solveAnytime, ANYTIME_PASSES, replayTape } = await M('jsRuntimeSolver.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[0].request)); req.budgetWork = 640;
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const levelSource = levelSourceFromAtlas(source.records);
const a = solveAnytime({ ...tape, source, levelSource }, { passes });
console.log('prefix perTick len', tape.perTick.length);
const run = replayTape({ staging: tape.staging, perTick: [], levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
const pos = () => { const b = run.world.solidBoxesForMover(run.liveGeometryOpts(), 'crusher@32,0').find((x) => /pushable/.test(x.id ?? '')); return b ? `${b.x},${b.y}` : 'none'; };
let last = null;
const all = [...tape.perTick, ...a.plan.solution];
console.log('t0', pos());
for (const [i, held] of all.entries()) { run.advance(held); const p = pos(); if (p !== last) { console.log('t', i + 1, p); last = p; } }
console.log('end', all.length, pos());
