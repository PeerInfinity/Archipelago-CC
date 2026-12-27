/**
 * Idle Loops rooms keep their state until the next loop of Loops, and each queue entry has its own list (⚖ the maintainer
 * 2026-12-27, 2642d1fe). The real bridge on the real engine: what the engine resets when it reads a list is the point here.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { itemsAt, shortOf } from '../loops/expectedAmounts.js';
import { realEngineRig, engineVariables, POOL } from './realEngineRig.js';

const POTS = 'Smash Pots', LOCKS = 'Pick Locks';
const ALL = [[POTS, 5], [LOCKS, 1]];
let h;
beforeEach(async () => { h = await realEngineRig(); });

/** One visit on Playback, Instant; what it cost. The room leads on into the other one. */
const visit = (entry, list = ALL) => h.cost(() => { h.play(entry, list); h.clock(4); });

describe('rooms keep their state until the next loop', () => {
    it('A, B, A, B on Playback: pots and locks pay once, the gold and the levels go along, and no loop begins', () => {
        const first = visit('A#1');
        const gold = h.look().gold;
        const second = visit('B#1');
        expect(gold).toBeGreaterThan(0);
        expect(h.look().gold).toBe(2 * gold);
        expect(second).toBeLessThan(first);          // the levels came along
        expect(first - second).toBeLessThan(first / 10); // and that is all: B was full
        const again = [visit('A#2'), visit('B#2')];
        expect(Math.min(...again)).toBeGreaterThan(3 * first); // nothing left in either
        expect(h.look().gold).toBe(2 * gold);
        expect([h.loops, h.moves]).toEqual([0, ['A>B', 'B>A', 'A>B', 'B>A']]);
    });

    it('gold from one room buys in the next, and Loops counts it: the bag is empty at a new loop, and a playback empties nothing', () => {
        expect(h.kept).toEqual([{ substrateId: 'omsi', kept: {} }]);
        visit('A#1');
        const { gold } = h.look();
        visit('B#1', [['Buy Glasses', 1]]);
        expect(h.look().gold).toBe(gold - 10);
        const items = h.sent.filter(([name]) => name === 'substrate:itemsChanged').map(([, data]) => data);
        expect(items.filter((d) => d.wiped)).toEqual([]);
        const bag = new Map([['omsi', {}]]);
        const played = (gold_) => ({ game: 'omsi', played: { annotations: { mana: { net: 0, min: 0 }, items: { 'omsi/gold': { net: gold_, min: Math.min(0, gold_) } } } } });
        const buys = played(-10).played;
        const why = (...before) => shortOf(buys, { mana: 1, itemCount: itemsAt(before, bag) }).map((s) => [s.key, s.needs, s.expected]);
        expect(why()).toEqual([['omsi/gold', 10, 0]]);
        expect(why(played(gold))).toEqual([]);
    });

    it('the next loop: full rooms, an empty bag, first levels, and the same cost as before', () => {
        const first = visit('A#1');
        visit('B#1');
        visit('A#2');
        h.newLoop();
        expect(h.look()).toMatchObject({ pots: 5, locks: 1, gold: 0, dex: 0, left: POOL });
        expect(visit('A#1')).toBe(first);
        expect(h.look()).toMatchObject({ pots: 5, locks: 1 }); // B, put away in the loop before
    });

    it('the price of supplies belongs to the room, and to the loop', () => {
        h.ev('towns[0].suppliesCost = 180; 1');
        h.enter('B');
        expect(h.look().supplies).toBe(300);
        h.enter('A');
        expect(h.look().supplies).toBe(180);
        h.enter('B');
        h.newLoop();
        expect(h.look().supplies).toBe(300);
    });

    it('left in the middle: used pots stay used, the steps not played are neither played nor paid', () => {
        h.manual('A#1');
        h.write([POTS, 5]);
        h.pressPlay();
        h.clock(25);
        const { pots } = h.look();
        const had = h.pool;
        expect(pots).toBeGreaterThan(0);
        expect(pots).toBeLessThan(5);
        h.enter('B');
        h.closed();
        h.clock(20);
        expect(h.pool).toBe(had);
        h.enter('A');
        h.manual('A#2');
        expect(h.look()).toMatchObject({ pots, list: [] });
    });

    it('reading a list changes no value of the engine but its list: a value added to the engine is found here', () => {
        h.manual('A#1');
        h.write(['Wander', 2]);
        const names = engineVariables().filter((n) => { try { h.ev(n); return true; } catch { return false; } });
        const plainOnes = names.filter((n) => !['view', 'actions', 'towns'].includes(n)
            && h.ev(`typeof ${n} !== 'function' && !(${n} instanceof Set) && !(${n} instanceof Map)`));
        expect(plainOnes.length).toBeGreaterThan(50);
        // Something in each, so that a reset shows.
        for (const n of plainOnes) {
            h.ev(`try { if (typeof ${n} === 'number') ${n} = ${n} * 2 + 3; else if (typeof ${n} === 'boolean' && '${n}' !== 'gameIsStopped') ${n} = true;
                else if (${n} === '') ${n} = 'x'; else if (Array.isArray(${n}) && !${n}.length) ${n}.push('x'); } catch { /* a constant */ } 1`);
        }
        h.ev(`curTown = 0; shouldRestart = false; timer = 77; timeNeeded = 7777;
            for (const t of towns) for (const k of Object.keys(t)) if (typeof t[k] === 'number' && k !== 'index') t[k] += 3;
            for (const k of Object.keys(resources)) if (typeof resources[k] === 'number') resources[k] += 3; 1`);
        const look = () => JSON.parse(h.ev(`JSON.stringify({ ${plainOnes.join(', ')},
            ofTowns: towns.map((t) => Object.fromEntries(Object.entries(t).filter(([, v]) => typeof v !== 'object' && typeof v !== 'function'))) })`));
        const before = look();
        h.play('A#1', [['Wander', 1]], false);
        expect(h.look().running[0]).toBe('Wander');
        expect(look()).toEqual(before);
        h.ev('actions.restart(); 1'); // the engine's own way does change them, or this row would prove nothing
        expect(look()).not.toEqual(before);
    });
});

