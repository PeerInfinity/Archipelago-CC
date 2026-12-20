/**
 * ⛓⛓ F5 lab-maze-mechanisms — **WHAT THE EXPORT SAYS OF A ROOM MADE WITH THE BUTTON, DOOR AND LOCK TOOLS**, against the engine's own
 * walk from EVERY open floor tile and every item list.
 *
 *   refusal   a `while_active` trap or a pulser waiting for a one-sided lock an item opens (⚖ the maintainer 2026-12-17, 1f216e17 Q5):
 *             standing beside the lock opens it, so the rule would promise a way that is shut.
 *   refusal   a pulser waiting for ANY one-sided lock in a room with no button, block or strike item.
 *   names     a lock's private name reaches no exported rule.
 *   gates     a lab-made lock's own entry gates make no "may demand more" note; any other gated entry still does.
 *
 * ⛔ The truth is `truthCells` (the engine's `step`), never the function under test: each refused shape is shown LOOSER first.
 */
import { describe, expect, it } from 'vitest';

import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { engineRulesOf, exportVerdictsOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { isOwnLockGate, lockArmsSignal } from './mazeDerivationStatus.js';
import { room, truthCells } from './mazeDerivationStatus.fixture.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { deserializeMazeWorld, isFloor } from './mazeRoomEngine.js';
import { serializeMazeLevel } from './procgenMaze.js';
import { emptyMazeOverlay } from './mazeSetAdapter.js';

const KEY = 'key_red';
const subsets = (names) => Array.from({ length: 2 ** names.length }, (_, m) => names.filter((__, i) => m & (1 << i)));
const TRAP_LINE = 'something the player brings into the room could set it off, and the exported rules cannot describe that';
const PULSER_LINE = 'something the player brings into the room could start it, and the exported rules cannot describe that';

/** One corridor on row 1, one way through; pockets under it for locks. */
const MAP = ['##########', '#P.......X', '#.#.#.#..#', '##########'];
/**
 * A corridor on row 2 with pockets above it, and a second way round through a key door. ⛔ The refused shapes need the second way: in a
 * priced room without one the engine finds the exit shut for somebody who carries everything, and says `False_`, which is stricter.
 */
const ROUND = ['##########', '##.###.###', '#P.......X', '#.#####.##', '#...R...##', '##########'];
function made(ops, tweak = null, map = MAP) {
    const sc = room(map, { R: { obstacle: 'door_red' } });
    for (const e of sc.exits) Object.assign(e, { side: 'E', exitName: null, targetRegion: null, targetExitId: null, isTeleporter: false });
    const w = deserializeMazeWorld(sc);
    for (const op of ops) { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); }
    const p = JSON.parse(JSON.stringify(serializeMazeLevel(w)));
    tweak?.(p);
    return p;
}
const lock = (x, y, side, item = 'Shield', more = {}) => ({ op: 'setSidedLock', x, y, side, item, ...more });
const button = (x, y, latch = false) => ({ op: 'setMechButton', x, y, latch, signal: null });
const door = (x, y, signal) => ({ op: 'setSignalDoor', x, y, signal });
/** A trap and a pulser over the corridor: at (6,1) of MAP, at (`x`, 2) of ROUND. */
const trap = (active, fires = 'while_active', lane = { x: 6, y: 1 }) => (p) => {
    p.traps = [{ x: 4, y: 0, id: 't', label: 't', lane: [lane] }];
    p.trapLib = { t: { kind: 'arrow_trap', name: 'arrow trap', active, fires } };
};
const pulser = (token, reach = { x: 6, y: 1 }) => (p) => { p.pulsers = [{ x: 4, y: 0, token, reach: [reach] }]; };
const roundTrap = (active, x) => trap(active, 'while_active', { x, y: 2 });
const roundPulser = (token, x) => pulser(token, { x, y: 2 });
const ruled = (id, rule) => (p) => { p.obstacleLib[id].clear_rule = rule; };
const has = (item_name, count) => ({ rule: 'Has', args: { item_name, ...(count ? { count } : {}) } });
const all = (...f) => (p) => f.forEach((g) => g(p));

