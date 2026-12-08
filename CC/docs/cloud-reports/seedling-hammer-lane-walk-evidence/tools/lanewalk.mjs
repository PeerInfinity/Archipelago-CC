// MEASURE-ONLY (lane walk): arrival shifted by D, the kept axe partial as prefix (pockethop's PREFIX=axe), then
// LEG0 walked plain, a doorstep stall s1 in 0..SMAX, LEG1 walked with the wall-side lane steer (STEER=0: plain),
// then LEG2 after a stall s2 in 0..S2MAX. Each candidate is driven on a FRESH run; hits on that run are the verdict.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs');
const SB = await import(R + 'solverBot.js');
const { axeVisitClock } = await import(R + 'dangerMap.js');
const { wallLaneSteer: scratchSteer } = await import('./wallsteer.mjs');
const WLM = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/beamWallLane.js');
const { plannerObstacleAt: POA } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/botDriverV2.js');
const SBX = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/solverBot.js');
const wallLaneSteer = process.env.MODSTEER ? (run, towers, clock, tol, wps) => { const po = SBX.solverPlanOpts(run, new Set(), {}); return WLM.beamWallLaneSteer(run, towers, clock, tol, wps, (x, y) => POA(run.world, x, y, null, po) === null); } : scratchSteer;
const D = Number(process.env.D ?? 0); const SMAX = Number(process.env.SMAX ?? 61); const S2MAX = Number(process.env.S2MAX ?? 40);
const GOAL = Number(process.env.GOAL ?? 102); const STEER = process.env.STEER !== '0';
const pts = (a) => a.map(([x, y]) => ({ x, y }));
const LEG0 = pts(JSON.parse(process.env.LEG0)), LEG1 = pts(JSON.parse(process.env.LEG1)), LEG2 = pts(JSON.parse(process.env.LEG2));
const LEG1W = LEG1;
const { req, make } = load();
const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
let prefix = [];
if (process.env.PREFIX === 'axe') {
  const { solveAnytime, ANYTIME_PASSES } = await import(R + 'jsRuntimeSolver.js');
  const PS = await import(R + 'axePartialStall.js');
  const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
  const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
  const raw = JSON.parse(readFileSync(process.env.CAP, 'utf8').split('\n')[0]).requests[Number(process.env.REQ ?? 1)].request;
  raw.staging.seam.time += D; raw.budgetWork = 2560;
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(raw);
  PS.resetAxePartialStallCounts();
  PS.withAxePartialStall(true, () => solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) }, { passes }));
  const kept = PS.AXE_PARTIAL_STALL_COUNTS.rows[0];
  const wps = pts(JSON.parse(process.env.PLANNER));
  const first = SB.previewWalk(make(st), wps, 1, { stall: { at: kept.at, ticks: kept.ticks } });
  prefix = first.samples.slice(0, kept.at + kept.ticks).map((s) => s.held);
}
const drive = (keys) => { const r = make(st); for (const k of keys) r.advance(new Set(k)); return r; };
function check(keys, from) {
  const r = make(st);
  for (let i = 0; i < keys.length; i++) { const h0 = r.playerHits.length; const { transition } = r.advance(new Set(keys[i]));
    if (r.playerHits.length > h0) return { hit: `${r.playerHits.at(-1).id}@${r.ticksCompleted}`, i, pre: i < from };
    if (transition) return { transition: r.level, i }; }
  return { ok: true, end: { x: r.state.x, y: r.state.y } };
}
const tally = {}; const note = (k) => { tally[k] = (tally[k] ?? 0) + 1; };
const r0 = drive(prefix);
const w0 = SB.previewWalk(r0, LEG0, 1, {});
const k0 = [...prefix, ...w0.samples.map((s) => s.held)];
let sol = null; let leg1Clean = 0;
for (let s1 = 0; s1 <= SMAX && !sol; s1 += 1) {
  const base = drive(k0);
  const k1s = [...k0, ...Array.from({ length: s1 }, () => [])];
  const b1 = s1 ? drive(k1s) : base;
  const towers = (b1.world.combat?.hazards ?? []).filter((x) => x.tag === 'beamtower');
  const steer = STEER ? wallLaneSteer(b1, towers, axeVisitClock(b1), 1, LEG1W) : null;
  const w1 = SB.previewWalk(b1, LEG1W, 1, steer ? { steer } : {});
  const k1 = [...k1s, ...w1.samples.map((s) => s.held)];
  const c1 = check(k1, k0.length);
  if (c1.hit) { note('leg1:' + c1.hit.replace(/@\d+$/, '')); continue; }
  if (c1.transition !== undefined || w1.truncated) { note('leg1:' + (w1.truncated?.kind ?? 'transition')); continue; }
  leg1Clean += 1;
  const b2 = drive(k1);
  for (let s2 = 0; s2 <= S2MAX; s2 += 1) {
    const w2 = SB.previewWalk(b2, LEG2, 1, s2 ? { stall: { at: 0, ticks: s2 } } : {});
    const c2 = check([...k1, ...w2.samples.map((s) => s.held)], k1.length);
    if (c2.hit) { if (s2 === 0) note('leg2:' + c2.hit.replace(/@\d+$/, '')); continue; }
    if (c2.transition === GOAL) { sol = [s1, s2]; break; }
  }
}
console.log(JSON.stringify({ D, ok: !!sol, stalls: sol, leg1Clean, steer: STEER, tally }));
