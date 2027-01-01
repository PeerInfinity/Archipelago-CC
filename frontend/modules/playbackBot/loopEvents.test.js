/**
 * ⛓ A BLOCKED WAY IN LOOP MODE (⚖ the maintainer 2026-12-25, f933efc2) — over every committed world with game-state
 * events: the bot's own queue, planner and Loop runner, on the real state manager's logic, reach every location, and a
 * loop goes for an event only while the way to the next location is closed without one.
 *
 * The Loops queue is a stand-in that plays a path entry by entry: a move needs its exit open, an entry its mana. It
 * never credits a crossing, and completes no queue on an event's place: the snapshot alone says so, as in the app.
 *
 * Mutants (each reds a row here): no event loop; an event asked for with a route open (eager); the runner not listening to
 * the snapshot; credits among the events; an event checked already chosen again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { evaluateRule } from '../shared/ruleEngine.js';
import { StateManager } from '../stateManager/stateManager.js';
import { gameStateEventsOf, gameStatePlaceNames, planEventRoute } from '../procgenCore/eventRoute.js';
import { openWaysFor } from '../procgenCore/openWays.js';
import { restartTargetFor } from '../procgenCore/restartRoute.js';
import { generateSphereLog } from '../shared/procgen/forwardSimulator.js';
import { generateLoopCosts } from '../shared/procgen/loopCostGenerator.js';
import { applyRegionXpCostEffect, levelFromXP } from '../shared/procgen/xpFormulas.js';
import { MANA_STRATEGIES, findRoute, planNextLoop } from './loopDriver.js';
import { loopEventGoals } from './loopEventGoal.js';
import { LoopModeRunner } from './loopModeRunner.js';
import { PlaybackBotUI } from './playbackBotUI.js';
import { nearestReachable } from './reachableTargets.js';

const PRESETS = new URL('../../presets/', import.meta.url);
const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };
const asMap = (v) => (v instanceof Map ? v : new Map((Array.isArray(v) ? v : Object.values(v ?? {})).map((e) => [e.name, e])));

const WORLDS = readdirSync(PRESETS, { recursive: true }).map(String).filter((f) => f.endsWith('_rules.json')).sort().flatMap((file) => {
    const text = readFileSync(new URL(file, PRESETS), 'utf8');
    if (!text.includes('"game_state"')) return [];
    const rules = JSON.parse(text);
    const log = new URL(file.replace(/_rules\.json$/, '_sphere_log.jsonl'), PRESETS);
    const entries = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
        : generateSphereLog(rules, { playerId: '1' });
    return [{ name: file, rules, entries }];
});

/** One world in play. `costs`: a `generateLoopCosts` block; none = everything is free. */
function makeWorld({ rules, entries }, { source = 'sphere', costs = null, strategy, connected = false } = {}) {
    const sm = new StateManager(evaluateRule, quiet);
    sm.loadFromJSON(structuredClone(rules), '1');
    const data = sm.getStaticGameData();
    const staticData = { ...data, locations: asMap(data.locations), regions: asMap(data.regions) };
    const start = restartTargetFor(rules, '1');
    const handlers = new Map();
    const emit = (event, payload = {}) => { for (const h of [...(handlers.get(event) ?? [])]) h(payload); };
    const xp = new Map();
    const w = { sm, staticData, start, statuses: [], loops: [], snapshot: null, eventPlaces: gameStatePlaceNames(rules.regions['1']) };
    const see = () => { sm.computeReachableRegions(); w.snapshot = structuredClone(sm.getSnapshot()); };
    see();
    const items = () => Object.values(w.snapshot.inventory).reduce((n, c) => n + (Number(c) || 0), 0);
    const maxMana = () => (costs ? 100 + 10 * items() : 100);
    const priced = (entry) => {
        if (!costs || (entry.type === 'regionMove' && entry.sourceRegion === start)) return 0;
        const base = entry.type === 'locationCheck' ? costs.locations[entry.locationName] ?? costs.defaultLocationCost
            : (costs.regions[entry.sourceRegion]?.moveCost ?? costs.defaultRegionCost) * (entry.type === 'customAction' ? 2 : 1);
        return applyRegionXpCostEffect(base, levelFromXP(xp.get(entry.sourceRegion) ?? 0));
    };
    const gameState = { isLoopModeActive: true, currentMana: 0, getMaxMana: maxMana, setPath: (p) => { w.path = p; }, getCurrentRegion: () => w.at };
    let playing = 0;
    const play = async (path, run) => {
        gameState.currentMana = maxMana();
        w.at = start;
        for (const entry of path) {
            await Promise.resolve();
            if (run !== playing) return;
            const price = priced(entry);
            const paid = Math.min(price, gameState.currentMana);
            xp.set(entry.sourceRegion, (xp.get(entry.sourceRegion) ?? 0) + paid);
            gameState.currentMana -= paid;
            if (paid < price || (costs && gameState.currentMana <= 0)) { gameState.currentMana = maxMana(); emit('loopState:loopReset'); return; }
            if (entry.type === 'regionMove') {
                const exit = exitsOf(entry.sourceRegion).find((e) => e.name === entry.exitUsed && e.to === entry.destinationRegion);
                if (!exit || w.at !== entry.sourceRegion) throw new Error(`not open: ${entry.exitUsed}`);
                w.at = entry.destinationRegion;
            } else if (entry.type === 'locationCheck') {
                const isEvent = w.eventPlaces.has(entry.locationName);
                sm.checkLocation(entry.locationName, true, isEvent);
                see();
                if (isEvent) { emit('stateManager:snapshotUpdated'); return; }
            }
            emit('loopState:actionCompleted');
        }
        emit('loopState:queueCompleted');
    };
    const loopState = {
        autoRestartQueue: false, costDataManager: { isLoaded: () => true }, setAutoRestartQueue() {}, _calculateActionCost: priced,
        stopProcessing() { playing += 1; },
        restartFromStart() { playing += 1; w.loops.push({ plan: bot.getLoopRunner().getLastPlan(), done: [...w.snapshot.checkedLocations] }); void play(w.path, playing); },
    };
    const exitsOf = (r) => (staticData.regions.get(r)?.exits ?? [])
        .filter((e) => e.connected_region && ruleNow(e.access_rule)).map((e) => ({ name: e.name, to: e.connected_region }));
    let memo = null;
    const ruleNow = (rule) => {
        if (!rule) return true;
        if (memo?.snapshot !== w.snapshot) memo = { snapshot: w.snapshot, holds: bot._ruleHoldsWith(), of: new Map() };
        if (!memo.of.has(rule)) memo.of.set(rule, memo.holds(rule));
        return memo.of.get(rule);
    };
    w.exitsOf = exitsOf;
    const bot = new PlaybackBotUI({
        getSphereData: () => entries.filter((e) => e.type === 'state_update').map((e, i) => ({
            sphereIndex: i, fractionalIndex: 0, locations: e.player_data?.['1']?.sphere_locations ?? [] })),
        getStaticData: () => staticData, getRulesJson: () => rules, getPlayerId: () => '1', getActiveController: () => null,
        pathFinder: { findPathWithExits: () => null }, isLoopModeActive: () => true, isConnected: () => connected,
        stateManagerProxy: { getLatestStateSnapshot: () => w.snapshot },
        loopRunnerDeps: {
            getLoopState: () => loopState, getGameState: () => gameState, getStartRegion: () => start, exitsOf,
            locationsOf: (r) => (staticData.regions.get(r)?.locations ?? []).map((l) => l.name),
            isLocationCheckable: (n) => !w.snapshot.checkedLocations.includes(n) && w.snapshot.locationReachability?.[n] === 'reachable',
            isDiscoveryActive: () => false, isSubstrateRegion: () => false, getSnapshot: () => w.snapshot,
            subscribe: (event, h) => {
                if (!handlers.has(event)) handlers.set(event, new Set());
                handlers.get(event).add(h);
                return () => handlers.get(event).delete(h);
            },
        },
    });
    if (strategy) bot.setManaStrategy(strategy);
    if (source === 'reachable') bot.setTargetSource('reachable');
    w.bot = bot;
    w.places = [...staticData.locations.values()].map((l) => l.name).filter((n) => !w.eventPlaces.has(n));
    w.leftOver = () => w.places.filter((n) => !w.snapshot.checkedLocations.includes(n));
    return w;
}

