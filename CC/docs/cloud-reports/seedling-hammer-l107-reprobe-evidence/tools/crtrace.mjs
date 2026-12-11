// MEASURE-ONLY: solve the captured request under the process env, replay the plan, print player + crusher per tick from T0.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, d = '0', T0 = '300', T1 = '400'] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[0].request)); req.budgetWork = 640; req.staging.seam.time += Number(d);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const levelSource = levelSourceFromAtlas(source.records);
let sol;
if (process.env.TAPE) sol = JSON.parse(readFileSync(process.env.TAPE, 'utf8')).map((k) => new Set(k));
else { const a = solveAnytime({ ...tape, source, levelSource }, { passes }); if (!a.ok) { console.log('refused'); process.exit(0); } sol = a.plan.solution; }
const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
const base = run.ticksCompleted;
for (const [k, held] of sol.entries()) {
  run.advance(held);
  const t = run.ticksCompleted - base;
  if (t >= Number(T0) && t <= Number(T1)) {
    const cr = [...(run.entities('crushers') ?? new Map())].map(([id, c]) => `${id}:${c.x},${c.y}`).join(' ');
    console.log(t, run.level, run.state.x.toFixed(1), run.state.y.toFixed(1), [...held].join(''), 'parked', run.entities('crushersParked'), cr, 'hits', run.playerHits.length);
  }
}
if (process.env.DUMP) require('fs');
