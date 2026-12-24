/**
 * ⛓⛓ F3 lab-maze-exits-entry-gates — the lab's exit and entry-gate tools, and the four editor ops they build
 * (⚖ the maintainer dabab599-2448-46fd-a1c1-82c76ebb41ea: Q3 the export clause, Q4 the sentences #1–#7 and labels #8; ⚖ the maintainer
 * de1838e2 Q6: the seven success lines — all pinned by EXACT text).
 */
import { describe, expect, it } from 'vitest';

import { HAZARD_OPS } from './mazeHazardFeatures.js';
import { MECHANISM_OPS } from './mazeMechanisms.js';
import { MOVING_HAZARD_OPS } from './mazeMovingHazards.js';
import { RULE_LOCK_OPS } from './mazeRuleLocks.js';
import { EDIT_OPS, EXIT_GATE_REFUSALS, applyEditOp, nextFreeExitId } from './mazeRoomEditor.js';
import {
    FEATURE_OPS, FEATURE_TOOLS, FEATURE_TOOL_LABELS, createLabFeatureTool, featurePocketWarning, gateChoicesOf,
} from './mazeLabFeatureTools.js';
import { deserializeMazeWorld, getExitAt } from './mazeRoomEngine.js';
import { cloneWorld, worldsEqual } from './procgenMaze.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { STRIKE_OPS } from './mazeStrikeFeatures.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';
import { captureTileGridLibraryEntry } from './mazeLibraryEntry.js';
import { parseRegionLibrary } from '../procgenPipeline/regionLibraryLoader.js';
import { stampLibraryIdentity, validateRegionLibrary } from '../procgenPipeline/regionLibraryValidator.js';
import { interiorExportRefusal } from './mazeSetLab.js';
import { viewOnlyKindOf } from './mazeDerivedCopy.js';
import { room } from './mazeDerivationStatus.fixture.js';

const edged = (sc) => {
    for (const e of sc.exits) e.side = e.x === sc.width - 1 ? 'E' : e.x === 0 ? 'W' : e.y === 0 ? 'N' : 'S';
    return sc;
};
/** A 7×5 sided room: entrance (1,1), edge exit exit_0 (6,2), item at (3,3), obstacle door_red at (5,3). */
const PAYLOAD = () => edged(room(['#######', '#P....#', '#.....X', '#..L.R#', '#######'], { R: { obstacle: 'door_red' } }));
const fresh = () => deserializeMazeWorld(PAYLOAD());
const apply = (w, op) => applyEditOp(w, op);
const capture = (w) => captureTileGridLibraryEntry({ playable_payload: w, region_id: 'r0' }, { entry_id: 'r0' }, LAB_CAPTURE_DEPS);

describe('⛓ F3 — the labels and the ops are the ruled ones', () => {
    it('the labels (#8), by exact text, and the two tools in order', () => {
        expect(FEATURE_TOOL_LABELS).toEqual({
            exit: 'Exit (interior)', gate: 'Entry gate', deleteExit: 'Delete exit',
            oneWay: 'one-way (no entry)', dirHint: 'entering this cell moving',
        });
        expect(FEATURE_TOOLS.map((t) => [t.kind, t.label, t.glyph])).toEqual([
            ['exit', 'Exit (interior)', '⊚'], ['gate', 'Entry gate', '⇥'],
        ]);
    });

    // ⛓ the pre-F3 ops BY NAME (a count in a name is what `lintGateLabels` refuses), then the ones this tool builds
    const PRE_F3_OPS = ['setTile', 'setEntrance', 'setItem', 'setObstacle', 'setBlock', 'setButton', 'setFlag', 'clearEntity', 'setTileKind'];
    it(`EDIT_OPS: the pre-F3 ops (${PRE_F3_OPS.join(', ')}), then FEATURE_OPS (${FEATURE_OPS.join(', ')}), then F4's STRIKE_OPS (${STRIKE_OPS.join(', ')}), then F5's MECHANISM_OPS (${MECHANISM_OPS.join(', ')}), then F6's HAZARD_OPS (${HAZARD_OPS.join(', ')}), then F8's RULE_LOCK_OPS (${RULE_LOCK_OPS.join(', ')}), then the moving hazard's (${MOVING_HAZARD_OPS.join(', ')})`, () => {
        expect(EDIT_OPS).toEqual([...PRE_F3_OPS, ...FEATURE_OPS, ...STRIKE_OPS, ...MECHANISM_OPS, ...HAZARD_OPS, ...RULE_LOCK_OPS, ...MOVING_HAZARD_OPS]);
    });

    it('the gate choices: the room\'s obstacle ids, each shown with its name, then one-way (null)', () => {
        const w = fresh();
        w.obstacleLib = { logic_gate_3: { name: 'Logic Gate' }, door_red: { name: 'Red Door' }, plain: {} };
        expect(gateChoicesOf(w)).toEqual([
            { value: 'door_red', label: 'Red Door (door_red)' }, { value: 'logic_gate_3', label: 'Logic Gate (logic_gate_3)' }, { value: 'plain', label: 'plain' },
            { value: null, label: 'one-way (no entry)' },
        ]);
    });
});