/** Every (start, item list) where the rule and the engine disagree about the exit. */
function compare(p, items) {
    const out = { looser: 0, stricter: 0, tests: 0, reached: 0 };
    const base = deserializeMazeWorld(p);
    const exit = `${p.exits[0].x},${p.exits[0].y}`;
    for (let y = 0; y < base.height; y += 1) {
        for (let x = 0; x < base.width; x += 1) {
            if (!isFloor(base, x, y) || `${x},${y}` === exit) continue;
            const q = { ...structuredClone(p), entrance: { x, y } };
            const rule = engineRulesOf(q).exits.get('exit_0');
            const w = deserializeMazeWorld(q);
            for (const l of subsets(items)) {
                const inv = new Set(l);
                const { cells, capped } = truthCells(w, inv);
                expect(capped).toBeFalsy();
                const says = !!evaluateRuleAgainstInventory(rule, inv);
                const is = cells.has(exit);
                out.tests += 1;
                if (is) out.reached += 1;
                if (says && !is) out.looser += 1;
                if (!says && is) out.stricter += 1;
            }
        }
    }
    return out;
}
const refusalsOf = (p, gameItems = []) => exportVerdictsOf(p, { gameItems }).refusals.map((r) => r.feature);
const FAR = button(8, 2); // makes the room priced, off the corridor

/** In ROUND: a button off both ways, so that the room is priced; the lock beside the way, opened by passing it. */
const SIDE = button(3, 4);
const LOCK = lock(2, 1, 'S');
const SECOND = lock(6, 1, 'S', 'X');

const REFUSED = {
    'a trap waits for a lock': [[SIDE, LOCK], roundTrap('lock_1_open', 4), 'arrow_trap'],
    'a pulser waits for a lock': [[SIDE, LOCK], roundPulser('lock_1_open', 4), 'pulser'],
    'a pulser waits for a lock, no button in the room': [[LOCK], roundPulser('lock_1_open', 4), 'pulser'],
    'a trap waits for a lock that another lock opens': [[SIDE, LOCK, SECOND],
        all(roundTrap('lock_2_open', 7), ruled('lock_2', has('lock_1_open'))), 'arrow_trap'],
    'a pulser waits for a lock that another lock opens': [[SIDE, LOCK, SECOND],
        all(roundPulser('lock_2_open', 7), ruled('lock_2', has('lock_1_open'))), 'pulser'],
    'a lock opened by a button\'s signal OR an item': [[SIDE, LOCK],
        all(roundTrap('lock_1_open', 4), ruled('lock_1', { rule: 'Or', children: [has('button_1_held'), has('Shield')] })), 'arrow_trap'],
};

