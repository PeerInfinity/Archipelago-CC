/**
 * lab-moving-hazards (⚖ the maintainer 2026-12-24, a76df6fc) — **THE LAB'S MOVING HAZARDS**: the tool and its list, placing,
 * nothing on a path in either order, Erase, REPORT's line, and the ways out of the lab. Texts exactly as approved.
 * What a level's hazards are as data (saved, compared, copied) is `mazeConvertedLoad.test.js`'.
 */
import { describe, expect, it } from 'vitest';

import { createEditSession, group, rectClearOps, rectCopy, rectFillOps, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { payload as thingRoom } from '../procgenPipeline/roomPack.fixture.js';
import { computeCycleLength, generateLinearPath, generateLoopPath, LINEAR_LENGTHS, LOOP_LENGTHS } from '../shared/procgen/contentModules/hazardPathGen.js';
import { hasAnyValidMove, isPlayerStomped, validateMove } from '../shared/procgen/contentModules/hazardRuntime.js';
import { createRng } from '../shared/rng.js';
import { deriveExportAtlasOf, emptyMazeOverlay, rulesJsonOf } from './mazeAtlasDerivation.js';
import { createMazeEditAdapter, mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { noteReportRows } from './mazeGateRules.js';
import { oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { hazardReachCells, readableHazards } from './mazeHazardRule.js';
import { hazardReservedTiles } from './mazeHazardsGen.js';
import { applyDirective, labPayload, loadPayload, openEditSession, projectSession } from './mazeLab.js';
import { createLabFeatureTool } from './mazeLabFeatureTools.js';
import { HAZARD_DIR_CHOICES, HAZARD_PATHS, MOVING_HAZARD_LABELS, MOVING_HAZARD_TOOL, createLabMovingHazardTool } from './mazeLabMovingHazardTool.js';
import { strikeLinesAfter } from './mazeLabStrikeTools.js';
import { labRoundTrip } from './mazeLoadedRoomDoor.js';
import { hazardPath, movingHazardAt } from './mazeMovingHazards.js';
import { buttonAt, clone, handRoom, presetRooms, walkPresses } from './mazePressWalk.fixture.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { MazeRoomEditor, PALETTE_TYPES } from './mazeRoomEditor.js';
import { deserializeMazeWorld, isFloor } from './mazeRoomEngine.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession, downloadLibrary, setRecord } from './mazeSetAdapter.js';
import { serializeMazeLevel } from './procgenMaze.js';

const OPEN = ['##########', 'P........X', '#........#', '#........#', '#........#', '#........#', '##########'];
const load = (p) => deserializeMazeWorld(clone(p));
const bytes = (w) => JSON.stringify(serializeMazeLevel(w));
const open = (p, adapter = mazeSetRoomEditAdapter) => createEditSession(adapter, load(p));
const line = (x, y, length = 3, dir = 'E') => ({ op: 'setMovingHazard', x, y, shape: 'linear', length, dir });
const eraser = (() => { const e = new MazeRoomEditor({}); e.selectType(PALETTE_TYPES.ERASE); return (x, y) => e.opFor(x, y); })();
const did = (s, op) => { const r = s.apply(op); expect(r, r.description).toMatchObject({ ok: true, applied: true }); return r; };
const refused = (s, op, said) => {
    const [was, n] = [bytes(s.record()), s.ops().length];
    expect(s.apply(op)).toMatchObject({ ok: false, description: said });
    expect([bytes(s.record()), s.ops().length]).toEqual([was, n]);
};
/** A room with a hazard from (3,2) to (5,2), placed by the op. */
const placed = (p = handRoom(OPEN)) => { const s = open(p); did(s, line(3, 2)); return s; };
const ON = (x, y) => `(${x},${y}) is on the path of the moving hazard at (3,2), so nothing can be put there.`;
const NOT_FREE = (x, y) => `A moving hazard needs open, empty tiles on its whole path. (${x},${y}) isn't free.`;

describe('the tool and its list', () => {
    it('the words, as approved', () => {
        expect([MOVING_HAZARD_TOOL.label, MOVING_HAZARD_LABELS.path, MOVING_HAZARD_LABELS.goes, MOVING_HAZARD_LABELS.note]).toEqual(['Moving hazard', 'Path', 'Goes',
            'Hazards stand still when you walk here in the lab. They move when you play the room.']);
        expect(HAZARD_PATHS.map((p) => p.label)).toEqual(['2 tiles, back and forth', '3 tiles, back and forth', '5 tiles, back and forth', '4 tiles in a circle (2 × 2)',
            '8 tiles in a circle (3 × 3)', '8 tiles in a circle (4 × 2)', '8 tiles in a circle (2 × 4)']);
        expect(HAZARD_DIR_CHOICES.map((d) => d.label)).toEqual(['N', 'E', 'S', 'W']);
    });

    /** ⛔ MUTANT: a circle that turns the other way round, or a wrong side length. */
    it('every path is one the generator makes: the same tiles in the same order', () => {
        const rng = createRng(7);
        const floor = (w, h) => ({ width: w, height: h, tiles: new Array(w * h).fill(0) });
        expect(new Set(HAZARD_PATHS.map((p) => p.value.length))).toEqual(new Set([...LINEAR_LENGTHS, ...LOOP_LENGTHS]));
        for (const { value, label } of HAZARD_PATHS) {
            if (value.shape === 'loop') {
                const [, w, h] = label.match(/\((\d) × (\d)\)/).map(Number);
                const made = generateLoopPath(floor(w, h), { length: value.length, maxAttempts: 5000 }, rng);
                expect(hazardPath({ x: 0, y: 0, ...value }), label).toEqual(made.tiles);
            } else {
                const n = value.length;
                for (const [dir, x, y, w, h] of [['E', 0, 0, n, 1], ['W', n - 1, 0, n, 1], ['S', 0, 0, 1, n], ['N', 0, n - 1, 1, n]]) {
                    let made;
                    do made = generateLinearPath(floor(w, h), { length: n, maxAttempts: 5000 }, rng); while (made.tiles[0].x !== x || made.tiles[0].y !== y);
                    expect(hazardPath({ x, y, ...value, dir }), `${label} ${dir}`).toEqual(made.tiles);
                }
            }
        }
    });

    it('one tool armed at a time; `Goes` only for a path back and forth', () => {
        const t = createLabFeatureTool();
        t.arm('movingHazard');
        expect([t.armed, t.hazard.armed]).toEqual(['movingHazard', null]);
        expect(t.opAt(load(handRoom(OPEN)), 2, 2)).toEqual(line(2, 2, LINEAR_LENGTHS[0]));
        t.movingHazard.path = HAZARD_PATHS.at(-1).value;
        expect(t.movingHazard.hasDir()).toBe(false);
        expect(t.opAt(null, 2, 2)).toEqual({ op: 'setMovingHazard', x: 2, y: 2, ...HAZARD_PATHS.at(-1).value });
        t.arm('rock');
        expect([t.armed, t.movingHazard.armed, createLabMovingHazardTool().opAt(null, 1, 1)]).toEqual(['rock', null, null]);
    });
});

describe('placing', () => {
    /** ⛔ MUTANTS: `strikeLinesAfter`'s WATCHED without the op; `phase` or `cycleLength` left out. */
    it('each path of the list, by a click, is a hazard the export reads; UNDO and REDO', () => {
        for (const { value, label } of HAZARD_PATHS) {
            const s = open(handRoom(OPEN));
            const was = bytes(s.record());
            const t = createLabMovingHazardTool();
            t.arm('movingHazard');
            Object.assign(t, { path: value, dir: 'E' });
            const { description } = did(s, t.opAt(s.record(), 3, 2));
            const [h] = s.record().hazards;
            expect(h, label).toMatchObject({ shape: value.shape, length: value.length, cycleLength: computeCycleLength(value.shape, value.length), phase: 0 });
            expect(readableHazards(s.record()).refusal).toBeUndefined();
            const last = h.tiles.at(-1);
            expect(description).toBe(value.shape === 'loop' ? `Placed a moving hazard at (3,2). It goes round ${value.length} tiles.`
                : `Placed a moving hazard at (3,2). It goes to (${last.x},${last.y}) and back.`);
            const now = bytes(s.record());
            s.undo();
            expect(bytes(s.record())).toBe(was);
            s.redo();
            expect(bytes(s.record())).toBe(now);
        }
    });

    /** ⛔ MUTANTS: any one part left out of `partsOn`; the check of the other hazards' paths. */
    it('it needs open, empty tiles on its whole path, and names the first that is not', () => {
        const ways = {
            'a wall': (s) => refused(s, line(2, 1, 3, 'N'), NOT_FREE(2, 0)),
            'the entrance': (s) => refused(s, line(2, 1, 3, 'W'), NOT_FREE(0, 1)),
            'an exit': (s) => refused(s, line(7, 1, 3), NOT_FREE(9, 1)),
            'outside the room': (s) => { did(s, { op: 'setTile', x: 5, y: 6, tile: 'floor' }); refused(s, line(5, 5, 3, 'S'), NOT_FREE(5, 7)); },
            'another path': (s) => { did(s, line(5, 3, 2, 'S')); refused(s, line(3, 3, 5), NOT_FREE(5, 3)); },
        };
        for (const run of Object.values(ways)) run(open(handRoom(OPEN)));
        for (const [, op] of [...THINGS, TRAP]) {
            const s = open(handRoom(OPEN, buttonAt(8, 5)), withKinds);
            did(s, op(5, 2));
            refused(s, line(3, 2), NOT_FREE(5, 2));
        }
    });

    it('the ⚠ line in both orders, as approved', () => {
        const T19 = '⚠ This room cannot be exported as it is now, because of: moving hazard at (3,2). Press REPORT to see why.';
        for (const ops of [[line(3, 2), { op: 'setBlock', x: 2, y: 4 }], [{ op: 'setBlock', x: 2, y: 4 }, line(3, 2)]]) {
            const s = open(handRoom(OPEN));
            did(s, ops[0]);
            const before = s.record();
            const r = did(s, ops[1]);
            expect(strikeLinesAfter(before, s.record(), r.op)).toEqual([T19]);
        }
    });

    it('a character on the path goes to a free tile off it, and UNDO brings it back', () => {
        const who = { id: 'a', x: 3, y: 1, kind: 'character', concept: 'my:character/a', name: 'Ann', color: '#c4c9d2', symbol: 'P', description: 'd', says: 's' };
        const p = thingRoom({ things: [who] });
        const s = createEditSession(mazeSetRoomEditAdapter, { ...load(p), things: [who] });
        did(s, line(3, 1, 2, 'E'));
        const [ann] = s.record().things;
        expect(movingHazardAt(s.record(), ann.x, ann.y)).toBeNull();
        s.undo();
        expect(s.record().things).toEqual([who]);
    });
});

const KINDS = { 'my:rug': { artKey: 'tile/rug', base: 'floor' } };
const withKinds = createMazeEditAdapter({ tileKinds: KINDS, loadError: () => null });
/** One op per thing a tool can put on a tile. */
const THINGS = [
    ['a wall', (x, y) => ({ op: 'setTile', x, y, tile: 'wall' })],
    ['the entrance', (x, y) => ({ op: 'setEntrance', x, y })],
    ['an exit', (x, y) => ({ op: 'setExit', x, y, exit_id: null })],
    ['an item', (x, y) => ({ op: 'setItem', x, y, id: 'key_red' })],
    ['a flag', (x, y) => ({ op: 'setFlag', x, y, index: null })],
    ['an obstacle', (x, y) => ({ op: 'setObstacle', x, y, id: 'door_red' })],
    ['a block', (x, y) => ({ op: 'setBlock', x, y })],
    ['a button', (x, y) => ({ op: 'setButton', x, y, index: null })],
    ['an entry gate', (x, y) => ({ op: 'setEntryGate', x, y, dir: 'N', gate: null })],
    ['a place where blocks sink', (x, y) => ({ op: 'toggleSink', x, y })],
    ['a trap that pulls', (x, y) => ({ op: 'setPull', x, y, item: 'Dark Suit' })],
    ['a rug', (x, y) => ({ op: 'setTileKind', x, y, kind: 'my:rug' })],
];

/** …and an arrow trap, which needs a button to listen to. */
const TRAP = ['an arrow trap', (x, y) => ({ op: 'setArrowTrap', x, y, id: null, signal: 'button_1_held', fires: 'while_active', lane: [`${x},${y}`] })];

describe('nothing on a hazard\'s path', () => {
    /** ⛔ MUTANTS: `pathRefusal` not asked; one part left out of `partsOn`; `setTileKind` seeing the hazards itself. */
    it.each([...THINGS, TRAP])('%s is refused on every tile of it, and taken beside it', (_what, op) => {
        const s = createEditSession(withKinds, placed(handRoom(OPEN, buttonAt(8, 5))).record());
        for (const x of [3, 4, 5]) refused(s, op(x, 2), ON(x, 2));
        did(s, op(7, 4));
    });

    it('a fill, a stroke, a paste and a move that would are refused whole, and say so', () => {
        const s = placed();
        did(s, { op: 'setItem', x: 7, y: 4, id: 'key_red' });
        const w = s.record();
        const clip = rectCopy(mazeSetRoomEditAdapter, w, { x: 7, y: 4, w: 1, h: 1 });
        const said = (x) => `${ON(x, 2)} Nothing was changed.`;
        refused(s, rectFillOps(mazeSetRoomEditAdapter, w, { x: 2, y: 2, w: 3, h: 1 }, { tile: 'wall' }), said(3));
        refused(s, group('stroke', [{ op: 'setTile', x: 7, y: 5, tile: 'wall' }, { op: 'setTile', x: 5, y: 2, tile: 'wall' }]), said(5));
        refused(s, rectPasteOps(mazeSetRoomEditAdapter, w, clip, 4, 2), said(4));
        refused(s, rectMoveOps(mazeSetRoomEditAdapter, w, clip, { x: 7, y: 4, w: 1, h: 1 }, 4, 2), said(4));
    });

    it('CLEAR and a paste of open floor leave the hazard where it is', () => {
        const s = placed();
        const hazards = JSON.stringify(s.record().hazards);
        did(s, { op: 'setItem', x: 3, y: 3, id: 'key_red' });
        did(s, rectClearOps(mazeSetRoomEditAdapter, s.record(), { x: 3, y: 2, w: 3, h: 2 }));
        did(s, { op: 'setItem', x: 3, y: 3, id: 'key_red' });
        const floor = rectCopy(mazeSetRoomEditAdapter, s.record(), { x: 6, y: 4, w: 1, h: 2 });
        did(s, rectPasteOps(mazeSetRoomEditAdapter, s.record(), floor, 3, 2));
        expect([JSON.stringify(s.record().hazards), s.record().items.size]).toEqual([hazards, 0]);
        // …and a copy of the path takes no hazard along
        const path = rectCopy(mazeSetRoomEditAdapter, s.record(), { x: 3, y: 2, w: 3, h: 1 });
        s.apply(rectPasteOps(mazeSetRoomEditAdapter, s.record(), path, 3, 4));
        expect(s.record().hazards).toHaveLength(1);
    });

    /** ⛔ MUTANT: `pathRefusal` without `before`: such a room takes no edit at all. */
    it('a room that already has something on a path stays editable, there too, but gets nothing new there', () => {
        const p = handRoom(OPEN, { hazards: [{ shape: 'linear', length: 3, tiles: [3, 4, 5].map((x) => ({ x, y: 2 })), cycleLength: 4 }] });
        p.items = [{ x: 4, y: 2, id: 'key_red' }];
        const s = open(p);
        did(s, { op: 'setTile', x: 7, y: 4, tile: 'wall' });
        did(s, { op: 'setItem', x: 4, y: 2, id: 'key_blue' });
        refused(s, { op: 'setItem', x: 5, y: 2, id: 'key_red' }, ON(5, 2));
        refused(s, { op: 'setEntryGate', x: 4, y: 2, dir: 'N', gate: null }, ON(4, 2));
    });

    /** ⛔ MUTANT: `openableModel` without `pathRefusal`. */
    it('the page\'s attempt at a template puts nothing there either', () => {
        const rows = ['##########', 'P..#######', '##.......X', '##########'];
        const state = loadPayload(handRoom(rows, { hazards: [{ shape: 'linear', length: 5, tiles: [3, 4, 5, 6, 7].map((x) => ({ x, y: 2 })), cycleLength: 8 }] }));
        for (let i = 0; i < 6; i += 1) {
            for (const template of state.palette.templates.map((t) => t.name)) {
                const { record } = applyDirective(state, { template }, i);
                for (const { x, y } of record.hazards[0].tiles) {
                    expect([isFloor(record, x, y), record.obstacles.has(`${x},${y}`), record.items.has(`${x},${y}`)]).toEqual([true, false, false]);
                }
            }
        }
    });

    /** Every tool, rectangle and UNDO, at random: the room as saved never has something on a path. */
    it('a long walk of random presses never leaves anything on a path', () => {
        let met = 0;
        for (let seed = 1; seed <= 6; seed += 1) {
            const s = placed();
            const check = () => {
                for (const h of s.record().hazards ?? []) {
                    met += 1;
                    const w = s.record();
                    const reserved = hazardReservedTiles(w);
                    for (const { x, y } of h.tiles) {
                        const k = `${x},${y}`;
                        expect([isFloor(w, x, y), reserved.has(k), w.obstacles.has(k), w.blocks.has(k), w.buttons.has(k), w.hazards.filter((o) => o.tiles.some((t) => t.x === x && t.y === y)).length])
                            .toEqual([true, false, false, false, false, 1]);
                    }
                }
            };
            walkPresses(s, mazeSetRoomEditAdapter, { seed, steps: 150, onPress: check });
            while (s.ops().length > 0) { s.undo(); check(); }
        }
        expect(met).toBeGreaterThan(0);
    });
});

describe('Erase', () => {
    /** ⛔ MUTANT: `releaseMovingHazard` asks the first tile only. */
    it('on any tile of the path the whole hazard goes, the other stays; UNDO brings it back', () => {
        for (const x of [3, 4, 5]) {
            const s = placed();
            did(s, line(3, 4, 2));
            const both = bytes(s.record());
            expect(did(s, eraser(x, 2)).description).toBe('Erased moving hazard at (3,2).');
            expect(s.record().hazards.map((h) => h.tiles[0])).toEqual([{ x: 3, y: 4 }]);
            s.undo();
            expect(bytes(s.record())).toBe(both);
        }
        const last = placed();
        did(last, eraser(4, 2));
        expect(bytes(last.record())).toBe(bytes(load(handRoom(OPEN))));
    });
    /** ⛔ MUTANTS: the hazard taken last; `applyBesideThings` or `finishThings` without its question about the hazard. */
    it('the hazard goes first, the next press takes what else a loaded room has on the tile (⚖ the maintainer 2026-12-24)', () => {
        const hazards = [{ shape: 'linear', length: 2, tiles: [{ x: 3, y: 2 }, { x: 4, y: 2 }], cycleLength: 2 }];
        const p = handRoom(OPEN, { hazards });
        p.items = [{ x: 4, y: 2, id: 'key_red' }];
        const s = open(p);
        expect(did(s, eraser(4, 2)).description).toBe('Erased moving hazard at (3,2).');
        expect(s.record().items.size).toBe(1);
        expect(did(s, eraser(4, 2)).description).toBe('Erased item key_red at (4,2).');

        const who = { id: 'a', x: 4, y: 2, kind: 'character', concept: 'my:character/a', name: 'Ann', color: '#c4c9d2', symbol: 'P', description: 'd', says: 's' };
        const withAnn = () => createEditSession(mazeSetRoomEditAdapter, { ...load(handRoom(OPEN, { hazards })), things: [who] });
        const one = withAnn();
        expect(did(one, eraser(4, 2)).description).toBe('Erased moving hazard at (3,2).');
        expect(one.record().things).toEqual([who]);
        expect(did(one, eraser(4, 2)).description).toBe('Erased character "Ann" at (4,2).');
        expect(one.record().things ?? []).toEqual([]);
        // …and in one stroke: over her tile alone, and over the path's other tile first
        const over = withAnn();
        did(over, group('stroke', [eraser(4, 2), eraser(7, 4)]));
        expect([over.record().hazards, over.record().things]).toEqual([undefined, [who]]);
        const both = withAnn();
        did(both, group('stroke', [eraser(3, 2), eraser(4, 2)]));
        expect([both.record().hazards, both.record().things ?? []]).toEqual([undefined, []]);
    });
});

/** `links`: the exits of the room that lead to a neighbour and back. */
const recordOf = (payload, links = []) => {
    const overlay = { ...emptyMazeOverlay(), rooms: { 0: { locations: (payload.items ?? []).map((_, item) => ({ item, name: item === 0 ? 'Chest' : `loc_${item}`, vanilla_item: null })) } },
        links: links.map((id, i) => ({ from: [i + 1, 'back'], to: [0, id], one_way: false })) };
    const library = oneRoomLibrary('r', payload);
    for (const i of links.keys()) {
        const next = handRoom(['####', 'P..X', '####']);
        next.exits[0].exit_id = 'back';
        library.entries.push(...oneRoomLibrary(`next_${i}`, next).entries);
    }
    return { library, overlay };
};
const notesOf = (payload, links) => {
    const { derivation } = deriveExportAtlasOf(recordOf(payload, links));
    expect(derivation.refused).toBeNull();
    return noteReportRows({ maze_notes: derivation.notes }).map((r) => `[${r.kind}] ${r.text}`);
};

describe('REPORT: hazard_blocks', () => {
    const lane = (hazards, more = {}) => {
        const p = handRoom(['########', 'P......X', '########'], { ...(hazards ? { hazards } : {}), ...more });
        p.exits[0].exit_id = 'west';
        return p;
    };
    const H = { shape: 'linear', length: 3, tiles: [3, 4, 5].map((x) => ({ x, y: 1 })), cycleLength: 4 };
    const LINES = ['[hazard_blocks] r: moving hazards keep the player from exit "west" for good', '[hazard_blocks] r: moving hazards keep the player from check "Chest" for good'];

    /** ⛔ MUTANTS: the kind left out of `REPORT_NOTE_KINDS`; one of the two lists left out of `hazardBlockNotes`. */
    it('one line for each exit and check, as approved; the rules are exported, and the way is never open', () => {
        const p = lane([H], { items: [] });
        p.items = [{ x: 6, y: 1, id: 'key_red' }, { x: 1, y: 1, id: 'key_blue' }];
        expect(notesOf(p)).toEqual(LINES);
        const { rules, report } = rulesJsonOf({ record: () => recordOf(p), ops: () => [] }, {}, { compileRegionAtlas });
        expect(rules).toBeTruthy();
        expect(noteReportRows(report).map((r) => `[${r.kind}] ${r.text}`)).toEqual(LINES);
    });
    const SOME = (what) => `[hazard_blocks] r: moving hazards block ${what} from at least one way in, so the exported rule says it can't be reached`;
    /** ⛔ MUTANTS: the two lines swapped; `some` for `every` way in; only the entrance, or only the arrivals, searched; the search
     *  without `swapIn`. */
    it('in a room with more ways in, each target has one line: for good, or from at least one way in', () => {
        const corridor = (cells, items) => { const p = lane([H], { items: [] }); p.items = cells.map((x, i) => ({ x, y: 1, id: items[i] })); return p; };
        const p = corridor([6, 2], ['key_red', 'key_blue']); // "Chest" behind the hazard, loc_1 beside the entrance
        expect(notesOf(p)).toEqual(LINES);
        expect(notesOf(p, ['west'])).toEqual([SOME('exit "west"'), SOME('check "Chest"'), SOME('check "loc_1"')]);
        const { atlas } = deriveExportAtlasOf(recordOf(p, ['west']));
        expect(atlas.regions[0].locations.map((l) => l.access_rule), 'the rules still ask for every way in').toEqual([{ rule: 'False_' }, { rule: 'False_' }]);
        // the check's own way in has a lock with a condition the search can't read: one more thing to have, not a wall
        const clear_rule = { rule: 'CanReachRegion', args: { region_name: 'Elsewhere' } };
        Object.assign(p, { obstacles: [{ x: 1, y: 1, id: 'k' }], obstacleLib: { k: { id: 'k', clear_set_type: 'rule', clear_rule } } });
        expect(notesOf(p, ['west'])).toEqual([SOME('exit "west"'), SOME('check "Chest"'), SOME('check "loc_1"')]);
        // ways in at both ends, and a hazard on each side of the middle: neither reaches the check there, or the exit up from it
        const two = handRoom(['######X######', 'P...........X', '#############'], {
            hazards: [2, 8].map((x) => ({ ...H, tiles: [x, x + 1, x + 2].map((c) => ({ x: c, y: 1 })) })), items: [{ x: 6, y: 1, id: 'key_red' }] });
        two.exits.forEach((e) => Object.assign(e, e.y === 0 ? { exit_id: 'west', side: 'N' } : { exit_id: 'end' }));
        expect(notesOf(two, ['end'])).toEqual([LINES[0], SOME('exit "end"'), LINES[1]]);
    });
    it('none where the way is open', () => {
        expect(notesOf(handRoom(OPEN, { hazards: [{ ...H, tiles: H.tiles.map((t) => ({ ...t, y: 3 })) }] }))).toEqual([]);
    });
    /** ⛔ MUTANT: `hazardBlockNotes` without its question to the engine's rule. */
    it('none for what is shut without the hazards too', () => {
        const shut = lane([{ ...H, length: 2, cycleLength: 2, tiles: H.tiles.slice(0, 2) }], { entry_gates: [{ x: 2, y: 1, dir: 'E', gate: null }] });
        expect(notesOf(shut)).toEqual([]);
    });
    /** ⛔ MUTANT: `derivationViewOf` without `partsAsChildren`: `hazardBlockNotes` throws on one with its parts under `args`. */
    it.each([['children', (rule, parts) => ({ rule, children: parts })], ['args', (rule, parts) => ({ rule, args: { rules: parts } })]])(
        'the same lines behind a lock with its own condition, its parts under %s', (_n, cond) => {
            const [A, B, never] = [{ rule: 'Has', args: { item_name: 'A' } }, { rule: 'Has', args: { item_name: 'B' } }, { rule: 'False_' }];
            const behind = (clear_rule) => notesOf(lane([H], {
                obstacles: [{ x: 2, y: 1, id: 'k' }], obstacleLib: { k: { id: 'k', clear_set_type: 'rule', clear_rule } } }));
            for (const rule of ['And', 'Or']) {
                expect(behind(cond(rule, [A, B])), rule).toEqual([LINES[0]]);
                expect(behind(cond(rule, [never, never])), `${rule}, a lock that never opens`).toEqual([]);
            }
        });
    /** ⛓ lab-and-or-args. ⛔ MUTANT: `derivationViewOf` without `partsAsChildren`. */
    it('a loaded room gives the same rules and lines with the parts of its And and Or under `args` as under `children`, in a lock and on an exit', () => {
        const has = (item_name) => ({ rule: 'Has', args: { item_name } });
        const exportOf = (spelled, room) => {
            const nested = spelled('Or', [has('A'), spelled('And', [has('B'), spelled('Or', [has('C'), has('D')])])]);
            const record = recordOf({ ...room, obstacles: [{ x: 2, y: 1, id: 'k' }], obstacleLib: { k: { id: 'k', clear_set_type: 'rule', clear_rule: nested } } });
            record.overlay.rooms[0].rules = { 'exit:west': spelled('Or', [has('E'), spelled('And', [has('F'), has('A')])]) };
            const { rules, report } = rulesJsonOf({ record: () => record, ops: () => [] }, {}, { compileRegionAtlas });
            // the exit leads nowhere, so rules.json leaves it out: its rule is read where the export works it out
            const { exits, locations } = deriveExportAtlasOf(record).atlas.regions[0];
            return { rules, report, exits, locations, lines: noteReportRows(report).map((r) => `[${r.kind}] ${r.text}`) };
        };
        const spellings = [(rule, parts) => ({ rule, args: { rules: parts } }), (rule, parts) => ({ rule, children: parts })];
        /** The hazard in the way, then on a floor beside it, where the rules ask for every item. */
        const beside = { ...lane(), height: 4, tiles: [...lane().tiles.slice(0, 16), 1, 1, 1, 0, 0, 0, 1, 1, ...lane().tiles.slice(16)], hazards: [{ ...H, tiles: H.tiles.map((t) => ({ ...t, y: 2 })) }] };
        for (const [room, lines] of [[lane([H]), [LINES[0]]], [beside, []]]) {
            const [args, children] = spellings.map((spelled) => exportOf(spelled, room));
            expect(args).toEqual(children);
            expect(args.lines).toEqual(lines);
        }
        const asked = JSON.stringify(exportOf(spellings[0], beside).exits);
        for (const item of ['A', 'B', 'C', 'D', 'E', 'F']) expect(asked).toContain(`"item_name":"${item}"`);
    });
});

describe('the ways out of the lab', () => {
    /** ⛔ MUTANT: `serializeMazeLevel` without hazards: the session drops the edit, and nothing of it is left. */
    it('an edited hazard is in the set after CLOSE, in its download, and in the room loaded again', () => {
        const set = createSetSession(createMazeSetAdapter(), setRecord(oneRoomLibrary('r', handRoom(OPEN))));
        const s = placed();
        closeRoomSession(set, s, 0);
        const want = [{ shape: 'linear', length: 3, tiles: [3, 4, 5].map((x) => ({ x, y: 2 })), cycleLength: 4 }];
        expect(set.record().library.entries[0].payload.hazards).toEqual(want);
        const file = JSON.parse(JSON.stringify(downloadLibrary(set, { validate: false })));
        expect((file.library ?? file).entries[0].payload.hazards).toEqual(want);
        expect(load((file.library ?? file).entries[0].payload).hazards).toEqual(want.map((h) => ({ ...h, phase: 0 })));
        set.undo();
        expect(set.record().library.entries[0].payload).not.toHaveProperty('hazards');
    });

    /** ⛔ MUTANT: `mazeRegionRoundTrip.restamp` puts the hazards back, as it does a field the lab does not know. */
    it('a room opened by an Edit button keeps its hazards, and an erased one stays away', () => {
        const [, bare] = presetRooms('procgen_maze')[0];
        const free = bare.tiles.flatMap((t, i) => (t === 0 ? [{ x: i % bare.width, y: Math.floor(i / bare.width) }] : []))
            .filter(({ x, y }) => [bare.entrance, ...bare.exits, ...bare.items, ...bare.obstacles].every((e) => e.x !== x || e.y !== y));
        const from = free.find(({ x, y }) => free.some((t) => t.x === x && t.y === y + 1));
        const made = labRoundTrip('r', bare, (s) => did(s, line(from.x, from.y, 2, 'S')));
        expect(made.hazards.map((h) => h.tiles[0])).toEqual([from]);
        expect(labRoundTrip('r', made)).toEqual(made);
        expect(labRoundTrip('r', made, (s) => did(s, eraser(from.x, from.y + 1)))).toEqual(bare);
        // …and by the APWorld Editor's Edit button, which opens and saves with the round trip's own capture
        const byHub = (payload, op) => {
            const ctx = { regionId: 'r', payload };
            const set = createSetSession(createMazeSetAdapter(), { library: mazeRegionRoundTrip.open(ctx).session.record, overlay: {} });
            const s = open(set.record().library.entries[0].payload);
            did(s, op);
            closeRoomSession(set, s, 0);
            return mazeRegionRoundTrip.save(set.record(), ctx).payload.hazards;
        };
        expect(byHub(bare, line(from.x, from.y, 2, 'S'))).toEqual(made.hazards);
        expect(byHub(made, eraser(from.x, from.y))).toBeUndefined();
    });

    it('the single-room page loads, edits and saves them, and there and back is the same room', () => {
        const start = loadPayload(handRoom(OPEN, { hazards: [{ shape: 'loop', length: 4, tiles: hazardPath({ x: 6, y: 3, shape: 'loop', length: 4, width: 2 }), cycleLength: 4 }] }));
        expect(start.record.hazards).toHaveLength(1);
        const session = openEditSession(start);
        did(session, line(3, 2));
        const now = projectSession(start, session);
        const file = JSON.parse(JSON.stringify(labPayload(now)));
        expect(file.level.hazards).toHaveLength(2);
        const back = loadPayload(file);
        expect(bytes(back.record)).toBe(bytes(now.record));
        expect(labPayload(back).level).toEqual(file.level);
    });
});

describe('a room made with the tool plays as its rules say', () => {
    const MOVES = [[0, 0], [0, -1], [0, 1], [1, 0], [-1, 0]];
    /** The cells reached by turns that never end in a hit, by the game's own runtime functions. */
    function withoutAHit(w, hazards, period, from = 0) {
        const at = (t) => hazards.map((h) => ({ ...h, phase: t % h.cycleLength }));
        const exits = new Set([...w.exits.values()].map((e) => `${e.x},${e.y}`));
        const queue = [[w.entrance.x, w.entrance.y, from]];
        const seen = new Set([queue[0].join()]);
        const cells = new Set();
        for (const [x, y, t] of queue) {
            for (const [dx, dy] of MOVES) {
                const to = { x: x + dx, y: y + dy };
                if ((dx || dy) && (!isFloor(w, to.x, to.y) || !validateMove(at(t), { x, y }, to))) continue;
                if ((dx || dy) && exits.has(`${to.x},${to.y}`)) { cells.add(`${to.x},${to.y}`); continue; }
                const next = (t + 1) % period;
                if (isPlayerStomped(at(t), to) || !hasAnyValidMove(w, at(next), to)) continue;
                cells.add(`${to.x},${to.y}`);
                if (!seen.has([to.x, to.y, next].join())) { seen.add([to.x, to.y, next].join()); queue.push([to.x, to.y, next]); }
            }
        }
        return cells;
    }
    /** ⛔ MUTANT: `partsOn` without the item: the rules count on checks only a hit gets the player to. */
    it('random rooms: no exit and no check counts as reachable that needs a hit, also after Reset Player at any place of the round', () => {
        const rng = createRng(11);
        const int = (n) => Math.floor(rng.next() * n);
        let targets = 0;
        for (let n = 0; n < 400; n += 1) {
            const [W, H] = [6 + int(3), 4 + int(3)];
            const rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (__, x) => (x === 0 || y === 0 || x === W - 1 || y === H - 1 || rng.next() < 0.3 ? '#' : '.')));
            const [a, b] = [1 + int(H - 2), 1 + int(H - 2)];
            Object.assign(rows[a], { 0: 'P', 1: '.' });
            Object.assign(rows[b], { [W - 1]: 'X', [W - 2]: '.' });
            const s = open(handRoom(rows.map((r) => r.join(''))));
            const press = [0, 1].map(() => ({ op: 'setItem', x: 1 + int(W - 2), y: 1 + int(H - 2), id: 'key_red' }));
            for (let k = 0; k < 6; k += 1) press.splice(int(press.length + 1), 0, { op: 'setMovingHazard', x: 1 + int(W - 2), y: 1 + int(H - 2), ...HAZARD_PATHS[int(HAZARD_PATHS.length)].value, dir: 'NESW'[int(4)] });
            for (const op of press) s.apply(op);
            const w = s.record();
            if (!w.hazards) continue;
            const { hazards, lcm } = readableHazards(w);
            const rule = hazardReachCells(w, w.entrance, new Set(), hazards).cells;
            const real = Array.from({ length: lcm }, (_, t) => withoutAHit(w, hazards, lcm, t));
            for (const cell of [...[...w.exits.values()].map((e) => `${e.x},${e.y}`), ...w.items.keys()]) {
                targets += 1;
                for (const cells of real) expect(cells.has(cell), `${cell} of ${rows.map((r) => r.join('')).join(' ')}`).toBe(rule.has(cell));
            }
        }
        expect(targets).toBeGreaterThan(0);
    });
});
