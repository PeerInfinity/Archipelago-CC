/**
 * ⛓ lab-maze-small-fixes — what the maze lab says when a room's CLOSE is refused (`mazeCloseRefusal.js`), by exact text
 * (⚖ the maintainer 2026-12-17, 618b202f). Every case is the REAL close over a real room, so the three engine reasons are
 * the engine's own errors: reword one in `mazeRoomEngine.js` and its row says "Something in this room can't be saved".
 */
import { describe, expect, it } from 'vitest';

import { mazeCloseRefusalText } from './mazeCloseRefusal.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { BLOCK_WORLD_MAX_ITEMS, deserializeMazeWorld } from './mazeRoomEngine.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { room } from './mazeDerivationStatus.fixture.js';

const ROWS = ['##########', '#P.......X', '#........#', '#........#', '#........#', '#........#', '##########'];
const payload = (extra = {}) => {
    const sc = room(ROWS, {}, extra);
    for (const e of sc.exits) Object.assign(e, { side: 'E', exitName: null, targetRegion: null, targetExitId: null, isTeleporter: false });
    return sc;
};
const entry = (id) => ({ entry_id: id, name: `the ${id}`, substrate: 'maze', payload: payload() });
const OPENING = 'Room 1 ("r1") was not closed, and your edits are still open. ';
const setOf = (overlay) => createSetSession(createMazeSetAdapter(), setRecord({
    schema_version: 1, library_id: 't', name: 't', entries: [entry('r0'), entry('r1')],
}, overlay));

