import { describe, expect, it } from 'vitest';
import { drawMazeLoopQueue } from './mazeLoopQueue.js';
import { ACTION_TYPES, crossEntry, DIRECTIONS, locationCheckEntry, mazeEntry, moveEntry, turnEntry, useEntry, waitEntry } from './mazeKeys.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';

/** An element as far as the drawing needs one. */
const element = () => ({ children: [], appendChild(c) { this.children.push(c); }, ownerDocument: { createElement: () => ({}) } });
const drawn = (actions) => {
    const el = element();
    substrateRegistryEntry.savedQueue.draw(el, { recording: { actions } });
    return el.children.map((c) => [c.textContent, c.title]);
};

describe('a saved maze queue in the Loops panel', () => {
    it('one sign per entry, with how often, and its words', () => {
        expect(drawn([moveEntry('N', 3), moveEntry('E'), waitEntry(2), locationCheckEntry('Chest'), turnEntry('W'), useEntry('sword'),
            crossEntry('S', { boundary: '1,1', sourceRegion: 'A', targetRegion: 'B' })])).toEqual([
            ['↑ 3', 'move N ×3'], ['→', 'move E'], ['◌ 2', 'wait ×2'], ['✓', 'check Chest'], ['⇠', 'turn W'], ['⚔', 'use sword'], ['⇥', 'cross S → B']]);
    });

    it('every kind of entry the maze has is told from the others; an unknown one is a question mark', () => {
        const signs = ACTION_TYPES.flatMap((type) => (['move', 'turn'].includes(type) ? DIRECTIONS : ['x']).map((id) => drawn([mazeEntry(type, id)])[0][0]));
        expect([new Set(signs).size, signs.includes('?')]).toEqual([signs.length, false]);
        expect(drawn([mazeEntry('dance', 'x'), mazeEntry('move', null)]).map(([sign]) => sign)).toEqual(['?', '?']);
    });

    it('an empty recording draws nothing', () => {
        expect(drawn([])).toEqual([]);
        const el = element();
        drawMazeLoopQueue(el, { recording: null });
        expect(el.children).toEqual([]);
    });
});
