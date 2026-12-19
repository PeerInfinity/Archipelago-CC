/**
 * nes-maze-rom S12: what the NES view asks the loop-mode gate before an exit. Without the exit's name the gate takes the
 * move for a synthetic one and lets it through, so the question must carry exactly the move's own data.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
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