/** Edit room 1 of a two-room set, press the real close, and read `[the error it threw, the words for it]`. */
function refused(edit, { world = deserializeMazeWorld(payload()), overlay, before = () => {}, after = () => {} } = {}) {
    const set = setOf(overlay);
    before(set);
    const session = createEditSession(mazeEditAdapter, world);
    edit((op) => { const r = session.apply(op); expect(r.ok, r.description).toBe(true); });
    const was = JSON.stringify(set.record());
    let error = null;
    try { closeRoomSession(set, session, 1); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(Error);
    expect(JSON.stringify(set.record())).toBe(was);
    const said = mazeCloseRefusalText(error, { record: set.record(), room: 1, world: session.record() });
    after(set, session);
    return [error.message, said];
}
/** A world whose obstacle library also holds `lib`. */
const withObstacles = (lib) => {
    const w = deserializeMazeWorld(payload());
    w.obstacleLib = { ...w.obstacleLib, ...lib };
    return w;
};
const RULELESS = { gate: { id: 'gate', name: 'Gate', clear_set_type: 'rule' } };

describe('mazeCloseRefusalText — each reason, from the close that gives it', () => {
    /** ⛔ MUTANT: the link reason's pattern gone — the last sentence instead: red. */
    it('a deleted exit that still has a link; undo, or DISCONNECT with the room still open, lets it close', () => {
        const link = (set) => {
            const placed = createEditSession(mazeEditAdapter, deserializeMazeWorld(payload()));
            placed.apply({ op: 'setExit', x: 2, y: 2, exit_id: null });
            closeRoomSession(set, placed, 1);
            expect(set.apply({ op: 'connect', from: [1, 'exit_1'], to: [0, 'exit_0'], one_way: false }).ok).toBe(true);
        };
        const opened = () => {
            const w = deserializeMazeWorld(payload());
            expect(applyEditOp(w, { op: 'setExit', x: 2, y: 2, exit_id: 'exit_1' }).ok).toBe(true);
            return w;
        };
        const del = (apply) => apply({ op: 'clearExit', x: 2, y: 2 });
        const [, said] = refused(del, {
            world: opened(), before: link,
            after: (set, session) => { expect(session.undo()).toBeTruthy(); expect(closeRoomSession(set, session, 1).ok).toBe(true); },
        });
        expect(said).toBe(`${OPENING}Exit exit_1 was deleted but is still linked to another room. Undo the deletion (Ctrl+Z), or `
            + 'pick exit_1 in room 1\'s exit list and press "DISCONNECT the selected exit". Then close the room.');
        refused(del, {
            world: opened(), before: link,
            after: (set, session) => {
                expect(set.apply({ op: 'disconnect', room: 1, exit_id: 'exit_1' }).ok).toBe(true);
                expect(closeRoomSession(set, session, 1).ok).toBe(true);
            },
        });
    });
    /** ⛔ MUTANT: the engine's sentence reworded, or its pattern here — red. */
    it('too many block positions (the engine\'s own search, over its cap)', { timeout: 120_000 }, () => {
        const [threw, said] = refused((apply) => {
            for (const [x, y] of [[3, 2], [5, 2], [3, 4], [5, 4], [7, 3]]) apply({ op: 'setBlock', x, y });
        });
        expect(threw).toMatch(/^extractPathsAndObstacles: /);
        expect(said).toBe(`${OPENING}Its blocks can be pushed into too many different positions to work out the room's rules. `
            + 'Remove a block, or undo your last edits. Then close the room.');
    });
    it('an obstacle with no rule, in a room with a block', () => {
        const [threw, said] = refused((apply) => {
            apply({ op: 'setObstacle', x: 4, y: 1, id: 'gate' });
            apply({ op: 'setBlock', x: 3, y: 3 });
        }, { world: withObstacles(RULELESS) });
        expect(threw).toMatch(/^extractPathsAndObstacles: /);
        expect(said).toBe(`${OPENING}The obstacle gate has no rule that can be used in a room with blocks. Erase it, or undo `
            + 'your last edits. Then close the room.');
    });
    it(`more than ${BLOCK_WORLD_MAX_ITEMS} items, in a room with a block`, () => {
        const doors = Array.from({ length: BLOCK_WORLD_MAX_ITEMS + 1 }, (_, i) => `door_${i}`);
        const [threw, said] = refused((apply) => {
            doors.forEach((id, i) => apply({ op: 'setObstacle', x: 1 + (i % 8), y: 4 + Math.floor(i / 8), id }));
            apply({ op: 'setBlock', x: 3, y: 2 });
        }, { world: withObstacles(Object.fromEntries(doors.map((id) => [id, { id, name: id, clear_set: [[`key_${id}`]] }]))) });
        expect(threw).toMatch(/^extractPathsAndObstacles: /);
        expect(said).toBe(`${OPENING}It needs more than 12 different items, which is too many to work out the rules of a room with `
            + 'blocks. Remove an obstacle or a block, or undo your last edits. Then close the room.');
    });
    it('a half-built rock (as loaded): its approved sentence', () => {
        const world = deserializeMazeWorld(room(['#######', '#P.r..X', '#######'], { r: { obstacle: 'r' } }, {
            action_lib: { s: { item: 'Sword', primitive: 'strike', condition: 'strikes' } },
            obstacleLib: { r: { id: 'r', kind: 'rock', clear_set: [], struck_by: [], at: '3,1' } },
        }));
        expect(refused(() => {}, { world })[1]).toBe(`${OPENING}The rock at (3,1) has no strike item that can open it.`);
    });
    /**
     * ⛓ The engine also prices a room with a BUTTON or a strike and no block. The three sentences speak of blocks, so
     * such a room gets the last one. ⛔ MUTANT: the blocks check gone — it says "in a room with blocks" of a room
     * without any: red.
     */
    it('anything else — here an obstacle with no rule in a room with a button and no block', () => {
        const [threw, said] = refused((apply) => {
            apply({ op: 'setObstacle', x: 4, y: 1, id: 'gate' });
            apply({ op: 'setButton', x: 3, y: 3, index: null });
        }, { world: withObstacles(RULELESS) });
        expect(threw).toMatch(/^extractPathsAndObstacles: /);
        expect(said).toBe(`${OPENING}Something in this room can't be saved. Undo your last edits, then close the room. The browser `
            + 'console has the details.');
    });
    it('…and in a room with a strike and no block', () => {
        const [threw, said] = refused((apply) => {
            apply({ op: 'setObstacle', x: 4, y: 1, id: 'gate' });
            apply({ op: 'setStruck', x: 3, y: 3, feature: 'rock', action: 'strike_1', item: 'Sword', key: null });
        }, { world: withObstacles(RULELESS) });
        expect(threw).toMatch(/^extractPathsAndObstacles: /);
        expect(said).toBe(`${OPENING}Something in this room can't be saved. Undo your last edits, then close the room. The browser `
            + 'console has the details.');
    });
});
