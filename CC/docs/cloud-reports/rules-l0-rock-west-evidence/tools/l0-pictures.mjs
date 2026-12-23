#!/usr/bin/env node
/**
 * L0's doorway to L12 before and after, drawn by the game itself: the bare game page (WITH pixels), mounted with the delivered set without
 * and with `PATCH_L0_ROCK_WEST`, the player put on the landing of L12's west door, (288,176), the rock whole; one PNG per set.
 * Run (dev server on 8000): node <this file> --out=<dir>
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const P = (p) => import(join(REPO, 'scripts/procgen', p));
const M = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
const { HEADLESS_WEBGPU_ARGS } = await P('headlessChromium.js');
const { takeBoxLockOrExit } = await P('boxLock.js');
const { arg } = await P('reference/lib.mjs');
const { startWasmGame } = await P('seedlingProbeBoot.js');
const { vanillaRecordSet } = await M('levelSetExporter.js');
const { SEEDLING_SET_PATCHES, PATCH_L0_ROCK_WEST } = await M('seedlingSetPatches.js');
const { planLevelSetChunks } = await M('levelSetValidator.js');
const { PIN_NAMES, parseTape, gameVisibleTape } = await M('tapeFormat.js');
const { stepOffStagingAt } = await M('fidelityStepOff.js');
const HOST = arg('host', 'http://localhost:8000');
const OUT = arg('out', '.');
const TICK = 4; // the room drawn, nothing moved yet
const json = (p) => JSON.parse(readFileSync(join(REPO, 'frontend/modules', p), 'utf8'));
const [MAP, EMBED] = [json('flashPanel/atlases/seedling-map.json'), json('seedlingDemo/fixtures/seedling-vanilla-set.json')];
const ARMS = [
    ['L0-before', SEEDLING_SET_PATCHES.filter((p) => p !== PATCH_L0_ROCK_WEST), { level: 0, x: 288, y: 176 }],
    ['L0-after', SEEDLING_SET_PATCHES, { level: 0, x: 288, y: 176 }],
];
mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'l0-pictures.mjs', kind: 'browser' });
const browser = await chromium.launch({ args: HEADLESS_WEBGPU_ARGS });
for (const [name, patches, boot] of ARMS) {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 });
    const logs = [];
    page.on('console', (m) => logs.push(m.text()));
    await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/seedling_bot_ap_p4h/game.html`, { waitUntil: 'domcontentloaded' });
    await startWasmGame(() => page, { logs });
    const { set } = vanillaRecordSet(EMBED, MAP, { patches });
    const game = (n, a) => page.evaluate(([k, x]) => String(x === undefined ? window.__swfBridge.game[k]() : window.__swfBridge.game[k](x)), [n, a]);
    for (const c of planLevelSetChunks(set).chunks) await game('botLoadLevels', JSON.stringify(c));
    const tape = parseTape({ tape_version: 8, game: 'seedling', name, ...stepOffStagingAt(boot, []), persistence: [], tick_count: TICK, inputs: [], pins: [...PIN_NAMES] });
    console.log(name, set.set_id, await game('botLoadTape', JSON.stringify(gameVisibleTape(tape))), await game('botStart'));
    for (;;) { if (JSON.parse(await game('botStatus')).finished) break; await page.waitForTimeout(100); }
    await page.waitForTimeout(500);
    const canvas = page.locator('canvas').first();
    writeFileSync(join(OUT, `${name}.png`), await canvas.screenshot());
    console.log(name, JSON.stringify(await canvas.boundingBox()));
    await page.close();
}
await browser.close();
