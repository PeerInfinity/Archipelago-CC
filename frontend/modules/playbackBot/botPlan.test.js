/**
 * ⛓ BOT PLAN (slice bot-plan-path) — the Playback Bot's plan queue and its `playbackBot:planUpdated` payloads.
 * Pure helpers, then headless whole runs on the committed Adventure seed 1 in direct play (testkit/adventureWorld.js):
 * the plan shrinks hop by hop, is replaced on a replan, is cleared on finish / stop / reset / a source change, is
 * deterministic, and is DISPLAY ONLY (a run with the plan published acts byte-for-byte like one without).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadAdventureRules, loadAdventureSphereData, makePlainWorld, makeBfsPathFinder } from './testkit/adventureWorld.js';
import {
    PLAN_UPDATED_EVENT, planFromDiscoveryGoal, planFromRoute, shrinkPlan, emptyPlanPayload, samePlan,
} from './botPlan.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.classList = { add() {}, remove() {}, contains: () => false, toggle() {} }; this.style = {}; this.textContent = ''; this.disabled = false; this.value = ''; }
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
    insertBefore(c) { return this.appendChild(c); }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }
    addEventListener() {}
    removeEventListener() {}
    setAttribute() {}
    querySelector() { return null; }
}
beforeEach(() => { globalThis.document = { createElement: (t) => new El(t) }; try { localStorage?.clear?.(); } catch { /* none */ } });
afterEach(() => { delete globalThis.document; });

const { PlaybackBotUI, TARGET_SOURCES } = await import('./playbackBotUI.js');

