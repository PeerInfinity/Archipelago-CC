#!/usr/bin/env node
// Plays the maze in the browser with real key presses and takes the pictures. Usage:
//   node play-pictures.mjs <port of a dev server> <label> <out dir>
// Strike L62 (7,12), then L63 (4,5), with every real item held and no event; leave; come back; Reset Player; a new loop.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [port, label, out] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
await page.goto(`http://localhost:${port}/frontend/?game=seedling_playthrough_maze&seed=1`);
await page.waitForFunction(() => window.eventDispatcher && window.eventBus, null, { timeout: 60000 });
await page.waitForTimeout(6000);
await page.exposeFunction('shot', async (n) => { await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/${n}-${label}.png` }); await locationsShot(); });
async function locationsShot() {
    await page.evaluate(() => window.eventBus.publish('ui:activatePanel', { panelId: 'locationsPanel' }, 'core'));
    await page.waitForTimeout(1000);
    await page.evaluate(() => { const c = document.querySelector('#show-checked'); if (c && !c.checked) c.click(); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const el = [...document.querySelectorAll('.location-card')].find((c) => c.textContent.includes('L62 flag 0')); el?.scrollIntoView({ block: 'center' }); });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/locations-${label}.png` });
    await page.evaluate(() => window.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'core'));
}
const rows = await page.evaluate(async () => {
    const at = (p) => import(new URL(p, `${location.origin}/frontend/`).href);
    const { getPanelInstance } = await at('modules/mazeRoom/index.js');
    const E = await at('modules/mazeRoom/mazeRoomEngine.js');
    const { obstacleEventsOpened } = await at('modules/mazeRoom/mazeObstacleEvents.js');
    const sm = (await at('modules/stateManager/stateManagerProxySingleton.js')).default;
    const { getGameStateSingleton } = await at('modules/gameState/singleton.js');
    const { centralRegistry } = await at('app/core/centralRegistry.js');
    const wait = async (f, what) => { for (let i = 0; i < 200; i += 1) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`timeout: ${what}`); };
    window.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'core');
    const rules = await (await fetch('./presets/seedling_playthrough_maze/AP_1/AP_1_rules.json')).json();
    await wait(() => getPanelInstance()?.currentRegionId, 'the maze panel');
    for (const i of Object.values(rules.items['1']).filter((x) => !x.event)) await sm.addItemToInventory(i.name, i.max_count ?? 1);
    await sm.pingWorker('items', 5000);
    const region = () => getGameStateSingleton().getCurrentRegion();
    const enter = async (to) => {
        window.eventDispatcher.publish('test', 'user:regionMove', { sourceRegion: region(), targetRegion: to, exitName: null }, { initialTarget: 'bottom' });
        return wait(() => { const p = getPanelInstance(); return p?.world && p.currentRegionId === to && region() === to ? p : null; }, to);
    };
    const D = { N: [0, 1], S: [0, -1], E: [-1, 0], W: [1, 0] };
    const poleOf = (p, name) => Object.values(p.world.obstacleLib).find((o) => o.kind === 'pole' && o.name === name);
    const traps = (p, pole, state) => [...p.world.obstacles].filter(([, id]) => id === pole.id).map(([k]) => {
        const [x, y] = k.split(',').map(Number);
        const open = Object.entries(D).some(([d, [dx, dy]]) => E.isFloor(p.world, x + dx, y + dy)
            && E.step(p.world, { ...state, player_pos: { x: x + dx, y: y + dy } }, d, p.externalInventory));
        return `(${k}) ${open ? 'gone' : 'stands'}`;
    }).join(' ');
    /** A shortest input list whose last step strikes the pole. */
    const planStrike = (p, pole, first) => {
        const from = new Map([[E.mazeVisitedKey(first), null]]);
        for (let layer = [first]; layer.length;) {
            const next = [];
            for (const s of layer) for (const input of E.worldInputs(p.world)) {
                const t = E.step(p.world, s, input, p.externalInventory);
                if (!t) continue;
                if ([...p.world.obstacles].some(([k, id]) => id === pole.id && t.broken?.includes(k) && !s.broken?.includes(k))) {
                    const plan = [input];
                    for (let k = E.mazeVisitedKey(s); from.get(k); k = from.get(k).key) plan.unshift(from.get(k).input);
                    return plan;
                }
                const k = E.mazeVisitedKey(t);
                if (from.has(k) || E.isExit(p.world, t.player_pos.x, t.player_pos.y)) continue;
                from.set(k, { key: E.mazeVisitedKey(s), input }); next.push(t);
            }
            layer = next;
        }
        return null;
    };
    const KEY = { N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft' };
    const press = (p, input) => {
        const turn = input.startsWith(E.TURN_PREFIX);
        p._handleKeydown({ key: input.startsWith(E.USE_PREFIX) ? p.world.actionLib[input.slice(E.USE_PREFIX.length)].key
            : KEY[turn ? input.slice(E.TURN_PREFIX.length) : input], shiftKey: turn, preventDefault() {} });
        return p._queueRefusal ?? null;
    };
    const reports = [];
    const real = sm.checkLocation;
    sm.checkLocation = function counted(n, ...r) { reports.push(n); return real.call(this, n, ...r); };
    const settle = () => new Promise((r) => setTimeout(r, 700));
    const rows = [];
    const say = (when, p, pole, event, state) => rows.push({ when, pole: pole.name, darktraps: traps(p, pole, state), struck_this_visit: p.state.broken?.length ?? 0,
        reports: reports.filter((n) => n === event).length, held: Number(sm.getSnapshot().inventory?.[event] ?? 0),
        checked: [...(sm.getSnapshot().checkedLocations ?? [])].filter((n) => n.startsWith(event)) });
    const TWO = [['level_62', 'lightpole@120,200', 'L62 flag 0: lightpole@120,200 cleared'], ['level_63__r0c1', 'lightpole@64,88', 'L63 flag 1: lightpole@64,88 cleared'],
        ['level_63__r10c2', 'lightpole@48,272', 'L63 flag 6: lightpole@48,272 cleared'], ['level_63__r6c9', 'lightpole@112,272', 'L63 flag 7: lightpole@112,272 cleared']];
    for (const [r, name, event] of TWO) {
        await enter('level_13');
        const p = await enter(r);
        const pole = poleOf(p, name);
        say('before', p, pole, event, p.state);
        const start = { ...E.createState(p.world), player_pos: { ...p.state.player_pos } };
        for (const input of planStrike(p, pole, start)) { const no = press(p, input); if (no) throw new Error(`${name}: ${no}`); }
        await settle();
        say('struck', p, pole, event, p.state);
        if (name === TWO[0][1]) {
            // the second strike, from where the first was made
            const use = Object.keys(pole.struck_from)[0];
            const again = press(p, `${E.USE_PREFIX}${use}`);
            await settle();
            say(`second strike (the panel says: ${JSON.stringify(again ?? p.message ?? null)})`, p, pole, event, p.state);
        }
        // Come back AT ONCE: the way to L63's pole runs over the button that lights L62's, so a later visit proves nothing.
        await enter('level_13');
        const back = await enter(r);
        await settle();
        say('came straight back', back, poleOf(back, name), event, back.state);
        if (name === TWO[0][1]) await window.shot('L62-back');
    }
    for (const when of ['came back', 'Reset Player', 'new loop']) {
        if (when === 'new loop') { centralRegistry.getPublicFunction('gameState', 'triggerLoopReset')(); await sm.pingWorker('loop', 5000); await settle(); }
        for (const [r, name, event] of TWO) {
            await enter('level_13');
            const p = await enter(r);
            await settle();
            if (when === 'Reset Player') { p._onResetPlayerClick(); await settle(); }
            say(when, p, poleOf(p, name), event, p.state);
        }
    }
    return rows;
});
for (const r of rows) console.log(JSON.stringify({ maze: label, ...r }));
writeFileSync(`${out}/play-${label}.jsonl`, rows.map((r) => `${JSON.stringify({ maze: label, ...r })}\n`).join(''));
await browser.close();
