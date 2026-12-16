// MEASURE-ONLY game witness (from the l72-series-stand evidence's witness.mjs): play a request's prefix + a solved L74
// plan (+ optionally the L75 plan that followed it) on the wasm p4h game page (headless, logic-only), and compare the
// player game vs model on every tick. No solve here: the plans are the rows phases.mjs / l75.mjs wrote.
// usage: ROOT=<tree> node witness2.mjs <asks.jsonl.gz> <l74rows.jsonl> <ask> <spec> <shield> [<l75rows.jsonl>] <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
const R = process.env.ROOT.replace(/\/?$/, '/');
const { chromium } = createRequire(R + 'package.json')('playwright');
const { takeBoxLockOrExit } = await import(R + 'scripts/procgen/boxLock.js');
const { HEADLESS_LOGIC_ONLY_ARGS } = await import(R + 'scripts/procgen/headlessChromium.js');
const { assertLogicOnlyChannel } = await import(R + 'scripts/procgen/seedlingChannel.js');
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { totemAsks } = await import(R + 'frontend/modules/seedlingDemo/declineIdleReaskRig.js');
const J = await import(R + 'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const { buildStagedTape } = await import(R + 'frontend/modules/seedlingDemo/botDriverV1.js');
const TF = await import(R + 'frontend/modules/seedlingDemo/tapeFormat.js');
const args = process.argv.slice(2);
const [asksFile, l74File, ask, spec, shield] = args; const out = args.at(-1); const l75File = args.length === 7 ? args[5] : null;
const levelSource = totemAsks(R).levelSource;
const rows = gunzipSync(readFileSync(asksFile)).toString().trim().split('\n').map(JSON.parse);
const r = rows.find((x) => x.key.endsWith(ask));
const s74 = readFileSync(l74File, 'utf8').trim().split('\n').map(JSON.parse).find((x) => x.ask === ask && x.spec === spec && x.shield === shield && x.ok);
const req0 = JSON.parse(JSON.stringify(r.request));
req0.staging.seam.time += s74.d; if (s74.cut !== null) req0.perTick = req0.perTick.slice(0, s74.cut);
if (shield !== 'rec') req0.staging.seam.items.hasDarkShield = shield === 'ds';
let q = req0; try { q = restoreRequest(q); } catch {}
const tape0 = { ...q, perTick: q.perTick.map((k) => new Set(k)) };
const keys = (ks) => ks.map((k) => new Set(k ? k.split('+') : []));
const sessEquips = new Map([...(tape0.equips ?? new Map())]);
let perTick = [...tape0.perTick, ...keys(s74.keys)];
for (const [k, sl] of s74.equips) sessEquips.set(tape0.perTick.length + k, sl);
let l75 = null;
if (l75File) {
  const s75 = readFileSync(l75File, 'utf8').trim().split('\n').map(JSON.parse).find((x) => x.ask === ask && x.spec === spec && x.shield === shield);
  l75 = s75.tries.find((t) => t.ok);
  const at = perTick.length; for (const [k, sl] of l75.equips) sessEquips.set(at + k, sl);
  perTick = [...perTick, ...keys(l75.keys)];
}
takeBoxLockOrExit({ name: 'l74-l75 witness (scratch)', kind: 'browser' });
const sess = tape0.staging.inventory_slots;
const fresh = TF.inventorySlotsFor(tape0.staging.seam.items);
const tr = (s) => { if (!sess || sess.length === 0) return s; const f = fresh.indexOf(sess[s]); if (f < 0) throw new Error(`slot ${s} not in fresh`); return f; };
const seam = { ...tape0.staging.seam }; for (const k of ['primary', 'secondary']) if (seam[k] !== undefined) seam[k] = tr(seam[k]);
if (seam.items && 'hitsMax' in seam.items) { const { hitsMax, ...items } = seam.items; seam.items = items; if (seam.hits_max === undefined) seam.hits_max = hitsMax; }
const { inventory_slots: _drop, ...rest } = tape0.staging;
const staging = { ...rest, seam, equips: [...sessEquips].map(([t, sl]) => ({ t, slot: tr(sl) })) };
const tape = TF.parseTape(JSON.parse(JSON.stringify(buildStagedTape({ staging, perTick, name: 'l74-l75-witness' }))));
const mrun = J.replayTape({ staging: tape0.staging, perTick: [], levelSource, scratchPersistence: true });
const model = [];
perTick.forEach((h, k) => { const sl = sessEquips.get(k); if (sl !== undefined) mrun.equipNow(sl); mrun.advance(h);
  model.push({ t: k + 1, level: mrun.level, x: mrun.state.x, y: mrun.state.y, hits: (mrun.ledger('playerHits') ?? []).length, gt: mrun.gameTime }); });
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
    const st = JSON.parse(raw[0]); const m = JSON.parse(raw[1]);
    if (Number.isInteger(st.tick) && m.tick === st.tick) game.set(st.tick, { t: st.tick, level: st.level, x: st.x, y: st.y, hits: st.hits, gt: st.game_time });
    if (st.finished) { status = st; break; }
  }
} finally { await browser.close(); }
let firstPlayer = null; let compared = 0; let firstClock = null; const clockAt = {};
for (const g of [...game.values()].sort((a, b) => a.t - b.t)) {
  const m = model[g.t - 1]; if (!m) continue; compared += 1;
  if (firstClock === null && g.gt !== undefined && m.gt !== undefined && g.gt - m.gt !== (clockAt.off ?? (clockAt.off = g.gt - m.gt))) firstClock = { t: g.t, game: g.gt, model: m.gt, level: g.level, offBefore: clockAt.off };
  if (firstPlayer === null && (g.level !== m.level || Math.abs(g.x - m.x) > 1e-6 || Math.abs(g.y - m.y) > 1e-6)) firstPlayer = { game: g, model: m };
}
const prefix = tape0.perTick.length;
const res = { ask, spec, shield, prefix, l74Plan: s74.keys.length, l75Plan: l75?.keys.length ?? null,
  status: { level: status?.level, x: status?.x, y: status?.y, finished: status?.finished, tick: status?.tick, hits: status?.hits },
  modelEnd: model.at(-1), modelHitsTotal: model.at(-1)?.hits, gameHitsAtPrefix: game.get(prefix)?.hits ?? null, modelHitsAtPrefix: model[prefix - 1]?.hits ?? 0,
  compared, ticks: perTick.length, firstPlayerDiff: firstPlayer, clockOffsetAtStart: clockAt.off ?? null, clockAt1: { seam: tape0.staging.seam.time, game: game.get(1)?.gt ?? null, model: model[0]?.gt ?? null, gameFirstTick: Math.min(...game.keys()) }, firstClockShift: firstClock };
writeFileSync(out, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