describe('botPlan — pure helpers', () => {
    it('the event name', () => {
        expect(PLAN_UPDATED_EVENT).toBe('playbackBot:planUpdated');
    });

    it('a location goal: one regionMove per hop, then its locationCheck (Loop mode\'s entry shape)', () => {
        const plan = planFromDiscoveryGoal({
            kind: 'location', regionName: 'C', locationName: 'Chest', reason: 'r',
            hops: [{ from: 'A', to: 'B', exit: 'A>B' }, { from: 'B', to: 'A', exit: 'B>A' }, { from: 'A', to: 'B', exit: 'A>B2' }, { from: 'B', to: 'C', exit: 'B>C' }],
        }, 'A');
        expect(plan.goal).toEqual({ kind: 'location', region: 'C', location: 'Chest' });
        expect(plan.source).toBe('discovery');
        expect(plan.currentRegion).toBe('A');
        expect(plan.path.map((e) => [e.type, e.sourceRegion, e.destinationRegion ?? e.locationName, e.exitUsed, e.instanceNumber])).toEqual([
            ['regionMove', 'A', 'B', 'A>B', 1],
            ['regionMove', 'B', 'A', 'B>A', 1],
            ['regionMove', 'A', 'B', 'A>B2', 2],
            ['regionMove', 'B', 'C', 'B>C', 1],
            ['locationCheck', 'C', 'Chest', undefined, undefined],
        ]);
        expect(plan.path[4].goal).toBe(true);
    });

    it('an exit goal with an UNKNOWN destination: the last move is the goal, destination null, never named', () => {
        const plan = planFromDiscoveryGoal({
            kind: 'exit', regionName: 'B', exitName: 'Door', to: null, toKnown: false, reason: 'r',
            hops: [{ from: 'A', to: 'B', exit: 'A>B' }, { from: 'B', to: null, exit: 'Door' }],
        }, 'A');
        expect(plan.goal).toEqual({ kind: 'exit', region: 'B', exit: 'Door', to: null });
        expect(plan.path[1]).toEqual({
            type: 'regionMove', sourceRegion: 'B', destinationRegion: null, exitUsed: 'Door', instanceNumber: 1,
            destinationKnown: false, goal: true,
        });
    });

    it('a stop goal is no plan', () => {
        expect(planFromDiscoveryGoal({ kind: 'stop', reason: 'done' }, 'A')).toBeNull();
    });

    it('planFromRoute: the walk steps of a route, stopping before a RESTART or a break step', () => {
        const walk = planFromRoute({
            source: 'sphere', currentRegion: 'A', location: 'L', locationRegion: 'C',
            route: { steps: [{ region: 'A', exitUsed: null }, { region: 'B', exitUsed: 'A>B' }, { region: 'C', exitUsed: 'B>C' }] },
        });
        expect(walk.path.map((e) => e.type)).toEqual(['regionMove', 'regionMove', 'locationCheck']);
        const restart = planFromRoute({
            source: 'sphere', currentRegion: 'A', location: 'L', locationRegion: 'C',
            route: { steps: [{ region: 'A', exitUsed: null }, { region: 'Menu', exitUsed: null, restart: true }, { region: 'C', exitUsed: 'Start' }] },
        });
        expect(restart.path).toEqual([]);
        expect(restart.goal).toEqual({ kind: 'location', region: 'C', location: 'L' });
        const same = planFromRoute({ source: 'sphere', currentRegion: 'C', location: 'L', locationRegion: 'C', route: null });
        expect(same.path).toEqual([{ type: 'locationCheck', locationName: 'L', sourceRegion: 'C', goal: true }]);
    });

    it('shrinkPlan drops the head hop only when the landed move is it', () => {
        const plan = planFromDiscoveryGoal({
            kind: 'location', regionName: 'C', locationName: 'L', reason: '',
            hops: [{ from: 'A', to: 'B', exit: 'A>B' }, { from: 'B', to: 'C', exit: 'B>C' }],
        }, 'A');
        const after = shrinkPlan(plan, { sourceRegion: 'A', targetRegion: 'B', exitName: 'A>B' });
        expect(after.path).toEqual(plan.path.slice(1));
        expect(after.currentRegion).toBe('B');
        expect(shrinkPlan(plan, { sourceRegion: 'A', targetRegion: 'X', exitName: 'Other' })).toBe(plan);
        expect(shrinkPlan(plan, { targetRegion: 'B' }).path).toEqual(plan.path.slice(1));     // no exit reported
        expect(shrinkPlan(null, { targetRegion: 'B' })).toBeNull();
        const exitGoal = planFromDiscoveryGoal({
            kind: 'exit', regionName: 'A', exitName: 'Door', to: null, toKnown: false, reason: '', hops: [{ from: 'A', to: null, exit: 'Door' }],
        }, 'A');
        expect(shrinkPlan(exitGoal, { sourceRegion: 'A', targetRegion: 'Q', exitName: 'Door' })).toBeNull();   // the goal landed
    });

    it('the empty payload and the change test', () => {
        expect(emptyPlanPayload('discovery', 'A')).toEqual({ source: 'discovery', currentRegion: 'A', reason: '', goal: null, path: [] });
        expect(samePlan({ a: 1 }, { a: 1 })).toBe(true);
        expect(samePlan(null, undefined)).toBe(true);
        expect(samePlan({ a: 1 }, { a: 2 })).toBe(false);
    });
});

/** The discovery module's state under walk-to-reveal (as discoverySource.test.js). */
function makeDiscovery(world) {
    const regions = new Set();
    const locations = new Set();
    const exits = new Map();
    const exitSet = (r) => { if (!exits.has(r)) exits.set(r, new Set()); return exits.get(r); };
    const reveal = (r) => {
        regions.add(r);
        const region = world.staticData.regions.get(r);
        for (const l of region.locations) locations.add(l.name);
        for (const e of region.exits) exitSet(r).add(e.name);
    };
    reveal('Menu');
    return {
        isRegionDiscovered: (r) => regions.has(r),
        isLocationDiscovered: (n) => locations.has(n),
        isExitDiscovered: (r, e) => exits.get(r)?.has(e) === true,
        entered(r, fromRegion, exitName) {
            if (fromRegion && exitName) exitSet(fromRegion).add(exitName);
            if (!regions.has(r)) reveal(r);
        },
    };
}

