import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

class FakeElement {
    constructor(tag) {
        this.tagName = tag.toUpperCase();
        this.children = [];
        this._listeners = {};
        this.classList = (() => {
            const set = new Set();
            return {
                add: (c) => set.add(c),
                remove: (c) => set.delete(c),
                contains: (c) => set.has(c),
                toggle: (c) => { set.has(c) ? set.delete(c) : set.add(c); },
            };
        })();
        this.parentNode = null;
        this.disabled = false;
        this.value = '';
        this.type = '';
        this.title = '';
        this.textContent = '';
        this.className = '';
        this.onclick = null;
        this.innerHTML = '';
    }
    appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
    }
    insertBefore(child, before) {
        child.parentNode = this;
        const idx = this.children.indexOf(before);
        if (idx === -1) this.children.push(child);
        else this.children.splice(idx, 0, child);
        return child;
    }
    removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
        child.parentNode = null;
        return child;
    }
    addEventListener(name, fn) {
        if (!this._listeners[name]) this._listeners[name] = [];
        this._listeners[name].push(fn);
    }
    removeEventListener() {}
    queryAll(predicate, out = []) {
        for (const child of this.children) {
            if (predicate(child)) out.push(child);
            child.queryAll?.(predicate, out);
        }
        return out;
    }
}

const fakeDocument = {
    createElement(tag) { return new FakeElement(tag); },
};

beforeEach(() => { globalThis.document = fakeDocument; });
afterEach(() => { delete globalThis.document; });

import { PlaybackBotUI, BOT_STEP_GLYPH, BOT_STEP_TITLE, buildLocationIndex, buildSphereQueue, formatSphereTag } from './playbackBotUI.js';
import { PlaybackControlBar } from '../shared/playbackControlBar.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { regionScopeOf, routeCollectionRows, routeEventsBefore, routeEventsPlan, scopeReads } from './routeEvents.js';
import { gameStateEventsOf } from '../procgenCore/eventRoute.js';
import { setNameGate } from '../discovery/nameGate.js';

const SAMPLE_SPHERE_DATA = [
    { sphereIndex: 0, fractionalIndex: 0, locations: [], accessibleRegions: ['Menu'], accessibleLocations: ['Free Loc'] },
    { sphereIndex: 0, fractionalIndex: 1, locations: ['Free Loc'], accessibleRegions: [], accessibleLocations: ['Locked Loc'] },
];

function makeFakeController() {
    const calls = [];
    const record = (method) => (...args) => { calls.push({ method, args }); };
    return {
        calls,
        play:    record('play'),
        stop:    record('stop'),
        step:    record('step'),
        instant: record('instant'),
        reset:   record('reset'),
        setRate: record('setRate'),
        walkTo:  record('walkTo'),
    };
}

describe('PlaybackBotUI — initialization', () => {
    it('mounts with control bar and status display', () => {
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, getActiveController: () => makeFakeController() });
        const root = bot.getElement();
        expect(root).toBeTruthy();
        const status = root.queryAll((el) => el.className === 'playback-bot-status')[0];
        expect(status?.textContent).toMatch(/2 entries/);
    });

    it('reports no sphere log when data is empty', () => {
        const bot = new PlaybackBotUI({ getSphereData: () => [], getActiveController: () => makeFakeController() });
        const status = bot.getElement().queryAll((el) => el.className === 'playback-bot-status')[0];
        expect(status?.textContent).toMatch(/No sphere log loaded/);
    });
});

describe('PlaybackBotUI — dispatches to the active substrate controller', () => {
    it('play() invokes controller.play with a rate', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, getActiveController: () => controller });
        bot.play(7);
        const last = controller.calls.at(-1);
        expect(last.method).toBe('play');
        expect(last.args[0]).toBe(7);
    });

    it('stop() invokes controller.stop', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, getActiveController: () => controller });
        bot.stop();
        expect(controller.calls.at(-1).method).toBe('stop');
    });

    it('step() invokes controller.step', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, getActiveController: () => controller });
        bot.step();
        expect(controller.calls.at(-1).method).toBe('step');
    });

    it('reset() invokes controller.reset', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, getActiveController: () => controller });
        bot.reset();
        expect(controller.calls.at(-1).method).toBe('reset');
    });

    it('setRate() invokes controller.setRate with rate', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, getActiveController: () => controller });
        bot.setRate(12);
        const last = controller.calls.at(-1);
        expect(last.method).toBe('setRate');
        expect(last.args[0]).toBe(12);
    });

    it('survives a missing controller without throwing', () => {
        // No getActiveController injected and no proxy / region either,
        // so the default _resolveController returns null. Bot must
        // silently no-op rather than throw.
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA });
        expect(() => bot.play()).not.toThrow();
        expect(() => bot.stop()).not.toThrow();
        expect(() => bot.setRate(8)).not.toThrow();
    });
});

describe('buildLocationIndex', () => {
    it('maps every location to its region', () => {
        const staticData = {
            regions: new Map([
                ['Menu', { exits: [], locations: [] }],
                ['region_2_2', {
                    locations: [
                        { name: 'region_2_2__key_red_pickup__4_4', id: 1 },
                        { name: 'region_2_2__key_green_pickup__7_3', id: 2 },
                    ],
                }],
                ['region_3_2', {
                    locations: [{ name: 'region_3_2__key_blue_pickup__5_9', id: 3 }],
                }],
            ]),
        };
        const idx = buildLocationIndex(staticData);
        expect(idx.size).toBe(3);
        expect(idx.get('region_2_2__key_red_pickup__4_4')).toBe('region_2_2');
        expect(idx.get('region_2_2__key_green_pickup__7_3')).toBe('region_2_2');
        expect(idx.get('region_3_2__key_blue_pickup__5_9')).toBe('region_3_2');
    });

    it('skips regions without a locations array', () => {
        const staticData = {
            regions: new Map([
                ['Menu', { exits: [{ name: 'GameStart' }] }],   // no `locations`
                ['region_a', { locations: [{ name: 'Loc A' }] }],
            ]),
        };
        const idx = buildLocationIndex(staticData);
        expect(idx.size).toBe(1);
        expect(idx.get('Loc A')).toBe('region_a');
    });

    it('skips locations without a name', () => {
        const staticData = {
            regions: new Map([
                ['region_a', { locations: [
                    { name: 'Loc A', id: 1 },
                    { id: 2 },                  // unnamed — defensive
                    { name: 'Loc B', id: 3 },
                ] }],
            ]),
        };
        const idx = buildLocationIndex(staticData);
        expect(idx.size).toBe(2);
        expect(idx.get('Loc A')).toBe('region_a');
        expect(idx.get('Loc B')).toBe('region_a');
    });

    it('returns an empty Map when staticData has no regions', () => {
        expect(buildLocationIndex({}).size).toBe(0);
        expect(buildLocationIndex(null).size).toBe(0);
        expect(buildLocationIndex({ regions: null }).size).toBe(0);
    });
});

describe('buildSphereQueue', () => {
    function idx(...pairs) {
        return new Map(pairs);
    }

    it('flattens multi-sphere entries in order', () => {
        const data = [
            { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A', 'Loc B'] },
            { sphereIndex: 1, fractionalIndex: 0, locations: ['Loc C'] },
            { sphereIndex: 1, fractionalIndex: 1, locations: ['Loc D'] },
        ];
        const queue = buildSphereQueue(data, idx(
            ['Loc A', 'rA'], ['Loc B', 'rB'], ['Loc C', 'rC'], ['Loc D', 'rD'],
        ));
        expect(queue.map((e) => e.locationName)).toEqual(['Loc A', 'Loc B', 'Loc C', 'Loc D']);
        expect(queue.map((e) => e.regionName)).toEqual(['rA', 'rB', 'rC', 'rD']);
    });

    it('preserves sphereIndex / fractionalIndex on every entry', () => {
        const data = [
            { sphereIndex: 0, fractionalIndex: 3, locations: ['Loc A'] },
        ];
        const queue = buildSphereQueue(data, idx(['Loc A', 'rA']));
        expect(queue[0]).toEqual({
            locationName: 'Loc A',
            regionName: 'rA',
            sphereIndex: 0,
            fractionalIndex: 3,
        });
    });

    it('drops locations whose region is not in the index', () => {
        const data = [
            { sphereIndex: 0, fractionalIndex: 0, locations: ['Loc A', 'Mystery', 'Loc B'] },
        ];
        const queue = buildSphereQueue(data, idx(['Loc A', 'rA'], ['Loc B', 'rB']));
        expect(queue.map((e) => e.locationName)).toEqual(['Loc A', 'Loc B']);
    });

    it('skips entries without a locations array (e.g. metadata or empty sphere)', () => {
        const data = [
            { sphereIndex: 0, fractionalIndex: 0 },         // no locations key
            { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
            { sphereIndex: 0, fractionalIndex: 2, locations: [] },
        ];
        const queue = buildSphereQueue(data, idx(['Loc A', 'rA']));
        expect(queue.map((e) => e.locationName)).toEqual(['Loc A']);
    });

    it('returns an empty queue for empty / invalid inputs', () => {
        expect(buildSphereQueue([], new Map())).toEqual([]);
        expect(buildSphereQueue(null, new Map())).toEqual([]);
        expect(buildSphereQueue([{ locations: ['x'] }], null)).toEqual([]);
    });
});

describe('PlaybackBotUI — sphere-log play loop', () => {
    // Helpers shared across this describe block. Each test builds its
    // own bot so module-scope state from prior tests is irrelevant.
    function makeStaticData() {
        return {
            regions: new Map([
                ['region_a', { locations: [{ name: 'Loc A', id: 1 }] }],
                ['region_b', { locations: [{ name: 'Loc B', id: 2 }] }],
                ['region_c', { locations: [{ name: 'Loc C', id: 3 }] }],
            ]),
        };
    }

    function makeSphereData() {
        return [
            { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
            { sphereIndex: 0, fractionalIndex: 2, locations: ['Loc B'] },
            { sphereIndex: 1, fractionalIndex: 0, locations: ['Loc C'] },
        ];
    }

    function makeBot({
        sphereData = makeSphereData(),
        staticData = makeStaticData(),
        pathFinder = { findPathWithExits: () => null },
    } = {}) {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
            pathFinder,
        });
        return { bot, controller };
    }

    it('builds the queue lazily on first play', () => {
        const { bot } = makeBot();
        expect(bot.getQueueLength()).toBe(0);    // not yet built
        bot.play();
        expect(bot.getQueueLength()).toBe(3);
    });

    it('same-region head publishes walkTo location', () => {
        const { bot, controller } = makeBot();
        // Pretend the visualizer is already in region_a — simulate the
        // initial user:regionMove that the procgen player synthesizes
        // on rules-loaded.
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        const walkTo = controller.calls.find((c) => c.method === 'walkTo');
        expect(walkTo.args[0]).toEqual({ kind: 'location', name: 'Loc A' });
    });

    it.each([['has no goal any more', false, 2], ['still has its goal', true, 1], ['shows another region', undefined, 1], ['does not answer (every other kind of room)', null, 1]])('the same region entered again, the controller %s', (_what, answer, times) => {
        const { bot, controller } = makeBot();
        if (answer !== null) controller.hasGoal = () => answer;
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        bot.onRegionMove({ sourceRegion: 'Menu', targetRegion: 'region_a' });
        const walks = controller.calls.filter((c) => c.method === 'walkTo');
        expect(walks.map((c) => c.args[0])).toEqual(Array(times).fill({ kind: 'location', name: 'Loc A' }));
    });

    it('cross-region head publishes walkTo exit using the first hop from PathFinder', () => {
        const pathFinder = {
            findPathWithExits: (from, to) => {
                expect(from).toBe('region_a');
                expect(to).toBe('region_b');
                return { steps: [
                    { region: 'region_a', exitUsed: null },
                    { region: 'region_b', exitUsed: 'a_to_b_exit' },
                ], length: 1 };
            },
        };
        const { bot, controller } = makeBot({ pathFinder });
        bot.onRegionMove({ targetRegion: 'region_a' });
        // Pre-mark Loc A as collected so the head is Loc B (region_b).
        bot.onLocationCheck({ locationName: 'Loc A' });
        bot.play();
        const walkTo = controller.calls.find((c) => c.method === 'walkTo');
        expect(walkTo.args[0]).toEqual({ kind: 'exit', name: 'a_to_b_exit' });
    });

    it('advances cursor on system:locationCheck for the matching head', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(bot.getCursor()).toBe(0);
        bot.onLocationCheck({ locationName: 'Loc A' });
        expect(bot.getCursor()).toBe(1);
    });

    it('skips queue entries collected incidentally (advance-past-checked)', () => {
        // Bot is walking toward Loc A but the visualizer's path passes
        // over Loc B (a future head); bot should pre-advance past Loc B
        // when it sees that event so the cursor doesn't stall on a
        // location stateManager already considers checked.
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(bot.getCursor()).toBe(0);
        bot.onLocationCheck({ locationName: 'Loc B' });   // incidental
        bot.onLocationCheck({ locationName: 'Loc A' });   // matches head
        // After Loc A: cursor past Loc A AND past Loc B (already in
        // _checkedSoFar). New head is Loc C.
        expect(bot.getCursor()).toBe(2);
    });

    it('seeds checked locations from the stateManager snapshot on play', () => {
        // Checks that happened before the bot could observe them
        // (panel mounted late, or an auto-playing substrate like
        // bounce collected pickups before the user pressed Play) must
        // not stall the cursor — walking to an already-checked
        // location never produces a locationCheck event.
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: makeSphereData,
            getStaticData: makeStaticData,
            getActiveController: () => controller,
            pathFinder: { findPathWithExits: () => null },
            stateManagerProxy: {
                getLatestStateSnapshot: () => ({ checkedLocations: ['Loc A'] }),
            },
        });
        bot.onRegionMove({ targetRegion: 'region_b' });
        bot.play();
        // Head skipped Loc A (snapshot-checked) and went straight to
        // Loc B in the current region.
        const walkTo = controller.calls.find((c) => c.method === 'walkTo');
        expect(walkTo.args[0]).toEqual({ kind: 'location', name: 'Loc B' });
        expect(bot.getCursor()).toBe(1);
    });

    it('region change retriggers walkTo for the new region', () => {
        const pathFinder = {
            findPathWithExits: () => ({ steps: [
                { region: 'region_a', exitUsed: null },
                { region: 'region_b', exitUsed: 'a_to_b' },
            ], length: 1 }),
        };
        const { bot, controller } = makeBot({ pathFinder });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.onLocationCheck({ locationName: 'Loc A' });
        bot.play();
        // First walkTo: exit out of region_a.
        const firstWalkTo = controller.calls.find((c) => c.method === 'walkTo');
        expect(firstWalkTo.args[0]).toEqual({ kind: 'exit', name: 'a_to_b' });

        // Visualizer crosses into region_b — bot now in same region as
        // head and should publish a walkTo location.
        bot.onRegionMove({ targetRegion: 'region_b' });
        const walkTos = controller.calls.filter((c) => c.method === 'walkTo');
        expect(walkTos.at(-1).args[0]).toEqual({ kind: 'location', name: 'Loc B' });
    });

    it('AN-MYST-3: the loop runner\'s failed end leaves the bot inactive and is handed to the panel\'s reporter', () => {
        const reported = [];
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, loopRunnerDeps: { onFailed: (plan) => reported.push(plan.reason) } });
        const runner = bot.getLoopRunner();
        bot._isActive = true;
        runner._d.onStatus('failed — the page failed');
        runner._d.onFailed({ kind: 'failed', reason: 'the page failed' });
        expect(bot.getStatus()).toBe('failed — the page failed');
        expect(bot._isActive).toBe(false);
        expect(reported).toEqual(['the page failed']);
    });

    it('queue empty -> publishes stop and status reads finished', () => {
        // Single-location queue so we exercise clean-finish without
        // exiting the start region (which would need PathFinder).
        const { bot, controller } = makeBot({
            sphereData: [
                { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
            ],
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(bot.isActive()).toBe(true);
        bot.onLocationCheck({ locationName: 'Loc A' });
        // Cursor advanced past the only entry → bot recognizes done.
        expect(bot.getCursor()).toBe(1);
        expect(bot.getStatus()).toMatch(/^finished — 1 location visited/);
        expect(bot.isActive()).toBe(false);
        const lastCmd = controller.calls.at(-1).method;
        expect(lastCmd).toBe('stop');
    });

    it('PathFinder returning null -> error status, stop event, isActive=false', () => {
        const pathFinder = { findPathWithExits: () => null };
        const { bot, controller } = makeBot({ pathFinder });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.onLocationCheck({ locationName: 'Loc A' });
        bot.play();   // Head is Loc B (region_b), no path returned
        expect(bot.getStatus()).toMatch(/^error: no path from region_a to region_b/);
        expect(bot.isActive()).toBe(false);
        const lastCmd = controller.calls.at(-1).method;
        expect(lastCmd).toBe('stop');
    });

    it('stop() pauses without resetting cursor', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        bot.onLocationCheck({ locationName: 'Loc A' });
        const cursorBefore = bot.getCursor();
        bot.stop();
        expect(bot.isActive()).toBe(false);
        expect(bot.getCursor()).toBe(cursorBefore);
    });

    it('reset() clears cursor + queue + status', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        bot.onLocationCheck({ locationName: 'Loc A' });
        expect(bot.getCursor()).toBe(1);
        bot.reset();
        expect(bot.getCursor()).toBe(0);
        expect(bot.getQueueLength()).toBe(0);   // queue cleared, will rebuild on next play
        expect(bot.getStatus()).toBe('idle');
        expect(bot.isActive()).toBe(false);
    });

    it('reset() clears the dispatcher event log so a new run starts clean', () => {
        const { bot } = makeBot();
        bot.logDispatcherEvent('user:locationCheck', { locationName: 'Loc A' }, 'propagated');
        bot.logDispatcherEvent('user:regionMove', { targetRegion: 'region_a' }, 'propagated');
        expect(bot.getDispatcherLog().length).toBe(2);
        bot.reset();
        expect(bot.getDispatcherLog()).toEqual([]);
    });

    it('walkTo dedup keys on currentRegion so same-named exits in different regions both publish', () => {
        // Cross-region routing regression: when the bot routes through
        // a chain of regions, each region may have an exit with the
        // SAME name (e.g. region_2_3.exit_1 and region_3_3.exit_1 both
        // exist in AP_3). The bot's dedup must not collapse them, or
        // the second region's walkTo gets silently skipped and the
        // visualizer stalls. This test fakes that exact pattern:
        // currentRegion changes but the head's first-hop exit name
        // happens to be identical.
        const seenWalkTos = [];
        const pathFinder = {
            findPathWithExits: (from, to) => ({ steps: [
                { region: from, exitUsed: null },
                { region: to, exitUsed: 'exit_1' },     // same name in both regions
            ], length: 1 }),
        };
        const { bot, controller } = makeBot({
            sphereData: [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc Z'] }],
            staticData: {
                regions: new Map([
                    ['region_a', { locations: [] }],
                    ['region_b', { locations: [] }],
                    ['region_z', { locations: [{ name: 'Loc Z' }] }],
                ]),
            },
            pathFinder,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        // First walkTo: exit_1 from region_a.
        const firstWalk = controller.calls.find((c) => c.method === 'walkTo');
        expect(firstWalk.args[0]).toEqual({ kind: 'exit', name: 'exit_1' });

        // Cross into region_b. Bot computes new path; first hop is
        // STILL named 'exit_1', but in a different region. Without
        // region-keyed dedup, this second walkTo would be silently
        // skipped.
        bot.onRegionMove({ targetRegion: 'region_b' });
        const walkTos = controller.calls.filter((c) => c.method === 'walkTo');
        expect(walkTos).toHaveLength(2);
        expect(walkTos[1].args[0]).toEqual({ kind: 'exit', name: 'exit_1' });
    });

    it('redundant walkTo publishes are de-duped while head is unchanged', () => {
        const { bot, controller } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        const walkTosAfterPlay = controller.calls.filter((c) => c.method === 'walkTo').length;
        // Mid-leg event for an unrelated location — bot's
        // _publishNextWalkTo runs again but the head/sig hasn't
        // changed, so no second walkTo should fire.
        bot.onLocationCheck({ locationName: 'Unrelated location' });
        const walkTosAfterEvent = controller.calls.filter((c) => c.method === 'walkTo').length;
        expect(walkTosAfterEvent).toBe(walkTosAfterPlay);
    });

    it('thin-remote fallback when no sphere data is loaded', () => {
        const { bot, controller } = makeBot({ sphereData: [] });
        bot.play(7);
        // Empty queue → bot doesn't try to drive; just publishes play.
        expect(bot.getStatus()).toBe('no sphere log');
        const lastCmd = controller.calls.at(-1);
        expect(lastCmd.method).toBe('play');
        expect(lastCmd.args[0]).toBe(7);
    });

    // The active-bot singleton moved to the panel layer in Phase 1
    // of the playback-bot refactor — the bot is now a plain widget
    // owned by PlaybackBotPanel. Tests for that singleton live in
    // playbackBot/index.js / playbackBotPanel.js if/when they grow.
});

describe('PlaybackBotUI — manual walkToTile', () => {
    function makeStaticData() {
        return {
            regions: new Map([
                ['region_a', { locations: [] }],
                ['region_b', { locations: [] }],
                ['region_c', { locations: [] }],
            ]),
        };
    }

    function makeBot({
        pathFinder = { findPathWithExits: () => null },
        staticData = makeStaticData(),
    } = {}) {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => [],
            getStaticData: () => staticData,
            getActiveController: () => controller,
            pathFinder,
        });
        return { bot, controller };
    }

    it('rejects invalid arguments without dispatching', () => {
        const { bot, controller } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        const before = controller.calls.length;
        expect(bot.walkToTile('', 0, 0)).toEqual({ ok: false, reason: 'invalid arguments' });
        expect(bot.walkToTile('region_a', NaN, 0)).toEqual({ ok: false, reason: 'invalid arguments' });
        expect(bot.walkToTile('region_a', 0, NaN)).toEqual({ ok: false, reason: 'invalid arguments' });
        expect(controller.calls.length).toBe(before);
    });

    it('refuses while the sphere queue is active', () => {
        const { bot } = makeBot({
            staticData: { regions: new Map([['region_a', { locations: [{ name: 'Loc A' }] }]]) },
        });
        // Inject a synthetic queue + active state so we don't have to
        // wire up real sphere data just to assert the guard.
        bot._isActive = true;
        const r = bot.walkToTile('region_a', 1, 2);
        expect(r.ok).toBe(false);
        expect(r.reason).toMatch(/sphere queue is active/);
    });

    it('same-region target publishes kind:tile walkTo and clears pending', () => {
        const { bot, controller } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        const r = bot.walkToTile('region_a', 5, 7);
        expect(r).toEqual({ ok: true });
        const walkTo = controller.calls.find((c) => c.method === 'walkTo');
        expect(walkTo.args[0]).toEqual({ kind: 'tile', region: 'region_a', x: 5, y: 7 });
        // Pending cleared so a stray onRegionMove doesn't re-fire.
        expect(bot._pendingManualTarget).toBeNull();
    });

    it('cross-region target routes through PathFinder via exit walkTo', () => {
        const calls = [];
        const pathFinder = {
            findPathWithExits: (from, to) => {
                calls.push([from, to]);
                return { steps: [
                    { region: from, exitUsed: null },
                    { region: to, exitUsed: 'a_to_b' },
                ], length: 1 };
            },
        };
        const { bot, controller } = makeBot({ pathFinder });
        bot.onRegionMove({ targetRegion: 'region_a' });
        const r = bot.walkToTile('region_b', 3, 4);
        expect(r.ok).toBe(true);
        expect(calls).toEqual([['region_a', 'region_b']]);
        const walkTo = controller.calls.find((c) => c.method === 'walkTo');
        expect(walkTo.args[0]).toEqual({ kind: 'exit', name: 'a_to_b' });
        // Pending stays set so the next regionMove finishes the route.
        expect(bot._pendingManualTarget).toEqual({ kind: 'tile', region: 'region_b', x: 3, y: 4 });
        expect(bot.getStatus()).toMatch(/routing via "a_to_b" → \(region_b 3,4\)/);
    });

    it('region transition finishes a cross-region tile route', () => {
        const pathFinder = {
            findPathWithExits: () => ({ steps: [
                { region: 'region_a', exitUsed: null },
                { region: 'region_b', exitUsed: 'a_to_b' },
            ], length: 1 }),
        };
        const { bot, controller } = makeBot({ pathFinder });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.walkToTile('region_b', 3, 4);
        // Simulate the visualizer crossing the exit.
        bot.onRegionMove({ targetRegion: 'region_b' });
        const walkTos = controller.calls.filter((c) => c.method === 'walkTo');
        // Last walkTo: the final-leg tile walk in region_b.
        expect(walkTos.at(-1).args[0]).toEqual({
            kind: 'tile', region: 'region_b', x: 3, y: 4,
        });
        expect(bot._pendingManualTarget).toBeNull();
    });

    it('PathFinder failure surfaces error status and clears pending', () => {
        const pathFinder = { findPathWithExits: () => null };
        const { bot, controller } = makeBot({ pathFinder });
        bot.onRegionMove({ targetRegion: 'region_a' });
        const r = bot.walkToTile('region_b', 0, 0);
        // walkToTile itself returns ok — the PathFinder failure is
        // surfaced via status, matching walkToLocation's behavior.
        expect(r.ok).toBe(true);
        expect(bot.getStatus()).toMatch(/^error: no path from region_a to region_b/);
        expect(bot._pendingManualTarget).toBeNull();
        // No walkTo should have been published.
        expect(controller.calls.find((c) => c.method === 'walkTo')).toBeUndefined();
    });

    it('back-to-back tile walkTos to different (x,y) both publish (dedup respects coords)', () => {
        const { bot, controller } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.walkToTile('region_a', 1, 1);
        bot.walkToTile('region_a', 2, 2);
        const walkTos = controller.calls.filter((c) => c.method === 'walkTo');
        expect(walkTos).toHaveLength(2);
        expect(walkTos[0].args[0]).toMatchObject({ kind: 'tile', x: 1, y: 1 });
        expect(walkTos[1].args[0]).toMatchObject({ kind: 'tile', x: 2, y: 2 });
    });
});