describe('each queue entry has its own list', () => {
    it('two visits of A and one of B: each its own, a new entry an empty one, and all found again after a new loop', () => {
        h.manual('A#1');
        h.write([POTS, 1]);
        h.enter('B');
        h.manual('B#1');
        expect(h.look().list).toEqual([]);
        h.write([LOCKS, 1]);
        h.enter('A');
        h.manual('A#2');
        expect(h.look().list).toEqual([]);
        h.write([POTS, 3]);
        h.newLoop();
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x1`]);
        h.enter('B');
        h.manual('B#1');
        expect(h.look().list).toEqual([`${LOCKS} x1`]);
        h.enter('A');
        h.manual('A#2');
        expect(h.look().list).toEqual([`${POTS} x3`]);
    });

    it.each([['Manual', () => h.manual('A#1')], ['Playback', () => h.play('A#1', [[LOCKS, 1]])]])(
        'the name comes a moment after the room, with %s: an empty list until then, nothing runs, nothing is paid', (_mode, begin) => {
            h.manual('A#1');
            h.write([POTS, 2]);
            h.enter('B');
            h.manual('B#1');
            h.write([LOCKS, 1]);
            h.pressPlay();
            h.instant(true);
            h.closed();
            h.enter('A');
            const had = h.pool;
            h.clock(10);
            expect(h.look()).toMatchObject({ list: [], pots: 5, locks: 1 });
            expect(h.pool).toBe(had);
            expect(h.loops).toBe(0);
            begin();
            if (_mode === 'Manual') expect(h.look().list).toEqual([`${POTS} x2`]);
            else { h.clock(4); expect(h.moves).toEqual(['A>B']); }
        });

    it('another entry of the same room, without a load between them, begins with an empty list too', () => {
        h.manual('A#1');
        h.write([POTS, 2]);
        h.manual('A#2');
        expect(h.look().list).toEqual([]);
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x2`]);
    });

    it('a recording leaves the list written by hand alone; back on Manual it is there', () => {
        h.manual('A#1');
        h.write([POTS, 3]);
        h.closed();
        visit('A#1', [[LOCKS, 1]]);
        expect(h.moves).toEqual(['A>B']);
        h.newLoop();
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x3`]);
    });

    it('so does the Bot, whose work begins before the entry is named', () => {
        h.manual('A#1');
        h.write([POTS, 3]);
        h.closed();
        h.newLoop();
        h.walkToExit();
        h.bot('A#1');
        h.clock(6);
        expect(h.moves).toEqual(['A>B']);
        h.newLoop();
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x3`]);
    });

    it('Loop mode off: a room has one list; the first entry played there takes it over, the second gets an empty one', () => {
        h.off();
        h.write([POTS, 2]);
        h.enter('B');
        h.write([LOCKS, 2]);
        h.enter('A');
        h.off();
        expect(h.look().list).toEqual([`${POTS} x2`]);
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x2`]);
        h.enter('B');
        h.manual('B#1');
        expect(h.look().list).toEqual([`${LOCKS} x2`]);
        h.enter('A');
        h.manual('A#2');
        expect(h.look().list).toEqual([]);
    });
});

describe('the list keeps its exit step (⚖ the maintainer 2026-12-27, ee637048)', () => {
    const go = (...list) => { h.write(...list); h.pressPlay(); };

    it('with Play pressed the next loops play the room and leave it by themselves, each paid once', () => {
        h.manual('A#1');
        const cost = [h.cost(() => { go(...ALL, [h.door(), 1]); h.clock(150); })];
        for (let n = 0; n < 3; n += 1) {
            h.newLoop();
            cost.push(h.cost(() => { h.manual('A#1'); h.clock(150); }));
        }
        expect(h.moves).toEqual(['A>B', 'A>B', 'A>B', 'A>B']);
        expect(new Set(cost).size).toBe(1);
        expect(cost[0]).toBeGreaterThan(0);
        expect(h.loops).toBe(3); // no other than those three
    });

    it('stopped: the list waits, with its exit step', () => {
        h.manual('A#1');
        h.write([POTS, 2], [h.door(), 1]);
        const door = h.door();
        h.newLoop();
        h.manual('A#1');
        expect(h.cost(() => h.clock(20))).toBe(0);
        expect(h.look()).toMatchObject({ list: [`${POTS} x2`, `${door} x1`], stopped: true });
        expect(h.moves).toEqual([]);
    });

    it('two entries of one room leave by different exits, each by its own, whatever the queue wants', async () => {
        h = await realEngineRig({ secondDoor: 'C' });
        const [toB, toC] = h.doors();
        h.manual('A#1');
        h.write([POTS, 1], [toB, 1]);
        h.enter('B');
        h.enter('A');
        h.manual('A#2');
        h.write([POTS, 1], [toC, 1]);
        h.pressPlay();
        h.newLoop();
        h.manual('A#1');
        h.clock(20);
        h.enter('A');
        h.manual('A#2');
        h.clock(20);
        expect(h.moves).toEqual(['A>B', 'A>C']);
    });

    it('a step behind the exit step is never played and never paid, and stays in the list', () => {
        h.manual('A#1');
        const door = h.door();
        const plain = h.cost(() => { go([POTS, 1], [door, 1]); h.clock(30); });
        h.newLoop();
        h.manual('A#1');
        h.write([POTS, 1], [door, 1], [LOCKS, 1]);
        h.newLoop();
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x1`, `${door} x1`, `${LOCKS} x1`]);
        expect(h.cost(() => h.clock(40))).toBe(plain);
        h.enter('A');
        expect(h.look()).toMatchObject({ pots: 4, locks: 1 });
    });

    it('a recording is played: the list keeps its exit, and the recording has none in it', () => {
        h.manual('A#1');
        const door = h.door();
        h.write([POTS, 3], [door, 1]);
        h.closed();
        visit('A#1', [[LOCKS, 1]]);
        const recorded = h.sent.filter(([name]) => name === 'omsi:visitRecording').at(-1)[1];
        expect(recorded.actions.map((a) => a.name)).toEqual([LOCKS]);
        h.newLoop();
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x3`, `${door} x1`]);
    });

    it('taken out, it stays out', () => {
        h.manual('A#1');
        h.write([POTS, 1], [h.door(), 1]);
        h.newLoop();
        h.manual('A#1');
        h.ev('actions.removeAction(1); 1');
        h.newLoop();
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x1`]);
    });
});