function makeRun({ source = 'discovery', withPlan = true } = {}) {
    const world = makePlainWorld(loadAdventureRules());
    const discovery = makeDiscovery(world);
    const sphereData = loadAdventureSphereData();
    const plans = [];
    const actions = [];
    let bot;
    const publish = (eventName, payload) => {
        let landed = false;
        if (eventName === 'user:locationCheck') landed = world.check(payload.locationName, payload.regionName);
        if (eventName === 'user:regionMove') {
            landed = world.move(payload.sourceRegion, payload.exitName, payload.targetRegion);
            if (landed) discovery.entered(payload.targetRegion, payload.sourceRegion, payload.exitName);
        }
        world.published.push({ eventName, payload: { ...payload }, landed });
        actions.push({ eventName, payload: { ...payload }, landed });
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
        discovery: {
            isActive: () => true,
            state: () => discovery,
            ruleHolds: (rule) => world.ruleHolds(rule),
            contentSettings: () => ({ autoDiscoverLocations: true, autoDiscoverExits: true }),
        },
        publishPlan: withPlan ? (p) => { plans.push(JSON.parse(JSON.stringify(p))); actions.push({ plan: p.goal ? p.path.length : null }); } : null,
    });
    if (source !== 'sphere') bot.setTargetSource(source);
    return { bot, world, plans, actions };
}

async function runToStop(bot) {
    await bot.instant();
    await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^(finished|error|blocked|stopped)/), { timeout: 10000 });
}

/** Every published payload has the documented shape. */
function expectWellFormed(p) {
    expect(Object.keys(p).sort()).toEqual(['currentRegion', 'goal', 'path', 'reason', 'source']);
    if (!p.goal) { expect(p.path).toEqual([]); return; }
    for (const e of p.path) {
        if (e.type === 'regionMove') {
            expect(typeof e.sourceRegion).toBe('string');
            expect(typeof e.exitUsed).toBe('string');
            expect(Number.isInteger(e.instanceNumber)).toBe(true);
            if (e.destinationRegion === null) expect(e.destinationKnown).toBe(false);
        } else {
            expect(e.type).toBe('locationCheck');
            expect(e.goal).toBe(true);
        }
    }
}

