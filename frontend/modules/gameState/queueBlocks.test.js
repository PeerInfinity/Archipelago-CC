/** The Loops queue as a list of blocks (`queueBlocks.js`): the rules by name, and random edits against rules checked on their own. */
import { describe, expect, it } from 'vitest';
import { stepIdOf } from './pathEntry.js';
import { QueueBlocks, entriesOf } from './queueBlocks.js';

const move = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}>${to}`, instanceNumber: 1 });
const check = (region, locationName) => ({ type: 'locationCheck', locationName, sourceRegion: region, instanceNumber: 1 });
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

    it('a move between two parts of one room is refused: not decided', () => {
        const list = new QueueBlocks('L.a', (region) => region.split('.')[0]);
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

    it('a path that all fits comes back out as it went in, the very same entries', () => {
        const path = build('O.c1 B.c2 O.c3 Y').path();
        const again = QueueBlocks.of(path, 'O').path();
        expect(again.length).toBe(path.length);
        again.forEach((entry, i) => expect(entry).toBe(path[i]));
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

    it.each([1, 2, 3, 4])('seed %i', (first) => {
        let seed = first * 7919, n = 0;
        const rnd = (k) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % k; };
        const seen = { grey: 0, two: 0, madeGoes: 0 };
        for (let q = 0; q < 60; q += 1) {
            const list = new QueueBlocks('O');
            for (let k = 0; k < 20; k += 1) {
                const at = rnd(3) ? list.blocks.indexOf(list.endBlock()) : rnd(list.blocks.length);
                const block = list.blocks[at], next = list.blocks[at + 1], path = list.path();
                const before = new Map(list.blocks.map((b) => [b, entriesOf(b).map(stepIdOf)]));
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
        for (const count of Object.values(seen)) expect(count).toBeGreaterThan(0); // the edits came to every case
    });
});
