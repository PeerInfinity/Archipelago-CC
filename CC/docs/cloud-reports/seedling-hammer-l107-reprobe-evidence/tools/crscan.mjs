// MEASURE-ONLY: replay the OFF plan; per tick, the danger map's crusher verdict vs scanCrusher at the run's own inputs.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, T0 = '300', T1 = '385'] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { solveAnytime, ANYTIME_PASSES, replayTape } = await M('jsRuntimeSolver.js');
const { crusherDanger } = await M('dangerMap.js');
const { scanCrusher, detectionRects } = await M('crusher.js');
const { playerBoxAt } = await M('playerPhysicsV2.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[0].request)); req.budgetWork = 640;
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const levelSource = levelSourceFromAtlas(source.records);
const a = solveAnytime({ ...tape, source, levelSource }, { passes });
const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
const base = run.ticksCompleted;
const c0 = [...run.entities('crushers')][0][1];
console.log('crusher entity', JSON.stringify(c0), 'lanes', JSON.stringify(detectionRects({ x: c0.x, y: c0.y }).map((r) => [r.dir, r.x, r.y, r.right, r.bottom])));
for (const held of a.plan.solution) {
  run.advance(held);
  const t = run.ticksCompleted - base;
  if (t < Number(T0) || t > Number(T1) || t % 2) continue;
  const box = playerBoxAt(run.state.x, run.state.y);
  const dm = crusherDanger(run, box).map((x) => x.why.slice(0, 40));
  const c = [...run.entities('crushers')][0][1];
  const solids = run.world.solidBoxesForMover(run.liveGeometryOpts(), 'crusher@32,0');
  const sc = scanCrusher({ x: c.x, y: c.y }, box, { x: run.state.x, y: run.state.y }, solids);
  console.log(t, run.state.x.toFixed(1), run.state.y.toFixed(1), 'box', [box.x, box.y, box.right, box.bottom].map((v) => v.toFixed(1)).join(','), '| dm', JSON.stringify(dm), '| scan', sc.dir, sc.shieldedBy ? 'shield ' + JSON.stringify(sc.shieldedBy).slice(0, 80) : '', '| cr', c.x, c.y);
}
