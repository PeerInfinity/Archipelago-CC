/**
 * mazeRoom/mazePlayStart.test — the rules the APWorld Editor's room save writes for a room with a button, held to play
 * (maze-export-play-start).
 *
 * THE EXAMPLE: a generated room, a pocket dug beside the exit the player comes in by, a latching button in it, and its door
 * on the way on. The pocket is reached only over the exit's own tile, and in play a move onto an exit leaves the room.
 * The saved file is loaded by the player's own code (`buildWarehouse`, `arrivedFromFor`, `mazeSpawn`) and walked by a search
 * over the engine's `step` written out HERE, never by the function under test.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';

import './mazeRoomLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { buildSidecarOp, inspectRegionRoom } from '../apworldEditor/regionRoundTrip.js';
import { rederiveRegionRules } from '../apworldEditor/regionRederive.js';
import { rulesEditAdapter } from '../apworldEditor/rulesEditAdapter.js';
import { applyRulesDocOp } from '../apworldEditor/rulesDocOps.js';
import { EDITED_ROOM_WORDING, LOST_GOAL_WARNING, answerSaveCheck, looserRulesWarning, saveCheckJob, saveCheckWarnings } from '../apworldEditor/saveCheck.js';
import { mazeSpawn } from './mazeArrival.js';
import { hazardReachCells } from './mazeHazardRule.js';
import { PLAY_START_MAX_STATES, heldToPlay, playWalk } from './mazePlayStart.js';
import {
    INPUT_WAIT, createState, deserializeMazeWorld, extractPathsAndObstacles, getExitAt, mazeVisitedKey, step, worldInputs,
} from './mazeRoomEngine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const clone = (v) => JSON.parse(JSON.stringify(v));
const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const TRUE = { rule: 'True_' };
const NEVER = { rule: 'False_' };
const key = (c) => `${c.x},${c.y}`;

const TMP = mkdtempSync(join(tmpdir(), 'play-start-mutants-'));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));
let mutants = 0;
/** A mutated copy of `mazePlayStart.js`; the edit must apply exactly once. */
async function mutantOf(from, to) {
    const src = readFileSync(join(HERE, 'mazePlayStart.js'), 'utf8');
    expect(src.split(from).length - 1, `the mutant "${from}" must apply once`).toBe(1);
    const out = join(TMP, `m${++mutants}.mjs`);
    writeFileSync(out, src.replace(from, to).replace(/from '(\.\.?\/[^']+)'/g, (_, spec) => `from '${pathToFileURL(join(HERE, spec)).href}'`));
    return import(pathToFileURL(out).href);
}

/** Play: every tile a player who comes in at `at` can stand on. A move that ends on any exit leaves the room. */
function playCells(world, at, inventory) {
    const w = { ...world, items: new Map(), entrance: at };
    const first = createState(w);
    first.inventory = inventory instanceof Map ? inventory : new Set(inventory);
    const inputs = [...new Set([...worldInputs(w), INPUT_WAIT])];
    const seen = new Set([mazeVisitedKey(first)]);
    const cells = new Set([key(at)]);
    const queue = [first];
    for (const s of queue) {
        for (const input of inputs) {
            const n = step(w, s, input);
            if (!n) continue;
            cells.add(key(n.player_pos));
            if (key(n.player_pos) !== key(s.player_pos) && getExitAt(w, n.player_pos.x, n.player_pos.y) !== null) continue;
            const k = mazeVisitedKey(n);
            if (!seen.has(k)) { seen.add(k); queue.push(n); }
        }
    }
    return cells;
}

/* ── the example ─────────────────────────────────────────────────────── */
const P = '1';
const ROOM = 'region_2_1';
const DOC = JSON.parse(readFileSync(join(HERE, '../../presets/procgen_maze/AP_2/AP_2_rules.json'), 'utf8'));
const LATCH = { b: { kind: 'button', holds: 'sw', latch: {} } };
const DOOR = { D: { id: 'D', name: 'D', kind: 'door', clear_set: [['sw']] } };

