/**
 * No move between two parts of one level is in the Loops queue (⚖ the maintainer 2026-12-30, 8c2c707a), whoever writes the path; outside
 * Loop mode the path keeps every step. The part a level is entered by stays known.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from './state.js';

const levelOf = (r) => r.split('__')[0];
const LEVELS = { keyOf: levelOf, startsIn: (e) => e.sourceRegion };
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
        it(`${name}: the same region is numbered on, though the moves inside its level are gone`, () => {
            const { gs } = make();
            write(gs);
            const seen = new Map([['L1__a', 1]]);
            for (const e of gs.getPath()) {
                seen.set(e.destinationRegion, (seen.get(e.destinationRegion) ?? 0) + 1);
                expect(e.instanceNumber).toBe(seen.get(e.destinationRegion));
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
