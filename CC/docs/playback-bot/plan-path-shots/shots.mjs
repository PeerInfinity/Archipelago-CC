// bot-plan-path shots. Usage: node shots.mjs <outDir> [port]
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const PORT = process.argv[3] ?? '8150';
const BASE = `http://localhost:${PORT}/frontend/`;
const measurements = {};

async function boot(page, query) {
    await page.goto(`${BASE}?${query}`);
    await page.waitForFunction(async () => {
        try {
            const m = await import('./modules/stateManager/index.js');
            return !!m.stateManagerProxySingleton.getStaticData?.()?.regions?.size;
        } catch { return false; }
    }, null, { timeout: 60000, polling: 500 }).catch(() => {});
    await page.waitForTimeout(6000);
}

/** In-page: settings, rules load (as testController.loadRulesFromFile), the bot. */
const PAGE_LIB = `
window.__bp = {
  async mods() {
    const sm = (await import('./modules/stateManager/index.js')).stateManagerProxySingleton;
    const eventBus = (await import('./app/core/eventBus.js')).default;
    const settings = (await import('./app/core/settingsManager.js')).default;
    const pb = await import('./modules/playbackBot/index.js');
    const disc = (await import('./modules/discovery/singleton.js')).default;
    const { centralRegistry } = await import('./app/core/centralRegistry.js');
    return { sm, eventBus, settings, pb, disc, centralRegistry };
  },
  async loadRules(path) {
    const { sm, eventBus } = await this.mods();
    await sm.ensureReady(5000);
    const rules = await (await fetch(path)).json();
    const info = { playerId: '1', playerName: 'Shot1' };
    const done = new Promise((r) => { const h = () => { eventBus.unsubscribe('stateManager:rulesLoaded', h, 'shots'); r(); }; eventBus.subscribe('stateManager:rulesLoaded', h, 'shots'); });
    await sm.loadRules(rules, info, path);
    eventBus.publishAs?.('stateManager:rawJsonDataLoaded', { source: path, rawJsonData: rules, selectedPlayerInfo: info }, 'stateManager');
    await done;
  },
  async loopOff() {
    const { eventBus, centralRegistry } = await this.mods();
    const on = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
    if (on()) eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    for (let i = 0; i < 50 && on(); i += 1) await new Promise((r) => setTimeout(r, 100));
    return !on();
  },
  async discoveryOn() {
    await this.loopOff();
    const { settings } = await this.mods();
    for (const [k, v] of Object.entries({ enableDiscoveryMode: true, regionDiscoveryTrigger: 'onEnter', autoDiscoverLocations: true, autoDiscoverExits: true })) {
      await settings.updateSetting('moduleSettings.discovery.' + k, v, { persist: false });
    }
  },
  async bot() {
    const { pb, eventBus } = await this.mods();
    eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
    for (let i = 0; i < 100 && !pb.getActivePanel()?.getBot?.(); i += 1) await new Promise((r) => setTimeout(r, 100));
    return pb.getActivePanel()?.getBot?.();
  },
  cy() { return document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null; },
  marks() {
    const cy = this.cy(); const out = {};
    cy?.elements('.bot-plan, .bot-plan-goal, .bot-plan-unknown').forEach((e) => { out[e.isEdge() ? e.source().id() + '|' + e.target().id() : e.id()] = [...e.classes()].filter((c) => c.startsWith('bot-plan')).join(' '); });
    return out;
  },
  async activate(id) { const { eventBus } = await this.mods(); eventBus.publish('ui:activatePanel', { panelId: id }, 'tests'); },
  async fitTo(sel) { const cy = this.cy(); const els = cy.elements(sel); if (els.length) cy.fit(els.closedNeighborhood ? els.union(els.closedNeighborhood()) : els, 60); },
};`;

