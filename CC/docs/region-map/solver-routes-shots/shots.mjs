// region-tiles-solver-path shots. Usage: node shots.mjs <outDir> [port]
// Runtime js, solver mode on, the sword granted (so the dash pass runs with a route in hand: the live view), on
// seedling_playthrough: the solver walks L6 (past the bobs), L7 and L5 (r1c5); the Region Map is shown beside the game.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const PORT = process.argv[3] ?? '8153';
const BASE = `http://localhost:${PORT}/frontend/`;
const measurements = {};

const PAGE_LIB = `
window.__sr = {
  async mods() {
    const sm = (await import('./modules/stateManager/index.js')).stateManagerProxySingleton;
    const eventBus = (await import('./app/core/eventBus.js')).default;
    const settings = (await import('./app/core/settingsManager.js')).default;
    const fp = await import('./modules/flashPanel/index.js');
    const rm = await import('./modules/regionMap/index.js');
    const routes = await import('./modules/flashPanel/seedlingSolveRoutes.js');
    const panelManager = (await import('./app/core/panelManager.js')).default;
    const spawns = await import('./modules/flashPanel/seedlingReturnSpawns.js');
    return { sm, eventBus, settings, fp, rm, routes, panelManager, spawns };
  },
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  async until(fn, ms = 30000) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = fn(); if (v) return v; } catch {} await this.wait(50); } return null; },
  async setUp() {
    const { sm, eventBus, settings, fp, rm, panelManager } = await this.mods();
    await settings.updateSetting('moduleSettings.flashPanel.runtime', 'js', { persist: false });
    await settings.updateSetting('moduleSettings.flashPanel.seedlingSolverWalk', true, { persist: false });
    const path = './presets/seedling_playthrough/AP_1/AP_1_rules.json';
    const rules = await (await fetch(path)).json();
    const done = new Promise((r) => { const h = () => { eventBus.unsubscribe('stateManager:rulesLoaded', h, 'tests'); r(); }; eventBus.subscribe('stateManager:rulesLoaded', h, 'tests'); });
    eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: path }, 'tests');
    await done;
    await sm.pingWorker?.('shots', 10000);
    eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' }, 'tests');
    const panel = await this.until(() => { const p = fp.getActivePanelInstance(); return p?.transport === 'js' && p.adapter ? p : null; });
    const rt = await this.until(() => { const w = document.getElementById(panel.flashObjectId)?.contentWindow; return w?.__seedlingJsRuntime?.run ? w.__seedlingJsRuntime : null; });
    await this.until(() => rt.playback.solverWalk === true, 5000);
    await sm.addItemToInventory('Progressive Sword', 1);
    await sm.pingWorker?.('sword', 5000);
    await this.until(() => rt.flags?.hasSword === true, 10000);
    eventBus.publish('ui:activatePanel', { panelId: 'regionGraphPanel' }, 'tests');
    await this.wait(3000);
    if (rm.getPanelInstances().length === 0) await panelManager.createPanelForComponent('regionMapPanel', 'Region Map', 2);
    const map = await this.until(() => rm.getPanelInstances()[0]);
    eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests');
    eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' }, 'tests');
    await this.wait(1500);
    panel.setSectionOpen?.('solver', true);
    this.ctx = { panel, rt, map, rules };
    return { mapShown: map._isShown() };
  },
  async walk(room) {
    const { spawns } = await this.mods();
    const { rt, rules } = this.ctx;
    const pl = rules.preset_sidecars['1'][room.region].playable_payload;
    let spawn;
    if (room.returnFrom !== undefined) {
      const vm = await (await fetch('modules/flashPanel/atlases/seedling-map.json')).json();
      const lv = vm.levels.find((l) => l.level === pl.level);
      const door = lv.entities.find((e) => Number(e.attrs?.to) === room.returnFrom);
      spawn = spawns.returnSpawnTable(vm).get(spawns.returnKey(pl.level, Math.floor(door.x / vm.tile_size), Math.floor(door.y / vm.tile_size)));
    } else spawn = pl.exits.find((e) => e.exit_id === room.from).entrance_spawn;
    const target = room.toTile ?? pl.exits.find((e) => e.exit_id === room.to).exit_tiles[0];
    rt.playback.reset();
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [pl.level, spawn.x, spawn.y] }]);
    await this.until(() => rt.run?.level === pl.level, 10000);
    rt.playback.walkTo({ kind: 'exit', level: pl.level, tiles: [target] });
    rt.playback.play();
    return pl.level;
  },
  /** The Region Map's camera on the cells of these keys (the rooms the shots solve). */
  async zoomMap(keys) {
    const { fitCamera } = await import('./modules/procgenCore/mapCamera.js');
    const map = this.ctx.map;
    const fs = keys.map((k) => map.frames.get(k)).filter(Boolean);
    // the ART's box (a level's tiles at the frame's tile size), not the group frame around it
    const art = (f) => ({ x0: f.x, y0: f.y, x1: f.x + f.ext.w * f.tilePx, y1: f.y + f.ext.h * f.tilePx });
    const bs = fs.map(art);
    const box = { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)),
      x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) };
    map._manualCamera();
    map.camera = fitCamera(box, map.vp, { margin: 24 });
    map._requestPaint();
    await this.wait(600);
    return { box, camera: map.camera, cells: fs.length };
  },
  settled() { const s = this.ctx.rt.playback.state; return s === 'done' || s === 'failed'; },
};`;