describe('the Playback Bot holds its plan — discovery source on Adventure (headless)', () => {
    it('the first plan is Menu\'s only exit to ???; the plan shrinks hop by hop, is replaced on replan, cleared at the end', async () => {
        const { bot, plans } = makeRun();
        await runToStop(bot);
        expect(plans.length).toBeGreaterThan(5);
        plans.forEach(expectWellFormed);
        expect(plans[0]).toEqual({
            source: 'discovery', currentRegion: 'Menu', reason: plans[0].reason,
            goal: { kind: 'exit', region: 'Menu', exit: 'GameStart', to: null },
            path: [{ type: 'regionMove', sourceRegion: 'Menu', destinationRegion: null, exitUsed: 'GameStart', instanceNumber: 1, destinationKnown: false, goal: true }],
        });
        // SHRINK: some multi-hop plan is followed by itself minus its head, in the region the head led to.
        const shrinks = plans.slice(1).filter((q, i) => {
            const p = plans[i];
            return p.goal && q.goal && p.path.length >= 2 && p.path[0].type === 'regionMove'
                && JSON.stringify(q.path) === JSON.stringify(p.path.slice(1)) && q.currentRegion === p.path[0].destinationRegion;
        });
        expect(shrinks.length).toBeGreaterThan(0);
        // REPLACED: goals change over the run.
        const goals = new Set(plans.filter((p) => p.goal).map((p) => JSON.stringify(p.goal)));
        expect(goals.size).toBeGreaterThan(3);
        // No two consecutive payloads are equal (published only on a change).
        for (let i = 1; i < plans.length; i += 1) expect(samePlan(plans[i], plans[i - 1])).toBe(false);
        // CLEARED: the run finished — the last payload is the empty one, and the getter says null.
        expect(plans[plans.length - 1].goal).toBeNull();
        expect(bot.getPlan()).toBeNull();
        console.log(`[bot-plan] discovery run: ${plans.length} plan events, ${shrinks.length} shrinks, ${goals.size} goals`);
    });

    it('getPlan is a read-only copy of the plan the bot holds', async () => {
        const { bot, plans } = makeRun();
        await bot.step();
        const got = bot.getPlan();
        expect(got).toEqual(plans[plans.length - 1]);
        got.path.length = 0;
        expect(bot.getPlan().path.length).toBe(1);
    });

    it('stop clears the plan; so do reset and a source change', async () => {
        const a = makeRun();
        await a.bot.step();
        expect(a.bot.getPlan()).not.toBeNull();
        a.bot.stop();
        expect(a.bot.getPlan()).toBeNull();
        expect(a.plans[a.plans.length - 1]).toEqual({ source: 'discovery', currentRegion: 'Menu', reason: '', goal: null, path: [] });

        const b = makeRun();
        await b.bot.step();
        b.bot.reset();                                   // the panel resets the bot on a new world (rawJsonDataLoaded)
        expect(b.bot.getPlan()).toBeNull();
        expect(b.plans[b.plans.length - 1].goal).toBeNull();

        const c = makeRun();
        await c.bot.step();
        c.bot.setTargetSource(TARGET_SOURCES.sphere);
        expect(c.bot.getPlan()).toBeNull();
        expect(c.plans[c.plans.length - 1].goal).toBeNull();
    });

    it('is deterministic: the same world twice gives the same plan events', async () => {
        const a = makeRun();
        await runToStop(a.bot);
        const b = makeRun();
        await runToStop(b.bot);
        expect(b.plans).toEqual(a.plans);
    });

    it('is display only: with or without a plan sink, the bot publishes the same actions', async () => {
        const on = makeRun();
        await runToStop(on.bot);
        const off = makeRun({ withPlan: false });
        await runToStop(off.bot);
        expect(on.world.published).toEqual(off.world.published);
        expect(on.bot.getDiscoveryGoals()).toEqual(off.bot.getDiscoveryGoals());
        expect(on.bot.getStatus()).toBe(off.bot.getStatus());
    });
});

describe('the Playback Bot holds its plan — sphere source on Adventure (display-only route)', () => {
    it('publishes the route the walk already chose, ending in its location check; actions byte-identical', async () => {
        const on = makeRun({ source: 'sphere' });
        await runToStop(on.bot);
        const off = makeRun({ source: 'sphere', withPlan: false });
        await runToStop(off.bot);
        expect(on.world.published).toEqual(off.world.published);
        expect(on.bot.getStatus()).toBe(off.bot.getStatus());
        expect(on.bot.getStatus()).toMatch(/^finished/);
        on.plans.forEach(expectWellFormed);
        const withGoal = on.plans.filter((p) => p.goal);
        expect(withGoal.length).toBeGreaterThan(0);
        for (const p of withGoal) {
            expect(p.source).toBe('sphere');
            const last = p.path[p.path.length - 1];
            expect(last).toMatchObject({ type: 'locationCheck', locationName: p.goal.location, sourceRegion: p.goal.region });
        }
        // Each plan's first hop is the exit the walk then took: the plan is the walk's own route.
        const moves = on.world.published.filter((a) => a.eventName === 'user:regionMove').map((a) => a.payload.exitName);
        const firstHops = withGoal.filter((p) => p.path[0].type === 'regionMove').map((p) => p.path[0].exitUsed);
        for (const exit of firstHops) expect(moves).toContain(exit);
        expect(on.plans[on.plans.length - 1].goal).toBeNull();
    });
});
