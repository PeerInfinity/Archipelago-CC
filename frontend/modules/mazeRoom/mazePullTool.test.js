/**
 * ⛓⛓ F6 lab-maze-pull-tool — **TRAPS THAT PULL YOU IN**: the two ops and the tool, the first tiles, Erase, copy, paste and move,
 * one trap per tile, the three lists of a copied Seedling trap, saving and play. Texts exactly as approved (⚖ the maintainer
 * 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20, questions 2 (a) and 3 (a)). The placement routes are
 * `mazeMechanismPlacement.test.js`'; the press check's own rows are `mazePressRefusal.test.js`'.
 */
import { describe, expect, it } from 'vitest';

import { createEditSession, rectCopy, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { createMazeEditAdapter, mazeEditAdapter, readMazeCell } from './mazeEditAdapter.js';
import { HAZARD_TEXTS, PULL_REACH, pullReachFrom } from './mazeHazardFeatures.js';
import { createLabFeatureTool } from './mazeLabFeatureTools.js';
import { HAZARD_TOOL_LABELS } from './mazeLabHazardTools.js';
import { editableCopy, presetRooms } from './mazePressWalk.fixture.js';
import { roomLoadError } from './mazePressRefusal.js';
import { MazeRoomEditor, PALETTE_TYPES, applyEditOp } from './mazeRoomEditor.js';
import {
    INPUT_E, INPUT_N, INPUT_S, INPUT_W, createState, deserializeMazeWorld, mazeVisitedKey, serializeMazeEntities, step, worldInputs,
} from './mazeRoomEngine.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { scriptedStep } from './tileSpike/tileStep.js';
import { deriveExportAtlasOf } from './mazeAtlasDerivation.js';
import { HAND_RULES_FIELD } from './mazeHandRule.js';
import { oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { handRuleDraftAt, withHandRule } from './mazeHandRuleTool.js';
import { emptyMazeOverlay } from './mazeSetAdapter.js';
import { LOST_GOAL_WARNING } from '../apworldEditor/saveCheck.js';
import HELPERS from './tileSpike/maze_tiles.helpers.json' with { type: 'json' };
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';

const SUIT = 'Dark Suit';
const T21 = 'Tile already holds an exit, the entrance or an entity; erase it first.';
const bytes = (w) => JSON.stringify(serializeMazeLevel(w));
const load = (p) => deserializeMazeWorld(structuredClone(p));
/** An open 9x5 floor: the entrance (1,1), the exit (10,3) on the east edge, a wall at (5,1), a button on (1,5). */
const OPEN = ['###########', '#P...#....#', '#.........#', '#.........X', '#.........#', '#W........#', '###########'];
const fresh = () => load(room(OPEN, { W: { button: 'b' } }, { buttonLib: { b: { kind: 'button', holds: 'button_1_held' } } }));
const place = (x, y, item = SUIT, more = {}) => ({ op: 'setPull', x, y, item, ...more });
const tile = (x, y, of) => ({ op: 'togglePull', x, y, of });
const ok = (w, op) => { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); return r; };
const no = (w, op, said) => {
    const before = bytes(w);
    expect(applyEditOp(w, op)).toMatchObject({ ok: false, description: said });
    expect(bytes(w)).toBe(before);
};
const keysOf = (p) => [...p.disc].filter((k) => k !== `${p.x},${p.y}`).sort();
const eraser = (() => { const e = new MazeRoomEditor({}); e.selectType(PALETTE_TYPES.ERASE); return (x, y) => e.opFor(x, y); })();

describe('the texts, exactly as approved', () => {
    it('the tool\'s, and the ops\'', () => {
        expect([HAZARD_TOOL_LABELS.pull, HAZARD_TOOL_LABELS.pullsWith, HAZARD_TOOL_LABELS.pullHint]).toEqual([
            'Trap that pulls you in', 'Pulls you in with', 'Click a tile to add it to the trap, or to take it out.']);
        expect([
            HAZARD_TEXTS.pullChooseItem(), HAZARD_TEXTS.pullPlaced(6, 3, SUIT), HAZARD_TEXTS.pullItem(6, 3, SUIT), HAZARD_TEXTS.pullsFrom(5, 3),
            HAZARD_TEXTS.pullsFromNoMore(5, 3), HAZARD_TEXTS.pullTileTaken(5, 3, 6, 3), HAZARD_TEXTS.pullNoTile(), HAZARD_TEXTS.pullOnWall(),
            HAZARD_TEXTS.pullFromExit(), HAZARD_TEXTS.pullItemIsSignal('button_1_held'), HAZARD_TEXTS.pullNotInRoom(),
        ]).toEqual([
            'Choose the item that lets the trap pull you in first.',
            'Placed a trap that pulls you in at (6,3). It works while you have Dark Suit. The room\'s rules can only be exported with a hand rule for this trap.',
            'The trap that pulls you in at (6,3) now works with Dark Suit.',
            'The trap now pulls you in from (5,3).',
            'The trap no longer pulls you in from (5,3).',
            'Tile (5,3) already belongs to the trap that pulls you in at (6,3).',
            'A trap that pulls you in needs at least one tile to pull you in from.',
            'A trap that pulls you in must be on an open tile, and can only pull you in from open tiles.',
            'A trap can\'t pull you in from an exit.',
            '"button_1_held" is already the name of a signal in this room, so it cannot be the item for this trap.',
            'The trap you copied is not in this room, so it cannot be pasted here.',
        ]);
    });
});

describe('the first tiles (question 2 (a))', () => {
    it('in the open: every tile within the reach, as many as the Seedling trap in the open has', () => {
        const w = load(room(['#########', '#P......#', '#.......#', '#.......#', '#.......X', '#.......#', '#.......#', '#########']));
        expect(PULL_REACH).toBe(2.5);
        const tiles = pullReachFrom(w, 4, 4);
        expect(tiles.length).toBe(20);
        for (const k of tiles) { const [x, y] = k.split(',').map(Number); expect((x - 4) ** 2 + (y - 4) ** 2).toBeLessThanOrEqual(6.25); }
    });
    it('walls block the reach, an exit is left out, and so are another trap\'s tiles', () => {
        const w = fresh();
        expect(pullReachFrom(w, 5, 3)).not.toContain('5,1'); // the wall itself
        expect(pullReachFrom(w, 9, 3)).not.toContain('10,3'); // the exit
        expect(pullReachFrom(fresh(), 5, 3)).not.toContain('5,0'); // nothing beyond a wall
        ok(w, place(3, 3));
        const first = new Set(keysOf(w.pulls[0]));
        expect(pullReachFrom(w, 6, 3).filter((k) => first.has(k) || k === '3,3')).toEqual([]);
        const walled = load(room(['#######', '#P....#', '#.###.#', '#.#.#.X', '#.###.#', '#.....#', '#######']));
        expect(pullReachFrom(walled, 3, 3)).toEqual([]); // a trap in a cell walled all round reaches nothing
    });
    /** ⛔ MUTANT: a line that ignores walls — the walled cell reaches its ring: red. */
    it('a trap with no tile to pull from is refused, by name', () => {
        const walled = load(room(['#######', '#P....#', '#.###.#', '#.#.#.X', '#.###.#', '#.....#', '#######']));
        no(walled, place(3, 3), HAZARD_TEXTS.pullNoTile());
    });
});

describe('setPull and togglePull', () => {
    it('placing: its own record pull_N with the rule alone, the tiles in the resolved op, and the engine plays it', () => {
        const w = fresh();
        const r = ok(w, place(5, 3));
        expect(r.description).toBe(HAZARD_TEXTS.pullPlaced(5, 3, SUIT));
        expect(r.op).toEqual({ op: 'setPull', x: 5, y: 3, item: SUIT, from: pullReachFrom(fresh(), 5, 3), gate: 'pull_1' });
        expect(w.obstacleLib.pull_1).toEqual({ id: 'pull_1', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } });
        const back = load(serializeMazeLevel(w));
        expect(bytes(back)).toBe(bytes(w));
        const walk = (inv) => {
            let s = { ...createState(back), inventory: new Set(inv) };
            for (const input of [INPUT_E, INPUT_E, INPUT_E]) s = step(back, s, input) ?? s;
            return s.player_pos;
        };
        expect(walk([SUIT])).toEqual({ x: 5, y: 3 }); // ⛓ the step into the reach at (4,1) ends on the trap
        expect(walk([])).toEqual({ x: 4, y: 1 });
        ok(w, place(2, 5)); // a second trap gets the next record
        expect(w.pulls.map((p) => p.gate)).toEqual(['pull_1', 'pull_2']);
    });

    it('a tile added, a tile taken out; changing the item; a press that changes nothing changes no bytes and says nothing', () => {
        const w = fresh();
        ok(w, place(5, 3));
        expect(ok(w, tile(6, 3, '5,3')).description).toBe(HAZARD_TEXTS.pullsFromNoMore(6, 3));
        expect(ok(w, tile(6, 3, '5,3')).description).toBe(HAZARD_TEXTS.pullsFrom(6, 3));
        expect(ok(w, place(5, 3, 'Shield')).description).toBe(HAZARD_TEXTS.pullItem(5, 3, 'Shield'));
        const before = bytes(w);
        expect(ok(w, place(5, 3, 'Shield')).description).toBe('');
        expect(bytes(w)).toBe(before);
    });

    it('each refusal by its own text, before the press check (the op\'s reason, not the check\'s)', () => {
        const w = fresh();
        ok(w, place(5, 3));
        no(w, place(5, 3, ''), HAZARD_TEXTS.pullChooseItem());
        no(w, place(0, 0), HAZARD_TEXTS.pullOnWall()); // P9: the trap on a wall
        no(w, tile(5, 1, '5,3'), HAZARD_TEXTS.pullOnWall()); // P9: a tile on a wall
        no(w, place(4, 3), HAZARD_TEXTS.pullTileTaken(4, 3, 5, 3)); // P7: a trap on another trap's tile
        no(w, place(1, 1), T21); // the entrance
        no(w, place(8, 4, 'button_1_held'), HAZARD_TEXTS.pullItemIsSignal('button_1_held')); // P11
        ok(w, place(8, 4, SUIT, { from: ['8,5'] }));
        no(w, tile(7, 3, '8,4'), HAZARD_TEXTS.pullTileTaken(7, 3, 5, 3)); // P7: a tile of another trap
        no(w, tile(10, 3, '8,4'), HAZARD_TEXTS.pullFromExit()); // P10
        no(w, tile(8, 5, '8,4'), HAZARD_TEXTS.pullNoTile()); // P8: the last tile
        // ⛓ the same presses through the page's session: the person reads the op's sentence, never the press check's
        const s = createEditSession(createMazeEditAdapter(), w);
        for (const [op, reason] of [[tile(5, 1, '5,3'), 'pull-wall'], [tile(7, 3, '8,4'), 'pull-taken'], [tile(10, 3, '8,4'), 'pull-exit'], [tile(8, 5, '8,4'), 'pull-no-tile']]) {
            expect(s.apply(op)).toMatchObject({ ok: false, reason });
        }
    });

    it('a wall painted later does not take a tile away, and the room still opens', () => {
        const w = fresh();
        ok(w, place(5, 3));
        ok(w, { op: 'setTile', x: 4, y: 3, tile: 'wall' });
        expect(w.pulls[0].disc.has('4,3')).toBe(true);
        expect(roomLoadError(w)).toBe(null);
    });

    /** ⛔ MUTANT: write the new tile into the trap's own set — the clone's trap changes too: red. */
    it('saved and loaded again byte for byte; undo exact; the recorded ops replay; a clone is never written into', () => {
        const session = createEditSession(mazeEditAdapter, fresh());
        const states = [bytes(session.record())];
        const twins = [];
        for (const op of [place(5, 3), tile(6, 3, '5,3'), tile(7, 4, '5,3'), tile(6, 3, '5,3'), place(5, 3, 'Shield'), place(1, 4), eraser(5, 3)]) {
            const twin = cloneWorld(session.record());
            twins.push([twin, bytes(twin)]);
            expect(session.apply(op).ok).toBe(true);
            states.push(bytes(session.record()));
            expect(bytes(load(serializeMazeLevel(session.record())))).toBe(states.at(-1));
        }
        expect(new Set(states).size).toBe(states.length);
        for (const [twin, was] of twins) expect(bytes(twin)).toBe(was);
        const replayed = fresh();
        for (const op of session.ops()) ok(replayed, op);
        expect(bytes(replayed)).toBe(states.at(-1));
        for (let i = states.length - 2; i >= 0; i -= 1) { session.undo(); expect(bytes(session.record())).toBe(states[i]); }
    });
});