describe('a trap or pulser that waits for a lock an item opens', () => {
    it.each(Object.keys(REFUSED))('%s: looser, so refused, by the approved line', (name) => {
        const [ops, tweak, feature] = REFUSED[name];
        const p = made(ops, tweak, ROUND);
        const got = compare(p, ['Shield', KEY]);
        expect(got.looser).toBeGreaterThan(0);
        expect(got.reached).toBeGreaterThan(0);
        const { refusals } = exportVerdictsOf(p);
        expect(refusals.map((r) => r.feature)).toEqual([feature]);
        expect(JSON.stringify(refusals)).toContain(feature === 'pulser' ? PULSER_LINE : TRAP_LINE);
        expect(lockArmsSignal(deserializeMazeWorld(p), feature)).toBe(true);
    });

    /**
     * ⛓ Locks from elsewhere (the lab's tool always asks for an item): whatever opens them, a pulser waiting for one refuses in a room
     * with no button, block or strike item, because the rules there never see the pulser. ⛔ Each shape is shown LOOSER first.
     */
    const opens = (id, how) => (p) => Object.assign(p.obstacleLib[id], how);
    const ANYBODY = { clear_rule: { rule: 'True_' } };
    const FREE = {
        'a rule that asks for nothing': [[lock(3, 2, 'N')], opens('lock_1', ANYBODY), 'lock_1_open'],
        'an empty list': [[lock(3, 2, 'N')], opens('lock_1', { clear_set_type: undefined, clear_rule: undefined, clear_set: [[]] }), 'lock_1_open'],
        'another lock, which asks for nothing': [[lock(3, 2, 'N'), lock(5, 2, 'N', 'X')],
            all(opens('lock_1', ANYBODY), opens('lock_2', { clear_rule: has('lock_1_open') })), 'lock_2_open'],
    };
    // ⚖ the maintainer 83a24c8a-fd2a-87e7-af37-ef1d8b0f9d9c, 2026-12-19
    const PULSER_ROOM_LINE = 'the room has no button, block or strike item, and the exported rules cannot describe a pulser started by a one-sided lock without one';
    it.each(Object.keys(FREE))('a pulser and a lock that opens with nothing (%s): refused without a button, exported with one', (name) => {
        const [ops, free, signal] = FREE[name];
        const p = made(ops, all(pulser(signal, { x: 7, y: 1 }), free));
        expect(compare(p, [KEY]).looser).toBeGreaterThan(0);
        const { refusals } = exportVerdictsOf(p);
        expect(refusals.map((r) => r.feature)).toEqual(['pulser']);
        expect(JSON.stringify(refusals)).toContain(PULSER_ROOM_LINE);
        const priced = made([FAR, ...ops], all(pulser(signal, { x: 7, y: 1 }), free));
        expect(refusalsOf(priced)).toEqual([]);
        expect(compare(priced, [KEY]).looser).toBe(0);
        // ⛓ a pulser that waits for something else beside the same lock still exports
        const other = made(ops, all(pulser('nothing_sends_this', { x: 7, y: 1 }), free));
        expect(refusalsOf(other)).toEqual([]);
        expect(compare(other, [KEY]).looser).toBe(0);
        // ⛓ a trap there refuses in both modes already (M34)
        for (const fires of ['while_active', 'unless_active']) expect(refusalsOf(made(ops, all(trap(signal, fires), free)))).toEqual(['arrow_trap']);
    });

    it('a lock that needs an item keeps the approved line, alone or with a free lock before it', () => {
        const rooms = [made([lock(3, 2, 'N')], pulser('lock_1_open')),
            made([lock(3, 2, 'N', 'X'), lock(5, 2, 'N')], all(pulser('lock_2_open'), opens('lock_1', ANYBODY)))];
        for (const p of rooms) expect(JSON.stringify(exportVerdictsOf(p).refusals)).toContain(PULSER_LINE);
    });

    it('it errs stricter: a lock that needs the signal AND an item, or a counted item, refuses too', () => {
        for (const rule of [{ rule: 'And', children: [has('button_1_held'), has('Shield')] }, has('Shield', 2)]) {
            expect(refusalsOf(made([FAR, lock(3, 2, 'N')], all(trap('lock_1_open'), ruled('lock_1', rule))))).toContain('arrow_trap');
        }
    });

    it('not refused, and never looser: a lock only a button opens, a trap that fires UNLESS it is open, a lock nothing waits for', () => {
        const rooms = [
            made([FAR, lock(3, 2, 'N')], all(trap('lock_1_open'), ruled('lock_1', has('button_1_held')))),
            made([FAR, lock(3, 2, 'N')], trap('lock_1_open', 'unless_active')),
            made([FAR, lock(3, 2, 'N')], trap('button_1_held')),
        ];
        for (const p of rooms) {
            expect(refusalsOf(p)).toEqual([]);
            expect(compare(p, ['Shield', KEY]).looser).toBe(0);
        }
    });

    it('a button\'s signal that the game also has as an item opens the lock for a carrier: refused', () => {
        const p = made([FAR, lock(3, 2, 'N')], all(trap('lock_1_open'), ruled('lock_1', has('button_1_held'))));
        expect(refusalsOf(p, ['button_1_held'])).toEqual(['arrow_trap']);
    });

    it('a ring of locks ends', () => {
        const ring = all(trap('lock_1_open'), ruled('lock_1', has('lock_2_open')), ruled('lock_2', has('lock_1_open')));
        expect(refusalsOf(made([FAR, lock(3, 2, 'N'), lock(5, 2, 'N', 'X')], ring))).toEqual([]);
    });
});

