/**
 * ⛓ lab-maze-pull-edits — an edit that would make a room the lab can't open again is refused when it is made
 * (`mazePressRefusal.js`; ⚖ the maintainer 2026-12-20, 77eb540a: five sentences, by exact text). Every press goes through a real edit
 * session. The committed preset's rooms are found by looking for `pulls`; nothing here is copied from their bytes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createEditSession, floodOps, group, rectCopy, rectFillOps, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { createMazeEditAdapter, mazeEditAdapter, mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { applyEdits, loadPayload, openEditSession, projectSession } from './mazeLab.js';
import { laneFrom } from './mazeMechanisms.js';
import { pressRefusalBy, pullCauseOf, roomLoadError, setRoomLoadError } from './mazePressRefusal.js';
import { buttonAt, clone, editableCopy, handRoom, presetRooms, pullsOf, walkPresses } from './mazePressWalk.fixture.js';
import { getTile, isFloor, TILE_WALL } from './mazeRoomEngine.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { serializeMazeLevel } from './procgenMaze.js';

const TRAPS_AND_PULLS = "An arrow trap can't be in the same room as a trap that pulls you in.";
const WALL_ON = (x, y) => `The trap at (${x},${y}) pulls you in, so its tile can't become a wall.`;
const EXIT_IN = (x, y) => `The trap at (${x},${y}) pulls you in from this tile, so it can't be an exit.`;
const TWO = (x, y) => `Two traps would pull you in from the same step onto (${x},${y}).`;
const UNOPENABLE = 'The lab could not open this room again after this edit, so the edit was refused.';
const NOTHING = ' Nothing was changed.';
const SENTENCES = [/^An arrow trap can't be/, /so its tile can't become a wall\.$/, /so it can't be an exit\.$/, /^Two traps would pull/, /^The lab could not open/];

const DECLARED = {
    'fixture:object/lantern': { artKey: null, base: 'marker', pack: 'fixture' },
    'fixture:object/rubble': { artKey: null, base: 'wall', pack: 'fixture', pass: 'blocked' },
};
const adapter = createMazeEditAdapter({ tileKinds: DECLARED });
const setAdapter = createMazeEditAdapter({ tileKinds: DECLARED, loadError: setRoomLoadError });
const mazePressRefusal = adapter.pressRefusal;
const { pressRefusal: _, ...rest } = adapter;
/** The base: the same adapter without the check. */
const unchecked = Object.freeze(rest);

const open = (payload, a = adapter) => createEditSession(a, deserializeMazeWorldWithKinds(clone(payload)));
const text = (w) => JSON.stringify(serializeMazeLevel(w));
const stateOf = (s) => JSON.stringify([text(s.record()), s.ops(), s.redoCount(), s.certified]);
const setTile = (x, y, tile) => ({ op: 'setTile', x, y, tile });
const setExit = (x, y) => ({ op: 'setExit', x, y, exit_id: null });
const trapOp = (w, x, y, signal = 'button_1_held') => ({ op: 'setArrowTrap', x, y, id: null, signal, fires: 'while_active', lane: laneFrom(w, x, y, 'E') });

/** One trap at (3,2) pulling from the four tiles round it, and a button at (7,4). */
const ROWS = ['##########', '#P.......X', '#........#', '#...#....#', '#........#', '##########'];
const ONE = handRoom(ROWS, { ...pullsOf([3, 2, [[2, 2], [3, 1], [4, 2], [3, 3]]]), ...buttonAt(7, 4) });
/** Two traps whose reaches share (5,2), with a wall above it; `yields` from both when asked. */
const BESIDE = (yielded, rows = ['##########', '#P..##...X', '#........#', '#.########', '##########']) => {
    const more = yielded ? { yields: [{ from: { x: 5, y: 1 }, to: { x: 5, y: 2 } }] } : {};
    return handRoom(rows, pullsOf([3, 2, [[4, 2], [5, 2]], more], [7, 2, [[6, 2], [5, 2]], more]));
};
const PULL_ROOMS = presetRooms().filter(([, p]) => p.pulls?.length).map(([id, p]) => [id, editableCopy(id, p)]);

