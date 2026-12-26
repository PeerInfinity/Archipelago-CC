/**
 * nes-maze-rom S12 and S14, the view's own ends. S12: what the NES view asks the loop-mode gate before an exit. Without the exit's name the gate takes the
 * move for a synthetic one and lets it through, so the question must carry exactly the move's own data.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { mazeObstacleMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { placeName } from '../nesRom/rememberedPlaces.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { NesMazeView } from './nesMazeView.js';

vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => ({ getCurrentRegion: () => 'B' }) }));

const MOVE = Object.freeze({ sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' });
const published = [];
const app = () => NesMazeView.prototype._app.call({ getDispatcher: () => ({ publish: (...args) => published.push(args) }), _say: () => {} });
const loops = () => centralRegistry.publicFunctions.get('loops');

describe('the NES view\'s question to the loop-mode gate', () => {
    afterEach(() => { loops()?.delete('gateSubstrateAction'); published.length = 0; });

    it('is a move from the source region with the data the move is published with', () => {
        const asked = [];
        centralRegistry.registerPublicFunction('loops', 'gateSubstrateAction', (a) => { asked.push(a); return false; });
        expect(app().mayMove(MOVE)).toBe(false);
        expect(published).toEqual([]);
        expect(app().moveRegion(MOVE)).toBe('B');
        expect(published[0][0]).toBe('user:regionMove');
        expect(asked).toEqual([{ kind: 'move', regionName: 'B', data: published[0][1] }]);
        expect(asked[0].data).toEqual(MOVE);
    });

    it('a gate that says yes, and no loops module at all, let the exit through', () => {
        expect(app().mayMove(MOVE)).toBe(true);
        centralRegistry.registerPublicFunction('loops', 'gateSubstrateAction', () => true);
        expect(app().mayMove(MOVE)).toBe(true);
    });
});

describe('the NES view\'s end of the remembered places (S14)', () => {
    afterEach(() => { vi.restoreAllMocks(); mazeObstacleMemory.noteRules({ source: 'none' }); published.length = 0; });

    it('is the maze panel\'s own list, and nothing is published', () => {
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockReturnValue({ inventory: {} });
        expect(app().remembered('r|1,1')).toBe(false);
        expect(app().remember('r|1,1')).toBe(true);
        expect([mazeObstacleMemory.list(), app().remembered('r|1,1'), published]).toEqual([['r|1,1'], true, []]);
    });

    it('with no AP state nothing is remembered', () => {
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockReturnValue(null);
        expect([app().remember('r|1,1'), mazeObstacleMemory.list()]).toEqual([false, []]);
    });

    it('the status line counts none of them', () => {
        const view = { statusEl: {}, changedEl: {}, changedRoom: null, rom: { built: { manifest: { game: 'G', rom_id: 'R', locations: [
            { name: 'Spot' }, { name: 'Old', retired: true }, { name: placeName('r|1,1'), opens: 'memory' }, { name: 'ev', opens: 'event' }] } } },
            session: { tables: { mixed: false }, frames: 5, romState: () => 2, region: () => 'r', goal: () => 0, checksReported: () => 1, itemCounts: () => ({ done: 3, total: 4 }) } };
        for (const b of ['pauseButton', 'resetButton', 'saveButton', 'loadButton']) view[b] = {};
        view._mirrorState = () => {};
        view.showBuildButton = () => {};
        NesMazeView.prototype._renderStatus.call(view);
        expect(view.statusEl.textContent).toMatch(/checks 1\/2 {2}items 3\/4$/);
        expect(view.statusEl.textContent).not.toContain('remembered');
    });
});

describe('an automatic walk on the NES view (S21)', () => {
    /** A view with a console that can only be driven: what the walk presses and the frames are the drive's own tests'. */
    function viewed() {
        const drive = { pressing: false, asked: [], run: () => true, whenReady: (fn) => drive.asked.push(fn) };
        const calls = [], view = Object.create(NesMazeView.prototype);
        const session = { drive: null, startDrive: () => { session.drive = drive; return drive; }, endDrive: () => { session.drive = null; calls.push('end'); } };
        Object.assign(view, { session, walk: null, running: false, getDispatcher: () => ({ publish: (...args) => published.push(args) }), _say: (t) => calls.push(t), draw: () => calls.push('draw'), _renderStatus: () => {},
            start() { this.running = true; calls.push('start'); }, stop() { this.running = false; } });
        return { view, drive, calls };
    }
    afterEach(() => { published.length = 0; });

    it('what a step of the walk sets off goes to the walk, and nothing is published twice; else the view publishes', () => {
        const { view, drive } = viewed(), told = [], CHECK = { locationName: 'Spot', regionName: 'B' };
        const adapter = view._app();
        view.startWalk({ check: (c) => told.push(c), move: (m) => told.push(m) });
        adapter.checkLocation(CHECK); // no press under way: not the walk's doing
        expect([told.length, published.length]).toEqual([0, 1]);
        drive.pressing = true;
        adapter.checkLocation(CHECK);
        expect(adapter.moveRegion(MOVE)).toBe('B');
        expect([told, published.length]).toEqual([[CHECK, { ...MOVE, crossing: false }], 1]);
        view.endWalk();
        adapter.moveRegion(MOVE);
        expect([told.length, published.length]).toEqual([2, 2]);
    });

    it('a walk that needs its next press starts a paused console and says nothing; without a walk nothing starts', () => {
        const { view, drive, calls } = viewed(), fn = () => {};
        view.whenReady(fn);
        expect([view.running, calls]).toEqual([false, []]);
        view.startWalk({});
        view.whenReady(fn);
        expect([view.running, calls, drive.asked]).toEqual([true, ['start'], [fn]]);
    });

    it('the console is closed under a walk: the walk is told once, after it is over', () => {
        const { view } = viewed(), at = [];
        view.startWalk({ gone: () => at.push([view.walk, view.session]) });
        view._endSession();
        view._endSession();
        expect(at).toEqual([[null, null]]);
    });

    it('the view goes under a walk (the JS view is back): the walk is told once, after it is over', () => {
        const { view } = viewed(), at = [];
        Object.assign(view, { _unsubs: [], stop() {} });
        view.startWalk({ gone: () => at.push(view.walk) });
        view.destroy();
        view.destroy();
        expect(at).toEqual([null]);
    });

    it('Build ROM is off while a ROM is built or somebody walks, as the host says; every frame drawn asks', () => {
        const view = Object.create(NesMazeView.prototype), seen = [];
        Object.assign(view, { buildButton: {}, building: false, isWalked: () => false, session: null, rulesPayload: { rawJsonData: null }, statusEl: {}, changedEl: {}, changedRoom: null,
            pauseButton: {}, resetButton: {}, saveButton: {}, loadButton: {} });
        for (const [building, walked] of [[false, false], [false, true], [true, false], [false, false]]) {
            Object.assign(view, { building, isWalked: () => walked });
            view._renderStatus();
            seen.push(view.buildButton.disabled);
        }
        expect(seen).toEqual([false, true, true, false]);
    });

    it('an Instant draws once, when the ROM is at rest', () => {
        const { view, calls } = viewed();
        view.startWalk({});
        expect(view.instant()).toBe(true);
        expect(calls).toEqual(['draw']);
    });
});
