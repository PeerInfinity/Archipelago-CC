/** Cutting the path back to a step it has, with the player put there by somebody else: `moveIntoLevel`, `lastMoveInto`, `cutPathAfter`. */
import { beforeEach, expect, it } from 'vitest';
import { GameState } from './state.js';

let gs, told;
const go = (...regions) => { for (const r of regions) { gs.updatePath(r, `to ${r}`); gs.setCurrentRegion(r); } };
const way = () => gs.getPath().map((e) => (e.type === 'regionMove' ? e.destinationRegion : e.locationName));
const inLevel = (name) => ['L1', 'L2'].includes(name);

beforeEach(() => {
    told = [];
    gs = new GameState({ publish: (e) => told.push(e), subscribe: () => () => {} });
    gs.setStartRegions(['Menu']);
    go('A', 'L1', 'L2', 'A', 'L2', 'L1', 'L2');
    told.length = 0;
});

it('the step into a level is the last one from outside, whatever was walked inside it since', () => {
    expect(gs.moveIntoLevel('L2', inLevel)).toBe(4);
    expect(gs.moveIntoLevel('L1', inLevel)).toBe(-1); // the last way in led to the other part
    go('A');
    expect(gs.moveIntoLevel('L2', inLevel)).toBe(-1); // the player is out again
});

it('the last move into a region, the region the path begins in, and one that isn\'t in it', () => {
    expect(['L1', 'A', 'Menu', 'X'].map((r) => gs.lastMoveInto(r))).toEqual([5, 3, -1, null]);
});

it('the cut keeps what was done in the visit it goes back to, tells of the path once and moves nobody', () => {
    gs.addLocationCheck('Chest', 'L2');
    expect(gs.cutPathAfter(6)).toBe(false); // nothing behind it but a check of that visit
    expect(told.filter((e) => e === 'gameState:pathUpdated')).toHaveLength(1); // the check's own
    told.length = 0;
    expect(gs.cutPathAfter(4)).toBe(true);
    expect([way(), told, gs.getCurrentRegion()]).toEqual([['A', 'L1', 'L2', 'A', 'L2'], ['gameState:pathUpdated'], 'L2']);
    go('L1');
    expect(gs.getPath().at(-1).instanceNumber).toBe(2); // the visits are counted anew
    expect(gs.cutPathAfter(-1)).toBe(true);
    expect(gs.getPath()).toEqual([]);
});
