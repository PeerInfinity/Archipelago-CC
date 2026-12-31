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
    expect(gs.moveIntoLevel(inLevel)).toBe(4);
    go('A');
    expect(gs.moveIntoLevel(inLevel)).toBe(-1); // the player is out again
});

it('the last move into a region, the region the path begins in, and one that isn\'t in it', () => {
    expect(['L1', 'A', 'Menu', 'X'].map((r) => gs.lastMoveInto(r))).toEqual([5, 3, -1, null]);
});

it('Loop mode off, begun behind a menu that is skipped: the hop out of the menu stays, whichever way was walked after it', () => {
    for (const [walked, kept] of [[[], ['A']], [['B'], ['A', 'B']], [['C'], ['A', 'C']]]) {
        gs = new GameState({ publish: () => {}, subscribe: () => () => {} });
        gs.setStartRegions(['Menu']);
        gs.setLoopModeActive(true);
        for (const r of ['A', 'B']) gs.updatePath(r, `to ${r}`); // the queue
        gs.setCurrentRegion('A', { fromReset: true });
        for (const r of walked) gs.setCurrentRegion(r, { exitName: `to ${r}` });
        gs.setLoopModeActive(false);
        expect([way(), gs.getPath()[0].sourceRegion]).toEqual([kept, 'Menu']);
        expect(gs.getPath().every((e) => e.exitUsed)).toBe(true);
    }
});

it('Loop mode off, the start region visited twice, with and without a menu that is skipped: what is done stays in its own visit', () => {
    for (const menu of [false, true]) {
        const start = menu ? 'Menu' : 'A', lead = menu ? ['A'] : [];
        gs = new GameState({ publish: () => {}, subscribe: () => () => {} });
        gs.setStartRegions([start]);
        gs.setLoopModeActive(true);
        gs.setQueueStartRule({ start: () => 'A', end: () => null, done: () => true });
        if (menu) gs.updatePath('A', 'to A', 'Menu');
        gs.addLocationCheck('one', 'A');
        gs.updatePath('X', 'to X', 'A'); gs.updatePath('A', 'to A', 'X');
        gs.addLocationCheck('two', 'A');
        gs.updatePath('Y', 'to Y', 'A');
        if (menu) gs.setCurrentRegion('A', { fromReset: true }); else gs.beginLoopWalk('A');
        for (const r of ['X', 'A', 'Z']) gs.setCurrentRegion(r, { exitName: `to ${r}` });
        gs.setLoopModeActive(false);
        expect(way()).toEqual([...lead, 'one', 'X', 'A', 'two', 'Z']);
    }
});

it('Loop mode off after another way than the queue\'s: what is done stays, in its own visit, and what lay where nobody went goes', () => {
    const check = (name, region) => gs.addLocationCheck(name, region);
    gs = new GameState({ publish: () => {}, subscribe: () => () => {} });
    gs.setStartRegions(['A']);
    gs.setLoopModeActive(true);
    gs.setQueueStartRule({ start: () => 'A', end: () => null, done: (i) => !/undone/.test(gs.getPath()[i].locationName) });
    check('a1', 'A'); check('undone a', 'A');
    gs.updatePath('B', 'to B', 'A'); check('b1', 'B');
    gs.updatePath('A', 'to A', 'B'); check('a2', 'A');
    gs.updatePath('B', 'to B', 'A'); check('b2', 'B'); check('undone b', 'B');
    gs.updatePath('X', 'to X', 'B'); check('x', 'X');
    gs.beginLoopWalk('A');
    for (const r of ['B', 'A', 'B', 'C']) gs.setCurrentRegion(r, { exitName: `to ${r}` });
    gs.setLoopModeActive(false);
    expect(way()).toEqual(['a1', 'B', 'b1', 'A', 'a2', 'B', 'b2', 'C']);
    let visit = null;
    for (const e of gs.getPath()) {
        if (e.type === 'regionMove') visit = e;
        else if (visit) expect([e.sourceRegion, e.instanceNumber]).toEqual([visit.destinationRegion, visit.instanceNumber]);
    }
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

it.each([
    ['the cut back to the beginning', () => gs.cutPathAfter(-1)],
    ['a new way without a step', () => gs.replacePath([])],
])('%s names the room the player is in, for the Regions panel; with a move left, and in Loop mode, none', (_what, cut) => {
    const cuts = [];
    const begin = (loop, check) => {
        gs = new GameState({ publish: (e, d) => { if (e === 'gameState:pathUpdated') cuts.push([d.path.length, d.cutTo ?? null]); }, subscribe: () => () => {} });
        gs.setStartRegions(['A']);
        gs.setCurrentRegion('A');
        gs.setLoopModeActive(loop);
        if (check) gs.addLocationCheck('a check', 'A');
        for (const r of ['B', 'C']) { gs.updatePath(r, `to ${r}`, r === 'B' ? 'A' : 'B'); gs.setCurrentRegion(r); }
        gs.setCurrentRegion('A'); // the caller has put the player there
        cuts.length = 0;
    };
    for (const [loop, check, room] of [[false, false, 'A'], [false, true, 'A'], [true, false, null]]) {
        begin(loop, check);
        cut();
        expect(cuts).toEqual([[gs.getPath().length, room]]);
        expect(gs.getPath().some((e) => e.type === 'regionMove')).toBe(false);
    }
    begin(false, false);
    gs.cutPathAfter(0);
    gs.replacePath([{ sourceRegion: 'A', targetRegion: 'B', exitName: 'to B' }]);
    expect(cuts).toEqual([[1, null], [1, null]]);
});

it('Loop mode off with no move left: the event names the room the player is in, for the Regions panel, which draws nothing for a path without moves', () => {
    const cuts = [];
    gs = new GameState({ publish: (e, d) => { if (e === 'gameState:pathUpdated') cuts.push([d.path.length, d.cutTo ?? null]); }, subscribe: () => () => {} });
    gs.setStartRegions(['A']);
    for (const [done, walked, told] of [[false, [], [0, 'A']], [true, [], [1, 'A']], [false, ['B'], [1, null]]]) {
        gs.clearPath();
        gs.setCurrentRegion('A');
        gs.setLoopModeActive(true);
        gs.setQueueStartRule({ start: () => 'A', end: () => null, done: () => done });
        if (done) gs.addLocationCheck('a check', 'A');
        gs.setQueueStartRule({ start: () => 'A', end: () => null, done: (i) => done && gs.getPath()[i].type !== 'regionMove' });
        for (const r of ['B', 'C']) gs.updatePath(r, `to ${r}`);
        gs.beginLoopWalk('A');
        for (const r of walked) gs.setCurrentRegion(r, { exitName: `to ${r}` });
        cuts.length = 0;
        gs.setLoopModeActive(false);
        expect([cuts.at(-1), gs.getLastRegionInPath() ?? gs.getCurrentRegion()]).toEqual([told, gs.getCurrentRegion()]);
    }
});
