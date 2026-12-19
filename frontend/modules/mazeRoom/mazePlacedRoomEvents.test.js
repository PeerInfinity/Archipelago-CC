/**
 * tile-carried-arms part B (⚖ the maintainer 2026-12-16) — a library room placed into a world carries none of that world's
 * EVENT NAMES: its obstacles shut again on every visit, and nothing is collected. Truth here is the engine's `step` and the
 * collector's own `obstacleEventsOpened`.
 */
import { describe, expect, it } from 'vitest';

import { substrateRegistryEntry as MAZE } from './mazeRoomLibrary.js';
import { applyRulesDocOp } from '../apworldEditor/rulesDocOps.js';
import { DEFAULT_OBSTACLES, evaluateRuleAgainstInventory, isObstacleCleared } from '../shared/procgen/library.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { engineRulesOf } from './mazeAtlasDerivation.js';
import { derivedRoomCopyOf } from './mazeDerivedCopy.js';
import { room, truthCells } from './mazeDerivationStatus.fixture.js';
import { carriedSignalNames } from './mazeDerivationStatus.js';
import {
    instantiateTileGridLibraryEntry, instantiateTileGridLibraryEntryForSpecs, rulesWithoutLocalNames, withoutEventNames,
} from './mazeLibraryEntry.js';
import { mazeLocationTiles } from './mazeRegionMapHooks.js';
import { obstacleEventsOpened } from './mazeObstacleEvents.js';
import { createState, deserializeMazeWorld, extractPathsAndObstacles, latchCells, sidedOpeners, step, worldInputs } from './mazeRoomEngine.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';
import { RULES, SIDECARS } from './tileArrival.fixture.js';

const SWORD = 'Progressive Sword';
const ACTIONS = { sword: { item: SWORD, primitive: 'strike', condition: 'strikes' } };
/** Everything opened within `depth` steps of the entrance. */
const openedWithin = (world, items, depth) => {
    const inv = new Map(items.map((i) => [i, 1]));
    const names = new Set();
    let layer = [createState(world)];
    for (let d = 0; d < depth; d++) {
        const next = [];
        for (const a of layer) {
            for (const input of worldInputs(world)) {
                const b = step(world, a, input, inv);
                if (!b) continue;
                for (const n of obstacleEventsOpened(world, a, b)) names.add(n);
                next.push(b);
            }
        }
        layer = next;
    }
    return [...names];
};
const madeNames = (p) => [
    ...Object.values(p.obstacleLib ?? {}).flatMap((e) => [e.event, ...(e.events ?? []).filter((v) => !v.local).map((v) => v.name)]),
    ...Object.values(p.buttonLib ?? {}).map((b) => b.latch?.event),
].filter(Boolean);
const hasEvents = (p) => Boolean(p) && madeNames(p).length > 0;
const reaches = (payload, items, x = 4) => truthCells(deserializeMazeWorld(payload), new Set(items)).cells.has(`${x},1`);

