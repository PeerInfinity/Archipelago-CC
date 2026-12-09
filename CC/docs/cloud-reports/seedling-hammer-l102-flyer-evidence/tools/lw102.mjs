// MEASURE-ONLY (l102-flyer): scripted walks on the L102 leg (`level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`), no
// solver code. Arrival shifted by D. Candidate MODE:
//   start  : stall s0 in 0..S0MAX AT THE ARRIVAL (outside the flyer's leash), LEG0 to the doorstep plain, a doorstep stall
//            s1 in 0..S1MAX, the row with BEAM_WALL_LANE's module steer;
//   early  : no doorstep stance: LEG0 goes straight into the row ([200,152],[200,248]) after s0, the row walked with the
//            steer (its holds are the only waits), s0 in 0..S0MAX;
//   pace   : LEG0 plain to the doorstep, then a PACED wait of s1 ticks (up/down the column by PACE px) instead of a stand,
//            then the row with the steer.
// Then the rest (LEG2) after a stall s2 in 0..S2MAX, plain. Every candidate is driven on a FRESH run; its hits are the
// verdict. Prints per D: row-clean (the row crossed hitless to its end), ok (reached GOAL), and the hit tally.
const ROOT = '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs');
const SB = await import(R + 'solverBot.js');
const { axeVisitClock } = await import(R + 'dangerMap.js');
const WLM = process.env.SCRATCH ? await import('./wallsteer102.mjs') : await import(R + 'beamWallLane.js');
const { plannerObstacleAt: POA } = await import(R + 'botDriverV2.js');
const steerOf = (run, wps) => { const po = SB.solverPlanOpts(run, new Set(), {}); const towers = (run.world.combat?.hazards ?? []).filter((x) => x.tag === 'beamtower');
  return WLM.beamWallLaneSteer(run, towers, axeVisitClock(run), 1, wps, (x, y) => POA(run.world, x, y, null, po) === null); };
const D = Number(process.env.D ?? 0); const MODE = process.env.MODE ?? 'start';
const S0MAX = Number(process.env.S0MAX ?? 61), S1MAX = Number(process.env.S1MAX ?? 20), S2MAX = Number(process.env.S2MAX ?? 40);
const PACE = Number(process.env.PACE ?? 24); const GOAL = Number(process.env.GOAL ?? 104); const STEER = process.env.STEER !== '0';
const pts = (a) => a.map(([x, y]) => ({ x, y }));
const DOOR = pts([[200, 152], [200, 232]]); const EARLY = pts([[200, 152], [200, 248]]);
const ROW = pts(JSON.parse(process.env.ROW ?? '[[200,248],[104,248],[104,232]]'));
const ROW_E = pts([[104, 248], [104, 232]]);
const LEG2 = pts(JSON.parse(process.env.LEG2 ?? '[[104,136],[136,136],[136,72],[8,72]]'));
const { req, make } = load();
const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
const drive = (keys) => { const r = make(st); for (const k of keys) r.advance(new Set(k)); return r; };
function check(keys) {
  const r = make(st);
  for (let i = 0; i < keys.length; i++) { const h0 = r.playerHits.length; const { transition } = r.advance(new Set(keys[i]));
    if (r.playerHits.length > h0) return { hit: r.playerHits.at(-1).id, t: r.ticksCompleted, i };
    if (transition) return { transition: r.level, i }; }
  return { ok: true, end: { x: r.state.x, y: r.state.y } };
}
const tally = {}; const note = (k) => { tally[k] = (tally[k] ?? 0) + 1; };
const idle = (n) => Array.from({ length: n }, () => []);
function paced(run, n) { // up PACE px and back, repeatedly, for n ticks (the column is a climb: up/down keys)
  const keys = []; let dir = 'up'; const y0 = run.state.y; const r = run;
  for (let i = 0; i < n; i++) { if (dir === 'up' && r.state.y <= y0 - PACE) dir = 'down'; else if (dir === 'down' && r.state.y >= y0) dir = 'up';
    keys.push([dir]); r.advance(new Set([dir])); }
  return keys;
}
const { phaseBeamTowerAt } = await import(R + 'dangerMap.js');
function trace(keys, from) { const r = make(st); const tw = r.world.combat.hazards.filter((h) => h.tag === 'beamtower'); const clock = axeVisitClock(r); const out = [];
  for (let i = 0; i < keys.length; i++) { const h0 = r.playerHits.length; r.advance(new Set(keys[i])); if (i < from) continue; const t = r.ticksCompleted; const f = r.chasers.find((c) => c.tag === 'flyer');
    const b = tw.map((h) => { const p = phaseBeamTowerAt(r, h, clock, t); return p.rect ? ` B${h.y}:${p.y.toFixed(1)}` : ''; }).join('');
    out.push(`${t} [${[...keys[i]].join('+')}] p(${r.state.x.toFixed(1)},${r.state.y.toFixed(1)}) f(${f?.x.toFixed(1)},${f?.y.toFixed(1)})${b}${r.playerHits.length > h0 ? ' HIT ' + r.playerHits.at(-1).id : ''}`); if (r.playerHits.length > h0) break; }
  return out.join('\n'); }
