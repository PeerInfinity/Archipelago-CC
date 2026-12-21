/**
 * ⛓⛓ F6 lab-maze-hazards — **PLACES WHERE BLOCKS SINK**: the op and its tool, Erase, copies and moves, saving, play,
 * the export against the engine, and the marker. Texts exactly as approved (⚖ the maintainer
 * 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20). The placement routes are `mazeMechanismPlacement.test.js`'.
 */
import { describe, expect, it } from 'vitest';

import { createEditSession, rectClearOps, rectCopy, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { recordingContext } from './drawOpRecorder.js';
import { engineRulesOf, exportVerdictsOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { drawMazeCompositeRegion } from './mazeCompositeMap.js';
import { room, truthCells } from './mazeDerivationStatus.fixture.js';
import { derivedRoomCopyOf, viewOnlySentence } from './mazeDerivedCopy.js';
import { mazeEditAdapter, readMazeCell } from './mazeEditAdapter.js';
import { seedlingDerivedRooms } from './mazeFeatureCensus.testkit.js';
import { HAZARD_OPS } from './mazeHazardFeatures.js';
import { FEATURE_TOOLS, FEATURE_TOOL_LABELS, createLabFeatureTool } from './mazeLabFeatureTools.js';
import { HAZARD_TOOLS, HAZARD_TOOL_LABELS } from './mazeLabHazardTools.js';
import { MECHANISM_TOOLS, createLabMechanismTool } from './mazeLabMechanismTools.js';
import { STRIKE_TOOLS } from './mazeLabStrikeTools.js';
import { MazeRoomEditor, PALETTE_TYPES, applyEditOp } from './mazeRoomEditor.js';
import { INPUT_E, createState, deserializeMazeWorld, isFloor, step } from './mazeRoomEngine.js';
import { COLORS, drawWorld, plainView } from './mazeRoomRender.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession, emptyMazeOverlay, setRecord } from './mazeSetAdapter.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';
import { MAZE_ART_KEYS } from './mazeTileArt.js';

const KEY_ITEM = 'key_green';
const T21 = 'Tile already holds an exit, the entrance or an entity; erase it first.';
const bytes = (w) => JSON.stringify(serializeMazeLevel(w));
const load = (p) => deserializeMazeWorld(structuredClone(p));
/** Row 1 a corridor; a wall at (4,2); an item, a door, a block and a button on row 3. */
const fresh = () => load(room(['#########', '#P......X', '#...#...#', '#L.R.B.W#', '#########'], { R: { obstacle: 'door_red' }, B: { block: true }, W: { button: 'b' } }, {
    buttonLib: { b: { kind: 'button', holds: 'sig' } },
}));
const sink = (x, y, on) => ({ op: 'toggleSink', x, y, ...(on === undefined ? {} : { on }) });
const ok = (w, op) => { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); return r; };
const eraser = (() => { const e = new MazeRoomEditor({}); e.selectType(PALETTE_TYPES.ERASE); return (x, y) => e.opFor(x, y); })();

describe('the tool', () => {
    it('its label, and its place after the mechanism tools in one box', () => {
        expect(HAZARD_TOOL_LABELS).toEqual({
            sink: 'Place where blocks sink', pull: 'Trap that pulls you in', pullsWith: 'Pulls you in with', pullHint: 'Click a tile to add it to the trap, or to take it out.',
        });
        expect([...FEATURE_TOOLS.map((t) => t.label), FEATURE_TOOL_LABELS.deleteExit, ...STRIKE_TOOLS.map((t) => t.label), ...MECHANISM_TOOLS.map((t) => t.label),
            ...HAZARD_TOOLS.map((t) => t.label)]).toEqual(['Exit (interior)', 'Entry gate', 'Delete exit', 'Breakable rock', 'Light pole', 'Rope',
            'Strike stance', 'Block kind', 'Button', 'Door', 'One-sided lock', 'Arrow trap', 'Pulser', 'Place where blocks sink', 'Trap that pulls you in']);
    });

    it('one tool armed at a time, through F3\'s tool state; its click builds the op', () => {
        const t = createLabFeatureTool();
        t.arm('hazardSink');
        expect([t.armed, t.hazard.armed, t.mechanism.armed, t.strike.armed]).toEqual(['hazardSink', 'hazardSink', null, null]);
        expect(t.opAt(fresh(), 2, 1)).toEqual(sink(2, 1));
        expect(HAZARD_OPS).toEqual(['toggleSink', 'setPull', 'togglePull']);
        t.arm('rock');
        expect([t.armed, t.hazard.armed]).toEqual(['rock', null]);
    });
});

describe('toggleSink', () => {
    it('a click makes the tile a place where blocks sink, a second one takes it back, and the bytes are as before', () => {
        const w = fresh();
        const before = bytes(w);
        expect(ok(w, sink(4, 1))).toMatchObject({ description: 'Blocks now sink at (4,1).', op: { op: 'toggleSink', x: 4, y: 1, on: true } });
        ok(w, sink(2, 2));
        expect(serializeMazeLevel(w).block_sinks).toEqual([{ x: 4, y: 1 }, { x: 2, y: 2 }]);
        expect(ok(w, sink(4, 1)).description).toBe('Blocks no longer sink at (4,1).');
        expect(serializeMazeLevel(w).block_sinks).toEqual([{ x: 2, y: 2 }]); // ⛓ the other one stays
        ok(w, sink(2, 2));
        expect(bytes(w)).toBe(before);
    });

    it('on floor, on a wall and under a door; not on an exit, the entrance, an item, a block or a button', () => {
        for (const [x, y] of [[4, 1], [4, 2], [0, 0], [3, 3]]) ok(fresh(), sink(x, y));
        for (const [x, y] of [[8, 1], [1, 1], [1, 3], [5, 3], [7, 3]]) {
            const w = fresh();
            const before = bytes(w);
            expect(applyEditOp(w, sink(x, y)), `${x},${y}`).toMatchObject({ ok: false, description: T21 });
            expect(bytes(w)).toBe(before);
        }
    });

    it('not on an arrow trap, a pulser or a trap that pulls the player in', () => {
        const w = fresh();
        for (const op of [{ op: 'setArrowTrap', x: 4, y: 0, id: null, signal: 'sig', fires: 'while_active', lane: ['4,1'] }, { op: 'setPulser', x: 6, y: 0, signal: 'sig', reach: ['6,1'] }]) ok(w, op);
        w.pulls = [{ x: 2, y: 2, from: [], gate: 'g' }];
        for (const [x, y] of [[4, 0], [6, 0], [2, 2]]) expect(applyEditOp(w, sink(x, y)), `${x},${y}`).toMatchObject({ ok: false, description: T21 });
    });

    it('a thing placed on it later does not keep it from being taken back, and stays itself', () => {
        const w = fresh();
        ok(w, sink(4, 1));
        ok(w, { op: 'setBlock', x: 4, y: 1 });
        expect(ok(w, sink(4, 1)).description).toBe('Blocks no longer sink at (4,1).');
        expect([w.blockSinks, w.blocks.has('4,1')]).toEqual([undefined, true]);
    });

    it('an op that says what it means, where it already is so, changes nothing and says nothing', () => {
        const w = fresh();
        ok(w, sink(4, 1));
        const before = bytes(w);
        expect(ok(w, sink(4, 1, true)).description).toBe('');
        expect(ok(w, sink(3, 1, false)).description).toBe('');
        expect(bytes(w)).toBe(before);
    });

    it('saved and loaded again, byte for byte; undo is exact and the recorded ops replay; a clone is never written into', () => {
        const session = createEditSession(mazeEditAdapter, fresh());
        const states = [bytes(session.record())];
        const twins = [];
        for (const op of [sink(4, 1), sink(4, 2), sink(3, 3), sink(4, 1), eraser(4, 2)]) {
            const twin = cloneWorld(session.record());
            twins.push([twin, bytes(twin)]);
            expect(session.apply(op).ok).toBe(true);
            states.push(bytes(session.record()));
            expect(bytes(load(serializeMazeLevel(session.record())))).toBe(states.at(-1));
        }
        expect(new Set(states).size).toBe(6);
        for (const [twin, was] of twins) expect(bytes(twin)).toBe(was);
        const replayed = fresh();
        for (const op of session.ops()) ok(replayed, op);
        expect(bytes(replayed)).toBe(states.at(-1));
        for (let i = states.length - 2; i >= 0; i -= 1) { session.undo(); expect(bytes(session.record())).toBe(states[i]); }
        const w = fresh(); // ⛓ and a direct op does not write into the set a clone shares
        ok(w, sink(4, 1));
        const twin = cloneWorld(w);
        ok(w, sink(6, 1));
        ok(w, eraser(4, 1));
        expect([...twin.blockSinks]).toEqual(['4,1']);
    });
});

describe('Erase, copy, paste, move, clear', () => {
    it('Erase takes the thing on the tile first, then the sink', () => {
        const w = fresh();
        ok(w, sink(3, 3));
        expect(ok(w, eraser(3, 3)).description).toBe('Erased obstacle door_red at (3,3).');
        expect(w.blockSinks.has('3,3')).toBe(true);
        expect(ok(w, eraser(3, 3)).description).toBe('Blocks no longer sink at (3,3).');
        expect(serializeMazeLevel(w)).not.toHaveProperty('block_sinks');
        expect(ok(w, eraser(3, 3)).description).toBe('Nothing to erase at (3,3).');
    });

    /** (2,1) floor, (2,2) floor with a block placed later, (4,2) wall, (3,3) under a door: each with a sink; (6,1) a plain block. */
    const sunk = () => {
        const w = fresh();
        for (const [x, y] of [[2, 1], [2, 2], [4, 2], [3, 3]]) ok(w, sink(x, y));
        ok(w, { op: 'setBlock', x: 2, y: 2 });
        ok(w, { op: 'setBlock', x: 6, y: 1 });
        return w;
    };
    const open = () => createEditSession(mazeEditAdapter, sunk());
    const clip = (s, x, y) => rectCopy(mazeEditAdapter, s.record(), { x, y, w: 1, h: 1 });
    const cell = (s, x, y) => {
        const { tile, entity } = readMazeCell(s.record(), x, y);
        return JSON.stringify({ tile, sink: entity?.sink ?? false, block: Boolean(entity?.block), obstacle: entity?.obstacle ?? null });
    };

    it('a pasted tile holds what the copied one held, and nothing of what was there', () => {
        for (const from of [[2, 1], [2, 2], [4, 2], [3, 3], [6, 1], [5, 1]]) {
            for (const to of [[5, 2], [3, 3], [2, 2], [4, 2], [6, 1]]) {
                const s = open();
                const want = cell(s, ...from);
                const r = s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip(s, ...from), ...to));
                expect(r.ok, `${from} to ${to}: ${r.description}`).toBe(true);
                expect(cell(s, ...to), `${from} to ${to}`).toBe(want);
                expect(cell(s, ...from), `${from} to ${to}`).toBe(String(from) === String(to) ? want : cell(open(), ...from));
            }
        }
    });

    it('not pasted onto an exit: nothing is changed', () => {
        const s = open();
        const before = bytes(s.record());
        const r = s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip(s, 2, 1), 8, 1));
        expect(r).toMatchObject({ ok: false });
        expect(r.description).toContain(T21);
        expect(bytes(s.record())).toBe(before);
    });

    it('a move takes the sink along; a clear leaves neither the thing nor the sink; one undo each', () => {
        const s = open();
        const before = bytes(s.record());
        const [held, empty] = [cell(s, 2, 2), cell(s, 5, 1)];
        expect(s.apply(rectMoveOps(mazeEditAdapter, s.record(), clip(s, 2, 2), { x: 2, y: 2 }, 5, 2)).ok).toBe(true);
        expect([cell(s, 2, 2), cell(s, 5, 2)]).toEqual([empty, held]);
        s.undo();
        expect(bytes(s.record())).toBe(before);
        expect(s.apply(rectClearOps(mazeEditAdapter, s.record(), { x: 2, y: 1, w: 3, h: 3 })).ok).toBe(true);
        expect(s.record().blockSinks).toBeUndefined();
        s.undo();
        expect(bytes(s.record())).toBe(before);
    });
});