describe('⛓ F3 — the refusals (#1–#7), by exact text', () => {
    const say = (op, w = fresh()) => {
        const r = apply(w, op);
        expect(r.ok).toBe(false);
        expect(r.op).toBeNull();
        return r.description;
    };
    it('#1 an exit on a wall', () => {
        expect(say({ op: 'setExit', x: 0, y: 1, exit_id: null })).toBe('An exit must be on a floor tile.');
    });
    it('#2 an exit on the entrance, an exit, an item, an obstacle', () => {
        for (const [x, y] of [[1, 1], [6, 2], [3, 3], [5, 3]]) {
            expect(say({ op: 'setExit', x, y, exit_id: null })).toBe('Tile already holds an exit, the entrance or an entity; erase it first.');
        }
    });
    it('#3 setExit / clearExit on an edge exit', () => {
        const s = 'Exit "exit_0" is an edge exit (side E): the exit tool places, moves and deletes interior exits only, and no tool changes an exit\'s kind.';
        expect(say({ op: 'setExit', x: 2, y: 2, exit_id: 'exit_0' })).toBe(s);
        expect(say({ op: 'clearExit', x: 6, y: 2 })).toBe(s);
    });
    it('#4 clearExit with no exit', () => {
        expect(say({ op: 'clearExit', x: 2, y: 2 })).toBe('No interior exit at (2,2).');
    });
    it('#5 a bad direction (set and clear)', () => {
        expect(say({ op: 'setEntryGate', x: 2, y: 2, dir: 'Q', gate: null })).toBe("An entry gate's direction must be N, E, S or W.");
        expect(say({ op: 'clearEntryGate', x: 2, y: 2, dir: 'up' })).toBe("An entry gate's direction must be N, E, S or W.");
    });
    it('#6 a gate the room does not declare', () => {
        expect(say({ op: 'setEntryGate', x: 2, y: 2, dir: 'N', gate: 'nope' }))
            .toBe('Gate "nope" is not an obstacle this room declares; pick a gate or "one-way (no entry)".');
    });
    it('#7 clearEntryGate with no gate', () => {
        expect(say({ op: 'clearEntryGate', x: 2, y: 2, dir: 'S' })).toBe('No entry gate at (2,2) for entering moving S.');
    });
    it('the refusal table is the one the ops say', () => {
        expect(EXIT_GATE_REFUSALS.noInteriorExit(4, 5)).toBe('No interior exit at (4,5).');
    });
});

describe('⛓ F3 — the success lines (⚖ the maintainer de1838e2 Q6 "OK as written"), by exact text', () => {
    it('place, move, already-there, delete; set (named / one-way), already-set, remove', () => {
        const w = fresh();
        const said = (op) => {
            const r = apply(w, op);
            expect(r.ok, r.description).toBe(true);
            return r.description;
        };
        expect(said({ op: 'setExit', x: 3, y: 2, exit_id: null })).toBe('Placed interior exit exit_1 at (3,2).');
        expect(said({ op: 'setExit', x: 4, y: 2, exit_id: 'exit_1' })).toBe('Moved exit exit_1 to (4,2) (was (3,2)).');
        expect(said({ op: 'setExit', x: 4, y: 2, exit_id: 'exit_1' })).toBe('Exit exit_1 already at (4,2).');
        expect(said({ op: 'clearExit', x: 4, y: 2 })).toBe('Deleted interior exit exit_1 at (4,2).');
        expect(said({ op: 'setEntryGate', x: 3, y: 2, dir: 'N', gate: 'door_red' }))
            .toBe('Set entry gate at (3,2) entering moving N: door_red.');
        expect(said({ op: 'setEntryGate', x: 3, y: 2, dir: 'N', gate: 'door_red' }))
            .toBe('Entry gate at (3,2) entering moving N already door_red.');
        expect(said({ op: 'setEntryGate', x: 3, y: 2, dir: 'N', gate: null }))
            .toBe('Set entry gate at (3,2) entering moving N: one-way (no entry).');
        expect(said({ op: 'clearEntryGate', x: 3, y: 2, dir: 'N' })).toBe('Removed entry gate at (3,2) entering moving N.');
    });
});

