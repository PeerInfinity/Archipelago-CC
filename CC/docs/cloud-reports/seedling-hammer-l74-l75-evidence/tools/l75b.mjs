// node l75.mjs ROOT ASKS L74ROWS.jsonl BUDGETS OUT.jsonl [chain]
// For each solved L74 row (phases.mjs output, keys kept): the L74 request rebuilt (ask, spec, shield), its prefix + the
// L74 plan replayed into L75, and the L75 leg asked toward the route's next exit (teleporter@64,224 -> L71). Switches
// from the env. BUDGETS e.g. "640,2560": the page's order — the first budget, then a held retry at the next on refusal.
// One row per arrival: the L75 answer per budget, hits on a fresh replay of the whole tape.
import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, ROOT, ASKS, IN, BUDGETS, OUT] = process.argv;
const rows = zlib.gunzipSync(fs.readFileSync(ASKS)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const { levelSource } = (await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const AX = await M('axeHubHug.js'); const BS = await M('bulbShove.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const GOAL = { kind: 'reach-exit', exit: { x: 64, y: 224 } };
const l74 = fs.readFileSync(IN, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.ok && r.level === 75);
for (const s of l74) {
  const r = rows.find((x) => x.key.endsWith(s.ask));
  const req = JSON.parse(JSON.stringify(r.request));
  req.staging.seam.time += s.d;
  if (s.cut !== null) req.perTick = req.perTick.slice(0, s.cut);
  if (s.shield !== 'rec') req.staging.seam.items.hasDarkShield = s.shield === 'ds';
  if (s.shield === 'nods' && req.staging.deliveries) req.staging.deliveries = req.staging.deliveries.filter((x) => x.change?.property !== 'hasDarkShield');
  let q = req; try { q = restoreRequest(q); } catch {}
  const { passes = J.ANYTIME_PASSES, ...t } = q;
  const pre = t.perTick.map((k) => new Set(k));
  const plan = s.keys.map((k) => new Set(k ? k.split('+') : []));
  const equips = new Map([...(t.equips ?? new Map())]);
  for (const [k, slot] of s.equips) equips.set(pre.length + k, slot);
  const perTick = [...pre, ...plan];
  const rt = (pt) => J.replayTape({ staging: t.staging, perTick: pt, levelSource, scratchPersistence: t.scratchPersistence === true, equips, capabilities: t.capabilities ?? null });
  const r0 = rt(perTick);
  const arrival = { level: r0.level, x: +r0.state.x.toFixed(2), y: +r0.state.y.toFixed(2), clock: perTick.length, hits: r0.playerHits.length };
  const out = { ask: s.ask, spec: s.spec, shield: s.shield, l74Ticks: s.ticks, arrival, tries: [] };
  if (r0.level !== 75) { out.skip = 'the L74 plan does not end in L75 on replay'; fs.appendFileSync(OUT, JSON.stringify(out) + '\n'); continue; }
  const tape = { ...t, perTick, equips, live: J.liveOf(r0), solverGoal: GOAL, name: 'js-runtime-L75-exit', levelSource };
  for (const B of BUDGETS.split(',').map(Number)) {
    AX.resetAxeHubHugCounts(); BS.resetBulbShoveCounts();
    const t0 = Date.now(); let x;
    try { x = J.solveAnytime({ ...tape, budgetWork: B }, { passes }); } catch (e) { x = { ok: false, message: 'THROW ' + e.message }; }
    const row = { budget: B, ok: !!x.ok, work: x.work, sec: (Date.now() - t0) / 1000, hug: { asked: AX.AXE_HUB_HUG_COUNTS.asked, pulled: AX.AXE_HUB_HUG_COUNTS.pulled, crossed: AX.AXE_HUB_HUG_COUNTS.crossed }, shove: { asked: BS.BULB_SHOVE_COUNTS.asked, driven: BS.BULB_SHOVE_COUNTS.driven } };
    if (x.ok) {
      const run = rt(perTick); const h0 = run.playerHits.length, d0 = run.playerDeaths.length;
      for (const [k, held] of x.plan.solution.entries()) { const sl = x.plan.equipsAt?.get(k); if (sl !== undefined) run.equipNow(sl); run.advance(held); }
      Object.assign(row, { ticks: x.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0, level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1),
        keys: x.plan.solution.map((k) => [...k].join('+')), equips: x.plan.equipsAt ? [...x.plan.equipsAt] : [] });
    } else row.msg = String(x.message).replace(/\s+/g, ' ').slice(0, 400);
    out.tries.push(row);
    if (x.ok) break;
  }
  fs.appendFileSync(OUT, JSON.stringify(out) + '\n');
}