const ROOMS = [
    { region: 'level_7', from: 'in_L6_224_32', to: 'out_stairsdown_16_32' },
    { region: 'level_5__r1c5', from: 'in_L4_64_16', to: 'out_teleporter_48_112' },
    { region: 'level_6', returnFrom: 5, toTile: [14, 2] },
];

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function run(page, { phone }) {
    page.setDefaultTimeout(120000);
    page.on('console', (msg) => { if (msg.type() === 'error') log('page error:', msg.text().slice(0, 200)); });
    log('goto', phone ? 'phone' : 'desktop');
    await page.goto(BASE);
    await page.waitForTimeout(8000);
    await page.addScriptTag({ content: PAGE_LIB });
    log('setUp');
    measurements[phone ? 'phone' : 'desktop'] = { setUp: await page.evaluate(() => window.__sr.setUp()) };
    log('setUp done', JSON.stringify(measurements[phone ? 'phone' : 'desktop'].setUp));
    const m = measurements[phone ? 'phone' : 'desktop'];
    m.walks = [];
    m.zoom = await page.evaluate(() => window.__sr.zoomMap(['level_5', 'level_6', 'level_7']));
    for (const [i, room] of ROOMS.entries()) {
        log('walk', room.region);
        if (!phone && i === ROOMS.length - 1) {
            await page.evaluate(() => window.__sr.zoomMap(['level_6']));
            // ⛓ the LIVE frame: copied in the SAME task as the paint that drew the solve in flight (a screenshot lands
            // after the solve can have finished: the live window is a few hundred ms)
            await page.evaluate(() => {
                const map = window.__sr.ctx.map;
                const paint = map.paint.bind(map);
                map.paint = () => {
                    paint();
                    if (!window.__sr.liveFrame && (map._lastPaint?.liveRoutes ?? 0) > 0) {
                        window.__sr.liveFrame = { png: map.canvas.toDataURL('image/png'), paint: { routes: map._lastPaint.routes, liveRoutes: map._lastPaint.liveRoutes, routeKeys: map._lastPaint.routeKeys } };
                    }
                };
            });
        }
        const level = await page.evaluate((r) => window.__sr.walk(r), room);
        log('walking', level);
        if (!phone && i === ROOMS.length - 1) {
            // the LIVE shot: the moment the Region Map has drawn the solve in flight (dashed) on this room
            const got = await page.waitForFunction(() => !!window.__sr.liveFrame, null, { timeout: 30000, polling: 50 })
                .then(() => true).catch(() => false);
            m.liveShot = got;
            if (got) {
                const lf = await page.evaluate(() => window.__sr.liveFrame);
                writeFileSync(`${OUT}/region-map-live-canvas.png`, Buffer.from(lf.png.split(',')[1], 'base64'));
                m.livePaint = lf.paint;
            }
        }
        await page.waitForFunction(() => window.__sr.settled(), null, { timeout: 90000, polling: 200 });
        m.walks.push({ room: room.region, level, store: await page.evaluate(async () => (await window.__sr.mods()).routes.solveRoutes.store.levels()) });
    }
    await page.evaluate(() => window.__sr.zoomMap(['level_5', 'level_6']));
    await page.waitForTimeout(800);
    m.mapPaint = await page.evaluate(() => { const p = window.__sr.ctx.map._lastPaint; return { routes: p.routes, liveRoutes: p.liveRoutes, routeKeys: p.routeKeys }; });
    if (phone) {
        await page.evaluate(async () => (await window.__sr.mods()).eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests'));
        await page.waitForTimeout(800);
        await page.evaluate(() => window.__sr.zoomMap(['level_5']));
        await page.waitForTimeout(800);
        m.scroll = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
        await page.screenshot({ path: `${OUT}/phone-390-region-map.png` });
        return;
    }
    // finals + the panel's own watcher view beside the Region Map
    await page.screenshot({ path: `${OUT}/region-map-finals-and-watcher-view.png` });
    // the Region Graph (merged, map look): it was hidden during the walks; the routes are drawn on its show
    const g = await page.evaluate(async () => {
        const sr = window.__sr;
        const { eventBus } = await sr.mods();
        eventBus.publish('ui:activatePanel', { panelId: 'regionGraphPanel' }, 'tests');
        await sr.wait(1500);
        const look = document.querySelector('.region-graph-panel-container .rg-map-look-canvas')?.mapLook;
        const cy = document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy;
        const keys = look?.stats.routeKeys ?? [];
        const nodes = cy.nodes().filter((n) => keys.includes(n.scratch('_rgMapKey')));
        if (nodes.length) cy.fit(nodes.closedNeighborhood(), 40);
        await sr.wait(1000);
        return { routes: look?.stats.routes, routeKeys: look?.stats.routeKeys, consumer: look?.solverRoutes.stats };
    });
    m.graph = g;
    await page.screenshot({ path: `${OUT}/region-graph-finals.png` });
    // ⛓ cc-23 edit 4: the bot plan's outside ring still shows with routes on (a plan STAGED on the bot's own event)
    m.botPlan = await page.evaluate(async () => {
        const sr = window.__sr;
        const { eventBus } = await sr.mods();
        eventBus.publish('playbackBot:planUpdated', {
            source: 'discovery', currentRegion: 'level_6', reason: 'staged for the shot',
            goal: { kind: 'exit', region: 'level_7', exit: 'level_7 -> level_8', to: null },
            path: [{ type: 'regionMove', sourceRegion: 'level_6', destinationRegion: 'level_7', exitUsed: 'level_6 -> level_7', instanceNumber: 1 }],
        }, 'playbackBot');
        await sr.wait(1000);
        const cy = document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy;
        return { marked: cy.elements('.bot-plan, .bot-plan-goal').map((e) => e.id()) };
    });
    await page.screenshot({ path: `${OUT}/region-graph-routes-with-bot-plan-staged.png` });
    // toggle OFF: none drawn
    m.off = await page.evaluate(async () => {
        const sr = window.__sr;
        const { settings } = await sr.mods();
        await settings.updateSetting('moduleSettings.regionGraph.showSolverRoutes', false, { persist: false });
        await sr.wait(800);
        const look = document.querySelector('.region-graph-panel-container .rg-map-look-canvas')?.mapLook;
        return { routes: look?.stats.routes, enabled: look?.solverRoutes.enabled };
    });
    await page.screenshot({ path: `${OUT}/region-graph-toggle-off.png` });
}

const browser = await chromium.launch();
for (const phone of [false, true]) {
    const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1600, height: 1000 } });
    try { await run(page, { phone }); } catch (e) { measurements[phone ? 'phoneError' : 'desktopError'] = String(e?.stack ?? e); }
    await page.close();
}
await browser.close();
writeFileSync(`${OUT}/measurements.json`, JSON.stringify(measurements, null, 2));
console.log(JSON.stringify(measurements, null, 1).slice(0, 4000));
