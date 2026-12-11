// MEASURE-ONLY: every captured leg's first request, solved under the process env (page budgets 640 -> 2560), hits replayed.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC';
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { solveAnytime, ANYTIME_PASSES, replayTape } = await M('jsRuntimeSolver.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
for (const line of readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean)) {
  const r = JSON.parse(line); const q = r.requests?.[0]; if (!q) continue;
  let out;
  for (const b of [640, 2560]) {
    const req = JSON.parse(JSON.stringify(q.request)); req.budgetWork = b;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    let a; try { a = solveAnytime({ ...tape, source, levelSource }, { passes }); } catch (e) { out = { b, ok: false, why: 'THROW ' + String(e.message).slice(0, 80) }; break; }
    out = { b, ok: a.ok, work: a.work };
    if (a.ok) {
      const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
      const h0 = run.playerHits.length;
      for (const [k, held] of a.plan.solution.entries()) { const s = a.plan.equipsAt?.get(k); if (s !== undefined) run.equipNow(s); run.advance(held); }
      Object.assign(out, { ticks: a.plan.solution.length, hits: run.playerHits.length - h0, answer: sha(JSON.stringify(a.plan.solution.map((k) => [...k]))) });
      break;
    }
    out.why = String(a.message ?? '').match(/danger at \([^)]*\) — (hazard:\S+|\S+)/)?.[1] ?? String(a.message ?? '').slice(0, 80);
  }
  console.log(JSON.stringify({ key: r.key, ...out }));
}