/** The pocket beside the entrance exit, the button in it, the door on the first tile past the exit's inner neighbour. */
function withPocket(p) {
    const e = p.entrance;
    const tile = (x, y) => p.tiles[y * p.width + x];
    expect([getExitAt(deserializeMazeWorld(p), e.x, e.y) !== null, tile(e.x - 1, e.y), tile(e.x - 1, e.y - 1), tile(e.x + 1, e.y - 1)],
        'premise: the entrance is an exit, walls west of it and north-west, floor north-east').toEqual([true, 1, 1, 0]);
    p.tiles[e.y * p.width + e.x - 1] = 0;
    p.buttons = [{ x: e.x - 1, y: e.y, id: 'b' }];
    p.buttonLib = clone(LATCH);
    p.obstacleLib = { ...p.obstacleLib, ...clone(DOOR) };
    p.obstacles.push({ x: e.x + 1, y: e.y - 1, id: 'D' });
}
/** Edit ▸ and save, as the editor does; `rules` puts other rules in the op (an older editor's). */
async function saved(edit, { rules = null, from = DOC } = {}) {
    const inspection = await inspectRegionRoom(from, P, ROOM);
    expect(inspection.ok, inspection.why).toBe(true);
    const library = clone(inspection.session.record);
    edit(library.entries[0].payload);
    const { op, error } = await buildSidecarOp({ saved: { library, overlay: {} }, inspection });
    expect(error).toBeUndefined();
    if (rules) op.rules = rules(op.payload, op.rules);
    const res = applyRulesDocOp(from, op);
    expect(res.ok, res.error).toBe(true);
    return { op, doc: clone(res.doc) };
}
/** The rules of the engine alone: what the save wrote before this slice. */
function engineRules(payload, rules) {
    const world = deserializeMazeWorld(payload);
    const c = compileRegion(extractPathsAndObstacles(world, { regionId: ROOM }), { obstacleLib: world.obstacleLib });
    const out = clone(rules);
    for (const e of payload.exits) out.exits[e.exitName] = c.exits.find((x) => x.id === e.exit_id).rule;
    for (const i of payload.items) out.locations[i.locationName] = c.locations.find((l) => key(l.position) === key(i)).rule;
    return out;
}
const rulesIn = (doc) => new Map([...doc.regions[P][ROOM].exits, ...doc.regions[P][ROOM].locations].map((e) => [e.name, e.access_rule]));
const warnings = (doc, before = DOC) => {
    const answer = answerSaveCheck(saveCheckJob({ before, after: doc, player: P, region: ROOM }), { registry: substrateRegistry });
    return { answer, lines: saveCheckWarnings(answer, ROOM, EDITED_ROOM_WORDING) };
};
const KEYS = [...new Set(Object.values(DOC.regions[P]).flatMap((r) => r.locations).map((l) => l.item?.name).filter((n) => /key/.test(n ?? '')))];

/** What the rules of the saved room promise and play does not give, coming in by the entrance's own exit, with every key. */
function brokenPromises(doc) {
    const quiet = { warn() {}, info() {}, debug() {}, error() {} };
    const warehouse = buildWarehouse(doc, P, substrateRegistry, { logger: quiet });
    const { world } = warehouse.get(ROOM);
    const back = [...world.exits.values()].find((e) => key(e) === key(world.entrance));
    const into = doc.regions[P][back.targetRegion].exits.find((e) => e.connected_region === ROOM);
    const at = mazeSpawn(world, arrivedFromFor(warehouse, { sourceRegion: back.targetRegion, exitName: into.name }), ROOM).spawnAt ?? world.entrance;
    expect(key(at)).toBe(key(world.entrance));
    const tiles = new Map([...[...world.exits.values()].map((e) => [e.exitName, key(e)]), ...[...world.itemLocationNames].map(([k, n]) => [n, k])]);
    const cells = playCells(world, at, KEYS);
    return [...rulesIn(doc)].filter(([name, rule]) => evaluateRuleAgainstInventory(rule, new Set(KEYS)) && !cells.has(tiles.get(name))).map(([name]) => name).sort();
}

