/**
 * ⛓⛓ LOOP-MODE RESTART ON SEEDLING (⚖ the user, 2026-10-06: *"Loop mode has its own restart mechanic, which returns
 * to the start region and also resets mana."* / *"The start region should always be menu, not a Seedling region. But
 * we can go ahead and set up code to handle the case where it is a Seedling region, if that would be cheap and safe
 * to implement."*).
 *
 * The event `loopState:loopReset` moves nobody: Loops has sent the player to the loop start before it (`moved: true`). WHAT THESE ROWS PIN:
 *   - THE HYPOTHESIS CASE (declared start = `Menu`, every committed preset): the glue's fallback DECLINES, loops' own
 *     move is the start arrival (ONE teleport, to `seedlingStartSpawn`), and the queue's first hop (`Menu` → the start
 *     region) sends a second one only when the player has left that spot;
 *   - THE FALLBACK (declared start = a Seedling room — no committed preset has one, so the fixture is built here from
 *     the playthrough): in loop mode the reset moves the player into the start with the reset's shape (`fromReset`,
 *     `updatePath: false`, `restart: true`), procgenPlayer marks that load `startHop`, and the binding's start-hop
 *     arrival teleports ONCE to `seedlingStartSpawn` (§5.25's path, not a second one);
 *   - declined BY NAME: loop mode off, a new-rules reset, the player outside our regions, a queue whose first move
 *     enters the start room itself (no double teleport). Mana is never touched here.
 *
 * The live measurement (both runtimes) is `scripts/procgen/probe-seedling-loop-restart.mjs`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ARRIVAL_ECHO_TIMEOUT_MS, PLAYER_LANDING_OFFSET, seedlingStartSpawn } from './seedlingRegionBinding.js';
import { SeedlingRegionGlue, LOOP_RESET_EVENT, LOOP_RESET_MOVE_SOURCE } from './seedlingRegionGlue.js';
import { returnSpawnTable } from './seedlingReturnSpawns.js';
import { mapDocumentPath } from './mapDocumentPath.js';
import { substrateRegistryEntry as seedlingEntry, FLASH_SEEDLING_LOAD_REGION_EVENT, FLASH_SEEDLING_SUBSTRATE_ID } from './flashSeedlingLibrary.js';
import { FLASH_SEEDLING_GEN_SUBSTRATE_ID } from './flashSeedlingGenLibrary.js';
import { register, initialize, _testOnly_resetModuleState } from '../procgenPlayer/index.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { LoopState } from '../loops/loopState.js';
import { GameState } from '../gameState/state.js';

const FRONTEND = fileURLToPath(new URL('../../', import.meta.url));
const PLAYTHROUGH = JSON.parse(readFileSync(`${FRONTEND}presets/seedling_playthrough/AP_1/AP_1_rules.json`, 'utf8'));
const START = 'level_0__r7c6';
const AWAY = 'level_94__r2c16';

describe('the glue — handleLoopReset decides (stubbed procgen + loop)', () => {
    function harness({ loopMode = true, startRegions = ['s'], here = 'r', queue = [], substrates = {} } = {}) {
        const subs = new Map();
        const eventBus = { subscribe: (n, fn) => { subs.set(n, fn); return () => subs.delete(n); }, publish: () => {} };
        const published = [];
        const stops = [];
        const regionSub = { s: FLASH_SEEDLING_SUBSTRATE_ID, r: FLASH_SEEDLING_SUBSTRATE_ID, m: 'maze', ...substrates };
        const glue = new SeedlingRegionGlue({
            eventBus,
            getDispatcher: () => ({ publish: (name, data, opts) => published.push({ name, data, opts }) }),
            loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT,
            getProcgen: () => ({ getRegionInfo: (x) => (regionSub[x] ? { substrate: regionSub[x] } : null) }),
            stopBotWalks: () => { stops.push('stop'); return 1; },
            getLoop: () => ({
                isLoopModeActive: () => loopMode,
                getCurrentRegion: () => here,
                getStartRegions: () => startRegions,
                getActionQueue: () => queue,
            }),
        });
        glue.start();
        return { glue, published, stops, reset: (p = { mana: { current: 100, max: 100 } }) => subs.get(LOOP_RESET_EVENT)(p),
            subscribed: () => subs.has(LOOP_RESET_EVENT) };
    }

    it('subscribes loopState:loopReset at start(); a Seedling start in loop mode moves the player there with the reset\'s shape', () => {
        const h = harness({ queue: [{ type: 'regionMove', sourceRegion: 's', destinationRegion: 'r' }] });
        expect(h.subscribed()).toBe(true);
        h.reset();
        expect(h.published).toEqual([{
            name: 'user:regionMove',
            data: { sourceRegion: 'r', targetRegion: 's', exitName: null, fromReset: true, updatePath: false, restart: true,
                source: LOOP_RESET_MOVE_SOURCE },
            opts: { initialTarget: 'bottom' },
        }]);
        expect(h.glue.lastLoopReset).toMatchObject({ taken: true, why: null, start: 's', here: 'r', stoppedWalks: 1 });
        expect(h.glue.stats.loopResets).toBe(1);
        expect(h.stops).toEqual(['stop']);
    });

    it('⛓ RESTART HOLD — the stopped engines are told to EXPECT the hop\'s arrival after the stop and BEFORE the move queues it', () => {
        const h = harness({ queue: [{ type: 'regionMove', sourceRegion: 's', destinationRegion: 'r' }] });
        const order = [];
        h.glue.stopBotWalks = () => { order.push('stop'); return 1; };
        h.glue.expectBotArrivals = () => { order.push('expect'); return 1; };
        const publish = h.glue.getDispatcher().publish;
        h.glue.getDispatcher = () => ({ publish: (...a) => { order.push('move'); publish(...a); } });
        h.reset();
        expect(order).toEqual(['stop', 'expect', 'move']);
        expect(h.glue.lastLoopReset).toMatchObject({ taken: true, watching: 1 });
        // declined → nobody is told to expect anything
        const menu = harness({ startRegions: ['Menu'] });
        menu.glue.expectBotArrivals = () => { order.push('menu-expect'); return 1; };
        menu.reset();
        expect(order).not.toContain('menu-expect');
    });

    it('⛔ a loop whose move Loops has sent (`moved`): nothing published, nothing stopped, no complaint', () => {
        const h = harness({ queue: [{ type: 'regionMove', sourceRegion: 's', destinationRegion: 'r' }] });
        h.reset({ mana: { current: 100, max: 100 }, moved: true });
        expect([h.published, h.stops]).toEqual([[], []]);
        expect(h.glue.lastLoopReset).toMatchObject({ taken: false, why: null, moved: true });
    });

    it('the generated entry counts as ours too', () => {
        const h = harness({ substrates: { s: FLASH_SEEDLING_GEN_SUBSTRATE_ID, r: FLASH_SEEDLING_GEN_SUBSTRATE_ID } });
        h.reset();
        expect(h.published).toHaveLength(1);
    });

    it('⛔ a MENU start (the hypothesis case): nothing published, nothing stopped, and no complaint (why null)', () => {
        const h = harness({ startRegions: ['Menu'] });
        h.reset();
        expect(h.published).toEqual([]);
        expect(h.stops).toEqual([]);
        expect(h.glue.lastLoopReset).toMatchObject({ taken: false, why: null, start: 'Menu', substrate: null });
    });

    it('a MAZE start: not ours either', () => {
        const h = harness({ startRegions: ['m'] });
        h.reset();
        expect(h.published).toEqual([]);
        expect(h.glue.lastLoopReset).toMatchObject({ taken: false, why: null, substrate: 'maze' });
    });

    it('⛔ loop mode OFF: nothing published, said by name', () => {
        const h = harness({ loopMode: false });
        h.reset();
        expect(h.published).toEqual([]);
        expect(h.glue.lastLoopReset).toMatchObject({ taken: false, why: 'loop mode is off' });
    });

    it('a new-rules reset (paused: true): the load takes the start itself', () => {
        const h = harness();
        h.reset({ mana: { current: 100, max: 100 }, paused: true });
        expect(h.published).toEqual([]);
        expect(h.glue.lastLoopReset.why).toMatch(/new-rules reset/);
    });

    it('the player outside our regions (Menu, a maze room): not ours to move, said by name', () => {
        for (const here of ['Menu', 'm', null]) {
            const h = harness({ here });
            h.reset();
            expect(h.published).toEqual([]);
            expect(h.glue.lastLoopReset.why).toMatch(/not a Seedling region/);
        }
    });

    it('⛔ NO DOUBLE TELEPORT: the queue\'s first move enters the start room itself — declined', () => {
        const h = harness({ queue: [{ type: 'regionMove', sourceRegion: 'r', destinationRegion: 's' }] });
        h.reset();
        expect(h.published).toEqual([]);
        expect(h.glue.lastLoopReset.why).toMatch(/first move enters "s" itself/);
        expect(h.stops).toEqual([]);
    });

    it('the player already in the start room is still put back at its spawn (the game may have walked inside it)', () => {
        const h = harness({ here: 's', queue: [{ type: 'locationCheck', sourceRegion: 's' }] });
        h.reset();
        expect(h.published.map((p) => [p.data.sourceRegion, p.data.targetRegion])).toEqual([['s', 's']]);
    });
});

/**
 * END TO END over the REAL procgenPlayer and the REAL binding: the playthrough's sidecars warehoused, the glue on the
 * same bus, the dispatcher handing `user:regionMove` to procgenPlayer's receiver, and the game's teleports counted.
 */