let warned;
beforeEach(() => { warned = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { warned.mockRestore(); });

/** Press `op`: refused with exactly `said`, the session untouched byte for byte, and undo / redo as if it was never made. */
function refusedWith(s, op, said) {
    s.setCertified(true);
    const was = stateOf(s);
    const res = s.apply(op);
    expect(res).toEqual({ ok: false, applied: false, reason: expect.any(String), description: said });
    expect(stateOf(s)).toBe(was);
    return res;
}

describe('each approved sentence, through a real session', () => {
    /** ⛔ MUTANT: no check — every row of this block is accepted: red. */
    it('1: an arrow trap in a room with a trap that pulls', () => {
        const s = open(ONE);
        refusedWith(s, trapOp(s.record(), 5, 4), TRAPS_AND_PULLS);
    });
    it('2: a wall on the trap\'s tile', () => {
        refusedWith(open(ONE), setTile(3, 2, 'wall'), WALL_ON(3, 2));
    });
    it('3: an exit on a tile it pulls from, placed or moved there; its own tile and a tile beside are the loader\'s business', () => {
        const s = open(ONE);
        refusedWith(s, setExit(3, 1), EXIT_IN(3, 2));
        expect(s.apply(setExit(6, 2)).applied).toBe(true);
        refusedWith(s, { op: 'setExit', x: 2, y: 2, exit_id: s.ops()[0].exit_id }, EXIT_IN(3, 2));
    });
    it('4: two traps on one step', () => {
        refusedWith(open(BESIDE(false)), setTile(5, 1, 'floor'), TWO(5, 2));
    });
    it('5: a step every trap leaves to another; the loader\'s reason goes to the console', () => {
        refusedWith(open(BESIDE(true)), setTile(5, 1, 'floor'), UNOPENABLE);
        expect(warned).toHaveBeenCalledTimes(1);
        expect(warned.mock.calls[0][0]).toMatch(/is yielded by every trap/);
    });
    /** ⛔ MUTANT: sentence 4 for a step onto a wall, which nobody makes — it says 4: red. */
    it('5: two traps share a tile that is a wall, so no step onto it is named', () => {
        const s = open(BESIDE(false));
        expect(s.apply(setTile(5, 2, 'wall')).applied).toBe(true);
        refusedWith(s, setTile(5, 1, 'floor'), UNOPENABLE);
    });
    /** ⛔ MUTANT: `plainWall` without the tile kind question — a pack's blocked tile is called a wall: red. */
    it('5: a pack\'s blocked tile on the trap is not a wall (the tile kind tool already refuses that tile, so asked directly)', () => {
        const s = open(ONE);
        expect(s.apply({ op: 'setTileKind', x: 3, y: 2, kind: 'fixture:object/rubble' })).toMatchObject({ ok: false, reason: 'occupied' });
        const walled = unchecked.apply(s.record(), setTile(3, 2, 'wall')).record;
        const kind = { ...walled, tileKinds: new Map([['3,2', 'fixture:object/rubble']]) };
        expect(mazePressRefusal(s.record(), walled).description).toBe(WALL_ON(3, 2));
        expect(mazePressRefusal(s.record(), kind).description).toBe(UNOPENABLE);
    });
    it('the preset has rooms with pulls, and each one\'s editable copy says the sentence for its wall, its exit and its arrow trap', () => {
        expect(PULL_ROOMS.length).toBeGreaterThan(0);
        for (const [, payload] of PULL_ROOMS) {
            const s = open(payload);
            for (const p of payload.pulls) refusedWith(s, setTile(p.x, p.y, 'wall'), WALL_ON(p.x, p.y));
            const w = s.record();
            const free = payload.pulls.flatMap((p) => p.from.map((c) => [p, c]))
                .find(([, c]) => unchecked.apply(w, setExit(c.x, c.y)).ok);
            if (free) {
                const first = payload.pulls.find((p) => p.from.some((c) => c.x === free[1].x && c.y === free[1].y));
                refusedWith(s, setExit(free[1].x, free[1].y), EXIT_IN(first.x, first.y));
            }
            const floors = [...Array(w.width * w.height).keys()].map((i) => [i % w.width, Math.floor(i / w.width)]).filter(([x, y]) => isFloor(w, x, y));
            const button = floors.map(([x, y]) => ({ op: 'setMechButton', x, y, latch: false, signal: null })).find((op) => s.apply(op).applied);
            const signal = s.record().buttonLib[s.ops().at(-1).id].holds;
            expect(button).toBeTruthy();
            const trap = floors.map(([x, y]) => trapOp(s.record(), x, y, signal)).find((op) => unchecked.apply(s.record(), op).ok);
            refusedWith(s, trap, TRAPS_AND_PULLS);
        }
    });
    it('4 in the preset: some wall of its rooms opens a step two traps take', () => {
        const said = PULL_ROOMS.flatMap(([, payload]) => {
            const s = open(payload);
            const { width, height } = s.record();
            return Array.from({ length: width * height }, (__, i) => mazePressRefusal(s.record(),
                unchecked.apply(s.record(), setTile(i % width, Math.floor(i / width), 'floor')).record ?? s.record())).filter(Boolean);
        });
        expect(said.length).toBeGreaterThan(0);
        for (const r of said) expect(r.description).toMatch(SENTENCES[3]);
    });
});

describe('the loader is the one of the place the room belongs to', () => {
    it('a set\'s room gets the same five sentences', () => {
        const s = open(ONE, setAdapter);
        refusedWith(s, trapOp(s.record(), 5, 4), TRAPS_AND_PULLS);
        refusedWith(s, setTile(3, 2, 'wall'), WALL_ON(3, 2));
        refusedWith(s, setExit(3, 1), EXIT_IN(3, 2));
        refusedWith(open(BESIDE(false), setAdapter), setTile(5, 1, 'floor'), TWO(5, 2));
        refusedWith(open(BESIDE(true), setAdapter), setTile(5, 1, 'floor'), UNOPENABLE);
    });
    /** ⛔ MUTANT: a set's room judged by the single-room loader — it never opened there, so the check is off: red. */
    it('a room with no exit yet opens in a set, not on the single-room page: the set\'s check still speaks', () => {
        const doorless = { ...clone(ONE), exits: [] };
        refusedWith(open(doorless, setAdapter), setTile(3, 2, 'wall'), WALL_ON(3, 2));
        const w = deserializeMazeWorldWithKinds(clone(doorless));
        expect([roomLoadError(w) === null, setRoomLoadError(w) === null]).toEqual([false, true]);
    });
});

describe('which sentence, when one press has several causes', () => {
    const p = { x: 3, y: 2 };
    const stroke = (w, ...ops) => group('stroke', ops.map((op) => (typeof op === 'function' ? op(w) : op)));
    /** ⛔ MUTANT: the order swapped anywhere: red. */
    it('1 before 2 before 3 before 4', () => {
        const s = open(ONE);
        const w = s.record();
        refusedWith(s, stroke(w, setExit(3, 1), setTile(p.x, p.y, 'wall'), trapOp(w, 5, 4)), TRAPS_AND_PULLS + NOTHING);
        refusedWith(s, stroke(w, setExit(3, 1), setTile(p.x, p.y, 'wall')), WALL_ON(3, 2) + NOTHING);
        refusedWith(open(BESIDE(false)), stroke(w, setTile(5, 1, 'floor'), setExit(4, 2)), EXIT_IN(3, 2) + NOTHING);
    });
    /** ⛔ MUTANT: a cause read off the new room alone — "can't become a wall" about a wall that stood there: red. */
    it('a cause counts only when the press made it (a later tool that places a trap that pulls)', () => {
        const before = deserializeMazeWorldWithKinds(handRoom(ROWS, buttonAt(7, 4)));
        const pulls = deserializeMazeWorldWithKinds(clone(ONE)).pulls;
        const withPull = (x, y, w = before) => ({ ...w, pulls: [{ ...pulls[0], x, y, disc: new Set([`${x},${y}`, `${x + 1},${y}`]) }] });
        expect(pullCauseOf(before, withPull(4, 3))).toBe(null); // (4,3) was a wall already
        expect(pullCauseOf(before, withPull(8, 1))).toBe(null); // (9,1) was an exit already
        const trapped = unchecked.apply(before, trapOp(before, 5, 4)).record;
        expect(pullCauseOf(trapped, withPull(3, 2, trapped)).description).toBe(TRAPS_AND_PULLS);
    });
});

describe('a paste, fill, move or stroke is one press', () => {
    const wallClip = (w) => rectCopy(adapter, w, { x: 4, y: 3, w: 1, h: 1 });
    /** The same trap, its tiles shut off from the entrance and the exit. */
    const SHUT = handRoom(['##########', '#P#.#....X', '##...#...#', '###.#....#', '####.....#', '##########'], pullsOf([3, 2, [[2, 2], [3, 1], [4, 2], [3, 3]]]));
    /**
     * ⛓ lab-maze-pull-tool — two traps whose tiles meet at (5,3), walled above and below by two lone pillars. A paste, a move and a
     * flood can't put a wall on a trap's tile any more (a paste empties the tile first, Erase takes a trap, and a flood stops at a
     * trap's tile, which now reads as a thing), so they end broken here by opening a pillar: two traps take that step.
     */
    const PILLARS = handRoom(['##########', '#P.......X', '#....#...#', '#........#', '#....#...#', '##########'],
        pullsOf([3, 3, [[4, 3], [5, 3]]], [7, 3, [[6, 3], [5, 3]]]));
    const floorClip = (w) => rectCopy(adapter, w, { x: 2, y: 2, w: 1, h: 1 });
    const built = [
        ['a paste', (w) => rectPasteOps(adapter, w, floorClip(w), 5, 2), PILLARS, TWO(5, 3)],
        ['a fill', (w) => rectFillOps(adapter, w, { x: 2, y: 2, w: 3, h: 1 }, { tile: 'wall' })],
        ['a flood', (w) => floodOps(adapter, w, 5, 2, { tile: 'floor' }), PILLARS, TWO(5, 3)],
        ['a move', (w) => rectMoveOps(adapter, w, floorClip(w), { x: 2, y: 2 }, 5, 2), PILLARS, TWO(5, 3)],
        ['a stroke', () => group('stroke', [setTile(2, 2, 'wall'), setTile(3, 2, 'wall')])],
    ];
    /** ⛔ MUTANT: the group's words missing or said twice: red. */
    it.each(built)('%s that ends broken is refused whole, and says so once', (_name, build, payload = ONE, said = WALL_ON(3, 2)) => {
        const s = open(payload);
        s.apply(setTile(8, 4, 'wall'));
        refusedWith(s, build(s.record()), said + NOTHING);
    });
    /** ⛓ lab-maze-pull-tool — what a paste, a move and a flood over a trap's tile do now: the trap goes with the tile, as any thing does. */
    it('a wall pasted or moved onto a trap\'s tile replaces the trap; a flood of walls stops at it', () => {
        for (const build of [(w) => rectPasteOps(adapter, w, wallClip(w), 3, 2), (w) => rectMoveOps(adapter, w, wallClip(w), { x: 4, y: 3 }, 3, 2)]) {
            const s = open(ONE);
            s.apply(setTile(8, 4, 'wall'));
            expect(s.apply(build(s.record())).applied).toBe(true);
            expect([s.record().pulls, roomLoadError(s.record())]).toEqual([undefined, null]);
        }
        const s = open(SHUT);
        expect(s.apply(floodOps(adapter, s.record(), 4, 2, { tile: 'wall' })).applied).toBe(true);
        expect([s.record().pulls.length, getTile(s.record(), 3, 2) === TILE_WALL]).toEqual([1, false]);
    });
    /** ⛔ MUTANT: the check in the adapter's `apply`, or asked per member: red. */
    it('one that is broken in the middle and sound at the end is accepted', () => {
        const s = open(ONE);
        const w = s.record();
        expect(s.apply(group('stroke', [setTile(3, 2, 'wall'), setTile(8, 4, 'wall'), setTile(3, 2, 'floor')])).applied).toBe(true);
        expect(s.apply(group('stroke', [trapOp(w, 5, 4), { op: 'clearEntity', x: 5, y: 4 }, setTile(8, 3, 'wall')])).applied).toBe(true);
        expect(roomLoadError(s.record())).toBe(null);
    });
});

describe('a room that already does not load takes every press', () => {
    /** ⛔ MUTANT: refuse also when the room failed before — the first press is refused: red. */
    it('presses, a second broken one, undo and the repair all go through, and then the check is back', () => {
        const broken = unchecked.apply(deserializeMazeWorldWithKinds(clone(ONE)), setTile(3, 2, 'wall')).record;
        expect(roomLoadError(broken)).toBeInstanceOf(Error);
        const s = createEditSession(adapter, broken);
        expect(s.apply(setTile(8, 4, 'wall')).applied).toBe(true);
        expect(s.apply(setExit(3, 1)).applied).toBe(true);
        expect(s.undo()).toBe(true);
        expect(s.apply(setTile(3, 2, 'floor')).applied).toBe(true);
        expect(roomLoadError(s.record())).toBe(null);
        refusedWith(s, setTile(3, 2, 'wall'), WALL_ON(3, 2));
    });
    it('a room that cannot even be written counts as one that does not open', () => {
        const w = deserializeMazeWorldWithKinds(clone(ONE));
        const unwritable = { ...w, items: null };
        expect(() => serializeMazeLevel(unwritable)).toThrow();
        expect(mazePressRefusal(w, unwritable)).toMatchObject({ reason: 'room-unopenable', description: UNOPENABLE });
        expect(mazePressRefusal(unwritable, unwritable)).toBe(null);
        expect(warned).toHaveBeenCalledTimes(1);
    });
});

describe('undo, redo and replay do not ask', () => {
    it('press refused, then redo, then undo twice', () => {
        const s = open(ONE);
        for (const x of [5, 6, 7]) s.apply(setTile(x, 2, 'wall'));
        const three = text(s.record());
        s.undo();
        refusedWith(s, setTile(3, 2, 'wall'), WALL_ON(3, 2));
        expect(s.redo()).toBe(true);
        expect(text(s.record())).toBe(three);
        expect([s.undo(), s.undo(), s.redoCount()]).toEqual([true, true, 2]);
    });
    /** The single-room page's state, holding the edits `ops` from before the check. */
    const stateWith = (ops) => {
        const st = loadPayload({ substrate: 'maze', seed: 1, level: clone(ONE) });
        const s = createEditSession(unchecked, st.record);
        for (const op of ops(st.record)) expect(s.apply(op).applied).toBe(true);
        return projectSession(st, s);
    };
    const TRAP_THEN_ERASED = (w) => [trapOp(w, 5, 4), { op: 'clearEntity', x: 5, y: 4 }, setTile(8, 4, 'wall')];
    /** ⛔ MUTANT: `openEditSession` presses the edits again — the first is refused and EDIT throws: red. */
    it('EDIT opens a state whose list passes through a broken room, as it did before the check', () => {
        const st = { ...stateWith(TRAP_THEN_ERASED), certified: true };
        const s = openEditSession(st, { adapter });
        expect(s.ops()).toHaveLength(3);
        expect(text(s.record())).toBe(text(st.record));
        expect([s.certified, s.redoCount()]).toEqual([true, 0]);
        refusedWith(s, setTile(3, 2, 'wall'), WALL_ON(3, 2));
        expect([s.undo(), s.undo(), s.redo(), s.redo()]).toEqual([true, true, true, true]); // back through the broken room
        expect(text(s.record())).toBe(text(st.record));
    });
    it('`?gen=` replays such a list, and EDIT opens on the result', () => {
        const st = stateWith(TRAP_THEN_ERASED);
        const bare = { ...st, record: st.baseRecord, edits: [] };
        const replayed = applyEdits(bare, st.edits);
        expect(text(replayed.record)).toBe(text(st.record));
        expect(openEditSession(replayed, { adapter }).ops()).toHaveLength(3);
    });
    it('a list with an edit that changes nothing opens as pressing it did: the same ops, undos and redo list', () => {
        const base = loadPayload({ substrate: 'maze', seed: 1, level: clone(ONE) });
        const ops = [setTile(5, 2, 'wall'), setTile(5, 2, 'wall'), setTile(6, 2, 'wall')];
        const pressed = createEditSession(unchecked, base.record);
        ops.forEach((op) => pressed.apply(op));
        pressed.setCertified(base.certified ?? null);
        const opened = openEditSession({ ...base, edits: ops.map((op, i) => ({ n: i + 1, op })) }, { adapter });
        expect(stateOf(opened)).toBe(stateOf(pressed));
        expect(opened.ops()).toHaveLength(2);
        const undos = (s) => { let n = 0; while (s.undo()) n += 1; return [n, stateOf(s)]; };
        expect(undos(opened)).toEqual(undos(pressed));
    });
    it('a list with an edit the editor refuses still fails loudly, naming the edit', () => {
        const base = loadPayload({ substrate: 'maze', seed: 1, level: clone(ONE) });
        const edits = [setTile(5, 2, 'wall'), { op: 'setItem', x: 5, y: 2, id: 'key_green' }].map((op, i) => ({ n: i + 1, op }));
        expect(() => openEditSession({ ...base, edits }, { adapter }))
            .toThrow(/this state's own edits were REFUSED.*op #2 \(setItem at \(5,2\)\)/);
    });
});

describe('a seeded walk of the lab\'s own presses', () => {
    const REASONS = new Set(['traps-with-pulls', 'wall-on-pull', 'exit-in-pull', 'two-pulls', 'room-unopenable']);
    const walk = (payload, a, seed, steps, onPress, more = {}) => {
        const s = open(payload, a);
        walkPresses(s, a, { seed, steps, declared: DECLARED, near: payload.pulls, onPress: (...x) => onPress(s, ...x), ...more });
        return s;
    };
    const ROOMS = [['hand-made', ONE], ['two traps', BESIDE(false)], ['two traps that yield', BESIDE(true)], ...PULL_ROOMS];
    /** ⛔ MUTANT: no check — some accepted press breaks its room: red (the control below is that run). */
    it.each(ROOMS)('%s: every accepted edit loads, and the check and the loader agree on every press', (_name, payload) => {
        for (let seed = 1; seed <= 6; seed += 1) {
            walk(payload, adapter, seed, 60, (s, kind, op, res, before) => {
                if (res.applied) expect(roomLoadError(s.record()), `${kind} ${JSON.stringify(op)}`).toBe(null);
                if (REASONS.has(res.reason)) {
                    expect(s.record()).toBe(before);
                    const said = op.op === 'group' ? res.description.slice(0, -NOTHING.length) : res.description;
                    expect(op.op === 'group' ? res.description.endsWith(`.${NOTHING}`) : true).toBe(true);
                    expect(SENTENCES.filter((r) => r.test(said))).toHaveLength(1);
                }
            });
        }
    });
    /** ⛓ The two loaders, asked about the same rooms after every press (unchecked, so broken rooms are among them). */
    it('with an exit in the room, the single-room loader and the set\'s say the same after every press', () => {
        let [sound, broken] = [0, 0];
        for (const [name, payload] of ROOMS) {
            for (let seed = 1; seed <= 2; seed += 1) {
                walk(payload, unchecked, seed, 40, (s, kind, op, res) => {
                    if (!res.applied) return;
                    const opens = roomLoadError(s.record()) === null;
                    expect(setRoomLoadError(s.record()) === null, `${name}: ${kind} ${JSON.stringify(op)}`).toBe(opens);
                    if (opens) sound += 1; else broken += 1;
                });
            }
        }
        expect(Math.min(sound, broken)).toBeGreaterThan(0);
    });
    it('the control: without the check the same walks break rooms', () => {
        const broke = Object.fromEntries(ROOMS.map(([name, payload]) => {
            let n = 0;
            for (let seed = 1; seed <= 6; seed += 1) {
                walk(payload, unchecked, seed, 60, (s, _k, _o, res, before) => { if (res.applied && roomLoadError(s.record()) && !roomLoadError(before)) n += 1; });
            }
            return [name, n];
        }));
        expect(Object.values(broke).filter((n) => n > 0).length, JSON.stringify(broke)).toBeGreaterThan(2);
    });
    /** ⛓ `cheap`: no block, strike or second button — a CLOSE of those searches every block position, and is not the subject. */
    it.each([ROOMS[0], ROOMS[1]])('%s: every accepted edit closes into its set', (_name, payload) => {
        let closed = 0;
        for (let seed = 1; seed <= 3; seed += 1) {
            const set = createSetSession(createMazeSetAdapter(), { library: oneRoomLibrary('r', clone(payload)), overlay: {} });
            walk(payload, setAdapter, seed, 25, (s, kind, op, res) => {
                if (!res.applied) return;
                expect(() => closeRoomSession(set, s, 0), `${kind} ${JSON.stringify(op)}`).not.toThrow();
                closed += 1;
            }, { cheap: true });
        }
        expect(closed).toBeGreaterThan(20);
    });
    /** ⛓ Rooms without pulls: the check is there and never speaks, whatever the press. */
    it('rooms without pulls answer byte for byte the same with and without the check', () => {
        const plain = presetRooms().filter(([, p]) => !p.pulls && p.width * p.height <= 400);
        const rooms = [0, 1, 2, 3, 4, 5].map((i) => plain[Math.floor((i * plain.length) / 6)]).map(([id, p]) => editableCopy(id, p));
        for (const payload of [handRoom(ROWS, buttonAt(7, 4)), ...rooms]) {
            for (let seed = 1; seed <= 2; seed += 1) {
                const said = [adapter, setAdapter, unchecked].map((a) => {
                    const out = [];
                    const s = walk(payload, a, seed, 60, (__, kind, op, res) => out.push([kind, op, res]));
                    return JSON.stringify([out, stateOf(s)]);
                });
                expect(said[0]).toBe(said[2]);
                expect(said[1]).toBe(said[2]);
            }
        }
    });
});

describe('who declares the check', () => {
    it('both maze room adapters; not the set\'s (a close already goes through the loader)', () => {
        for (const a of [mazeEditAdapter, mazeSetRoomEditAdapter]) expect(typeof a.pressRefusal).toBe('function');
        expect(pressRefusalBy(() => null)({}, {})).toBe(null);
        expect(createMazeSetAdapter().pressRefusal).toBeUndefined();
    });
    it('the check changes neither room it is asked about', () => {
        const s = open(ONE);
        const before = s.record();
        const after = unchecked.apply(before, setExit(3, 1)).record;
        const keys = [before, after].map((w) => [Object.keys(w).sort().join(), text(w)]);
        expect(mazePressRefusal(before, after).description).toBe(EXIT_IN(3, 2));
        expect([before, after].map((w) => [Object.keys(w).sort().join(), text(w)])).toEqual(keys);
    });
});
