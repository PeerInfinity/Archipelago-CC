// MEASURE-ONLY (l103): the captured request with its arrival's Game.time (staging.seam.time) shifted by d, solved as the
// page does (budget 640, then the held retry at 2560); the plan replayed on a fresh run for its hits.
// node phasesweep.mjs <requests.jsonl> <dFrom> <dTo>   (env set as the solve should see it)
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = '/home/user/Archipelago-CC';
const [file, d0, d1] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const PS = await import(`${ROOT}/frontend/modules/seedlingDemo/axePartialStall.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
for (let d = Number(d0); d <= Number(d1); d += 1) {
  let out = null;
  for (const budget of [640, 2560]) {
    const req = JSON.parse(JSON.stringify(row.requests[1].request));
    req.budgetWork = budget;
    req.staging.seam.time += d;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    PS.resetAxePartialStallCounts();
    const a = solveAnytime({ ...tape, source, levelSource }, { passes });
    out = { d, time: req.staging.seam.time, budget, ok: a.ok, work: a.work, kept: PS.AXE_PARTIAL_STALL_COUNTS.kept, driven: PS.AXE_PARTIAL_STALL_COUNTS.driven };
    if (a.ok) {
      const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
      const h0 = run.playerHits.length;
      for (const [k, held] of a.plan.solution.entries()) { const s = a.plan.equipsAt?.get(k); if (s !== undefined) run.equipNow(s); run.advance(held); }
      Object.assign(out, { ticks: a.plan.solution.length, hits: run.playerHits.length - h0, level: run.level, answer: sha(JSON.stringify(a.plan.solution.map((k) => [...k]))) });
      break;
    }
    out.why = String(a.message ?? '').match(/danger at \([^)]*\) — (hazard:\S+|\S+)/)?.[1] ?? String(a.message ?? '').slice(0, 80);
  }
  console.log(JSON.stringify(out));
}