describe('⛓ F3 — interior exits: place, move, delete; the kind is never inferred', () => {
    it('place: side null, the id resolved off the world, the resolved op carried', () => {
        const w = fresh();
        expect(nextFreeExitId(w)).toBe('exit_1');
        const r = apply(w, { op: 'setExit', x: 2, y: 2, exit_id: null });
        expect(r.ok).toBe(true);
        expect(r.op).toEqual({ op: 'setExit', x: 2, y: 2, exit_id: 'exit_1' });
        expect(w.exits.get('exit_1')).toMatchObject({ exit_id: 'exit_1', x: 2, y: 2, side: null });
        expect(getExitAt(w, 2, 2)?.exit_id).toBe('exit_1');
    });

    it('move keeps the id and the order; the position cache follows (same exit count)', () => {
        const w = fresh();
        apply(w, { op: 'setExit', x: 2, y: 2, exit_id: null });
        expect(getExitAt(w, 2, 2)?.exit_id).toBe('exit_1'); // the cache is built here
        const r = apply(w, { op: 'setExit', x: 4, y: 1, exit_id: 'exit_1' });
        expect(r.ok, r.description).toBe(true);
        expect([...w.exits.keys()]).toEqual(['exit_0', 'exit_1']);
        expect(getExitAt(w, 4, 1)?.exit_id).toBe('exit_1');
        expect(getExitAt(w, 2, 2)).toBeNull();
    });

    /** ⛔ MUTANT: a delete + place re-uses the old exit's side → this row is red. */
    it('delete, then place: a NEW exit, side null, never the old side', () => {
        const w = fresh();
        apply(w, { op: 'setExit', x: 2, y: 2, exit_id: null });
        expect(apply(w, { op: 'clearExit', x: 2, y: 2 }).ok).toBe(true);
        expect(w.exits.has('exit_1')).toBe(false);
        const r = apply(w, { op: 'setExit', x: 3, y: 2, exit_id: null });
        expect(r.op.exit_id).toBe('exit_1');
        expect(w.exits.get('exit_1').side).toBeNull();
        // the edge exit keeps its side through all of it
        expect(w.exits.get('exit_0').side).toBe('E');
    });

    /** ⛔ MUTANT: the ops mutate `exits` / `entryGates` in place → the base world moves: red. */
    it('copy-on-write: a session apply never moves the base world (exits, and entryGates shared by cloneWorld)', () => {
        const base = fresh();
        apply(base, { op: 'setEntryGate', x: 2, y: 2, dir: 'N', gate: null });
        const snapshot = cloneWorld(base);
        const s = createEditSession(mazeEditAdapter, base);
        for (const op of [
            { op: 'setExit', x: 2, y: 1, exit_id: null }, { op: 'setEntryGate', x: 2, y: 2, dir: 'E', gate: null },
            { op: 'clearEntryGate', x: 2, y: 2, dir: 'N' }, { op: 'setEntryGate', x: 3, y: 1, dir: 'S', gate: 'door_red' },
        ]) {
            const r = s.apply(op);
            expect(r.ok, r.description).toBe(true);
        }
        expect(worldsEqual(base, snapshot)).toBe(true);
        expect([...base.entryGates]).toEqual([['2,2,N', null]]);
        expect(base.exits.size).toBe(1);
    });
});

describe('⛓ F3 — entry gates: set, replace, clear', () => {
    it('set, replace on the same (cell, dir), clear; the last clear drops the map', () => {
        const w = fresh();
        expect(apply(w, { op: 'setEntryGate', x: 2, y: 2, dir: 'N', gate: null }).ok).toBe(true);
        expect(apply(w, { op: 'setEntryGate', x: 2, y: 2, dir: 'N', gate: 'door_red' }).ok).toBe(true);
        expect([...w.entryGates]).toEqual([['2,2,N', 'door_red']]);
        expect(apply(w, { op: 'clearEntryGate', x: 2, y: 2, dir: 'N' }).ok).toBe(true);
        expect(w.entryGates).toBeUndefined();
    });
});