import { readFileSync as RFS } from 'node:fs';
const JR = await import(R + 'jsRuntimeSolver.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const rawReq = JSON.parse(RFS(process.env.CAP, 'utf8').split('\n')[0]).requests[Number(process.env.REQ ?? 1)].request;
rawReq.staging.seam.time += D; rawReq.budgetWork = Number(process.env.REST_BUDGET ?? 2560);
const { passes: P0 = JR.ANYTIME_PASSES, source: SRC, live: _l, ...TAPE } = restoreRequest(rawReq);
const LS = levelSourceFromAtlas(SRC.records);
let restTries = 0; const restLog = [];
function solveRest(keys) { // the solver's own answer for the rest, from the scripted prefix
  restTries += 1;
  const perTick = keys.map((k) => new Set(k));
  const run = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: TAPE.equips ?? null });
  const a = JR.solveAnytime({ ...TAPE, perTick, live: JR.liveOf(run), source: SRC, levelSource: LS }, { passes: P0 });
  if (!a.ok) { restLog.push(String(a.message).match(/— (hazard:\S+|\S+)/)?.[1] ?? String(a.message).slice(0, 60)); return null; }
  const r2 = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: TAPE.equips ?? null });
  const h0 = r2.playerHits.length, dd = r2.playerDeaths.length;
  for (const [k, held] of a.plan.solution.entries()) { const e = a.plan.equipsAt?.get(k); if (e !== undefined) r2.equipNow(e); r2.advance(held); }
  const v = { work: a.work, ticks: keys.length + a.plan.solution.length, hits: r2.playerHits.length - h0, deaths: r2.playerDeaths.length - dd, level: r2.level };
  restLog.push(v); return v.hits === 0 && v.deaths === 0 && v.level === GOAL ? v : null;
}
let sol = null, rowClean = 0, rowFirst = null; const cleanList = []; let tried = 0;
const s1max = MODE === 'early' ? 0 : S1MAX;
outer: for (let s0 = 0; s0 <= S0MAX; s0 += 1) {
  const k0 = idle(s0);
  const b0 = drive(k0);
  const w0 = SB.previewWalk(b0, MODE === 'early' ? EARLY : DOOR, 1, {});
  const kd = [...k0, ...w0.samples.map((s) => s.held)];
  const c0 = check(kd); if (c0.hit) { note('leg0:' + c0.hit); continue; }
  for (let s1 = 0; s1 <= s1max; s1 += (MODE === 'pace' ? 4 : 1)) {
    tried += 1;
    let k1s;
    if (MODE === 'pace') { const b = drive(kd); k1s = [...kd, ...paced(b, s1)]; } else k1s = [...kd, ...idle(s1)];
    const b1 = drive(k1s);
    const wps = MODE === 'early' ? ROW.slice(1) : ROW;
    const w1 = SB.previewWalk(b1, wps, 1, STEER ? { steer: steerOf(b1, wps) } : {});
    const k1 = [...k1s, ...w1.samples.map((s) => s.held)];
    const c1 = check(k1);
    if (process.env.TRACE) { console.log(`s0=${s0} s1=${s1}`); console.log(trace(k1, Number(process.env.TRACE_FROM ?? 0))); }
    if (c1.hit) { note('row:' + c1.hit + (c1.i < k1s.length ? '(pre)' : '')); continue; }
    if (c1.transition !== undefined || w1.truncated) { note('row:' + (w1.truncated?.kind ?? 'transition')); continue; }
    rowClean += 1; if (!rowFirst) rowFirst = [s0, s1]; cleanList.push(s1 ? `${s0}.${s1}` : s0);
    if (process.env.REST === 'solve') { if (restTries >= Number(process.env.REST_TRIES ?? 4)) continue; const v = solveRest(k1); if (v) { sol = [s0, s1, v]; break outer; } continue; }
    const b2 = drive(k1);
    for (let s2 = 0; s2 <= S2MAX; s2 += 1) {
      const w2 = SB.previewWalk(b2, LEG2, 1, s2 ? { stall: { at: 0, ticks: s2 } } : {});
      const c2 = check([...k1, ...w2.samples.map((s) => s.held)]);
      if (c2.hit) { if (s2 === 0) note('rest:' + c2.hit); continue; }
      if (c2.transition === GOAL) { sol = [s0, s1, s2]; break outer; }
    }
    if (process.env.FIRST_ROW) break outer;
  }
}
console.log(JSON.stringify({ D, MODE, ok: !!sol, stalls: sol, rowClean, cleanList, tried, tally, restLog }));