/** Play until the bot ends or waits, `maxLoops` at most. */
async function playOut(w, maxLoops) {
    await w.bot.play();
    const runner = w.bot.getLoopRunner();
    // `still`: a loop that never ends is a red row, not a hang
    for (let seen = -1, still = 0; runner.isActive() && w.loops.length < maxLoops && !w.bot.getStatus().startsWith('waiting') && still < 5000; still += 1) {
        if (w.loops.length !== seen) [seen, still] = [w.loops.length, 0];
        await vi.advanceTimersByTimeAsync(5);
    }
    const status = w.bot.getStatus();
    w.bot.stop();
    return status;
}

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('there are committed worlds with game-state events, credits among them', () => {
    expect(WORLDS.length).toBeGreaterThan(0);
    expect(WORLDS.some(({ rules }) => gameStatePlaceNames(rules.regions['1']).size > gameStateEventsOf(rules, '1').length)).toBe(true);
});

describe.each(WORLDS)('$name', (world) => {
    const { rules } = world;

    it.each(['sphere', 'reachable'])('%s: every location, and an event loop only where the way is closed without one', async (source) => {
        const w = makeWorld(world, { source });
        const real = LoopModeRunner.prototype._runLoop;
        const unmet = [];
        vi.spyOn(LoopModeRunner.prototype, '_runLoop').mockImplementation(function run() {
            const target = this._d.nextTarget();
            const n = w.loops.length;
            real.call(this);
            const plan = this.getLastPlan();
            if (w.loops.length === n || !plan.event) return;
            unmet.push(!target || findRoute(w.start, target.regionName, w.exitsOf) === null);
        });
        const status = await playOut(w, 3 * w.places.length);
        expect(w.leftOver()).toEqual([]);
        expect(status).toMatch(/^finished/);
        const broken = w.loops.map(({ plan }) => plan.event).filter(Boolean);
        expect(broken.length).toBeGreaterThan(0);
        expect(unmet).toEqual(broken.map(() => true));
        expect(new Set(broken).size).toBe(broken.length);
        // how many locations were still open when the goal's was taken (read off with GOAL_REPORT=1)
        const goalLoop = w.loops.find(({ plan }) => plan.kind === 'check' && w.bot._goalTest()(plan.location));
        if (process.env.GOAL_REPORT) process.stderr.write(`GOAL ${world.name} ${source}: ${goalLoop ? w.places.length
            - w.places.filter((n) => goalLoop.done.includes(n)).length - 1 : 'no goal row'} others open; ${broken.length} event loops of ${w.loops.length}: ${broken.join('; ')}\n`);
        const own = new Set(gameStateEventsOf(rules, '1').map((e) => e.name));
        expect(broken.filter((n) => !own.has(n))).toEqual([]);
    }, 120000);

    it('no location but an event\'s own place names an event in its rule: a closed way is the only thing an event opens', () => {
        const items = gameStateEventsOf(rules, '1').map((e) => JSON.stringify(e.item));
        const places = gameStatePlaceNames(rules.regions['1']);
        const naming = Object.values(rules.regions['1']).flatMap((r) => r.locations ?? [])
            .filter((l) => !places.has(l.name) && items.some((i) => JSON.stringify(l.access_rule ?? null).includes(i)));
        expect(naming.map((l) => l.name)).toEqual([]);
    });
});

