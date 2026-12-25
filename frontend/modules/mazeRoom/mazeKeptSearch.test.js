/**
 * mazeKeptSearch — the same room is searched once, and what comes back is the engine's own answer for the caller's world.
 * The engine is the real one; only its extractor is counted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('./mazeRoomEngine.js', async (original) => {
    const engine = await original();
    return { ...engine, extractPathsAndObstacles: vi.fn(engine.extractPathsAndObstacles) };
});

import { createEditSession } from '../procgenCore/editCore.js';
import { mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { extractPathsAndObstacles, hasItemActions } from './mazeRoomEngine.js';
import { keptExtraction } from './mazeKeptSearch.js';
import { FEATURE_TOOLS } from './mazeLabFeatureTools.js';
import { HAZARD_TOOLS } from './mazeLabHazardTools.js';
import { MECHANISM_TOOLS } from './mazeLabMechanismTools.js';
import { MOVING_HAZARD_TOOL } from './mazeLabMovingHazardTool.js';
import { RULE_LOCK_TOOL } from './mazeLabRuleLockTools.js';
import { STRIKE_TOOLS } from './mazeLabStrikeTools.js';
import { LAB_TOOL_USES, pressTool } from './mazeLabToolUses.testkit.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { deserializeMazeWorldWithKinds as read } from './mazeTileKinds.js';

const rulesOf = (path) => JSON.parse(readFileSync(new URL(`../../presets/${path}`, import.meta.url), 'utf8'));
const TOPDOWN = rulesOf('procgen_topdown/AP_1/AP_1_rules.json');
const REGION = 'CreditsRoom';
const ROOM = TOPDOWN.preset_sidecars['1'][REGION].playable_payload;
const [ITEM, OTHER] = Object.keys(TOPDOWN.items['1']);
/** A room small enough to be searched in a moment. */
const SMALL = room(['########', '#P.....#', '#......X', '#......#', '#L.....#', '########']);
Object.assign(SMALL.exits[0], { side: 'E', exitName: 'Way out', targetRegion: 'Next door', targetExitId: 'in', isBackExit: false, isTeleporter: false });
Object.assign(SMALL.items[0], { id: ITEM, locationName: 'A place' });

const block = (x, y) => ({ op: 'setBlock', x, y });
const ONE = [block(3, 2)];
const TWO = [block(3, 2), block(5, 3)];
const edit = (world, ops) => { for (const op of ops) { const r = applyEditOp(world, op); expect(r.ok, r.message).toBe(true); } return world; };
const roomWith = (ops) => edit(read(structuredClone(SMALL)), ops);
const priced = (w) => Boolean(w.blocks?.size || w.buttons?.size || hasItemActions(w));
const answerOf = (f) => { try { return JSON.stringify(f()); } catch (e) { return `${e.constructor.name}: ${e.message}`; } };
const engineSays = (w) => answerOf(() => extractPathsAndObstacles(w, { regionId: 'r' }));
const keptSays = (w) => answerOf(() => keptExtraction(w, { regionId: 'r' }));
/** How many searches `f` costs. */
const searches = (f) => { extractPathsAndObstacles.mockClear(); f(); return extractPathsAndObstacles.mock.calls.length; };
/** So that nothing of an earlier row is still kept. */
let fresh = 0;
const forget = () => { for (let i = 0; i < 6; i++) { const w = roomWith(ONE); w.nobody = `row ${fresh++}`; keptExtraction(w); } };
beforeEach(forget);

