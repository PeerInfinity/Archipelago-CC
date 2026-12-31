/**
 * ⛓ DISCOVERY target source (slice bot-discovery-mode) — the Playback Bot plays a world from ONLY what it has
 * found. Headless whole runs on the committed Adventure seed 1 in direct play (no browser): the world holds the
 * placements (testkit/adventureWorld.js), a fake discovery state reveals a region with its contents when the player
 * enters it (the discovery module's walk-to-reveal settings), and every spoiler source is POISONED: the sphere log,
 * the PathFinder, the rules.json payload and every location's `item` throw when read.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadAdventureRules, makePlainWorld } from './testkit/adventureWorld.js';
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
    queryAll(pred, out = []) { for (const c of this.children) { if (pred(c)) out.push(c); c.queryAll?.(pred, out); } return out; }
}
beforeEach(() => { globalThis.document = { createElement: (t) => new El(t) }; try { localStorage?.clear?.(); } catch { /* none */ } });
afterEach(() => { delete globalThis.document; });

const { PlaybackBotUI, TARGET_SOURCES } = await import('./playbackBotUI.js');
const { DiscoveryState } = await import('../discovery/state.js');

/** The discovery module's state under walk-to-reveal (onEnter + auto-discover locations and exits). */
function makeDiscovery(world, { autoLocations = true, autoExits = true, start = 'Menu' } = {}) {
    const regions = new Set();
    const locations = new Set();
    const exits = new Map();
    const exitSet = (r) => { if (!exits.has(r)) exits.set(r, new Set()); return exits.get(r); };
    const reveal = (r, { locs, exs }) => {
        regions.add(r);
        const region = world.staticData.regions.get(r);
        if (locs) for (const l of region.locations) locations.add(l.name);
        if (exs) for (const e of region.exits) exitSet(r).add(e.name);
    };
    reveal(start, { locs: true, exs: true });     // state.initialize: a start region is fully explored
    return {
        isRegionDiscovered: (r) => regions.has(r),
        isLocationDiscovered: (n) => locations.has(n),
        isExitDiscovered: (r, e) => exits.get(r)?.has(e) === true,
        /** gameState:regionChanged → handlePlayerRegionChanged */
        entered(r, fromRegion, exitName) {
            if (fromRegion && exitName) exitSet(fromRegion).add(exitName);
            const wasNew = !regions.has(r);
            regions.add(r);
            if (wasNew) reveal(r, { locs: autoLocations, exs: autoExits });
        },
        counts: () => ({ regions: regions.size, locations: locations.size }),
    };
}

/** A tripwire: any call or property read throws, and is counted. */
function poisoned(label, reads) {
    return new Proxy(function poisonedFn() {}, {
        get(_t, key) { reads.push(`${label}.${String(key)}`); throw new Error(`POISON: ${label}.${String(key)} was read`); },
        apply() { reads.push(`${label}()`); throw new Error(`POISON: ${label}() was called`); },
    });
}

function makeRun({ autoLocations = true, autoExits = true, active = true, poison = true } = {}) {
    const world = makePlainWorld(loadAdventureRules(), { poisonItems: poison });
    const discovery = makeDiscovery(world, { autoLocations, autoExits });
    const spoilerReads = [];
    const rulesJson = new Proxy({}, {
        get(_t, key) {
            if (key === 'preset_sidecars') return {};    // substrate per region (none here): not a placement
            spoilerReads.push(`rulesJson.${String(key)}`);
            throw new Error(`POISON: rulesJson.${String(key)} was read`);
        },
    });
    let bot;
    const publish = (eventName, payload) => {
        let landed = false;
        if (eventName === 'user:locationCheck') landed = world.check(payload.locationName, payload.regionName);
        if (eventName === 'user:regionMove') {
            landed = world.move(payload.sourceRegion, payload.exitName, payload.targetRegion);
            if (landed) discovery.entered(payload.targetRegion, payload.sourceRegion, payload.exitName);
        }
        world.published.push({ eventName, name: payload.locationName ?? payload.exitName, landed });
        if (eventName === 'user:locationCheck') bot.onLocationCheck(payload);
        if (eventName === 'user:regionMove') bot.onRegionMove(payload);
    };
    const settings = { active };
    // Armed once the discovery source is chosen: before that the bot mounts under the default `sphere` source,
    // whose idle line reads the sphere log (that read is the sphere source's, not this one's).
    let armed = false;
    const sphereTrap = poisoned('getSphereData', spoilerReads);
    bot = new PlaybackBotUI({
        getSphereData: () => (poison && armed ? sphereTrap() : []),
        getStaticData: () => world.staticData,
        getRulesJson: () => rulesJson,
        getActiveController: () => null,
        pathFinder: poison ? poisoned('pathFinder', spoilerReads) : null,
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => world.snapshot() },
        publish,
        getCurrentRegion: () => world.here,
        isLoopModeActive: () => false,
        discovery: {
            isActive: () => settings.active,
            state: () => discovery,
            ruleHolds: (rule) => world.ruleHolds(rule),
            contentSettings: () => ({ autoDiscoverLocations: autoLocations, autoDiscoverExits: autoExits }),
        },
    });
    bot.setTargetSource(TARGET_SOURCES.discovery);
    armed = true;
    return { bot, world, discovery, spoilerReads, settings };
}