it('a Seedling-derived room is view-only; its editable copy takes the op', () => {
    const payload = seedlingDerivedRooms().find((pp) => pp.level === 62);
    const { entry: copy } = derivedRoomCopyOf(payload, { regionId: 'level_62' });
    const derived = { entry_id: 'level_62', substrate: 'maze', payload };
    const close = (entry) => {
        const set = createSetSession(createMazeSetAdapter(), setRecord({ schema_version: 1, library_id: 't', name: 't', entries: [structuredClone(entry)] }));
        const session = createEditSession(mazeEditAdapter, load(entry.payload));
        const free = [...session.record().tiles.keys()].map((i) => sink(i % payload.width, Math.floor(i / payload.width)))
            .find((op) => applyEditOp(cloneWorld(session.record()), op).ok);
        expect(session.apply(free).ok).toBe(true);
        closeRoomSession(set, session, 0);
        return [set.record().library.entries[0].payload.block_sinks, free];
    };
    expect(() => close(derived)).toThrow(viewOnlySentence(derived, 0));
    const [saved, { x, y }] = close(copy);
    expect(saved).toContainEqual({ x, y });
});

/* ── play ───────────────────────────────────────────────────────────── */

/* ⛓ On the Maze Room panel itself: `mazeLoadedRoomDoor.test.js` (the lab's door for the room of a loaded world). */
it('a pushed block sinks; one placed on a sink stays until it is pushed away', () => {
    const played = (at) => {
        const w = fresh();
        ok(w, sink(...at));
        ok(w, { op: 'setBlock', x: 3, y: 1 });
        const world = load(serializeMazeLevel(w));
        let s = createState(world);
        for (let i = 0; i < 2; i += 1) s = step(world, s, INPUT_E);
        return s.blocks;
    };
    expect(played([4, 1])).toEqual(['5,3']);
    expect(played([3, 1])).toContain('4,1');
});