describe('formatSphereTag', () => {
    it('formats integer sphere as "Sphere N → "', () => {
        expect(formatSphereTag({ sphereIndex: 0, fractionalIndex: 0 })).toBe('Sphere 0 → ');
        expect(formatSphereTag({ sphereIndex: 2 })).toBe('Sphere 2 → ');
    });

    it('formats fractional sphere as "Sphere N.M → "', () => {
        expect(formatSphereTag({ sphereIndex: 0, fractionalIndex: 1 })).toBe('Sphere 0.1 → ');
        expect(formatSphereTag({ sphereIndex: 1, fractionalIndex: 8 })).toBe('Sphere 1.8 → ');
    });

    it('returns "" when sphereIndex is missing', () => {
        expect(formatSphereTag({})).toBe('');
        expect(formatSphereTag(null)).toBe('');
        expect(formatSphereTag(undefined)).toBe('');
    });
});

describe('PlaybackBotUI — rendered status line', () => {
    // Same fixture as the play-loop tests, but here we assert what
    // ends up in the status DOM element so the user can see it.
    function makeBotWithSpheres() {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => [
                { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
                { sphereIndex: 0, fractionalIndex: 2, locations: ['Loc B'] },
                { sphereIndex: 1, fractionalIndex: 0, locations: ['Loc C'] },
            ],
            getStaticData: () => ({
                regions: new Map([
                    ['region_a', { locations: [{ name: 'Loc A' }] }],
                    ['region_b', { locations: [{ name: 'Loc B' }] }],
                    ['region_c', { locations: [{ name: 'Loc C' }] }],
                ]),
            }),
            getActiveController: () => controller,
            pathFinder: { findPathWithExits: (from, to) => ({ steps: [
                { region: from, exitUsed: null },
                { region: to, exitUsed: `${from}_to_${to}` },
            ], length: 1 }) },
        });
        return bot;
    }

    function statusText(bot) {
        return bot.getElement().queryAll((el) => el.className === 'playback-bot-status')[0]?.textContent;
    }

    it('shows "Sphere log loaded: N entries" when idle', () => {
        const bot = makeBotWithSpheres();
        expect(statusText(bot)).toMatch(/^Sphere log loaded: 3 entries\.$/);
    });

    it('shows "No sphere log loaded" when there is no sphere data', () => {
        const bot = new PlaybackBotUI({ getSphereData: () => [], getActiveController: () => makeFakeController() });
        expect(statusText(bot)).toMatch(/^No sphere log loaded\.$/);
    });

    it('shows "Sphere X.Y → walking to ..." for a same-region head', () => {
        const bot = makeBotWithSpheres();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(statusText(bot)).toBe('Sphere 0.1 → walking to "Loc A" (1/3)');
    });

    it('shows "Sphere X.Y → routing via ..." for a cross-region head', () => {
        const bot = makeBotWithSpheres();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.onLocationCheck({ locationName: 'Loc A' });   // advance past first head
        bot.play();
        // Head is now Loc B in region_b; bot is in region_a.
        expect(statusText(bot)).toBe('Sphere 0.2 → routing via "region_a_to_region_b" → region_b (2/3)');
    });

    it('shows "waiting for region" when no region move has fired yet', () => {
        const bot = makeBotWithSpheres();
        bot.play();   // no preceding onRegionMove
        expect(statusText(bot)).toBe('Sphere 0.1 → waiting for region (1/3)');
    });

    it('shows "finished — N location(s) visited" after the queue drains', () => {
        const bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] }],
            getStaticData: () => ({ regions: new Map([['region_a', { locations: [{ name: 'Loc A' }] }]]) }),
            getActiveController: () => makeFakeController(),
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        bot.onLocationCheck({ locationName: 'Loc A' });
        expect(statusText(bot)).toBe('finished — 1 location visited');
    });

    it('shows error string when PathFinder returns no path', () => {
        const bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc B'] }],
            getStaticData: () => ({ regions: new Map([
                ['region_a', { locations: [] }],
                ['region_b', { locations: [{ name: 'Loc B' }] }],
            ]) }),
            getActiveController: () => makeFakeController(),
            pathFinder: { findPathWithExits: () => null },
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(statusText(bot)).toBe('error: no path from region_a to region_b');
    });

    it('reverts to the static idle line after reset()', () => {
        const bot = makeBotWithSpheres();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(statusText(bot)).not.toMatch(/^Sphere log loaded/);
        bot.reset();
        expect(statusText(bot)).toMatch(/^Sphere log loaded: 3 entries\.$/);
    });
});