/** The logic's own answer: from the start inventory, everything reachable, grown as the checked items arrive. */
function logicFixedPoint() {
    const probe = makePlainWorld(loadAdventureRules());
    const checked = new Set();
    for (;;) {
        const seen = new Set(['Menu']);
        const q = ['Menu'];
        while (q.length) {
            const r = q.shift();
            for (const e of probe.staticData.regions.get(r).exits) {
                if (!seen.has(e.connected_region) && probe.ruleHolds(e.access_rule)) { seen.add(e.connected_region); q.push(e.connected_region); }
            }
        }
        let grew = false;
        for (const r of seen) {
            for (const l of probe.staticData.regions.get(r).locations) {
                if (checked.has(l.name) || !probe.ruleHolds(l.access_rule)) continue;
                checked.add(l.name);
                const item = probe.placements.get(l.name);
                if (item) probe.items[item] = (probe.items[item] ?? 0) + 1;
                grew = true;
            }
        }
        if (!grew) return { checked, regions: seen };
    }
}

async function runToStop(bot) {
    await bot.instant();
    await vi.waitFor(() => expect(bot.getStatus()).toMatch(/^(finished|error|blocked|stopped)/), { timeout: 10000 });
}

describe('discovery source — a whole Adventure run from what the bot has found (headless)', () => {
    it('checks every location the logic lets it reach, with ZERO spoiler reads', async () => {
        const { bot, world, spoilerReads, discovery } = makeRun();
        // Instrument the view: which discovered exits were SKIPPED (rule not held) at some plan.
        const skipped = new Set();
        const origView = bot._discoveryView.bind(bot);
        bot._discoveryView = () => {
            const v = origView();
            for (const [r] of world.staticData.regions) {
                for (const e of v.exitsOf(r)) if (e.discovered && !e.accessible) skipped.add(`${r}/${e.name}`);
            }
            return v;
        };
        await runToStop(bot);
        const want = logicFixedPoint();
        expect(spoilerReads).toEqual([]);
        expect(bot.getStatus()).toMatch(/^finished — nothing reachable left in the discovered area: \d+ locations checked, \d+ regions found$/);
        expect(new Set(world.checked)).toEqual(want.checked);
        expect(discovery.counts().regions).toBe(want.regions.size);
        expect(world.published.every((p) => p.landed)).toBe(true);
        // An item found mid-run opened an exit the bot had skipped (the planner's GO, edit 2).
        const taken = bot.getTakenExits().map(([r, e]) => `${r}/${e}`);
        const opened = [...skipped].filter((k) => taken.includes(k));
        expect(opened.length).toBeGreaterThan(0);
        // The goal sequence, printed for the packet and the report.
        const goals = bot.getDiscoveryGoals();
        console.log(`[discovery-run] ${world.checked.length} checks, ${discovery.counts().regions} regions, `
            + `${goals.length} goals, ${world.published.length} actions; opened after skip: ${opened.join(', ')}`);
        console.log(goals.map((g, i) => `${i + 1}. ${g.kind === 'location' ? `check "${g.location}" (${g.region})`
            : g.kind === 'exit' ? `exit "${g.exit}" (${g.region}) → ${g.toKnown ? 'known' : '???'}` : `stop ${g.checked}/${g.regionsFound}`}`).join('\n'));
        expect(goals[goals.length - 1].kind).toBe('stop');
    });

    it('is deterministic: the same world twice gives the same goals', async () => {
        const a = makeRun();
        await runToStop(a.bot);
        const b = makeRun();
        await runToStop(b.bot);
        expect(b.bot.getDiscoveryGoals()).toEqual(a.bot.getDiscoveryGoals());
        expect(b.world.published).toEqual(a.world.published);
    });

    it("the first goal is the start region's only exit (destination ???), its plan the hop list", async () => {
        const { bot } = makeRun();
        await bot.step();
        expect(bot.getDiscoveryGoals()[0]).toEqual({ kind: 'exit', region: 'Menu', exit: 'GameStart', toKnown: false });
        expect(bot.getDiscoveryPlan().hops).toEqual([{ from: 'Menu', to: null, exit: 'GameStart' }]);
    });

    it('discovery mode OFF: Play refuses by name and publishes nothing (no fallback to the sphere log)', async () => {
        const { bot, world, spoilerReads } = makeRun({ active: false });
        await bot.play();
        expect(bot.getStatus()).toMatch(/^discovery mode is off/);
        expect(world.published).toEqual([]);
        expect(spoilerReads).toEqual([]);
    });

    it('auto-discover locations OFF: entering reveals no locations, the stop and the panel line say which setting', async () => {
        const { bot, world } = makeRun({ autoLocations: false });
        await runToStop(bot);
        expect(world.checked).toEqual([]);
        expect(bot.getStatus()).toMatch(/turn on the Discovery settings "Auto-discover locations"/);
        const hint = bot.getElement().queryAll((el) => el.className === 'playback-bot-discovery-hint')[0];
        expect(hint.textContent).toMatch(/^Discovery: entering a region does not reveal its locations/);
    });

    it('⚖ the ☑ Instant box survives ⏯ Step and ▶ Play under the discovery source (only the box turns it off)', async () => {
        const { bot } = makeRun();
        bot.setInstant(true);
        await bot.step();
        expect(bot.isInstant()).toBe(true);
        bot.stop();
        await bot.play();
        expect(bot.isInstant()).toBe(true);
        bot.stop();
    });

    it('a reset clears the taken exits (a new run)', async () => {
        const { bot } = makeRun();
        await runToStop(bot);
        expect(bot.getTakenExits().length).toBeGreaterThan(0);
        bot.reset();
        expect(bot.getTakenExits()).toEqual([]);
        expect(bot.getDiscoveryGoals()).toEqual([]);
    });
});