describe('the answer is the engine\'s, for the caller\'s own world', () => {
    it('the walk below has a use for every tool of the lab', () => {
        const tools = [...FEATURE_TOOLS, ...STRIKE_TOOLS, ...MECHANISM_TOOLS, ...HAZARD_TOOLS, MOVING_HAZARD_TOOL, RULE_LOCK_TOOL];
        expect(tools.map((t) => t.kind).filter((kind) => !LAB_TOOL_USES[kind])).toEqual([]);
    });

    /** ⛔ MUTANTS: the names not written back; `sorted` sorting the exits too; an answer kept under the tile kinds only. */
    it.each(Object.keys(LAB_TOOL_USES))('after the tool "%s" and after the next one, searched and kept', (tool) => {
        const tools = Object.keys(LAB_TOOL_USES);
        const next = tools[(tools.indexOf(tool) + 1) % tools.length];
        const world = roomWith(ONE);
        for (const t of [tool, next]) {
            expect(pressTool(world, t, { x: 4, y: 3, item: OTHER }), t).toBe(true);
            const want = engineSays(world);
            expect(keptSays(world), t).toBe(want);
            expect(searches(() => expect(keptSays(world), `${t}, kept`).toBe(want))).toBe(priced(world) ? 0 : 1);
        }
    });

    /** ⛔ MUTANT: `sorted` left out of `searchedWorld`: two searches. */
    it('whatever order the blocks, buttons, items and exits were placed in; blocks and buttons in another order are one room', () => {
        const ops = [...TWO.slice(0, 1), { op: 'setMechButton', x: 5, y: 2, latch: true }, { op: 'setMechButton', x: 2, y: 2, latch: false },
            { op: 'setItem', x: 4, y: 1, id: 'key_red' }, block(5, 4)];
        const world = roomWith(ops);
        world.exits.set('second', { exit_id: 'second', x: 6, y: 1, side: null, targetRegion: 'Elsewhere' });
        delete world._exitsByPos;
        const turned = (...fields) => ({ ...world, ...Object.fromEntries(fields.map((f) => [f, new Map([...world[f]].reverse())])), _exitsByPos: undefined });
        for (const w of [world, turned('blocks'), turned('buttons'), turned('blocks', 'buttons'), turned('items'), turned('exits')]) {
            expect(keptSays(w)).toBe(engineSays(w));
        }
        expect(JSON.parse(keptSays(turned('exits'))).exits.map((e) => e.id)).toEqual([...world.exits.keys()].reverse());
        forget();
        expect(searches(() => { keptExtraction(world); keptExtraction(turned('blocks', 'buttons')); })).toBe(1);
    });

    /** ⛔ MUTANT: the names found by the item's id or the exit's tile instead of by their place in the list. */
    it('the same item on two tiles, and two exits on one tile: each gets its own names back', () => {
        const world = roomWith([...ONE, { op: 'setItem', x: 4, y: 1, id: ITEM }, { op: 'setItem', x: 5, y: 1, id: ITEM }]);
        const [first] = world.exits.values();
        world.exits.set('twin', { ...first, exit_id: 'twin', targetRegion: 'Elsewhere' });
        delete world._exitsByPos;
        expect(keptSays(world)).toBe(engineSays(world));
        expect(keptSays(world)).toBe(engineSays(world));
        expect(JSON.parse(keptSays(world)).exits.at(-1)).toMatchObject({ id: 'twin', target_region: 'Elsewhere' });
    });

    /** The engine is the only reader of the bare copy. ⛔ MUTANT: `obstacleLib` among the fields that are left out. */
    it('the engine never reads what the copy leaves out', () => {
        const LEFT_OUT = ['itemLib', 'itemLocationNames', 'longestShortestPath', '_cut', 'exitName', 'targetExitId', 'isBackExit', 'isTeleporter'];
        /** Runs the engine on `world` without `names`, on it or its exits. Any object asked for one throws, copies the engine makes included. */
        const withoutReading = (names, world) => {
            const drop = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !names.includes(k) && k !== '_exitsByPos'));
            const bare = { ...drop(world), exits: new Map([...world.exits].map(([k, e]) => [k, drop(e)])) };
            const guard = Object.fromEntries(names.map((n) => [n, { configurable: true, get() { throw new RangeError(`read ${n}`); } }]));
            Object.defineProperties(Object.prototype, guard);
            try { return answerOf(() => extractPathsAndObstacles(bare, { regionId: 'r' })); } finally { for (const n of names) delete Object.prototype[n]; }
        };
        const rooms = {
            blocks: ONE,
            'buttons, one that stays down, and a door for one': [...ONE, { op: 'setMechButton', x: 5, y: 2, latch: true },
                { op: 'setMechButton', x: 2, y: 2, latch: false, signal: 'sig' }, { op: 'setSignalDoor', x: 4, y: 3, signal: 'sig' }],
            'strike items': [{ op: 'setStruck', x: 3, y: 2, feature: 'rock', action: 'strike_1', item: ITEM, key: null },
                { op: 'setBlockKind', x: 5, y: 3, action: 'strike_1', item: ITEM, key: null }],
            ropes: [...ONE, { op: 'setStruck', x: 5, y: 2, feature: 'rope', action: 'strike_1', item: ITEM, key: null }],
            'a one-sided lock': [...ONE, { op: 'setSidedLock', x: 5, y: 2, side: 'N', item: ITEM }],
        };
        for (const [what, ops] of Object.entries(rooms)) {
            const world = roomWith(ops);
            expect(priced(world), what).toBe(true);
            expect(withoutReading(LEFT_OUT, world), what).toBe(engineSays(world));
            expect(withoutReading(['obstacleLib'], world), `${what}: the guard works`).toBe('RangeError: read obstacleLib');
        }
    });

    it('and never lets an item\'s id decide anything but its name', () => {
        const world = roomWith([...ONE, { op: 'setItem', x: 4, y: 1, id: ITEM }]);
        const other = { ...world, items: new Map([...world.items.keys()].map((cell) => [cell, OTHER])) };
        const bare = (w) => { const r = extractPathsAndObstacles(w); return JSON.stringify([r.exits, r.locations.map(({ position, paths, access_rule }) => ({ position, paths, access_rule }))]); };
        expect(bare(other)).toBe(bare(world));
        expect(keptSays(world)).toBe(engineSays(world));
        expect(keptSays(other)).toBe(engineSays(other));
    });
});