describe('⛓ F3 — the tool builds the ops (select, move, toggle, delete)', () => {
    it('exit tool: place selects; a click moves the selection; a click on an exit selects it; Delete exit', () => {
        const w = fresh();
        const t = createLabFeatureTool();
        expect(t.opAt(w, 2, 2)).toBeNull(); // nothing armed
        t.arm('exit');
        const place = t.opAt(w, 2, 2);
        expect(place).toEqual({ op: 'setExit', x: 2, y: 2, exit_id: 'exit_1' });
        apply(w, place);
        expect(t.selectedExit).toBe('exit_1');
        apply(w, t.opAt(w, 4, 1));
        expect(w.exits.get('exit_1')).toMatchObject({ x: 4, y: 1 });
        // a second placed exit, then re-select the first by clicking it
        t.selectedExit = null;
        apply(w, t.opAt(w, 2, 3));
        expect(t.selectedExit).toBe('exit_2');
        expect(t.opAt(w, 4, 1)).toEqual({ op: 'setExit', x: 4, y: 1, exit_id: 'exit_1' });
        expect(t.selectedExit).toBe('exit_1');
        // an edge exit is not selected; its op is refused by name (#3)
        const edge = t.opAt(w, 6, 2);
        expect(t.selectedExit).toBe('exit_1');
        expect(apply(w, edge).ok).toBe(false);
        const del = t.deleteOp(w);
        expect(del).toEqual({ op: 'clearExit', x: 4, y: 1 });
        expect(apply(w, del).ok).toBe(true);
        expect(t.deleteOp(w)).toBeNull();
    });

    it('gate tool: a click sets (dir, gate); a click on exactly that gate clears it', () => {
        const w = fresh();
        const t = createLabFeatureTool();
        t.arm('gate');
        t.dir = 'E';
        t.gate = 'door_red';
        const set = t.opAt(w, 2, 2);
        expect(set).toEqual({ op: 'setEntryGate', x: 2, y: 2, dir: 'E', gate: 'door_red' });
        apply(w, set);
        expect(t.opAt(w, 2, 2)).toEqual({ op: 'clearEntryGate', x: 2, y: 2, dir: 'E' });
        t.gate = null; // a different gate on the same (cell, dir) replaces
        expect(t.opAt(w, 2, 2)).toEqual({ op: 'setEntryGate', x: 2, y: 2, dir: 'E', gate: null });
    });
});

describe('⛓ F3 — an authored room through the REAL capture and loader', () => {
    const authored = () => {
        const w = fresh();
        apply(w, { op: 'setExit', x: 2, y: 2, exit_id: null });
        apply(w, { op: 'setEntryGate', x: 3, y: 2, dir: 'E', gate: 'door_red' });
        return w;
    };
    const library = (entries) => stampLibraryIdentity({ schema_version: 1, library_id: 'f3', name: 'f3', entries });

    it('capture → parseRegionLibrary → deserialize → capture: byte-equal; side null kept; gate kept', () => {
        const entry = capture(authored());
        expect(entry.interior_exits).toBe(1);
        expect(entry.exit_sides).toEqual(['E']);
        expect(entry.payload.exits.map((e) => [e.exit_id, e.side])).toEqual([['exit_0', 'E'], ['exit_1', null]]);
        expect(entry.payload.entry_gates).toEqual([{ x: 3, y: 2, dir: 'E', gate: 'door_red' }]);
        const loaded = parseRegionLibrary(JSON.stringify(library([entry])));
        expect(loaded.errors).toEqual([]);
        const again = capture(deserializeMazeWorld(loaded.library.entries[0].payload));
        expect(JSON.stringify(again)).toBe(JSON.stringify(entry));
    });

    it('an unmarked authored interior room is view-only (F2\'s key); refused at export by name, with the Q3 clause', () => {
        const entry = capture(authored());
        expect(viewOnlyKindOf(entry)?.kind).toBe('interior'); // the set's close marks it maze_native (mazeSetAdapter.test)
        expect(interiorExportRefusal([entry])).toBe('the room "r0" cannot be exported: it carries interior exits (1 — '
            + 'teleporters / doors / seams). It is a Seedling-derived room, an editable copy of one, or a room with authored '
            + 'interior exits, and the lab cannot yet derive rules for interior exits, so a rules file would be LOOSER than '
            + 'the room. REFUSED by name (the whole export, never a partial file) until interior-exit export lands.'); // ⚖ the maintainer 4cebe8b7
    });

    it('a room with no exit is refused by the validator (never a candidate)', () => {
        const w = deserializeMazeWorld(edged(room(['#####', '#P..#', '#...#', '#####'])));
        expect(w.exits.size).toBe(0); // as loaded: no edit makes one (the row below)
        let refused;
        try {
            refused = validateRegionLibrary(library([capture(w)])).errors;
        } catch (e) {
            refused = [e.message];
        }
        expect(refused.length).toBeGreaterThan(0);
    });
});