describe.each(WORLDS)('$name, every item held and no event broken', (world) => {
    it('to every region: the first event can be broken now, and without any one of them the way is closed', () => {
        const w = makeWorld(world);
        for (const n of w.places) w.sm.checkLocation(n, true, true);
        w.sm.computeReachableRegions();
        w.snapshot = structuredClone(w.sm.getSnapshot());
        const goals = w.bot._loopEventGoals();
        const holds = w.bot._ruleHoldsWith();
        const events = gameStateEventsOf(world.rules, '1');
        const regions = world.rules.regions['1'];
        /** What loops from the start reach with only `items` ever broken, asked rule by rule. */
        const opens = (items, to) => {
            const broken = new Set();
            for (;;) {
                const seen = new Set([w.start]);
                for (const r of seen) for (const x of regions[r].exits ?? []) if (regions[x.connected_region] && (!x.access_rule || holds(x.access_rule, broken))) seen.add(x.connected_region);
                if (seen.has(to)) return true;
                const more = events.filter((e) => items.has(e.item) && !broken.has(e.item) && seen.has(e.region) && (!e.rule || holds(e.rule, broken)));
                if (more.length === 0) return false;
                for (const e of more) broken.add(e.item);
            }
        };
        let several = 0;
        for (const to of Object.keys(regions)) {
            const needed = goals.eventsBefore(w.start, to);
            const items = new Set(needed.map((e) => e.item));
            if (needed.length === 0) { expect(opens(items, to) || !opens(new Set(events.map((e) => e.item)), to), to).toBe(true); continue; }
            several += needed.length > 1 ? 1 : 0;
            expect(opens(items, to), to).toBe(true);
            for (const e of needed) expect(opens(new Set([...items].filter((n) => n !== e.item)), to), `${to} without ${e.name}`).toBe(false);
            expect(findRoute(w.start, needed[0].region, w.exitsOf), to).not.toBeNull();
        }
        expect(several).toBeGreaterThan(0);
    }, 120000);
});

