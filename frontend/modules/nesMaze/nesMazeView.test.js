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
        const view = { statusEl: {}, rom: { built: { manifest: { game: 'G', rom_id: 'R', locations: [
            { name: 'Spot' }, { name: 'Old', retired: true }, { name: placeName('r|1,1'), opens: 'memory' }, { name: 'ev', opens: 'event' }] } } },
            session: { frames: 5, romState: () => 2, region: () => 'r', goal: () => 0, checksReported: () => 1, itemCounts: () => ({ done: 3, total: 4 }) } };
        for (const b of ['pauseButton', 'resetButton', 'saveButton', 'loadButton']) view[b] = {};
        view._mirrorState = () => {};
        NesMazeView.prototype._renderStatus.call(view);
        expect(view.statusEl.textContent).toMatch(/checks 1\/2 {2}items 3\/4$/);
        expect(view.statusEl.textContent).not.toContain('remembered');
    });
});
