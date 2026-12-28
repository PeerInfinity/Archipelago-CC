/**
 * A gift from another game is in Idle Loops' bag once, however it comes (⚖ the maintainer 2026-12-28). A room that begins a loop
 * empties the bag, so a gift given outside goes in at the entry. The real bridge on the real engine.
 *
 * Mutants (each red): given at once outside; given before the owed loop; a number taken twice; confirmed at the arrival outside;
 * not forgotten at a loop; not forgotten at a world; the host's state, told again, forgives the loop that is owed.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { realEngineRig } from './realEngineRig.js';

let h, id;
const tell = (gift) => h.say('crossSubstrate:itemGranted', { to: 'omsi', from: 'maze', itemType: 'gold', ...gift });
const give = (count, more) => { id += 1; tell({ count, id, ...more }); return id; };
const bag = (name = 'gold') => h.ev(`resources.${name}`);
const confirmed = () => h.sent.filter(([name]) => name === 'substrate:itemArrived').map(([, d]) => d.id);
beforeEach(async () => { h = await realEngineRig(); id = 0; h.enter('Menu'); });

describe('a gift while the room is closed', () => {
    it('is in the bag and confirmed at the entry, not before', () => {
        give(3);
        expect([bag(), confirmed()]).toEqual([0, []]);
        h.enter('A');
        expect([bag(), confirmed()]).toEqual([3, [1]]);
        h.enter('B');
        expect([bag(), confirmed()]).toEqual([3, [1]]);
    });
    it('the first room of a world begins a loop of the game: the gift is still there', () => {
        h.enter('A'); h.enter('Menu');
        h.newWorld();
        give(3);
        h.enter('A');
        expect(bag()).toBe(3);
    });
    it('in every later loop too, several and in order', () => {
        h.enter('A');
        for (const loop of [1, 2]) {
            h.enter('Menu');
            h.say('gameState:loopReset', { resetCount: loop });
            give(1); give(2, { itemType: 'herbs' }); give(4);
            expect([bag(), bag('herbs')]).toEqual([loop === 1 ? 0 : 5, loop === 1 ? 0 : 2]); // what the loop before left, until the entry
            h.enter('A');
            expect([bag(), bag('herbs')]).toEqual([5, 2]);
        }
        expect(confirmed()).toEqual([1, 2, 3, 4, 5, 6]);
    });
    it('one that waits at a new loop or at another world is lost', () => {
        give(3);
        h.say('gameState:loopReset', { resetCount: 1 });
        h.enter('A');
        expect(bag()).toBe(0);
        h.enter('Menu');
        give(3);
        h.newWorld();
        h.enter('A');
        expect([bag(), confirmed()]).toEqual([0, []]);
    });
});

describe('the page of another game comes up while a new loop is owed: the host tells its state again', () => {
    const toldAgain = (loop) => h.say('omsiSubstrateWrapper:initialState', { currentMana: h.pool, maxMana: h.pool, loopResetCount: loop });
    it.each([['a gift', () => give(3)], ['an own item', () => h.ev("addResource('gold', 3)")]])('%s of the loop before is gone at the entry', (_, put) => {
        h.enter('A'); put();
        expect(bag()).toBe(3);
        h.enter('Menu');
        h.say('gameState:loopReset', { resetCount: 1 });
        toldAgain(1);
        h.enter('A');
        expect(bag()).toBe(0);
    });
    it('and at the first room of another world', () => {
        h.enter('A'); give(3); h.enter('Menu');
        h.newWorld();
        toldAgain(0);
        h.enter('A');
        expect(bag()).toBe(0);
    });
});

describe('a gift told twice', () => {
    it('counts once: outside, inside, and first outside and then inside', () => {
        give(3); tell({ count: 3, id: 1, again: true });
        h.enter('A');
        tell({ count: 3, id: 1, again: true });
        give(2); tell({ count: 2, id: 2, again: true });
        expect([bag(), confirmed()]).toEqual([5, [1, 2]]);
    });
});

describe('a gift in the room', () => {
    it('is there at once; one at a new loop belongs to the loop it came in', () => {
        h.enter('A');
        give(3);
        expect([bag(), confirmed()]).toEqual([3, [1]]);
        h.say('gameState:loopReset', { resetCount: 1 });
        expect(bag()).toBe(0);
        give(2);
        expect(bag()).toBe(2);
    });
    it('another world is loaded and no room entered yet: it waits', () => {
        h.enter('A');
        h.newWorld();
        give(3);
        expect(confirmed()).toEqual([]);
        h.enter('A');
        expect([bag(), confirmed()]).toEqual([3, [1]]);
    });
});