describe('⛓ lab-maze-small-fixes — Delete exit on a room\'s only exit (⚖ the maintainer 2026-12-17, 618b202f)', () => {
    const SAID = "This is the room's only exit, so it can't be deleted. To move it, select it and click an empty floor tile.";
    const oneExit = () => {
        const w = deserializeMazeWorld(edged(room(['#####', '#P..#', '#...#', '#####'])));
        expect(apply(w, { op: 'setExit', x: 2, y: 2, exit_id: null }).ok).toBe(true);
        return w;
    };
    /** ⛔ MUTANT: the size check gone — the exit is deleted: red. */
    it('refused by exact text; the exit stays, the session takes no op, and moving it works', () => {
        const s = createEditSession(mazeEditAdapter, oneExit());
        const r = s.apply({ op: 'clearExit', x: 2, y: 2 });
        expect([r.ok, r.reason, r.description]).toEqual([false, 'only-exit', SAID]);
        expect([s.record().exits.size, s.ops().length]).toEqual([1, 0]);
        const id = [...s.record().exits.keys()][0];
        expect(s.apply({ op: 'setExit', x: 3, y: 2, exit_id: id }).ok).toBe(true);
        expect(s.record().exits.get(id)).toMatchObject({ x: 3, y: 2 });
    });
    /** ⛔ MUTANT: the check counts interior exits, or fires at two — the first delete is refused: red. */
    it('the last but one goes, and an edge exit counts as an exit', () => {
        const two = oneExit();
        apply(two, { op: 'setExit', x: 3, y: 2, exit_id: null });
        expect(apply(two, { op: 'clearExit', x: 3, y: 2 }).ok).toBe(true);
        expect(apply(two, { op: 'clearExit', x: 2, y: 2 }).description).toBe(SAID);
        const w = fresh(); // one edge exit
        apply(w, { op: 'setExit', x: 2, y: 2, exit_id: null });
        expect(apply(w, { op: 'clearExit', x: 2, y: 2 }).ok).toBe(true);
        expect([...w.exits.keys()]).toEqual(['exit_0']);
    });
    it('undoing the placement of an exit is no deletion: it works down to the room as opened', () => {
        const s = createEditSession(mazeEditAdapter, deserializeMazeWorld(edged(room(['#####', '#P..#', '#...#', '#####']))));
        expect(s.apply({ op: 'setExit', x: 2, y: 2, exit_id: null }).ok).toBe(true);
        expect(s.undo()).toBeTruthy();
        expect(s.record().exits.size).toBe(0);
    });
});

describe('⛓ F3 — D3 after an exit or gate op', () => {
    /** Entrance (0,0); the location (3,0) is reached along the top row, or round the bottom across exit_0 (2,2). */
    const POCKET = () => deserializeMazeWorld(edged(room(['P..L#', '.##.#', '..X.#'])));
    it('a one-way gate on the only open path warns with D3\'s sentence; a named gate there does not', () => {
        const w = POCKET();
        expect(featurePocketWarning(w, { op: 'setEntryGate' })).toBeNull(); // no pocket before
        const oneWay = apply(w, { op: 'setEntryGate', x: 2, y: 0, dir: 'E', gate: null });
        expect(oneWay.ok, oneWay.description).toBe(true);
        expect(featurePocketWarning(w, oneWay.op)).toBe('⚠ exit pocket: location slot "loc_0" at (3,0) is reachable from '
            + 'the entrance only across exit "exit_0" — stepping onto an exit is the crossing, so the room cannot reach it');
        const named = POCKET();
        const r = apply(named, { op: 'setEntryGate', x: 2, y: 0, dir: 'E', gate: 'door_red' });
        expect(r.ok, r.description).toBe(true);
        expect(featurePocketWarning(named, r.op)).toBeNull();
        expect(featurePocketWarning(w, { op: 'setTile' })).toBeNull(); // only after an exit or gate op
    });
});

describe('⛓ F3 — the selected exit\'s outline (a tool-time overlay)', () => {
    it('draws one outline inside the selected exit\'s cell, and nothing with no selection', async () => {
        const { drawSelectedExit, FEATURE_COLORS } = await import('./mazeLabFeatureDraw.js');
        const calls = [];
        const ctx = { save() {}, restore() {}, strokeRect: (...a) => calls.push(a), set strokeStyle(v) { calls.push(['style', v]); }, lineWidth: 1 };
        expect(drawSelectedExit(ctx, null, { tilePx: 24 })).toBe(false);
        expect(calls).toEqual([]);
        expect(drawSelectedExit(ctx, { x: 2, y: 1 }, { tilePx: 24 })).toBe(true);
        expect(calls).toEqual([['style', FEATURE_COLORS.selectedExit], [50, 26, 20, 20]]);
    });
});
