// node phases.mjs ROOT ASKS KEY BUDGET SHIELD(ds|nods|rec) SPECS OUT.jsonl  — SPECS: c<d> (seam.time += d) or k<n> (the recorded prefix cut to n ticks), comma-separated
// L74 arrival phases: ask KEY (no prefix) with staging.seam.time += d and hasDarkShield set; switches from the env.
// One row per phase: solved, ticks, hits/deaths/level on a fresh replay, work, the refusal's head; solved plans keep their keys.
import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, ROOT, ASKS, KEY, B, SH, DS, OUT] = process.argv;
const rows = zlib.gunzipSync(fs.readFileSync(ASKS)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const r = rows.find((x) => x.key.endsWith(KEY));
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const { levelSource } = (await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const BS = await M('bulbShove.js'); const AX = await M('axeHubHug.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
for (const spec of DS.split(',')) {
  const req = JSON.parse(JSON.stringify(r.request));
  const d = spec[0] === 'c' ? +spec.slice(1) : 0; const cut = spec[0] === 'k' ? +spec.slice(1) : null;
  req.staging.seam.time += d;
  if (cut !== null) req.perTick = req.perTick.slice(0, cut);
  if (SH !== 'rec') req.staging.seam.items.hasDarkShield = SH === 'ds';
  if (SH === 'nods') { const dl = (req.staging.deliveries ?? []).filter((x) => !(x.change?.property === 'hasDarkShield')); if (req.staging.deliveries) req.staging.deliveries = dl; }
  let q = req; try { q = restoreRequest(q); } catch {}
  const { passes = J.ANYTIME_PASSES, ...t } = q; t.perTick = t.perTick.map((k) => new Set(k));
  const rt = (pt) => J.replayTape({ staging: t.staging, perTick: pt, levelSource, scratchPersistence: t.scratchPersistence === true, equips: t.equips ?? null, capabilities: t.capabilities ?? null });
  const r0 = rt(t.perTick); t.live = J.liveOf(r0);
  const start = { level: r0.level, x: +r0.state.x.toFixed(2), y: +r0.state.y.toFixed(2), hits: r0.playerHits.length, deaths: r0.playerDeaths.length };
  BS.resetBulbShoveCounts(); AX.resetAxeHubHugCounts();
  const t0 = Date.now(); let x;
  try { x = J.solveAnytime({ ...t, budgetWork: +B, levelSource }, { passes }); } catch (e) { x = { ok: false, message: 'THROW ' + e.message }; }
  const row = { ask: KEY, spec, d, cut, pre: t.perTick.length, time: req.staging.seam.time, shield: SH, budget: +B, ok: !!x.ok, work: x.work, pass: x.pass ?? x.plan?.pass ?? null, sec: (Date.now() - t0) / 1000,
    start, shove: { asked: BS.BULB_SHOVE_COUNTS.asked, driven: BS.BULB_SHOVE_COUNTS.driven }, hug: { asked: AX.AXE_HUB_HUG_COUNTS.asked, crossed: AX.AXE_HUB_HUG_COUNTS.crossed } };
  if (x.ok) {
    const run = rt(t.perTick); const h0 = run.playerHits.length, d0 = run.playerDeaths.length;
    for (const [k, held] of x.plan.solution.entries()) { const s = x.plan.equipsAt?.get(k); if (s !== undefined) run.equipNow(s); run.advance(held); }
    Object.assign(row, { ticks: x.plan.solution.length, modelHits: x.plan.modelHits, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0, level: run.level,
      keys: x.plan.solution.map((k) => [...k].join('+')), equips: x.plan.equipsAt ? [...x.plan.equipsAt] : [] });
  } else row.msg = String(x.message).replace(/\s+/g, ' ').slice(0, 400);
  fs.appendFileSync(OUT, JSON.stringify(row) + '\n');
}