const EXPORTED = {
    'a held button and its door': [[button(3, 1), door(5, 1, 'button_1_held')], []],
    'a button that stays down and its door': [[button(3, 1, true), door(5, 1, 'button_1_held')], []],
    'a lock across the way, opened from the near side': [[lock(5, 1, 'W')], ['Shield']],
    'a lock across the way, opened from the far side': [[lock(5, 1, 'E')], ['Shield']],
    'the same, in a room with a button': [[lock(5, 1, 'E'), FAR], ['Shield']],
    'a lock that opens a door': [[FAR, lock(3, 2, 'N'), door(6, 1, 'lock_1_open')], ['Shield']],
    'two locks across the way, opposite sides': [[lock(3, 1, 'W'), lock(5, 1, 'E', KEY)], ['Shield', KEY]],
    'a button that stays down behind a lock': [[lock(3, 2, 'N'), button(5, 1, true), door(7, 1, 'button_1_held')], ['Shield']],
};

describe('a room the tools make exports, is never looser, and names no signal', () => {
    it.each(Object.keys(EXPORTED))('%s', (name) => {
        const [ops, items] = EXPORTED[name];
        const p = made(ops);
        expect(refusalsOf(p)).toEqual([]);
        expect(compare(p, items).looser).toBe(0);
        const local = Object.values(p.obstacleLib ?? {}).flatMap((e) => (e.events ?? []).map((v) => v.name));
        const base = deserializeMazeWorld(p);
        for (let x = 1; x < 9; x += 1) {
            if (!isFloor(base, x, 1)) continue;
            const said = JSON.stringify([...engineRulesOf({ ...structuredClone(p), entrance: { x, y: 1 } }).exits]);
            for (const n of local) expect(said, `from (${x},1)`).not.toContain(n);
        }
    });

    /**
     * ⛓ Trap and pulser rooms made with THEIR tools, on `ROUND` (the way on is shut while the thing runs, and the key door is the way
     * round). `counts`: taking the trap or pulser away CHANGES what the engine reaches, so the row is about it.
     */
    const trapOp = (x, y, lane, fires = 'while_active', signal = 'button_1_held') => ({ op: 'setArrowTrap', x, y, id: null, signal, fires, lane });
    const pulserOp = (x, y, reach) => ({ op: 'setPulser', x, y, signal: 'button_1_held', reach });
    const BLOCK = { op: 'setBlock', x: 3, y: 1 };
    it.each(Object.entries({
        'a button that stays down sets a trap off across the way': [[button(3, 2, true), trapOp(6, 1, ['6,2'])], 'traps'],
        'a trap until the button is held, so never off ahead': [[button(3, 2), trapOp(6, 1, ['6,2'], 'unless_active')], 'traps'],
        'a trap until a button is pressed that stays down': [[button(7, 2, true), trapOp(6, 1, ['6,2'], 'unless_active')], 'traps'],
        'a lane of several tiles, one of them added by hand': [[button(3, 2, true), trapOp(6, 1, ['6,2']), { op: 'toggleLane', x: 7, y: 2, of: '6,1' }], 'traps'],
        'a pulser while a block holds the button': [[button(3, 1), BLOCK, pulserOp(6, 1, ['6,2'])], 'pulsers'],
        'a pulser beside the button it listens to': [[button(5, 2), pulserOp(6, 1, ['6,2'])], null],
    }))('%s: exported, and never looser', (_name, [ops, counts]) => {
        const map = ROUND.map((r, y) => (y === 1 ? '###.######' : r));
        const p = made(ops, null, map);
        expect(refusalsOf(p)).toEqual([]);
        expect(compare(p, [KEY])).toMatchObject({ looser: 0 });
        if (counts) {
            const { [counts]: _gone, ...rest } = p;
            const count = (q) => [[], [KEY]].map((l) => truthCells(deserializeMazeWorld(structuredClone(q)), new Set(l)).cells.size);
            expect(count(rest)).not.toEqual(count(p));
        }
        expect(JSON.stringify([...engineRulesOf(p).exits])).not.toContain('button_1_held');
    });

    it('lock to door in a room with no button refuses with M30, and a trap with M34', () => {
        const why = (p) => JSON.stringify(exportVerdictsOf(p).refusals);
        expect(why(made([lock(3, 2, 'N'), door(6, 1, 'lock_1_open')])))
            .toContain('the room has no button, block or strike item, and the exported rules cannot describe a door opened by a signal without one');
        expect(why(made([lock(3, 2, 'N')], trap('lock_1_open', 'unless_active'))))
            .toContain('the room has no button, block or strike item, and the exported rules cannot describe an arrow trap without one');
    });

    it('M31 is a lock\'s note, and its own gates add none; another gate on its tile still does', () => {
        const p = made([FAR, lock(5, 1, 'W')]);
        const { stricter } = exportVerdictsOf(p);
        expect(stricter.map((s) => s.feature)).toEqual(['one_sided_lock']);
        expect(JSON.stringify(stricter)).toContain('the exported rules do not always count on it being open already');
        p.entry_gates.push({ x: 5, y: 1, dir: 'E', gate: 'door_red' });
        expect(exportVerdictsOf(p).stricter.map((s) => s.feature).sort()).toEqual(['entry_gate', 'one_sided_lock']);
    });

    it('only a gate that asks for the lock\'s own private name, alone, is the lock\'s own', () => {
        const { obstacleLib: lib } = made([lock(5, 1, 'W')]);
        expect(isOwnLockGate(lib, 'lock_1', 'lock_1_side')).toBe(true);
        expect(isOwnLockGate(lib, 'lock_1', null)).toBe(false);
        expect(isOwnLockGate({ ...lib, lock_1: { ...lib.lock_1, events: [{ name: 'lock_1_open', probe: 'W' }] } }, 'lock_1', 'lock_1_side')).toBe(false);
        expect(isOwnLockGate({ ...lib, g: { clear_set_type: 'rule', clear_rule: { rule: 'And', children: [has('lock_1_open'), has('Shield')] } } }, 'lock_1', 'g')).toBe(false);
        expect(isOwnLockGate({ ...lib, g: { clear_set_type: 'rule', clear_rule: has('lock_1_open', 2) } }, 'lock_1', 'g')).toBe(false);
    });
});