describe('what counts as the same room', () => {
    const lock = (item) => ({ op: 'setRuleLock', x: 5, y: 2, rule: { rule: 'Has', args: { item_name: item } } });
    const button = (signal) => ({ op: 'setMechButton', x: 5, y: 2, latch: false, signal });
    const rock = (item) => ({ op: 'setStruck', x: 5, y: 2, feature: 'rock', action: 'strike_1', item, key: null });
    /** ⛔ MUTANTS: `textOf` writing a Map as an object (`{}`); any one field left out of the key. */
    it.each([
        ['a wall', ONE, [...ONE, { op: 'setTile', x: 5, y: 1, tile: 'wall' }]],
        ['where a block stands', ONE, [block(4, 2)]],
        ['one block more', ONE, TWO],
        ['an item more', ONE, [...ONE, { op: 'setItem', x: 4, y: 1, id: ITEM }]],
        ['where an item lies', [...ONE, { op: 'setItem', x: 4, y: 1, id: ITEM }], [...ONE, { op: 'setItem', x: 5, y: 1, id: ITEM }]],
        ['a lock\'s rule', [...ONE, lock(ITEM)], [...ONE, lock(OTHER)]],
        ['a button\'s signal', [...ONE, button('sig_a')], [...ONE, button('sig_b')]],
        ['an action\'s item', [...ONE, rock(ITEM)], [...ONE, rock(OTHER)]],
        ['where the room is entered', ONE, [...ONE, { op: 'setEntrance', x: 4, y: 1 }]],
        ['a one-way step', ONE, [...ONE, { op: 'setEntryGate', x: 4, y: 1, dir: 'N', gate: null }]],
        ['a place where blocks sink', ONE, [...ONE, { op: 'toggleSink', x: 4, y: 1 }]],
    ])('two rooms that differ in %s are two', (_what, a, b) => {
        const [one, two] = [roomWith(a), roomWith(b)];
        expect(searches(() => { keptExtraction(one); keptExtraction(two); keptExtraction(one); keptExtraction(two); })).toBe(2);
        expect([keptSays(one), keptSays(two)]).toEqual([engineSays(one), engineSays(two)]);
    });

    it('a room edited in place is another room, and undone it is the first one again', () => {
        const world = roomWith(ONE);
        const was = keptSays(world);
        expect(searches(() => edit(world, [block(5, 3)]) && keptExtraction(world))).toBe(1);
        expect(keptSays(world)).toBe(engineSays(world));
        world.blocks.delete('5,3');
        expect(searches(() => expect(keptSays(world)).toBe(was))).toBe(0);
    });

    /** ⛔ MUTANT: the kept answer handed out itself. */
    it('a caller that writes into its answer changes nobody else\'s', () => {
        const world = roomWith(ONE);
        const want = engineSays(world);
        for (let i = 0; i < 2; i++) {
            const mine = keptExtraction(world, { regionId: 'r' });
            expect(JSON.stringify(mine)).toBe(want);
            mine.exits[0].access_rule.rule = 'True_';
            mine.exits[0].paths.length = 0;
            mine.locations.length = 0;
            mine.entrance.x = 99;
        }
        expect(keptSays(world)).toBe(want);
    });

    it('a world that can\'t be written out is searched each time', () => {
        const world = roomWith(ONE);
        world.asked = () => true;
        expect(searches(() => { keptExtraction(world); keptExtraction(world); })).toBe(2);
        world.asked = new Date(0);
        expect(searches(() => { keptExtraction(world); keptExtraction(world); })).toBe(2);
    });

    it('a room without blocks, buttons or strike items goes straight to the engine, itself', () => {
        const world = roomWith([]);
        expect(priced(world)).toBe(false);
        expect(searches(() => { keptExtraction(world); keptExtraction(world); })).toBe(2);
        expect(extractPathsAndObstacles.mock.calls[0][0]).toBe(world);
    });

    it('a fault that is no refusal of the engine is not kept', () => {
        const world = roomWith(ONE);
        extractPathsAndObstacles.mockImplementationOnce(() => { throw new TypeError('a fault'); });
        expect(() => keptExtraction(world)).toThrow(TypeError);
        expect(keptSays(world)).toBe(engineSays(world));
    });
});

