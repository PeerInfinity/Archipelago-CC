// AN-MYST-2 screenshots: The Same Monday played by the Playback Bot in Loop mode with the real Mystery Game page
// framed; the page's careful reader solving the goal question at the VISIBLE pace (its cursor, captions and speed
// strip: the `botSolvePace` default), then Victory. Nothing is stood in for: no server, the app answers the page
// itself (the offline game id), and the bot's glue asks the page by name.
// No story text in the repository: inside the page, everything but the reader's strip controls and its cursor is
// blurred before each picture (the story, the timeline's words, the caption).
// usage: node shots.mjs <worktree> <port> <outdir>
import { createRequire } from 'node:module';
const [wt, port, out] = process.argv.slice(2);
const require = createRequire(`${wt}/package.json`);
const { chromium } = require('@playwright/test');
const { takeBoxLock } = await import(`${wt}/scripts/procgen/boxLock.js`);
takeBoxLock({ name: 'actionnodes-mystery-goal shots.mjs', kind: 'browser', repo: wt, waitSec: 3600 });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('dialog', (d) => d.accept()); // the page's "new room?" confirm: a fresh timeline
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://localhost:${port}/frontend/?game=action_nodes_same_monday&seed=1`, { waitUntil: 'load', timeout: 180000 });
const mod = (p) => `/frontend/modules/${p}`;
async function until(label, fn, arg, ms = 300000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        try { if (await page.evaluate(fn, arg)) return; } catch { /* booting */ }
        await page.waitForTimeout(500);
    }
    throw new Error(`timed out: ${label}`);
}
await until('runtime', async (rt) => (await import(rt)).getActionNodesRuntime().isLoaded(), mod('actionNodes/actionNodesRuntime.js'));
await page.waitForTimeout(3000);
await page.evaluate(async (paths) => {
    window.__shot = { states: [], statuses: [], asks: [] };
    const bus = (await import(paths.bus)).default;
    bus.subscribe('mystery:state', (s) => window.__shot.states.push(s), 'shots');
    bus.subscribe('mystery:autoSolveStatus', (s) => window.__shot.statuses.push(s), 'shots');
    bus.subscribe('mystery:autoSolve', (s) => window.__shot.asks.push(s), 'shots');
    await window.moduleManagerApi.enableModule('mysteryArchipelago');
}, { bus: '/frontend/app/core/eventBus.js' });
await until('page asked', () => window.__shot.states.length > 0);
await page.evaluate(async (paths) => {
    const bus = (await import(paths.bus)).default;
    bus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'shots');
}, { bus: '/frontend/app/core/eventBus.js' });
await until('bot panel', async (p) => !!(await import(p)).getActivePanel()?.getBot?.(), mod('playbackBot/index.js'));
await page.evaluate(async (p) => {
    const bot = (await import(p)).getActivePanel().getBot();
    bot.refresh();
    await bot.play();
}, mod('playbackBot/index.js'));
const blur = async () => {
    for (const f of page.frames()) {
        if (!f.url().includes('mystery-clue-game')) continue;
        await f.addStyleTag({ content: 'body > *:not(.autoplay-strip):not(.autoplay-cursor){filter:blur(6px)!important}'
            + ' #ap-caption,#ap-para{filter:blur(5px)!important}' }).catch(() => {});
    }
};
await page.locator('.lm_tab', { hasText: 'Mystery Game' }).first().click().catch((e) => console.log('tab', String(e)));
await until('the reader is solving', () => window.__shot.statuses.some((s) => s.state === 'running'), undefined, 240000);
await page.waitForTimeout(2500);
await blur();
await page.screenshot({ path: `${out}/1-page-solving-the-goal-question.png` });
console.log('asks', JSON.stringify(await page.evaluate(() => window.__shot.asks)));
await until('Victory', async (sm) => ((await import(sm)).default.getSnapshot()?.inventory?.Victory ?? 0) > 0,
    mod('stateManager/stateManagerProxySingleton.js'), 240000);
await until('bot finished', async (p) => ((await import(p)).getActivePanel().getBot().getStatus() || '').startsWith('finished'),
    mod('playbackBot/index.js'), 60000);
await page.waitForTimeout(1500);
await blur();
await page.screenshot({ path: `${out}/2-victory.png` });
console.log('statuses', JSON.stringify(await page.evaluate(() => window.__shot.statuses.map((s) => s.state))));
console.log('last state', JSON.stringify(await page.evaluate(() => { const s = window.__shot.states.at(-1); return { papers: s.papers, solved: s.solved, loop: s.loop, game: s.game }; })));
console.log('bot', await page.evaluate(async (p) => (await import(p)).getActivePanel().getBot().getStatus(), mod('playbackBot/index.js')));
console.log('page errors', errors.length, JSON.stringify(errors.slice(0, 5)));
await browser.close();
