/**
 * mazeRoom/mazeExitPocket — NO TARGET REACHABLE ONLY ACROSS ANOTHER EXIT (tile-d3-exit-pocket; ⚖ the maintainer 2026-12-07:
 * "Repair pack + validator", "Won't-play draft").
 *
 *   · the committed demo pack holds no pocket, and validates; its three repaired rooms, carved back, refuse BY NAME;
 *   · the doorway exemption is DERIVED (same target, a 4-connected run of exit tiles): a level world's wide door is
 *     exempt (L16, L84), a neighbouring exit to ANOTHER target is not, and dropping the exemption refuses L16/L84;
 *   · a Maze Lab save of a pocketed room is a won't-play DRAFT naming the room, the target and the exit;
 *   · ⚖ design-13 ruling (C): the lab's OPEN doors read a pocket as a WARNING (only a pocket; every other error stays
 *     one), so a pocket draft, and a saved copy of the pack from before its repair, still open; a pocketed set is not
 *     USED (its download refuses by the draft's sentence) until the pocket is carved, and then it saves a VERSION.
 * (The 126 Seedling-derived rooms, and an F2 editable copy of L16 / L84, captured as the lab door captures them:
 * `mazeExitPocket.slow.test.js`.)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import './mazeRoomLibrary.js'; // the registry's maze entry (its validateLibraryEntry is the loader's capability check)
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { validateRegionLibrary } from '../procgenPipeline/regionLibraryValidator.js';
import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import { parseRegionLibrary, registryCapabilityCheck } from '../procgenPipeline/regionLibraryLoader.js';
import {
    exitPocketNoteOf, exitPocketSentence, exitPocketsOf, exitTargetOf, pocketsAsWarnings,
} from './mazeExitPocket.js';
import { emptyMazeOverlay } from './mazeAtlasDerivation.js';
import { armOf, librarySaveOf, membersContextOf } from './mazeLibraryMembers.js';
import { createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const PACK = () => readJson('frontend/region-libraries/demo-maze-pack.json');
const maze = substrateRegistry.get('maze');
const worldOf = (payload) => deserializeMazeWorld(structuredClone(payload));

/** The tiles each repaired room was carved at (the as-built's minimal carves). */
const CARVED = Object.freeze({
    mz_cross: [[1, 5], [1, 6], [1, 7]],
    mz_hub: [[2, 9]],
    mz_spur: [[1, 2], [1, 3]],
});
/** The pack with `room`'s carve walled back in: the pocket the repair removed, restored. */
const carvedBack = (room) => {
    const lib = PACK();
    const entry = lib.entries.find((e) => e.entry_id === room);
    for (const [x, y] of CARVED[room]) entry.payload.tiles[y * entry.payload.width + x] = 1;
    return { lib, entry };
};

describe('the committed demo pack', () => {
    it('holds no exit pocket, and validates through the registry\'s capability check', () => {
        const lib = PACK();
        for (const e of lib.entries) expect(exitPocketsOf(worldOf(e.payload)), e.entry_id).toEqual([]);
        const v = validateRegionLibrary(lib, { entryCapabilityCheck: (e) => maze.validateLibraryEntry(e) });
        expect(v.errors).toEqual([]);
        expect(v.ok).toBe(true);
    });

    it('⛔ each repaired room, carved back, REFUSES by name: the target, and the exit it is reached across', () => {
        const want = {
            mz_cross: [['exit', 'exit_0', 'exit_3'], ['item', 'slot_0', 'exit_3']],
            mz_hub: [['exit', 'exit_3', 'exit_2']],
            mz_spur: [['exit', 'exit_2', 'exit_3']],
        };
        for (const [room, rows] of Object.entries(want)) {
            const { entry } = carvedBack(room);
            const pockets = exitPocketsOf(worldOf(entry.payload));
            expect(pockets.map((p) => [p.kind, p.id, p.exit]), room).toEqual(rows);
            const { errors } = maze.validateLibraryEntry(entry);
            expect(errors, room).toEqual(pockets.map(exitPocketSentence));
        }
        expect(exitPocketSentence(exitPocketsOf(worldOf(carvedBack('mz_cross').entry.payload))[1])).toBe(
            'exit pocket: location slot "slot_0" at (0,5) is reachable from the entrance only across exit "exit_3" '
            + '— stepping onto an exit is the crossing, so the room cannot reach it');
    });
});

/**
 * 5×4, entrance (0,1). A = (2,1) and C = (3,2) are reached without crossing; B = (3,1) only across A or C.
 *   #####
 *   @.AB#
 *   #..C#
 *   #####
 */
const doorFixture = (bTarget, cTarget) => ({
    width: 5, height: 4,
    tiles: [1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1],
    entrance: { x: 0, y: 1 },
    exits: [
        { exit_id: 'r -> X', x: 2, y: 1, side: null },
        { exit_id: `r -> ${bTarget}`, x: 3, y: 1, side: null },
        { exit_id: `s -> ${cTarget}`, x: 3, y: 2, side: null },
    ],
    obstacles: [], items: [],
});

