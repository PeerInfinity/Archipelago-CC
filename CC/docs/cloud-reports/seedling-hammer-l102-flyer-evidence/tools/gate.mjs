// MEASURE-ONLY: the leash arm's walk (corridor plain to the doorstep, steer after) at stall S, driven on a fresh run.
const ROOT = '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs'); const SB = await import(R + 'solverBot.js');
const { axeVisitClock } = await import(R + 'dangerMap.js'); const WLM = await import(R + 'beamWallLane.js'); const G = await import(R + 'wallLaneLeashStall.js');
const { plannerObstacleAt: POA } = await import(R + 'botDriverV2.js');
const D = Number(process.env.D ?? 5); const STRIKE = process.env.STRIKE === '1';
const wps = JSON.parse(process.env.WPS).map(([x, y]) => ({ x, y })); const k = Number(process.env.K);
const { req, make } = load(); const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
for (const s of process.env.SS.split(',').map(Number)) {
  const run = make(st); const po = SB.solverPlanOpts(run, new Set(), {});
  const steer = WLM.beamWallLaneSteer(run, run.world.combat.hazards.filter((h) => h.tag === 'beamtower'), axeVisitClock(run), 1, wps, (x, y) => POA(run.world, x, y, null, po) === null);
  const walk = SB.previewWalk(run, wps, 1, { ...(STRIKE ? { strike: SB.strikePolicyFor(run, {}) } : {}), steer: G.gatedSteer(steer, wps.slice(0, k + 1), 1), ...(s ? { stall: { at: 0, ticks: s } } : {}) });
  const r = make(st); let hit = null;
  for (const sm of walk.samples) { const h0 = r.playerHits.length; r.advance(new Set(sm.held)); if (r.playerHits.length > h0) { hit = `${r.playerHits.at(-1).id}@${r.ticksCompleted}(${r.state.x.toFixed(0)},${r.state.y.toFixed(0)})`; break; } }
  console.log(s, walk.truncated?.kind, hit, walk.samples.length);
}
