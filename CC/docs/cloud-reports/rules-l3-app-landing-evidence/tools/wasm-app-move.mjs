#!/usr/bin/env node
/**
 * Evidence tool: the APP moves the player into level_3__r4c0 on the real wasm game (seedling_playthrough, no items),
 * by the same `user:regionMove` the in-app row publishes, then holds down and up. Prints where the game stands.
 * Run: node wasm-app-move.mjs [--host=http://localhost:8000]   (takes the box lock; `--wait-for-box=<sec>` queues)
 */
import { chromium } from 'playwright';
import { HEADLESS_LOGIC_ONLY_ARGS } from '../../../../../scripts/procgen/headlessChromium.js';
import { assertLogicOnlyChannel } from '../../../../../scripts/procgen/seedlingChannel.js';
import { takeBoxLockOrExit } from '../../../../../scripts/procgen/boxLock.js';
import { FLASH_PANEL, clickPanelTab, createRoomPlay } from '../../../../../scripts/procgen/seedlingRoomPlay.js';

const HOST = process.argv.find((a) => a.startsWith('--host='))?.slice(7) ?? 'http://localhost:8000';
const WASM_PAGE = 'seedling_bot_ap_p4h/game.html';
takeBoxLockOrExit({ name: 'wasm-app-move', kind: 'browser' });

const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(m.text()));
const rp = createRoomPlay({ page, wasmPage: WASM_PAGE, logs, name: 'wasm-app-move' });
let code = 0;
try {
    await page.goto(`${HOST}/frontend/?rules=./presets/seedling_playthrough/AP_1/AP_1_rules.json`, { waitUntil: 'domcontentloaded' });
    await rp.waitFor('rules loaded', () => page.evaluate(() => window.stateManagerProxy?.getStaticData?.()?.regions?.size > 0));
    await rp.waitFor('panel tab', () => clickPanelTab(page, FLASH_PANEL));
    await rp.waitFor('wasm iframe', async () => page.frames().some((f) => f.url().includes(WASM_PAGE)), 180000);
    await rp.waitFor('start enabled', () => rp.gameFrame().evaluate(() => { const b = document.getElementById('btn-start'); return !!b && !b.disabled; }), 180000);
    await rp.gameFrame().click('#btn-start', { timeout: 120000 });
    await assertLogicOnlyChannel(rp.gameFrame());
    await rp.waitFor('AP load', () => page.evaluate(async () => {
        const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
        return !!(p?._apLoadResult && p?.seedlingPlaybackSurface?.()?.wasm?.deliveredSet);
    }), 120000);
    await page.waitForTimeout(2500);
    const out = await page.evaluate(async () => {
        const fp = await import('./modules/flashPanel/index.js');
        const panel = fp.getActivePanelInstance();
        const glue = fp.getSeedlingRegionGlue();
        const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
        const facts = () => {
            const g = glue.adapter?._getFlash?.();
            const s = parse(g?.botStatus?.()) ?? {};
            const r = parse(g?.readState?.()) ?? {};
            return { binding: glue.binding?.region, level: s.level, x: s.x, y: s.y, ctor: [r.playerPositionX, r.playerPositionY],
                noSword: s.items ? !s.items.hasSword && !s.items.hasGhostSword && !s.items.canSwim : null };
        };
        const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
        const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn(facts())) return true; await wait(50); } return false; };
        const move = (from, to, exitName) => glue.getDispatcher().publish('user:regionMove',
            { sourceRegion: from, targetRegion: to, exitName, source: 'evidence' }, { initialTarget: 'bottom' });
        const hold = async (key, keyCode, done) => {
            panel._sendTouchKey('keydown', { key, code: key, keyCode });
            const ok = await until(done, 8000);
            panel._sendTouchKey('keyup', { key, code: key, keyCode });
            return ok;
        };
        const rules = await (await fetch('./presets/seedling_playthrough/AP_1/AP_1_rules.json')).json();
        const inbound = rules.preset_sidecars['1'].level_111.playable_payload.exits.find((e) => e.targetRegion === 'level_3__r4c0');
        const rows = { start: facts() };
        move(glue.binding.region, 'level_111', null);
        rows.reached111 = await until((f) => f.level === 111, 20000);
        await wait(1500);
        move('level_111', 'level_3__r4c0', inbound.exitName);
        rows.reached3 = await until((f) => f.level === 3, 20000);
        await wait(1500);
        rows.landed = facts();
        const y0 = rows.landed.y;
        rows.steppedDown = await hold('ArrowDown', 40, (f) => f.level === 3 && f.y - y0 >= 16);
        rows.afterDown = facts();
        rows.crossedUp = await hold('ArrowUp', 38, (f) => f.level === 111);
        await wait(1000);
        rows.end = facts();
        return rows;
    });
    console.log(JSON.stringify(out, null, 1));
    console.log(logs.filter((l) => /return spawns/.test(l)).slice(-2).map((l) => l.slice(-200)).join('\n'));
} catch (e) { code = 1; console.log(`FAIL: ${e.message}`); }
await browser.close();
process.exit(code);