it('what the bot sees of a level known as a whole: the names, and which part nobody has found; it counts the parts found only', () => {
    const regions = new Map([['L1', { exits: [{ name: 'in', connected_region: 'L2' }, { name: 'door', connected_region: 'X' }] }], ['L2', { exits: [] }], ['X', { exits: [] }]]);
    const parts = ['L1', 'L2'], known = new DiscoveryState();
    known.setEventBus?.({ publish: () => {} });
    known.eventBus ??= { publish: () => {} };
    known.setLevels({ groups: new Map([['L', parts]]), keyOf: (r) => (parts.includes(r) ? 'L' : r), partsOf: () => parts }, Object.fromEntries(regions));
    const bot = { _discovery: { state: () => known, ruleHolds: () => true }, _getStaticData: () => ({ regions }), _checkedSoFar: new Set(), _takenExits: new Map(), _currentRegion: 'L1',
        _foundWaysBack: () => new Map(), _discoveryHint: () => null };
    const seen = () => { const v = PlaybackBotUI.prototype._discoveryView.call(bot); return [v.exitsOf('L1').map((e) => [e.name, e.to, e.byLevel]), v.regionsFound]; };
    known.discoverRegion('L1');
    known.discoverExit('L1', 'door');
    expect(seen()).toEqual([[['in', 'L2', true], ['door', null, false]], 1]);
    known.discoverRegion('L2'); // the player gets there
    expect(seen()).toEqual([[['in', 'L2', false], ['door', null, false]], 2]);
});
