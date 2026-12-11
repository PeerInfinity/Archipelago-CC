#!/usr/bin/env node
// Scratch, observation-only (seedling-hammer-hit-ship): play survey walk tapes on the wasm GAME and record every rise of
// the game's own `hits` (botStatus, sampled in-page each animation frame and on a 5 ms timer) with the game tick.
//   node game-hits.mjs <walk.json> [<walk.json> …]   (env HOST=http://localhost:8000, BUILD=seedling_bot_ap_p4h)
// Prints one JSON line per tape: {tape, finished, tick, level, hitsRises:[{tick,hits,level,x,y}], error}.
import { createRequire } from 'node:module'; const { chromium } = createRequire('/home/user/Archipelago-CC/package.json')('@playwright/test');
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const REPO = '/home/user/Archipelago-CC';
const { gameVisibleTape, parseTape } = await import(`${REPO}/frontend/modules/seedlingDemo/tapeFormat.js`);
const { HEADLESS_WEBGPU_ARGS } = await import(`${REPO}/scripts/procgen/headlessChromium.js`);
const HOST = process.env.HOST ?? 'http://localhost:8000';
const BUILD = process.env.BUILD ?? 'seedling_bot_ap_p4h';
const browser = await chromium.launch({ args: [...HEADLESS_WEBGPU_ARGS] });
for (const file of process.argv.slice(2)) {
    const tapeJson = JSON.stringify(gameVisibleTape(parseTape(JSON.parse(readFileSync(file, 'utf8')))));
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const out = { tape: file.split('/').pop() };
    try {
        await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${BUILD}/game.html`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__runtimeReady === true, null, { timeout: 180000 });
        await page.click('#btn-start');
        await page.waitForFunction(() => typeof window.__swfBridge?.game?.botStatus === 'function'
            && window.__swfBridge.game.botStatus(), null, { timeout: 180000 });
        const loaded = await page.evaluate((j) => window.__swfBridge.game.botLoadTape(j), tapeJson);
        if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
        await page.evaluate(() => {
            const g = window.__swfBridge.game;
            window.__rises = []; let last = null;
            const look = () => {
                const s = JSON.parse(g.botStatus());
                if (typeof s.hits === 'number' && last !== null && s.hits > last) window.__rises.push({ tick: s.tick, hits: s.hits, level: s.level, x: s.x, y: s.y });
                if (typeof s.hits === 'number') last = s.hits;
                return s;
            };
            window.__look = look; look();
            window.__iv = setInterval(look, 5);
            const raf = () => { look(); if (!window.__stop) requestAnimationFrame(raf); }; requestAnimationFrame(raf);
        });
        const started = await page.evaluate(() => window.__swfBridge.game.botStart());
        if (started !== 'ok') throw new Error(`botStart: ${started}`);
        await page.waitForFunction(() => window.__look().finished === true, null, { timeout: 600000, polling: 50 });
        const s = await page.evaluate(() => { window.__stop = true; clearInterval(window.__iv); return window.__look(); });
        Object.assign(out, { finished: s.finished, tick: s.tick, tickCount: s.tick_count, level: s.level, hitsEnd: s.hits,
            error: s.error ?? null, hitsRises: await page.evaluate(() => window.__rises) });
    } catch (e) { out.refused = String(e.message).slice(0, 300); }
    await page.close();
    console.log(JSON.stringify(out));
}
await browser.close();
