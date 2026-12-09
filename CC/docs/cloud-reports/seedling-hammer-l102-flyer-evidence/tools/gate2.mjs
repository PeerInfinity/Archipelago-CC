// MEASURE-ONLY: per stall at the stance, the leash arm's walk (plain to the doorstep, steered after): clean to the exit
// of the beam's reach? the whole walk's first REAL hit after that; and the solver's own answer for the rest from the exit.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs'); const SB = await import(R + 'solverBot.js');
const { axeVisitClock, phaseHazardCanReach } = await import(R + 'dangerMap.js'); const { playerBoxAt } = await import(R + 'playerPhysicsV2.js');
const WLM = await import(R + 'beamWallLane.js'); const G = await import(R + 'wallLaneLeashStall.js');
const { plannerObstacleAt: POA } = await import(R + 'botDriverV2.js'); const JR = await import(R + 'jsRuntimeSolver.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js'); const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const D = Number(process.env.D); const wps = JSON.parse(process.env.WPS).map(([x, y]) => ({ x, y })); const k = Number(process.env.K);
const { req, make } = load(); const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
const raw = JSON.parse(readFileSync(process.env.CAP, 'utf8').split('\n')[0]).requests[1].request; raw.staging.seam.time += D; raw.budgetWork = 2560;
const { passes: P0 = JR.ANYTIME_PASSES, source: SRC, live: _l, ...TAPE } = restoreRequest(raw); const LS = levelSourceFromAtlas(SRC.records);
const rest = (perTick) => { const run = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null });
  const a = JR.solveAnytime({ ...TAPE, perTick, live: JR.liveOf(run), source: SRC, levelSource: LS }, { passes: P0 }); if (!a.ok) return 'R:' + (String(a.message).match(/— (hazard:\S+|\S+)/)?.[1] ?? '?');
  const r2 = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null }); const h0 = r2.playerHits.length;
  for (const [i, held] of a.plan.solution.entries()) { const e = a.plan.equipsAt?.get(i); if (e !== undefined) r2.equipNow(e); r2.advance(held); }
  return r2.playerHits.length === h0 && r2.level === 104 ? 'SOLVED' : 'BAD'; };
const out = []; let tries = 0;
for (let s = 0; s < Number(process.env.SMAX ?? 180); s += 1) {
  const run = make(st); const po = SB.solverPlanOpts(run, new Set(), {}); const tw = run.world.combat.hazards.filter((h) => h.tag === 'beamtower');
  const steer = WLM.beamWallLaneSteer(run, tw, axeVisitClock(run), 1, wps, (x, y) => POA(run.world, x, y, null, po) === null);
  const walk = SB.previewWalk(run, wps, 1, { strike: SB.strikePolicyFor(run, {}), steer: G.gatedSteer(steer, wps.slice(0, k + 1), 1), ...(s ? { stall: { at: 0, ticks: s } } : {}) });
  const b = tw.find((h) => h.y === 248); const inR = (sm) => phaseHazardCanReach(b, playerBoxAt(sm.x, sm.y), run.world.world);
  const enter = walk.samples.findIndex((sm) => (sm.wp ?? 0) > k && inR(sm)); const exit = enter < 0 ? -1 : walk.samples.findIndex((sm, i) => i > enter && !inR(sm));
  const r = make(st); let hit = null; let hitI = -1;
  for (let i = 0; i < walk.samples.length; i++) { const h0 = r.playerHits.length; r.advance(new Set(walk.samples[i].held)); if (r.playerHits.length > h0) { hit = r.playerHits.at(-1).id; hitI = i; break; } }
  if (exit < 0 || (hitI >= 0 && hitI <= exit)) continue;
  const rs = tries++ < Number(process.env.TRIES ?? 6) ? rest(walk.samples.slice(0, exit + 1).map((sm) => new Set(sm.held))) : '-';
  out.push(`${s}: exit ${exit} then ${hit ?? 'CLEAN'}@${hitI} rest ${rs}`);
}
console.log(`D=${D}\n` + out.join('\n'));
