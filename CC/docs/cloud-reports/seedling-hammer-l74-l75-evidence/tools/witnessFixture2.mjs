// play the hammer-axe-l75 fixture request (staged in L75, the page's own request) solved at the env's defaults, on the
// p4h game; compare player and clock per tick. usage: ROOT=<tree> node witnessFixture.mjs <out.json>
import { readFileSync, writeFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { createRequire } from 'node:module';
const R = process.env.ROOT.replace(/\/?$/, '/');
const { chromium } = createRequire(R + 'package.json')('playwright');
const { takeBoxLockOrExit } = await import(R + 'scripts/procgen/boxLock.js');
const { HEADLESS_LOGIC_ONLY_ARGS } = await import(R + 'scripts/procgen/headlessChromium.js');
const { assertLogicOnlyChannel } = await import(R + 'scripts/procgen/seedlingChannel.js');
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'frontend/modules/seedlingDemo/atlasSource.js');
const J = await import(R + 'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const AX = await import(R + 'frontend/modules/seedlingDemo/axeHubHug.js');
const { buildStagedTape } = await import(R + 'frontend/modules/seedlingDemo/botDriverV1.js');
const TF = await import(R + 'frontend/modules/seedlingDemo/tapeFormat.js');
const [out, T, label] = [process.argv[2], process.argv[3] ? +process.argv[3] : null, process.argv[4] ?? ''];
const ROW = JSON.parse(gunzipSync(readFileSync(R + 'frontend/modules/seedlingDemo/fixtures/hammer-axe-l75/a1-40-2-request.json.gz')).toString());
const raw = JSON.parse(JSON.stringify(ROW.request)); if (T !== null) raw.staging.seam.time = T;
const req = restoreRequest(raw); const levelSource = levelSourceFromAtlas(req.source.records);
const { passes = J.ANYTIME_PASSES, source: _s, ...tape0 } = req; tape0.perTick = tape0.perTick.map((k) => new Set(k));
AX.resetAxeHubHugCounts(); let ans = J.solveAnytime({ ...tape0, source: req.source, levelSource, budgetWork: 640 }, { passes }); let budget = 640;
if (!ans.ok) { ans = J.solveAnytime({ ...tape0, source: req.source, levelSource, budgetWork: 2560 }, { passes }); budget = 2560; }
if (!ans.ok) { console.log('REFUSED', ans.message.slice(0, 200)); process.exit(3); }
const perTick = [...tape0.perTick, ...ans.plan.solution];
const sessEquips = new Map([...(tape0.equips ?? new Map())]);
for (const [k, s] of ans.plan.equipsAt ?? new Map()) sessEquips.set(tape0.perTick.length + k, s);
takeBoxLockOrExit({ name: 'l74-l75 fixture witness (scratch)', kind: 'browser' });
const sess = tape0.staging.inventory_slots; const fresh = TF.inventorySlotsFor(tape0.staging.seam.items);
const tr = (s) => { if (!sess || sess.length === 0) return s; const f = fresh.indexOf(sess[s]); if (f < 0) throw new Error('slot'); return f; };
const seam = { ...tape0.staging.seam }; for (const k of ['primary', 'secondary']) if (seam[k] !== undefined) seam[k] = tr(seam[k]);
if (seam.items && 'hitsMax' in seam.items) { const { hitsMax, ...items } = seam.items; seam.items = items; if (seam.hits_max === undefined) seam.hits_max = hitsMax; }
const { inventory_slots: _d, ...rest } = tape0.staging;
const staging = { ...rest, seam, equips: [...sessEquips].map(([t, s]) => ({ t, slot: tr(s) })) };
const tape = TF.parseTape(JSON.parse(JSON.stringify(buildStagedTape({ staging, perTick, name: 'fixture-witness' }))));
const mrun = J.replayTape({ staging: tape0.staging, perTick: [], levelSource, scratchPersistence: true });
const model = []; perTick.forEach((h, k) => { const s = sessEquips.get(k); if (s !== undefined) mrun.equipNow(s); mrun.advance(h);
  model.push({ t: k + 1, level: mrun.level, x: mrun.state.x, y: mrun.state.y, hits: (mrun.ledger('playerHits') ?? []).length, gt: mrun.gameTime }); });
const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS }); const game = new Map(); let status = null;
try { const page = await browser.newPage();
  await page.goto('http://localhost:8000/frontend/modules/flashPanel/wasm/seedling_bot_ap_p4h/game.html', { waitUntil: 'domcontentloaded' });
  for (let n = 0; n < 960 && !(await page.evaluate(() => !!window.__runtimeReady)); n++) await page.waitForTimeout(250);
  await page.click('#btn-start');
  for (let n = 0; n < 960 && !(await page.evaluate(() => !!(window.__swfBridge?.game?.botStatus))); n++) await page.waitForTimeout(250);
  await assertLogicOnlyChannel(page);
  if (String(await page.evaluate((j) => String(window.__swfBridge.game.botLoadTape(j)), JSON.stringify(TF.gameVisibleTape(tape)))) !== 'ok') throw new Error('load');
  if (String(await page.evaluate(() => String(window.__swfBridge.game.botStart()))) !== 'ok') throw new Error('start');
  const deadline = Date.now() + 600000;
  while (Date.now() < deadline) { const raw = await page.evaluate(() => { const g = window.__swfBridge.game; return [String(g.botStatus()), String(g.botMobiles())]; });
    const st = JSON.parse(raw[0]); const m = JSON.parse(raw[1]);
    if (Number.isInteger(st.tick) && m.tick === st.tick) game.set(st.tick, { t: st.tick, level: st.level, x: st.x, y: st.y, hits: st.hits, gt: st.game_time });
    if (st.finished) { status = st; break; } }
} finally { await browser.close(); }
let first = null; let compared = 0; const offs = new Set();
for (const g of [...game.values()].sort((a, b) => a.t - b.t)) { const m = model[g.t - 1]; if (!m) continue; compared += 1; offs.add(g.gt - m.gt);
  if (first === null && (g.level !== m.level || Math.abs(g.x - m.x) > 1e-6 || Math.abs(g.y - m.y) > 1e-6)) first = { game: g, model: m }; }
const res = { hug: { asked: AX.AXE_HUB_HUG_COUNTS.asked, crossed: AX.AXE_HUB_HUG_COUNTS.crossed }, label, seamTime: T, budget, work: ans.work, plan: ans.plan.solution.length, status: { level: status?.level, hits: status?.hits, tick: status?.tick }, modelEnd: model.at(-1), compared, firstPlayerDiff: first,
  clockOffsets: [...offs], clockAt1: { seam: tape0.staging.seam.time, game: game.get(1)?.gt ?? null, model: model[0]?.gt ?? null } };
writeFileSync(out, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
