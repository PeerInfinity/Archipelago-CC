// p4g/p4h fresh-page witness of a chained plan (measurement only; the l65-l68-hit slice's witness.mjs, standalone,
// plus game-hits.mjs's per-frame hits rises). Usage: BUILD=seedling_bot_ap_p4g node witness.mjs <chain.json> [cutTick]
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
const R = '/home/user/Archipelago-CC/';
const { chromium } = createRequire(R + 'package.json')('@playwright/test');
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'frontend/modules/seedlingDemo/atlasSource.js');
const J = await import(R + 'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const { takeBoxLockOrExit } = await import(R + 'scripts/procgen/boxLock.js');
const { HEADLESS_WEBGPU_ARGS } = await import(R + 'scripts/procgen/headlessChromium.js');
const { buildStagedTape } = await import(R + 'frontend/modules/seedlingDemo/botDriverV1.js');
const TF = await import(R + 'frontend/modules/seedlingDemo/tapeFormat.js');
const BUILD = process.env.BUILD ?? 'seedling_bot_ap_p4g';
const legsIn = gunzipSync(readFileSync(R + 'frontend/modules/seedlingDemo/fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz')).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const cap = legsIn.find((l) => l.id === 37).requests.find((r) => r.i === 8).request;
const { source, ...tape0 } = restoreRequest(cap);
const levelSource = levelSourceFromAtlas(source.records);
takeBoxLockOrExit({ name: 'l65-wba2 witness (scratch)', kind: 'browser' });
const chain = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const cut = process.argv[3] ? Number(process.argv[3]) : chain.perTick.length;
const perTick = chain.perTick.slice(0, cut).map((k) => new Set(k));
const sess = tape0.staging.inventory_slots;
const fresh = TF.inventorySlotsFor(tape0.staging.seam.items);
const tr = (i) => { const f = fresh.indexOf(sess[i]); if (f < 0) throw new Error(`slot ${i} not in fresh ${fresh}`); return f; };
const seam = { ...tape0.staging.seam, primary: tr(tape0.staging.seam.primary), secondary: tr(tape0.staging.seam.secondary) };
const equips = chain.equips.filter(([t]) => t < cut).map(([t, s]) => ({ t, slot: tr(s) }));
const { inventory_slots: _drop, ...rest } = tape0.staging;
const staging = { ...rest, seam, equips };
const tape = TF.parseTape(JSON.parse(JSON.stringify(buildStagedTape({ staging, perTick, name: 'l65-wba2-witness' }))));
const rowsOf = (st, eq) => { const run = J.replayTape({ staging: st, perTick: [], levelSource, scratchPersistence: true }); const rows = [[run.level, run.state.x, run.state.y]]; // row 0 = the boot, as the drain's
  perTick.forEach((h, i) => { const s = eq.get(i); if (s !== undefined) run.equipNow(s); run.advance(h); rows.push([run.level, run.state.x, run.state.y]); });
  return { rows, hits: run.ledger('playerHits'), deaths: run.ledger('playerDeaths').length }; };
const mSess = rowsOf(tape0.staging, new Map(chain.equips.filter(([t]) => t < cut)));
const mFresh = rowsOf(staging, new Map());
const md = mSess.rows.findIndex((r, i) => r.some((v, j) => v !== mFresh.rows[i][j]));
console.log('BUILD', BUILD, 'cut', cut, 'model session vs fresh-slot: first diff', md, 'hits', mSess.hits.length, mFresh.hits.length, 'slots', JSON.stringify(sess), '->', JSON.stringify(fresh));
const browser = await chromium.launch({ args: [...HEADLESS_WEBGPU_ARGS] });
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://localhost:8000/frontend/modules/flashPanel/wasm/${BUILD}/game.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__runtimeReady === true, null, { timeout: 600000 });
  await page.click('#btn-start');
  await page.waitForFunction(() => typeof window.__swfBridge?.game?.botStatus === 'function' && window.__swfBridge.game.botStatus(), null, { timeout: 600000 });
  const loaded = await page.evaluate((j) => window.__swfBridge.game.botLoadTape(j), JSON.stringify(TF.gameVisibleTape(tape)));
  if (loaded !== 'ok') throw new Error('botLoadTape: ' + loaded);
  await page.evaluate(() => { const g = window.__swfBridge.game; window.__rises = []; let last = null;
    const look = () => { const s = JSON.parse(g.botStatus()); if (typeof s.hits === 'number' && last !== null && s.hits > last) window.__rises.push({ tick: s.tick, hits: s.hits, level: s.level, x: s.x, y: s.y }); if (typeof s.hits === 'number') last = s.hits; return s; };
    window.__look = look; look(); window.__iv = setInterval(look, 5); const raf = () => { look(); if (!window.__stop) requestAnimationFrame(raf); }; requestAnimationFrame(raf); });
  const started = await page.evaluate(() => window.__swfBridge.game.botStart());
  if (started !== 'ok') throw new Error('botStart: ' + started);
  await page.waitForFunction(() => window.__look().finished === true, null, { timeout: 1200000, polling: 50 });
  const status = await page.evaluate(() => { window.__stop = true; clearInterval(window.__iv); return window.__look(); });
  const rises = await page.evaluate(() => window.__rises);
  const obs = (await page.evaluate(() => JSON.parse(window.__swfBridge.game.botDrain()))).ticks;
  writeFileSync(process.env.DRAIN_OUT ?? (process.argv[2] + `.${BUILD}.${Date.now()}.drain.json`), JSON.stringify({ status, rises, obs }));
  let first = -1; const levels = new Set();
  for (let i = 0; i < Math.min(obs.length, mFresh.rows.length); i++) {
    const o = obs[i]; const m = mFresh.rows[i]; levels.add(o.level);
    if (o.level !== m[0] || Math.abs(o.x - m[1]) > 1e-9 || Math.abs(o.y - m[2]) > 1e-9) { first = i; break; }
  }
  console.log('game rows', obs.length, 'model rows', mFresh.rows.length, 'levels', JSON.stringify([...levels]), 'first differing row', first,
    first >= 0 ? JSON.stringify({ game: obs[first], model: mFresh.rows[first] }) : '');
  console.log('status', JSON.stringify({ level: status.level, x: status.x, y: status.y, finished: status.finished, error: status.error, hits: status.hits, hits_timer: status.hits_timer, tick: status.tick }));
  console.log('hits rises', JSON.stringify(rises), 'model hits', mFresh.hits.length, 'deaths', mFresh.deaths, 'page errors', errors.length);
} finally { await browser.close(); }