it('the lab\'s rules.json holds the rules of the room and its walls only: no block, no sink', () => {
    const w = fresh();
    Object.assign([...w.exits.values()][0], { side: 'E' });
    ok(w, sink(4, 1));
    const payload = JSON.parse(JSON.stringify(serializeMazeLevel(w)));
    const record = { library: { library_id: 'm', name: 'm', entries: [{ entry_id: 'r0', substrate: 'maze', payload }] }, overlay: { ...emptyMazeOverlay(), start: 0 } };
    const { rules } = rulesJsonOf({ record: () => record, ops: () => [] }, {}, { compileRegionAtlas });
    const [{ playable_payload: room0 }] = Object.values(rules.preset_sidecars['1']);
    expect(room0.tiles).toEqual(payload.tiles);
    for (const k of ['blocks', 'block_sinks']) expect(room0).not.toHaveProperty(k);
});

/* ── the export ─────────────────────────────────────────────────────── */

/**
 * ⛓ Random rooms made with the tools' own ops, the exported rule against the engine (`truthCells`, never the function under test)
 * from every open tile and every item list. ⛔ THE OPPOSITE CONTROL: the rules worked out WITH the sinks, held against the same
 * room WITHOUT them, promise an exit that the block shuts; the same comparison must find that, or its zero says nothing.
 */
