// MEASURE-ONLY: rows 2 and 3 of hammerL107Reprobe.test.js, against the tree at ROOT (the prototype fix flips both).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const ROOT = process.env.ROOT;
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const ROW = JSON.parse(gunzipSync(readFileSync(`${ROOT}/frontend/modules/seedlingDemo/fixtures/hammer-l107-reprobe/l107-leg-request.json.gz`)).toString());
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { withContactFidelity } = await M('contactFidelity.js');
const { crusherDanger } = await M('dangerMap.js');
const { ANYTIME_PASSES, replayTape, solveAnytime } = await M('jsRuntimeSolver.js');
const { playerBoxAt } = await M('playerPhysicsV2.js');
const solve = () => { const req = JSON.parse(JSON.stringify(ROW.request)); req.budgetWork = 640;
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req); const levelSource = levelSourceFromAtlas(source.records);
  return { a: solveAnytime({ ...tape, source, levelSource }, { passes }), tape, levelSource }; };
const rp = withContactFidelity({ partialDodgeReprobe: true }, solve).a;
console.log('row2 reprobe: ok', rp.ok, 'work', rp.work, rp.ok ? '' : String(rp.message).slice(0, 120));
const { a, tape, levelSource } = solve();
const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
const lv = run.level; let priced = 0;
for (const held of a.plan.solution) { run.advance(held); if (run.level !== lv) break; if (crusherDanger(run, playerBoxAt(run.state.x, run.state.y)).some((d) => d.kind === 'crusher')) priced += 1; }
console.log('row3 priced ticks', priced);