describe('a world whose rooms are not split (no `omsiRegion`)', () => {
    beforeEach(async () => { h = await realEngineRig({ ownRooms: false }); });

    it('Loop mode off: one list for the whole world, and it runs on over a change of region', () => {
        h.off();
        h.write([POTS, 5]);
        h.pressPlay();
        h.clock(15);
        const { pots } = h.look();
        expect(pots).toBeLessThan(5);
        const steps = h.ev('actions.current[0].loopsLeft');
        h.enter('B');
        h.off();
        expect(h.look()).toMatchObject({ list: [`${POTS} x5`], running: [POTS], stopped: false, pots });
        expect(h.ev('actions.current[0].loopsLeft')).toBe(steps); // not begun again
        h.enter('A');
        expect(h.look().list).toEqual([`${POTS} x5`]);
    });

    it('Loop mode on: each entry its own list, the first takes the world\'s over', () => {
        h.off();
        h.write([POTS, 2]);
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x2`]);
        h.enter('B');
        h.manual('B#1');
        expect(h.look().list).toEqual([]);
        h.write([LOCKS, 1]);
        h.enter('A');
        h.manual('A#1');
        expect(h.look().list).toEqual([`${POTS} x2`]);
    });
});

describe('other rules are loaded', () => {
    it('nothing goes along: empty lists, an empty bag, first levels, full rooms, and the lists work as before', () => {
        h.manual('A#1');
        h.write([POTS, 3]);
        h.closed();
        visit('A#1');
        visit('B#1');
        expect(h.look().gold).toBeGreaterThan(0);
        h.newWorld();
        h.enter('A');
        expect(h.look()).toMatchObject({ gold: 0, dex: 0, supplies: 300, list: [] });
        h.explore();
        h.manual('A#1');
        expect(h.look().list).toEqual([]);
        h.write([POTS, 1]);
        h.enter('B');
        h.manual('B#1');
        expect(h.look().list).toEqual([]);
        h.enter('A');
        h.manual('A#1');
        expect(h.look()).toMatchObject({ list: [`${POTS} x1`], pots: 5 });
        expect(h.loops).toBe(0); // and Loops is not told of a loop
    });
});

describe('what stays as it was', () => {
    it('an empty list stops the game: steps added one by one do not run before Play', () => {
        h.manual('A#1');
        h.write([POTS, 1]);
        h.pressPlay();
        h.enter('B');
        h.manual('B#1');
        expect(h.look().stopped).toBe(true);
        const had = h.pool;
        h.add(POTS, 1);
        h.clock(20);
        h.add(LOCKS, 1);
        h.clock(20);
        expect([h.pool, h.loops, h.look().pots]).toEqual([had, 0, 5]);
        h.pressPlay();
        h.clock(5);
        expect(h.pool).toBeLessThan(had);
        expect(h.look().running).toEqual([POTS, LOCKS]);
    });

    it.each([['in the next loop, to the list that was kept', () => { h.newLoop(); h.manual('A#1'); }], ['in the same visit', () => {}]])(
        'a step added before the list has begun is played too: the exit %s', (_when, begin) => {
            h.manual('A#1');
            h.write([POTS, 1]);
            begin();
            expect(h.look().list).toEqual([`${POTS} x1`]);
            const { loops } = h;
            h.add(h.door(), 1);
            h.pressPlay();
            h.clock(30);
            expect([h.moves, h.loops]).toEqual([['A>B'], loops]);
        });

    it('it does not start a stopped game, and a game with a list goes on', () => {
        for (const [room, entry] of [['A', 'A#1'], ['B', 'B#1']]) {
            h.enter(room);
            h.manual(entry);
            expect(h.look().stopped).toBe(true);
            h.write([POTS, 1]);
        }
        h.pressPlay();
        h.enter('A');
        h.manual('A#1');
        expect(h.look().stopped).toBe(false);
    });

    it('a list in which nothing can be done only waits, also after work in another room', () => {
        visit('A#1', [[POTS, 1]]);
        h.manual('B#1');
        h.write(['Buy Glasses', 1]);
        h.ev('resources.gold = 0; 1');
        h.pressPlay();
        const { left } = h.look();
        expect(h.cost(() => h.clock(30))).toBe(0);
        expect([h.loops, h.look().left]).toEqual([0, left]);
    });

    it('the game\'s Restart before any step of the room begins no loop; after a step it does', () => {
        visit('A#1', [[POTS, 4]]);
        visit('B#1', [[POTS, 1]]);
        h.manual('A#2');
        h.gameRestart();
        h.clock();
        expect([h.loops, h.look().pots]).toEqual([0, 1]);
        h.write([POTS, 1]);
        h.pressPlay();
        h.clock(3);
        h.gameRestart();
        h.clock();
        expect([h.loops, h.look().pots]).toEqual([1, 5]);
    });

    it('a new loop does not start a stopped game either, also out of a room with an empty list', () => {
        h.manual('A#1');
        h.write([POTS, 1]);
        h.enter('B');
        h.manual('B#1');
        h.newLoop();
        h.manual('A#1');
        expect(h.look()).toMatchObject({ stopped: true, list: [`${POTS} x1`] });
    });

    it('Play stays pressed over a new loop', () => {
        h.manual('A#1');
        h.write([POTS, 1]);
        h.pressPlay();
        h.newLoop();
        h.manual('A#1');
        expect(h.look().stopped).toBe(false);
    });

    it('the game counts one loop for each loop of Loops, however many rooms it had', () => {
        const { gameLoops } = h.look();
        visit('A#1');
        visit('B#1');
        visit('A#2');
        h.newLoop();
        expect(h.look().gameLoops).toBe(gameLoops + 1);
        h.newLoop(); // nothing was done in this one
        expect(h.look().gameLoops).toBe(gameLoops + 1);
        h.manual('A#1');
        h.write([POTS, 1]);
        h.pressPlay();
        h.clock(20); // through its list: the game ends this one itself
        expect(h.look().gameLoops).toBe(gameLoops + 1 + h.loops - 2);
        expect(h.loops).toBeGreaterThan(2);
    });
});

describe('Instant', () => {
    /** Plays `list` on Instant with the page's own way of queueing its redraws; how many the bridge took out as repeated. */
    const collapsed = async (list, explored) => {
        const h = await realEngineRig();
        h.ev(`view.requests = {};
            view.requestUpdate = (what, target) => { const l = (view.requests[what] ??= []); if (!l.includes(target)) l.push(target); };
            view.update = () => { for (const l of Object.values(view.requests)) l.length = 0; };
            towns[0].expWander = ${explored}; adjustAll(); view.update(); 1`);
        const count = () => h.ev('__omsiBridge.getDebugState().clockStats.pumpViewRequestsCollapsed');
        h.newLoop();
        const before = count();
        h.play('A#1', list);
        h.clock(4);
        expect(h.moves).toEqual(['A>B']);
        return count() - before;
    };

    it('redraws of the page that repeat are asked for once; a list that repeats none has none taken out', async () => {
        expect(await collapsed([['Wander', 3]], 4900)).toBeGreaterThan(0);
        expect(await collapsed([[POTS, 5]], 5500)).toBeGreaterThan(0);
        expect(await collapsed([['Wander', 1]], 5300)).toBe(0);
    });
});
