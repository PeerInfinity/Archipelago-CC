/**
 * What a click on an exit does (`user:exitClicked`), through the REAL receivers of Loops and Discovery in their order;
 * "moved" = the click reached the next module, Regions, which moves the player if the exit is open.
 * ⚖ the maintainer 2026-12-21 (ff307542): in Loop mode a click on a known exit goes through, the first click on an
 * unknown one only discovers it. ⚖ 2026-12-27 (688475b1): a panel sends such a click in Loop mode only where the move is free.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

const h = vi.hoisted(() => ({
    settings: {}, loop: false, here: 'Town', rooms: new Set(), gate: { allowed: true, reason: 'apNative' },
    queued: [], ignored: [], moved: [], toDiscovery: null,
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: {
    getSetting: async (k, d) => h.settings[k.split('.').pop()] ?? d,
    updateSetting: async () => true, clearOverride: async () => true, hasStoredSetting: async () => false,
} }));
vi.mock('../loops/index.js', () => ({
    moduleInfo: { name: 'loops' },
    getLoopsModuleDispatcher: () => ({ publishToNextModule: (_m, _e, data) => h.toDiscovery(data) }),
    getGameStateAPI: () => ({
        getState: () => ({ isLoopModeActive: h.loop }), getQueueEndRegion: () => h.here,
        updatePath: (...move) => h.queued.push(move), addCustomAction: (...act) => h.queued.push(act),
    }),
    getPathFinder: () => null,
}));
vi.mock('../loops/loopStateSingleton.js', () => ({ default: { evaluateActionGate: () => h.gate, blockNameOf: (r) => r } }));

const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const loops = await import('../loops/loopEvents.js');
const discovery = await import('./index.js');
const known = (await import('./singleton.js')).default;

centralRegistry.registerPublicFunction('loops', 'isLoopModeActive', () => h.loop);
centralRegistry.registerPublicFunction('gameState', 'getCurrentRegion', () => h.here);
centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (h.rooms.has(r) ? { substrate: 'any' } : null));

const subs = new Map();
discovery.register({
    registerEventBusPublisher() {}, registerSettingsSchema() {}, registerPublicFunction() {},
    registerDispatcherReceiver: (_m, event, fn) => { if (event === 'user:exitClicked') h.toDiscovery = fn; },
});
const cleanup = await discovery.initialize('discovery', 0, {
    getEventBus: () => ({ subscribe: (n, fn) => { subs.set(n, fn); return () => subs.delete(n); }, publish() {} }),
    getDispatcher: () => ({ publishToNextModule: (_m, event, data) => h.moved.push([event, data]) }),
});
loops.initializeLoopEvents({ subscribe: () => () => {}, publish: (name, data) => { if (name === 'loops:clickIgnored') h.ignored.push(data); } });
afterAll(() => {
    cleanup();
    for (const [m, f] of [['loops', 'isLoopModeActive'], ['gameState', 'getCurrentRegion'], ['procgenPlayer', 'getRegionInfo']]) centralRegistry.publicFunctions.get(m)?.delete(f);
});

const EXIT = { exitName: 'Gate', sourceRegion: 'Town', destinationRegion: 'Field' };
const click = (extra = {}) => loops.handleUserExitClickedForLoops({ ...EXIT, isDiscovered: isKnown(), ...extra });
const isKnown = () => known.isExitDiscovered(EXIT.sourceRegion, EXIT.exitName) === true;
const setup = async ({ loop = false, on = true, world, exitKnown = true }) => {
    h.loop = loop;
    subs.get('stateManager:rawJsonDataLoaded')({
        rawJsonData: world ? { discovery_mode: { 1: world } } : {}, selectedPlayerInfo: { playerId: '1' } });
    h.settings = { enableDiscoveryMode: on, clickDiscoversLocation: true };
    await subs.get('settings:changed')({ key: '*' });
    if (exitKnown) known.discoverExit(EXIT.sourceRegion, EXIT.exitName);
};

beforeEach(() => {
    Object.assign(h, { here: 'Town', rooms: new Set(), gate: { allowed: true, reason: 'apNative' }, queued: [], ignored: [], moved: [] });
    known.discoveredRegions.clear(); known.discoveredExits.clear(); known.discoveredLocations.clear();
});

const WORLD_ON = { enabled: true };
const NODES = { enabled: true, bundle: 'actionNodes' };
describe('a click on an exit, Loop mode × who turned Discovery on × known or not', () => {
    for (const [name, arm, moves] of [
        ['Loop mode off, Discovery off', { on: false }, true],
        ['Loop mode off, Discovery on by hand', {}, false],
        ['Loop mode off, on by the world', { world: WORLD_ON }, true],
        ['Loop mode off, on by an Action Nodes world', { world: NODES }, true],
        ['Loop mode on, which turned Discovery on', { loop: true }, true],
        ['Loop mode on, on by the world too', { loop: true, world: WORLD_ON }, true],
        ['Loop mode on, Discovery unticked', { loop: true, on: false }, true],
    ]) {
        it(`${name}: a known exit ${moves ? 'moves once' : 'does nothing'}`, async () => {
            await setup(arm);
            click();
            expect(h.moved).toEqual(moves ? [['user:exitClicked', { ...EXIT, isDiscovered: true }]] : []);
            expect([h.queued, h.ignored]).toEqual([[], []]);
        });
        if (arm.on === false) continue;
        it(`${name}: the first click on an unknown exit only discovers it`, async () => {
            await setup({ ...arm, exitKnown: false });
            click();
            expect([isKnown(), h.moved]).toEqual([true, []]);
            click(); // now it is known
            expect(h.moved).toHaveLength(moves ? 1 : 0);
        });
    }
});

describe('Loop mode: Loops has the click first', () => {
    it('a click for the queue goes into it once and moves nobody', async () => {
        await setup({ loop: true });
        click({ loopQueue: 'append' });
        expect([h.queued.length, h.moved]).toEqual([1, []]);
    });
    it('a click the gate refuses gets the message and moves nobody', async () => {
        await setup({ loop: true });
        h.gate = { allowed: false, reason: 'emptyQueue' };
        click();
        expect([h.ignored.map((d) => d.reason), h.moved, h.queued]).toEqual([['emptyQueue'], [], []]);
    });
    it('a click from another region goes on as it is', async () => {
        await setup({ loop: true });
        h.here = 'Elsewhere';
        click();
        expect(h.moved).toHaveLength(1);
    });
});

describe('Loop mode and game rooms: the gate alone decides about a known exit', () => {
    for (const [name, room] of [['the exit\'s region', 'Town'], ['the region it leads to', 'Field'], ['the player\'s region', 'Cave']]) {
        const arm = async (gate) => {
            await setup({ loop: true });
            h.rooms.add(room);
            if (room === 'Cave') h.here = 'Cave';
            h.gate = gate;
            click();
        };
        // a room the player plays (parked), a room without a gate, a room the queue plays
        for (const reason of ['parkedLivePlay', 'substrateNotGated', 'queueExecution']) {
            it(`${name} is a game room, the gate lets the click pass (${reason}): it moves once`, async () => {
                await arm({ allowed: true, reason });
                expect([h.moved, h.ignored]).toEqual([[['user:exitClicked', { ...EXIT, isDiscovered: true }]], []]);
            });
        }
        it(`${name} is a game room, the gate refuses the click: the message, no move`, async () => {
            await arm({ allowed: false, reason: 'emptyQueue' });
            expect([h.moved, h.ignored.map((d) => d.reason)]).toEqual([[], ['emptyQueue']]);
        });
    }
    it('outside Loop mode a walk-to-reveal world of rooms moves as before', async () => {
        await setup({ world: WORLD_ON });
        h.rooms.add('Town').add('Field');
        click();
        expect(h.moved).toHaveLength(1);
    });
});