/** One visit to the lab by the doors of the app: open, `ops`, CLOSE, each step's searches counted. */
function visit(payload = ROOM) {
    const ctx = { regionId: REGION, payload };
    const set = createSetSession(createMazeSetAdapter(), { library: mazeRegionRoundTrip.open(ctx).session.record, overlay: {} });
    const room = createEditSession(mazeSetRoomEditAdapter, read(set.record().library.entries[0].payload));
    return {
        set, room,
        press: (...ops) => { for (const op of ops) { const r = room.apply(op); expect(r.ok, r.description).toBe(true); } },
        close: () => closeRoomSession(set, room, 0),
        saved: () => mazeRegionRoundTrip.save(set.record(), ctx),
    };
}

describe('CLOSE', () => {
    /** ⛔ MUTANT: `captureExtract` asking the engine itself: two in the lab. */
    it('a room with two blocks is searched once in the lab, and once in the app for the save and the panel\'s readout', () => {
        const lab = visit();
        lab.press(...TWO);
        expect(searches(() => lab.close())).toBe(1);
        forget(); // the app is another page, with nothing kept from the lab's
        let saved;
        expect(searches(() => { saved = lab.saved(); keptExtraction(read(saved.payload)); })).toBe(1);
        // the panel's room holds the items the world put there
        const adopted = read({ ...saved.payload, items: saved.payload.items.map((i) => ({ ...i, id: OTHER })) });
        expect(searches(() => keptExtraction(adopted))).toBe(0);
        expect(keptSays(adopted)).toBe(engineSays(adopted));
    });

    it('…and so is undoing that CLOSE and doing it again', () => {
        const lab = visit();
        lab.press(...TWO);
        lab.close();
        const closed = JSON.stringify(lab.set.record());
        expect(searches(() => { lab.set.undo(); lab.set.redo(); })).toBe(0);
        expect(JSON.stringify(lab.set.record())).toBe(closed);
    });

    /** ⛔ MUTANT: a refusal kept without being thrown again. */
    it.each([
        ['too many items', (lab) => {
            const world = lab.room.record();
            const names = Array.from({ length: 13 }, (_, i) => `Item ${i}`);
            world.obstacleLib = { ...world.obstacleLib, many: { id: 'many', clear_set: [names] } };
            world.obstacles.set('5,2', 'many');
        }, /item axis has \d+ items, over the cap/],
        ['an obstacle the search can\'t price', (lab) => {
            const world = lab.room.record();
            world.obstacleLib = { ...world.obstacleLib, odd: { id: 'odd', clear_set_type: 'rule', clear_rule: { rule: 'CanReach', args: {} } } };
            world.obstacles.set('5,2', 'odd');
        }, /'odd' clear_rule kind 'CanReach' is not one the block-world search can price/],
    ])('refused for %s: the same sentence at every press, the edits stay, and repaired it closes', (_what, spoil, sentence) => {
        const lab = visit();
        lab.press(...ONE);
        spoil(lab);
        const before = JSON.stringify(lab.set.record());
        const said = [1, 2, 3].map(() => { try { lab.close(); return null; } catch (e) { return e.message; } });
        expect(said[0]).toMatch(sentence);
        expect(said).toEqual([said[0], said[0], said[0]]);
        expect(`Error: ${said[0]}`).toBe(engineSays(lab.room.record()));
        expect(JSON.stringify(lab.set.record())).toBe(before);
        expect(lab.room.ops()).toHaveLength(ONE.length);
        lab.room.record().obstacles.delete('5,2');
        lab.close();
        expect(lab.set.record().library.entries[0].payload.blocks).toEqual([{ x: 3, y: 2 }]);
    });

    it('a room that closed and then gets too many positions is refused, in the engine\'s words', () => {
        const lab = visit();
        lab.press(...TWO);
        lab.close();
        const again = createEditSession(mazeSetRoomEditAdapter, read(lab.set.record().library.entries[0].payload));
        expect(again.apply(block(5, 1)).ok).toBe(true);
        const before = JSON.stringify(lab.set.record());
        const close = () => { try { closeRoomSession(lab.set, again, 0); return null; } catch (e) { return e.message; } };
        let said;
        expect(searches(() => { said = close(); })).toBe(1);
        expect(said).toMatch(/block-world search under \{.*\} exceeded \d+ states/);
        expect(searches(() => expect(close()).toBe(said))).toBe(0);
        // where the limit is met doesn't depend on which block was placed first
        const turned = again.record();
        expect(engineSays({ ...turned, blocks: new Map([...turned.blocks].reverse()) })).toBe(`Error: ${said}`);
        expect(JSON.stringify(lab.set.record())).toBe(before);
    });
});