describe('end to end — procgenPlayer + glue + binding on the playthrough\'s rooms', () => {
    const map = JSON.parse(readFileSync(`${FRONTEND}${mapDocumentPath(PLAYTHROUGH, '1').path}`, 'utf8'));
    const returnSpawns = returnSpawnTable(map);
    const startWorld = seedlingEntry.deserializeWorld(PLAYTHROUGH.preset_sidecars['1'][START].playable_payload);
    const SPAWN = seedlingStartSpawn({ world: startWorld, returnSpawns });

    let ctx;
    beforeEach(() => { ctx = null; });

    async function boot({ startRegions, queue = [], loopMode = true }) {
        _testOnly_resetModuleState();
        substrateRegistry.clear();
        substrateRegistry.register(seedlingEntry);
        centralRegistry.publicFunctions.clear();
        const state = { here: startRegions[0], queue, loopMode };
        centralRegistry.registerPublicFunction('gameState', 'getCurrentRegion', () => state.here);
        const subs = new Map();
        const bus = {
            publish(event, data) { for (const cb of subs.get(event) ?? []) cb(data); },
            subscribe(event, cb) {
                if (!subs.has(event)) subs.set(event, new Set());
                subs.get(event).add(cb);
                return () => subs.get(event)?.delete(cb);
            },
            registerPublisher() {},
        };
        let receive = null;
        const moves = [];
        const dispatcher = {
            publish(name, data) {
                if (name !== 'user:regionMove') return;
                moves.push(data);
                receive?.(data);
            },
            // gameState follows the move (procgenPlayer forwards it up the chain).
            publishToNextModule(_m, name, data) { if (name === 'user:regionMove' && data?.targetRegion) state.here = data.targetRegion; },
        };
        const reg = {
            registerDispatcherReceiver: (...a) => { if (a[1] === 'user:regionMove' || !receive) receive = a[2]; },
            registerDispatcherSender: () => {}, registerPublicFunction: (m, f, fn) => centralRegistry.registerPublicFunction(m, f, fn),
            registerEventBusPublisher: () => {},
        };
        const teleports = [];
        const holds = [];
        const glue = new SeedlingRegionGlue({
            stopBotWalks: () => { holds.push('stop'); return 0; },
            expectBotArrivals: () => { holds.push('expect'); return 0; },
            eventBus: bus,
            getDispatcher: () => dispatcher,
            loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT,
            getProcgen: () => ({ getRegionInfo: centralRegistry.getPublicFunction('procgenPlayer', 'getRegionInfo') }),
            getLoop: () => ({ isLoopModeActive: () => state.loopMode, getCurrentRegion: () => state.here,
                getStartRegions: () => startRegions, getActionQueue: () => state.queue }),
        });
        glue.binding.setReturnSpawns(returnSpawns);
        glue.adapter = { teleport: (t) => teleports.push([t.level, t.x, t.y]) };
        glue.binding.onStateReport('level', 0); // the game is reporting (baseline)
        glue.start();
        register(reg);
        await initialize('procgenPlayer', 0, {
            getEventBus: () => bus, getDispatcher: () => dispatcher,
            getLogger: () => ({ warn: () => {}, info: () => {}, error: () => {} }),
            getModuleFunction: (m, f) => (m === 'menuPanel' && f === 'isSkipMenuEnabled' ? () => true : null),
        });
        const rules = { ...PLAYTHROUGH, start_regions: { 1: startRegions } };
        bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });
        bus.publish('stateManager:rulesLoaded', {});
        /** The game reports the level it stands in (the binding consumes its own teleport's echo). */
        const report = (level) => glue.apply(glue.binding.onStateReport('level', level));
        ctx = { glue, bus, dispatcher, state, moves, teleports, holds, report, receive: (d) => receive(d) };
        return ctx;
    }

    /** Away from the start: an AP move into L94 (the binding's arrival teleports the game there). */
    function goAway(c) {
        c.receive({ sourceRegion: START, targetRegion: AWAY, exitName: null });
        c.report(94);
        expect(c.state.here).toBe(AWAY);
    }

    it('⛔ MENU START (the hypothesis case): the EVENT warps nobody; without loops\' own move the replay\'s first move is the ONE teleport, to seedlingStartSpawn', async () => {
        const c = await boot({ startRegions: ['Menu'],
            queue: [{ type: 'regionMove', sourceRegion: 'Menu', destinationRegion: START, exitUsed: 'GameStart' }] });
        c.report(0);
        goAway(c);
        const n = c.teleports.length;
        c.bus.publish(LOOP_RESET_EVENT, { mana: { current: 100, max: 100 } });
        expect(c.teleports.length).toBe(n);
        expect(c.glue.lastLoopReset).toMatchObject({ taken: false, why: null, start: 'Menu' });
        // the queue's replay: loops' _applyActionEffects publishes the Menu hop (fromLoop)
        c.receive({ sourceRegion: 'Menu', targetRegion: START, exitName: 'GameStart', fromLoop: true });
        expect(c.teleports.slice(n)).toEqual([[SPAWN.level, SPAWN.x, SPAWN.y]]);
        expect(c.glue.binding.arrivedByStartHop).toBe(true);
    });

    describe('⛓ ONE TELEPORT PER NEW LOOP — loops\' move to the start, then the queue\'s own first hop', () => {
        const HOP = { sourceRegion: 'Menu', targetRegion: START, exitName: 'GameStart', fromLoop: true };
        const ONE = [[SPAWN.level, SPAWN.x, SPAWN.y]];
        const AT_SPAWN = { level: SPAWN.level, x: SPAWN.x + PLAYER_LANDING_OFFSET, y: SPAWN.y + PLAYER_LANDING_OFFSET };
        /** In L94, then loops' own move (`LoopState._movePlayerToLoopStart`'s shape) into the start. */
        async function restarted() {
            const c = await boot({ startRegions: ['Menu'] });
            c.report(0);
            goAway(c);
            c.live = { level: 94, x: 290, y: 168 };
            c.clock = 1000;
            c.glue.binding._now = () => c.clock;
            c.glue.adapter._getFlash = () => ({ botStatus: () => JSON.stringify(c.live) });
            c.n = c.teleports.length;
            c.receive({ sourceRegion: AWAY, targetRegion: START, fromReset: true, updatePath: false, restart: true });
            c.sent = () => c.teleports.slice(c.n);
            c.land = () => { c.live = { ...AT_SPAWN }; c.report(SPAWN.level); };
            return c;
        }

        it('loops\' move lands at seedlingStartSpawn at once, not at a door', async () => {
            const c = await restarted();
            expect(c.sent()).toEqual(ONE);
            expect(c.glue.binding).toMatchObject({ region: START, arrivedByStartHop: true, restarts: 1 });
        });

        it('the hop while that teleport is UNDER WAY: no second one, and its landing is still the arrival, not a crossing', async () => {
            const c = await restarted();
            c.receive(HOP);
            expect(c.sent()).toEqual(ONE);
            expect(c.state.here).toBe(START);
            expect(c.glue.swapState().marks.length).toBeGreaterThan(0);
            c.land();
            expect(c.glue.swapState().marks).toEqual([]);
            expect(c.state.here).toBe(START);
            const moves = c.moves.length;
            // nothing is left armed: the next door out is a real crossing
            c.report(94);
            expect(c.moves.length).toBe(moves + 1);
            expect(c.moves.at(-1)).toMatchObject({ sourceRegion: START, targetRegion: AWAY });
        });

        it('the hop with the player STANDING at the spawn (Start long after a paused Restart): none', async () => {
            const c = await restarted();
            c.land();
            c.clock += ARRIVAL_ECHO_TIMEOUT_MS * 10;
            c.receive(HOP);
            expect(c.sent()).toEqual(ONE);
            expect(c.glue.binding.skippedStartHops).toBe(1);
        });

        it.each([['one pixel right', 1, 0], ['a step down', 0, 3], ['back near the spawn', -2, 1], ['on the raw spawn position', -8, -8]])(
            'the player WALKED (%s): sent back to the spawn', async (_n, dx, dy) => {
                const c = await restarted();
                c.land();
                c.live = { ...AT_SPAWN, x: AT_SPAWN.x + dx, y: AT_SPAWN.y + dy };
                c.receive(HOP);
                expect(c.sent()).toEqual([...ONE, ...ONE]);
            });

        it('walked out and back through the door, standing exactly on the spot: sent (another arrival came between)', async () => {
            const c = await restarted();
            c.land();
            c.report(94);
            c.receive({ sourceRegion: AWAY, targetRegion: START, exitName: null });
            const n = c.teleports.length;
            c.land();
            c.receive(HOP);
            expect(c.teleports.slice(n)).toEqual(ONE);
        });

        it('a teleport that never landed (its mark aged out): sent', async () => {
            const c = await restarted();
            c.clock += ARRIVAL_ECHO_TIMEOUT_MS + 1;
            c.receive(HOP);
            expect(c.sent()).toEqual([...ONE, ...ONE]);
        });

        it('the game answers no position: sent', async () => {
            const c = await restarted();
            c.land();
            c.live = null;
            c.receive(HOP);
            expect(c.sent()).toEqual([...ONE, ...ONE]);
        });

        it('only the FIRST hop is answered; a second Restart always teleports', async () => {
            const c = await restarted();
            c.land();
            c.receive(HOP);
            c.receive(HOP);
            expect(c.sent()).toEqual([...ONE, ...ONE]);
            c.receive({ sourceRegion: AWAY, targetRegion: START, fromReset: true, updatePath: false, restart: true });
            expect(c.sent()).toHaveLength(3);
        });

        it('an ordinary first load at the spawn still teleports (no Restart before it)', async () => {
            const c = await boot({ startRegions: ['Menu'] });
            c.glue.adapter._getFlash = () => ({ botStatus: () => JSON.stringify(AT_SPAWN) });
            const n = c.teleports.length;
            c.receive(HOP);
            expect(c.teleports.slice(n)).toEqual(ONE);
        });

        it('a Restart from another substrate\'s room: queued, sent once when the game is active again, and the hop adds none', async () => {
            const c = await boot({ startRegions: ['Menu'] });
            c.report(0);
            goAway(c);
            c.glue.apply(c.glue.binding.setActive(false));
            const n = c.teleports.length;
            c.receive({ sourceRegion: 'maze_room', targetRegion: START, fromReset: true, updatePath: false, restart: true });
            c.glue.apply(c.glue.binding.setActive(true));
            expect(c.teleports.slice(n)).toEqual(ONE);
            c.receive(HOP);
            expect(c.teleports.slice(n)).toEqual(ONE);
        });

        it('the landing offset is the game\'s: a teleport to L0 (80, 128) stands the player at (88, 136), measured on both runtimes', () => {
            expect(SPAWN).toMatchObject({ level: 0 });
            expect([80 + PLAYER_LANDING_OFFSET, 128 + PLAYER_LANDING_OFFSET]).toEqual([88, 136]);
        });

        it('an ordinary region change teleports exactly once, before a Restart, after one and after a skipped hop', async () => {
            const c = await restarted();
            c.land();
            c.receive(HOP);
            for (const [from, to, level] of [[START, AWAY, 94], [AWAY, START, 0], [START, AWAY, 94]]) {
                const n = c.teleports.length;
                c.receive({ sourceRegion: from, targetRegion: to, exitName: null });
                c.report(level);
                expect([to, c.teleports.length - n]).toEqual([to, 1]);
            }
        });

        it('a second Restart with the player still at the spawn teleports: a Restart always gives a fresh room', async () => {
            const c = await restarted();
            c.land();
            c.receive({ sourceRegion: START, targetRegion: START, fromReset: true, updatePath: false, restart: true });
            expect(c.sent()).toEqual([...ONE, ...ONE]);
        });

        it('the game reloaded in between: the reload\'s own arrival is the one teleport, and the hop adds none', async () => {
            const c = await restarted();
            c.land();
            const n = c.teleports.length;
            c.glue.binding.onGameRestart();
            c.report(0);
            c.receive(HOP);
            expect(c.teleports.slice(n)).toEqual(ONE);
        });

        /** What ends the memory of the sent hop: the player stands exactly on the spot, and the hop is sent all the same. */
        it.each([
            ['a refused door sent the player home', (b) => { b.pendingBounce = { level: 94, at: b._now(), spawn: { level: 0, x: 16, y: 128 }, exitId: 'x', region: START }; b.onStateReport('level', 94); }],
            ['a logical move', (b) => { b._hop({ name: 'l', from: START, to: START, level: 0 }, { pass: true }, 'test'); b.pendingLogical = []; }],
            ['another substrate had the player', (b) => { b.setActive(false); b.setActive(true); }],
            ['a delivered set moved the start', (b) => { b.setStartSet({ start: { level: 0, x: 32, y: 48 } }); }],
            ['new rules brought a new world object', (b) => { b.startHopSent = { ...b.startHopSent, world: { ...b.world } }; }],
        ])('%s: the hop is sent', async (_n, between) => {
            const c = await restarted();
            c.glue.binding.setSubRegions({ tileSize: 16, alphabet: '', levels: new Map(), links: new Map(), worlds: new Map() });
            c.land();
            between(c.glue.binding);
            c.live = { ...AT_SPAWN };
            const n = c.teleports.length;
            c.receive(HOP);
            expect(c.teleports.length).toBe(n + 1);
            expect(c.glue.binding.skippedStartHops).toBe(0);
        });

        it('a Restart inside the SAME level: under way while the game still stands in the other sub-region; a walk after the landing is sent back', async () => {
            const c = await restarted();
            c.land();
            // two sub-regions side by side in L0: the spawn's half is START's, x >= 512 the other's
            c.glue.binding.setSubRegions({ tileSize: 512, alphabet: 'ab', links: new Map(), worlds: new Map(),
                levels: new Map([[0, [{ region: 'level_0', origin: [0, 0], rows: ['ab'], subs: [START.split('__')[1], 'other'] }]]]) });
            const again = () => c.receive({ sourceRegion: 'level_0__other', targetRegion: START, fromReset: true, updatePath: false, restart: true });
            c.live = { level: 0, x: 600, y: 100 };
            again();
            let n = c.teleports.length;
            c.receive(HOP);
            expect(c.teleports.length).toBe(n);
            c.live = { level: 0, x: 600, y: 100 };
            again();
            c.live = { ...AT_SPAWN, x: AT_SPAWN.x + 40 };
            n = c.teleports.length;
            c.receive(HOP);
            expect(c.teleports.slice(n)).toEqual(ONE);
        });
    });

    it('⛓ SEEDLING START (the fixture): the reset puts the player back at seedlingStartSpawn — ONE teleport, gameState follows', async () => {
        const c = await boot({ startRegions: [START],
            queue: [{ type: 'regionMove', sourceRegion: START, destinationRegion: AWAY, exitUsed: 'x' }] });
        c.report(0);
        goAway(c);
        const n = c.teleports.length;
        c.bus.publish(LOOP_RESET_EVENT, { mana: { current: 100, max: 100 } });
        expect(c.glue.lastLoopReset).toMatchObject({ taken: true, start: START, here: AWAY });
        expect(c.teleports.slice(n)).toEqual([[SPAWN.level, SPAWN.x, SPAWN.y]]);
        expect(c.state.here).toBe(START);
        expect(c.glue.binding).toMatchObject({ region: START, arrivedByStartHop: true, startRegion: START, restarts: 1 });
        expect(c.moves.at(-1)).toMatchObject({ fromReset: true, updatePath: false, restart: true });
        // ⛔ no check, no region move published by the binding on the warp
        expect(c.glue.stats.locationChecks).toBe(0);
        // its echo is the arrival, not a crossing
        c.report(0);
        expect(c.state.here).toBe(START);
    });

    /** Loops' own new loop on this chain: the REAL LoopState and GameState, their move through the REAL procgenPlayer. */
    function loopsOn(c, startRegions) {
        const gs = new GameState(c.bus);
        gs.setStartRegions(startRegions);
        gs.setLoopModeActive(true);
        const loops = new LoopState();
        loops.setDependencies({ eventBus: c.bus, dispatcher: c.dispatcher,
            stateManager: { getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }), getStaticData: () => null },
            gameState: { getState: () => gs, getPath: () => [], getCurrentRegion: () => c.state.here, clearPath: () => {} } });
        return loops;
    }

    it.each([['already IN the start room', START], ['in another room', AWAY]])(
        '⛔ SEEDLING START, a new loop by Loops with the player %s: ONE teleport, to seedlingStartSpawn', async (_n, here) => {
            const c = await boot({ startRegions: [START] });
            c.report(0);
            if (here === AWAY) goAway(c);
            const loops = loopsOn(c, [START]);
            const [n, m] = [c.teleports.length, c.moves.length];
            loops._resetLoop();
            expect(c.teleports.slice(n)).toEqual([[SPAWN.level, SPAWN.x, SPAWN.y]]);
            expect(c.moves.slice(m)).toEqual([{ sourceRegion: here, targetRegion: START, fromReset: true, updatePath: false, restart: true }]);
            expect(c.glue.binding).toMatchObject({ region: START, arrivedByStartHop: true, restarts: 1 });
            expect(c.glue.lastLoopReset).toMatchObject({ taken: false, moved: true });
            // the landing is the arrival, not a crossing
            c.report(0);
            expect([c.state.here, c.moves.length]).toEqual([START, m + 1]);
        });

    it('RESTART HOLD: at Loops\' own move no engine is told to expect an arrival, with a Menu start and with a Seedling start alike', async () => {
        for (const start of ['Menu', START]) {
            const c = await boot({ startRegions: [start] });
            c.report(0);
            goAway(c);
            const n = c.teleports.length;
            loopsOn(c, [start])._resetLoop();
            expect([start, c.holds, c.teleports.length - n, c.state.here]).toEqual([start, [], 1, START]);
        }
    });

    it('SEEDLING START with loop mode OFF: nothing moves', async () => {
        const c = await boot({ startRegions: [START], loopMode: false });
        c.report(0);
        goAway(c);
        const n = c.teleports.length;
        c.bus.publish(LOOP_RESET_EVENT, { mana: { current: 100, max: 100 } });
        expect(c.teleports.length).toBe(n);
        expect(c.state.here).toBe(AWAY);
    });

    it('⛔ SEEDLING START whose first queued move ENTERS the start: the fallback declines, the move is the ONE teleport', async () => {
        const c = await boot({ startRegions: [START],
            queue: [{ type: 'regionMove', sourceRegion: AWAY, destinationRegion: START, exitUsed: 'x' }] });
        c.report(0);
        goAway(c);
        const n = c.teleports.length;
        c.bus.publish(LOOP_RESET_EVENT, { mana: { current: 100, max: 100 } });
        expect(c.teleports.length).toBe(n);
        expect(c.glue.lastLoopReset.why).toMatch(/itself/);
        c.receive({ sourceRegion: AWAY, targetRegion: START, exitName: null, fromLoop: true });
        expect(c.teleports.length - n).toBe(1);
    });
});

void vi;