describe('PlaybackBotUI — append-only log', () => {
    function makeBot() {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => [
                { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
                { sphereIndex: 0, fractionalIndex: 2, locations: ['Loc B'] },
            ],
            getStaticData: () => ({ regions: new Map([
                ['region_a', { locations: [{ name: 'Loc A' }] }],
                ['region_b', { locations: [{ name: 'Loc B' }] }],
            ]) }),
            getActiveController: () => controller,
            pathFinder: { findPathWithExits: (from, to) => ({ steps: [
                { region: from, exitUsed: null },
                { region: to, exitUsed: `${from}_to_${to}` },
            ], length: 1 }) },
        });
        return { bot, controller };
    }

    function logEntries(bot) {
        const logEl = bot.getElement().queryAll((el) => el.className === 'playback-bot-log')[0];
        return logEl?.children?.map((c) => c.textContent) ?? [];
    }

    it('appends a new entry when the bot transitions to a new state', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        // play() → walkTo location for queue head Loc A.
        const log = bot.getLog();
        expect(log).toEqual(['Sphere 0.1 → walking to "Loc A" (1/2)']);
    });

    it('records every distinct state transition in order', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();                                    // walking to Loc A
        bot.onLocationCheck({ locationName: 'Loc A' }); // routing via region_a_to_region_b
        bot.onRegionMove({ targetRegion: 'region_b' }); // walking to Loc B
        bot.onLocationCheck({ locationName: 'Loc B' }); // finished
        const log = bot.getLog();
        expect(log).toEqual([
            'Sphere 0.1 → walking to "Loc A" (1/2)',
            'Sphere 0.2 → routing via "region_a_to_region_b" → region_b (2/2)',
            'Sphere 0.2 → walking to "Loc B" (2/2)',
            'finished — 2 locations visited',
        ]);
    });

    it('dedupes consecutive identical status (mid-leg incidental events)', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        // Mid-leg: an unrelated location-check event arrives. The bot
        // re-evaluates _publishNextWalkTo, which would compute the
        // same status string (head unchanged). Log shouldn't grow.
        bot.onLocationCheck({ locationName: 'Some unrelated location' });
        bot.onLocationCheck({ locationName: 'Another unrelated location' });
        const log = bot.getLog();
        expect(log).toEqual(['Sphere 0.1 → walking to "Loc A" (1/2)']);
    });

    it('reset() clears the log', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(bot.getLog().length).toBeGreaterThan(0);
        bot.reset();
        expect(bot.getLog()).toEqual([]);
    });

    it('flushes the stateManager worker before cross-region path-finding', async () => {
        // Regression: the bot used to call findPathWithExits synchronously
        // after onLocationCheck, but the stateManager worker applies the
        // pickup asynchronously — without a flush, the snapshot the
        // PathFinder reads still showed the just-unlocked region as
        // 'unreachable' and the route was rejected. Verify that a proxy
        // with pingWorker is round-tripped before findPathWithExits runs,
        // and that findPathWithExits is called only after the ping resolves.
        const calls = [];
        const pings = [];
        const proxy = {
            pingWorker: (label) => {
                calls.push(`ping:${label}`);
                return new Promise((r) => { pings.push(r); });
            },
        };
        const bot = new PlaybackBotUI({
            getSphereData: () => [
                { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
                { sphereIndex: 0, fractionalIndex: 2, locations: ['Loc B'] },
            ],
            getStaticData: () => ({ regions: new Map([
                ['region_a', { locations: [{ name: 'Loc A' }] }],
                ['region_b', { locations: [{ name: 'Loc B' }] }],
            ]) }),
            getActiveController: () => makeFakeController(),
            pathFinder: { findPathWithExits: (from, to) => {
                calls.push(`findPath:${from}->${to}`);
                return { steps: [
                    { region: from, exitUsed: null },
                    { region: to, exitUsed: `${from}_to_${to}` },
                ], length: 1 };
            } },
            stateManagerProxy: proxy,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        const playing = bot.play();                          // walk to Loc A (same region — flushed too)
        pings.shift()();
        await playing;
        calls.length = 0;
        bot.onLocationCheck({ locationName: 'Loc A' });      // cross-region — should ping then path-find
        // Before the ping resolves, only the ping is recorded.
        expect(calls).toEqual(['ping:playbackBot:flush']);
        pings.shift()();
        await new Promise((r) => setTimeout(r, 0));
        expect(calls).toEqual(['ping:playbackBot:flush', 'findPath:region_a->region_b']);
    });

    it('flushes the stateManager worker before a SAME-region walkTo', async () => {
        // Regression (tutorial drafts procgen-shuffled-spiral and
        // procgen-grid-growth, 2026-10-10): the Maze panel hands the
        // snapshot's inventory to its tile planner on every walkTo. The
        // bot published a same-region walkTo synchronously after
        // onLocationCheck, so the planner saw the snapshot from BEFORE the
        // pickup — no key, door shut — and stuck with "walkToTile: no path
        // … under current inventory". The walkTo must wait for the flush.
        const pings = [];
        const proxy = { pingWorker: () => new Promise((r) => { pings.push(r); }) };
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => [
                { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
                { sphereIndex: 0, fractionalIndex: 2, locations: ['Loc A2'] },
            ],
            getStaticData: () => ({ regions: new Map([
                ['region_a', { locations: [{ name: 'Loc A' }, { name: 'Loc A2' }] }],
            ]) }),
            getActiveController: () => controller,
            stateManagerProxy: proxy,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        const playing = bot.play();
        pings.shift()();
        await playing;
        const walkTos = () => controller.calls.filter((c) => c.method === 'walkTo').map((c) => c.args[0].name);
        expect(walkTos()).toEqual(['Loc A']);
        bot.onLocationCheck({ locationName: 'Loc A' });
        // The ping is outstanding: nothing may have been published yet.
        expect(pings.length).toBe(1);
        expect(walkTos()).toEqual(['Loc A']);
        pings.shift()();
        await new Promise((r) => setTimeout(r, 0));
        expect(walkTos()).toEqual(['Loc A', 'Loc A2']);
    });

    it('takes the same-region branch when onRegionMove fires during the flush await', async () => {
        // Race regression: onRegionMove can fire while we await
        // pingWorker — the visualizer crosses an exit on its own
        // clock — and currentRegion ends up matching the head region.
        // Deciding the branch BEFORE the await sent PathFinder (X, X),
        // a length-0 path, and the error "no path from X to X"; every
        // branch is now decided after the flush.
        const findPathCalls = [];
        const pings = [];
        const proxy = { pingWorker: () => new Promise((r) => { pings.push(r); }) };
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => [
                { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
                { sphereIndex: 0, fractionalIndex: 2, locations: ['Loc B'] },
            ],
            getStaticData: () => ({ regions: new Map([
                ['region_a', { locations: [{ name: 'Loc A' }] }],
                ['region_b', { locations: [{ name: 'Loc B' }] }],
            ]) }),
            getActiveController: () => controller,
            pathFinder: { findPathWithExits: (from, to) => {
                findPathCalls.push(`${from}->${to}`);
                return { steps: [
                    { region: from, exitUsed: null },
                    { region: to, exitUsed: `${from}_to_${to}` },
                ], length: 1 };
            } },
            stateManagerProxy: proxy,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        const playing = bot.play();                          // walk to Loc A
        pings.shift()();
        await playing;
        bot.onLocationCheck({ locationName: 'Loc A' });      // sphere 0.2 wants region_b — cross-region path
        // While awaiting flush, the visualizer crosses an exit and
        // updates currentRegion to region_b — just as it would in
        // production when the visualizer's clock runs concurrently.
        bot.onRegionMove({ targetRegion: 'region_b' });
        pings.shift()();
        await new Promise((r) => setTimeout(r, 0));
        // PathFinder should NOT have been called (post-flush re-check
        // saw region match), and the bot should have walked to Loc B
        // directly instead of erroring with "no path from X to X".
        expect(findPathCalls).toEqual([]);
        expect(bot.getStatus()).toMatch(/walking to "Loc B"/);
    });

    it('renders log entries as DOM children of .playback-bot-log', () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        bot.onLocationCheck({ locationName: 'Loc A' });
        // After two state transitions, the log container should hold
        // two entries; the header status line shows the most recent.
        expect(logEntries(bot).length).toBe(2);
        expect(logEntries(bot)[0]).toMatch(/walking to "Loc A"/);
        expect(logEntries(bot)[1]).toMatch(/routing via/);
    });
});

describe('PlaybackBotUI — destroy', () => {
    it('detaches from parent and nulls element', () => {
        const bot = new PlaybackBotUI({ getSphereData: () => SAMPLE_SPHERE_DATA, getActiveController: () => makeFakeController() });
        const parent = new FakeElement('div');
        parent.appendChild(bot.getElement());
        expect(parent.children.length).toBe(1);
        bot.destroy();
        expect(parent.children.length).toBe(0);
        expect(bot.getElement()).toBe(null);
    });
});

describe('PlaybackBotUI — substrate-switch stops the previous controller', () => {
    // Test substrates registered into the real registry; the bot's
    // default _resolveController path looks each one up via
    // substrateRegistry.get(id). Cleared in afterEach so the next
    // describe block starts fresh.
    let mazeController;
    let textController;

    beforeEach(() => {
        substrateRegistry.clear();
        mazeController = makeFakeController();
        textController = makeFakeController();
        substrateRegistry.register({
            id: 'maze',
            getPlaybackController: () => mazeController,
        });
        substrateRegistry.register({
            id: 'text_adventure',
            getPlaybackController: () => textController,
        });
    });
    afterEach(() => { substrateRegistry.clear(); });

    function makeBotWithSidecars() {
        const rulesJson = {
            preset_sidecars: {
                '1': {
                    region_maze:    { substrate: 'maze' },
                    region_text:    { substrate: 'text_adventure' },
                    region_maze_2:  { substrate: 'maze' },
                },
            },
        };
        return new PlaybackBotUI({
            getSphereData: () => [],
            getRulesJson: () => rulesJson,
        });
    }

    it('stops the previous substrate controller when crossing maze -> text_adventure', () => {
        const bot = makeBotWithSidecars();
        bot.onRegionMove({ targetRegion: 'region_maze' });
        // Substrate switch on this transition.
        bot.onRegionMove({ targetRegion: 'region_text' });
        const stopCalls = mazeController.calls.filter((c) => c.method === 'stop');
        expect(stopCalls).toHaveLength(1);
        // Text controller (the new active) wasn't stopped.
        expect(textController.calls.filter((c) => c.method === 'stop')).toHaveLength(0);
    });

    it('stops the previous substrate controller when crossing text_adventure -> maze', () => {
        const bot = makeBotWithSidecars();
        bot.onRegionMove({ targetRegion: 'region_text' });
        bot.onRegionMove({ targetRegion: 'region_maze' });
        const stopCalls = textController.calls.filter((c) => c.method === 'stop');
        expect(stopCalls).toHaveLength(1);
    });

    it('does not stop on same-substrate transitions (maze -> maze)', () => {
        const bot = makeBotWithSidecars();
        bot.onRegionMove({ targetRegion: 'region_maze' });
        bot.onRegionMove({ targetRegion: 'region_maze_2' });
        // No substrate change; nothing should have been stopped.
        expect(mazeController.calls.filter((c) => c.method === 'stop')).toHaveLength(0);
    });

    it('does not stop on the very first regionMove (no prior region)', () => {
        const bot = makeBotWithSidecars();
        bot.onRegionMove({ targetRegion: 'region_text' });
        // _currentRegion was null before this call; resolver returns
        // 'maze' as the default, but since there was no actual prior
        // active controller to clean up, calling stop on the maze
        // controller would be a no-op anyway. Either way, no stop on
        // the new (text) controller.
        expect(textController.calls.filter((c) => c.method === 'stop')).toHaveLength(0);
    });
});

describe('PlaybackBotUI — X1 maze collect policy', () => {
    function makeCollectController(tiles) {
        const c = makeFakeController();
        c.listUncollectedConsumables = () => tiles;
        return c;
    }

    function makeBot(controller) {
        const bot = new PlaybackBotUI({
            getSphereData: () => SAMPLE_SPHERE_DATA,
            getStaticData: () => ({ regions: { R: { locations: [{ name: 'Free Loc' }] } } }),
            getActiveController: () => controller,
        });
        bot._currentRegion = 'R';
        return bot;
    }

    it('defaults to never — no detour, playback unchanged (X1-R3)', () => {
        const controller = makeCollectController([{ x: 2, y: 2 }]);
        const bot = makeBot(controller);
        expect(bot.getMazeCollectPolicy()).toBe('never');
        expect(bot._nextCollectDetour()).toBe(null);
    });

    it('never even asks the controller under the default policy', () => {
        // The default must be a true no-op, not "ask then ignore" —
        // otherwise a substrate could observe the bot probing it.
        let asked = 0;
        const controller = makeFakeController();
        controller.listUncollectedConsumables = () => { asked++; return [{ x: 1, y: 1 }]; };
        const bot = makeBot(controller);
        bot._nextCollectDetour();
        expect(asked).toBe(0);
    });

    it('returns the first uncollected tile under always', () => {
        const controller = makeCollectController([{ x: 2, y: 2 }, { x: 3, y: 1 }]);
        const bot = makeBot(controller);
        bot.setMazeCollectPolicy('always');
        expect(bot._nextCollectDetour()).toEqual({ x: 2, y: 2 });
    });

    it('returns null under always when nothing is left to collect', () => {
        const bot = makeBot(makeCollectController([]));
        bot.setMazeCollectPolicy('always');
        expect(bot._nextCollectDetour()).toBe(null);
    });

    it('degrades to a no-op for substrates without the optional slot', () => {
        const bot = makeBot(makeFakeController());
        bot.setMazeCollectPolicy('always');
        expect(bot._nextCollectDetour()).toBe(null);
    });

    it('survives a controller that throws', () => {
        const controller = makeFakeController();
        controller.listUncollectedConsumables = () => { throw new Error('boom'); };
        const bot = makeBot(controller);
        bot.setMazeCollectPolicy('always');
        expect(bot._nextCollectDetour()).toBe(null);
    });

    it('normalises any unrecognised policy value to never', () => {
        const bot = makeBot(makeCollectController([{ x: 1, y: 1 }]));
        expect(bot.setMazeCollectPolicy('sometimes')).toBe('never');
        expect(bot.setMazeCollectPolicy('ALWAYS')).toBe('never');
        expect(bot.setMazeCollectPolicy('always')).toBe('always');
    });

    it('onConsumableCollected is inert when idle or when detours are off', () => {
        const controller = makeCollectController([{ x: 2, y: 2 }]);
        const bot = makeBot(controller);
        bot._isActive = false;
        bot.onConsumableCollected();
        expect(controller.calls.filter((c) => c.method === 'walkTo')).toHaveLength(0);

        bot._isActive = true; // active, but policy still 'never'
        bot.onConsumableCollected();
        expect(controller.calls.filter((c) => c.method === 'walkTo')).toHaveLength(0);
    });
});

describe('PlaybackBotUI — an unresolvable walkTo is a NAMED failure, not a stall', () => {
    // The router routes over the AP region graph; the substrate walks tiles.
    // Those two can disagree: the region-atlas maze projection deliberately
    // WALLS some crossings the AP compiler still emits, so the router can pick
    // an exit the maze world has no tile for. The controller answers `false`;
    // before this the panel logged to the console and returned, and the bot
    // sat waiting for a region transition that could never arrive — a silent
    // stall that reads exactly like slow progress in a timed test.
    function makeRefusingController() {
        const calls = [];
        const record = (method) => (...args) => { calls.push({ method, args }); };
        return {
            calls,
            play: record('play'),
            stop: record('stop'),
            step: record('step'),
            instant: record('instant'),
            reset: record('reset'),
            setRate: record('setRate'),
            walkTo: (...args) => { calls.push({ method: 'walkTo', args }); return false; },
        };
    }

    const sphereData = [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] }];
    const staticData = {
        regions: new Map([['region_a', { locations: [{ name: 'Loc A', id: 1 }] }]]),
    };

    it('reports an error status naming the target the substrate cannot reach', () => {
        const controller = makeRefusingController();
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(controller.calls.some((c) => c.method === 'walkTo')).toBe(true);
        expect(bot.getStatus()).toContain('error:');
        expect(bot.getStatus()).toContain('Loc A');
        // And it did NOT go on to kick the clock as if the target had landed.
        expect(controller.calls.filter((c) => c.method === 'play')).toHaveLength(0);
    });

    it('a refusal that carries its REASON (`lastRefusal`) is shown in the status (Seedling JS J2)', () => {
        const controller = makeRefusingController();
        controller.lastRefusal = 'flash_seedling_gen regions are walked only on the Seedling JS runtime';
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(bot.getStatus()).toBe('error: region_a: the bot cannot walk to location "Loc A" — '
            + 'flash_seedling_gen regions are walked only on the Seedling JS runtime');
        expect(controller.calls.filter((c) => c.method === 'play')).toHaveLength(0);
    });

    it('a LATE refusal (playback:walkFailed → onWalkFailed) is the same named error status', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(bot.getStatus()).not.toContain('error:');
        bot.onWalkFailed({ substrate: 'flash_seedling_gen', target: { kind: 'location', name: 'Loc A' },
            reason: 'the JS runtime\'s walk failed: not reached within 1800 ticks' });
        expect(bot.getStatus()).toBe('error: region_a: the bot cannot walk to location "Loc A" — '
            + 'the JS runtime\'s walk failed: not reached within 1800 ticks');
        bot.onWalkFailed({});
        expect(bot.getStatus()).toContain('not reached within 1800 ticks');
    });

    it('AN-REVEAL-1: a place the world keeps back is not named: a failed walk, a walk asked for, a route that is none', async () => {
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => makeFakeController(),
            pathFinder: { findPathWithExits: () => null },
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        const held = new Set(['Loc A', 'region_b']);
        setNameGate({ isOn: () => true, holdsRegion: (r) => held.has(r), holdsLocation: (l) => held.has(l), holdsExit: () => false, itemText: (i) => i });
        try {
            bot.onWalkFailed({ target: { kind: 'location', name: 'Loc A' }, reason: 'no way to Loc A' });
            expect(bot.getStatus()).toBe('error: region_a: the bot cannot walk to location "???" — no way to ???');
            bot.walkToLocation('Loc A');
            await Promise.resolve();
            expect(bot.getStatus()).toBe('walking to "???"');
            Object.assign(bot, { _element: {}, _targetEl: { textContent: '' } });
            bot._render();
            expect(bot._targetEl.textContent).toBe('Target: region_a:location:???');
            expect(bot._lastPublishedTarget).toBe('region_a:location:Loc A');
            Object.assign(bot, { _element: null, _targetEl: null });
            bot.walkToTile('region_b', 1, 2);
            await new Promise((done) => { setTimeout(done, 0); });
            expect(bot.getStatus()).toBe('error: no path from region_a to ???');
        } finally { setNameGate(null); }
        bot.onWalkFailed({ target: { kind: 'location', name: 'Loc A' }, reason: 'no way to Loc A' });
        expect(bot.getStatus()).toBe('error: region_a: the bot cannot walk to location "Loc A" — no way to Loc A');
    });

    it('sdc-maze-cover-input: the Maze Room\'s rules-pending refusal shows as the named error status', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        // The maze publishes exactly this payload (mazeRoomUI `_handleWalkToCommand` / `_haltInputDrivers`).
        bot.onWalkFailed({ substrate: 'maze', target: { kind: 'location', name: 'Loc A' },
            reason: "This room's rules are not loaded yet." });
        expect(bot.getStatus()).toBe('error: region_a: the bot cannot walk to location "Loc A" — '
            + "This room's rules are not loaded yet.");
    });

    it('⛓ S2 — a live walk\'s note (playback:walkNote → onWalkNote) rides after the status and clears', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        const status = bot.getStatus();
        bot.onWalkNote({ substrate: 'flash_seedling', target: { kind: 'location', name: 'Loc A' }, note: 'solving… (budget 5 s)' });
        expect(bot.getWalkNote()).toBe('solving… (budget 5 s)');
        expect(bot.getStatus()).toBe(status);
        expect(bot.getLog()).toContain(`${status} — solving… (budget 5 s)`);
        bot.onWalkNote({ note: null });
        expect(bot.getWalkNote()).toBeNull();
        expect(bot.getStatus()).not.toContain('error:');
    });

    it('⛓ SHOW THE HOLD — a held solve\'s note shows Stop beside the status; Stop calls the controller\'s stopSolve (the panel\'s Stop); the ticks are not logged', () => {
        const controller = makeFakeController();
        controller.stopSolve = (...args) => { controller.calls.push({ method: 'stopSolve', args }); return true; };
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
        });
        const root = bot.getElement();
        const stop = root.queryAll((el) => el.className === 'playback-bot-solve-stop')[0];
        const statusEl = root.queryAll((el) => el.className === 'playback-bot-status')[0];
        expect(stop?.textContent).toBe('Stop');
        expect(stop.hidden).toBe(true);
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        const status = bot.getStatus();
        const target = { kind: 'location', name: 'Loc A' };
        const hold = (elapsedMs, limitMs = 300000) => ({ elapsedMs, limitMs, budgetWork: 640 });
        const logBefore = bot.getLog().length;
        bot.onWalkNote({ substrate: 'flash_seedling', target, note: 'solving… 0:00 · limit 5:00 · budget 640 work units', hold: hold(0) });
        expect(stop.hidden).toBe(false);
        expect(bot.getWalkHold()).toEqual(hold(0));
        bot.onWalkNote({ substrate: 'flash_seedling', target, note: 'solving… 0:01 · limit 5:00 · budget 640 work units', hold: hold(1000) });
        bot.onWalkNote({ substrate: 'flash_seedling', target, note: 'solving… 1:52 · limit 5:00 · budget 640 work units', hold: hold(112000) });
        expect(statusEl.textContent).toBe(`${status} — solving… 1:52 · limit 5:00 · budget 640 work units`);
        // the hold's first note is logged once; its ticks are not
        expect(bot.getLog().slice(logBefore)).toEqual([`${status} — solving… 0:00 · limit 5:00 · budget 640 work units`]);
        // ⛔ mutant guard: the button's click must reach `stopSolve` (an unwired Stop leaves `calls` without it)
        for (const fn of stop._listeners.click ?? []) fn({});
        expect(controller.calls.filter((c) => c.method === 'stopSolve')).toHaveLength(1);
        expect(bot.getLog().at(-1)).toBe('Stop: the held solve was stopped');
        // the hold ends: the walk FAILS by name (the stop's own failure) — Stop goes, though no null note came
        bot.onWalkNote({ substrate: 'flash_seedling', target, note: 'solving… 1:53 · limit 5:00 · budget 640 work units', hold: hold(113000) });
        expect(stop.hidden).toBe(false);
        bot.onWalkFailed({ substrate: 'flash_seedling', target, reason: 'the JS runtime\'s walk failed: the solve was stopped by the player on reach-exit in level 0' });
        expect(stop.hidden).toBe(true);
        expect(bot.getWalkHold()).toBeNull();
        expect(bot.getWalkNote()).toBeNull();          // the held note goes with the hold: no frozen clock after the error
        expect(statusEl.textContent).toBe(bot.getStatus());
        // … or the note clears: Stop stays gone
        bot.onWalkNote({ note: null });
        expect(stop.hidden).toBe(true);
        expect(bot.getWalkHold()).toBeNull();
        // a note WITHOUT hold (a decline; the wasm runtime's own notes) never shows Stop
        bot.onWalkNote({ substrate: 'flash_seedling', target, note: 'the solver declined — x; walking instead' });
        expect(stop.hidden).toBe(true);
        // … and a failure after such a note leaves it, as before this slice
        bot.onWalkFailed({ substrate: 'flash_seedling', target, reason: 'the JS runtime\'s walk failed: not reached' });
        expect(bot.getWalkNote()).toBe('the solver declined — x; walking instead');
    });

    it('a controller that accepts the target is unaffected', () => {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => controller,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        bot.play();
        expect(bot.getStatus()).not.toContain('error:');
        expect(controller.calls.some((c) => c.method === 'play')).toBe(true);
    });
});

