// L75 staged the page's way (the hammer-axe-l75 fixture request, boot L75) at each arrival clock T; page order 640 then a
// held 2560; switches from the env. usage: node staged75.mjs ROOT T1,T2,... OUT.jsonl
import fs from 'node:fs'; import { gunzipSync } from 'node:zlib';
const [,, ROOT, TS, OUT] = process.argv;
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const AX = await M('axeHubHug.js'); const { levelSourceFromAtlas } = await M('atlasSource.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const ROW = JSON.parse(gunzipSync(fs.readFileSync(`${ROOT}/frontend/modules/seedlingDemo/fixtures/hammer-axe-l75/a1-40-2-request.json.gz`)).toString());
for (const T of TS.split(',').map(Number)) {
  const raw = JSON.parse(JSON.stringify(ROW.request)); raw.staging.seam.time = T; const req = restoreRequest(raw);
  const levelSource = levelSourceFromAtlas(req.source.records);
  const { passes = J.ANYTIME_PASSES, ...t } = req; t.perTick = t.perTick.map((k) => new Set(k));
  const row = { T, tries: [] };
  for (const B of [640, 2560]) {
    AX.resetAxeHubHugCounts(); const t0 = Date.now(); let x;
    try { x = J.solveAnytime({ ...t, levelSource, budgetWork: B }, { passes }); } catch (e) { x = { ok: false, message: 'THROW ' + e.message }; }
    const tr = { budget: B, ok: !!x.ok, work: x.work, sec: (Date.now() - t0) / 1000, hug: { asked: AX.AXE_HUB_HUG_COUNTS.asked, crossed: AX.AXE_HUB_HUG_COUNTS.crossed } };
    if (x.ok) { const run = J.replayTape({ staging: t.staging, perTick: t.perTick, levelSource, scratchPersistence: t.scratchPersistence === true, equips: t.equips ?? null });
      const h0 = run.playerHits.length; for (const [k, held] of x.plan.solution.entries()) { const sl = x.plan.equipsAt?.get(k); if (sl !== undefined) run.equipNow(sl); run.advance(held); }
      Object.assign(tr, { ticks: x.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length, level: run.level, plan: x.plan.solution.map((k) => [...k].join('+')).join(',').length });
    } else tr.msg = String(x.message).replace(/\s+/g, ' ').replace(/^solverBot\([^)]*\)\s*/, '').slice(0, 220);
    row.tries.push(tr); if (x.ok) break;
  }
  fs.appendFileSync(OUT, JSON.stringify(row) + '\n');
}
