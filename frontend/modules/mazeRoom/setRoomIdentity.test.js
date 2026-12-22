/**
 * **WHICH ROOM IS IT?** A room's number moves with ADD, REMOVE, a move and their UNDO; its token does not
 * (`procgenCore/setEditorCore.js`, `roomTokens` / `roomBookOf`). Over real Seedling set sessions and a real world.
 *
 * ⛔ MUTANTS: the token is the op's place in the list; UNDO's or REDO's op counted as a new room; a world's `add-room`
 * counted over all parts; `remove-room` counted inside the first part.
 */
import { describe, expect, it } from 'vitest';

import { createEditSession } from '../procgenCore/editCore.js';
import {
    ROOM_KEEPING_OP_KINDS, ROOM_NUMBER_OP_KINDS, roomBookOf, roomNumberMap, roomTokens,
} from '../procgenCore/setEditorCore.js';
import { WORLD_ONLY_OP_KINDS } from '../procgenCore/worldSetAdapter.js';
import { SET_OP_KINDS as MAZE_KINDS } from './mazeSetAdapter.js';
import { SET_OP_KINDS as SEEDLING_KINDS } from '../seedlingDemo/seedlingSetAdapter.js';
import { plainSeedlingSet, roomOf, seedlingWorld } from './setRooms.testkit.js';

const PLAIN = [{ part: null, count: 4 }];

describe('the set ops that move rooms', () => {
    it('every op kind of both set adapters and of a world is in exactly one of the two lists', () => {
        const listed = [...ROOM_NUMBER_OP_KINDS, ...ROOM_KEEPING_OP_KINDS];
        expect(new Set(listed).size).toBe(listed.length);
        expect([...new Set([...MAZE_KINDS, ...SEEDLING_KINDS, ...WORLD_ONLY_OP_KINDS])].sort()).toEqual([...listed].sort());
    });

    it('an unknown kind throws, also inside a group', () => {
        expect(() => roomTokens(PLAIN, [{ op: 'swap-rooms' }])).toThrow(/swap-rooms/);
        expect(() => roomTokens(PLAIN, [{ op: 'group', label: 'x', ops: [{ op: 'swap-rooms' }] }])).toThrow(/swap-rooms/);
    });
});

/** Every room carries a width of its own, so the test can see which room it really is without asking the token. */
const marksOf = (session) => session.record().set.rooms.map((r) => r.source.record.width);

describe('a token finds the same room again', () => {
    it('over random ADD, REMOVE, moves, UNDO and REDO', () => {
        let seed = 7;
        const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
        let gone = 0;
        let moved = 0;
        for (let run = 0; run < 25; run += 1) {
            const { session, adapter } = plainSeedlingSet([20, 21, 22, 23].map((width) => roomOf({ width })));
            let mark = 23;
            const step = () => {
                const n = marksOf(session).length;
                const k = rnd(6);
                if (k === 0) {
                    mark += 1;
                    session.apply({ op: 'add-room', record: roomOf({ width: mark }), at: rnd(n + 1), name: 'same' });
                } else if (k === 1) session.apply({ op: 'remove-room', room: rnd(n) });
                else if (k === 2 && n > 1) {
                    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * 7 + run) % n) - ((b * 7 + run) % n) || a - b);
                    session.apply({ op: 'reorder', order });
                } else if (k === 3) session.redo();
                else session.undo();
            };
            for (let i = 0; i < 6; i += 1) step();
            const book = roomBookOf(session, adapter);
            const at = rnd(marksOf(session).length);
            const want = marksOf(session)[at];
            const token = book.tokens()[at];
            for (let i = 0; i < 12; i += 1) {
                step();
                const real = marksOf(session).indexOf(want);
                expect(book.numberOf(token)).toBe(real === -1 ? null : real);
                if (real === -1) gone += 1;
                else if (real !== at) moved += 1;
            }
        }
        // ⛓ the walk really went through both cases
        expect(gone).toBeGreaterThan(0);
        expect(moved).toBeGreaterThan(0);
    });

    it('ADD, UNDO, another ADD: a different room in the same place is a different token; REDO brings the same one back', () => {
        const { session, adapter } = plainSeedlingSet([roomOf(), roomOf()]);
        const book = roomBookOf(session, adapter);
        const add = (name) => session.apply({ op: 'add-room', record: roomOf(), at: 1, name });
        add('a');
        const a = book.tokens()[1];
        session.undo();
        expect(book.numberOf(a)).toBe(null);
        session.redo();
        expect(book.numberOf(a)).toBe(1);
        session.undo();
        add('b');
        expect(book.numberOf(a)).toBe(null);
    });

    it('two ADDs in one group, and one op object applied twice, are two rooms each', () => {
        const add = { op: 'add-room', at: 0 };
        expect(new Set(roomTokens(PLAIN, [{ op: 'group', label: 'p', ops: [{ op: 'add-room' }, { op: 'add-room' }] }])).size).toBe(6);
        const twice = roomTokens(PLAIN, [add, add]);
        expect(new Set(twice).size).toBe(6);
        // ⛓ with the second one undone, the first one's room is the one that stays
        expect(roomTokens(PLAIN, [add])[0]).toBe(twice[1]);
    });

    it('two rooms with one name are told apart, and a removed room\'s last name is still known', () => {
        const { session, adapter } = plainSeedlingSet([roomOf(), roomOf(), roomOf()]);
        for (const room of [1, 2]) session.apply({ op: 'set-room-field', room, field: 'name', value: 'twin' });
        const book = roomBookOf(session, adapter);
        const [, first, second] = book.tokens();
        session.apply({ op: 'set-room-field', room: 1, field: 'name', value: 'renamed' });
        book.note();
        session.apply({ op: 'remove-room', room: 1 });
        book.note();
        expect([book.numberOf(first), book.numberOf(second)]).toEqual([null, 1]);
        expect([book.nameOf(first), book.nameOf(second)]).toEqual(['renamed', 'twin']);
    });

    it('one session has one book', () => {
        const { session, adapter } = plainSeedlingSet([roomOf(), roomOf()]);
        expect(roomBookOf(session, adapter)).toBe(roomBookOf(session, adapter));
    });
});

