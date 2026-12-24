/** panelTree — which action stands under which, and what its line still says (AN-PANEL-1). Made-up worlds, one rule each. */
import { describe, it, expect } from 'vitest';
import { actionTree, lineWords, openedWords, openerName } from './panelTree.js';

/** `spec`: `{id: ways}` in file order, `ways` like 'S', 'A+B', 'A|B'; `at` the ids of another region. */
function treeOf(spec, { hidden = [], placeholder = [], keptBack = [], at = {}, region = 0 } = {}) {
    const nodes = [{ id: 'S', region: -1, after: [] }, ...Object.entries(spec).map(([id, ways]) => ({
        id, region: at[id] ?? 0, after: ways ? ways.split('|').map((w) => w.split('+')) : [],
    }))];
    const visibility = (id) => (hidden.includes(id) ? 'hidden' : placeholder.includes(id) ? 'placeholder' : 'shown');
    const places = actionTree({ nodes, start: 'S', region, visibility, keptBack: (id) => keptBack.includes(id) });
    const nameOf = openerName(visibility, (id) => `the ${id}`);
    return places.map((p) => [`${'.'.repeat(p.depth)}${p.id}`, lineWords(p, nameOf), openedWords(p, nameOf)]);
}
const shape = (...a) => treeOf(...a).map(([line]) => line);

describe('the tree', () => {
    it('an action stands under its opener; one the start opens is at the top; siblings keep the file\'s order', () => {
        expect(treeOf({ C: 'A', A: 'S', B: 'S', D: 'C' })).toEqual([
            ['A', null, null], ['.C', null, 'after the A'], ['..D', null, 'after the C'], ['B', null, null],
        ]);
    });
    it('opened by several: once, under the first in the FILE, "also after …"', () => {
        expect(treeOf({ A: 'S', B: 'S', C: 'B+A' })).toEqual([
            ['A', null, null], ['.C', 'also after the B', 'after the B and the A'], ['B', null, null],
        ]);
        // The first in the file wins, also when it stands deeper than another opener.
        expect(shape({ B: 'A', A: 'S', C: 'A+B' })).toEqual(['A', '.B', '..C']);
    });
    it('three openers: "also after B and C"', () => {
        expect(treeOf({ A: 'S', B: 'S', C: 'S', D: 'A+B+C' })[1][1]).toBe('also after the B and the C');
    });
    it('opened from another region: top level, "after …"; the other region\'s actions are not listed', () => {
        expect(treeOf({ A: 'S', B: 'A' }, { at: { A: 1 } })).toEqual([['B', 'after the A', 'after the A']]);
        expect(treeOf({ A: 'S', B: 'S', C: 'A+B' }, { at: { A: 1 } })).toEqual([
            ['B', null, null], ['.C', 'also after the A', 'after the A and the B'],
        ]);
    });
    it('alternative ways in: "after A, or B"; one of them the start: top level, nothing said', () => {
        expect(treeOf({ A: 'S', B: 'S', C: 'A|B' })[1]).toEqual(['.C', 'after the A, or the B', 'after the A, or the B']);
        expect(treeOf({ A: 'S', B: 'S|A' })).toEqual([['A', null, null], ['B', null, null]]);
    });
    it('actions that open each other are listed once each, and hang on the way that leads to the top', () => {
        expect(shape({ A: 'B', B: 'A' })).toEqual(['A', '.B']);
        expect(shape({ A: 'B|C', B: 'A', C: 'S' })).toEqual(['C', '.A', '..B']);
        expect(shape({ X: 'Y|R', Y: 'X|R', R: 'S' })).toEqual(['R', '.Y', '..X']);
        expect(shape({ A: 'A' })).toEqual(['A']);
    });
    it('kept back: top level, no words, also with several openers', () => {
        expect(treeOf({ A: 'S', B: 'S', C: 'A+B' }, { keptBack: ['C'] })[2]).toEqual(['C', null, null]);
    });
    it('hidden actions are not listed and not named; an opener that is "???" is written "???"', () => {
        expect(treeOf({ A: 'S', B: 'S', C: 'A+B' }, { hidden: ['B'] })).toEqual([['A', null, null], ['.C', null, 'after the A']]);
        expect(treeOf({ A: 'S', B: 'S', C: 'A+B' }, { placeholder: ['B'] })[1][1]).toBe('also after ???');
    });
    it('a world without regions lists every action', () => {
        expect(shape({ A: 'S', B: 'A' }, { at: { A: 1 }, region: null })).toEqual(['A', '.B']);
    });
});
