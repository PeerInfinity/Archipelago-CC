// MEASURE-ONLY: the committed fixture (the captured L104-leg request) shifted by d, under ONLY partialDodgeReprobe +
// AXE_PARTIAL_STALL (+ PHASE_SERIES_PARTIAL when ON=1), no other env.
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { createHash } from 'node:crypto';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { restoreRequest } = await import('/home/user/Archipelago-CC/scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const { withContactFidelity } = await import(R + 'contactFidelity.js');
const { ANYTIME_PASSES, replayTape, solveAnytime } = await import(R + 'jsRuntimeSolver.js');
const { withAxePartialStall } = await import(R + 'axePartialStall.js');
const SP = await import(R + 'phaseSeriesPartial.js');
const ROW = JSON.parse(gunzipSync(readFileSync(R + 'fixtures/hammer-l103-axe/l103-leg-request.json.gz')).toString());
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
for (const d of process.argv.slice(2).map(Number)) for (const on of [false, true]) {
  const req = JSON.parse(JSON.stringify(ROW.request)); req.staging.seam.time += d;
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req); const levelSource = levelSourceFromAtlas(source.records);
  SP.resetPhaseSeriesPartialCounts();
  const a = withContactFidelity({ partialDodgeReprobe: true }, () => withAxePartialStall(true, () => SP.withPhaseSeriesPartial(on, () => solveAnytime({ ...tape, source, levelSource }, { passes }))));
  const text = a.ok ? JSON.stringify(a.plan.solution.map((k) => [...k])) : String(a.message ?? '');
  let play = null;
  if (a.ok) { const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
    const h0 = run.playerHits.length; for (const [k, held] of a.plan.solution.entries()) { const s = a.plan.equipsAt?.get(k); if (s !== undefined) run.equipNow(s); run.advance(held); }
    play = { ticks: a.plan.solution.length, hits: run.playerHits.length - h0, level: run.level }; }
  console.log(JSON.stringify({ d, on, ok: a.ok, work: a.work, hash: sha(text), play, counts: { ...SP.PHASE_SERIES_PARTIAL_COUNTS, rows: SP.PHASE_SERIES_PARTIAL_COUNTS.rows.slice(0, 3) }, why: a.ok ? null : text.match(/danger at \([^)]*\) — (\S+)/)?.[1] }));
}
