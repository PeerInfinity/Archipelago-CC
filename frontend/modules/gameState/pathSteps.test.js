/** The id of a queue step (`pathEntry.js`), and the call that puts a plan behind the queue (`GameState.appendToPath`). */
import { describe, expect, it, vi } from 'vitest';
import { asSteps, originalOf, patchedEntry, stepIdOf } from './pathEntry.js';
import { GameState } from './state.js';

const move = (from, to, instanceNumber = 1) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}>${to}`, instanceNumber });
const act = (region, instanceNumber = 1) => ({ type: 'customAction', actionName: 'act', params: {}, sourceRegion: region, instanceNumber });

function make(path = [], { loop = true } = {}) {
    const told = [];
    const gs = new GameState({ publish: (name, data) => told.push([name, data]), subscribe: () => () => {} });
    gs.setQueueStartRule({ start: () => 'Menu' });
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('Menu');
    gs.isLoopModeActive = loop;
    gs.setPath(path);
    told.length = 0;
    return { gs, told, ids: () => gs.getPath().map(stepIdOf) };
}

describe('the id of a step', () => {
    it('two entries that read the same are two steps, and asking again gives the same id', () => {
        const [a, b] = [act('Menu'), act('Menu')];
        expect(stepIdOf(a)).not.toBe(stepIdOf(b));
        expect(stepIdOf(a)).toBe(stepIdOf(a));
    });

    it('it is no field of the entry, and a frozen entry has one', () => {
        const a = Object.freeze(act('Menu'));
        expect(stepIdOf(a)).toBeGreaterThan(0);
        expect(JSON.parse(JSON.stringify(a))).toEqual(act('Menu'));
    });

    it('it lives through every edit of the path', () => {
        const { gs, ids } = make([move('Menu', 'A'), act('A'), move('A', 'B'), act('B')]);
        const [first, a, second, b] = ids();
        gs.changeMoveAt(2, { destinationRegion: 'C', exitUsed: 'A>C' });
        expect(ids()).toEqual([first, a, second, b]);
        gs.insertLocationCheckAt('x', 'A', 1);
        expect(ids()).toEqual([first, a, expect.any(Number), second, b]);
        gs.removeMoveAt(3);
        expect(ids()).toEqual([first, a, expect.any(Number), b]); // what follows is told how its room was entered
        expect(gs.getPath()[3].enteredVia).toBeTruthy();
        gs.removePathEntry(1);
        expect(ids()).toEqual([first, expect.any(Number), b]);
    });

    it('one entry put into a path twice is two steps', () => {
        const a = act('Menu');
        const { ids, gs } = make([a, a, patchedEntry(a, { params: { n: 1 } })]);
        expect(new Set(ids()).size).toBe(3);
        expect(gs.getPath()[0]).toBe(a);
        expect(asSteps([a, move('Menu', 'A')])[0]).toBe(a);
    });
});

describe('appendToPath', () => {
    const REST = [move('A', 'Menu'), move('Menu', 'A'), act('A')];

    it('the numbers go on after those of the path, and the loop began with a visit of its start', () => {
        const { gs } = make([move('Menu', 'A'), act('A')]);
        gs.appendToPath(REST);
        expect(gs.getPath().slice(2).map((e) => e.instanceNumber)).toEqual([2, 2, 2]);
        expect(Object.fromEntries(gs.getRegionCounts())).toEqual({ A: 2, Menu: 2 });
    });

    it('what is there stays the same steps; the plan\'s own entries are not touched', () => {
        const { gs, ids } = make([move('Menu', 'A'), act('A')]);
        const [before, plan] = [gs.getPath(), structuredClone(REST)];
        const known = ids();
        gs.appendToPath(REST);
        gs.appendToPath(REST);
        expect(gs.getPath().slice(0, 2)).toEqual(before);
        expect(ids().slice(0, 2)).toEqual(known);
        expect(new Set(ids()).size).toBe(8);
        expect(REST).toEqual(plan);
        expect(originalOf(gs.getPath()[2])).not.toBe(REST[0]);
    });

    it('one path update with the longer queue in it, before the call returns; nobody is moved', () => {
        const { gs, told } = make([move('Menu', 'A')]);
        const region = gs.getCurrentRegion();
        gs.appendToPath(REST);
        expect(told.map(([name, { path }]) => [name, path.length])).toEqual([['gameState:pathUpdated', 4]]);
        expect(gs.getCurrentRegion()).toBe(region);
    });

    it('nothing to add changes nothing, and is told as every write is', () => {
        const { gs, told } = make([move('Menu', 'A')]);
        const before = gs.getPath();
        gs.appendToPath([]);
        expect([gs.getPath(), told.length]).toEqual([before, 1]);
    });

    it.each([['in Loop mode', true], ['outside it', false]])('an empty path, %s: the first return to the start is its first move there', (_w, loop) => {
        const { gs } = make([], { loop });
        gs.appendToPath([move('Menu', 'A'), move('A', 'Menu'), act('Menu', 7), act('Z', 5)]);
        expect(gs.getPath().map((e) => e.instanceNumber)).toEqual([1, 1, 1, 5]); // as the Bot has numbered it so far
    });
});