describe('PlaybackBotUI — a substrate that declares no controller', () => {
    // The flash entries (and both Seedling entries built on them) omit
    // `getPlaybackController` on purpose. A walkTo into such a region used
    // to wait forever with no status; it is now a NAMED error. A declared
    // controller that returns null (a panel still mounting) stays silent.
    beforeEach(() => {
        substrateRegistry.clear();
        substrateRegistry.register({ id: 'flash_seedling_gen' });
        substrateRegistry.register({ id: 'maze', getPlaybackController: () => null });
    });
    afterEach(() => { substrateRegistry.clear(); });

    function makeBot(regionSubstrate) {
        const rulesJson = { preset_sidecars: { '1': { region_x: { substrate: regionSubstrate } } } };
        return new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc X'] }],
            getStaticData: () => ({ regions: new Map([['region_x', { locations: [{ name: 'Loc X' }] }]]) }),
            getRulesJson: () => rulesJson,
        });
    }
    const statusText = (bot) => bot.getElement()
        .queryAll((el) => el.className === 'playback-bot-status')[0]?.textContent;

    it('names the substrate when its entry has no getPlaybackController', () => {
        const bot = makeBot('flash_seedling_gen');
        bot.onRegionMove({ targetRegion: 'region_x' });
        bot.play();
        expect(statusText(bot)).toBe('error: region_x is a flash_seedling_gen region, and '
            + 'flash_seedling_gen has no playback controller — the bot cannot walk it');
    });

    it('stays silent when the controller is declared but not yet available', () => {
        const bot = makeBot('maze');
        bot.onRegionMove({ targetRegion: 'region_x' });
        bot.play();
        expect(statusText(bot)).toBe('Sphere 0.1 → walking to "Loc X" (1/1)');
    });
});

/**
 * ⛓ RETURN TO MENU (procgenCore/restartRoute.js) — the bot's RESTART step. Where the slot declares
 * `exporter[p].return_to_menu` and no walk leads from the player's region to the head's, the bot takes the Menu
 * panel's Restart (stubbed here: the reset move to `Menu`, then the substrate's start hop) and routes on from the
 * arrival. It never publishes an exit walkTo for it.
 */
describe('PlaybackBotUI — the RESTART step (return_to_menu)', () => {
    // Menu -GameStart-> Start; Start -toB-> region_b; Start -drop-> Pit (one-way).
    const ADJ = {
        Menu: [['GameStart', 'Start']],
        Start: [['toB', 'region_b'], ['drop', 'Pit']],
        Pit: [],
        region_b: [['backS', 'Start']],
        region_c: [['cToB', 'region_b']],
    };
    const findPathWithExits = (from, to) => {
        const seen = new Set([from]);
        const queue = [[{ region: from, exitUsed: null }]];
        while (queue.length) {
            const path = queue.shift();
            const here = path[path.length - 1].region;
            if (here === to) return { steps: path, length: path.length - 1 };
            for (const [exit, next] of ADJ[here] ?? []) {
                if (!seen.has(next)) { seen.add(next); queue.push([...path, { region: next, exitUsed: exit }]); }
            }
        }
        return null;
    };
    const staticData = {
        regions: new Map([
            ['Pit', { locations: [] }],
            ['region_b', { locations: [{ name: 'Loc B' }] }],
        ]),
    };
    // A world with rooms: there the flag alone decides (`restartPlain.test.js` has the worlds without).
    const rooms = Object.fromEntries(['Start', 'Pit', 'region_b', 'region_c'].map((r) => [r, { substrate: 'maze' }]));
    const rulesWith = (flag) => ({ start_regions: { 1: ['Menu'] }, exporter: { 1: flag ? { return_to_menu: true } : {} }, preset_sidecars: { 1: rooms } });

    function makeBot({ flag = true, restart } = {}) {
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc B'] }],
            getStaticData: () => staticData,
            getRulesJson: () => rulesWith(flag),
            getActiveController: () => controller,
            pathFinder: { findPathWithExits },
            restart,
        });
        return { bot, controller };
    }
    /** The stubbed warp: the Menu panel's reset move, then the start hop; `later`: the test sends both itself. When nobody takes
     *  the hop: `botMenuStep.test.js`. */
    function stubRestart(botRef, { later = false, answer = { mode: 'world', target: 'Menu' } } = {}) {
        const calls = [];
        const fn = () => {
            calls.push(botRef.bot.getRestartPending());
            for (const targetRegion of later ? [] : ['Menu', 'Start']) botRef.bot.onRegionMove({ targetRegion });
            return answer;
        };
        return { fn, calls };
    }
    const walkTos = (controller) => controller.calls.filter((c) => c.method === 'walkTo').map((c) => c.args[0]);

    it('flag ON, stranded in the pit: Restart, land past Menu, then walk the start\'s exit', async () => {
        const ref = {};
        const r = stubRestart(ref);
        Object.assign(ref, makeBot({ restart: r.fn }));
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        expect(r.calls).toEqual([{ from: 'Pit', target: 'Menu' }]);
        expect(walkTos(ref.controller)).toEqual([{ kind: 'exit', name: 'toB' }]);
        expect(ref.bot.getRestartPending()).toBeNull();
        expect(ref.bot.isActive()).toBe(true);
        expect(ref.bot.getLog().some((l) => /restarting \(no walk from Pit\) → region_b/.test(l))).toBe(true);
    });

    it('⛔ a RESTART step is never an exit crossing: no walkTo names Menu, GameStart or a null exit', async () => {
        const ref = {};
        const r = stubRestart(ref);
        Object.assign(ref, makeBot({ restart: r.fn }));
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        for (const t of walkTos(ref.controller)) {
            expect(t.name).not.toBeNull();
            expect(['Menu', 'GameStart']).not.toContain(t.name);
        }
        expect(r.calls).toHaveLength(1);
    });

    it('flag OFF: today\'s refusal, and no Restart', async () => {
        const ref = {};
        const r = stubRestart(ref);
        Object.assign(ref, makeBot({ flag: false, restart: r.fn }));
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        expect(ref.bot.getStatus()).toBe('error: no path from Pit to region_b');
        expect(ref.bot.isActive()).toBe(false);
        expect(r.calls).toEqual([]);
    });

    it('a walk is preferred: from region_c the bot walks, never restarts', async () => {
        const ref = {};
        const r = stubRestart(ref);
        Object.assign(ref, makeBot({ restart: r.fn }));
        ref.bot.onRegionMove({ targetRegion: 'region_c' });
        await ref.bot.play();
        expect(r.calls).toEqual([]);
        expect(walkTos(ref.controller)).toEqual([{ kind: 'exit', name: 'cToB' }]);
    });

    it('a manual target routes through the Restart too (walkToLocation)', async () => {
        const ref = {};
        const r = stubRestart(ref, { later: true });
        Object.assign(ref, makeBot({ restart: r.fn }));
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        ref.bot.walkToLocation('Loc B');
        await Promise.resolve();
        expect(r.calls).toEqual([{ from: 'Pit', target: 'Menu' }]);
        ref.bot.onRegionMove({ targetRegion: 'Menu' });
        expect(walkTos(ref.controller)).toEqual([]);
        ref.bot.onRegionMove({ targetRegion: 'Start' });
        await Promise.resolve();
        expect(walkTos(ref.controller)).toEqual([{ kind: 'exit', name: 'toB' }]);
    });

    it('named refusals: no Restart wired; a Restart that does not answer; a loop-mode Restart', async () => {
        const none = makeBot({ restart: null });
        none.bot.onRegionMove({ targetRegion: 'Pit' });
        await none.bot.play();
        expect(none.bot.getStatus()).toBe('error: Pit: the route needs a Restart and no Restart is wired');
        expect(none.bot.isActive()).toBe(false);

        const silent = makeBot({ restart: () => null });
        silent.bot.onRegionMove({ targetRegion: 'Pit' });
        await silent.bot.play();
        expect(silent.bot.getStatus()).toMatch(/Menu panel's Restart did not answer/);
        expect(silent.bot.getRestartPending()).toBeNull();

        const loop = makeBot({ restart: () => ({ mode: 'loop', target: null }) });
        loop.bot.onRegionMove({ targetRegion: 'Pit' });
        await loop.bot.play();
        expect(loop.bot.getStatus()).toMatch(/mode "loop", which does not return to the menu/);
        expect(loop.bot.isActive()).toBe(false);
    });

    it('stop() and reset() drop a pending Restart', async () => {
        const ref = {};
        const r = stubRestart(ref, { later: true });
        Object.assign(ref, makeBot({ restart: r.fn }));
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        expect(ref.bot.getRestartPending()).not.toBeNull();
        ref.bot.stop();
        expect(ref.bot.getRestartPending()).toBeNull();
    });
});

/**
 * ⛓ WALK IDENTITY (b) — the bot's RESTART waits for the controller's PLAYING leg to reach its end
 * (`settleBeforeRestart`), so it never cuts a tape at a wall-clock tick (§5.39: L17's chest tape cut ~1.15 s
 * into 42 ticks). A controller without the hook, or with nothing playing (null), restarts as before.
 */
describe('PlaybackBotUI — the RESTART step waits for the playing leg (walk identity)', () => {
    const ADJ = { Menu: [['GameStart', 'Start']], Start: [['toB', 'region_b'], ['drop', 'Pit']], Pit: [], region_b: [] };
    const findPathWithExits = (from, to) => {
        const seen = new Set([from]);
        const queue = [[{ region: from, exitUsed: null }]];
        while (queue.length) {
            const path = queue.shift();
            const here = path[path.length - 1].region;
            if (here === to) return { steps: path, length: path.length - 1 };
            for (const [exit, next] of ADJ[here] ?? []) {
                if (!seen.has(next)) { seen.add(next); queue.push([...path, { region: next, exitUsed: exit }]); }
            }
        }
        return null;
    };
    const staticData = { regions: new Map([['Pit', { locations: [] }], ['region_b', { locations: [{ name: 'Loc B' }] }]]) };
    const rules = { start_regions: { 1: ['Menu'] }, exporter: { 1: { return_to_menu: true } } };
    /** `settle`: undefined = the controller has no hook (every non-Seedling substrate); else what the hook answers. */
    function makeBot({ settle, answer = { mode: 'world', target: 'Menu' } } = {}) {
        const controller = makeFakeController();
        if (settle !== undefined) controller.settleBeforeRestart = () => { controller.calls.push({ method: 'settleBeforeRestart', args: [] }); return settle(); };
        const ref = { restarts: [] };
        const bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc B'] }],
            getStaticData: () => staticData,
            getRulesJson: () => rules,
            getActiveController: () => controller,
            pathFinder: { findPathWithExits },
            restart: () => {
                ref.restarts.push(controller.calls.map((c) => c.method));
                if (!answer) return null;
                bot.onRegionMove({ targetRegion: 'Menu' });
                bot.onRegionMove({ targetRegion: 'Start' });
                return answer;
            },
        });
        return Object.assign(ref, { bot, controller });
    }
    /** A leg the test ends by hand. */
    const legEnd = () => { const d = {}; d.promise = new Promise((res) => { d.end = res; }); return d; };
    const flush = () => new Promise((res) => setTimeout(res, 0));
    const walkTos = (controller) => controller.calls.filter((c) => c.method === 'walkTo').map((c) => c.args[0]);

    it('a controller WITHOUT the hook (a non-Seedling substrate) restarts at once, as before', async () => {
        const ref = makeBot();
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        expect(ref.restarts).toHaveLength(1);
        expect(ref.bot.getRestartDeferrals()).toEqual([]);
        expect(walkTos(ref.controller)).toEqual([{ kind: 'exit', name: 'toB' }]);
    });

    it('a hook answering null (nothing playing: held, idle, solving) restarts at once', async () => {
        const ref = makeBot({ settle: () => null });
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        expect(ref.restarts).toHaveLength(1);
        expect(ref.bot.getRestartDeferred()).toBeNull();
        expect(walkTos(ref.controller)).toEqual([{ kind: 'exit', name: 'toB' }]);
    });

    it('a PLAYING leg: the Restart waits (named), is taken in the turn the leg ends, then routes on', async () => {
        const leg = legEnd();
        const ref = makeBot({ settle: () => leg.promise });
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        expect(ref.restarts).toEqual([]);
        expect(ref.bot.getRestartDeferred()).toMatchObject({ from: 'Pit' });
        expect(ref.bot.getStatus()).toMatch(/restarting \(no walk from Pit\) → region_b .* — waiting for the leg to reach its end/);
        expect(ref.controller.calls.filter((c) => c.method === 'stop')).toEqual([]);
        leg.end({ ended: true, phase: 'held', waitedMs: 1400 });
        await flush();
        expect(ref.restarts).toHaveLength(1);
        expect(ref.bot.getRestartDeferred()).toBeNull();
        expect(ref.bot.getRestartDeferrals()).toEqual([{ from: 'Pit', ended: true, timedOut: false, waitedMs: 1400 }]);
        expect(walkTos(ref.controller)).toEqual([{ kind: 'exit', name: 'toB' }]);
        expect(ref.bot.isActive()).toBe(true);
    });

    it('a leg that never reaches its end within the wait: the Restart is taken anyway and the CUT is named', async () => {
        const leg = legEnd();
        const ref = makeBot({ settle: () => leg.promise });
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        leg.end({ ended: false, timedOut: true, phase: 'playing', waitedMs: 30001 });
        await flush();
        expect(ref.restarts).toHaveLength(1);
        expect(ref.bot.getRestartDeferrals()).toEqual([{ from: 'Pit', ended: false, timedOut: true, waitedMs: 30001 }]);
        expect(ref.bot.getLog().some((l) => /the leg did not reach its end: cut/.test(l))).toBe(true);
    });

    it('stop() during the wait drops it: the Restart is never taken', async () => {
        const leg = legEnd();
        const ref = makeBot({ settle: () => leg.promise });
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        ref.bot.stop();
        leg.end({ ended: true, phase: 'held' });
        await flush();
        expect(ref.restarts).toEqual([]);
        expect(ref.bot.getRestartDeferred()).toBeNull();
    });

    it('a region move during the wait drops it (the route is re-planned from there)', async () => {
        const leg = legEnd();
        const ref = makeBot({ settle: () => leg.promise });
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        ref.bot.onRegionMove({ targetRegion: 'Start' });
        expect(walkTos(ref.controller)).toEqual([{ kind: 'exit', name: 'toB' }]);
        leg.end({ ended: true, phase: 'held' });
        await flush();
        expect(ref.restarts).toEqual([]);
    });

    it('a deferred Restart the Menu panel does not answer stops the bot by name (the caller\'s own stop)', async () => {
        const leg = legEnd();
        const ref = makeBot({ settle: () => leg.promise, answer: null });
        ref.bot.onRegionMove({ targetRegion: 'Pit' });
        await ref.bot.play();
        expect(ref.bot.isActive()).toBe(true);
        leg.end({ ended: true, phase: 'held' });
        await flush();
        expect(ref.bot.isActive()).toBe(false);
        expect(ref.bot.getStatus()).toMatch(/the Menu panel's Restart did not answer/);
        expect(ref.controller.calls.at(-1).method).toBe('stop');
    });
});