/**
 * ⛓ The key-door example (`tile-forced-push`): a strike that lights the pole also hits the block on the exit door's button, and the
 * open door behind the block lets it be pushed away. Each shape refuses for THAT reason, whatever opens the door behind the block.
 */
describe('a block on a button, before a door the player can open', () => {
    const KNOCKED = 'it could be knocked through a door the player has opened, and the exported rules cannot describe that';
    const st = { action: 'strike_1', item: 'Sword', key: null };
    const AREA = ['#######', '#..P..#', '#.#.###', '#.#..X#', '#.###.#', '#.....#', '#######'];
    /** `behind`: the ops that close the way behind the block at (5,1). */
    const example = (behind, tweak = null) => made([
        button(4, 1), { op: 'setSignalDoor', x: 4, y: 3, signal: 'button_1_held' }, ...behind, { op: 'setObstacle', x: 1, y: 2, id: 'door_red' },
        { op: 'setStruck', x: 3, y: 2, feature: 'pole', ...st }, { op: 'setStance', x: 3, y: 1, dir: 'E', of: '3,2', action: 'strike_1' },
        { op: 'setBlockKind', x: 4, y: 1, kind: 'struck_1', ...st },
    ], tweak, AREA);
    const key = [{ op: 'setObstacle', x: 5, y: 1, id: 'door_blue' }];
    const behindLock = [lock(2, 1, 'E'), { op: 'setSignalDoor', x: 5, y: 1, signal: 'lock_1_open' }];
    const SHAPES = {
        'a key door behind it': [example(key), ['Sword', 'key_blue', KEY], true],
        'a door a one-sided lock opens behind it': [example(behindLock), ['Sword', 'Shield', KEY], true],
        'the same lock with an event of the game': [example(behindLock, (p) => { delete p.obstacleLib.lock_1.events[0].local; }), ['Sword', 'Shield', KEY], true],
        'an item named like the pole\'s event opens it': [example(key, (p) => {
            p.obstacleLib.door_blue = { ...p.obstacleLib.door_blue, id: 'door_blue', clear_set: [['ev']] };
            Object.values(p.obstacleLib).find((e) => e.kind === 'pole').event = 'ev';
        }), ['Sword', 'ev', KEY], false, ['ev']],
    };
    it.each(Object.keys(SHAPES))('%s', (name) => {
        const [p, items, looser, gameItems = []] = SHAPES[name];
        const rule = engineRulesOf(p).exits.get('exit_0');
        const w = deserializeMazeWorld(p);
        const bad = subsets(items).filter((l) => evaluateRuleAgainstInventory(rule, new Set(l)) && !truthCells(w, new Set(l)).cells.has(`${p.exits[0].x},${p.exits[0].y}`));
        expect(bad.length > 0).toBe(looser);
        const { refusals } = exportVerdictsOf(p, { gameItems });
        expect(refusals.map((r) => r.feature)).toEqual(['block_kind']);
        expect(JSON.stringify(refusals)).toContain(KNOCKED);
    });
});