describe('with the costs Generate Costs makes', () => {
    const world = WORLDS[0];
    const plan = world && { rulesJson: world.rules, sphereLog: world.entries, playerId: '1' };
    const costs = world && generateLoopCosts({ ...plan, preparePlanner: openWaysFor(plan) });
    it.each(Object.values(MANA_STRATEGIES).filter((s) => s !== MANA_STRATEGIES.RANDOM))('%s: every location, the event loops paid for', async (strategy) => {
        const w = makeWorld(world, { costs, strategy });
        // a bound on a bot that grinds for ever; measured: 2,781 loops, and 3,043 since rules-l88-drill (the way to Level 25's chest has one part more)
        const status = await playOut(w, 4000);
        expect(w.leftOver(), status).toEqual([]);
        expect(w.loops.some(({ plan }) => plan.event)).toBe(true);
    }, 120000);
});

describe('the planner', () => {
    const has = (item_name) => ({ rule: 'Has', args: { item_name } });
    const event = (name, extra = {}) => ({ name, event_kind: 'game_state', item: { name }, event_id: `flag:${name}`,
        obstacle: { class: 'rope', x: 1, y: 2 }, access_rule: null, across: [], ...extra });
    // Hub -(R1)-> Mid -(R2)-> Far; R2's place is in Mid; `Lone` opens nothing
    const REGIONS = {
        Hub: { exits: [{ name: 'in', connected_region: 'Mid', access_rule: has('R1') }, { name: 'side', connected_region: 'Side' }],
            locations: [event('R1', { side: 'Hub' }), event('Lone', { side: 'Hub' })] },
        Side: { exits: [], locations: [{ name: 'Locked', access_rule: has('Key') }] },
        Mid: { exits: [{ name: 'on', connected_region: 'Far', access_rule: has('R2') }],
            locations: [event('R2', { side: 'Mid', access_rule: has('Sword') }), event('R1 again', { side: 'Mid', credit_of: 'R1' })] },
        Far: { exits: [], locations: [{ name: 'Chest', access_rule: null }] },
    };
    const goals = (held = [], checked = []) => loopEventGoals({ rules: { regions: { 1: REGIONS } }, playerId: '1', held, checked,
        ruleHolds: (rule, extra) => held.includes(rule.args.item_name) || extra.has(rule.args.item_name) });

    it('the first event on the way, in order; none for a way closed by a missing item, or once it is broken', () => {
        expect(goals(['Sword']).eventBefore('Hub', 'Far')?.name).toBe('R1');
        expect(goals(['Sword', 'R1'], ['R1']).eventBefore('Hub', 'Far')?.name).toBe('R2');
        expect(goals([]).eventBefore('Hub', 'Far')).toBeNull();
        expect(goals(['Sword', 'R1', 'R2'], ['R1', 'R2']).eventBefore('Hub', 'Far')).toBeNull();
    });
    it('an event checked already is never chosen, its item seen or not', () => {
        expect(goals(['Sword'], ['R1']).eventBefore('Hub', 'Far')).toBeNull();
    });
    it('to open any location: the event that does, through further events; none where only an item helps', () => {
        expect(goals(['Sword']).eventOpeningAny('Hub', ['Chest', 'Locked'])?.name).toBe('R1');
        expect(goals(['Sword']).eventOpeningAny('Hub', ['Locked'])).toBeNull();
        expect(goals([]).eventOpeningAny('Hub', ['Chest', 'Locked'])).toBeNull();
    });
    it('an obstacle that a hop would credit by crossing it is broken at its own place all the same', () => {
        const regions = { A: { exits: [{ name: 'over', connected_region: 'B', access_rule: has('Sword') }],
            locations: [event('Rock', { side: 'A', across: ['B'], access_rule: has('Sword') })] },
        B: { exits: [{ name: 'gate', connected_region: 'C', access_rule: has('Rock') }], locations: [] }, C: { exits: [], locations: [] } };
        const g = loopEventGoals({ rules: { regions: { 1: regions } }, playerId: '1', held: ['Sword'],
            ruleHolds: (rule, extra) => rule.args.item_name === 'Sword' || extra.has(rule.args.item_name) });
        expect(g.eventBefore('A', 'C')?.name).toBe('Rock');
    });
    it('a world without such events has no goals', () => {
        expect(loopEventGoals({ rules: { regions: { 1: { A: { locations: [{ name: 'x' }] } } } }, playerId: '1', held: [], ruleHolds: () => true })).toBeNull();
    });
    it('sixty events that open nothing are answered for in a few rule evaluations, and the same state gives the same event', () => {
        const regions = { A: { exits: [{ name: 'x', connected_region: 'Z', access_rule: has('Never') }],
            locations: Array.from({ length: 60 }, (_, i) => event(`E${i}`, { side: 'A' })) }, Z: {} };
        let asked = 0;
        const g = loopEventGoals({ rules: { regions: { 1: regions } }, playerId: '1', held: [], ruleHolds: (r, extra) => { asked += 1; return extra.has(r.args.item_name); } });
        expect([g.eventBefore('A', 'Z'), asked]).toEqual([null, 1]);
        const either = { Hub: { exits: [{ name: 'x', connected_region: 'Z', access_rule: { rule: 'Or', children: [has('B'), has('A')] } }] }, Z: {} };
        const pick = (names) => loopEventGoals({ rules: { regions: { 1: { ...either, Hub: { ...either.Hub, locations: names.map((n) => event(n, { side: 'Hub' })) } } } },
            playerId: '1', held: [], ruleHolds: (r, extra) => r.children.some((c) => extra.has(c.args.item_name)) }).eventBefore('Hub', 'Z').name;
        expect([pick(['A', 'B']), pick(['B', 'A'])]).toEqual(['A', 'A']);
    });
    it('an event is broken at its own place, also where a credit for it is as near', () => {
        const regions = { Hub: { exits: [{ name: 'x', connected_region: 'Z', access_rule: has('E') }, { name: 's', connected_region: 'Side' }],
            locations: [event('A credit', { item: { name: 'E' }, credit_of: 'E', side: 'Hub' })] },
            Side: { exits: [], locations: [event('E', { side: 'Side' })] }, Z: {} };
        const g = loopEventGoals({ rules: { regions: { 1: regions } }, playerId: '1', held: [], ruleHolds: (r, extra) => extra.has(r.args.item_name) });
        expect(g.eventsBefore('Hub', 'Z').map((e) => [e.name, e.region])).toEqual([['E', 'Side']]);
    });
    it('past a one-way drop: separate loops get there, where one walk cannot come back for the second event', () => {
        // Top drops to Pit (no way back) and to Ledge (no way back); each holds one of the two events the door asks for
        const regions = {
            Top: { exits: [{ name: 'a', connected_region: 'Pit' }, { name: 'b', connected_region: 'Ledge' },
                { name: 'door', connected_region: 'End', access_rule: { rule: 'And', children: [has('P'), has('L')] } }], locations: [] },
            Pit: { exits: [], locations: [event('P', { side: 'Pit' })] }, Ledge: { exits: [], locations: [event('L', { side: 'Ledge' })] },
            End: { exits: [], locations: [] },
        };
        const rules = { regions: { 1: regions } };
        const ruleHolds = (r, extra) => r.children.every((c) => extra.has(c.args.item_name));
        expect(planEventRoute({ from: 'Top', to: 'End', regions, events: gameStateEventsOf(rules, '1'), ruleHolds, credit: false })).toBeNull();
        expect(loopEventGoals({ rules, playerId: '1', held: [], ruleHolds }).eventsBefore('Top', 'End').map((e) => e.name)).toEqual(['L', 'P']);
    });

    const view = (rest = {}) => ({ startRegion: 'Hub', target: { locationName: 'Chest', regionName: 'Far' }, exitsOf: () => [],
        isExitDiscovered: () => true, isLocationDiscovered: () => true, costOfPath: (path) => 10 * path.length, maxMana: 100, ...rest });
    const R1 = { name: 'R1', region: 'Hub', eventId: 'flag:R1', obstacle: { class: 'rope', x: 1, y: 2 } };
    it('asked only with no route; without an answer today\'s wait and today\'s end stay', () => {
        const eventBefore = vi.fn(() => R1);
        const open = planNextLoop(view({ exitsOf: () => [{ name: 'x', to: 'Far' }], eventBefore }));
        expect([open.location, open.event, eventBefore.mock.calls.length]).toEqual(['Chest', undefined, 0]);
        expect(planNextLoop(view({ eventBefore })).event).toBe('R1');
        expect(planNextLoop(view({ eventBefore: () => null }))).toEqual(planNextLoop(view()));
        expect(planNextLoop(view({ target: null, openingEvent: () => R1 })).event).toBe('R1');
        expect(planNextLoop(view({ target: null, openingEvent: () => null }))).toEqual({ kind: 'done' });
    });
    it('any reachable location: a goal reachable now is taken before an event that would open others', () => {
        const target = nearestReachable({ startRegion: 'Hub', locations: [{ name: 'Goal', region: 'Hub' }], exitsOf: () => [], isGoal: (n) => n === 'Goal' });
        const openingEvent = vi.fn(() => R1);
        expect([planNextLoop(view({ target, openingEvent })).location, openingEvent.mock.calls.length]).toEqual(['Goal', 0]);
    });
    it('an undiscovered event is explored for first, and no text names it or the target', () => {
        const plan = planNextLoop(view({ eventBefore: () => R1, isLocationDiscovered: () => false }));
        expect([plan.kind, plan.event, plan.reason]).toEqual(['explore', undefined, 'explore Hub']);
        for (const p of [view({ eventBefore: () => R1 }), view({ eventBefore: () => R1, costOfPath: (path) => 1000 * path.length, hasHidden: () => false })]) {
            expect(planNextLoop(p).reason).not.toMatch(/Chest|Far/);
        }
    });
});