describe('the APWorld Editor saves a room whose button lies across the exit the player came in by', () => {
    it('the saved file, walked in play, gives everything its rules promise; the engine\'s own rules do not', async () => {
        expect(KEYS.length).toBeGreaterThan(1);
        // ⛔ MUTANT: the save writes the engine's rules (the call taken out)
        const before = await saved(withPocket, { rules: engineRules });
        const broken = brokenPromises(before.doc);
        expect(broken.length).toBeGreaterThan(0);

        const { doc, op } = await saved(withPocket);
        expect(sidecarButtons(doc), 'the played room keeps its button').toBe(1);
        expect(brokenPromises(doc)).toEqual([]);
        const was = rulesIn(before.doc);
        for (const [name, rule] of rulesIn(doc)) expect([name, rule]).toEqual([name, broken.includes(name) ? NEVER : was.get(name)]);
        expect(op.op).toBe('replace-region-sidecar');
    });

    it('the two sentences: the rule warning before, "can\'t be won" after', async () => {
        const before = await saved(withPocket, { rules: engineRules });
        const now = await saved(withPocket);
        const old = warnings(before.doc);
        expect(old.answer.looser.map((l) => l.name).sort()).toEqual(brokenPromises(before.doc));
        expect(old.lines).toEqual([looserRulesWarning(ROOM, old.answer.looser, EDITED_ROOM_WORDING)]);
        expect(warnings(now.doc).lines).toEqual([LOST_GOAL_WARNING]);
    });

    it('"Re-derive rules ▸": the same rules while the edit is in the session; a file opened afresh keeps the ones it has', async () => {
        const session = (base, ops) => {
            const s = createEditSession(rulesEditAdapter, base);
            for (const op of ops) expect(s.apply(op).applied).toBe(true);
            return { base, ops: s.ops(), doc: s.record() };
        };
        const now = await saved(withPocket);
        const same = await rederiveRegionRules(session(DOC, [now.op]), P, ROOM);
        expect([same.moved, same.frozen]).toEqual([[], []]);

        const before = await saved(withPocket, { rules: engineRules });
        const broken = brokenPromises(before.doc);
        const names = (labels) => labels.map((l) => l.replace(/^\w+ "|"$/g, '')).sort();
        const inSession = await rederiveRegionRules(session(DOC, [before.op]), P, ROOM);
        expect(names(inSession.moved)).toEqual(broken);
        expect(rulesIn(applyRulesDocOp(before.doc, inSession.op).doc)).toEqual(rulesIn(now.doc));

        const reopened = await rederiveRegionRules(session(before.doc, []), P, ROOM);
        expect([names(reopened.moved), names(reopened.frozen)]).toEqual([[], broken]);
    });

    it('a file an older editor saved, opened afresh and saved again: its rules stay, and the rule warning comes again', async () => {
        const before = await saved(withPocket, { rules: engineRules });
        const again = await saved(() => {}, { from: before.doc });
        expect(rulesIn(again.doc)).toEqual(rulesIn(before.doc));
        const { answer, lines } = warnings(again.doc, before.doc);
        expect(answer.looser.map((l) => l.name).sort()).toEqual(brokenPromises(before.doc));
        expect(lines).toEqual([looserRulesWarning(ROOM, answer.looser, EDITED_ROOM_WORDING)]);
    });
});
const sidecarButtons = (doc) => doc.preset_sidecars[P][ROOM].playable_payload.buttons.length;

/* ── the function alone ──────────────────────────────────────────────── */
/** One column: a button above exit A, its door below A, exit B at the foot. `extra` adds to it. */
const column = (entrance, extra = {}) => ({
    width: 3, height: 7, tiles: Array.from({ length: 21 }, (_, i) => (i % 3 === 0 && i < 18 ? 0 : 1)), entrance,
    exits: [{ exit_id: 'A', x: 0, y: 2, side: 'W' }, { exit_id: 'B', x: 0, y: 5, side: 'W' }],
    buttons: [{ x: 0, y: 1, id: 'b' }], buttonLib: clone(LATCH), obstacles: [{ x: 0, y: 3, id: 'D' }], items: [], obstacleLib: clone(DOOR), ...extra,
});
/** A second column beside the first, from the button's row down to A's: `gate` on its middle tile. */
const wayRound = (gate = null) => {
    const p = column({ x: 0, y: 2 });
    for (const y of [1, 2, 3, 4]) p.tiles[y * 3 + 1] = 0;
    p.obstacles.push({ x: 1, y: 3, id: 'D' });
    if (gate) p.obstacles.push({ x: 1, y: 2, id: gate });
    return p;
};
const both = (payload, fn = heldToPlay) => {
    const world = deserializeMazeWorld(payload);
    const engine = extractPathsAndObstacles(world, { regionId: 'r' });
    const text = JSON.stringify(engine);
    const held = fn(world, engine);
    expect(JSON.stringify(engine), 'the extraction is not changed in place').toBe(text);
    const ruleOf = (x, id) => x.exits.find((e) => e.id === id).access_rule;
    return { world, engine, held, was: (id) => ruleOf(engine, id), is: (id) => ruleOf(held, id) };
};

