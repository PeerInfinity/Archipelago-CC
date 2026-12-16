// MEASURE-ONLY game witness (adapted from the lavachain-l72 evidence's p4h-witness.mjs): solve one request in node (the
// env's switches), then play its prefix + plan on the wasm p4h game page (fresh page, headless logic-only) and compare
// the player game vs model on every tick.
// usage: node witness.mjs <asks|l103> <file> <selector> <budget> <out.json>
//   asks: selector = clk/game/idle (the L72 pool); l103: selector = line:d (a capture row, arrival shifted by d)
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
const R = process.env.ROOT ? process.env.ROOT.replace(/\/?$/, '/') : process.cwd() + '/';
const { chromium } = createRequire(R + 'package.json')('playwright');
const { takeBoxLockOrExit } = await import(R + 'scripts/procgen/boxLock.js');
const { HEADLESS_LOGIC_ONLY_ARGS } = await import(R + 'scripts/procgen/headlessChromium.js');
const { assertLogicOnlyChannel } = await import(R + 'scripts/procgen/seedlingChannel.js');
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'frontend/modules/seedlingDemo/atlasSource.js');
const { totemAsks } = await import(R + 'frontend/modules/seedlingDemo/declineIdleReaskRig.js');
const J = await import(R + 'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const { buildStagedTape } = await import(R + 'frontend/modules/seedlingDemo/botDriverV1.js');
const TF = await import(R + 'frontend/modules/seedlingDemo/tapeFormat.js');
const [,, kind, file, sel, budget, out] = process.argv;
let req; let levelSource;
if (kind === 'asks') {
  const all = gunzipSync(readFileSync(file)).toString().trim().split('\n').map(JSON.parse);
  for (const r of all) { let q = r.request; try { q = restoreRequest(q); } catch (e) {}
    if (`${q.staging.seam.time}/${r.game}/${q.perTick.length}` === sel) { req = q; break; } }
  levelSource = totemAsks(R).levelSource;
} else {
  const [line, d] = sel.split(':').map(Number);
  const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(JSON.parse)[line];
  const q = JSON.parse(JSON.stringify(row.requests[Math.min(1, row.requests.length - 1)].request));
  q.staging.seam.time += d; req = restoreRequest(q); levelSource = levelSourceFromAtlas(req.source.records);
}
const { passes = J.ANYTIME_PASSES, source: _s, ...tape0 } = req;
tape0.perTick = tape0.perTick.map((k) => new Set(k));
const ans = J.solveAnytime({ ...tape0, budgetWork: +budget, levelSource }, { passes });
if (!ans.ok) { console.log('REFUSED', String(ans.message).slice(0, 300)); process.exit(3); }
const perTick = [...tape0.perTick, ...ans.plan.solution];
const sessEquips = new Map([...(tape0.equips ?? new Map())]);
for (const [k, s] of ans.plan.equipsAt ?? new Map()) sessEquips.set(tape0.perTick.length + k, s);
takeBoxLockOrExit({ name: 'l72-series-stand witness (scratch)', kind: 'browser' });
const sess = tape0.staging.inventory_slots;
const fresh = TF.inventorySlotsFor(tape0.staging.seam.items);
const tr = (s) => { if (!sess || sess.length === 0) return s; const f = fresh.indexOf(sess[s]); if (f < 0) throw new Error(`slot ${s} not in fresh`); return f; };
const seam = { ...tape0.staging.seam }; for (const k of ["primary", "secondary"]) if (seam[k] !== undefined) seam[k] = tr(seam[k]);
if (seam.items && "hitsMax" in seam.items) { const { hitsMax, ...items } = seam.items; seam.items = items; if (seam.hits_max === undefined) seam.hits_max = hitsMax; }
const { inventory_slots: _drop, ...rest } = tape0.staging;
const staging = { ...rest, seam, equips: [...sessEquips].map(([t, s]) => ({ t, slot: tr(s) })) };
const tape = TF.parseTape(JSON.parse(JSON.stringify(buildStagedTape({ staging, perTick, name: 'l72-series-stand-witness' }))));
const mrun = J.replayTape({ staging: tape0.staging, perTick: [], levelSource, scratchPersistence: true });
const model = [];
perTick.forEach((h, k) => { const s = sessEquips.get(k); if (s !== undefined) mrun.equipNow(s); mrun.advance(h);
  model.push({ t: k + 1, level: mrun.level, x: mrun.state.x, y: mrun.state.y, hits: (mrun.ledger('playerHits') ?? []).length }); });
const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
const game = new Map(); let status = null;
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:8000/frontend/modules/flashPanel/wasm/seedling_bot_ap_p4h/game.html', { waitUntil: 'domcontentloaded' });
  for (let n = 0; n < 960 && !(await page.evaluate(() => !!window.__runtimeReady)); n++) await page.waitForTimeout(250);
  await page.click('#btn-start');
  for (let n = 0; n < 960 && !(await page.evaluate(() => !!(window.__swfBridge?.game?.botStatus))); n++) await page.waitForTimeout(250);
  await assertLogicOnlyChannel(page);
  const loaded = await page.evaluate((j) => String(window.__swfBridge.game.botLoadTape(j)), JSON.stringify(TF.gameVisibleTape(tape)));
  if (loaded !== 'ok') throw new Error('botLoadTape: ' + loaded);
  const started = await page.evaluate(() => String(window.__swfBridge.game.botStart()));
  if (started !== 'ok') throw new Error('botStart: ' + started);
  const deadline = Date.now() + 600000;
  while (Date.now() < deadline) {
    const raw = await page.evaluate(() => { const g = window.__swfBridge.game; return [String(g.botStatus()), String(g.botMobiles())]; });
    const s = JSON.parse(raw[0]); const m = JSON.parse(raw[1]);
    if (Number.isInteger(s.tick) && m.tick === s.tick) game.set(s.tick, { t: s.tick, level: s.level, x: s.x, y: s.y, hits: s.hits });
    if (s.finished) { status = s; break; }
  }
} finally { await browser.close(); }
let firstPlayer = null; let compared = 0;
for (const g of [...game.values()].sort((a, b) => a.t - b.t)) {
  const m = model[g.t - 1]; if (!m) continue; compared += 1;
  if (firstPlayer === null && (g.level !== m.level || Math.abs(g.x - m.x) > 1e-6 || Math.abs(g.y - m.y) > 1e-6)) firstPlayer = { game: g, model: m };
}
const prefix = tape0.perTick.length;
const res = { kind, sel, budget: +budget, prefix, plan: ans.plan.solution.length, modelHits: ans.plan.modelHits,
  status: { level: status?.level, x: status?.x, y: status?.y, finished: status?.finished, tick: status?.tick, hits: status?.hits },
  modelEnd: model.at(-1), modelHitsTotal: model.at(-1)?.hits, compared, ticks: perTick.length, firstPlayerDiff: firstPlayer };
writeFileSync(out, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
