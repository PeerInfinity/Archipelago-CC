/**
 * A Loops queue always begins in the start region (⚖ the maintainer 2026-12-21, 502494b0-8614-47c0-b004-466955b1e2e1): in Loop mode
 * an empty queue ends there wherever the player stands, every add elsewhere is refused and TOLD, and Start begins there.
 * Outside Loop mode nothing of this applies.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from './state.js';
import { installRafShim, makeWired, uninstallRafShim } from '../loops/testHarness.js';
import * as actions from '../regionView/regionActions.js';
import { routeTo, BUILT_IN_ACTIONS } from '../regionView/clickActions.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const ADDS = {
    'a location check': (gs, r) => gs.addLocationCheck('Chest', r),
    'a check whose region the static data names': (gs, r) => gs.addLocationCheck('Chest', null, { locations: new Map([['Chest', { region: r }]]) }),
    'an explore': (gs, r) => gs.addCustomAction('explore', { regionName: r }),
    'an act': (gs, r) => gs.addCustomAction('act', { nodeId: 'x', regionName: r }),
    'a move': (gs, r) => gs.updatePath('Far', 'gate', r),
    'a manual entry': (gs, r) => gs.addManualAction(r),
    'a saved queue': (gs, r) => gs.addCustomQueueAction(r, { recordedAt: 1 }),
};

function world({ loop = true, here = 'Room', start = null } = {}) {
    const gs = new GameState({ publish: () => {} });
    const refused = [];
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion(here);
    gs.setLoopModeActive(loop);
    gs.setQueueStartRule({ start: () => start, refused: (r) => refused.push(r) });
    return { gs, refused };
}

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {}); });

describe('the empty queue', () => {
    it('ends in the start region in Loop mode, at the player outside it', () => {
        expect(world().gs.getLastRegionInPath()).toBe('Menu');
        expect(world({ start: 'First' }).gs.getLastRegionInPath()).toBe('First');
        expect(world({ loop: false }).gs.getLastRegionInPath()).toBe('Room');
    });
    it('without a move, a queue ends in the region of its entries; with one, where the move goes', () => {
        const { gs } = world({ start: 'First' });
        gs.addLocationCheck('Chest', 'Menu');
        expect(gs.getLastRegionInPath()).toBe('Menu');
        gs.updatePath('Room', 'door', 'Menu');
        expect(gs.getLastRegionInPath()).toBe('Room');
    });
    for (const [name, add] of Object.entries(ADDS)) {
        it(`${name} in a later region is refused and told once`, () => {
            const { gs, refused } = world({ start: 'First' });
            expect(add(gs, 'Room')).toBe(false);
            expect(gs.getPath()).toEqual([]);
            expect(refused.map((r) => [r.regionName, r.expectedRegion])).toEqual([['Room', 'First']]);
        });
        it(`${name} at the loop start and at the declared start goes in, wherever the player stands`, () => {
            for (const region of ['First', 'Menu']) {
                const { gs, refused } = world({ start: 'First' });
                add(gs, region);
                expect([gs.getPath().length, gs.getPath()[0].sourceRegion, refused.length]).toEqual([1, region, 0]);
            }
        });
        it(`${name} after a first entry is not asked; outside Loop mode nothing is refused`, () => {
            const { gs, refused } = world();
            gs.updatePath('Room', 'door', 'Menu');
            add(gs, 'Room');
            expect([gs.getPath().length, refused.length]).toEqual([2, 0]);
            const off = world({ loop: false });
            add(off.gs, 'Room');
            expect(off.refused).toEqual([]);
        });
    }
});

describe('a region the rule allows (a subregion of the start\'s place)', () => {
    for (const [name, add] of Object.entries(ADDS)) {
        it(`${name} may begin the queue there, and nowhere else`, () => {
            const { gs, refused } = world({ start: 'First' });
            const kinds = [];
            gs.queueStartRule.allows = (kind, r) => { kinds.push(kind); return r === 'Room'; };
            expect(add(gs, 'Attic')).toBe(false);
            add(gs, 'Room');
            expect([gs.getPath().map((p) => p.sourceRegion), refused.map((r) => r.regionName)]).toEqual([['Room'], ['Attic']]);
            expect(new Set(kinds).size).toBe(1);
        });
    }
});

describe('the clicks that plan a way', () => {
    const LINE = ['Menu', 'Room', 'Far'];
    function handles(gs) {
        const sent = [];
        const staticData = { regions: new Map(), exits: new Map(), locations: new Map() };
        const stateManager = { getStaticData: () => staticData, getLatestStateSnapshot: () => ({}), getStartRegions: () => ['Menu'] };
        return { sent, gameState: gs, stateManager,
            dispatcher: { publish: (name, data) => sent.push([data.sourceRegion, data.targetRegion, data.exitName ?? null]) },
            pathFinder: { stateManager, buildAccessibilityMap: () => ({}),
                findPath: (a, b) => { const steps = LINE.slice(LINE.indexOf(a), LINE.indexOf(b) + 1); return { steps, length: steps.length - 1 }; },
                findExitBetweenRegions: (a, b) => `${a}>${b}` } };
    }
    it('"from the path\'s end" with an empty queue: the whole way from the start, with its exits', () => {
        const { gs } = world();
        const h = handles(gs);
        expect(actions.addToPath(h, 'Far', { source: 's' })).toMatchObject({ ok: true, kind: 'path', from: 'Menu' });
        expect(gs.getPath().map((p) => [p.sourceRegion, p.destinationRegion, p.exitUsed])).toEqual([['Menu', 'Room', 'Menu>Room'], ['Room', 'Far', 'Room>Far']]);
    });
    it('… outside Loop mode one move from the player, as ever', () => {
        const { gs } = world({ loop: false });
        const h = handles(gs);
        expect(actions.addToPath(h, 'Far', { source: 's' })).toEqual({ ok: true, kind: 'single', from: 'Room' });
        expect(h.sent).toEqual([['Room', 'Far', null]]);
    });
    it('"move the player there" only moves the player: never refused, nothing queued', () => {
        for (const w of [world(), world({ loop: false })]) {
            const h = handles(w.gs);
            expect(routeTo(h, 'Far', { from: 'player' }, 'regionMap').ok).toBe(true);
            expect([h.sent, w.gs.getPath(), w.refused]).toEqual([[['Room', 'Far', 'Room>Far']], [], []]);
        }
    });
    it('"Add the check to the path": told once, and with the route "move the player there" nobody moves', () => {
        const check = BUILT_IN_ACTIONS.find((a) => a.id === 'path.check');
        for (const settings of [{}, { region: { 'path.route': { from: 'player' } } }]) {
            const { gs, refused } = world();
            const h = handles(gs);
            const r = check.run(h, { value: 'addToPath', regionName: 'Far', locationName: 'Chest', panelId: 'regionMap', settings });
            expect([r.ok, r.reason, gs.getPath().length, refused.length, h.sent.length]).toEqual([false, 'queue-start', 0, 1, 0]);
        }
    });
});

describe('"Add the check to the path" with the route "move the player there": what stays', () => {
    const run = (w, region) => {
        const sent = [];
        const pathFinder = { stateManager: { getStaticData: () => ({}), getLatestStateSnapshot: () => ({}) }, buildAccessibilityMap: () => ({}),
            findPath: (a, b) => ({ steps: [a, b], length: 1 }), findExitBetweenRegions: () => 'door' };
        const h = { gameState: w.gs, pathFinder, dispatcher: { publish: (n, d) => sent.push(d.targetRegion) } };
        const r = BUILT_IN_ACTIONS.find((a) => a.id === 'path.check').run(h, { value: 'addToPath', regionName: region, locationName: 'Chest',
            panelId: 'regionMap', settings: { region: { 'path.route': { from: 'player' } } } });
        return { r, sent };
    };
    it('at the start, for a location there: the check is queued', () => {
        const w = world({ here: 'Menu' });
        expect(run(w, 'Menu').r.ok).toBe(true);
        expect(w.gs.getPath().map((p) => [p.type, p.sourceRegion])).toEqual([['locationCheck', 'Menu']]);
        expect(w.refused).toEqual([]);
    });
    it('outside Loop mode: the player moves, and an empty path takes no check, as ever', () => {
        const w = world({ loop: false });
        const { r, sent } = run(w, 'Far');
        expect([r.ok, sent, w.gs.getPath(), w.refused]).toEqual([true, ['Far'], [], []]);
    });
});

describe('Start', () => {
    function queued({ here = 'Room' } = {}) {
        const w = makeWired();
        const moves = [];
        w.loopState.dispatcher = { publish: (name, data) => { if (name === 'user:regionMove') { moves.push(data); w.gs.setCurrentRegion(data.targetRegion); } }, publishToNextModule: () => {} };
        w.gs.setLoopModeActive(true);
        w.gs.setCurrentRegion(here);
        w.gs.addLocationCheck('Chest', 'Menu');
        w.gs.addLocationCheck('Other', 'Menu');
        return { ...w, moves };
    }
    it('takes the player to the start region, by a reset move that adds nothing to the queue', () => {
        const { loopState, gs, moves } = queued();
        loopState.setPaused(false);
        expect([loopState.isProcessing, gs.getCurrentRegion(), gs.getPath().length]).toEqual([true, 'Menu', 2]);
        expect(moves).toEqual([expect.objectContaining({ targetRegion: 'Menu', fromReset: true, updatePath: false, restart: true })]);
    });
    it('Step from idle does too, and an auto-start of a fresh queue', () => {
        const a = queued();
        a.loopState.step();
        expect(a.gs.getCurrentRegion()).toBe('Menu');
        const b = queued();
        b.loopState.queueAction({ type: 'customAction', actionName: 'explore' });
        expect([b.loopState.isProcessing, b.gs.getCurrentRegion()]).toEqual([true, 'Menu']);
    });
    it('sends no move when the player is there already', () => {
        const { loopState, moves } = queued({ here: 'Menu' });
        loopState.setPaused(false);
        expect(moves).toEqual([]);
    });
    it('Resume, Step from paused, a finished queue and a parked block move nobody', () => {
        const cases = {
            resume: (ls) => { ls.startProcessing(); ls.setPaused(true); ls.setPaused(false); },
            step: (ls) => { ls.startProcessing(); ls.setPaused(true); ls.step(); },
            'half done': (ls) => { ls.actionQueueManager.setProgress(0, 40); ls.setPaused(false); },
            finished: (ls) => { ls._queueCompleted = true; ls.autoResumeOnNewAction = true; ls.resumeProcessing(); },
            parked: (ls) => { ls._manualActionEntered = true; ls.setPaused(false); },
        };
        for (const [name, act] of Object.entries(cases)) {
            const { loopState, gs, moves } = queued();
            act(loopState);
            expect([name, moves.length, gs.getCurrentRegion()]).toEqual([name, 0, 'Room']);
        }
    });
    it('Restart starts a new loop: one reset, then the player at the start, then the queue', () => {
        const { loopState, gs, bus, moves } = queued();
        loopState.startProcessing();
        gs.deductMana(30);
        bus.events.length = 0;
        loopState.restartFromStart();
        expect(bus.events.filter((e) => e.name === 'loopState:loopReset')).toHaveLength(1);
        expect([moves.length, gs.getCurrentRegion(), gs.getCurrentMana(), loopState.isProcessing]).toEqual([1, 'Menu', gs.getMaxMana(), true]);
        const names = bus.events.map((e) => e.name);
        const order = ['gameState:loopReset', 'gameState:regionChanged', 'loopState:loopReset', 'loopState:processingStarted'];
        expect(names.filter((n) => order.includes(n))).toEqual(order);
    });
});