describe('random rooms with places where blocks sink', () => {
    const rng = (seed) => () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const KEY = 'key_red';
    const [W, H] = [7, 5];
    function randomRoom(rnd) {
        const int = (n) => Math.floor(rnd() * n);
        const rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (__, x) => (x === 0 || y === 0 || x === W - 1 || y === H - 1 || rnd() < 0.2 ? '#' : '.')));
        const way = 1 + int(H - 2);
        rows[way][W - 1] = 'X';
        rows[way][W - 2] = '.';
        rows[way][1] = 'P';
        const p = room(rows.map((r) => r.join('')), {});
        for (const e of p.exits) e.side = 'E';
        const w = load(p);
        const go = (op) => op && !op.refused && applyEditOp(w, op).ok;
        const put = (make) => { for (let i = 0; i < 12; i += 1) if (go(make(int(W), int(H)))) return; };
        if (rnd() < 0.4) {
            const t = Object.assign(createLabMechanismTool(), { latch: rnd() < 0.5 });
            t.arm('mechButton');
            put((x, y) => t.opAt(w, x, y));
            t.arm('mechDoor');
            put((x, y) => t.opAt(w, x, y));
        }
        for (let n = 1 + int(2); n > 0; n -= 1) put((x, y) => ({ op: 'setBlock', x, y }));
        if (rnd() < 0.5) put((x, y) => ({ op: 'setObstacle', x, y, id: 'door_red' }));
        const beside = () => { // ⛓ a tile next to a block, or any
            const blocks = [...w.blocks.keys()];
            if (blocks.length === 0 || rnd() < 0.3) return [int(W), int(H)];
            const [x, y] = blocks[int(blocks.length)].split(',').map(Number);
            const [dx, dy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][int(4)];
            return [x + dx, y + dy];
        };
        for (let n = 1 + int(3); n > 0; n -= 1) for (let i = 0; i < 12; i += 1) if (go(sink(...beside(), true))) break;
        return w.blockSinks ? JSON.parse(JSON.stringify(serializeMazeLevel(w))) : null;
    }
    /** Every (start, item list) where the rules of `ruled` and the engine in `played` disagree. */
    function compare(ruled, played) {
        const out = { looser: 0, stricter: 0, tests: 0 };
        const exit = `${played.exits[0].x},${played.exits[0].y}`;
        const base = load(played);
        for (let i = 0; i < W * H; i += 1) {
            const entrance = { x: i % W, y: Math.floor(i / W) };
            if (!isFloor(base, entrance.x, entrance.y) || `${entrance.x},${entrance.y}` === exit) continue;
            const rule = engineRulesOf({ ...structuredClone(ruled), entrance }).exits.get('exit_0');
            const world = load({ ...played, entrance });
            for (const l of [[], [KEY]]) {
                const { cells, capped } = truthCells(world, new Set(l));
                expect(capped).toBeFalsy();
                const says = Boolean(evaluateRuleAgainstInventory(rule, new Set(l)));
                out.tests += 1;
                if (says && !cells.has(exit)) out.looser += 1;
                if (!says && cells.has(exit)) out.stricter += 1;
            }
        }
        return out;
    }

    it('the exported rules are exact; held against the room without its sinks, the same comparison finds them looser', () => {
        const rnd = rng(6);
        const got = { rooms: 0, tests: 0, looser: 0, stricter: 0, controlLooser: 0 };
        while (got.rooms < 60) {
            const p = randomRoom(rnd);
            if (p === null || exportVerdictsOf(structuredClone(p)).refusals.length > 0) continue;
            got.rooms += 1;
            const { looser, stricter, tests } = compare(p, p);
            got.looser += looser;
            got.stricter += stricter;
            got.tests += tests;
            const { block_sinks: _sinks, ...without } = p;
            if (compare(p, without).looser > 0) got.controlLooser += 1;
        }
        expect(got).toMatchObject({ looser: 0, stricter: 0 });
        expect(got.controlLooser).toBeGreaterThan(5);
        expect(got.tests).toBeGreaterThan(1000);
    });
});