describe('Erase, copy, paste, move', () => {
    /** ⛔ MUTANT: Erase leaves the record — the room keeps `pull_1`: red. */
    it('Erase takes the trap and its record, but not a record another trap still uses', () => {
        const w = fresh();
        ok(w, place(5, 3));
        expect(ok(w, eraser(5, 3)).description).toBe('Erased trap that pulls you in at (5,3).');
        expect([w.pulls, w.obstacleLib.pull_1]).toEqual([undefined, undefined]);
        const shared = load(room(OPEN, {}, {
            pulls: [{ x: 3, y: 3, from: [{ x: 3, y: 4 }], gate: 'g' }, { x: 7, y: 3, from: [{ x: 7, y: 4 }], gate: 'g' }],
            obstacleLib: { g: { id: 'g', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } } },
        }));
        ok(shared, eraser(3, 3));
        expect(shared.obstacleLib.g).toBeDefined();
        expect(roomLoadError(shared)).toBe(null);
        ok(shared, eraser(7, 3));
        expect(shared.obstacleLib.g).toBeUndefined();
    });
    /** ⛔ MUTANT: `releaseObstacle` drops a struck record a trap names as its gate — the room no longer opens: red. */
    it('Erase of a rock whose record a trap also names as its gate keeps the record (a hand-edited room)', () => {
        const w = fresh();
        ok(w, { op: 'setStruck', x: 7, y: 2, feature: 'rock', action: 'strike_1', item: 'Sword', key: null });
        const rock = w.obstacles.get('7,2');
        w.pulls = [{ x: 3, y: 3, gate: rock, disc: new Set(['3,3', '3,4']), yields: new Set(), passes: new Set(), range: null }];
        expect(roomLoadError(w)).toBe(null);
        ok(w, eraser(7, 2));
        expect([w.obstacles.has('7,2'), Boolean(w.obstacleLib[rock]), roomLoadError(w)]).toEqual([false, true, null]);
    });
    it('changing the item of one of two traps that share a record gives that one a record of its own', () => {
        const shared = load(room(OPEN, {}, {
            pulls: [{ x: 3, y: 3, from: [{ x: 3, y: 4 }], gate: 'g' }, { x: 7, y: 3, from: [{ x: 7, y: 4 }], gate: 'g' }],
            obstacleLib: { g: { id: 'g', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } } },
        }));
        ok(shared, place(7, 3, 'Shield'));
        expect(shared.pulls.map((p) => [p.gate, shared.obstacleLib[p.gate].clear_rule.args.item_name])).toEqual([['g', SUIT], ['pull_1', 'Shield']]);
    });

    it('a copy pasted elsewhere gets a record of its own with the same item; a move keeps its record', () => {
        const s = createEditSession(mazeEditAdapter, fresh());
        s.apply(place(3, 3, SUIT, { from: ['3,4', '2,3'] }));
        const clip = rectCopy(mazeEditAdapter, s.record(), { x: 3, y: 3, w: 1, h: 1 });
        expect(s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip, 7, 3)).ok).toBe(true);
        expect(s.record().pulls.map((p) => [p.x, p.y, p.gate, keysOf(p)])).toEqual([[3, 3, 'pull_1', ['2,3', '3,4']], [7, 3, 'pull_2', ['6,3', '7,4']]]);
        const moved = createEditSession(mazeEditAdapter, fresh());
        moved.apply(place(3, 3, SUIT, { from: ['3,4', '2,3'] }));
        const c2 = rectCopy(mazeEditAdapter, moved.record(), { x: 3, y: 3, w: 1, h: 1 });
        expect(moved.apply(rectMoveOps(mazeEditAdapter, moved.record(), c2, { x: 3, y: 3 }, 7, 3)).ok).toBe(true);
        expect(moved.record().pulls.map((p) => [p.x, p.y, p.gate, keysOf(p)])).toEqual([[7, 3, 'pull_1', ['6,3', '7,4']]]);
        expect(Object.keys(moved.record().obstacleLib).filter((k) => k.startsWith('pull'))).toEqual(['pull_1']);
    });

    /** ⛔ MUTANT: a paste that lets a copied tile into another trap's tiles — two traps on one tile: red. */
    it('one trap per tile, also for paste: onto a trap\'s tile, and tiles of another trap or on an exit left out', () => {
        const s = createEditSession(mazeEditAdapter, fresh());
        s.apply(place(3, 3, SUIT, { from: ['3,4', '4,3'] }));
        s.apply(place(6, 3, SUIT, { from: ['7,3'] }));
        const clip = rectCopy(mazeEditAdapter, s.record(), { x: 3, y: 3, w: 1, h: 1 });
        // onto (5,3): its copied tile (6,3) is the other trap's own tile, (5,4) is free
        expect(s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip, 5, 4)).applied).toBe(true);
        const w = s.record();
        const keys = w.pulls.flatMap((p) => [...p.disc]);
        expect(new Set(keys).size).toBe(keys.length);
        expect(roomLoadError(w)).toBe(null);
        // ⛓ a copied tile that is another trap's own tile is left out: (3,3)'s copy at (6,2) would reach (6,3)
        const s2 = createEditSession(mazeEditAdapter, fresh());
        s2.apply(place(3, 3, SUIT, { from: ['3,4', '4,3'] }));
        s2.apply(place(6, 3, SUIT, { from: ['7,3'] }));
        expect(s2.apply(rectPasteOps(mazeEditAdapter, s2.record(), rectCopy(mazeEditAdapter, s2.record(), { x: 3, y: 3, w: 1, h: 1 }), 6, 2)).applied).toBe(true);
        expect(keysOf(s2.record().pulls.find((p) => p.x === 6 && p.y === 2))).toEqual(['7,2']);
        // a paste straight onto a tile another trap pulls from is refused by P7
        const r = applyEditOp(cloneWorld(w), { op: 'setPull', x: 4, y: 3, copy: 'pull_1', from: ['4,4'] });
        expect(r).toMatchObject({ ok: false, description: HAZARD_TEXTS.pullTileTaken(4, 3, 3, 3) });
    });

    /** ⛓ lab-25: a paste that replaces a trap takes its record too, unless another trap names it (Phase 0 § 2: a left record makes the room unexportable). */
    it('a paste over a trap\'s tile takes the trap\'s record, and keeps a record another trap still names', () => {
        const s = createEditSession(mazeEditAdapter, fresh());
        s.apply(place(3, 3, SUIT, { from: ['3,4'] }));
        expect(s.apply(rectPasteOps(mazeEditAdapter, s.record(), rectCopy(mazeEditAdapter, s.record(), { x: 2, y: 2, w: 1, h: 1 }), 3, 3)).applied).toBe(true);
        expect([s.record().pulls, s.record().obstacleLib.pull_1]).toEqual([undefined, undefined]);
        const shared = createEditSession(mazeEditAdapter, load(room(OPEN, {}, {
            pulls: [{ x: 3, y: 3, from: [{ x: 3, y: 4 }], gate: 'g' }, { x: 7, y: 3, from: [{ x: 7, y: 4 }], gate: 'g' }],
            obstacleLib: { g: { id: 'g', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } } },
        })));
        expect(shared.apply(rectPasteOps(mazeEditAdapter, shared.record(), rectCopy(mazeEditAdapter, shared.record(), { x: 2, y: 2, w: 1, h: 1 }), 3, 3)).applied).toBe(true);
        expect([shared.record().pulls.length, Boolean(shared.record().obstacleLib.g)]).toEqual([1, true]);
    });

    it('a trap whose record is not in this room is refused by P12', () => {
        no(fresh(), { op: 'setPull', x: 4, y: 3, copy: 'pull_9', from: ['4,4'] }, HAZARD_TEXTS.pullNotInRoom());
    });

    /** ⛓ lab-25 condition 2: a pasted pull carries no event or events name, and nothing that lets a copy drop `shared_world`. */
    it('a pasted record is the rule alone; a copied Seedling room keeps its shared_world through a paste', () => {
        const w = load(room(OPEN, {}, {
            pulls: [{ x: 3, y: 3, from: [{ x: 3, y: 4 }], gate: 'g' }],
            obstacleLib: { g: { id: 'g', kind: 'pull', name: 'lavatrap', color: '#d0602a', event: 'ev', events: [{ name: 'evs', probe: 'N' }], clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } } },
        }));
        ok(w, { op: 'setPull', x: 7, y: 3, copy: 'g', from: ['7,4'] });
        expect(w.obstacleLib.pull_1).toEqual({ id: 'pull_1', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } });
        const [id, payload] = presetRooms().find(([, p]) => p.pulls?.length && p.shared_world);
        const copy = editableCopy(id, payload);
        const cw = deserializeMazeWorldWithKinds(structuredClone(copy));
        const s = createEditSession(mazeEditAdapter, cw);
        const p = cw.pulls[0];
        const clip = rectCopy(mazeEditAdapter, cw, { x: p.x, y: p.y, w: 1, h: 1 });
        const free = [...Array(cw.width * cw.height).keys()].map((i) => [i % cw.width, Math.floor(i / cw.width)])
            .find(([x, y]) => s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip, x, y)).applied);
        expect(free).toBeDefined();
        expect(serializeMazeLevel(s.record()).shared_world ?? null).toEqual(serializeMazeLevel(cw).shared_world ?? null);
        expect(readMazeCell(s.record(), ...free).entity.pull.gate).toMatch(/^pull_\d+$/);
    });
});

