// MEASURE-ONLY: the wall-lane arm's preview emulated at the arrival: previewWalk(corridor, steer, stall {at:0,ticks}) for
// ticks in 0..TMAX; each walk driven on a FRESH run (its hits are the verdict). Reports per stall: truncated kind, first hit.
const ROOT = '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs');
const SB = await import(R + 'solverBot.js');
const { axeVisitClock } = await import(R + 'dangerMap.js');
const WLM = process.env.SCRATCH ? await import('./wallsteer102.mjs') : await import(R + 'beamWallLane.js');
const { plannerObstacleAt: POA } = await import(R + 'botDriverV2.js');
const D = Number(process.env.D ?? 0); const TMAX = Number(process.env.TMAX ?? 240); const TOL = Number(process.env.TOL ?? 1);
const CORR = JSON.parse(process.env.CORR ?? '[[200,152],[200,248],[104,248],[104,136],[136,136],[136,72],[8,72]]').map(([x, y]) => ({ x, y }));
const { req, make } = load(); const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
const out = []; const JR = await import(R + 'jsRuntimeSolver.js'); const { readFileSync } = await import('node:fs');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js'); const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const rawReq = JSON.parse(readFileSync(process.env.CAP, 'utf8').split('\n')[0]).requests[1].request; rawReq.staging.seam.time += D; rawReq.budgetWork = 2560;
const { passes: P0 = JR.ANYTIME_PASSES, source: SRC, live: _l, ...TAPE } = restoreRequest(rawReq); const LS = levelSourceFromAtlas(SRC.records);
let rests = 0; let solved = null;
function solveRest(perTick) { rests += 1; const run = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null });
  const a = JR.solveAnytime({ ...TAPE, perTick, live: JR.liveOf(run), source: SRC, levelSource: LS }, { passes: P0 }); if (!a.ok) return 'refused';
  const r2 = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null }); const h0 = r2.playerHits.length;
  for (const [k, held] of a.plan.solution.entries()) { const e = a.plan.equipsAt?.get(k); if (e !== undefined) r2.equipNow(e); r2.advance(held); }
  return r2.playerHits.length === h0 && r2.level === 104 ? `SOLVED ${perTick.length + a.plan.solution.length}t` : `bad h${r2.playerHits.length - h0} L${r2.level}`; }
const CUTWP = Number(process.env.CUTWP ?? 3), CUTY = Number(process.env.CUTY ?? 232);
for (let s = 0; s <= TMAX; s += Number(process.env.STEP ?? 1)) {
  const run = make(st); const po = SB.solverPlanOpts(run, new Set(), {});
  const towers = run.world.combat.hazards.filter((h) => h.tag === 'beamtower');
  const steer = WLM.beamWallLaneSteer(run, towers, axeVisitClock(run), TOL, CORR, (x, y) => POA(run.world, x, y, null, po) === null);
  const walk = SB.previewWalk(run, CORR, TOL, { strike: SB.strikePolicyFor ? SB.strikePolicyFor(run, {}) : null, steer, ...(s ? { stall: { at: 0, ticks: s } } : {}) });
  const r = make(st); let hit = null; let tr = null;
  let cut = walk.samples.findIndex((sm) => sm.wp >= CUTWP && sm.y <= CUTY); if (cut < 0) cut = walk.samples.length; let k = 0;
  for (const sm of walk.samples) { if (process.env.REST && k++ >= cut) break; const h0 = r.playerHits.length; const { transition } = r.advance(new Set(sm.held)); if (r.playerHits.length > h0) { hit = `${r.playerHits.at(-1).id}@${r.ticksCompleted}(${r.state.x.toFixed(0)},${r.state.y.toFixed(0)})`; break; } if (transition) { tr = r.level; break; } }
  let rs = ''; if (process.env.REST && !hit && cut < walk.samples.length && !solved && rests < Number(process.env.REST_TRIES ?? 3)) { rs = ' REST ' + solveRest(walk.samples.slice(0, cut).map((sm) => new Set(sm.held))); if (rs.includes('SOLVED')) solved = s; }
  else if (process.env.REST && !hit && cut < walk.samples.length) rs = ' CLEANCUT';
  out.push(`${s}:${rs}${walk.truncated?.kind ?? '-'}${hit ? ' HIT ' + hit : ''}${tr ? ' X' + tr : ''} n${walk.samples.length} end(${r.state.x.toFixed(0)},${r.state.y.toFixed(0)})`);
}
console.log(`D=${D}\n` + out.join('\n'));