/* ── the marker ─────────────────────────────────────────────────────── */

describe('the marker', () => {
    const EDGE = `strokeStyle=${JSON.stringify(COLORS.blockSinkEdge)}`;
    const BODY = `fillStyle=${JSON.stringify(COLORS.blockSink)}`;
    const VIEWS = {
        'the one-room view': (w, more = {}) => { const ctx = recordingContext(); drawWorld(ctx, w, plainView({ tilePx: 20, ...more })); return ctx.__log; },
        'the map of several rooms': (w, more = {}) => {
            const ctx = recordingContext();
            drawMazeCompositeRegion(ctx, { region_id: 'r', substrate: 'maze', playable_payload: w }, { offX: 0, offY: 0, tilePx: 20, tileArt: null, ...more });
            return ctx.__log;
        },
    };
    const SINKS = [[4, 1], [4, 2], [3, 3]];
    const withSinks = () => { const w = fresh(); for (const c of SINKS) ok(w, sink(...c)); return w; };
    /** The log less each marker, from its save to its restore. */
    const less = (log) => {
        const out = [...log];
        for (let i = out.indexOf(BODY); i >= 0; i = out.indexOf(BODY)) out.splice(i - 1, out.indexOf('restore()', i) - i + 2);
        return out;
    };

    it.each(Object.keys(VIEWS))('%s: one on every such tile, the approved picture\'s; the rest is the draw of the room without them', (name) => {
        const draw = VIEWS[name];
        const log = draw(withSinks());
        expect(log.filter((op) => op === BODY)).toHaveLength(SINKS.length);
        const from = log.indexOf(BODY);
        expect(log.slice(from - 1, log.indexOf('restore()', from) + 1)).toEqual(['save()', BODY, 'fillRect(84,24,12,12)', EDGE, 'lineWidth=1.5', 'strokeRect(84,24,12,12)',
            'beginPath()', `moveTo(${90 - 2.6},${20 + 20 * 0.42})`, `lineTo(90,${20 + 20 * 0.42 + 2.6 * 1.2})`, `lineTo(${90 + 2.6},${20 + 20 * 0.42})`, 'stroke()', 'restore()']);
        const plain = draw(fresh());
        expect(plain).not.toContain(BODY);
        expect(less(log)).toEqual(plain);
    });

    it('over the door and the wall, under an item, a block and the player', () => {
        const w = withSinks();
        ok(w, { op: 'setItem', x: 4, y: 1, id: KEY_ITEM });
        ok(w, sink(6, 1));
        ok(w, { op: 'setBlock', x: 6, y: 1 });
        const log = VIEWS['the one-room view'](w, { playerPos: { x: 4, y: 1 } });
        const last = (text) => log.findLastIndex((op) => op.startsWith(text));
        const marker = (x, y) => last(`fillRect(${x * 20 + 4},${y * 20 + 4},12,12)`);
        expect(marker(3, 3)).toBeGreaterThan(last('fillRect(62,62,16,16)')); // the door
        expect(log.indexOf('arc(90,30,6,0,6.283185307179586)')).toBeGreaterThan(marker(4, 1)); // the item's disc
        expect(last('fillRect(123,23,14,14)')).toBeGreaterThan(marker(6, 1)); // the block
        expect(last(`fillStyle=${JSON.stringify(COLORS.player)}`)).toBeGreaterThan(marker(4, 1));
    });

    it('Seedling graphics on: no marker, and no op more than without the sinks', () => {
        const seedlingSkin = { layer: { src: 'level' }, markerAlpha: 1 };
        const draw = (w) => VIEWS['the one-room view'](w, { seedlingSkin });
        expect(draw(withSinks())).toEqual(draw(fresh()));
    });

    it('a content pack can replace it, in both views', () => {
        const { key } = MAZE_ART_KEYS.blockSink;
        const art = { has: (k) => k === key, frameRect: (k) => (k === key ? { sheetRef: 's', sx: 0, sy: 0, sw: 16, sh: 16 } : null), packOf: () => 'p' };
        const tileArt = { art, images: new Map([['s', { src: 'sink' }]]) };
        for (const draw of Object.values(VIEWS)) {
            const log = draw(withSinks(), { tileArt });
            expect(log).not.toContain(BODY);
            expect(log.filter((op) => op.startsWith('drawImage({"src":"sink"}'))).toHaveLength(SINKS.length);
        }
    });

    it('it stays inside a tile of any size', () => {
        for (const tilePx of [4, 6, 8, 12, 16, 40]) {
            const log = VIEWS['the one-room view'](withSinks(), { tilePx });
            const [, , w] = log[log.indexOf(BODY) + 1].match(/\((.*)\)/)[1].split(',').map(Number);
            expect(w, tilePx).toBeGreaterThan(0);
            expect(w, tilePx).toBeLessThan(tilePx);
        }
    });
});