describe('each kind loses its name and shuts again', () => {
    const struck = (kind, extra) => room(['#####', 'P.O.X', '#####'], { O: { obstacle: 'o' } }, {
        action_lib: ACTIONS, obstacleLib: { o: { id: 'o', kind, clear_set: [], struck_by: ['sword'], ...extra } },
    });
    it.each([
        ['rock', { event: 'ev' }], ['rock', { events: [{ name: 'ev' }] }],
        ['rope', { event: 'ev', activates: 'T' }], ['pole', { event: 'ev', activates: 'T' }],
        ['rock', { event: 'ev', clear_set: [['ev']] }],
    ])('a struck %s with %j: opens by the strike, not by the carried name, and reports nothing', (kind, extra) => {
        const before = struck(kind, extra);
        const after = withoutEventNames(before);
        expect(openedWithin(deserializeMazeWorld(before), [SWORD], 4)).toContain('ev'); // the control: it used to report
        expect(openedWithin(deserializeMazeWorld(after), [SWORD], 4)).toEqual([]);
        expect(reaches(after, [SWORD])).toBe(true);
        expect(reaches(after, ['ev'])).toBe(false);
        expect(reaches(after, [])).toBe(false);
    });

    it.each([
        ['a combo', { clear_set: [['ev'], ['key_red']] }, ['key_red']],
        ['only its own combo', { clear_set: [['ev']] }, null],
        ['an Or rule', { clear_set_type: 'rule', clear_rule: { rule: 'Or', children: [{ rule: 'Has', args: { item_name: 'ev' } }, { rule: 'Has', args: { item_name: 'key_red' } }] } }, ['key_red']],
        ['a bare Has rule', { clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'ev' } } }, null],
        ['a HasAny rule', { clear_set_type: 'rule', clear_rule: { rule: 'HasAny', args: { item_names: ['ev', 'key_red'] } } }, ['key_red']],
        ['a HasAny of the event alone', { clear_set_type: 'rule', clear_rule: { rule: 'HasAny', args: { item_names: ['ev'] } } }, null],
        ['a HasAll rule', { clear_set_type: 'rule', clear_rule: { rule: 'HasAll', args: { item_names: ['ev', 'key_red'] } } }, null],
        ['a HasAllCounts rule', { clear_set_type: 'rule', clear_rule: { rule: 'HasAllCounts', args: { item_counts: { ev: 1 } } } }, null],
        ['an And rule', { clear_set_type: 'rule', clear_rule: { rule: 'And', children: [{ rule: 'Has', args: { item_name: 'ev' } }] } }, null],
    ])('a door that names its own event through %s: what is left is never "always open"', (_, clear, opensWith) => {
        const pp = room(['#####', 'P.O.X', '#####'], { O: { obstacle: 'o' } }, { obstacleLib: { o: { id: 'o', events: [{ name: 'ev' }], ...clear } } });
        const after = withoutEventNames(pp);
        expect(isObstacleCleared('o', new Set(['ev']), after.obstacleLib)).toBe(false);
        expect(reaches(after, [])).toBe(false);
        expect(reaches(after, ['ev'])).toBe(false);
        if (opensWith) expect(reaches(after, opensWith)).toBe(true);
        expect(JSON.stringify(after)).not.toContain('"ev"');
    });

    it('a latching button works for the visit only', () => {
        const pp = room(['#####', 'PbO.X', '#####'], { b: { button: 'b' }, O: { obstacle: 'o' } }, {
            buttonLib: { b: { kind: 'button', holds: 'T', latch: { event: 'ev' } } }, obstacleLib: { o: { id: 'o', kind: 'door', clear_set: [['T']] } },
        });
        const after = withoutEventNames(pp);
        expect(after.buttonLib.b).toEqual({ kind: 'button', holds: 'T', latch: {} });
        expect(reaches(after, [])).toBe(true); // pressed, it stays down for the visit
        expect(openedWithin(deserializeMazeWorld(pp), [], 3)).toContain('ev');
        expect(openedWithin(deserializeMazeWorld(after), [], 3)).toEqual([]);
    });

    it('the input is not changed, and a room without names comes back equal', () => {
        const pp = struck('rock', { event: 'ev' });
        const copy = structuredClone(pp);
        withoutEventNames(pp);
        expect(pp).toEqual(copy);
        const plain = struck('rock', {});
        expect(withoutEventNames(plain)).toEqual(plain);
    });
});

