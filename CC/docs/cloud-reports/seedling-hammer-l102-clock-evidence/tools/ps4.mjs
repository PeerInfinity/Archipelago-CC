// MEASURE-ONLY (beam tower): phasesweep.mjs generalised — the captured request (file, index REQ) with its arrival's
// Game.time shifted by d, solved as the page does (BUDGETS, default 640 then 2560); the plan replayed on a fresh run
// for its hits; the switches' counts. BIG=<budget> also solves the refusals once at that budget (room vs budget).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC';
const [file, d0, d1] = process.argv.slice(2);
const REQ = Number(process.env.REQ ?? 1);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const PS = await import(`${ROOT}/frontend/modules/seedlingDemo/axePartialStall.js`);
const SP = await import(`${ROOT}/frontend/modules/seedlingDemo/phaseSeriesPartial.js`).catch(() => null);
const WL = await import(`${ROOT}/frontend/modules/seedlingDemo/beamWallLane.js`).catch(() => null);
const LS2 = await import(`${ROOT}/frontend/modules/seedlingDemo/wallLaneLeashStall.js`).catch(() => null);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
globalThis.__WLLS_DEBUG = process.env.DBG ? [] : undefined;
globalThis.__WLLS_FS = await import('node:fs');
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const budgets = (process.env.BUDGETS ?? '640,2560').split(',').map(Number);
function solve(d, budget) {
  const req = JSON.parse(JSON.stringify(row.requests[REQ].request));
  req.budgetWork = budget; req.staging.seam.time += d;
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
  const levelSource = levelSourceFromAtlas(source.records);
  PS.resetAxePartialStallCounts(); SP?.resetPhaseSeriesPartialCounts(); WL?.resetBeamWallLaneCounts(); LS2?.resetWallLaneLeashStallCounts();
  const a = solveAnytime({ ...tape, source, levelSource }, { passes });
  const out = { budget, ok: a.ok, work: a.work, axeKept: PS.AXE_PARTIAL_STALL_COUNTS.kept,
    series: SP ? { asked: SP.PHASE_SERIES_PARTIAL_COUNTS.asked, kept: SP.PHASE_SERIES_PARTIAL_COUNTS.kept, driven: SP.PHASE_SERIES_PARTIAL_COUNTS.driven } : null,
    wall: WL?.BEAM_WALL_LANE.enabled ? { asked: WL.BEAM_WALL_LANE_COUNTS.asked, kept: WL.BEAM_WALL_LANE_COUNTS.kept, driven: WL.BEAM_WALL_LANE_COUNTS.driven, ...(process.env.ROWS ? { rows: WL.BEAM_WALL_LANE_COUNTS.rows } : {}) } : undefined,
    leash: LS2?.WALL_LANE_LEASH_STALL.enabled ? { asked: LS2.WALL_LANE_LEASH_STALL_COUNTS.asked, unsafe: LS2.WALL_LANE_LEASH_STALL_COUNTS.unsafe, previews: LS2.WALL_LANE_LEASH_STALL_COUNTS.previews, reachable: LS2.WALL_LANE_LEASH_STALL_COUNTS.reachable, passed: LS2.WALL_LANE_LEASH_STALL_COUNTS.passed, solves: LS2.WALL_LANE_LEASH_STALL_COUNTS.solves, cutTried: LS2.WALL_LANE_LEASH_STALL_COUNTS.cutTried, cutSolved: LS2.WALL_LANE_LEASH_STALL_COUNTS.cutSolved, cwork: LS2.WALL_LANE_LEASH_STALL_COUNTS.work, kept: LS2.WALL_LANE_LEASH_STALL_COUNTS.kept, driven: LS2.WALL_LANE_LEASH_STALL_COUNTS.driven, ...(process.env.ROWS ? { rows: LS2.WALL_LANE_LEASH_STALL_COUNTS.rows } : {}) } : undefined };
  if (a.ok) {
    const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
    const h0 = run.playerHits.length; const dd = run.playerDeaths.length;
    for (const [k, held] of a.plan.solution.entries()) { const s = a.plan.equipsAt?.get(k); if (s !== undefined) run.equipNow(s); run.advance(held); }
    Object.assign(out, { ticks: a.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - dd, level: run.level, answer: sha(JSON.stringify(a.plan.solution.map((k) => [...k]))) });
  } else {
    const m = String(a.message ?? '');
    out.why = m.match(/danger at \([^)]*\) — (hazard:\S+|\S+)/)?.[1] ?? m.slice(0, 80);
    out.deadline = /DEADLINE/.test(m) || /stopped at the deadline/.test(m);
    if (process.env.MSG) out.msg = m.slice(0, Number(process.env.MSG));
    out.from = m.match(/from tile \((\d+,\d+)\)/)?.[1] ?? null;
  }
  return out;
}
for (let d = Number(d0); d <= Number(d1); d += 1) {
  let out = null;
  for (const b of budgets) { out = solve(d, b); if (out.ok) break; }
  const row2 = { d, ...out };
  if (!out.ok && process.env.BIG) row2.big = solve(d, Number(process.env.BIG));
  console.log(JSON.stringify(row2));
}
if (process.env.DBG) console.error(JSON.stringify(globalThis.__WLLS_DEBUG));