describe('a copied Seedling trap: its three lists follow its tiles', () => {
    const ROOMS = presetRooms().filter(([, p]) => p.pulls?.length).map(([id, p]) => [id, editableCopy(id, p)]);
    /** ⛔ MUTANT: the tile added isn't added to `range` — the room no longer loads: red. */
    /** ⛓ through the page's session: a tile out that would leave a step two traps take is the press check's (`two-pulls`). */
    it.each(ROOMS)('%s: every tile taken out and put back, the room loads after each; a tile out leaves passes and yields', (_id, payload) => {
        const s = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(structuredClone(payload)));
        let pressed = 0;
        for (const trap of s.record().pulls) {
            for (const key of keysOf(trap)) {
                const [x, y] = key.split(',').map(Number);
                const of = `${trap.x},${trap.y}`;
                const out = s.apply(tile(x, y, of));
                if (!out.applied) { expect(['two-pulls', 'pull-no-tile']).toContain(out.reason); continue; }
                pressed += 1;
                const w = s.record();
                const now = w.pulls.find((p) => p.x === trap.x && p.y === trap.y);
                expect([...now.passes].some((st) => st.endsWith(`>${key}`))).toBe(false);
                expect([...now.yields].some((st) => st.endsWith(`>${key}`))).toBe(false);
                expect(roomLoadError(w), `${of} -${key}`).toBe(null);
                const back = s.apply(tile(x, y, of));
                if (back.applied) {
                    const again = s.record().pulls.find((p) => p.x === trap.x && p.y === trap.y);
                    if (again.range) expect(again.range.has(key)).toBe(true);
                    expect([...again.yields].some((st) => st.startsWith(`${key}>`))).toBe(false);
                    expect(roomLoadError(s.record()), `${of} +${key}`).toBe(null);
                }
            }
        }
        expect(pressed).toBeGreaterThan(0);
    });
    /** ⛔ MUTANT: a tile added is not added to `range` — the loader refuses, the press check with it: red. */
    it('a tile added to a trap with a range joins its range, and the room opens', () => {
        const [, payload] = ROOMS.find(([, p]) => p.pulls.some((q) => q.range?.length));
        const s = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(structuredClone(payload)));
        const trap = s.record().pulls.find((p) => p.range);
        const of = `${trap.x},${trap.y}`;
        const w = s.record();
        const added = [...Array(w.width * w.height).keys()].map((i) => [i % w.width, Math.floor(i / w.width)])
            .filter(([x, y]) => !trap.range.has(`${x},${y}`)).find(([x, y]) => s.apply(tile(x, y, of)).applied);
        expect(added).toBeDefined();
        expect(s.record().pulls.find((p) => p.x === trap.x && p.y === trap.y).range.has(added.join(','))).toBe(true);
        expect(roomLoadError(s.record())).toBe(null);
    });
    it('level 78\'s trap that yields: a yielded step\'s origin added to it leaves its yields', () => {
        const [id, payload] = ROOMS.find(([, p]) => p.pulls.some((q) => q.yields?.length));
        const w = deserializeMazeWorldWithKinds(structuredClone(payload));
        const trap = w.pulls.find((p) => p.yields.size > 0);
        const [from] = [...trap.yields][0].split('>');
        const [x, y] = from.split(',').map(Number);
        const r = applyEditOp(w, tile(x, y, `${trap.x},${trap.y}`));
        // ⛓ the origin is another trap's tile or free: either the op refuses by P7, or the yield goes with it
        if (r.ok) expect([...w.pulls.find((p) => p.x === trap.x && p.y === trap.y).yields].some((st) => st.startsWith(`${from}>`))).toBe(false);
        else expect(r.description).toMatch(/already belongs to the trap that pulls you in/);
        expect(id).toMatch(/level_78/);
    });
});