describe('the end of an event loop', () => {
    /** The runner parked on an event's place: the game has not broken it yet. */
    function parked({ checked = [] } = {}) {
        const handlers = new Map();
        const g = { checked, loops: 0, stops: 0 };
        const event = { name: 'R1', region: 'Hub', eventId: 'flag:R1', obstacle: null };
        const runner = new LoopModeRunner({
            getLoopState: () => ({ costDataManager: { isLoaded: () => true }, _calculateActionCost: () => 1,
                stopProcessing: () => { g.stops += 1; }, restartFromStart: () => { g.loops += 1; g.onRestart?.(); } }),
            getGameState: () => ({ isLoopModeActive: true, currentMana: 100, getMaxMana: () => 100, setPath() {} }),
            getStartRegion: () => 'Hub', nextTarget: () => ({ locationName: 'Chest', regionName: 'Far' }),
            eventBefore: () => (g.checked.includes('R1') ? null : event),
            exitsOf: () => [], locationsOf: () => [], isLocationCheckable: () => true, isDiscoveryActive: () => false,
            isSubstrateRegion: () => false, getSnapshot: () => ({ checkedLocations: g.checked }),
            subscribe: (e, h) => { if (!handlers.has(e)) handlers.set(e, new Set()); handlers.get(e).add(h); return () => handlers.get(e).delete(h); },
        });
        g.emit = (e, d = {}) => { for (const h of [...(handlers.get(e) ?? [])]) h(d); };
        g.listeners = () => [...handlers.values()].reduce((n, s) => n + s.size, 0);
        return { g, runner };
    }

    it('the snapshot that holds the place checked ends it; one that does not, does not', async () => {
        const { g, runner } = parked();
        runner.start();
        g.emit('stateManager:snapshotUpdated');
        await vi.advanceTimersByTimeAsync(5000);
        expect([g.loops, g.stops]).toEqual([1, 0]);
        g.checked = ['R1'];
        g.emit('stateManager:snapshotUpdated');
        expect([g.stops, g.listeners()]).toEqual([1, 0]);
        await vi.advanceTimersByTimeAsync(1);
        expect(runner.getLastPlan().kind).toBe('unreachable'); // planned again
        runner.stop();
    });
    it('a snapshot that came between the plan and the listening ends it too', async () => {
        const { g, runner } = parked();
        g.onRestart = () => { g.checked = ['R1']; };
        runner.start();
        expect([g.loops, g.stops, g.listeners()]).toEqual([1, 1, 0]);
        runner.stop();
    });
    it('Stop while it waits: nothing listens any more, and a late snapshot begins no loop', async () => {
        const { g, runner } = parked();
        runner.start();
        runner.stop();
        g.checked = ['R1'];
        g.emit('stateManager:snapshotUpdated');
        await vi.advanceTimersByTimeAsync(3000);
        expect([g.loops, g.listeners()]).toEqual([1, 0]);
    });
    it('out of mana first: the event is tried again', async () => {
        const { g, runner } = parked();
        runner.start();
        g.emit('loopState:loopReset');
        await vi.advanceTimersByTimeAsync(1);
        expect([g.loops, runner.getLastPlan().event]).toEqual([2, 'R1']);
        runner.stop();
    });
});
