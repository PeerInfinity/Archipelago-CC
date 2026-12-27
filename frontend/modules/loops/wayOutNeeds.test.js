/**
 * A room the player may not leave yet (`wayOutNeeds` of its registry entry; ⚖ the maintainer 2026-12-27): a click on an exit in
 * a panel does not take them out, and what it adds to the queue is added. The queue's own moves are not asked.
 */
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installRafShim, uninstallRafShim, makeStubStateManager } from './testHarness.js';
import { LoopState } from './loopState.js';
import { GameState } from '../gameState/state.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { addToPath, overwritePath } from '../regionView/regionActions.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const EXITS = { Menu: 'A', A: 'B', B: 'C' };
let ls, gs, moved, needs, at;
beforeEach(() => {
    substrateRegistry.clear();
    centralRegistry.publicFunctions.clear();
    needs = { A: 'do this first' };
    at = [];
    substrateRegistry.register({ id: 'locked', label: 'locked', panelComponentType: 'p', loadRegionEvent: 'locked:loadRegion', deserializeWorld: () => ({}),
        wayOutNeeds: (region, loop) => { at.push(loop); return needs[region] ?? null; } });
    substrateRegistry.register({ id: 'plain', label: 'plain', panelComponentType: 'p', loadRegionEvent: 'plain:loadRegion', deserializeWorld: () => ({}) });
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => ({ A: { substrate: 'locked' }, B: { substrate: 'plain' } }[r] ?? null));
    const bus = { publish: vi.fn(), subscribe: () => () => {}, unsubscribe() {} };
    gs = new GameState(bus);
    ls = new LoopState();
    ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher: { publish() {}, publishToNextModule() {} }, gameState: {
        getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(),
        getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana() } });
    gs.setStartRegions(['Menu']);
    gs.setLoopModeActive(true);
    gs.setCurrentRegion('A');
    moved = bus.publish;
    moved.mockClear();
});
afterEach(() => { ls.dispose?.(); substrateRegistry.clear(); });

const ask = (data, kind = 'move') => ls.evaluateActionGate({ kind, regionName: data.sourceRegion ?? null, data: { sourceRegion: 'A', targetRegion: 'B', exitName: 'e', ...data } });
const PANELS = ['regionsModule:exitClicked', 'regionBlockBuilder', 'regionView-path-regionGraph', 'regionView-path-regionMap', 'menuPanel-exit'];

it.each(PANELS)('%s: refused, with the room and what it needs, in the loop that is played', (source) => {
    expect(ask({ source })).toEqual({ allowed: false, reason: 'wayOutNeeds', expectedRegion: null, regionName: 'A', needs: 'do this first' });
    expect(at).toEqual([gs.getLoopResetCount()]);
});
it.each(PANELS)('%s: nothing is due, so the click goes the way it went before', (source) => {
    needs = {};
    const now = ask({ source });
    delete substrateRegistry.get('locked').wayOutNeeds;
    expect(now).toEqual(ask({ source }));
});
it('a later step of the same click is refused too: it is the room the player is in that is asked', () => {
    expect(ask({ source: PANELS[2], sourceRegion: 'B', targetRegion: 'C' }).reason).toBe('wayOutNeeds');
    gs.setCurrentRegion('B');
    expect(ask({ source: PANELS[2], sourceRegion: 'A', targetRegion: 'C' }).reason).toBe('planningSource');
});
it.each([
    ['the queue', { fromLoop: true }], ['a new loop', { fromReset: true }], ['a restart', { restart: true }], ['the game\'s own exit', {}],
    ['procgenPlayer', { source: 'procgenPlayer-start' }], ['a move to the same room', { source: PANELS[0], targetRegion: 'A' }],
])('%s is not refused for it', (_, data) => {
    expect(ask(data).reason).not.toBe('wayOutNeeds');
});
it('a click that adds to the queue (`exit`) or checks a location is not refused for it', () => {
    for (const kind of ['exit', 'location']) expect(ask({ source: PANELS[0] }, kind).reason).not.toBe('wayOutNeeds');
});

/** A map's handles on the real game state; a move goes through the gate, as in procgenPlayer. */
function map() {
    const gate = (data) => ls.evaluateActionGate({ kind: 'move', regionName: data.sourceRegion, data }).allowed;
    const steps = (from, to) => { const way = [from]; while (way.at(-1) !== to && EXITS[way.at(-1)]) way.push(EXITS[way.at(-1)]); return { steps: way, length: way.length }; };
    return { gameState: gs, dispatcher: { publish: (_, d) => { if (gate(d)) gs.setCurrentRegion(d.targetRegion); } }, mayLeave: gate,
        stateManager: { getStartRegions: () => ['Menu'], getStaticData: () => ({ regions: new Map() }), getLatestStateSnapshot: () => ({}) },
        pathFinder: { findPath: steps, buildAccessibilityMap: () => ({}), findExitBetweenRegions: (s, t) => `${s}-${t}` } };
}
const queue = () => gs.getPath().map((e) => e.destinationRegion);
const CLICKS = [['added to the path', addToPath, ['A', 'B', 'C']], ['from the start', overwritePath, ['A', 'B', 'C']]];

it.each(CLICKS)('a map click, %s: the queue is built and the player stays', (_, click, wanted) => {
    gs.updatePath('A', 'Menu-A', 'Menu');
    moved.mockClear();
    click(map(), 'C', { source: 'regionView-path-regionMap' });
    expect([queue(), gs.getCurrentRegion()]).toEqual([wanted, 'A']);
    expect(moved.mock.calls.map(([name]) => name)).not.toContain('gameState:regionChanged');
});
it.each(CLICKS)('a map click, %s, with nothing due: the queue is the same and the player goes', (_, click, wanted) => {
    needs = {};
    gs.updatePath('A', 'Menu-A', 'Menu');
    click(map(), 'C', { source: 'regionView-path-regionMap' });
    expect([queue(), gs.getCurrentRegion()]).toEqual([wanted, 'C']);
});