describe('heldToPlay', () => {
    it('coming in by A, B is never reached: the button is across A', async () => {
        const r = both(column({ x: 0, y: 2 }));
        expect(playCells(r.world, r.world.entrance, []).has('0,5')).toBe(false);
        expect([r.was('B'), r.is('B')]).toEqual([TRUE, NEVER]);
        expect(r.is('A')).toEqual(r.was('A'));
    });

    it('where stepping back adds nothing, the extraction itself comes back', () => {
        const byB = both(column({ x: 0, y: 5 }));
        expect(byB.held).toBe(byB.engine);
        const round = both(wayRound());
        expect(round.was('B')).toEqual(TRUE);
        expect(round.held).toBe(round.engine);
    });

    it('a longer way that asks for an item: the rule becomes that item, not "never"', async () => {
        const r = both(wayRound('door_red'));
        expect([r.was('B'), r.is('B')]).toEqual([TRUE, has('key_red')]);
        expect(playCells(r.world, r.world.entrance, ['key_red']).has('0,5')).toBe(true);
        expect(playCells(r.world, r.world.entrance, []).has('0,5')).toBe(false);
        // ⛔ MUTANT: only the engine's own item sets are kept, no longer way looked for
        const { heldToPlay: short } = await mutantOf('const open = items.length <= BLOCK_WORLD_MAX_ITEMS ?', 'const open = false ?');
        expect(both(wayRound('door_red'), short).is('B')).toEqual(NEVER);
    });

    it('an entry gate on the longer way asks for a count: the rule keeps it', async () => {
        const gated = (rule) => {
            const p = wayRound();
            p.obstacleLib.two = { id: 'two', name: 'two', kind: 'gate', clear_set_type: 'rule', clear_rule: rule };
            p.entry_gates = [{ x: 1, y: 2, dir: 'S', gate: 'two' }];
            return p;
        };
        const twoKeys = { rule: 'Has', args: { item_name: 'Key', count: 2 } };
        const r = both(gated(twoKeys));
        expect([r.was('B'), r.is('B')]).toEqual([TRUE, twoKeys]);
        expect(playCells(r.world, r.world.entrance, new Map([['Key', 2]])).has('0,5')).toBe(true);
        expect(playCells(r.world, r.world.entrance, new Map([['Key', 1]])).has('0,5')).toBe(false);
        expect(both(gated({ rule: 'Or', children: [twoKeys, has('Sword')] })).is('B')).toEqual({ rule: 'Or', children: [twoKeys, has('Sword')] });
        // ⛔ MUTANT: the count is lost
        const { heldToPlay: lost } = await mutantOf('makeHasRule(n, c)', 'makeHasRule(n)');
        expect(both(gated(twoKeys), lost).is('B')).toEqual(has('Key'));
    });

    it('a counted lock beside a button is refused by name when the room is saved; a hazard is saved, held to play', async () => {
        const counted = (p) => {
            withPocket(p);
            p.obstacleLib.two = { id: 'two', name: 'two', kind: 'gate', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Key', count: 2 } } };
            p.obstacles = p.obstacles.map((o) => (o.id === 'D' ? { ...o, id: 'two' } : o));
        };
        const inspection = await inspectRegionRoom(DOC, P, ROOM);
        const library = clone(inspection.session.record);
        counted(library.entries[0].payload);
        const { op, error } = await buildSidecarOp({ saved: { library, overlay: {} }, inspection });
        expect(op).toBeUndefined();
        expect(error).toMatch(/needs 2× 'Key'/);

        const { doc } = await saved((p) => {
            withPocket(p);
            const { x, y } = p.entrance;
            p.hazards = [{ shape: 'linear', length: 3, tiles: [0, 1, 2].map((i) => ({ x: x + i, y: y - 1 })), cycleLength: 4 }];
        });
        expect(brokenPromises(doc)).toEqual([]);
    });

    it('a room without a block, button or strike item comes back as it is, whatever its rules', async () => {
        const plain = column({ x: 0, y: 2 }, { buttons: [], buttonLib: {}, obstacles: [{ x: 0, y: 3, id: 'door_red' }], obstacleLib: {} });
        const r = both(plain);
        expect(r.held).toBe(r.engine);
        // ⛔ MUTANT: every room is asked
        const { heldToPlay: all } = await mutantOf('if (!worldIsPriced(world) ||', 'if (');
        expect(() => both(plain, all)).toThrow();
    });

    it('every maze room of the example\'s world saves unedited to the bytes it has', async () => {
        const rooms = Object.entries(DOC.preset_sidecars[P]).filter(([, s]) => s.substrate === 'maze');
        expect(rooms.length).toBeGreaterThan(1);
        for (const [, s] of rooms) {
            const world = deserializeMazeWorld(s.playable_payload);
            const engine = extractPathsAndObstacles(world, { regionId: 'r' });
            expect(heldToPlay(world, engine)).toBe(engine);
        }
    });

    /**
     * A hall between the start exit and the button's pocket. In play the pocket's way out is an entry gate asking for all of
     * `GATE`; three doors of the button's stand before three exits (FIRST: the button; LAST: the button and the Lamp; the
     * engine calls FIRST open). KEPT is behind a lock that has nothing to do with the button, so play keeps its rule.
     */
    const GATE = Array.from({ length: 8 }, (_, i) => `Item ${i}`);
    const allOf = (names) => ({ rule: 'And', children: names.map(has) });
    const costly = () => {
        const W = 20;
        const H = 9;
        const tiles = Array.from({ length: W * H }, (_, i) => (i < W || i >= W * (H - 1) ? 1 : 0));
        const open = (x, y) => { tiles[y * W + x] = 0; };
        for (const x of [4, 3]) open(x, H - 1);
        for (const x of [2, 8, 14]) open(x, 0);
        const gate = (id, clear_rule) => ({ [id]: { id, name: id, kind: 'gate', clear_set_type: 'rule', clear_rule } });
        const last = { id: 'DL', name: 'DL', kind: 'door', clear_set: [['sw', 'Lamp']] };
        return {
            width: W, height: H, tiles, entrance: { x: 4, y: H - 1 }, items: [],
            exits: [{ exit_id: 'BACK', x: 4, y: H - 1, side: 'S' }, { exit_id: 'FIRST', x: 2, y: 0, side: 'N' },
                { exit_id: 'KEPT', x: 8, y: 0, side: 'N' }, { exit_id: 'LAST', x: 14, y: 0, side: 'N' }],
            buttons: [{ x: 3, y: H - 1, id: 'b' }], buttonLib: clone(LATCH),
            obstacles: [{ x: 2, y: 0, id: 'D' }, { x: 8, y: 0, id: 'lamp' }, { x: 14, y: 0, id: 'DL' }],
            obstacleLib: { ...clone(DOOR), DL: last, ...gate('all', allOf(GATE)), ...gate('lamp', has('Lamp')) },
            entry_gates: [{ x: 3, y: H - 2, dir: 'N', gate: 'all' }],
        };
    };
    /** The rules, and the states the walks took: without a budget, and within it. */
    const counted = (fn, opts = {}) => {
        const spent = { free: 0, budget: 0 };
        const walk = (w, set, wanted, max) => {
            const r = playWalk(w, set, wanted, max);
            spent[max === undefined ? 'free' : 'budget'] += r.states;
            return r;
        };
        return { ...both(costly(), (w, x) => fn(w, x, { walk, ...opts })), spent };
    };

    it('play\'s walk is the hazard rule\'s without hazards, and stops once it has what it was asked for', async () => {
        const { playWalk: endless } = await mutantOf('if (missing.size === 0) return { cells, states: seen.size, whole: false };', '');
        for (const payload of [column({ x: 0, y: 2 }), column({ x: 0, y: 5 }), wayRound('door_red'), costly()]) {
            const world = deserializeMazeWorld(payload);
            for (const names of [[], ['key_red'], [...GATE, 'Lamp']]) {
                const set = names.map((n) => [n, 1]);
                const all = hazardReachCells(world, world.entrance, new Map(set), []);
                const mine = playWalk(world, set, ['nowhere']);
                expect([mine.whole, mine.states, [...mine.cells].sort()]).toEqual([true, all.states, [...all.cells].sort()]);
                expect([...mine.cells].sort()).toEqual([...playCells(world, world.entrance, new Map(set))].sort());
            }
        }
        const world = deserializeMazeWorld(costly());
        const near = [`${world.entrance.x},${world.entrance.y - 1}`];
        const whole = playWalk(world, [], ['nowhere']).states;
        expect(playWalk(world, [], near)).toMatchObject({ whole: false });
        expect(playWalk(world, [], near).states).toBeLessThan(whole / 4);
        // ⛔ MUTANT: it never stops early
        expect(endless(world, [], near).states).toBe(whole);
        // a walk that ends at its cap keeps what it found
        expect(playWalk(world, [], ['nowhere'], 9)).toMatchObject({ whole: true, states: 9 });
    });

    it('a room whose start is no exit is not walked at all: its rules are play\'s already', async () => {
        const p = wayRound('door_red');
        p.entrance = { x: 1, y: 4 };
        const walks = [];
        const walk = (...a) => { walks.push(a); return playWalk(...a); };
        const r = both(p, (w, x) => heldToPlay(w, x, { walk }));
        expect(r.held).toBe(r.engine);
        expect(walks).toEqual([]);
        // ⛔ MUTANT: walked all the same (and nothing changes)
        const { heldToPlay: asked } = await mutantOf('|| getExitAt(world, world.entrance.x, world.entrance.y) === null)', ')');
        const again = both(p, (w, x) => asked(w, x, { walk }));
        expect(again.held).toBe(again.engine);
        expect(walks.length).toBeGreaterThan(0);
    });

    it('⛓ with no budget left a way that is there asks for everything, and never becomes "never"', async () => {
        const all = allOf([...GATE, 'Lamp']);
        expect(counted(heldToPlay, { budget: 0 }).is('FIRST')).toEqual(all);
        expect(counted(heldToPlay, { budget: 0 }).is('KEPT')).toEqual(has('Lamp'));
        // ⛔ MUTANT: the walk with all items is on the budget
        const open = "    const open = items.length <= BLOCK_WORLD_MAX_ITEMS ?";
        const src = readFileSync(join(HERE, 'mazePlayStart.js'), 'utf8');
        const a = src.indexOf(open);
        const b = src.indexOf('    left = budget;\n');
        const { heldToPlay: billed } = await mutantOf(src.slice(a, b) + '    left = budget;\n', '    left = budget;\n' + src.slice(a, b));
        expect(counted(billed, { budget: 0 }).is('FIRST')).toEqual(NEVER);
    });

    it('⛓ the budget: a rule play keeps stays, and every broken rule gets its smallest set, however costly the first one is', async () => {
        const r = counted(heldToPlay);
        expect([r.was('FIRST'), r.was('KEPT'), r.was('LAST')]).toEqual([TRUE, has('Lamp'), has('Lamp')]);
        expect(r.held.exits.find((e) => e.id === 'KEPT')).toBe(r.engine.exits.find((e) => e.id === 'KEPT'));
        expect(r.is('FIRST')).toEqual(allOf(GATE));
        expect(r.is('LAST')).toEqual(allOf([...GATE, 'Lamp']));
        expect(r.spent.budget).toBe(PLAY_START_MAX_STATES);

        // ⛔ MUTANT: no budget
        const { heldToPlay: endless } = await mutantOf('left = budget;', 'left = Infinity;');
        expect(counted(endless).spent.budget).toBeGreaterThan(PLAY_START_MAX_STATES);

        // ⛔ MUTANT: pass 3 before pass 2
        const two = "    // pass 2: one smallest set for each broken rule\n";
        const src = readFileSync(join(HERE, 'mazePlayStart.js'), 'utf8');
        const [a, b, c] = [two, '    // pass 3: every set', '    const place ='].map((x) => src.indexOf(x));
        const { heldToPlay: swapped } = await mutantOf(src.slice(a, c), src.slice(b, c) + src.slice(a, b));
        const s = counted(swapped);
        expect([s.is('FIRST'), s.is('LAST')]).not.toEqual([allOf(GATE), allOf([...GATE, 'Lamp'])]);

        // ⛔ MUTANT: the budget starts before pass 1, and a costly rule stands first
        const { heldToPlay: early } = await mutantOf('let left = null; // no budget yet', 'let left = 200;');
        expect(counted(early).is('KEPT')).not.toEqual(has('Lamp'));
    });
});