describe('the whole export', () => {
    it('a game that passes a lock from its shut side: the exit behind it is ruled, and no private name is in rules.json', () => {
        const far = made([lock(5, 1, 'E')]);
        const end = room(['P.L.X', '#####']);
        const payloads = [room(['P.L.X', '#####']), { ...far, exits: [...far.exits, { exit_id: 'back', ...far.entrance }] }, end];
        const record = {
            library: { library_id: 'm', name: 'm', entries: payloads.map((payload, i) => ({ entry_id: `r${i}`, substrate: 'maze', payload })) },
            overlay: {
                ...emptyMazeOverlay(), start: 0,
                links: [{ from: [0, 'exit_0'], to: [1, 'back'], one_way: false }, { from: [1, 'exit_0'], to: [2, 'exit_0'], one_way: true }],
                rooms: { 0: { locations: [{ item: 0, name: 'the only check', vanilla_item: 'Shield' }] } },
            },
        };
        expect(JSON.stringify(record.library)).toContain('lock_1_open');
        const { rules } = rulesJsonOf({ record: () => record, ops: () => [] }, {}, { compileRegionAtlas });
        expect(Object.keys(rules.items['1'])).toEqual(['Shield']);
        const through = rules.regions['1'].r1.exits.find((e) => e.connected_region === 'r2').access_rule;
        // from the shut side nobody ever opens it
        for (const inv of [[], ['Shield']]) expect(!!evaluateRuleAgainstInventory(through, new Set(inv))).toBe(false);
        expect(JSON.stringify(rules)).not.toContain('lock_1_open');
    });
});