describe('a one-sided lock keeps a name of the room\'s own', () => {
    /** The lock at (2,1) opens from the west with the key; its east side asks for its event. */
    const lockRoom = (extra = {}) => {
        const { obstacleLib, ...rest } = extra;
        return room(['#####', 'P.O.X', '#####'], { O: { obstacle: 'o' } }, {
            obstacleLib: {
                o: { id: 'o', clear_set: [['key_blue'], ['lk']], events: [{ name: 'lk', probe: 'W' }] },
                g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lk' } } }, ...obstacleLib,
            },
            entry_gates: [{ x: 2, y: 1, dir: 'W', gate: 'g' }], ...rest,
        });
    };
    it('opened this visit, it can be walked back through; carried, the old name opens nothing; nothing is reported', () => {
        const after = withoutEventNames(lockRoom());
        const world = deserializeMazeWorld(after);
        expect(sidedOpeners(world).map((o) => o.event)).toEqual(['lk (this visit)']);
        expect(after.obstacleLib.o.events).toEqual([{ name: 'lk (this visit)', probe: 'W', local: true }]);
        expect(reaches(after, ['key_blue'])).toBe(true);
        expect(reaches(after, ['lk'])).toBe(false);
        expect(openedWithin(deserializeMazeWorld(lockRoom()), ['key_blue'], 4)).toEqual(['lk']);
        expect(openedWithin(world, ['key_blue'], 4)).toEqual([]);
        // from the far side: shut until opened from its own side, then open for the visit
        const inv = new Map([['key_blue', 1]]);
        const far = createState(world);
        far.player_pos = { x: 3, y: 1 };
        const west = (s) => worldInputs(world).map((i) => step(world, s, i, inv)).find((t) => t?.player_pos.x === 2) ?? null;
        expect(west(far)).toBe(null);
        expect(west({ ...far, latched: ['2,1'] })).not.toBe(null);
    });

    it('a trap and a pulser that wait for the lock still hear it', () => {
        const after = withoutEventNames(lockRoom({
            trapLib: { t: { kind: 'arrow_trap', active: 'lk', fires: 'while_active' } }, traps: [], pulsers: [],
        }));
        expect(after.trapLib.t.active).toBe('lk (this visit)');
    });

    it('a trap that waits for the lock is not set off by anything the player brings in, unless an item has that exact name', () => {
        const trapped = lockRoom({
            trapLib: { t: { kind: 'arrow_trap', active: 'lk', fires: 'while_active' } }, traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 3, y: 1 }] }],
        });
        expect(carriedSignalNames(deserializeMazeWorld(trapped), 'arrow_trap')).toEqual(['lk']);
        const placed = deserializeMazeWorld(withoutEventNames(trapped));
        expect(carriedSignalNames(placed, 'arrow_trap', { gameItems: ['lk', 'Gem'] })).toEqual([]);
        expect(carriedSignalNames(placed, 'arrow_trap', { gameItems: ['lk (this visit)'] })).toEqual(['lk (this visit)']);
    });

    it('entered from the closed side, its rules ask for no private name and are false for every real item, as in the engine', () => {
        const after = withoutEventNames({ ...lockRoom(), entrance: { x: 4, y: 1 }, exits: [{ ...lockRoom().exits[0], x: 0, y: 1 }] });
        const rule = engineRulesOf(after).exits.get('exit_0');
        expect(JSON.stringify(rule)).toContain('False_');
        expect(JSON.stringify(rule)).not.toContain('lk (this visit)');
        const real = ['key_blue', 'key_red', 'lk', SWORD];
        for (let m = 0; m < 2 ** real.length; m++) {
            const items = real.filter((_, i) => m & (1 << i));
            expect(evaluateRuleAgainstInventory(rule, new Set(items)), items.join()).toBe(false);
            expect(reaches(after, items, 0), items.join()).toBe(false);
        }
    });

    it('placing a placed room again changes nothing, and the region map lists no event tile for the name', () => {
        const once = withoutEventNames(lockRoom());
        expect(withoutEventNames(once)).toEqual(once);
        expect(mazeLocationTiles({ playable_payload: lockRoom() }).map((t) => t.location)).toEqual(['lk']);
        expect(mazeLocationTiles({ playable_payload: once })).toEqual([]);
    });

    it.each([['spiral', instantiateTileGridLibraryEntry, {}], ['sphere', instantiateTileGridLibraryEntryForSpecs, { exitSides: ['W', 'E'], locationSpecs: [] }]])(
        'the %s hook places a room without names too', (_, place, ctx) => {
            const seen = [];
            place({ entry_id: 'e', payload: lockRoom() }, ctx, {
                substrate: 'maze', extract: extractPathsAndObstacles,
                deserialize: (p) => { seen.push(p); return deserializeMazeWorld(p); },
            });
            expect(seen).toEqual([withoutEventNames(lockRoom())]);
        },
    );

    it('a rope whose `opened_by` is the lock\'s event reads carried items only, before and after', () => {
        const pp = lockRoom({
            action_lib: ACTIONS,
            obstacleLib: { r: { id: 'r', kind: 'rope', clear_set: [], struck_by: ['sword'], activates: 'T', opened_by: 'lk' }, d: { id: 'd', kind: 'door', clear_set: [['T']] } },
        });
        // the rope hangs north of the corridor; its signal opens the door before the exit
        pp.tiles[1] = 0;
        pp.obstacles.push({ x: 1, y: 0, id: 'r' }, { x: 3, y: 1, id: 'd' });
        const after = withoutEventNames(pp);
        expect(after.obstacleLib.r.opened_by).toBe('lk');
        for (const [items, want] of [[['key_blue'], false], [['key_blue', SWORD], true], [['key_blue', 'lk'], true]]) {
            expect(reaches(pp, items), items.join()).toBe(want);
            expect(reaches(after, items), items.join()).toBe(want);
        }
    });
});

