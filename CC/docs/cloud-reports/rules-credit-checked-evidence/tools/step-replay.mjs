#!/usr/bin/env node
/**
 * The Spoiler Test panel's STEP button, pressed through the whole seed-1 sphere log. Full runs replay in the worker;
 * a step replays on the page (`eventProcessor.js`), where a refused check is an error.
 *
 * Run (dev server at the repo root): node <this file> [--host=http://localhost:8000]
 */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const at = (p) => import(pathToFileURL(join(REPO, p)).href);
const { chromium } = await at('node_modules/playwright/index.mjs');
const { takeBoxLockOrExit } = await at('scripts/procgen/boxLock.js');
const HOST = process.argv.find((a) => a.startsWith('--host='))?.slice(7) ?? 'http://localhost:8000';
takeBoxLockOrExit({ name: 'step-replay.mjs', kind: 'browser' });

const SEED = 'AP_14089154938208861744';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${HOST}/frontend/?rules=presets/seedling_playthrough/${SEED}/${SEED}_rules.json`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => {
    try { return window.centralRegistry.getPublicFunction('sphereState', 'getSphereData')().length > 0; } catch { return false; }
}, null, { timeout: 60000 });
await page.waitForTimeout(1500);
const out = await page.evaluate(async () => {
    const { getPanelOpener } = await import('/frontend/app/core/panelOpener.js');
    await getPanelOpener().ensurePanel('spoilerTestPanel', { focus: true });
    const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise((r) => { setTimeout(r, 20); }); } return null; };
    (await until(() => document.getElementById('load-suggested-spoiler-log'), 15000)).click();
    const button = () => { const b = document.getElementById('step-spoiler-test'); return b && !b.disabled ? b : null; };
    const log = () => document.getElementById('spoiler-log-output')?.textContent ?? '';
    const ended = () => /stepped to end|All events processed|Test failed at step[^\n]*/i.exec(log())?.[0] ?? null;
    let steps = 0;
    while (steps < 200 && !ended()) {
        const b = await until(button, 15000);
        if (!b) return { steps, ended: 'no step button', tail: log().slice(-600) };
        b.click(); steps += 1;
        await new Promise((r) => { setTimeout(r, 30); });
        await until(() => button() || ended(), 15000);
    }
    const l = log();
    return { steps, ended: ended(), refusals: [...l.matchAll(/[^.!]{0,140}already_checked/g)].map((m) => m[0].slice(-160)), tail: l.slice(-300) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
