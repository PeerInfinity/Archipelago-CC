/**
 * Playback Bot, DISCOVERY target source (bot-discovery-mode): screenshots of the bot playing Adventure from only what
 * it has found.
 *
 *   01-bot-panel-discovery-source.png   the bot panel with "Check next: Discovery: only what it has found" chosen,
 *                                       before Play (the idle line names the source)
 *   02-settings-hint.png                the same with "Auto-discover locations / exits" OFF: the one-line hint
 *   03-part-way.png                     the app part-way through the run (Regions: undiscovered rooms still ???)
 *   04-at-the-end.png                   the app at the stop status (every location checked, every region found)
 *   goals.json                          the run's goal sequence and final status
 *
 * Discovery settings are written as SESSION overrides (persist: false): nothing saved changes.
 *
 * Usage: node scripts/dev/shot-bot-discovery-mode.mjs --port=8149 --out=CC/docs/playback-bot/discovery-mode-shots
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { takeBoxLockOrExit } from '../procgen/boxLock.js';

const arg = (name, dflt) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : dflt;
};
const PORT = arg('port', process.env.TEST_PORT || '8000');
const OUT = arg('out', 'CC/docs/playback-bot/discovery-mode-shots');
const HOST = `http://localhost:${PORT}`;
const ADVENTURE = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
fs.mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'shot-bot-discovery-mode.mjs', kind: 'browser' });

const until = async (page, fn, a = null, { timeout = 90000, every = 200 } = {}) => {
    const t0 = Date.now();
    for (;;) {
        if (await page.evaluate(fn, a)) return true;
        if (Date.now() - t0 > timeout) throw new Error(`timed out: ${fn.toString().slice(0, 160)}`);
        await page.waitForTimeout(every);
    }
};
const setDiscovery = (page, values) => page.evaluate(async (vals) => {
    const { default: sm } = await import('/frontend/app/core/settingsManager.js');
    for (const [k, v] of Object.entries(vals)) await sm.updateSetting(`moduleSettings.discovery.${k}`, v, { persist: false });
}, values);
const bot = (page, body, a = null) => page.evaluate(async ([src, x]) => {
    const { getActivePanel } = await import('/frontend/modules/playbackBot/index.js');
    const b = getActivePanel()?.getBot?.();
    // eslint-disable-next-line no-new-func
    return new Function('bot', 'a', `return (${src})(bot, a)`)(b, x);
}, [body.toString(), a]);
/** The whole app (the bot panel's element can be mid-layout; a page shot is stable). */
const shotPanel = (page, file) => page.screenshot({ path: join(OUT, file) });

const browser = await chromium.launch();
try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    await page.goto(`${HOST}/frontend/?layout=desktop`);
    await until(page, async () => {
        const { stateManagerProxySingleton: sm } = await import('/frontend/modules/stateManager/index.js');
        return (sm.getStaticData?.()?.regions?.size ?? 0) > 0;
    });
    await page.evaluate(async () => {
        const { centralRegistry } = await import('/frontend/app/core/centralRegistry.js');
        if (centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.()) {
            const { default: eventBus } = await import('/frontend/app/core/eventBus.js');
            eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
        }
    });
    await setDiscovery(page, { enableDiscoveryMode: true, regionDiscoveryTrigger: 'onEnter', autoDiscoverLocations: true, autoDiscoverExits: true });
    await page.evaluate(async (path) => {
        const { default: eventBus } = await import('/frontend/app/core/eventBus.js');
        const json = await (await fetch(path)).json();
        eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
        eventBus.publish('files:jsonLoaded', { jsonData: json, selectedPlayerId: '1', sourceName: path }, 'tests');
    }, ADVENTURE);
    await until(page, async () => {
        const { stateManagerProxySingleton: sm } = await import('/frontend/modules/stateManager/index.js');
        return sm.getStaticData?.()?.regions?.has?.('CreditsRoomFarSide') === true;
    });
    await until(page, async () => {
        const { getActivePanel } = await import('/frontend/modules/playbackBot/index.js');
        return !!getActivePanel()?.getBot?.();
    });
    await bot(page, (b) => { b.reset(); b.setTargetSource('discovery'); b.refresh(); });
    await page.evaluate(async () => {
        const { default: eventBus } = await import('/frontend/app/core/eventBus.js');
        eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
        eventBus.publish('ui:activatePanel', { panelId: 'regionsPanel' }, 'tests');
    });
    await page.waitForTimeout(1500);
    await shotPanel(page, '01-bot-panel-discovery-source.png');

    await setDiscovery(page, { autoDiscoverLocations: false, autoDiscoverExits: false });
    await page.waitForTimeout(800);
    await shotPanel(page, '02-settings-hint.png');
    await setDiscovery(page, { autoDiscoverLocations: true, autoDiscoverExits: true });
    await page.waitForTimeout(800);

    await page.evaluate(async () => {
        const { default: eventBus } = await import('/frontend/app/core/eventBus.js');
        eventBus.publish('ui:activatePanel', { panelId: 'regionsPanel' }, 'tests');
    });
    await bot(page, (b) => { b.play(2); });
    await until(page, async () => {
        const { getActivePanel } = await import('/frontend/modules/playbackBot/index.js');
        return (getActivePanel()?.getBot?.()?.getDiscoveryGoals?.().length ?? 0) >= 14;
    }, null, { timeout: 120000 });
    await page.screenshot({ path: join(OUT, '03-part-way.png') });
    await until(page, async () => {
        const { getActivePanel } = await import('/frontend/modules/playbackBot/index.js');
        return /^finished/.test(getActivePanel()?.getBot?.()?.getStatus?.() ?? '');
    }, null, { timeout: 240000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(OUT, '04-at-the-end.png') });
    const result = await bot(page, (b) => ({ status: b.getStatus(), goals: b.getDiscoveryGoals(), taken: b.getTakenExits() }));
    fs.writeFileSync(join(OUT, 'goals.json'), `${JSON.stringify(result, null, 1)}\n`);
    console.log(`${result.goals.length} goals; ${result.status}`);
    await bot(page, (b) => { b.stop(); b.setTargetSource('sphere'); });
} finally {
    await browser.close();
}
