// MEASURE-ONLY: the witness row's solve (fixture request, seam +d, wrappers only), printed.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const R = process.cwd();
const { restoreRequest } = await import(`${R}/scripts/procgen/seedlingSolveRequestCodec.js`);
const { levelSourceFromAtlas } = await import(`${R}/frontend/modules/seedlingDemo/atlasSource.js`);
const AP = await import(`${R}/frontend/modules/seedlingDemo/axePartialStall.js`);
const { withContactFidelity } = await import(`${R}/frontend/modules/seedlingDemo/contactFidelity.js`);
const { ANYTIME_PASSES, replayTape, solveAnytime } = await import(`${R}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const ROW = JSON.parse(gunzipSync(readFileSync(process.argv[2])).toString('utf8'));
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
for (const [d, on] of process.argv.slice(3).map((x) => x.split(':'))) {
  const req = JSON.parse(JSON.stringify(ROW.request)); req.staging.seam.time += Number(d);
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
  const levelSource = levelSourceFromAtlas(source.records);
  AP.resetAxePartialStallCounts();
  const a = withContactFidelity({ partialDodgeReprobe: true }, () => AP.withAxePartialStall(on === '1', () => solveAnytime({ ...tape, source, levelSource }, { passes })));
  const text = a.ok ? JSON.stringify(a.plan.solution.map((k) => [...k])) : String(a.message ?? '');
  let play = null;
  if (a.ok) { const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
    const h0 = run.playerHits.length; for (const [k, held] of a.plan.solution.entries()) { const s = a.plan.equipsAt?.get(k); if (s !== undefined) run.equipNow(s); run.advance(held); }
    play = { ticks: a.plan.solution.length, hits: run.playerHits.length - h0, level: run.level }; }
  console.log(JSON.stringify({ d, on, ok: a.ok, work: a.work, hash: sha(text), play, counts: { ...AP.AXE_PARTIAL_STALL_COUNTS, rows: AP.AXE_PARTIAL_STALL_COUNTS.rows.length }, axeNamed: text.includes('spinningaxe@112,144') }));
}