async function shotAdventure(page) {
    await boot(page, 'game=adventure&seed=1');
    await page.addScriptTag({ content: PAGE_LIB });
    const info = await page.evaluate(async () => {
        const bp = window.__bp;
        await bp.discoveryOn();
        const bot = await bp.bot();
        bot.setTargetSource('discovery');
        bot.reset();
        await bp.loadRules('./presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json');
        await new Promise((r) => setTimeout(r, 500));
        await bp.activate('regionGraphPanel');
        await new Promise((r) => setTimeout(r, 2500));
        // Step until the bot is mid-route with 2+ hops (a ??? goal at the end).
        await bp.loopOff();
        let n = 0;
        for (; n < 120; n += 1) {
            const p = bot.getPlan();
            if (p?.goal && p.path.filter((m) => m.type === 'regionMove').length >= 2) break;
            await bot.step();
            await new Promise((r) => setTimeout(r, 400));
        }
        await new Promise((r) => setTimeout(r, 600));
        const cy = bp.cy();
        const ids = Object.keys(bp.marks()).filter((k) => !k.includes('|'));
        cy.fit(cy.collection(ids.map((i) => cy.getElementById(i))), 160);
        if (cy.zoom() > 2.2) cy.zoom({ level: 2.2, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
        await new Promise((r) => setTimeout(r, 600));
        return { steps: n, status: bot.getStatus(), plan: bot.getPlan(), marks: bp.marks() };
    });
    measurements.adventure = info;
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/adventure-part-way.png` });
    // Stop: nothing drawn.
    const after = await page.evaluate(async () => {
        // The bot read without activating its panel (that would hide the graph, and a hidden graph puts the clear off).
        const { pb } = await window.__bp.mods();
        pb.getActivePanel().getBot().stop();
        await new Promise((r) => setTimeout(r, 300));
        return window.__bp.marks();
    });
    measurements.adventureAfterStop = after;
    await page.screenshot({ path: `${OUT}/adventure-after-stop.png` });
    // Loop mode with both paths: STAGED — Loop's path from the Loops queue, and a plan published on the bot's event
    // (the discovery source does not play Loop mode, and loopModeRunner publishes no plan: the overlap is staged).
    const both = await page.evaluate(async () => {
        const bp = window.__bp;
        const { eventBus, centralRegistry } = await bp.mods();
        eventBus.publish('loops:setLoopMode', { action: 'enable', activatePanel: false }, 'tests');
        await new Promise((r) => setTimeout(r, 1500));
        const gs = (await import('./modules/gameState/singleton.js')).getGameStateSingleton();
        const loopPath = [
            { type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'Overworld', exitUsed: 'GameStart', instanceNumber: 1 },
            { type: 'regionMove', sourceRegion: 'Overworld', destinationRegion: 'BlackCastle', exitUsed: 'BlackCastlePort', instanceNumber: 1 },
            { type: 'regionMove', sourceRegion: 'BlackCastle', destinationRegion: 'Overworld', exitUsed: 'BlackCastleExit', instanceNumber: 2 },
            { type: 'regionMove', sourceRegion: 'Overworld', destinationRegion: 'WhiteCastle', exitUsed: 'WhiteCastlePort', instanceNumber: 1 },
        ];
        let setPathOk = false;
        try { gs.setPath?.(loopPath); setPathOk = true; } catch (e) { setPathOk = String(e); }
        await bp.activate('regionGraphPanel');
        await new Promise((r) => setTimeout(r, 800));
        eventBus.publish('playbackBot:planUpdated', {
            source: 'discovery', currentRegion: 'Overworld', reason: 'staged for the shot',
            goal: { kind: 'exit', region: 'BlackCastle', exit: 'BlackCastleVaultEntrance', to: null },
            path: [
                { type: 'regionMove', sourceRegion: 'Overworld', destinationRegion: 'BlackCastle', exitUsed: 'BlackCastlePort', instanceNumber: 1 },
                { type: 'regionMove', sourceRegion: 'BlackCastle', destinationRegion: null, exitUsed: 'BlackCastleVaultEntrance', instanceNumber: 1, destinationKnown: false, goal: true },
            ],
        }, 'playbackBot');
        await new Promise((r) => setTimeout(r, 600));
        const cy = bp.cy();
        const loopEdges = cy.edges('.in-path').map((e) => e.source().id() + '|' + e.target().id());
        return { setPathOk, loopMode: !!centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.(), loopEdges, marks: bp.marks(), shared: cy.edges('.in-path.bot-plan').length };
    });
    measurements.loopBoth = both;
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/loop-mode-both-paths-staged.png` });
}

