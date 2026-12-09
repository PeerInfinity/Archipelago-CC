// MEASURE-ONLY (axe-next): a captured leg request (by KEY) with its arrival's Game.time (staging.seam.time) shifted by
// d, solved as the page does (640, then the held retry at 2560); the plan replayed on a fresh run for its hits.
// node phase.mjs <requests.jsonl> <key> <dFrom> <dTo>    (SEEDLING_* env set as the solve should see it)
// Adapted from seedling-hammer-l103-axe-evidence/tools/phasesweep.mjs: selects the row by key, records the refusal's
// first danger id and the AXE_PARTIAL_STALL / PHASE_SERIES_PARTIAL counts.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = process.env.ROOT_DIR ?? '/home/user/Archipelago-CC';
const [file, key, d0, d1] = process.argv.slice(2);
let row = null;
for (const l of readFileSync(file, 'utf8').split('\n')) { if (!l || !l.includes(key)) continue; const r = JSON.parse(l); if (r.key === key) { row = r; break; } }
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const PS = await import(`${ROOT}/frontend/modules/seedlingDemo/axePartialStall.js`);
const SP = await import(`${ROOT}/frontend/modules/seedlingDemo/phaseSeriesPartial.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const spCounts = () => { const c = Object.values(SP).find((v) => v && typeof v === 'object' && 'kept' in v && !('enabled' in v)); return c ? { spKept: c.kept, spDriven: c.driven } : {}; };
const spReset = Object.entries(SP).find(([k, v]) => typeof v === 'function' && /^reset/.test(k))?.[1];
for (let d = Number(d0); d <= Number(d1); d += 1) {
  let out = null;
  for (const budget of [640, 2560]) {
    const req = JSON.parse(JSON.stringify(row.requests[0].request));
    req.budgetWork = budget;
    req.staging.seam.time += d;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    PS.resetAxePartialStallCounts(); spReset?.();
    const a = solveAnytime({ ...tape, source, levelSource }, { passes });
    out = { d, time: req.staging.seam.time, budget, ok: a.ok, work: a.work, axeKept: PS.AXE_PARTIAL_STALL_COUNTS.kept, axeDriven: PS.AXE_PARTIAL_STALL_COUNTS.driven, ...spCounts() };
    if (a.ok) {
      const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
      const h0 = run.playerHits.length;
      for (const [k, held] of a.plan.solution.entries()) { const s = a.plan.equipsAt?.get(k); if (s !== undefined) run.equipNow(s); run.advance(held); }
      Object.assign(out, { ticks: a.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.state?.deaths ?? null, level: run.level, answer: sha(JSON.stringify(a.plan.solution.map((k) => [...k]))) });
      break;
    }
    out.why = String(a.message ?? '').match(/danger at \([^)]*\) — (?:hazard|enemy):(\S+)/)?.[1] ?? String(a.message ?? '').slice(0, 100);
  }
  console.log(JSON.stringify(out));
}