/** The editable copy of a committed room placed over `region` of the committed world. */
const placeCopy = (entry, region) => {
    const o = applyRulesDocOp(RULES, {
        op: 'regenerate-region-sidecar', player: '1', region, substrate: 'maze',
        source: { kind: 'library', library_id: 't', entry_id: entry.entry_id, entry },
    });
    return o.ok ? (o.record ?? o.doc).preset_sidecars['1'][region].playable_payload : o.error;
};
const ONE_SIDED = /it would lose its ([a-z -]+, )*[a-z -]*(and )?one-sided locks/;
/** The fields of a maze room that the finished file does not keep (`mazeLostParts.js`), taken out: what is left can be placed. */
const placeable = (payload) => {
    const p = structuredClone(payload);
    for (const k of ['entry_gates', 'buttons', 'buttonLib', 'blocks', 'block_lib', 'block_sinks', 'traps', 'trapLib', 'pulls', 'pulsers']) delete p[k];
    return p;
};

describe('the committed rooms', () => {
    const withEvents = Object.entries(SIDECARS).filter(([, s]) => hasEvents(s?.playable_payload));

    it('every room with events: no made name is left, the rest of the record is as it was, and it loads', () => {
        expect(withEvents.length).toBeGreaterThan(0);
        for (const [region, { playable_payload: pp }] of withEvents) {
            const after = withoutEventNames(pp);
            expect(madeNames(after), region).toEqual([]);
            const world = deserializeMazeWorld(after);
            expect(sidedOpeners(world).length, region).toBe(sidedOpeners(deserializeMazeWorld(pp)).length);
            expect(latchCells(world).length, region).toBe(latchCells(deserializeMazeWorld(pp)).length);
            for (const key of Object.keys(pp)) {
                if (!['obstacleLib', 'buttonLib', 'trapLib', 'pulsers'].includes(key)) expect(after[key], `${region} ${key}`).toEqual(pp[key]);
            }
        }
    });

    // each: a copy with the obstacle beside the entrance, placed in a region the player reaches before the event's own rule holds
    it.each([
        ['level_18__r1c1', 'level_2'], ['level_19__r1c1', 'level_86'], ['level_20__r1c4', 'level_86'], ['level_25__r2c7', 'level_94__r2c16'],
    ])('%s can\'t be placed at %s: it would lose its one-sided lock; what is left of it gives no event early', (from, at) => {
        const { entry } = derivedRoomCopyOf(SIDECARS[from].playable_payload, { regionId: from });
        const items = Object.values(RULES.items['1']).filter((i) => !i.event).map((i) => i.name);
        const original = deserializeMazeWorld(structuredClone(entry.payload));
        let controls = 0;
        for (const [cell, id] of original.obstacles) {
            const rec = original.obstacleLib[id];
            if (!rec?.event && !rec?.events?.length) continue;
            const world = cloneWorld(original);
            const { x, y } = world.entrance;
            const put = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dy]) => applyEditOp(world, {
                op: 'setObstacle', x: x + dx, y: y + dy, id, ...(rec.kind ? { from: cell } : {}), gates: {}, // a lock without its entry gates opens from any side
            }).ok);
            if (!put || openedWithin(world, items, 2).length === 0) continue;
            controls += 1;
            const copy = { ...entry, payload: { ...entry.payload, ...serializeMazeLevel(world) } };
            expect(placeCopy(copy, at)).toMatch(ONE_SIDED);
            const placed = placeCopy({ ...copy, payload: placeable(copy.payload) }, at);
            expect(typeof placed, `${id}: ${placed}`).toBe('object');
            expect(madeNames(placed)).toEqual([]);
            expect(openedWithin(deserializeMazeWorld(placed), items, 2)).toEqual([]);
            break;
        }
        expect(controls).toBe(1);
    });
});

