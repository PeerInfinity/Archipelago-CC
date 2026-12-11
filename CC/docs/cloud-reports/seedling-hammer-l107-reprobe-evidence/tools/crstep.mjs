// MEASURE-ONLY: at the OFF plan's first triggered tick, one stepCrusher with the run's solids — what stops it?
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const row = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { solveAnytime, ANYTIME_PASSES, replayTape } = await M('jsRuntimeSolver.js');
const { stepCrusher, crusherRect } = await M('crusher.js');
const { rectsOverlap } = await M('levelWorld.js');
const { playerBoxAt } = await M('playerPhysicsV2.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[0].request)); req.budgetWork = 640;
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const levelSource = levelSourceFromAtlas(source.records);
const a = solveAnytime({ ...tape, source, levelSource }, { passes });
const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
const base = run.ticksCompleted;
for (const held of a.plan.solution) { run.advance(held); if (run.ticksCompleted - base === 322) break; }
const c = [...run.entities('crushers')][0][1];
const boxes = run.world.solidBoxesForMover(run.liveGeometryOpts(), 'crusher@32,0');
const box = playerBoxAt(run.state.x, run.state.y);
const r = stepCrusher({ id: 'crusher@32,0', x: c.x, y: c.y, t: -1 }, { solids: (rr) => boxes.find((b) => rectsOverlap(rr, b)) ?? null, lineSolids: boxes, playerBox: box, playerPoint: { x: run.state.x, y: run.state.y } });
console.log('step', JSON.stringify(r));
console.log('blocker below', JSON.stringify(boxes.filter((b) => rectsOverlap(crusherRect({ x: c.x, y: c.y + 1 }), b))));
