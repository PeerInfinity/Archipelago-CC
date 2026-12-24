/**
 * AN-REVEAL-1: every way into discovery passes the world's name gate (nameGate.js), through the REAL discovery module:
 * the rules load's cascade, a changed setting, a move, a click on the region, a click on the location, a tick. What was
 * refused is discovered by `refreshReveals` once the gate lets it go, and not before.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ published: [], settings: {}, held: new Set() }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: {
    getSetting: async (k, d) => h.settings[k.split('.').pop()] ?? d,
    updateSetting: async () => true, clearOverride: async () => true, hasStoredSetting: async () => false,
} }));

const discovery = await import('./index.js');
const state = (await import('./singleton.js')).default;
const { setNameGate, toldPlaceName, toldQueueEntry } = await import('./nameGate.js');

const regions = new Map([
    ['Menu', { locations: [], exits: [{ name: 'in', connected_region: 'Case' }] }],
    ['Case', { locations: [{ name: 'open' }, { name: 'kept' }], exits: [] }],
]);
const stateManager = (await import('../stateManager/index.js')).stateManagerProxySingleton;
vi.spyOn(stateManager, 'getStaticData').mockReturnValue({ regions });

const subs = new Map();
const receivers = new Map();
const publicFns = new Map();
discovery.register({
    registerEventBusPublisher() {}, registerSettingsSchema() {},
    registerPublicFunction: (_m, name, fn) => publicFns.set(name, fn),
    registerDispatcherReceiver: (_m, event, fn) => receivers.set(event, fn),
});
const cleanup = await discovery.initialize('discovery', 0, {
    getEventBus: () => ({ subscribe: (n, fn) => { subs.set(n, fn); return () => subs.delete(n); }, publish(n) { h.published.push(n); } }),
    getDispatcher: () => ({ publishToNextModule() {} }),
});
state.setDependencies({ eventBus: { publish() {} }, stateManager: { getStaticData: () => ({ regions }), getStartRegions: () => ['Menu'] } });
afterAll(() => { cleanup(); setNameGate(null); vi.restoreAllMocks(); });

const use = async (over = {}) => {
    h.settings = { enableDiscoveryMode: true, regionDiscoveryTrigger: 'onExitDiscovered', autoDiscoverLocations: true, clickDiscoversRegion: true, clickDiscoversLocation: true, ...over };
    await subs.get('settings:changed')({ key: '*' });
};
const gate = { isOn: () => true, holdsRegion: (r) => h.held.has(r), holdsLocation: (l) => h.held.has(l), holdsExit: (_r, e) => h.held.has(e), itemText: (i) => i, earnedExits: () => [] };

const WAYS = {
    'the rules load': async () => { await use(); subs.get('stateManager:rulesLoaded')({}); },
    'a changed setting': async () => { await use({ autoDiscoverLocations: false }); subs.get('stateManager:rulesLoaded')({}); await use(); },
    'a move': async () => { await use({ regionDiscoveryTrigger: 'onEnter' }); state.clearDiscovery(); receivers.get('loop:moveCompleted')({ sourceRegion: 'Menu', destinationRegion: 'Case', exitName: 'in' }); },
    'a click on the region': async () => { await use({ regionDiscoveryTrigger: 'onEnter' }); state.clearDiscovery(); discovery.handleRegionClicked({ regionName: 'Case' }); },
    'a tick': async () => { await use({ regionDiscoveryTrigger: 'onEnter' }); state.clearDiscovery(); state.discoverRegion('Case'); state.toggleLocationDiscovery('open'); state.toggleLocationDiscovery('kept'); },
};

describe.each(Object.entries(WAYS))('%s', (_name, go) => {
    beforeEach(() => { h.held = new Set(['kept']); setNameGate(gate); });

    it('discovers what is free, never what is held, and the held one once it is let go', async () => {
        await go();
        expect(state.isRegionDiscovered('Case')).toBe(true);
        expect(state.isLocationDiscovered('open')).toBe(true);
        expect(state.isLocationDiscovered('kept')).toBe(false);
        publicFns.get('refreshReveals')();
        expect(state.isLocationDiscovered('kept')).toBe(false);
        h.held.clear();
        h.published.length = 0;
        publicFns.get('refreshReveals')();
        // The panels redraw, also those whose texts name something that was never refused.
        expect(h.published).toContain('discovery:changed');
        expect(state.isLocationDiscovered('kept')).toBe(true);
    });

    it('with no gate, discovers both', async () => {
        setNameGate(null);
        await go();
        expect(state.isLocationDiscovered('open') && state.isLocationDiscovered('kept')).toBe(true);
        expect(state.refused.size).toBe(0);
    });
});

it('a queue entry is masked in a copy, and only where something is held', () => {
    h.held = new Set(['Case']);
    setNameGate(gate);
    const move = { type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'Case', exitUsed: 'in' };
    expect(toldQueueEntry(move)).toEqual({ ...move, destinationRegion: '???', exitUsed: '???' });
    expect(move.destinationRegion).toBe('Case');
    expect(toldPlaceName('Menu')).toBe('Menu');
    h.held.clear();
    expect(toldQueueEntry(move)).toBe(move);
});