describe('the tool', () => {
    it('no item: P3; a click places and selects; with a trap selected a click changes its tiles, and another trap is selected instead', () => {
        const t = createLabFeatureTool();
        t.arm('hazardPull');
        const w = fresh();
        expect(t.opAt(w, 5, 3)).toEqual({ refused: HAZARD_TEXTS.pullChooseItem() });
        t.hazard.item = SUIT;
        const op = t.opAt(w, 5, 3);
        expect(op).toEqual(place(5, 3));
        ok(w, op);
        expect(t.hazard.selectedIn(w)).toEqual({ x: 5, y: 3, item: SUIT });
        expect(t.opAt(w, 6, 3)).toEqual(tile(6, 3, '5,3'));
        ok(w, place(1, 4, SUIT, { from: ['1,5'] }));
        expect(t.opAt(w, 1, 4)).toEqual(place(1, 4));
        expect(t.hazard.selectedIn(w)).toEqual({ x: 1, y: 4, item: SUIT });
        expect(t.hazard.changeOp(w, 'Shield')).toEqual(place(1, 4, 'Shield'));
        t.arm('hazardSink');
        expect(t.hazard.selected).toBe(null);
    });
});

describe('a block on the trap\'s tile (design-25 P3, known limit)', () => {
    const blocked = () => load(room(['#########', '#P......X', '#.......#', '#.......#', '#########'], {}, {
        blocks: [{ x: 5, y: 3 }],
        pulls: [{ x: 5, y: 3, from: [{ x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'g' }],
        obstacleLib: { g: { id: 'g', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } } },
    }));
    it('the player is pulled onto the block\'s tile and walks off in every open direction; native and scripted step agree', () => {
        const w = blocked();
        let s = { ...createState(w), inventory: new Set([SUIT]) };
        for (const input of [INPUT_E, INPUT_E]) s = step(w, s, input);
        expect([s.player_pos, s.blocks]).toEqual([{ x: 5, y: 3 }, ['5,3']]);
        const off = [INPUT_N, INPUT_E, INPUT_W, INPUT_S].map((input) => step(w, s, input)?.player_pos ?? null);
        expect(off).toEqual([{ x: 5, y: 2 }, { x: 6, y: 3 }, { x: 4, y: 3 }, null]);
        // ⛔ STOP-condition of the note's row 6: the two steps must agree on every reachable state
        const seen = new Map([[mazeVisitedKey(s), s]]);
        const queue = [{ ...createState(w), inventory: new Set([SUIT]) }];
        while (queue.length) {
            const at = queue.shift();
            for (const input of worldInputs(w)) {
                const native = step(w, at, input);
                const { next } = scriptedStep(w, at, input, HELPERS);
                expect(next === null ? null : mazeVisitedKey(next), `${input}@${mazeVisitedKey(at)}`).toBe(native === null ? null : mazeVisitedKey(native));
                if (native && !seen.has(mazeVisitedKey(native))) { seen.set(mazeVisitedKey(native), native); queue.push(native); }
            }
        }
        expect(seen.size).toBeGreaterThan(10);
    });
});

/**
 * ⛓ lab-maze-hazards' finding (landing 2 prep): a trap can't be the only way between two parts of a room's floor. Such a room isn't
 * exported, not even with a hand rule: the floor splits into two components and the derivation refuses before any hand rule is read.
 */
describe('a trap as the only way between two parts of the floor', () => {
    const exportOf = (payload) => {
        try {
            const d = deriveExportAtlasOf({ library: oneRoomLibrary('r', structuredClone(payload)), overlay: { ...emptyMazeOverlay(), start: 0 } });
            return d.derivation?.refused?.message ?? (d.atlas ? 'exported' : 'no atlas');
        } catch (e) { return e.message; }
    };
    it('is refused with the split-floor sentence, with and without the hand rule the Hand rule tool drafts', () => {
        const w = load(room(['########', '#P.#...X', '#..#...#', '########']));
        ok(w, place(4, 1));
        ok(w, tile(2, 1, '4,1')); // ⛓ the tool lets a tile beyond the wall be added; only that step reaches the exit's side
        const payload = serializeMazeLevel(w);
        for (const e of payload.exits) e.side = 'E';
        expect(roomLoadError(w)).toBe(null);
        const ruled = withHandRule(payload, { ...handRuleDraftAt(payload, 4, 1).draft, rule: { rule: 'Has', args: { item_name: SUIT } } });
        for (const p of [payload, ruled]) expect(exportOf(p)).toMatch(/floor splits into more than one component/);
        // ⛓ control: with the wall opened, the same trap and hand rule reach the check (no split-floor refusal)
        const open = structuredClone(ruled);
        open.tiles[1 * open.width + 3] = 0;
        expect(exportOf(open)).not.toMatch(/floor splits/);
    });
});

/** What the APWorld Editor's route needs, loaded once: Edit ▸, close, the one document op, and the check after a save. */
const editorRoute = async () => {
    const [{ readFileSync }, { applyRulesDocOp }, { buildSidecarOp, inspectRegionRoom }, { createMazeSetAdapter, createSetSession }, { truthCells },
        { evaluateRuleAgainstInventory }, check, { substrateRegistry }] = await Promise.all([
        import('node:fs'), import('../apworldEditor/rulesDocOps.js'), import('../apworldEditor/regionRoundTrip.js'),
        import('./mazeSetAdapter.js'), import('./mazeDerivationStatus.fixture.js'), import('../shared/procgen/library.js'),
        import('../apworldEditor/saveCheck.js'), import('../shared/procgen/substrateRegistry.js'), import('./mazeRoomLibrary.js')]);
    /** `edit(world)` changes the region's room with the lab's ops; `hand`: `{rule, at: [x, y]}`, a rule the Hand rule tool drafts there. */
    const save = async (doc, region, edit, hand = null) => {
        const ins = await inspectRegionRoom(doc, '1', region);
        const lib = structuredClone(ins.session.record);
        const p0 = lib.entries[0].payload;
        const w = deserializeMazeWorldWithKinds(structuredClone(p0));
        edit(w);
        lib.entries[0].payload = { ...p0, tiles: [...w.tiles], pulls: serializeMazeEntities(w).pulls, obstacleLib: { ...p0.obstacleLib, [w.pulls[0].gate]: w.obstacleLib[w.pulls[0].gate] } };
        const set = createSetSession(createMazeSetAdapter(), { library: lib, overlay: {} });
        if (hand) {
            const payload = set.record().library.entries[0].payload;
            expect(set.apply({ op: 'replace-room', room: 0, payload: withHandRule(payload, { ...handRuleDraftAt(payload, ...hand.at).draft, rule: hand.rule }) }).ok).toBe(true);
        }
        const r = await buildSidecarOp({ saved: set.record(), inspection: ins });
        expect(r.error ?? null).toBe(null);
        const a = applyRulesDocOp(doc, r.op);
        expect(a.ok, a.error).toBe(true);
        const answer = check.answerSaveCheck({ before: doc, after: a.doc, player: '1', region }, { registry: substrateRegistry });
        return {
            payload: a.doc.preset_sidecars['1'][region].playable_payload, exits: a.doc.regions['1'][region].exits, answer,
            lines: check.saveCheckWarnings(answer, region, check.EDITED_ROOM_WORDING),
        };
    };
    return { save, truthCells, evaluateRuleAgainstInventory, preset: (path) => JSON.parse(readFileSync(`frontend/presets/${path}`, 'utf8')) };
};
const MAZE_PRESET = 'procgen_maze/AP_1/AP_1_rules.json';
const KEY = 'key_red';
/** The tool's trap at (x,y), pulling from (4,3) alone. */
const trapFrom43 = (w, x, y) => {
    const placed = applyEditOp(w, { op: 'setPull', x, y, item: KEY });
    expect(placed.ok, placed.description).toBe(true);
    if (!placed.op.from.includes('4,3')) ok(w, tile(4, 3, `${x},${y}`));
    for (const k of placed.op.from) if (k !== '4,3') ok(w, tile(...k.split(',').map(Number), `${x},${y}`));
};
const HAS_KEY = { rule: 'Has', args: { item_name: KEY } };

/**
 * ⛓ The same case through the APWorld Editor's route (Edit ▸, close, the one document op) on `region_1_0` of procgen_maze AP_1: a wall
 * on (4,2) makes the tool's trap at (4,1) the only way to exit_1. The route writes the exit's rule from the engine alone, which
 * finds no way across: `False_`, stricter than the room. That is allowed (stricter, never looser; design-26 2026-12-20), with or
 * without the hand rule the Hand rule tool drafts, and the check after the save names no rule: it says only that the world is lost by its rules.
 */
describe('the APWorld Editor route, a trap as the only way to an exit', () => {
    it('writes the exit as False_, never looser than the engine, with or without a hand rule', async () => {
        const { save, preset, truthCells, evaluateRuleAgainstInventory } = await editorRoute();
        const doc = preset(MAZE_PRESET);
        for (const rule of [null, HAS_KEY]) {
            const { payload: p, exits, answer, lines } = await save(doc, 'region_1_0', (w) => {
                w.tiles[2 * w.width + 4] = 1;
                trapFrom43(w, 4, 1);
            }, rule && { rule, at: [4, 1] });
            const exit = exits.find((x) => x.name === 'exit_1');
            const at = p.exits.find((x) => x.exit_id === 'exit_1');
            expect([p.pulls.length, p[HAND_RULES_FIELD]?.length ?? 0, exit.access_rule]).toEqual([1, rule ? 1 : 0, { rule: 'False_' }]);
            const reached = (held) => truthCells(deserializeMazeWorldWithKinds(structuredClone(p)), new Set(held)).cells.has(`${at.x},${at.y}`);
            for (const held of [[], [KEY]]) expect(!evaluateRuleAgainstInventory(exit.access_rule, new Set(held)) || reached(held)).toBe(true); // never looser
            // ⛓ control: with the key the engine does reach the exit, so False_ is stricter, not a match
            expect(reached([KEY])).toBe(true);
            expect([answer.looser, answer.undecided]).toEqual([[], null]);
            expect(lines).toEqual([LOST_GOAL_WARNING]); // the way to the goal led through that exit
        }
    });
});

/**
 * ⛓ The other case: the trap at (5,4) stands off the way and pulls from (4,3), on the only way to exit_1. With the key the player
 * can't get past, and the route's rule for the exit doesn't know. The save is kept and the editor WARNS, naming the exit, whatever the hand
 * rule says. ⛔ The exit's own rule is not pinned: it is looser than the room, and a better route may tighten it.
 */
describe('the APWorld Editor route, a trap that pulls the player off the way to an exit', () => {
    const WIDE = { rule: 'HasAll', args: { item_names: [KEY, ...Array.from({ length: 14 }, (_, i) => `Item ${i}`)] } };
    it.each([['no hand rule', null], ['a verified hand rule', { rule: 'False_' }], ['a looser one that asks for the item', HAS_KEY],
        ['a looser one that asks for nothing', { rule: 'True_' }], ['an unverified one', WIDE]])('warns after the save and names the exit: %s', async (_, rule) => {
        const { save, preset, truthCells } = await editorRoute();
        const { payload: p, answer, lines } = await save(preset(MAZE_PRESET), 'region_1_0', (w) => trapFrom43(w, 5, 4), rule && { rule, at: [4, 3] });
        expect([p.pulls.length, p[HAND_RULES_FIELD]?.length ?? 0]).toEqual([1, rule ? 1 : 0]);
        const at = p.exits.find((x) => x.exit_id === 'exit_1');
        const reached = (held) => truthCells(deserializeMazeWorldWithKinds(structuredClone(p)), new Set(held)).cells.has(`${at.x},${at.y}`);
        expect([reached([]), reached([KEY])]).toEqual([true, false]); // the engine: the trap takes the exit away
        expect([answer.looser, answer.undecided]).toEqual([[{ kind: 'exit', name: 'exit_1' }], null]);
        expect(lines).toEqual(['⚠ The edited room does not fit the rules of "region_1_0". They promise more than the room allows for: exit "exit_1". '
            + 'Undo, edit the room again, or change the rules.']);
    });
});

/** ⛓ A room whose items the check can't list: it says that it could not check (⚖ the maintainer 2026-12-20), and doesn't stay silent. */
describe('the APWorld Editor route, a trap in a room the check cannot read', () => {
    it('says that the rules could not be checked, and nothing else', async () => {
        const { save, preset } = await editorRoute();
        const { answer, lines } = await save(preset('procgen_topdown/AP_1/AP_1_rules.json'), 'YellowCastle', (w) => {
            const placed = applyEditOp(w, { op: 'setPull', x: 5, y: 1, item: 'Sword' });
            expect(placed.ok, placed.description).toBe(true);
        });
        expect(answer.looser).toEqual([]);
        expect(answer.undecided).not.toBe(null);
        expect(lines).toEqual(['The rules of "YellowCastle" could not be checked against the edited room.']);
    });
});