async function shotSeedling(page, { phone = false } = {}) {
    await boot(page, 'game=seedling_playthrough&seed=1');
    await page.addScriptTag({ content: PAGE_LIB });
    const info = await page.evaluate(async ({ phone }) => {
        const bp = window.__bp;
        await bp.discoveryOn();
        const bot = await bp.bot();
        bot.setTargetSource('discovery');
        bot.reset();
        await bp.loadRules('./presets/seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744_rules.json');
        await new Promise((r) => setTimeout(r, 1500));
        await bp.activate('regionGraphPanel');
        await new Promise((r) => setTimeout(r, 6000));
        await bp.loopOff();
        const plans = [];
        const { eventBus } = await bp.mods();
        const h = (p) => plans.push(JSON.parse(JSON.stringify(p)));
        eventBus.subscribe('playbackBot:planUpdated', h, 'shots');
        await bot.step();
        await new Promise((r) => setTimeout(r, 1500));
        await bot.step();          // the start hop landed; this one plans the first real goal
        await new Promise((r) => setTimeout(r, 1500));
        eventBus.unsubscribe('playbackBot:planUpdated', h, 'shots');
        const plan = bot.getPlan();
        await bp.activate('regionGraphPanel');      // the Flash panel took the front when the game started
        await new Promise((r) => setTimeout(r, 2500));
        // Seedling's walk is real time: the plan is the first goal's; stop the walk, keep the plan drawn for the shot.
        const cy = bp.cy();
        const ids = Object.keys(bp.marks()).filter((k) => !k.includes('|'));
        if (ids.length) cy.fit(cy.collection(ids.map((i) => cy.getElementById(i))).closedNeighborhood(), phone ? 20 : 80);
        if (cy.zoom() > 2) cy.zoom({ level: 2, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
        await new Promise((r) => setTimeout(r, 700));
        return { status: bot.getStatus(), plans, plan, marks: bp.marks(), nodeLook: cy.nodes('.map-look, [mapLook]').length, view: document.querySelector('#subRegionView')?.value ?? null };
    }, { phone });
    measurements[phone ? 'phone' : 'seedling'] = info;
    if (phone) {
        measurements.phone.scroll = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
    }
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/${phone ? 'phone-390-seedling' : 'seedling-first-goal'}.png` });
    // ⛓ PIXEL PIN (archipelago-cc-23): the marked cell's centre is untouched by the mark; the ring just outside it is
    // drawn. Real screenshots, plan drawn vs the toggle off, sampled at page points.
    const pts = await page.evaluate(() => {
        const cy = window.__bp.cy();
        const n = cy.nodes('.bot-plan')[0];
        const r = cy.container().getBoundingClientRect();
        const bb = n.renderedBoundingBox({ includeLabels: false, includeOverlays: false, includeUnderlays: false, includeOutlines: false });
        const y = r.top + (bb.y1 + bb.y2) / 2;
        // centre: a quarter in from the left edge too (the ◎ / → ??? label sits at the middle)
        return { id: n.id(), centre: { x: r.left + bb.x1 + (bb.x2 - bb.x1) * 0.25, y: r.top + bb.y1 + (bb.y2 - bb.y1) * 0.25 },
            mid: { x: r.left + (bb.x1 + bb.x2) / 2, y: r.top + bb.y1 + (bb.y2 - bb.y1) * 0.8 },
            ring: Array.from({ length: 24 }, (_, i) => ({ x: r.left + bb.x2 - 4 + i, y })) };
    });
    const sample = async () => {
        const b64 = (await page.screenshot()).toString('base64');
        return page.evaluate(async ({ b64, pts }) => {
            const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
            const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
            const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
            const k = img.width / window.innerWidth;
            const at = (p) => [...ctx.getImageData(Math.round(p.x * k), Math.round(p.y * k), 1, 1).data];
            return { centre: at(pts.centre), mid: at(pts.mid), ring: pts.ring.map(at) };
        }, { b64, pts });
    };
    const withPlan = await sample();
    await page.evaluate(async () => {
        const { settings } = await window.__bp.mods();
        await settings.updateSetting('moduleSettings.regionGraph.showBotPlan', false, { persist: false });
    });
    await page.waitForTimeout(600);
    const without = await sample();
    await page.evaluate(async () => {
        const { settings } = await window.__bp.mods();
        await settings.clearOverride('moduleSettings.regionGraph.showBotPlan');
    });
    const delta = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    measurements[phone ? 'phone' : 'seedling'].pixelPin = {
        node: pts.id, points: pts, withPlan, without,
        delta: { centre: delta(withPlan.centre, without.centre), mid: delta(withPlan.mid, without.mid),
            ring: Math.max(...withPlan.ring.map((p, i) => delta(p, without.ring[i]))) },
    };
}

const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] });
try {
    let ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    let page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('pageerror', e.message));
    await shotAdventure(page);
    await ctx.close();
    ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    page = await ctx.newPage();
    await shotSeedling(page);
    await ctx.close();
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    page = await ctx.newPage();
    await shotSeedling(page, { phone: true });
    await ctx.close();
} finally {
    await browser.close();
    writeFileSync(`${OUT}/measurements.json`, `${JSON.stringify(measurements, null, 1)}\n`);
}
