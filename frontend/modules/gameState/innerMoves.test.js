/**
 * No move between two parts of one level is in the Loops queue (⚖ the maintainer 2026-12-30, 8c2c707a), whoever writes the path; outside
 * Loop mode the path keeps every step. The part a level is entered by stays known.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from './state.js';
import { NO_LEVELS } from '../loops/levelBlocks.js';

const levelOf = (r) => r.split('__')[0];
const LEVELS = { ...NO_LEVELS, groups: new Map(['L1', 'L2'].map((l) => [l, ['a', 'b', 'c'].map((p) => `${l}__${p}`)])), keyOf: levelOf };
const inner = (e) => e.sourceRegion.includes('__') && levelOf(e.sourceRegion) === levelOf(e.destinationRegion);
const STEPS = [['L1__a', 'L1__b'], ['L1__b', 'L1__c'], ['L1__c', 'L2__a'], ['L2__a', 'L2__b'], ['L2__b', 'L1__b'], ['L1__b', 'L1__a'], ['L1__a', 'X'], ['X', 'L2__b'], ['L2__b', 'L2__a']];
const entries = () => STEPS.map(([from, to]) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}>${to}`, instanceNumber: 1 }));
const moves = () => STEPS.map(([sourceRegion, targetRegion]) => ({ sourceRegion, targetRegion, exitName: `${sourceRegion}>${targetRegion}` }));

function make({ loop = true } = {}) {
    const refused = [];
    const gs = new GameState({ publish: () => {} });
    gs.setQueueStartRule({ start: () => 'L1__a', levels: () => LEVELS, inner, refused: (r) => refused.push(r) });
    gs.setStartRegions(['L1__a']);
    gs.setCurrentRegion('L1__a');
    gs.isLoopModeActive = loop;
    return { gs, refused, ways: () => gs.getPath().map((e) => [e.sourceRegion, e.destinationRegion]) };
}
beforeEach(() => { for (const f of ['log', 'warn']) vi.spyOn(console, f).mockImplementation(() => {}); });

const WRITERS = {
    updatePath: (gs) => moves().forEach((m) => gs.updatePath(m.targetRegion, m.exitName, m.sourceRegion)),
    setPath: (gs) => gs.setPath(entries()),
    replacePath: (gs) => gs.replacePath(moves()),
    appendToPath: (gs) => gs.appendToPath(entries()),
};
const LEFT = STEPS.filter(([a, b]) => levelOf(a) !== levelOf(b));

describe('every writer of the path', () => {
    for (const [name, write] of Object.entries(WRITERS)) {
        it(`${name}: in Loop mode the moves from level to level, as they were; else every step`, () => {
            const on = make(), off = make({ loop: false });
            write(on.gs);
            write(off.gs);
            expect(on.ways()).toEqual(LEFT);
            expect(off.ways()).toEqual(STEPS);
            expect(on.refused).toEqual([]);
        });
        it(`${name}: each entry has the number of its level's visit, whichever part the move leads to`, () => {
            const { gs } = make();
            write(gs);
            const seen = new Map([['L1', 1]]);
            for (const e of gs.getPath()) {
                const level = levelOf(e.destinationRegion);
                seen.set(level, (seen.get(level) ?? 0) + 1);
                expect(e.instanceNumber).toBe(seen.get(level));
            }
        });
    }
    it('Loop mode switched on after walking takes them out of the way walked, before it is told', () => {
        const { gs, ways } = make({ loop: false });
        gs.setPath(entries());
        const told = [];
        gs.eventBus = { publish: (n) => told.push([n, gs.getPath().some(inner)]) };
        gs.setLoopModeActive(true);
        expect(ways()).toEqual(LEFT);
        expect(told.map(([n]) => n)).toEqual(['gameState:pathUpdated', 'gameState:loopModeChanged']);
        expect(told.some(([, has]) => has)).toBe(false);
    });
    it('a click on an exit between parts changes nothing and is not refused aloud', () => {
        const { gs, refused } = make();
        const before = gs.getPath();
        expect(gs.updatePath('L1__b', 'x', 'L1__a')).toBeUndefined();
        expect([gs.getPath(), refused]).toEqual([before, []]);
    });
});

describe('Loop mode goes off: the path is the way the player really came, the steps from part to part with it', () => {
    const WALKED = [['L1__a', 'L1__b'], ['L1__b', 'X'], ['X', 'L1__b'], ['L1__b', 'L1__a'], ['L1__a', 'L1__b'], ['L1__b', 'X'], ['X', 'L2__a'], ['L2__a', 'L2__b']];
    const QUEUE = [['L1__b', 'X'], ['X', 'L1__b'], ['L1__b', 'X'], ['X', 'L2__a']];
    /** The queue of a loop from L1__a: a check in each visit of L1's part b and one in L2's; then the walk so far. */
    function played(done, steps = WALKED) {
        const { gs, ways } = make({ loop: false });
        gs.setLoopModeActive(true);
        const move = ([from, to]) => gs.updatePath(to, `${from}>${to}`, from), check = (name, region) => gs.addLocationCheck(name, region);
        check('first', 'L1__b'); move(QUEUE[0]); move(QUEUE[1]);
        check('second', 'L1__b'); check('part a', 'L1__a'); move(QUEUE[2]); move(QUEUE[3]);
        check('last', 'L2__b');
        gs.queueStartRule.done = (i) => done.includes(gs.getPath()[i].locationName);
        gs.beginLoopWalk('L1__a');
        for (const [from, to] of steps) gs.setCurrentRegion(to, { sourceRegion: from, exitName: `${from}>${to}` });
        return { gs, ways };
    }
    const told = (gs) => gs.getPath().map((e) => e.locationName ?? `${e.sourceRegion}>${e.destinationRegion}`);
    const way = (steps) => steps.map(([a, b]) => `${a}>${b}`);

    it('what is done stays in its own visit of the level, though the queue never says how the player came to the part', () => {
        const { gs } = played(['first', 'second', 'part a', 'last']), w = way(WALKED);
        expect(told(gs).filter((n) => n.includes('>'))).toEqual(way(QUEUE));
        gs.setLoopModeActive(false);
        expect(told(gs)).toEqual([w[0], 'first', w[1], w[2], w[3], 'part a', w[4], 'second', ...w.slice(5), 'last']); // L1__b twice in the second visit: at the last
        expect([gs.getLastRegionInPath(), gs.getCurrentRegion()]).toEqual(['L2__b', 'L2__b']);
        for (const [i, e] of gs.getPath().entries()) if (e.locationName) expect(e.instanceNumber).toBe(gs.getPath().slice(0, i).findLast((x) => x.type === 'regionMove').instanceNumber);
    });
    /** `queue` ("A>B" a move, "name@region" a check, all done) after a loop from `start` that went `walked`; what the path is then. */
    function after(start, queue, walked, { levels = true, menu = false } = {}) {
        const { gs } = make({ loop: false }), cut = (step) => step.split('>');
        gs.queueStartRule = { start: () => start, refused: (r) => { throw new Error(JSON.stringify(r)); }, done: () => true, ...(levels ? { levels: () => LEVELS, inner } : {}) };
        gs.setStartRegions([menu ? 'Menu' : start]);
        gs.setCurrentRegion(menu ? 'Menu' : start);
        gs.clearPath();
        gs.setLoopModeActive(true);
        for (const q of queue) { const [name, region] = q.split('@'), [from, to] = cut(q); if (region) gs.addLocationCheck(name, region); else gs.updatePath(to, q, from); }
        expect(gs.getPath().length).toBe(queue.length);
        if (menu) gs.setCurrentRegion(start, { fromReset: true }); else gs.beginLoopWalk(start);
        for (const step of walked) gs.setCurrentRegion(cut(step)[1], { sourceRegion: cut(step)[0], exitName: step });
        gs.setLoopModeActive(false);
        return told(gs);
    }
    it.each([
        ['a part entered on the second visit only', ['X', ['X>L1__a', 'L1__a>X', 'X>L1__a', 'deep@L1__c'], ['X>L1__a', 'L1__a>X', 'X>L1__a', 'L1__a>L1__c']],
            ['X>L1__a', 'L1__a>X', 'X>L1__a', 'L1__a>L1__c', 'deep']],
        ['a part entered on both', ['X', ['X>L1__a', 'one@L1__b', 'L1__b>X', 'X>L1__a', 'two@L1__b'], ['X>L1__a', 'L1__a>L1__b', 'L1__b>X', 'X>L1__a', 'L1__a>L1__b']],
            ['X>L1__a', 'L1__a>L1__b', 'one', 'L1__b>X', 'X>L1__a', 'L1__a>L1__b', 'two']],
        ['the loop begins in a level', ['L1__a', ['here@L1__a', 'there@L1__b', 'L1__b>X', 'X>L1__a', 'again@L1__a'], ['L1__a>L1__b', 'L1__b>X', 'X>L1__a']],
            ['here', 'L1__a>L1__b', 'there', 'L1__b>X', 'X>L1__a', 'again']],
        ['it begins there behind a menu that is skipped', ['L1__a', ['Menu>L1__a', 'here@L1__a', 'there@L1__b', 'L1__b>X'], ['L1__a>L1__b', 'L1__b>X'], { menu: true }],
            ['Menu>L1__a', 'here', 'L1__a>L1__b', 'there', 'L1__b>X']],
        ['behind a skipped menu, and the start level visited twice', ['L1__a', ['Menu>L1__a', 'one@L1__b', 'L1__b>X', 'X>L1__a', 'two@L1__b', 'L1__b>Y'], ['L1__a>L1__b', 'L1__b>X', 'X>L1__a', 'L1__a>L1__b', 'L1__b>Z'], { menu: true }],
            ['Menu>L1__a', 'L1__a>L1__b', 'one', 'L1__b>X', 'X>L1__a', 'L1__a>L1__b', 'two', 'L1__b>Z']],
        ['a visit of the level was passed over: at the last there is', ['X', ['X>L1__a', 'L1__a>X', 'X>L1__a', 'L1__a>X', 'X>L1__a', 'third@L1__b'], ['X>L1__a', 'L1__a>L1__b', 'L1__b>X']],
            ['X>L1__a', 'L1__a>L1__b', 'third', 'L1__b>X']],
        ['the way never came to the part: it goes', ['X', ['X>L1__a', 'never@L1__c'], ['X>L1__a', 'L1__a>L1__b']], ['X>L1__a', 'L1__a>L1__b']],
        ['a world without levels: by the visits of the region', ['X', ['X>Y', 'one@Y', 'Y>X', 'X>Y', 'two@Y', 'Y>Z'], ['X>Y', 'Y>X', 'X>Y', 'Y>W'], { levels: false }],
            ['X>Y', 'one', 'Y>X', 'X>Y', 'two', 'Y>W']],
    ])('%s', (_what, args, want) => { expect(after(...args)).toEqual(want); });
    it('off in the middle of a level: up to the part the player is in, and nothing that was not done', () => {
        const { gs } = played(['first'], WALKED.slice(0, 4));
        gs.setLoopModeActive(false);
        const w = way(WALKED);
        expect([told(gs), gs.getLastRegionInPath()]).toEqual([[w[0], 'first', w[1], w[2], w[3]], 'L1__a']);
    });
    it('on and off again without a step: the way walked before is back, its inner steps too', () => {
        const { gs, ways } = make({ loop: false });
        gs.setPath(entries());
        gs.setCurrentRegion('L2__a');
        gs.setLoopModeActive(true);
        expect(ways()).toEqual(LEFT);
        gs.setLoopModeActive(false);
        expect([ways(), gs.getLastRegionInPath()]).toEqual([STEPS, 'L2__a']);
    });
    it('on and off in a level that was never left: the event names no room while there is a way to draw, and the player\'s when there is none', () => {
        const { gs, ways } = make({ loop: false }), events = [];
        gs.setPath(entries().slice(0, 2));
        gs.setCurrentRegion('L1__c');
        gs.eventBus = { publish: (n, d) => { if (n === 'gameState:pathUpdated') events.push([d.path.length, d.cutTo ?? null]); } };
        gs.setLoopModeActive(true);
        gs.setLoopModeActive(false);
        expect([ways(), events]).toEqual([STEPS.slice(0, 2), [[0, null], [2, null]]]);
        gs.setLoopModeActive(true);
        gs.updatePath('L2__a', 'L1__c>L2__a', 'L1__c');
        gs.beginLoopWalk('L1__c');
        events.length = 0;
        gs.setLoopModeActive(false);
        expect([ways(), events]).toEqual([[], [[0, 'L1__c']]]);
    });
});

describe('where the queue ends', () => {
    it('is the part a level is entered by, whichever part its entries are in', () => {
        const { gs } = make();
        gs.addLocationCheck('chest', 'L1__c');
        expect(gs.getLastRegionInPath()).toBe('L1__a'); // the start
        gs.updatePath('L2__b', 'door', 'L1__c');
        gs.updatePath('X', 'door', 'L2__a'); // out of another part than the one come in by: no mismatch, and nothing to warn of
        expect(console.warn).not.toHaveBeenCalled();
        gs.removeMoveAt(gs.getPath().length - 1);
        gs.addLocationCheck('other chest', 'L2__a');
        expect(gs.getLastRegionInPath()).toBe('L2__b');
    });
    it('a queue may begin with an entry in any part of the start level, and in no other level', () => {
        const { gs, refused } = make();
        expect(gs.addLocationCheck('chest', 'L2__a')).toBe(false);
        expect(gs.addLocationCheck('chest', 'L1__c')).not.toBe(false);
        expect([gs.getPath().length, refused.length]).toEqual([1, 1]);
    });
});
