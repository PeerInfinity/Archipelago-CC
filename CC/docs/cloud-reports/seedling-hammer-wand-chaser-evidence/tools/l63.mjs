import { WAND_CHASER_WINDOW_COUNTS as WWC } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/wandChaserWindow.js';
import { readFileSync } from 'node:fs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { atlasLevelSource } = await import(R + 'levelSource.js');
const { parseTape } = await import(R + 'tapeFormat.js');
const { solveStaging, stagingFromTape } = await import(R + 'tapeRunner.js');
const { liveOf, replayTape, solveFromTape } = await import(R + 'jsRuntimeSolver.js');
const { withContactFidelity } = await import(R + 'contactFidelity.js');
const levelSource = atlasLevelSource();
const tape = parseTape(JSON.parse(readFileSync(R + 'fixtures/tapes/r8-solve-11.json', 'utf8')));
const staging = solveStaging(stagingFromTape(tape));
staging.boot = { level: 63, x: 144, y: 104 };
staging.persistence = (staging.persistence ?? []).filter((r) => r.at === undefined);
staging.seam = { ...staging.seam, items: { ...(staging.seam?.items ?? {}), hasSpear: true, hasWand: true } };
const perTick = [new Set(['primary'])];
const equips = new Map([[0, 1]]);
const WAND_KEYS = { wandShotTrapBodies: true, wandShotEnemyBodies: true };
withContactFidelity(WAND_KEYS, () => {
  const run = replayTape({ staging, perTick, levelSource, equips, scratchPersistence: true });
  let plan;
  try { plan = solveFromTape({ staging, perTick, live: liveOf(run), levelSource, scratchPersistence: true, equips, solverGoal: { kind: 'reach-exit', exit: { x: 0, y: 96 } } }); }
  catch (e) { console.log('REFUSED', String(e.message).slice(0, 400)); return; }
  console.log('SOLVED', plan.solution.length, plan.verbs, JSON.stringify(plan.modelHits), JSON.stringify(plan.forcedHits ?? null).slice(0, 300));
  console.log('WWCOUNTS', JSON.stringify(WWC).slice(0,600));
  const all = [...perTick, ...plan.solution];
  const eq = new Map([...equips, ...[...plan.equipsAt].map(([t, s]) => [t + perTick.length, s])]);
  const r2 = replayTape({ staging, perTick: all, levelSource, equips: eq, scratchPersistence: true });
  console.log('hits', JSON.stringify(r2.ledger('playerHits')));
  console.log('wandChaserHits', JSON.stringify(r2.wandChaserHits.map((w) => ({ t: w.t, id: w.id, landed: w.landed, hits: w.hits, hitsTimer: w.hitsTimer }))));
  console.log('wandShots', JSON.stringify(r2.wandShots.map((s) => [s.t, s.id, s.direction, s.x, s.y, s.pressTick])));
  const ht = r2.ledger('playerHits')[0]?.t;
  if (ht !== undefined) { const ex = plan.expected; for (let t = Math.max(0, ht - 6); t <= Math.min(ex.length - 1, ht + 1); t++) console.log('row', t, JSON.stringify(ex[t]).slice(0, 240), [...(all[t] ?? [])].join('+')); }
});
// the trace: solveSegment directly on a fresh shadow
const SB = await import(R + 'solverBot.js');
const JS = await import(R + 'jsRuntimeSolver.js');
withContactFidelity(WAND_KEYS, () => {
  const run = replayTape({ staging, perTick, levelSource, equips, scratchPersistence: true });
  const forkOf = JS.forkRunFor({ staging, levelSource, scratchPersistence: true, equips, prefixLength: perTick.length });
  const out = SB.solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { x: 0, y: 96 } }], name: 'l63', boot: staging.boot, prefix: perTick.map((s) => new Set(s)), forkRun: forkOf });
  for (const r of out.trace.rows) if (r.tick <= 260) console.log('TR', r.tick, JSON.stringify(r.strategy).slice(0, 200), JSON.stringify(r.goal).slice(0, 120), JSON.stringify(r.obstacle ?? null).slice(0, 100));
});