/**
 * ⛓ WAVE-6 CONSUMER — a walk that fails because the player's box ARRIVED INSIDE A SOLID (fidelity ARRIVAL's
 * `arrival-inside-solid`; the controller hands the bot `escape` = the refusal's `wayOut` in AP terms). No walk
 * leaves a solid: the bot takes the EXISTING Restart step when the refusal offers it and the slot declares
 * `return_to_menu`, and every later route avoids the entrance that landed inside, going by one of the refusal's
 * other arrivals. Otherwise a named stop. ⚖ No swing from inside.
 */
describe('PlaybackBotUI — an arrival inside a solid escapes by its wayOut', () => {
    // Menu -GameStart-> Start; Start -toL12-> L12 -inRock-> Pocket -toGoal-> region_g (the short way, through the
    // rock's landing); Start -toSide-> Side -sideDoor-> Hall -hallA-> HallB -toG-> region_g (the long way in).
    const ADJ = {
        Menu: [['GameStart', 'Start']],
        Start: [['toL12', 'L12'], ['toSide', 'Side']],
        L12: [['inRock', 'Pocket']],
        Pocket: [['toGoal', 'region_g']],
        Side: [['sideDoor', 'Hall']],
        Hall: [['hallA', 'HallB']],
        HallB: [['toG', 'region_g']],
        region_g: [],
    };
    const findPathWithExits = (from, to) => {
        const seen = new Set([from]);
        const queue = [[{ region: from, exitUsed: null }]];
        while (queue.length) {
            const path = queue.shift();
            const here = path[path.length - 1].region;
            if (here === to) return { steps: path, length: path.length - 1 };
            for (const [exit, next] of ADJ[here] ?? []) {
                if (!seen.has(next)) { seen.add(next); queue.push([...path, { region: next, exitUsed: exit }]); }
            }
        }
        return null;
    };
    const staticData = { regions: new Map([['region_g', { locations: [{ name: 'Loc G' }] }]]) };
    const rulesWith = (flag) => ({ start_regions: { 1: ['Menu'] }, exporter: { 1: flag ? { return_to_menu: true } : {} } });
    const ESCAPE = Object.freeze({
        kind: 'arrival-inside-solid', solids: ['breakablerock@288,176'], at: { level: 0, x: 296, y: 184 },
        restart: true, arrivals: [{ region: 'Side', exit: 'sideDoor', landing: 'Hall', from: 2, door: 'stairs@48,16' }],
        unmapped: [],
    });
    const FAILED = (escape = ESCAPE) => ({
        substrate: 'flash_seedling', target: { kind: 'exit', name: 'toGoal' },
        reason: 'the wasm playback failed: the solver declined toGoal in level 0 (refusal): … arrival-inside-solid …',
        ...(escape ? { escape } : {}),
    });

    function makeBot({ flag = true } = {}) {
        const controller = makeFakeController();
        const calls = [];
        const ref = {};
        ref.restart = () => {
            calls.push(ref.bot.getRestartPending());
            ref.bot.onRegionMove({ targetRegion: 'Menu' });
            ref.bot.onRegionMove({ targetRegion: 'Start' });
            return { mode: 'world', target: 'Menu' };
        };
        ref.bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc G'] }],
            getStaticData: () => staticData,
            getRulesJson: () => rulesWith(flag),
            getActiveController: () => controller,
            pathFinder: { findPathWithExits },
            restart: () => ref.restart(),
        });
        return { bot: ref.bot, controller, calls };
    }
    const walkTos = (controller) => controller.calls.filter((c) => c.method === 'walkTo').map((c) => c.args[0].name);
    /** Walk the short way in: Start → L12 → (inRock) Pocket, as the crossings report them. */
    async function intoThePocket(t) {
        t.bot.onRegionMove({ targetRegion: 'Start' });
        await t.bot.play();
        t.bot.onRegionMove({ targetRegion: 'L12', exitName: 'toL12' });
        t.bot.onRegionMove({ targetRegion: 'Pocket', exitName: 'inRock' });
        expect(walkTos(t.controller)).toEqual(['toL12', 'inRock', 'toGoal']);
    }

    it('flag ON + a Restart offer: Restart, then route AROUND the entrance that landed inside (another arrival)', async () => {
        const t = makeBot();
        await intoThePocket(t);
        t.bot.onWalkFailed(FAILED());
        expect(t.calls).toEqual([{ from: 'Pocket', target: 'Menu' }]);
        // from the start the short way would cross `inRock` again: the route goes by the refusal's other arrival
        expect(walkTos(t.controller).slice(3)).toEqual(['toSide']);
        expect(t.bot.isActive()).toBe(true);
        expect(t.bot.getLog().some((l) => /escaping arrival-inside-solid \(breakablerock@288,176 at L0 \(296,184\)\) in Pocket — Restart, then routing around "inRock"/.test(l))).toBe(true);
        expect(t.bot.getEscapes()).toEqual({ escapes: [{ from: 'Pocket', exit: 'inRock', solids: ['breakablerock@288,176'],
            at: { level: 0, x: 296, y: 184 } }], avoided: ['inRock'] });
        t.bot.onRegionMove({ targetRegion: 'Side', exitName: 'toSide' });
        expect(walkTos(t.controller).at(-1)).toBe('sideDoor');
    });

    it('flag OFF: a NAMED stop carrying the way out, and no Restart', async () => {
        const t = makeBot({ flag: false });
        await intoThePocket(t);
        t.bot.onWalkFailed(FAILED());
        expect(t.calls).toEqual([]);
        expect(t.bot.getStatus()).toMatch(/^error: Pocket: the bot cannot walk to exit "toGoal" — .* — arrival-inside-solid: the player's box in Pocket is inside breakablerock@288,176 and no walk leaves it; the way out is the Menu's Restart, and this slot does not declare return_to_menu; other arrivals: sideDoor$/);
        expect(t.bot.getEscapes().escapes).toEqual([]);
    });

    it('no Restart in the wayOut: a named stop (the other arrivals cannot be walked to from inside a solid)', async () => {
        const t = makeBot();
        await intoThePocket(t);
        t.bot.onWalkFailed(FAILED({ ...ESCAPE, restart: false }));
        expect(t.calls).toEqual([]);
        expect(t.bot.getStatus()).toMatch(/the refusal offers no Restart; other arrivals: sideDoor$/);
    });

    it('a failure with no escape (no wayOut) is today\'s named status, word for word', async () => {
        const t = makeBot();
        await intoThePocket(t);
        t.bot.onWalkFailed(FAILED(null));
        expect(t.calls).toEqual([]);
        expect(t.bot.getStatus()).toBe(`error: Pocket: the bot cannot walk to exit "toGoal" — ${FAILED(null).reason}`);
    });

    it('landing inside AGAIN after an escape is a named stop, never a loop of Restarts', async () => {
        const t = makeBot();
        await intoThePocket(t);
        t.bot.onWalkFailed(FAILED());
        t.bot.onRegionMove({ targetRegion: 'Pocket', exitName: 'inRock' });   // something put it back in the pocket
        t.bot.onWalkFailed(FAILED());
        expect(t.calls).toHaveLength(1);
        expect(t.bot.getStatus()).toMatch(/the route landed inside it again after a Restart/);
    });

    it('no other arrival and no clean route from the start: Restart, then the route\'s own named refusal', async () => {
        const t = makeBot();
        await intoThePocket(t);
        t.bot.onWalkFailed(FAILED({ ...ESCAPE, arrivals: [] }));
        expect(t.calls).toHaveLength(1);
        // the long way exists in this graph, but the refusal names no arrival on it: the detours are the solver's
        // `wayOut` only (no second graph search), so the avoided route is refused by name
        expect(t.bot.getStatus()).toBe('error: no path from Start to region_g, nor from the restart target Menu');
        expect(t.bot.isActive()).toBe(false);
    });
});

/**
 * ⛓ OBSTACLE EVENTS (procgenCore/eventRoute.js) — BREAK BEFORE FIRST USE in the bot. A game-state event is never a
 * queue row (the game breaks it; walking to it would break it eagerly); where the graph's walk has none, the route
 * meets the event by CROSSING CREDIT (a hop through the obstacle at its own cost — remembered until the collector
 * sees the flag) or by a goal-first BREAK step, before any Restart.
 */
describe('PlaybackBotUI — obstacle events (break before first use)', () => {
    const SWORD = { rule: 'Has', args: { item_name: 'Sword' } };
    const ROCK = 'L9 flag 1: breakablerock@16,16 cleared';
    const WALL = 'L9 flag 2: breakablerock@64,16 cleared';
    const ev = (name, tag, across) => ({ name, id: null, event: true, event_kind: 'game_state', event_id: `flag:L9:${tag}`,
        access_rule: SWORD, item: { name }, obstacle: { level: 9, tag, class: 'breakablerock', x: tag === 1 ? 16 : 64, y: 16 },
        action: { verb: 'broken by a sword strike', item: 'hasSword' }, side: 'Start', across });
    const x = (name, to, rule = null) => ({ name, connected_region: to, ...(rule ? { access_rule: rule } : {}) });
    const has = (item) => ({ rule: 'Has', args: { item_name: item } });
    const RULES = {
        start_regions: { 1: ['Menu'] },
        exporter: { 1: {} },
        regions: { 1: {
            Menu: { exits: [x('GameStart', 'Start')], locations: [] },
            Start: { exits: [x('Start -> Pocket', 'Pocket', SWORD), x('Start -> Far2', 'Far2')],
                locations: [ev(ROCK, 1, ['Pocket']), ev(WALL, 2, []),
                    { name: 'Odd', id: null, event: true, event_kind: 'future_kind', item: { name: 'Odd' } }] },
            Pocket: { exits: [x('Pocket -> Gem', 'Gem')], locations: [] },
            Gem: { exits: [x('Gem -> Lander', 'Lander')], locations: [] },
            Lander: { exits: [x('Lander -> Vault2', 'Vault2', has(ROCK))], locations: [] },
            Vault2: { exits: [], locations: [{ name: 'Loc V2', id: 2 }] },
            Far2: { exits: [x('Far2 -> Vault', 'Vault', has(WALL)), x('Far2 -> Start', 'Start')], locations: [] },
            Vault: { exits: [], locations: [{ name: 'Loc V', id: 1 }] },
        } },
    };

    function makeBot({ sphere, inventory = { Sword: 1 }, proxy = true, rules = RULES } = {}) {
        const REGIONS = rules.regions[1];
        const staticData = { regions: new Map(Object.entries(REGIONS)) };
        const controller = makeFakeController();
        const snapshot = { inventory: { ...inventory } };
        // The graph's own walk (PathFinder's role): only exits whose rule the SNAPSHOT satisfies.
        const findPathWithExits = (from, to) => {
            const ok = (rule) => !rule || (snapshot.inventory[rule.args.item_name] ?? 0) > 0;
            const seen = new Set([from]);
            const queue = [[{ region: from, exitUsed: null }]];
            while (queue.length) {
                const path = queue.shift();
                const here = path[path.length - 1].region;
                if (here === to) return { steps: path, length: path.length - 1 };
                for (const e of REGIONS[here]?.exits ?? []) {
                    if (!seen.has(e.connected_region) && ok(e.access_rule)) {
                        seen.add(e.connected_region);
                        queue.push([...path, { region: e.connected_region, exitUsed: e.name }]);
                    }
                }
            }
            return null;
        };
        const bot = new PlaybackBotUI({
            getSphereData: () => sphere,
            getStaticData: () => staticData,
            getRulesJson: () => rules,
            getActiveController: () => controller,
            pathFinder: { findPathWithExits },
            stateManagerProxy: proxy ? { getLatestStateSnapshot: () => snapshot } : null,
        });
        return { bot, controller, snapshot };
    }
    const walkTos = (controller) => controller.calls.filter((c) => c.method === 'walkTo').map((c) => c.args[0]);
    const sphereOf = (...locations) => [{ sphereIndex: 1, fractionalIndex: 1, locations }];

    it('the queue LEAVES game-state events to the game (never walked eagerly); an unknown kind stays a row (refused by name)', async () => {
        const { bot } = makeBot({ sphere: sphereOf(ROCK, 'Loc V2', WALL, 'Odd') });
        bot.onRegionMove({ targetRegion: 'Start' });
        bot._ensureQueueBuilt();
        expect(bot._queue.map((q) => q.locationName)).toEqual(['Loc V2', 'Odd']);
        expect(bot.getEventState().leftToGame).toEqual([ROCK, WALL]);
    });

    // ⛓ CREDITS (`credit_of`) — a second place of the same event, checked together with it: never a walk goal.
    // Mutant: the queue excludes `gameStateEventsOf`'s names only → both rows below are red.
    const CREDIT = `${ROCK} (from Far2)`;
    const withCredit = (region, more = {}) => {
        const rules = structuredClone(RULES);
        rules.regions[1][region].locations.push({ ...ev(ROCK, 1, []), name: CREDIT, side: region, credit_of: ROCK });
        for (const [name, exits] of Object.entries(more)) rules.regions[1][name].exits = exits;
        return rules;
    };

    it('an event\'s CREDIT is no queue row either: Play walks past it to the next location, and the event is named once', async () => {
        const { bot, controller } = makeBot({ rules: withCredit('Far2'), sphere: sphereOf(ROCK, CREDIT, 'Loc V2') });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'exit', name: 'Start -> Pocket' }]);   // the way to Loc V2, not to Far2
        expect(bot._queue.map((q) => q.locationName)).toEqual(['Loc V2']);
        expect(bot.getEventState().leftToGame).toEqual([ROCK]);
    });

    it('NAMED LIMIT: where only the credit\'s side can be reached, the bot does not earn the event (it breaks one only at its own place)', async () => {
        // the walk starts in Far2, which holds the credit; no exit leads to Start, where the event's own place is
        const rules = withCredit('Far2', { Far2: [x('Far2 -> Vault2', 'Vault2', has(ROCK))] });
        rules.preset_sidecars = { 1: { Far2: { substrate: 'maze' } } }; // a world with rooms and without the flag: no Restart
        const { bot, controller } = makeBot({ rules, sphere: sphereOf(CREDIT, 'Loc V2') });
        bot.onRegionMove({ targetRegion: 'Far2' });
        await bot.play();
        expect(walkTos(controller)).toEqual([]);
        expect(bot.getStatus()).toBe('error: no path from Far2 to Vault2');
    });

    it('GOAL FIRST: the graph has no walk to the Vault (its landing is inside the wall) → the bot walks to the wall to break it', async () => {
        const { bot, controller } = makeBot({ sphere: sphereOf('Loc V') });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'location', name: WALL }]);
        expect(bot.getStatus()).toMatch(/breaking breakablerock@64,16 first \(flag:L9:2\) — the route to Vault/);
    });

    // ⛓ ROPE GOAL — the game collects a broken obstacle's event as a LOCAL check (no user:locationCheck, no region
    // move), so the BREAK walk's end is heard off the snapshot (`onSnapshotUpdated`). Measured before this: the
    // whole-game walk cut L16's rope, the flag was collected, and the bot stayed silent to the budget.
    // Mutants (each reds a row below by name): `_takeBreakStep` never records `_pendingBreak` → "collected → the
    // next walk"; `onSnapshotUpdated` skips the checked test → "a snapshot WITHOUT the check"; `_publishWalkTo`
    // never drops it → "another target".
    const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };
    it('BREAK → collected → the next walk: the snapshot that holds the event checked re-plans the gated route', async () => {
        const { bot, controller, snapshot } = makeBot({ sphere: sphereOf('Loc V') });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'location', name: WALL }]);
        // the game breaks the wall: its flag is collected (inventory gains the event item, the location is checked)
        snapshot.inventory[WALL] = 1;
        snapshot.checkedLocations = [WALL];
        bot.onSnapshotUpdated();
        await flush();
        expect(walkTos(controller)).toEqual([{ kind: 'location', name: WALL }, { kind: 'exit', name: 'Start -> Far2' }]);
        expect(bot.getLog()).toContain(`"${WALL}" collected by the game — re-planning the route`);
        // once answered, a later snapshot is a no-op
        bot.onSnapshotUpdated();
        await flush();
        expect(walkTos(controller)).toHaveLength(2);
    });

    it('a snapshot WITHOUT the check (the flag not collected yet) changes nothing — no walk is re-issued', async () => {
        const { bot, controller, snapshot } = makeBot({ sphere: sphereOf('Loc V') });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        snapshot.checkedLocations = ['Odd'];
        bot.onSnapshotUpdated();
        await flush();
        expect(walkTos(controller)).toEqual([{ kind: 'location', name: WALL }]);
        expect(bot.getStatus()).toMatch(/breaking breakablerock@64,16 first/);
        // no re-plan was even asked (the dedupe alone would hide a re-plan to the same break walk)
        expect(bot.getLog().some((l) => /collected by the game/.test(l))).toBe(false);
    });

    it('another target ends the pending BREAK step: a later collection of it does not re-plan', async () => {
        const { bot, controller, snapshot } = makeBot({ sphere: sphereOf('Loc V') });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        bot._publishWalkTo({ kind: 'tile', x: 3, y: 3 });
        const before = walkTos(controller).length;
        snapshot.inventory[WALL] = 1;
        snapshot.checkedLocations = [WALL];
        bot.onSnapshotUpdated();
        await flush();
        expect(walkTos(controller)).toHaveLength(before);
        bot.reset();
        expect(bot._pendingBreak).toBe(null);
    });

    it('CROSSING CREDIT: Start → Pocket passes through the rock at its own cost — walked, credited, and the gated landing is taken later', async () => {
        const { bot, controller } = makeBot({ sphere: sphereOf('Loc V2') });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'exit', name: 'Start -> Pocket' }]);
        expect(bot.getEventState().credited).toEqual([ROCK]);
        bot.onRegionMove({ targetRegion: 'Pocket', exitName: 'Start -> Pocket' });
        await Promise.resolve();
        bot.onRegionMove({ targetRegion: 'Gem', exitName: 'Pocket -> Gem' });
        await Promise.resolve();
        bot.onRegionMove({ targetRegion: 'Lander', exitName: 'Gem -> Lander' });
        await Promise.resolve();
        // the snapshot still lacks the event (the collector has not seen the flag): the credit routes the gated landing
        expect(walkTos(controller).at(-1)).toEqual({ kind: 'exit', name: 'Lander -> Vault2' });
        expect(bot.getLog().some((l) => /credits "L9 flag 1: breakablerock@16,16 cleared"/.test(l))).toBe(true);
        bot.reset();
        expect(bot.getEventState().credited).toEqual([]);
    });

    it('no snapshot (no state manager) → no event path: today\'s named refusal', async () => {
        const { bot } = makeBot({ sphere: sphereOf('Loc V'), proxy: false });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        expect(bot.getStatus()).toBe('error: no path from Start to Vault');
    });

    it('without the breaking item no event route exists: today\'s refusal', async () => {
        const { bot } = makeBot({ sphere: sphereOf('Loc V'), inventory: {} });
        bot.onRegionMove({ targetRegion: 'Start' });
        await bot.play();
        expect(bot.getStatus()).toBe('error: no path from Start to Vault');
    });
});

