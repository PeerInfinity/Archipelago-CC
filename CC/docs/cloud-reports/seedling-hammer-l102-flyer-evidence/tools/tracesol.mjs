// MEASURE-ONLY: solve the L102 leg at D (env as the sweep), replay the plan on a fresh run, print per tick player, flyer, beam.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(R + 'jsRuntimeSolver.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
const { axeVisitClock, phaseBeamTowerAt } = await import(R + 'dangerMap.js');
const D = Number(process.env.D ?? 0);
const raw = JSON.parse(readFileSync(process.env.CAP, 'utf8').split('\n')[0]).requests[1].request;
raw.staging.seam.time += D; raw.budgetWork = Number(process.env.BUDGET ?? 2560);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(raw);
const levelSource = levelSourceFromAtlas(source.records);
const a = solveAnytime({ ...tape, source, levelSource }, { passes });
console.log('ok', a.ok, a.work, a.ok ? a.plan.solution.length : String(a.message).slice(0, 300));
if (!a.ok) process.exit(0);
const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null });
const tw = run.world.combat.hazards.filter((h) => h.tag === 'beamtower'); const clock = axeVisitClock(run);
const out = [];
for (const [k, held] of a.plan.solution.entries()) { const h0 = run.playerHits.length; run.advance(held); const t = run.ticksCompleted;
  const f = run.chasers.find((c) => c.tag === 'flyer');
  const b = tw.map((h) => { const p = phaseBeamTowerAt(run, h, clock, t); return p.rect ? `B${h.y}:${p.y.toFixed(1)}` : ''; }).join('');
  out.push(`${t} [${[...held].join('+')}] p(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) f(${f?.x.toFixed(1)},${f?.y.toFixed(1)}) ${b}${run.playerHits.length > h0 ? ' HIT ' + run.playerHits.at(-1).id : ''}`); }
console.log(out.join('\n'));