describe('⛓ the doorway exemption is DERIVED: same target, a 4-connected run of exit tiles', () => {
    it('the target is `targetRegion`, else the `-> <to>` of the atlas compiler\'s exit name (` #n` dropped), else none', () => {
        expect(exitTargetOf({ exit_id: 'a -> b', targetRegion: 'level_9' })).toBe('level_9');
        expect(exitTargetOf({ exit_id: 'level_16__r1c9 -> level_17 #5', targetRegion: null })).toBe('level_17');
        expect(exitTargetOf({ exit_id: 'exit_3' })).toBe(null);
    });

    it('B beside C with the SAME target is C\'s door: exempt', () => {
        expect(exitPocketsOf(worldOf(doorFixture('Y', 'Y')))).toEqual([]);
    });

    it('⛔ B beside C with ANOTHER target is a pocket (an "any sibling" exemption would pass it)', () => {
        expect(exitPocketsOf(worldOf(doorFixture('Y', 'Z')))).toEqual([{ kind: 'exit', id: 'r -> Y', x: 3, y: 1, exit: 'r -> X' }]);
    });

    it('L16 and L84 (seedling_playthrough_maze, a wide door each) are exempt; with the exemption dropped they refuse', () => {
        const rules = readJson('frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const sidecars = Object.values(rules.preset_sidecars)[0];
        const want = {
            level_16__r1c1: ['level_16__r1c9 -> level_17 #5'],
            level_84__r0c0: ['level_84__r0c0 -> level_85 #2', 'level_84__r0c0 -> level_85 #3'],
        };
        for (const [room, ids] of Object.entries(want)) {
            const world = worldOf(sidecars[room].playable_payload);
            expect(exitPocketsOf(world), room).toEqual([]);
            expect(exitPocketsOf(world, { exemptDoorways: false }).map((p) => p.id), room).toEqual(ids);
        }
    });
});

describe('⛓ a Maze Lab save of a pocketed room is a WON\'T-PLAY DRAFT naming the pocket (⚖ the maintainer, "Won\'t-play draft")', () => {
    const CTX = membersContextOf({ rulesSchema: loadRulesSchema(), atlasSchema: loadAtlasSchema() });
    const RING = [
        { op: 'connect', from: [0, 'exit_1'], to: [1, 'exit_3'] },
        { op: 'connect', from: [1, 'exit_1'], to: [2, 'exit_3'] },
        { op: 'connect', from: [2, 'exit_1'], to: [3, 'exit_3'] },
        { op: 'connect', from: [3, 'exit_0'], to: [0, 'exit_2'] },
    ];
    const recordOf = (lib) => {
        const s = createSetSession(createMazeSetAdapter({ rulesSchema: CTX.rulesSchema }), setRecord(lib, emptyMazeOverlay()));
        for (const op of RING) expect(s.apply(op).ok).toBe(true);
        return s.record();
    };

    it('the repaired ring saves a VERSION; mz_cross carved back saves a draft whose sentence names room, slot and exit', () => {
        expect(librarySaveOf(recordOf(PACK()), 'version', CTX).draft).toBe(false);
        const plan = librarySaveOf(recordOf(carvedBack('mz_cross').lib), 'version', CTX);
        expect(plan.draft).toBe(true);
        expect(plan.wontPlay).toBe('the room "Crossroads" has 2 exit pocket(s): '
            + 'exit pocket: exit "exit_0" at (2,0) is reachable from the entrance only across exit "exit_3" '
            + '— stepping onto an exit is the crossing, so the room cannot reach it · '
            + 'exit pocket: location slot "slot_0" at (0,5) is reachable from the entrance only across exit "exit_3" '
            + '— stepping onto an exit is the crossing, so the room cannot reach it');
    });
});

/** The lab's open doors' read (`mazeLabView.parseForOpen`): the registry's check, with pockets as warnings. */
const openDoor = (lib) => parseRegionLibrary(JSON.stringify(lib), { capabilityCheck: pocketsAsWarnings(registryCapabilityCheck) });
/** Every other caller's read: the plain check. */
const plainDoor = (lib) => parseRegionLibrary(JSON.stringify(lib));

describe('⛓ ruling (C): the lab\'s OPEN doors read an exit pocket as a WARNING, and only an exit pocket', () => {
    it('⛔ only `exit pocket:` errors move; any other capability error stays an ERROR (a wrapper widened to all errors fails here)', () => {
        const check = pocketsAsWarnings(() => ({
            errors: ['exit pocket: exit "a" at (1,1) is reachable … across exit "b"', 'payload.width must be an integer'],
            warnings: ['an earlier warning'],
        }));
        expect(check({})).toEqual({
            errors: ['payload.width must be an integer'],
            warnings: ['an earlier warning', 'exit pocket: exit "a" at (1,1) is reachable … across exit "b"'],
        });
    });

    it('⛓ the standalone lab page registers no substrate: with a check that answers nothing, the pocket is still named', () => {
        const { entry } = carvedBack('mz_hub');
        expect(pocketsAsWarnings(() => ({}))(entry)).toEqual({
            errors: [], warnings: [exitPocketSentence({ kind: 'exit', id: 'exit_3', x: 0, y: 5, exit: 'exit_2' })],
        });
        expect(pocketsAsWarnings(() => ({}))(PACK().entries[1])).toEqual({ errors: [], warnings: [] });
    });

    it('the pack with mz_hub carved back: every other caller REFUSES it; the open door opens it and names the pocket', () => {
        const { lib } = carvedBack('mz_hub');
        stampLibraryIdentity(lib);
        const plain = plainDoor(lib);
        expect(plain.ok).toBe(false);
        expect(plain.errors).toEqual([`entries[1]: ${exitPocketSentence({ kind: 'exit', id: 'exit_3', x: 0, y: 5, exit: 'exit_2' })}`]);
        const open = openDoor(lib);
        expect(open.ok).toBe(true);
        expect(exitPocketNoteOf(open.warnings)).toBe(`⚠ WON'T PLAY until carved — 1 exit pocket(s): ${plain.errors[0]}`);
    });

    it('a saved copy of the OLD demo pack (demo-maze-pack-3dd25239) opens in the lab with its 4 pockets named, not "NOT LOADED"', () => {
        // The old document, rebuilt: every carve walled back and its longestShortestPath restored, then restamped —
        // its identity coming back as the old id is the proof this IS that document.
        const lib = PACK();
        const lsp = { mz_cross: 21, mz_hub: 23, mz_spur: 33 };
        for (const [room, cells] of Object.entries(CARVED)) {
            const e = lib.entries.find((x) => x.entry_id === room);
            for (const [x, y] of cells) e.payload.tiles[y * e.payload.width + x] = 1;
            e.payload.longestShortestPath = lsp[room];
        }
        stampLibraryIdentity(lib);
        expect(lib.library_id).toBe('demo-maze-pack-3dd25239');
        expect(plainDoor(lib).ok).toBe(false);
        const open = openDoor(lib);
        expect(open.ok).toBe(true);
        expect(open.errors).toEqual([]);
        expect(open.warnings.map((w) => w.slice(0, w.indexOf(' at ')))).toEqual([
            'entries[0]: exit pocket: exit "exit_0"', 'entries[0]: exit pocket: location slot "slot_0"',
            'entries[1]: exit pocket: exit "exit_3"', 'entries[3]: exit pocket: exit "exit_2"',
        ]);
        expect(exitPocketNoteOf(open.warnings).startsWith('⚠ WON\'T PLAY until carved — 4 exit pocket(s): ')).toBe(true);
    });

    it('a pocket DRAFT reopens; its set is not used (the download refuses by the draft\'s sentence); carved, it saves a VERSION', () => {
        const CTX = membersContextOf({ rulesSchema: loadRulesSchema(), atlasSchema: loadAtlasSchema() });
        const { lib } = carvedBack('mz_hub');
        const RING = [
            { op: 'connect', from: [0, 'exit_1'], to: [1, 'exit_3'] },
            { op: 'connect', from: [1, 'exit_1'], to: [2, 'exit_3'] },
            { op: 'connect', from: [2, 'exit_1'], to: [3, 'exit_3'] },
            { op: 'connect', from: [3, 'exit_0'], to: [0, 'exit_2'] },
        ];
        const record = (l) => {
            const s = createSetSession(createMazeSetAdapter({ rulesSchema: CTX.rulesSchema }), setRecord(l, emptyMazeOverlay()));
            for (const op of RING) expect(s.apply(op).ok).toBe(true);
            return s.record();
        };
        const plan = librarySaveOf(record(lib), 'version', CTX);
        expect(plan.draft).toBe(true);
        const saved = plan.members.find((m) => m.role === 'set').doc;
        const reopened = openDoor(saved);
        expect(reopened.ok).toBe(true);
        expect(exitPocketNoteOf(reopened.warnings)).not.toBe('');
        const arm = armOf(record(reopened.library), CTX);
        const check = arm.bindings.adapterFns.validateForDownload(arm.session);
        expect(check.ok).toBe(false);
        expect(check.errors).toContain(plan.wontPlay);
        // carve it: the room as the repaired pack holds it
        const carved = structuredClone(reopened.library);
        const i = carved.entries.findIndex((e) => e.entry_id === 'mz_hub');
        carved.entries[i] = PACK().entries.find((e) => e.entry_id === 'mz_hub');
        expect(openDoor(carved).warnings).toEqual([]);
        expect(librarySaveOf(record(carved), 'version', CTX).draft).toBe(false);
    });
});