/**
 * ⛓ ROUTE EVENTS (routeEvents.js; slice seedling-walk-route-events) — opt-in: before a goal, the walk goes to the
 * game-state events the AP route COLLECTED before it that the goal's SCOPE reads (its own scope's events, plus another
 * scope's event a rule of the scope names, except a door's far side). A generic world: scopes 'north' / 'south' named
 * by the slot's own exports (an event's `obstacle.level`, a region's sidecar `playable_payload.level`).
 * Mutants (each reds a row below by name): the route-order filter dropped (`< c` → any row) → "an event the route
 * collects AFTER the goal"; the scope filter dropped → "another scope's event"; the far-side exception dropped →
 * "scopeReads"; the held test dropped → "an event already held"; `_giveUpRouteEventWalk` returning false → "a refused
 * walk to the event"; the opt-in ignored → "OFF (the default)".
 */
describe('PlaybackBotUI — route events (the route\'s events a goal\'s room reads)', () => {
    const LEVER = 'north lever';        // scope north, in Annex, collected BEFORE the goal: walked
    const LATE = 'north late lever';    // scope north, collected AFTER the goal: never walked
    const SOUTH = 'south lever';        // scope south, collected before, not read by north: never walked
    const GATED = 'north gated lever';  // scope north, collected before, its rule needs a Key the walk lacks
    const has = (item) => ({ rule: 'Has', args: { item_name: item } });
    const ev = (name, level, tag, region, rule = null) => ({ name, id: null, event: true, event_kind: 'game_state',
        event_id: `flag:${level}:${tag}`, access_rule: rule ?? { rule: 'True_' }, item: { name },
        obstacle: { level, tag, class: 'lever', x: tag, y: 0 }, action: { verb: 'press' }, side: region, across: [] });
    const x = (name, to, rule = null) => ({ name, connected_region: to, ...(rule ? { access_rule: rule } : {}) });
    function rulesOf({ gatedRule = has('Key'), sidecars = true } = {}) {
        const regions = {
            Menu: { exits: [x('GameStart', 'Start')], locations: [] },
            Start: { exits: [x('Start -> Hall', 'Hall'), x('Start -> Annex', 'Annex'), x('Start -> South', 'South')], locations: [] },
            Annex: { exits: [x('Annex -> Start', 'Start')], locations: [ev(LEVER, 'north', 1, 'Annex'), ev(LATE, 'north', 2, 'Annex'),
                ev(GATED, 'north', 3, 'Annex', gatedRule)] },
            Hall: { exits: [x('Hall -> Start', 'Start')], locations: [{ name: 'Prize', id: 1 }] },
            South: { exits: [x('South -> Start', 'Start')], locations: [ev(SOUTH, 'south', 1, 'South'), { name: 'Loot', id: 2 }] },
        };
        const scope = { Start: 'north', Annex: 'north', Hall: 'north', South: 'south' };
        return {
            start_regions: { 1: ['Menu'] },
            exporter: { 1: {} },
            regions: { 1: regions },
            ...(sidecars ? { preset_sidecars: { 1: Object.fromEntries(Object.entries(scope)
                .map(([r, level]) => [r, { substrate: 'fake', playable_payload: { level } }])) } } : {}),
        };
    }
    const SPHERE = [
        { sphereIndex: 1, fractionalIndex: 0, locations: [LEVER, SOUTH, GATED, 'Loot'] },
        { sphereIndex: 2, fractionalIndex: 0, locations: ['Prize', LATE] },
    ];

    function makeBot({ rules = rulesOf(), inventory = {}, on = true } = {}) {
        const controller = makeFakeController();
        const REGIONS = rules.regions[1];
        const staticData = { regions: new Map(Object.entries(REGIONS)) };
        const snapshot = { inventory: { ...inventory }, checkedLocations: [] };
        const findPathWithExits = (from, to) => {
            const seen = new Set([from]);
            const queue = [[{ region: from, exitUsed: null }]];
            while (queue.length) {
                const path = queue.shift();
                const here = path[path.length - 1].region;
                if (here === to) return { steps: path, length: path.length - 1 };
                for (const e of REGIONS[here]?.exits ?? []) {
                    if (!seen.has(e.connected_region)) {
                        seen.add(e.connected_region);
                        queue.push([...path, { region: e.connected_region, exitUsed: e.name }]);
                    }
                }
            }
            return null;
        };
        const bot = new PlaybackBotUI({
            getSphereData: () => SPHERE,
            getStaticData: () => staticData,
            getRulesJson: () => rules,
            getActiveController: () => controller,
            pathFinder: { findPathWithExits },
            stateManagerProxy: { getLatestStateSnapshot: () => snapshot },
        });
        if (on) bot.setRouteEvents(true);
        return { bot, controller, snapshot };
    }
    const walkTos = (controller) => controller.calls.filter((c) => c.method === 'walkTo').map((c) => c.args[0]);
    const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };
    // drop 'Loot' (a south goal) so the head is Prize
    const checkLoot = (bot) => bot._checkedSoFar.add('Loot');

    it('scopeReads: a scope reads its own events and another scope\'s a rule of its regions names — never a door\'s far side', () => {
        const rules = rulesOf();
        const regions = rules.regions[1];
        // Hall's location names the south lever (read); Start's exit into South names it too (the far side: not read by that rule)
        regions.Hall.locations[0].access_rule = has(SOUTH);
        const events = gameStateEventsOf(rules, '1');
        const scopeOf = regionScopeOf(rules, '1');
        expect([...scopeReads('north', { events, regions, scopeOf })].sort()).toEqual(['flag:north:1', 'flag:north:2', 'flag:north:3', 'flag:south:1']);
        regions.Hall.locations[0].access_rule = null;
        regions.Start.exits[2].access_rule = has(SOUTH);
        expect([...scopeReads('north', { events, regions, scopeOf })].sort()).toEqual(['flag:north:1', 'flag:north:2', 'flag:north:3']);
        expect(scopeReads(undefined, { events, regions, scopeOf }).size).toBe(0);
    });

    it('routeEventsBefore: the route\'s collection order, before the goal, read by its scope, never the goal itself', () => {
        const rules = rulesOf();
        const events = gameStateEventsOf(rules, '1');
        const rows = routeCollectionRows(SPHERE);
        const reads = scopeReads('north', { events, regions: rules.regions[1], scopeOf: regionScopeOf(rules, '1') });
        expect(routeEventsBefore({ goal: 'Prize', rows, events, reads }).map((e) => e.name)).toEqual([LEVER, GATED]);
        expect(routeEventsBefore({ goal: LATE, rows, events, reads }).map((e) => e.name)).toEqual([LEVER, GATED]);
        expect(routeEventsBefore({ goal: 'Nowhere', rows, events, reads })).toEqual([]);
        // the plan: one entry per goal with events (Loot's south scope reads none collected before it; events are no goals)
        expect([...routeEventsPlan({ rules, sphereData: SPHERE, events }).keys()]).toEqual(['Prize']);
        // no scope export → no route events
        expect(routeEventsPlan({ rules: rulesOf({ sidecars: false }), sphereData: SPHERE, events }).size).toBe(0);
    });

    it('OFF (the default): the walk goes straight to the goal, as today', async () => {
        const { bot, controller } = makeBot({ on: false });
        expect(bot.getRouteEvents()).toBe(false);
        bot.onRegionMove({ targetRegion: 'Start' });
        checkLoot(bot);
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'exit', name: 'Start -> Hall' }]);
        expect(bot.getRouteEventState().steps).toEqual([]);
    });

    it('ON: routes to the lever first, breaks it in its region, and the collected flag re-plans to the goal', async () => {
        const { bot, controller, snapshot } = makeBot();
        bot.onRegionMove({ targetRegion: 'Start' });
        checkLoot(bot);
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'exit', name: 'Start -> Annex' }]);
        expect(bot.getStatus()).toMatch(/routing via "Start -> Annex" → Annex for flag:north:1 first — before "Prize"/);
        bot.onRegionMove({ targetRegion: 'Annex', exitName: 'Start -> Annex' });
        await flush();
        expect(walkTos(controller).at(-1)).toEqual({ kind: 'location', name: LEVER });
        expect(bot.getStatus()).toMatch(/breaking lever@1,0 first \(flag:north:1\) — the route to "Prize" .*that room reads it/);
        snapshot.inventory[LEVER] = 1;
        snapshot.checkedLocations = [LEVER];
        bot.onSnapshotUpdated();
        await flush();
        // next in the route's order, the gated lever: its rule does not hold, so it is given up BY NAME, never walked
        expect(bot.getLog()).toContain(`route event "${GATED}" before "Prize" given up: its rule does not hold`);
        expect(walkTos(controller).at(-1)).toEqual({ kind: 'exit', name: 'Annex -> Start' });
        expect(walkTos(controller).some((t) => t.name === SOUTH || t.name === LATE || t.name === GATED)).toBe(false);
        expect(bot.getRouteEventState().steps.map((s) => s.how)).toEqual(['route', 'break']);
    });

    it('an event already held (collected, or credited by the bot\'s own hop) is never walked', async () => {
        const { bot, controller } = makeBot({ inventory: { [LEVER]: 1, Key: 1 }, rules: rulesOf() });
        bot._creditedEvents.add(GATED);
        bot.onRegionMove({ targetRegion: 'Start' });
        checkLoot(bot);
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'exit', name: 'Start -> Hall' }]);
    });

    it('a refused walk to the event (walkFailed) gives it up for that goal by name and walks to the goal', async () => {
        const { bot, controller } = makeBot();
        bot.onRegionMove({ targetRegion: 'Annex' });
        checkLoot(bot);
        await bot.play();
        expect(walkTos(controller)).toEqual([{ kind: 'location', name: LEVER }]);
        bot.onWalkFailed({ reason: 'the solver refused', target: { kind: 'location', name: LEVER } });
        await flush();
        expect(walkTos(controller).at(-1)).toEqual({ kind: 'exit', name: 'Annex -> Start' });
        expect(bot.getStatus()).not.toMatch(/^error/);
        expect(bot.getLog()).toContain(`route event "${LEVER}" before "Prize" given up: the walk to it failed — the solver refused`);
        expect(bot.getRouteEventState().skipped).toEqual([`Prize|${LEVER}`, `Prize|${GATED}`]);
        // a refused walk to anything else is still the named stop
        bot.onWalkFailed({ reason: 'stuck', target: { kind: 'exit', name: 'Annex -> Start' } });
        expect(bot.getStatus()).toMatch(/^error: Annex: the bot cannot walk to exit "Annex -> Start" — stuck/);
    });

    it('no way from here to the exit towards the event: one Restart for that event, then the stop, as for a goal', async () => {
        const rules = rulesOf();
        rules.exporter[1].return_to_menu = true;
        const { bot, controller } = makeBot({ rules });
        let restarts = 0;
        controller.hasGoal = () => false;
        controller.walkTo = () => false;
        bot._restart = () => {
            restarts += 1;
            bot.onRegionMove({ sourceRegion: 'Start', targetRegion: 'Menu' });
            bot.onRegionMove({ sourceRegion: 'Menu', targetRegion: 'Start', exitName: 'GameStart' });
            return { mode: 'world', target: 'Menu' };
        };
        bot.onRegionMove({ targetRegion: 'Start' });
        checkLoot(bot);
        await bot.play();
        await flush();
        expect([restarts, bot.getStatus()]).toEqual([1, 'error: Start: the bot cannot walk to exit "Start -> Annex" — no way there from here']);
        expect(bot.getLog().filter((l) => /restarting/.test(l))).toEqual([expect.stringContaining(`restarting (no walk from Start) → Annex for "${LEVER}"`)]);
    });

    it('the opt-in persists through setRouteEvents and reset drops the run\'s steps', async () => {
        const { bot } = makeBot();
        bot.onRegionMove({ targetRegion: 'Start' });
        checkLoot(bot);
        await bot.play();
        expect(bot.getRouteEventState().steps).toHaveLength(1);
        bot.reset();
        expect(bot.getRouteEventState()).toEqual({ on: true, steps: [], skipped: [] });
        expect(bot.setRouteEvents('yes')).toBe(false);
    });
});