describe('the rules generation gets say False_ where the room asks for its own private name', () => {
    const deps = { deserialize: deserializeMazeWorld, extract: extractPathsAndObstacles, substrate: 'maze' };
    const hooks = {
        spiral: (entry, d) => instantiateTileGridLibraryEntry(entry, { region_id: 'R' }, d),
        sphere: (entry, d) => instantiateTileGridLibraryEntryForSpecs(entry, { region_id: 'R', exitSides: ['N', 'S'], locationSpecs: [] }, d),
    };
    /** As `buildRulesJson` merges them: the base library, the region's own records, the room's. */
    const compile = (extracted, defs, room_) => compileRegion(extracted, { obstacleLib: { ...DEFAULT_OBSTACLES, ...defs, ...room_ } });
    const itemNames = (rule, out = new Set()) => {
        for (const n of [rule?.args?.item_name, ...(rule?.args?.item_names ?? [])]) if (n) out.add(n);
        for (const c of rule?.children ?? []) itemNames(c, out);
        return out;
    };
    const synthetic = (flip) => ({
        entry_id: 's', payload: {
            ...room(['#####', 'P.O.X', '#####'], { O: { obstacle: 'o' } }, {
                obstacleLib: {
                    o: { id: 'o', clear_set: [['key_blue'], ['lk']], events: [{ name: 'lk', probe: 'W' }] },
                    g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lk' } } },
                },
                entry_gates: [{ x: 2, y: 1, dir: 'W', gate: 'g' }],
            }),
            ...(flip ? { entrance: { x: 4, y: 1 } } : {}),
        },
    });
    const flipped = synthetic(true);
    flipped.payload.exits = [{ ...flipped.payload.exits[0], x: 0, y: 1 }];
    const copyOf = (region) => derivedRoomCopyOf(SIDECARS[region].playable_payload, { regionId: region }).entry;
    const ROWS = [
        ['synthetic, key side', synthetic(false), 'spiral', 1], ['synthetic, closed side', flipped, 'spiral', 1],
        ['level_12__r0c19', copyOf('level_12__r0c19'), 'spiral', 3],
        ['level_19__r1c1', copyOf('level_19__r1c1'), 'spiral', 3], ['level_19__r1c1', copyOf('level_19__r1c1'), 'sphere', 3],
        ['level_68__r1c1', copyOf('level_68__r1c1'), 'spiral', 1], ['level_68__r1c1', copyOf('level_68__r1c1'), 'sphere', 1],
    ];
    const registry = {
        spiral: (entry) => MAZE.instantiateLibraryEntry(entry, { region_id: 'R' }),
        sphere: (entry) => MAZE.instantiateLibraryEntryForSpecs(entry, { region_id: 'R', exitSides: ['N', 'S'], locationSpecs: [] }),
    };
    it.each(ROWS)('%s (%#): refused, it would lose its one-sided lock', (_, entry, hook) => {
        expect(() => registry[hook](entry)).toThrow(ONE_SIDED);
    });

    // without its closed side a lock still has its private name, and its room is not refused
    const OPEN_ROWS = ['spiral', 'sphere'].map((hook) => ['synthetic, no closed side', { ...flipped, payload: placeable(flipped.payload) }, hook, 1]);
    it.each(OPEN_ROWS)('%s (%#): placed', (_, entry, hook) => {
        expect(registry[hook](entry).playable_payload.width).toBe(entry.payload.width);
    });

    it.each([...ROWS, ...OPEN_ROWS])('%s (%#): same answer for every item list, no private name left, the room keeps it', (_, entry, hook, asking) => {
        let raw = null;
        const got = hooks[hook](entry, { ...deps, extract: (w, o) => { raw = extractPathsAndObstacles(w, o); return raw; } });
        const lib = got.playable_payload.obstacleLib;
        const local = new Set(Object.values(lib).flatMap((e) => e.events ?? []).filter((v) => v.local).map((v) => v.name));
        expect(local.size).toBeGreaterThan(0);
        const before = compile(raw, {}, lib);
        const after = compile(got.extracted_rules, got.obstacle_defs, lib);
        const pairs = (c) => [...c.exits, ...c.locations];
        const names = [...new Set(pairs(before).flatMap((t) => [...itemNames(t.rule)]))].filter((n) => !local.has(n));
        expect(names.length).toBeLessThan(15);
        const asks = (t) => [...itemNames(t.rule)].some((n) => local.has(n));
        expect(pairs(before).filter(asks).length).toBe(asking);
        expect(pairs(after).filter(asks)).toEqual([]);
        for (const [i, t] of pairs(before).entries()) {
            const now = pairs(after)[i];
            expect(now.id).toBe(t.id);
            if (!asks(t)) expect(now.rule).toEqual(t.rule);
            for (let m = 0; m < 2 ** names.length; m++) {
                const inv = new Set(names.filter((__, k) => m & (1 << k)));
                if (evaluateRuleAgainstInventory(now.rule, inv) !== evaluateRuleAgainstInventory(t.rule, inv)) {
                    throw new Error(`${t.id} differs for {${[...inv]}}`);
                }
            }
        }
    });

    it('a room without a `local` name is handed on untouched, whatever its names look like', () => {
        const extracted = { exits: [{ id: 'e', access_rule: { rule: 'Has', args: { item_name: 'lk (this visit)' } } }], locations: [] };
        const out = rulesWithoutLocalNames(extracted, { o: { id: 'o', events: [{ name: 'lk (this visit)' }] } });
        expect(Object.keys(out)).toEqual(['extracted_rules']);
        expect(out.extracted_rules).toBe(extracted);
    });
});
