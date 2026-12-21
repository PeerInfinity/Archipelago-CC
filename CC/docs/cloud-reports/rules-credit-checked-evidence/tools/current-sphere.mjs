#!/usr/bin/env node
/**
 * The current sphere (sphereState, read by the Spoiler Checklist) once everything but the credits is checked, and the
 * item counts then and after both places of each pair are checked (as Archipelago's sweep does). Run at base and tip.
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
takeBoxLockOrExit({ name: 'current-sphere.mjs', kind: 'browser' });

const SEED = 'AP_14089154938208861744'; // the one Seedling playthrough preset with a sphere log file
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${HOST}/frontend/?rules=presets/seedling_playthrough/${SEED}/${SEED}_rules.json`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => {
    try { return window.centralRegistry.getPublicFunction('sphereState', 'getSphereData')().length > 0; } catch { return false; } // not booted yet
}, null, { timeout: 60000 });
console.log(JSON.stringify(await page.evaluate(async () => {
    const sm = (await import('/frontend/modules/stateManager/stateManagerProxySingleton.js')).default;
    const cur = async () => {
        await sm.pingWorker('current-sphere', 20000);
        await new Promise((r) => { setTimeout(r, 500); });
        const s = window.centralRegistry.getPublicFunction('sphereState', 'getCurrentSphere')();
        return { current: s && { sphere: s.sphereIndex, complete: s.isComplete }, checked: sm.getLatestStateSnapshot().checkedLocations.length };
    };
    const locs = [...sm.getStaticData().locations.values()];
    const credits = locs.filter((l) => l.credit_of);
    for (const l of locs) if (!l.credit_of) await sm.checkLocation(l.name, true, true);
    const counts = () => Object.fromEntries(credits.map((c) => [c.credit_of, sm.getLatestStateSnapshot().inventory[c.credit_of]]));
    const out = { locations: locs.length, eventsChecked: { ...await cur(), items: counts() } };
    for (const c of credits) await sm.checkLocation(c.name, true, true).catch(() => {}); // refused at the tip: checked already
    out.creditsCheckedToo = { ...await cur(), items: counts() };
    return out;
}), null, 1));
await browser.close();