describe('PlaybackBotUI — direct play and blocked events (loop-mode-bot S1)', () => {
    // A plain world: no sidecars, no controller. `publish` plays the dispatcher chain — the world decides whether
    // the action lands (`refuse`), then hands the event to the bot's receivers as playbackBot/index.js does.
    function makeWorld({ refuse = () => false, loopMode = false } = {}) {
        const world = { here: 'region_a', checked: [], published: [] };
        const staticData = {
            regions: new Map([
                ['region_a', { locations: [{ name: 'Loc A', id: 1 }], exits: [{ name: 'A to B', connected_region: 'region_b' }] }],
                ['region_b', { locations: [{ name: 'Loc B', id: 2 }], exits: [] }],
            ]),
        };
        const sphereData = [
            { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
            { sphereIndex: 1, fractionalIndex: 0, locations: ['Loc B'] },
        ];
        const proxy = {
            pingWorker: () => Promise.resolve(),
            getLatestStateSnapshot: () => ({ checkedLocations: world.checked.slice() }),
        };
        const pathFinder = {
            findPathWithExits: (from, to) => (from === 'region_a' && to === 'region_b'
                ? { steps: [{ region: 'region_a', exitUsed: null }, { region: 'region_b', exitUsed: 'A to B' }], length: 1 }
                : null),
        };
        let bot;
        const publish = (eventName, payload) => {
            world.published.push({ eventName, payload });
            if (!refuse(eventName, payload)) {
                if (eventName === 'user:locationCheck') world.checked.push(payload.locationName);
                if (eventName === 'user:regionMove') world.here = payload.targetRegion;
            }
            if (eventName === 'user:locationCheck') bot.onLocationCheck(payload);
            if (eventName === 'user:regionMove') bot.onRegionMove(payload);
        };
        bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => null,
            pathFinder,
            stateManagerProxy: proxy,
            publish,
            getCurrentRegion: () => world.here,
            isLoopModeActive: () => loopMode,
        });
        return { bot, world };
    }

    it('plays a plain rules.json to the end with its own checks and moves', async () => {
        const { bot, world } = makeWorld();
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^finished/));
        expect(world.checked).toEqual(['Loc A', 'Loc B']);
        expect(world.here).toBe('region_b');
        expect(world.published.map((p) => p.eventName))
            .toEqual(['user:locationCheck', 'user:regionMove', 'user:locationCheck']);
        expect(world.published.every((p) => p.payload.fromBot === true)).toBe(true);
    });

    it('a step performs exactly one action', async () => {
        const { bot, world } = makeWorld();
        await bot.step();
        await vi.waitFor(() => expect(world.checked).toEqual(['Loc A']));
        await new Promise((r) => setTimeout(r, 300));
        expect(world.published).toHaveLength(1);
        expect(bot.isActive()).toBe(false);
    });

    it('a BLOCKED check does not move the cursor', async () => {
        const { bot, world } = makeWorld({ refuse: (ev) => ev === 'user:locationCheck' });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/blocked: the check of "Loc A" did not land/));
        expect(bot.getCursor()).toBe(0);
        expect(world.checked).toEqual([]);
    });

    it('a BLOCKED move keeps the region and the cursor', async () => {
        const { bot, world } = makeWorld({ refuse: (ev) => ev === 'user:regionMove' });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/blocked: the move to region_b did not land \(still in region_a\)/));
        expect(bot.getCurrentRegion()).toBe('region_a');
        expect(bot.getCursor()).toBe(1);
        expect(world.checked).toEqual(['Loc A']);
    });

    it('waits instead of acting directly in loop mode', async () => {
        const { bot, world } = makeWorld({ loopMode: true });
        await bot.instant();
        await new Promise((r) => setTimeout(r, 50));
        expect(world.published).toEqual([]);
        expect(bot.getStatus()).toMatch(/does not play loop mode yet/);
    });

    it('the control bar shows the bot running: Stop enabled while it plays, Play back once it ends', async () => {
        const { bot } = makeWorld({ refuse: (ev) => ev === 'user:regionMove' });
        const button = (title) => bot.getElement().queryAll((el) => el.tagName === 'BUTTON' && el.title === title)[0];
        expect(button('Stop').disabled).toBe(true);
        expect(button('Play').disabled).toBe(false);
        // The refused move parks the walk (blocked), so the bot is still playing.
        await bot.play();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/blocked: the move/));
        expect(bot.isActive()).toBe(true);
        expect(button('Stop').disabled).toBe(false);
        expect(button('Play').disabled).toBe(true);
        button('Stop').onclick();
        expect(bot.isActive()).toBe(false);
        expect(button('Stop').disabled).toBe(true);
        expect(button('Play').disabled).toBe(false);
    });

    it('a walk that finishes on its own hands the bar back to Play', async () => {
        const { bot } = makeWorld();
        const button = (title) => bot.getElement().queryAll((el) => el.tagName === 'BUTTON' && el.title === title)[0];
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^finished/));
        expect(button('Stop').disabled).toBe(true);
        expect(button('Play').disabled).toBe(false);
    });

    it('a region with a sidecar never plays directly', async () => {
        const { bot, world } = makeWorld();
        bot._getRulesJson = () => ({ preset_sidecars: { 1: { region_a: { substrate: 'maze' } } } });
        await bot.instant();
        await new Promise((r) => setTimeout(r, 50));
        expect(world.published).toEqual([]);
    });
});

describe('PlaybackBotUI — direct play behind a refusing controller', () => {
    it('a plain region whose controller has no tile for the target is played directly', async () => {
        const world = { here: 'region_a', checked: [] };
        const controller = { walkTo: () => false, play() {}, stop() {}, step() {}, instant() {}, reset() {}, setRate() {} };
        let bot;
        bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] }],
            getStaticData: () => ({ regions: new Map([['region_a', { locations: [{ name: 'Loc A', id: 1 }], exits: [] }]]) }),
            getActiveController: () => controller,
            stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => ({ checkedLocations: world.checked.slice() }) },
            publish: (ev, payload) => { world.checked.push(payload.locationName); bot.onLocationCheck(payload); },
            getCurrentRegion: () => world.here,
            isLoopModeActive: () => false,
        });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^finished/));
        expect(world.checked).toEqual(['Loc A']);
    });
});

describe('PlaybackBotUI — target source "any reachable location"', () => {
    const statusOf = (bot) => bot.getElement().queryAll((el) => el.className === 'playback-bot-status')[0].textContent;

    // Menu --> Hall --> Cave; the sphere log is empty, so nothing here can come from it.
    // Menu --> Hall --> Cave, and (when asked) Menu --> Stair: Hall and Stair one change away, Cave two.
    function makeReachableWorld({ reachable, connected = false, loopMode = false, sphereData = [] } = {}) {
        const world = { checked: [], reachable, connected, loopMode, paths: [], published: [], batches: [] };
        const stair = reachable.includes('Stair chest');
        const locs = [['Cave chest', 'Cave', 'Coin'], ['Hall chest', 'Hall', 'Coin'], ['Boss', 'Hall', 'Boss Defeated'],
            ...(stair ? [['Stair chest', 'Stair', 'Coin']] : [])]
            .map(([name, region, item]) => ({ name, region, item: { name: item } }));
        const exits = { Menu: [{ name: 'in', to: 'Hall' }, ...(stair ? [{ name: 'up', to: 'Stair' }] : [])], Hall: [{ name: 'down', to: 'Cave' }] };
        const staticData = {
            locations: new Map(locs.map((l) => [l.name, l])),
            items: new Map([['Coin', { event: false }], ['Boss Defeated', { event: true }]]),
            regions: new Map(['Menu', 'Hall', 'Cave', 'Stair'].map((r) => [r, {
                locations: locs.filter((l) => l.region === r),
                exits: (exits[r] ?? []).map((e) => ({ name: e.name, connected_region: e.to })),
            }])),
        };
        const loopState = {
            autoRestartQueue: false,
            costDataManager: { isLoaded: () => true },
            setAutoRestartQueue() {}, restartFromStart() {}, stopProcessing() {}, setRepeatExplore() {},
            getRepeatExplore: () => false, _calculateActionCost: () => 1,
        };
        const isOpen = (n) => world.reachable.includes(n) && !world.checked.includes(n);
        const controller = makeFakeController();
        const bot = new PlaybackBotUI({
            
            getStaticData: () => staticData,
            getActiveController: () => controller,
            stateManagerProxy: {
                pingWorker: () => Promise.resolve(),
                getLatestStateSnapshot: () => ({
                    checkedLocations: world.checked.slice(),
                    locationReachability: Object.fromEntries(locs.map((l) => [l.name, isOpen(l.name) ? 'reachable' : 'unreachable'])),
                    regionReachability: { Menu: 'reachable', Hall: 'reachable', Cave: 'reachable', Stair: 'reachable' },
                }),
            },
            getSphereData: () => sphereData,
            getCurrentRegion: () => 'Menu',
            pathFinder: {
                findPathWithExits(from, to) {
                    const prev = new Map([[from, null]]);
                    const queue = [from];
                    while (queue.length) {
                        const u = queue.shift();
                        for (const e of exits[u] ?? []) {
                            if (prev.has(e.to)) continue;
                            prev.set(e.to, { u, exit: e.name });
                            queue.push(e.to);
                        }
                    }
                    if (!prev.has(to)) return null;
                    const steps = [];
                    for (let r = to; r !== null; r = prev.get(r)?.u ?? null) steps.unshift({ region: r, exitUsed: prev.get(r)?.exit ?? null });
                    return { steps, length: steps.length - 1 };
                },
            },
            isLoopModeActive: () => world.loopMode,
            isConnected: () => world.connected,
            publish: (ev, payload) => { world.published.push([ev, payload]); world.checked.push(payload.locationName); },
            checkAll: async (names) => { world.batches.push(names); world.checked.push(...names); },
            loopRunnerDeps: {
                getLoopState: () => loopState,
                getGameState: () => ({ isLoopModeActive: true, getMaxMana: () => 100, setPath: (p) => world.paths.push(p) }),
                getStartRegion: () => 'Menu',
                exitsOf: (r) => exits[r] ?? [],
                locationsOf: (r) => locs.filter((l) => l.region === r).map((l) => l.name),
                isLocationCheckable: isOpen,
                isDiscoveryActive: () => false,
                isSubstrateRegion: () => false,
                subscribe: () => () => {},
            },
        });
        bot.setTargetSource('reachable');
        return { bot, world, controller };
    }
    const singles = (world) => world.published.map(([, p]) => p.locationName);

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('Play checks one at a time at the Speed, in the Walk order, as the bot\'s own checks; events never', async () => {
        const { bot, world, controller } = makeReachableWorld({ reachable: ['Boss', 'Cave chest', 'Hall chest'] });
        expect(statusOf(bot)).toMatch(/^Any reachable location/);
        expect(bot.getWalkOrder()).toBe('sphere-in-order');
        bot.setRate(2);
        controller.calls.length = 0;
        await bot.play(2);
        await vi.advanceTimersByTimeAsync(100);
        // In order, with no sphere log: the rules' order.
        expect(singles(world)).toEqual(['Cave chest']);
        expect(world.published[0]).toEqual(['user:locationCheck', expect.objectContaining({ regionName: 'Cave', fromBot: true })]);
        await vi.advanceTimersByTimeAsync(500);
        expect(singles(world)).toEqual(['Cave chest', 'Hall chest']);
        expect(world.batches).toEqual([]);
        expect(controller.calls).toEqual([]);   // no region's game was played
        await vi.advanceTimersByTimeAsync(1000);
        expect(bot.getStatus()).toMatch(/^finished/);
    });

    it.each([
        ['sphere-in-order', ['Cave chest', 'Hall chest', 'Stair chest']],
        ['sphere-cheapest', ['Hall chest', 'Stair chest', 'Cave chest']],
        ['reachable-cheapest', ['Hall chest', 'Stair chest', 'Cave chest']],
        ['reachable-cheapest+lookahead', ['Hall chest', 'Stair chest', 'Cave chest']],
    ])('Walk order %s sets the order of single checks', async (order, expected) => {
        const { bot, world } = makeReachableWorld({ reachable: ['Cave chest', 'Hall chest', 'Stair chest'] });
        bot.setWalkOrder(order);
        for (let i = 0; i < 3; i += 1) await bot.step();
        expect(singles(world)).toEqual(expected);
    });

    it('in order follows the sphere log where one is loaded, then the rules\' order', async () => {
        const { bot, world } = makeReachableWorld({
            reachable: ['Cave chest', 'Hall chest', 'Stair chest'],
            sphereData: [{ sphereIndex: '1', locations: ['Stair chest'] }],
        });
        for (let i = 0; i < 3; i += 1) await bot.step();
        expect(singles(world)).toEqual(['Stair chest', 'Cave chest', 'Hall chest']);
    });

    it('the Walk order is read at every check, and its box is open for this source', async () => {
        const { bot, world } = makeReachableWorld({ reachable: ['Cave chest', 'Hall chest', 'Stair chest'] });
        const select = bot.getElement().queryAll((el) => el.className === 'playback-bot-walk-order')[0]
            .children.find((el) => el.tagName === 'SELECT');
        expect(select.disabled).toBe(false);
        bot.setRate(2);
        await bot.play(2);
        await vi.advanceTimersByTimeAsync(100);
        bot.setWalkOrder('reachable-cheapest');
        await vi.advanceTimersByTimeAsync(500);
        expect(singles(world)).toEqual(['Cave chest', 'Hall chest']);
        bot.stop();
    });

    it('with Instant ticked it checks everything reachable at once', async () => {
        const { bot, world } = makeReachableWorld({ reachable: ['Cave chest', 'Hall chest'] });
        await bot.instant();
        await vi.advanceTimersByTimeAsync(100);
        expect(world.batches).toEqual([['Cave chest', 'Hall chest']]);
        expect(world.published).toEqual([]);
        expect(bot.getStatus()).toMatch(/^finished/);
    });

    it('Stop, a change of source and a new world (`reset()`) each end the run', async () => {
        for (const end of [(b) => b.stop(), (b) => b.setTargetSource('sphere'), (b) => b.reset()]) {
            const { bot, world } = makeReachableWorld({ reachable: [], connected: true });
            await bot.play();
            await vi.advanceTimersByTimeAsync(100);
            expect(bot.getStatus()).toMatch(/^waiting:/);
            end(bot);
            world.reachable = ['Hall chest'];
            await vi.advanceTimersByTimeAsync(5000);
            expect(world.published).toEqual([]);
        }
    });

    it('Step checks one, and says when there is none', async () => {
        const { bot, world } = makeReachableWorld({ reachable: ['Hall chest'] });
        await bot.step();
        expect(singles(world)).toEqual(['Hall chest']);
        expect(bot.getStatus()).toBe('checked one reachable location');
        await bot.step();
        expect(bot.getStatus()).toBe('no unchecked location is reachable');
    });

    it('Loop mode switched on during a run ends it: nothing is checked for free there', async () => {
        const { bot, world } = makeReachableWorld({ reachable: [], connected: true });
        await bot.play();
        await vi.advanceTimersByTimeAsync(100);
        world.loopMode = true;
        world.reachable = ['Hall chest'];
        await vi.advanceTimersByTimeAsync(5000);
        expect(world.published).toEqual([]);
        expect(world.batches).toEqual([]);
        expect(bot.getStatus()).toMatch(/Loop mode is on/);
    });

    describe('in Loop mode it plays loops, and checks nothing directly', () => {
        const makeLoopWorld = (o) => makeReachableWorld({ loopMode: true, ...o });
        const checkOf = (path) => path.find((e) => e.type === 'locationCheck')?.locationName;

        it('Play queues the nearest reachable location, never an event, with no sphere log', async () => {
            const { bot, world } = makeLoopWorld({ reachable: ['Boss', 'Cave chest', 'Hall chest'] });
            expect(statusOf(bot)).toMatch(/plays loops/);
            await bot.play();
            expect(world.paths.map(checkOf)).toEqual(['Hall chest']);
            expect([world.published, world.batches]).toEqual([[], []]);
            bot.stop();
        });

        it('Step plays one loop through the queue', async () => {
            const { bot, world } = makeLoopWorld({ reachable: ['Cave chest'] });
            await bot.step();
            expect(world.paths.map(checkOf)).toEqual(['Cave chest']);
            expect([world.published, world.batches]).toEqual([[], []]);
            bot.stop();
        });

        it('nothing reachable: offline it ends and counts what is left (events are not left)', async () => {
            const { bot } = makeLoopWorld({ reachable: [] });
            await bot.play();
            expect(bot.getStatus()).toMatch(/^finished.*2 locations left/);
            expect(bot.isActive()).toBe(false);
        });

        it('nothing reachable while connected: Play waits and goes on when an item opens one; Step ends', async () => {
            const { bot, world } = makeLoopWorld({ reachable: [], connected: true });
            await bot.step();
            expect(bot.getLoopRunner().isActive()).toBe(false);
            await bot.play();
            expect(bot.getStatus()).toMatch(/^waiting:/);
            world.reachable = ['Cave chest'];
            await vi.advanceTimersByTimeAsync(1500);
            expect(world.paths.map(checkOf)).toEqual(['Cave chest']);
            bot.stop();
        });

        it('everything checked ends plainly, connected or not', async () => {
            const { bot, world } = makeLoopWorld({ reachable: [], connected: true });
            world.checked.push('Cave chest', 'Hall chest');
            await bot.play();
            expect(bot.getStatus()).toBe('finished — 0 loops');
        });
    });
});

