/** The Loops queue as a list of blocks (`queueBlocks.js`): the rules by name, and random edits against rules checked on their own. */
import { describe, expect, it } from 'vitest';
import { NO_LEVELS } from '../loops/levelBlocks.js';
import { stepIdOf } from './pathEntry.js';
import { QueueBlocks, entriesOf } from './queueBlocks.js';

const move = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}>${to}`, instanceNumber: 1 });
const check = (region, locationName) => ({ type: 'locationCheck', locationName, sourceRegion: region, instanceNumber: 1 });
/** `L.a` and `L.b` are two parts of the level L. */
const LEVELS = { ...NO_LEVELS, groups: new Map([['L', ['L.a', 'L.b']]]), keyOf: (region) => region.split('.')[0] };
const pay = (region, name) => ({ type: 'customAction', actionName: name, params: {}, sourceRegion: region, instanceNumber: 1 });
const nameOf = (entry) => (entry.type === 'regionMove' ? `>${entry.destinationRegion}` : entry.locationName ?? entry.actionName);

/** `'O.c1 B O'` from O: a move into each room named, `.x` a check there. */
function build(plan, start = 'O') {
    let room = start;
    const path = [];
    plan.split(' ').forEach((word, i) => {
        const [to, ...checks] = word.split('.');
        if (i > 0 || to !== start) { path.push(move(room, to)); room = to; }
        for (const c of checks) path.push(check(room, c));
    });
    return QueueBlocks.of(path, start);
}
/** Each block as `room(number)[entries]`, `~` for one that is passed over. */
const shown = (list, play) => {
    const off = list.offWay(play);
    return list.blocks.map((b) => `${off.has(b) ? '~' : ''}${list.roomOf(b)}${b.number > 1 ? `(${b.number})` : ''}[${entriesOf(b).map(nameOf).join(' ')}]`).join(' ');
};
const step = (list, name, nth = 0) => stepIdOf(list.path().filter((e) => nameOf(e) === name)[nth]);
/** The steps in the order they are played, each by its name. */
function played(list) {
    const names = new Map(list.path().map((e) => [stepIdOf(e), nameOf(e)])), order = [];
    for (let id = list.firstStep(); id !== null; id = list.stepAfter(id)) order.push(names.get(id));
    return order.join(' ');
}

describe('the way', () => {
    it('each way out leads to the block right behind it', () => {
        const list = build('O.c1 B.c2 O.c3');
        expect(shown(list)).toBe('O[c1 >B] B[c2 >O] O(2)[c3]');
        expect(played(list)).toBe('c1 >B c2 >O c3');
        expect(shown(list, { done: new Set([step(list, 'c1')]), at: step(list, '>B') })).toBe('O[c1 >B] B[c2 >O] O(2)[c3]');
    });

    it('a queue without anything in it is the first room, and nothing is played', () => {
        const list = new QueueBlocks('O');
        expect([shown(list), played(list), list.firstStep()]).toEqual(['O[]', '', null]);
    });

    it('a queue may begin behind a menu', () => {
        expect(shown(QueueBlocks.of([check('B', 'c1'), move('B', 'O')], 'Menu'))).toBe('B[c1 >O] O[]');
    });

    it('an empty block no move leads into does not take the place of the one meant', () => {
        const list = build('O Y K Y');
        list.remove(step(list, '>K'));
        expect(shown(list)).toBe('O[>Y] Y[] ~K[>Y] ~Y(2)[]');
        expect(list.endBlock()).toBe(list.blocks[1]); // what is added goes there, not behind the grey one
    });
});

describe('a way out is changed', () => {
    it('a new, empty block comes right behind; the old one stays where it is with its steps', () => {
        const list = build('O B Y D.d1');
        const old = list.blocks[3];
        list.setWayOut(list.blocks[1], move('B', 'D'));
        expect(shown(list)).toBe('O[>B] B[>D] D(2)[] ~Y[>D] D[d1]'); // the old D goes on where the new one ends
        expect(list.blocks[4]).toBe(old);
        expect(played(list)).toBe('>B >D d1');
    });

    it('the block right behind is taken when it is that room already', () => {
        const list = build('O B D.d1');
        list.remove(step(list, '>D'));
        expect(shown(list)).toBe('O[>B] B[] ~D[d1]');
        list.setWayOut(list.blocks[1], move('B', 'D'));
        expect(shown(list)).toBe('O[>B] B[>D] D[d1]');
    });

    it('a block knows the door of the last way in, and one that nothing leads to any more keeps it', () => {
        const list = build('O A B.b1');
        const b = list.blocks[2];
        expect([list.blocks[0].door, b.door]).toEqual([null, { sourceRegion: 'A', exitUsed: 'A>B' }]);
        list.setWayOut(list.blocks[1], { ...move('A', 'B'), exitUsed: 'back door' });
        expect(b.door).toEqual({ sourceRegion: 'A', exitUsed: 'back door' });
        list.remove(step(list, '>B'));
        expect(shown(list)).toBe('O[>A] A[] ~B[b1]');
        expect(b.door).toEqual({ sourceRegion: 'A', exitUsed: 'back door' });
    });

    it('the empty block that a change made goes when the way out is changed again; every other empty one stays', () => {
        const list = build('O Y');
        list.setWayOut(list.blocks[0], move('O', 'W'));
        expect(shown(list)).toBe('O[>W] W[] ~Y[]');
        list.setWayOut(list.blocks[0], move('O', 'K'));
        expect(shown(list)).toBe('O[>K] K[] ~Y[]');
        list.add(list.blocks[1], check('K', 'k1'));
        list.setWayOut(list.blocks[0], move('O', 'W'));
        expect(shown(list)).toBe('O[>W] W(2)[] ~K[k1] ~Y[]');
    });

    it('the move keeps its id and takes nothing over from the one before; the same way out again changes nothing', () => {
        const list = build('O Y');
        const id = step(list, '>Y');
        const paid = pay('O', 'boat');
        expect(list.setWayOut(list.blocks[0], move('O', 'W'), [paid])).toBe(true);
        expect(list.path()).toEqual([paid, move('O', 'W')]);
        expect(step(list, '>W')).toBe(id);
        const before = shown(list);
        expect(list.setWayOut(list.blocks[0], move('O', 'W'), [pay('O', 'boat')])).toBe(false);
        expect(shown(list)).toBe(before);
    });

    it('a number is not given twice', () => {
        const list = build('O B');
        list.remove(step(list, '>B'));
        expect(shown(list)).toBe('O[]');
        list.setWayOut(list.blocks[0], move('O', 'B'));
        expect(shown(list)).toBe('O[>B] B(2)[]');
    });

    it('a move between two parts of one room is no entry of the queue, and an error', () => {
        const list = new QueueBlocks('L.a', LEVELS);
        expect(() => list.setWayOut(list.blocks[0], move('L.a', 'L.b'))).toThrow(/inside L/);
        list.setWayOut(list.blocks[0], move('L.a', 'O'));
        list.setWayOut(list.blocks[1], move('O', 'L.b'));
        expect(shown(list)).toBe('L[>O] O[>L.b] L(2)[]');
        expect(list.blocks[2].region).toBe('L.b');
    });
});

describe('a step is taken out', () => {
    it('with a way out, its paid moves go, and the empty block it led to', () => {
        const list = build('O.c1');
        list.setWayOut(list.blocks[0], move('O', 'Y'), [pay('O', 'boat')]);
        expect(shown(list)).toBe('O[c1 boat >Y] Y[]');
        list.remove(step(list, 'boat'));
        expect(shown(list)).toBe('O[c1]');
    });

    it('a grey block goes with its last step, the first block never', () => {
        const list = build('O.c1 B.c2');
        list.remove(step(list, '>B'));
        expect(shown(list)).toBe('O[c1] ~B[c2]');
        list.remove(step(list, 'c1'));
        expect(shown(list)).toBe('O[] ~B[c2]');
        list.remove(step(list, 'c2'));
        expect(shown(list)).toBe('O[]');
        expect(list.remove(12345678)).toBe(false);
    });

    it('a block that a move leads into stays, empty', () => {
        const list = build('O B.c1');
        list.remove(step(list, 'c1'));
        expect(shown(list)).toBe('O[>B] B[]');
    });
});

describe('two blocks of one room in a row (⚖ the maintainer 2026-12-30, d88f2199)', () => {
    const twice = () => {
        const list = build('O.c1 B.b1 O.c2');
        list.remove(step(list, '>B'));
        return list;
    };

    it('after the ✕ on the way between them both stay, and are played one after the other', () => {
        const list = twice();
        expect(shown(list)).toBe('O[c1] ~B[b1 >O] O(2)[c2]');
        expect(played(list)).toBe('c1 c2');
        expect(list.endBlock()).toBe(list.blocks[2]);
        const [c1, c2] = [step(list, 'c1'), step(list, 'c2')];
        expect([...list.offWay({ done: new Set([c1]), at: c2 })].map(([b, word]) => [b.region, word])).toEqual([['B', 'skipped']]);
    });

    it('with a move out of the first one the second is passed over', () => {
        const list = twice();
        list.setWayOut(list.blocks[0], move('O', 'Y'));
        expect(shown(list)).toBe('O[c1 >Y] Y[] ~B[b1 >O] ~O(2)[c2]');
        expect(played(list)).toBe('c1 >Y');
    });

    it('unless the way comes back to that room', () => {
        const list = twice();
        list.setWayOut(list.blocks[0], move('O', 'Y'));
        list.setWayOut(list.blocks[1], move('Y', 'O'));
        expect(shown(list)).toBe('O[c1 >Y] Y[>O] O(3)[] ~B[b1 >O] O(2)[c2]');
        expect(played(list)).toBe('c1 >Y >O c2');
    });
});

describe('what is added at the end', () => {
    it('comes right behind the end of the way, not below the grey blocks; those can fit again', () => {
        const list = build('O Y W.w1');
        list.remove(step(list, '>W'));
        expect(shown(list)).toBe('O[>Y] Y[] ~W[w1]');
        list.append([check('Y', 'y1'), move('Y', 'K'), move('K', 'W')]);
        expect(shown(list)).toBe('O[>Y] Y[y1 >K] K[>W] W[w1]');
        list.append([check('W', 'w2')]);
        expect(shown(list)).toBe('O[>Y] Y[y1 >K] K[>W] W[w1 w2]');
    });

    it('an entry of another room gets a block there, and is passed over', () => {
        expect(shown(QueueBlocks.of([check('O', 'c1'), check('B', 'b1'), check('B', 'b2')], 'O'))).toBe('O[c1] ~B[b1 b2]');
    });

    it('two entries of another room, one after the other: one block, in the order they came; a program\'s plan gets one of its own', () => {
        const list = build('O.c1');
        list.append([check('B', 'c2')]);
        list.append([check('B', 'c3')]);
        expect(shown(list)).toBe('O[c1] ~B[c2 c3]');
        list.append([check('B', 'c4')], { joins: false });
        expect(shown(list)).toBe('O[c1] ~B(2)[c4] ~B[c2 c3]');
    });

    it('a path that all fits comes back out as it went in, the very same entries', () => {
        const path = build('O.c1 B.c2 O.c3 Y').path();
        const again = QueueBlocks.of(path, 'O').path();
        expect(again.length).toBe(path.length);
        again.forEach((entry, i) => expect(entry).toBe(path[i]));
    });
});

describe('the number of a block in a level', () => {
    it('is the highest one standing and one more; elsewhere a number is not given twice', () => {
        const numbers = (away, home) => {
            const list = new QueueBlocks('O', LEVELS);
            list.append([move('O', away), move(away, home), move(home, away)]);
            list.remove(stepIdOf(list.path().at(-1)));
            list.setWayOut(list.endBlock(), move(home, away));
            return list.blocks.map((b) => `${list.roomOf(b)}${b.number}`).join(' ');
        };
        expect(numbers('L.a', 'B')).toBe('O1 L1 B1 L2');
        expect(numbers('A', 'B')).toBe('O1 A1 B1 A3');
    });
});

describe('a game whose own paid move leaves the room', () => {
    // P and Q are places of two nodes each. `go_Q` leaves P and leads to Q; `go_far` leads where only the game knows.
    const paid = (name, from = 'P.1') => pay(from, name);
    const place = (region) => /^[PQ]\./.test(region);
    const PLACES = { groups: new Map([['P', ['P.1', 'P.2']], ['Q', ['Q.1', 'Q.2']]]), keyOf: (region) => region.split('.')[0],
        endsBlock: (e) => e?.actionName?.startsWith('go_') === true, leadsTo: (e) => ({ go_Q: 'Q.1', go_P: 'P.1' })[e?.actionName] ?? null,
        startsIn: (e) => (e.type === 'regionMove' && place(e.sourceRegion) && place(e.destinationRegion) ? e.destinationRegion : e.sourceRegion) };
    const of = (...path) => QueueBlocks.of(path, 'P.1', { ...NO_LEVELS, ...PLACES });

    it('leads to a block right behind, with or without a plain move after it', () => {
        expect(shown(of(check('P.1', 'p1'), paid('go_Q'), check('Q.2', 'q1')))).toBe('P[p1 go_Q] Q[q1]');
        const list = of(check('P.1', 'p1'), paid('go_Q'), move('P.1', 'Q.2'), check('Q.2', 'q1'), paid('go_P', 'Q.1'), move('Q.2', 'P.1'));
        expect(shown(list)).toBe('P[p1 go_Q >Q.2] Q[q1 go_P >P.1] P(2)[]');
        expect(played(list)).toBe('p1 go_Q >Q.2 q1 go_P >P.1');
    });

    it('added where a grey block of the other place stands right behind: the plain move is part of the way out, not a step there', () => {
        const list = of(paid('go_Q'), move('P.1', 'Q.2'), check('Q.2', 'q1'));
        list.remove(step(list, 'go_Q'));
        list.append([paid('go_Q'), move('P.1', 'Q.1')]);
        expect(shown(list)).toBe('P[go_Q >Q.1] Q[q1]');
    });

    it('with either of the two the whole way out goes', () => {
        for (const name of ['go_Q', '>Q.2']) {
            const list = of(check('P.1', 'p1'), paid('go_Q'), move('P.1', 'Q.2'), check('Q.2', 'q1'));
            list.remove(step(list, name));
            expect(shown(list)).toBe('P[p1] ~Q[q1]');
        }
    });

    it('a plain move without its paid one does not leave the room it starts in: it waits for the player in the other', () => {
        expect(shown(of(check('P.1', 'p1'), move('P.1', 'Q.2'), check('Q.2', 'q1')))).toBe('P[p1] ~Q[>Q.2 q1]');
    });

    it('where only the game knows where it leads, what follows fits', () => {
        const list = of(check('P.1', 'p1'), paid('go_far'), check('O', 'o1'));
        expect(shown(list)).toBe('P[p1 go_far] O[o1]');
        expect(played(list)).toBe('p1 go_far o1');
    });

    it('... also in the room it left: nothing is lost, and the order stays, in one go or one by one, for a click and for a program', () => {
        const entries = [paid('go_far'), check('P.1', 'p1'), paid('go_far'), paid('go_Q'), check('Q.2', 'q1')];
        for (const joins of [true, false]) {
            const list = of();
            for (const entry of entries) list.append([entry], { joins });
            for (const l of [list, of(...entries)]) {
                expect(shown(l)).toBe('P[go_far] P(2)[p1 go_far] P(3)[go_Q] Q[q1]');
                expect(played(l)).toBe('go_far p1 go_far go_Q q1');
            }
        }
    });

    it('an entry of another room does not take the place of a way out that stands there', () => {
        const list = of(move('P.1', 'O'), move('O', 'B'), check('B', 'b1'));
        list.remove(step(list, '>O'));
        expect(shown(list)).toBe('P[] ~O[>B] ~B[b1]');
        list.append([move('O', 'K')]);
        expect(list.path().map(nameOf).sort()).toEqual(['>B', '>K', 'b1']);
    });

    it('a paid way out takes the place of another one, and no move has the id of a paid one', () => {
        const list = of(check('P.1', 'p1'), paid('go_Q'), check('Q.2', 'q1'));
        const id = step(list, 'go_Q');
        expect(list.setWayOut(list.blocks[0], paid('go_far'))).toBe(true);
        expect(list.path().map(nameOf)).toEqual(['p1', 'go_far', 'q1']);
        list.setWayOut(list.blocks[0], paid('go_Q'));
        const again = step(list, 'go_Q');
        list.setWayOut(list.blocks[0], move('P.1', 'O'));
        expect([id, again]).not.toContain(step(list, '>O'));
    });

    it('a way out takes the place of another, and a plain one that of a paid one', () => {
        const list = of(check('P.1', 'p1'), paid('go_Q'), move('P.1', 'Q.2'), check('Q.2', 'q1'));
        list.setWayOut(list.blocks[0], move('P.2', 'O'));
        expect(shown(list)).toBe('P[p1 >O] O[] ~Q[q1]');
        list.setWayOut(list.blocks[0], move('P.1', 'Q.1'), [paid('go_Q')]);
        expect(shown(list)).toBe('P[p1 go_Q >Q.1] Q[q1]');
    });
});

describe('"Trim Path"', () => {
    /** O > B is left by another exit, so that Y and the second B stand there grey. */
    const withGrey = () => {
        const list = build('O.o1 B.b1 Y.y1 B.b2');
        list.setWayOut(list.blocks[1], move('B', 'K'));
        expect(shown(list)).toBe('O[o1 >B] B[b1 >K] K[] ~Y[y1 >B] ~B(2)[b2]');
        return list;
    };
    const at = (i) => {
        const list = withGrey(), block = list.blocks[i];
        const taken = list.trimmedBy(block)?.map(nameOf).join(' ') ?? null;
        return [list.trim(block), taken, shown(list)];
    };

    it('at the first block everything goes, and the numbers begin anew', () => {
        expect(at(0)).toEqual([true, 'o1 >B b1 >K y1 >B b2', 'O[]']);
        const list = withGrey();
        list.trim(list.blocks[0]);
        list.append([move('O', 'B')]);
        expect(shown(list)).toBe('O[>B] B[]');
    });

    it('at the first block of a queue that began behind a menu: it is the loop\'s start again', () => {
        const list = QueueBlocks.of([check('B', 'c1'), move('B', 'O')], 'Menu');
        list.trim(list.blocks[0]);
        expect(shown(list)).toBe('Menu[]');
    });

    it('in the middle: what is done there and all behind it goes, grey or not', () => {
        expect(at(1)).toEqual([true, 'b1 >K y1 >B b2', 'O[o1 >B] B[]']);
        expect(at(2)).toEqual([true, 'y1 >B b2', 'O[o1 >B] B[b1 >K] K[]']);
    });

    it('at a grey block that a move leads into: what stands before it stays', () => {
        expect(at(4)).toEqual([true, 'b2', 'O[o1 >B] B[b1 >K] K[] ~Y[y1 >B] ~B(2)[]']);
    });

    it('at a grey block that no move leads into: nothing, its room has no such button (⚖ the maintainer 2026-12-29)', () => {
        expect(at(3)).toEqual([false, null, 'O[o1 >B] B[b1 >K] K[] ~Y[y1 >B] ~B(2)[b2]']);
    });

    it('at the second of two blocks of one room in a row: the way ends in the first', () => {
        const list = build('O.c1 B.b1 O.c2 Y');
        list.remove(step(list, '>B'));
        list.trim(list.blocks[2]);
        expect(shown(list)).toBe('O[c1] ~B[b1 >O] ~O(2)[]');
        const alone = build('O.c1 B.b1 O.c2');
        alone.remove(step(alone, '>B'));
        alone.remove(step(alone, '>O'));
        expect(alone.trim(alone.blocks[2])).toBe(true); // no move leads into it, so it goes too
        expect(shown(alone)).toBe('O[c1] ~B[b1]');
    });

    it('a number that went is given again, one that still stands is not', () => {
        const list = build('O B O B');
        list.trim(list.blocks[2]);
        list.append([move('O', 'B')]);
        expect(shown(list)).toBe('O[>B] B[>O] O(2)[>B] B(2)[]');
    });
});

describe('the answer that the panels and the player read (equal to today\'s for a queue nobody edited: `loops/queueBlocksResolved.test.js`)', () => {
    it('grey blocks stand in it at their place, and what is in them does not fit', () => {
        const list = build('O.o1 B.b1 Y.y1');
        list.setWayOut(list.blocks[0], move('O', 'K'));
        const { visits, fitting, indexToBlock } = list.resolved();
        expect(visits.map((v) => [v.key, v.actions.map((e) => e.index)])).toEqual([['O#1', [0, 1]], ['K#1', []], ['B#1', [2, 3]], ['Y#1', [4]]]);
        expect([...fitting]).toEqual([0, 1]);
        expect(indexToBlock.get(4)).toEqual({ region: 'Y', instance: 1, key: 'Y#1' });
        // No move leads into the grey B any more; it still knows its door.
        expect(visits[2]).toMatchObject({ entrances: [], enteredVia: { sourceRegion: 'O', exitUsed: 'O>B' } });
    });

    it('the start is not in it while nothing happens there', () => {
        expect(new QueueBlocks('O').resolved().visits).toEqual([]);
        const list = build('O B.b1');
        list.remove(step(list, '>B'));
        expect(list.resolved().visits.map((v) => v.key)).toEqual(['B#1']);
    });
});

describe('random edits: the rules hold, checked on their own', () => {
    const ROOMS = { O: ['A', 'B', 'C'], A: ['O', 'B'], B: ['O', 'A', 'C'], C: ['D', 'O'], D: ['C', 'B'] };
    /** The way by the plain words of the rule: stand in a room, look for the next block of it, do it, leave. */
    function walk(list) {
        const steps = [];
        let room = 'O', byMove = true;
        for (const b of list.blocks) {
            const own = [...b.steps, ...(b.wayOut ?? [])];
            if (b.region !== room || (own.length === 0 && !byMove)) continue;
            steps.push(...own.map(stepIdOf));
            byMove = own.at(-1)?.type === 'regionMove';
            if (byMove) room = own.at(-1).destinationRegion;
        }
        return steps;
    }

    const seen = { grey: 0, two: 0, madeGoes: 0, trimmed: 0, refused: 0 };

    it.each([1, 2, 3, 4])('seed %i', (first) => {
        let seed = first * 7919, n = 0;
        const rnd = (k) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % k; };
        for (let q = 0; q < 60; q += 1) {
            const list = new QueueBlocks('O');
            for (let k = 0; k < 20; k += 1) {
                const at = rnd(3) ? list.blocks.indexOf(list.endBlock()) : rnd(list.blocks.length);
                const block = list.blocks[at], next = list.blocks[at + 1], path = list.path();
                const before = new Map(list.blocks.map((b) => [b, entriesOf(b).map(stepIdOf)]));
                if (!rnd(12)) { // "Trim Path": all in front stays, the block is empty if it stays, nothing stands behind it
                    const may = at === 0 || !!list.blocks[at - 1].wayOut || list.way().includes(block), front = list.blocks.slice(0, at);
                    const held = list.blocks.slice(at).flatMap((b) => before.get(b));
                    expect(list.trimmedBy(block)?.map(stepIdOf) ?? null).toEqual(may ? held : null);
                    expect(list.trim(block)).toBe(may);
                    if (may && at > 0) {
                        expect(list.blocks.slice(0, at)).toEqual(front);
                        expect(list.blocks.slice(at).flatMap(entriesOf)).toEqual([]);
                        expect(list.blocks.length).toBe(list.blocks.includes(block) ? at + 1 : at);
                    }
                    if (may) expect(list.path().map(stepIdOf)).toEqual(front.flatMap((b) => before.get(b)));
                    seen[may ? 'trimmed' : 'refused'] += 1;
                    continue;
                }
                const what = rnd(6);
                let touched = block;
                if (what < 3) list.setWayOut(block, move(block.region, ROOMS[block.region][rnd(ROOMS[block.region].length)]));
                else if (what < 5 || !path.length) list.add(block, check(block.region, `c${n += 1}`));
                else {
                    const id = stepIdOf(path[rnd(path.length)]);
                    touched = list.blockOf(id);
                    list.remove(id);
                    expect(list.blockOf(id)).toBeNull();
                }
                // A way out leads to the block right behind.
                list.blocks.forEach((b, i) => { if (b.wayOut) expect(list.blocks[i + 1]?.region).toBe(b.wayOut.at(-1).destinationRegion); });
                // Every other block with something in it is still there, in the same order, with the same steps; no name twice.
                const others = [...before].filter(([b, ids]) => b !== touched && ids.length > 0);
                expect(list.blocks.filter((b) => others.some(([o]) => o === b))).toEqual(others.map(([b]) => b));
                for (const [b, ids] of others) expect(entriesOf(b).map(stepIdOf)).toEqual(ids);
                expect(new Set(list.blocks.map((b) => `${b.region}#${b.number}`)).size).toBe(list.blocks.length);
                // It is played as the plain words say.
                const order = [];
                for (let id = list.firstStep(); id !== null; id = list.stepAfter(id)) order.push(id);
                expect(order).toEqual(walk(list));
                if (what < 3 && next?.made && !list.blocks.includes(next)) seen.madeGoes += 1;
            }
            if (list.offWay().size) seen.grey += 1;
            if (list.way().some((b, i, way) => i > 0 && !way[i - 1].wayOut)) seen.two += 1;
        }
    });

    it('the edits came to every case', () => {
        for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
    });
});