describe('a world: `remove-room` counts over all parts, `add-room` and `reorder` inside theirs', () => {
    it.each([[['seed', 'mz']], [['mz', 'seed']]])('part order %j', (order) => {
        const { session, adapter, spans } = seedlingWorld({ order });
        const book = roomBookOf(session, adapter);
        const at = Object.fromEntries(spans().map((s) => [s.part.id, s.offset]));
        const tokens = book.tokens();
        expect(new Set(tokens).size).toBe(tokens.length);
        const seedLast = tokens[at.seed + 2];
        const mazeLast = tokens[at.mz + spans().find((s) => s.part.id === 'mz').count - 1];
        const nameAt = (n) => adapter.readCell(session.record(), n, 0).room.name;
        const [seedName, mazeName] = [seedLast, mazeLast].map((t) => nameAt(book.numberOf(t)));
        const check = () => {
            expect(nameAt(book.numberOf(seedLast))).toBe(seedName);
            expect(nameAt(book.numberOf(mazeLast))).toBe(mazeName);
        };
        const go = (op) => {
            const r = session.apply(op);
            expect(r.ok, r.description).toBe(true);
            check();
        };
        go({ op: 'remove-room', room: at.mz });
        go({ op: 'reorder', part: 'seed', order: [2, 0, 1] });
        go({ op: 'add-room', part: 'seed', record: roomOf(), at: 0, name: 'new' });
        session.undo(); check();
        session.undo(); check();
        session.undo(); check();
        expect(book.tokens()).toEqual(tokens);
    });
});

describe('the old → new number map', () => {
    it('says the new number, null for a room that is gone, and undefined for a number that named no room', () => {
        const before = roomTokens(PLAIN, []);
        const map = roomNumberMap(before, roomTokens(PLAIN, [{ op: 'remove-room', room: 1 }, { op: 'reorder', order: [2, 0, 1] }]));
        expect([0, 1, 2, 3, 4, -1].map(map)).toEqual([1, null, 2, 0, undefined, undefined]);
    });
});

describe('the starting record of a session', () => {
    it('is the record the ops start from, whatever was applied', () => {
        const adapter = { name: 'toy', apply: (r, op) => ({ ok: true, op, record: r + op.n, description: '' }), equal: Object.is };
        const session = createEditSession(adapter, 5);
        session.apply({ op: 'add', n: 2 });
        expect([session.baseRecord(), session.record()]).toEqual([5, 7]);
    });
});