describe('PlaybackBotUI — connected checks land on the server echo (sdc-bot-connected-check)', () => {
    // Connected, the client SENDS a check and marks it locally only when the server's RoomUpdate echoes it.
    // Measured on upstream 0.6.9 (slot 1, Seedling Playthrough): the bot's flush answered 7 ms after the send, the
    // echo arrived at +71 ms and the snapshot held the check at +177 ms, so the bot parked with "did not land".
    // This world plays that order: the check is marked `echoMs` after the flush answered, then
    // stateManager:snapshotUpdated (onSnapshotUpdated) fires. `refuse` plays the client's connected logic gate
    // (client:locationCheckRefused, 'before' or 'after' the bot's flush answers).
    function makeConnectedWorld({ connected = true, echo = true, refuse = null, echoMs = 30 } = {}) {
        const world = { here: 'region_a', checked: [], published: [], sent: [], snapshotsSeen: 0 };
        const staticData = {
            regions: new Map([
                ['region_a', { locations: [{ name: 'Loc A', id: 1 }], exits: [{ name: 'A to B', connected_region: 'region_b' }] }],
                ['region_b', { locations: [{ name: 'Loc B', id: 2 }], exits: [] }],
            ]),
        };
        const sphereData = [
            { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
            { sphereIndex: 1, fractionalIndex: 0, locations: ['Loc B'] },
        ];
        let bot;
        const proxy = {
            pingWorker: () => new Promise((r) => setTimeout(r, 1)),
            getLatestStateSnapshot: () => ({ checkedLocations: world.checked.slice() }),
        };
        const pathFinder = {
            findPathWithExits: (from, to) => (from === 'region_a' && to === 'region_b'
                ? { steps: [{ region: 'region_a', exitUsed: null }, { region: 'region_b', exitUsed: 'A to B' }], length: 1 }
                : null),
        };
        const publish = (eventName, payload) => {
            world.published.push({ eventName, payload });
            if (eventName === 'user:regionMove') {
                world.here = payload.targetRegion;
                bot.onRegionMove(payload);
                return;
            }
            const name = payload.locationName;
            if (refuse === 'stale') bot.onLocationCheckRefused({ locationName: name, reason: 'not_accessible' });
            if (!refuse || refuse === 'stale') world.sent.push(name);
            bot.onLocationCheck(payload);
            // The client's gate answers after an await: after the bot's receiver ran, before its flush answered.
            if (refuse === 'before') bot.onLocationCheckRefused({ locationName: name, reason: 'not_accessible' });
            if (refuse === 'after') {
                setTimeout(() => bot.onLocationCheckRefused({ locationName: name, reason: 'not_accessible' }), 5);
                return;
            }
            if ((refuse && refuse !== 'stale') || !echo) return;
            setTimeout(() => {
                world.checked.push(name);
                world.snapshotsSeen += 1;
                bot.onSnapshotUpdated();
            }, echoMs);
        };
        bot = new PlaybackBotUI({
            getSphereData: () => sphereData,
            getStaticData: () => staticData,
            getActiveController: () => null,
            pathFinder,
            stateManagerProxy: proxy,
            publish,
            getCurrentRegion: () => world.here,
            isLoopModeActive: () => false,
            isConnected: () => connected,
        });
        return { bot, world };
    }
    const checksOf = (world) => world.published.filter((p) => p.eventName === 'user:locationCheck').map((p) => p.payload.locationName);

    it('connected: a check echoed AFTER the flush lands, and the bot plays to the end', async () => {
        const { bot, world } = makeConnectedWorld();
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^finished/), { timeout: 3000 });
        expect(world.checked).toEqual(['Loc A', 'Loc B']);
        expect(world.here).toBe('region_b');
        // Each check sent once: no re-send while it waited for the echo.
        expect(checksOf(world)).toEqual(['Loc A', 'Loc B']);
        expect(bot.getLog()).toEqual(expect.arrayContaining([
            'waiting for the server to confirm the check of "Loc A"',
            '"Loc A" confirmed by the server',
        ]));
        expect(bot.getLog().some((l) => /did not land/.test(l))).toBe(false);
    });

    it('connected: waits (not blocked) between the flush and the echo', async () => {
        const { bot, world } = makeConnectedWorld({ echoMs: 200 });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toBe('waiting for the server to confirm the check of "Loc A"'));
        expect(bot.getCursor()).toBe(0);
        expect(world.checked).toEqual([]);
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^finished/), { timeout: 3000 });
    });

    it('connected: a later snapshot never counts the check twice', async () => {
        const { bot, world } = makeConnectedWorld();
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^finished/), { timeout: 3000 });
        const cursor = bot.getCursor();
        const published = world.published.length;
        const logLength = bot.getLog().length;
        bot.onSnapshotUpdated();
        bot.onSnapshotUpdated();
        expect(bot.getCursor()).toBe(cursor);
        expect(world.published.length).toBe(published);
        expect(bot.getLog().length).toBe(logLength);
    });

    it('connected: a check the server never echoes waits; nothing advances', async () => {
        const { bot, world } = makeConnectedWorld({ echo: false });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toBe('waiting for the server to confirm the check of "Loc A"'));
        await new Promise((r) => setTimeout(r, 60));
        expect(bot.getCursor()).toBe(0);
        expect(checksOf(world)).toEqual(['Loc A']);
    });

    for (const when of ['before', 'after']) {
        it(`connected: a check the client REFUSED (${when} the flush answers) is blocked, as offline`, async () => {
            const { bot, world } = makeConnectedWorld({ refuse: when });
            await bot.instant();
            await vi.waitFor(() => expect(bot.getStatus()).toBe('blocked: the check of "Loc A" did not land'));
            expect(bot.getCursor()).toBe(0);
            expect(world.sent).toEqual([]);
            expect(world.checked).toEqual([]);
        });
    }

    it('connected: a refusal from BEFORE the check was sent (not the bot\'s) is ignored', async () => {
        const { bot, world } = makeConnectedWorld({ refuse: 'stale' });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^finished/), { timeout: 3000 });
        expect(world.checked).toEqual(['Loc A', 'Loc B']);
    });

    it('OFFLINE (no connection) a check missing after the flush is blocked at once, exactly as before', async () => {
        const { bot } = makeConnectedWorld({ connected: false });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toBe('blocked: the check of "Loc A" did not land'));
        // The late mark does not revive it: offline has no awaited check.
        await new Promise((r) => setTimeout(r, 60));
        expect(bot.getStatus()).toBe('blocked: the check of "Loc A" did not land');
        expect(bot.getCursor()).toBe(0);
    });

    it('reset() drops an awaited check', async () => {
        const { bot, world } = makeConnectedWorld({ echoMs: 100 });
        await bot.instant();
        await vi.waitFor(() => expect(bot.getStatus()).toBe('waiting for the server to confirm the check of "Loc A"'));
        bot.reset();
        await new Promise((r) => setTimeout(r, 150));
        expect(world.checked).toEqual(['Loc A']);
        expect(bot.getLog()).toEqual([]);
    });
});

describe('PlaybackBotUI — Instant keeps every leg instant', () => {
    // A controller with the Seedling controller's clock flag: play() clears `_instant`, instant() sets it
    // (seedlingPlaybackController.js play/instant).
    function makeInstantFlagController() {
        const c = makeFakeController();
        c._instant = false;
        const play = c.play;
        const instant = c.instant;
        c.play = (...args) => { c._instant = false; play(...args); };
        c.instant = (...args) => { c._instant = true; instant(...args); };
        return c;
    }

    function makeThreeLegBot(controller) {
        const bot = new PlaybackBotUI({
            getSphereData: () => [
                { sphereIndex: 0, fractionalIndex: 1, locations: ['Loc A'] },
                { sphereIndex: 0, fractionalIndex: 2, locations: ['Loc B'] },
                { sphereIndex: 1, fractionalIndex: 0, locations: ['Loc C'] },
            ],
            getStaticData: () => ({
                regions: new Map([['region_a', { locations: [{ name: 'Loc A' }, { name: 'Loc B' }, { name: 'Loc C' }] }]]),
            }),
            getActiveController: () => controller,
        });
        bot.onRegionMove({ targetRegion: 'region_a' });
        return bot;
    }

    // The clock command each leg's walkTo was followed by (the leg's kick).
    function kicksAfterWalkTos(controller) {
        const kicks = [];
        controller.calls.forEach((call, i) => {
            if (call.method !== 'walkTo') return;
            const next = controller.calls.slice(i + 1).find((c) => c.method === 'play' || c.method === 'instant');
            kicks.push(next ? { method: next.method, args: next.args } : null);
        });
        return kicks;
    }

    it('with Instant on, legs 2..n are kicked with instant and the controller stays instant', async () => {
        const controller = makeInstantFlagController();
        const bot = makeThreeLegBot(controller);
        await bot.instant();
        expect(controller._instant).toBe(true);
        bot.onLocationCheck({ locationName: 'Loc A' });
        await vi.waitFor(() => expect(controller.calls.filter((c) => c.method === 'walkTo')).toHaveLength(2));
        expect(controller._instant).toBe(true);
        bot.onLocationCheck({ locationName: 'Loc B' });
        await vi.waitFor(() => expect(controller.calls.filter((c) => c.method === 'walkTo')).toHaveLength(3));
        expect(controller._instant).toBe(true);
        expect(controller.calls.some((c) => c.method === 'play')).toBe(false);
        expect(kicksAfterWalkTos(controller)).toEqual([
            { method: 'instant', args: [] },
            { method: 'instant', args: [] },
            { method: 'instant', args: [] },
        ]);
    });

    // ⚖ the maintainer 2026-12-04 (ed08264e): the ☑ Instant box is the only thing that turns Instant on or off. ▶, ⏯, ⏹, `reset()`
    // and the Speed never clear it; `instant()` is "tick the box, then ▶".
    const lastKick = (controller) => {
        const i = controller.calls.map((c) => c.method).lastIndexOf('walkTo');
        const next = controller.calls.slice(i + 1).find((c) => c.method === 'play' || c.method === 'instant');
        return next ? { method: next.method, args: next.args } : null;
    };
    const walkTos = (controller) => controller.calls.filter((c) => c.method === 'walkTo').length;
    const clockCalls = (controller) => controller.calls.filter((c) => c.method === 'play' || c.method === 'instant');

    it("Instant, Stop, Speed, Step: the step's leg is kicked with instant (⏹ and the Speed keep the box)", async () => {
        const controller = makeInstantFlagController();
        const bot = makeThreeLegBot(controller);
        await bot.instant();
        bot.onLocationCheck({ locationName: 'Loc A' });
        await vi.waitFor(() => expect(walkTos(controller)).toBe(2));
        bot.stop();
        bot.setRate(9);
        expect(bot.isInstant()).toBe(true);
        bot.onLocationCheck({ locationName: 'Loc B' });
        await bot.step();
        expect(walkTos(controller)).toBe(3);
        expect(lastKick(controller)).toEqual({ method: 'instant', args: [] });
        expect(controller._instant).toBe(true);
    });

    it('▶ Play keeps the box: with it ticked, Play runs every leg instant and never dispatches play', async () => {
        const controller = makeInstantFlagController();
        const bot = makeThreeLegBot(controller);
        await bot.instant();
        bot.stop();
        await bot.play(5);
        expect(bot.isInstant()).toBe(true);
        bot.onLocationCheck({ locationName: 'Loc A' });
        await vi.waitFor(() => expect(walkTos(controller)).toBe(2));
        expect(lastKick(controller)).toEqual({ method: 'instant', args: [] });
        expect(clockCalls(controller).every((c) => c.method === 'instant')).toBe(true);
        expect(controller._instant).toBe(true);
    });

    it('a new world (`reset()`) keeps the box: a later Step is kicked with instant', async () => {
        const controller = makeInstantFlagController();
        const bot = makeThreeLegBot(controller);
        bot.setRate(6);
        await bot.instant();
        bot.reset();
        expect(bot.isInstant()).toBe(true);
        bot.onRegionMove({ targetRegion: 'region_a' });
        const before = walkTos(controller);
        await bot.step();
        expect(walkTos(controller)).toBe(before + 1);
        expect(lastKick(controller)).toEqual({ method: 'instant', args: [] });
    });

    it('the box ticked by setInstant(true): ▶ Play and every leg are instant; unticked, the next leg is play at the rate', async () => {
        const controller = makeInstantFlagController();
        const bot = makeThreeLegBot(controller);
        bot.setInstant(true);
        await bot.play(7);
        expect(clockCalls(controller).map((c) => c.method)).toEqual(['instant', 'instant']);
        bot.onLocationCheck({ locationName: 'Loc A' });
        await vi.waitFor(() => expect(walkTos(controller)).toBe(2));
        expect(lastKick(controller)).toEqual({ method: 'instant', args: [] });
        bot.setInstant(false);
        expect(bot.isInstant()).toBe(false);
        bot.onLocationCheck({ locationName: 'Loc B' });
        await vi.waitFor(() => expect(walkTos(controller)).toBe(3));
        expect(lastKick(controller)).toEqual({ method: 'play', args: [7] });
        expect(controller._instant).toBe(false);
    });

    it('instant() ticks the box; the box starts off', async () => {
        const bot = makeThreeLegBot(makeInstantFlagController());
        expect(bot.isInstant()).toBe(false);
        await bot.instant();
        expect(bot.isInstant()).toBe(true);
    });

    it("the bar's button row carries the ☑ Instant box, and it is the box's state both ways", () => {
        const bot = makeThreeLegBot(makeInstantFlagController());
        const root = bot.getElement();
        const row = root.queryAll((el) => el.className === 'playback-control-bar-buttons')[0];
        const label = row.children.find((el) => el.className === 'playback-bot-instant-toggle');
        expect(label).toBeTruthy();
        const cb = label.children.find((el) => el.tagName === 'INPUT');
        expect(cb.type).toBe('checkbox');
        expect(label.children.some((el) => el.textContent === 'Instant')).toBe(true);
        expect(cb.checked).toBe(false);
        cb.checked = true;
        cb._listeners.change.forEach((fn) => fn());
        expect(bot.isInstant()).toBe(true);
        bot.setInstant(false);
        expect(cb.checked).toBe(false);
    });

    it('⏭ is hidden for the bot by its own stylesheet only, scoped to .playback-bot', () => {
        const css = readFileSync(new URL('./playbackBot.css', import.meta.url), 'utf8');
        const rule = css.match(/([^{}]*)\{\s*display:\s*none;\s*\}/g)?.find((r) => r.includes('button-instant')) ?? '';
        expect(rule).toMatch(/\.playback-bot \.playback-control-bar-button-instant\s*\{/);
        // Scoped: no bare selector that would reach the Maze Room's bar.
        expect(css).not.toMatch(/(^|[},]\s*)\.playback-control-bar-button-(instant|reset)\b/m);
    });

    it('⚖ the bot has no Reset button (82082b34): its row is ⏭ ▶| ▶ ⏹ and the ☑ Instant box, nothing else', () => {
        const root = makeThreeLegBot(makeInstantFlagController()).getElement();
        const row = root.queryAll((el) => el.className === 'playback-control-bar-buttons')[0];
        expect(row.children.map((el) => el.textContent || el.className)).toEqual(['⏭', BOT_STEP_GLYPH, '▶', '⏹', 'playback-bot-instant-toggle']);
        expect(root.queryAll((el) => /button-reset/.test(el.className) || el.title === 'Reset' || el.textContent === '↺')).toEqual([]);
    });

    it("⚖ the bot's Step button reads ▶| with the tooltip 'Step: advance one move' (one constant each)", () => {
        const bot = makeThreeLegBot(makeInstantFlagController());
        const row = bot.getElement().queryAll((el) => el.className === 'playback-control-bar-buttons')[0];
        const step = row.children.find((el) => String(el.className).split(' ').includes('playback-control-bar-button-step'));
        expect(BOT_STEP_GLYPH).toBe('▶|');
        expect(BOT_STEP_TITLE).toBe('Step: advance one move');
        expect(step.textContent).toBe(BOT_STEP_GLYPH);
        expect(step.title).toBe(BOT_STEP_TITLE);
        // The other buttons keep the shared bar's glyphs: ▶ Play and ⏹ Stop (⏭ is in the DOM, hidden by css).
        const byTitle = (t) => row.children.find((el) => el.title === t);
        expect(byTitle('Play').textContent).toBe('▶');
        expect(byTitle('Stop').textContent).toBe('⏹');
    });

    it('the shared bar is unchanged for its other users (the Maze Room): ⏭ ⏯ ▶ ⏹ ↺, Step titled "Step"', () => {
        const bar = new PlaybackControlBar({ label: 'Maze', actions: {} });
        const row = bar.getElement().children.find((el) => el.className === 'playback-control-bar-buttons');
        expect(row.children.map((el) => el.textContent)).toEqual(['⏭', '⏯', '▶', '⏹', '↺']);
        expect(row.children.map((el) => el.title)).toEqual(['Instant', 'Step', 'Play', 'Stop', 'Reset']);
        expect(row.children.some((el) => el.className === 'playback-bot-instant-toggle')).toBe(false);
    });

    it('with Instant off, every leg is kicked with play at the rate (unchanged)', async () => {
        const controller = makeInstantFlagController();
        const bot = makeThreeLegBot(controller);
        await bot.play(7);
        bot.onLocationCheck({ locationName: 'Loc A' });
        await vi.waitFor(() => expect(controller.calls.filter((c) => c.method === 'walkTo')).toHaveLength(2));
        bot.onLocationCheck({ locationName: 'Loc B' });
        await vi.waitFor(() => expect(controller.calls.filter((c) => c.method === 'walkTo')).toHaveLength(3));
        expect(controller._instant).toBe(false);
        expect(controller.calls.some((c) => c.method === 'instant')).toBe(false);
        expect(kicksAfterWalkTos(controller)).toEqual([
            { method: 'play', args: [7] },
            { method: 'play', args: [7] },
            { method: 'play', args: [7] },
        ]);
    });
});
