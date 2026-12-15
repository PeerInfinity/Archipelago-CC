/**
 * ⛓ BYTE-IDENTITY PIN (bot-discovery-mode; js-25's review addition 1) — the discovery target source shares the
 * bot's routing with Loop mode and the `sphere` / `reachable` sources. Those must not move. This file FREEZES, from
 * the slice's BASE (origin/main 1e1d62594e), on the committed Adventure seed 1:
 *   - `loopDriver.findRoute` between every ordered pair of regions (all exits, then only rule-free ones);
 *   - `loopDriver.nextTask` / `planNextLoop` over a scripted sequence of growing discovery states, for every
 *     location as the target;
 *   - the `sphere` source's whole direct-play run (every event it publishes, in order) and its final status;
 *   - the `reachable` source's calls into the timer for a fixed script of presses.
 * A change to the shared routing turns this red. Re-freeze ONLY at a base where the change is intended:
 *   UPDATE_SHARED_ROUTING_PIN=1 npx vitest run frontend/modules/playbackBot/sharedRoutingPin.test.js
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findRoute, nextTask, planNextLoop, MANA_STRATEGIES } from './loopDriver.js';
import { loadAdventureRules, loadAdventureSphereData, makePlainWorld, makeBfsPathFinder } from './testkit/adventureWorld.js';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'testkit', 'sharedRoutingPin.fixture.json');

class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.classList = { add() {}, remove() {}, contains: () => false, toggle() {} }; this.style = {}; }
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
    insertBefore(c) { return this.appendChild(c); }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }
    addEventListener() {}
    removeEventListener() {}
    setAttribute() {}
    querySelector() { return null; }
}
beforeEach(() => { globalThis.document = { createElement: (t) => new El(t) }; });
afterEach(() => { delete globalThis.document; });

function exitsOfAll(world, keep = () => true) {
    return (region) => (world.staticData.regions.get(region)?.exits ?? [])
        .filter((e) => keep(e))
        .map((e) => ({ name: e.name, to: e.connected_region }));
}

function loopDriverTrace() {
    const world = makePlainWorld(loadAdventureRules());
    const names = [...world.staticData.regions.keys()];
    const free = (e) => e.access_rule?.rule === 'True_';
    const routes = {};
    for (const a of names) {
        for (const b of names) {
            routes[`${a} -> ${b}`] = {
                all: findRoute(a, b, exitsOfAll(world)),
                free: findRoute(a, b, exitsOfAll(world, free)),
            };
        }
    }
    // Discovery grows region by region in BFS order from the start; exits of a discovered region are discovered.
    const order = [];
    const seen = new Set(['Menu']);
    const q = ['Menu'];
    while (q.length) {
        const r = q.shift();
        order.push(r);
        for (const e of world.staticData.regions.get(r).exits) {
            if (!seen.has(e.connected_region)) { seen.add(e.connected_region); q.push(e.connected_region); }
        }
    }
    const tasks = [];
    for (let k = 1; k <= order.length; k += 1) {
        const known = new Set(order.slice(0, k));
        const knownLocs = new Set(order.slice(0, Math.max(0, k - 1))
            .flatMap((r) => world.staticData.regions.get(r).locations.map((l) => l.name)));
        for (const [regionName, region] of world.staticData.regions) {
            for (const loc of region.locations) {
                const view = {
                    startRegion: 'Overworld',
                    target: { locationName: loc.name, regionName },
                    exitsOf: exitsOfAll(world),
                    isExitDiscovered: (r) => known.has(r),
                    isLocationDiscovered: (n) => knownLocs.has(n),
                    costOf: (entry) => (entry.type === 'regionMove' ? 2 : entry.type === 'locationCheck' ? 3 : 1),
                    maxMana: 9,
                    hasHidden: (r) => !known.has(r),
                };
                const plans = {};
                for (const s of [MANA_STRATEGIES.EXPLORE_FURTHEST, MANA_STRATEGIES.EXPLORE_TARGET, MANA_STRATEGIES.KEEP_ATTEMPTING]) {
                    plans[s] = planNextLoop({ ...view, strategy: s });
                }
                tasks.push({ k, loc: loc.name, task: nextTask(view), plans });
            }
        }
    }
    // A tie-heavy synthetic graph (two equal routes everywhere), so the exit ORDER findRoute breaks ties by is pinned.
    const tie = {
        A: [{ name: 'A1', to: 'B' }, { name: 'A2', to: 'C' }],
        B: [{ name: 'B1', to: 'D' }, { name: 'B2', to: 'A' }],
        C: [{ name: 'C1', to: 'D' }, { name: 'C2', to: 'A' }],
        D: [{ name: 'D1', to: 'E' }, { name: 'D2', to: 'B' }, { name: 'D3', to: 'C' }],
        E: [],
    };
    for (const a of Object.keys(tie)) {
        for (const b of Object.keys(tie)) routes[`tie ${a} -> ${b}`] = findRoute(a, b, (r) => tie[r]);
    }
    return { routes, tasks };
}

async function sphereSourceTrace(PlaybackBotUI) {
    const world = makePlainWorld(loadAdventureRules());
    const sphereData = loadAdventureSphereData();
    let bot;
    const publish = (eventName, payload) => {
        let landed = false;
        if (eventName === 'user:locationCheck') landed = world.check(payload.locationName, payload.regionName);
        if (eventName === 'user:regionMove') landed = world.move(payload.sourceRegion, payload.exitName, payload.targetRegion);
        world.published.push({ eventName, payload: { ...payload }, landed });
        if (eventName === 'user:locationCheck') bot.onLocationCheck(payload);
        if (eventName === 'user:regionMove') bot.onRegionMove(payload);
    };
    bot = new PlaybackBotUI({
        getSphereData: () => sphereData,
        getStaticData: () => world.staticData,
        getRulesJson: () => null,
        getActiveController: () => null,
        pathFinder: makeBfsPathFinder(world),
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => world.snapshot() },
        publish,
        getCurrentRegion: () => world.here,
        isLoopModeActive: () => false,
    });
    await bot.instant();
    await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^(finished|error|blocked)/), { timeout: 10000 });
    return { published: world.published, status: bot.getStatus(), log: bot.getLog(), checked: world.checked };
}

async function reachableSourceTrace(PlaybackBotUI) {
    const calls = [];
    let running = false;
    let listener = null;
    const timer = {
        begin() { calls.push('begin'); running = true; listener?.(true); },
        stop() { calls.push('stop'); running = false; listener?.(false); },
        quickCheck: async () => { calls.push('quickCheck'); return calls.length % 2 === 0; },
        isRunning: () => running,
        onRunningChanged(fn) { listener = fn; return () => { listener = null; }; },
    };
    const bot = new PlaybackBotUI({ getSphereData: () => loadAdventureSphereData(), getActiveController: () => null, timer });
    const statuses = [];
    bot.setTargetSource('reachable');
    statuses.push(bot.getStatus());
    for (const press of ['play', 'step', 'stop', 'instant', 'play', 'step', 'stop', 'step']) {
        await bot[press]();
        statuses.push(`${press}:${bot.getStatus()}`);
    }
    bot.setTargetSource('sphere');
    statuses.push(bot.getStatus());
    return { calls, statuses };
}

describe('shared routing pin (frozen from base 1e1d62594e)', () => {
    it('loopDriver, the sphere source and the reachable source give the frozen sequences', async () => {
        try { localStorage?.clear?.(); } catch { /* none */ }
        const { PlaybackBotUI } = await import('./playbackBotUI.js');
        const now = {
            loopDriver: loopDriverTrace(),
            sphere: await sphereSourceTrace(PlaybackBotUI),
            reachable: await reachableSourceTrace(PlaybackBotUI),
        };
        // The loopDriver traces are large: the fixture keeps their sha256 and a readable one-line-per-task digest.
        const sha = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
        const json = JSON.parse(JSON.stringify({
            loopDriver: {
                routesSha256: sha(now.loopDriver.routes),
                tasksSha256: sha(now.loopDriver.tasks),
                taskLines: now.loopDriver.tasks.map((t) => `${t.k} ${t.loc}: ${t.task.kind} ${t.task.region ?? ''} `
                    + `[${(t.task.hops ?? []).map((h) => h.exit).join(',')}] `
                    + Object.values(t.plans).map((p) => `${p.kind}/${p.cost ?? ''}/${p.path?.length ?? ''}`).join(' ')),
            },
            sphere: now.sphere,
            reachable: now.reachable,
        }));
        if (process.env.UPDATE_SHARED_ROUTING_PIN === '1' || !existsSync(FIXTURE)) {
            if (process.env.UPDATE_SHARED_ROUTING_PIN !== '1') throw new Error(`fixture missing: ${FIXTURE}`);
            writeFileSync(FIXTURE, `${JSON.stringify(json, null, 1)}\n`);
        }
        const frozen = JSON.parse(readFileSync(FIXTURE, 'utf8'));
        // A sanity floor, so a fixture frozen from a broken run cannot pass: the sphere run finished every row.
        expect(frozen.sphere.status).toMatch(/^finished/);
        // Minimal spoilers: the sphere log lists the 9 progression rows; the bot checks exactly those.
        expect(frozen.sphere.checked.length).toBe(9);
        expect(json.sphere).toEqual(frozen.sphere);
        expect(json.reachable).toEqual(frozen.reachable);
        expect(json.loopDriver.taskLines).toEqual(frozen.loopDriver.taskLines);
        expect(json.loopDriver.tasksSha256).toBe(frozen.loopDriver.tasksSha256);
        expect(json.loopDriver.routesSha256).toBe(frozen.loopDriver.routesSha256);
    }, 30000);
});
