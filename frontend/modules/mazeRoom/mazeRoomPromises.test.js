/**
 * mazeRoom/mazeRoomPromises.test — which rules of a placed region promise more than its room allows (edit-room-warn).
 *
 * The world: `Home` (start) leads to the room and to `Far`; both lead back. So a player can come into the room by
 * the west door (from Home) and by the far door on the east side, and the rules are the ones a save works out: from the
 * entrance only (`derive`, the extractor itself).
 */
import { describe, expect, it } from 'vitest';
import './mazeRoomLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { substrateRegistry as registry } from '../shared/procgen/substrateRegistry.js';
import { derive, room, truthCells } from './mazeDerivationStatus.fixture.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { HAND_RULES_FIELD } from './mazeHandRule.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { looserRulesOf } from './mazeRoomPromises.js';
import { serializeMazeLevel } from './procgenMaze.js';

const has = (item_name, count) => ({ rule: 'Has', args: count ? { item_name, count } : { item_name } });
const TRUE = { rule: 'True_' };
const deepFreeze = (o) => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
    return o;
};

/** The rules a save writes for a payload, by AP name. */
function savedRules(payload) {
    const d = derive(deserializeMazeWorld(payload));
    expect(d.refused).toBeUndefined();
    return {
        exits: payload.exits.map((z) => ({ name: z.exitName, connected_region: z.targetRegion, access_rule: d.compiled.exits.find((e) => e.id === z.exit_id).rule })),
        locations: payload.items.map((i) => ({
            name: i.locationName, item: { name: 'Nothing', player: 1 },
            access_rule: d.compiled.locations.find((l) => l.position.x === i.x && l.position.y === i.y).rule,
        })),
    };
}

/**
 * `west`/`east`: the exits to Home and to Far. `shortcut: false`: Far is reached through the room only.
 * `pool`: items lying in Home, so a player may or may not hold them.
 */
function worldOf(rows, { legend = {}, extra = {}, shortcut = true, pool = ['key_red'], rules = null, farRule = TRUE } = {}) {
    const payload = room(rows, { W: { exit: 'west' }, E: { exit: 'east' }, ...legend }, extra);
    for (const z of payload.exits) Object.assign(z, z.exit_id === 'west' ? { exitName: 'to Home', targetRegion: 'Home' } : { exitName: 'to Far', targetRegion: 'Far' });
    payload.items.forEach((i, n) => { i.locationName = `Chest ${n + 1}`; });
    const far = room(['P.X'], {});
    Object.assign(far.exits[0], { exitName: 'Far to room', targetRegion: 'Room', targetExitId: 'east' });
    const { exits, locations } = rules ? rules(savedRules(payload)) : savedRules(payload);
    return {
        regions: { 1: {
            Home: {
                name: 'Home',
                exits: [{ name: 'Home to room', connected_region: 'Room', access_rule: TRUE },
                    ...(shortcut ? [{ name: 'Home to Far', connected_region: 'Far', access_rule: farRule }] : [])],
                locations: pool.map((name, n) => ({ name: `Home ${n}`, item: { name, player: 1 }, access_rule: TRUE })),
            },
            Room: { name: 'Room', exits, locations },
            Far: { name: 'Far', exits: [{ name: 'Far to room', connected_region: 'Room', access_rule: TRUE }], locations: [] },
        } },
        start_regions: { 1: { default: ['Home'] } },
        starting_items: { 1: [] },
        preset_sidecars: { 1: {
            Room: { substrate: 'maze', playable_payload: payload },
            Far: { substrate: 'maze', playable_payload: far },
        } },
    };
}
const ask = (record) => looserRulesOf({ record: deepFreeze(record), player: '1', region: 'Room', registry });
const names = (record) => {
    const a = ask(record);
    expect(a.undecided).toBeNull();
    return a.looser.map((r) => `${r.kind} ${r.name}`);
};

const OPEN = ['#######', 'W.P.L.E', '#######'];
const RED = { legend: { R: { obstacle: 'door_red' } } };
const gate = (id, clear_rule) => ({ [id]: { id, kind: 'gate', clear_set_type: 'rule', clear_rule } });

describe('looserRulesOf: a part that cuts another door\'s way', () => {
    it('the room as it was: nothing', () => {
        expect(names(worldOf(OPEN))).toEqual([]);
    });

    it('a wall: every endpoint behind it is named, exits first', () => {
        expect(names(worldOf(['#######', 'W.PL#.E', '#######']))).toEqual(['exit to Home', 'check Chest 1']);
    });

    it('a key door: the player without the key', () => {
        expect(names(worldOf(['#######', 'WLP.R.E', '#######'], RED))).toEqual(['exit to Home', 'check Chest 1']);
    });

    it('an entry gate that opens from one side only', () => {
        const extra = { entry_gates: [{ x: 4, y: 1, dir: 'W', gate: null }] };
        expect(names(worldOf(['#######', 'W.PL..E', '#######'], { extra }))).toEqual(['exit to Home', 'check Chest 1']);
    });
});

describe('looserRulesOf: the same parts where they break nothing', () => {
    it.each([
        ['a wall in a dead end', ['#######', 'W.PL..E', '##.####', '##..###', '##.#.##', '#######'], {}],
        ['a key door in front of a chest', ['#######', 'W.P...E', '###R###', '###L###'], RED],
        ['a key door with a way round it', ['#.....#', 'W.PLR.E', '#######'], RED],
    ])('%s', (_, rows, more) => { expect(names(worldOf(rows, more))).toEqual([]); });

    it('a key door, where the far door is reached through the room only', () => {
        expect(names(worldOf(['#######', 'WLP.R.E', '#######'], { ...RED, shortcut: false }))).toEqual([]);
    });

    it('a key door, where the other way to the far door needs the same key', () => {
        expect(names(worldOf(['#######', 'WLP.R.E', '#######'], { ...RED, farRule: has('key_red') }))).toEqual([]);
        expect(names(worldOf(['#######', 'WLP.R.E', '#######'], { ...RED, pool: ['key_red', 'Rope'], farRule: has('Rope') })))
            .toEqual(['exit to Home', 'check Chest 1']);
    });

    it('an item the player starts with opens the far way', () => {
        const w = worldOf(['#######', 'W.PL#.E', '#######'], { pool: [], farRule: has('Rope') });
        expect(names(w)).toEqual([]);
        expect(names({ ...w, starting_items: { 1: ['Rope'] } })).toEqual(['exit to Home', 'check Chest 1']);
    });

    it('an item set nobody can hold: the far way needs an item the world does not have', () => {
        expect(names(worldOf(['#######', 'W.PL#.E', '#######'], { farRule: has('Absent') }))).toEqual([]);
    });
});

describe('looserRulesOf: where a player from a room of another kind lands', () => {
    /** Far is a text adventure, and its exit has the NAME of the room's west exit; its own record says it leads to the east one. */
    const fromText = (rows) => {
        const w = worldOf(rows, RED);
        w.regions['1'].Far.exits[0].name = 'west';
        // a room whose exits name the exit they meet is entered by exit id first (`resolveMazeArrival`)
        w.preset_sidecars['1'].Room.playable_payload.exits.find((z) => z.exit_id === 'east').targetExitId = 'west';
        w.preset_sidecars['1'].Far = { substrate: 'text_adventure', playable_payload: {
            exits: [{ exit_id: 'west', side: 'W', exitName: 'west', targetRegion: 'Room', targetExitId: 'east' }], exitGates: {}, locations: [],
        } };
        return w;
    };

    it('by the far door, as the source\'s own record says, not by the door its exit is named like', () => {
        expect(names(fromText(['#######', 'WLP.R.E', '#######']))).toEqual(['exit to Home', 'check Chest 1']);
    });
});

describe('looserRulesOf: the rules as they stand, whoever wrote them', () => {
    const loose = (r) => ({ ...r, locations: r.locations.map((l) => ({ ...l, access_rule: TRUE })) });

    it('a rule too loose from the entrance is named too', () => {
        expect(names(worldOf(['#######', 'W.P.RLE', '#######'], { ...RED, shortcut: false, rules: loose }))).toEqual(['check Chest 1']);
    });

    it('a one-sided lock whose open signal sets a trap off on the only way on: the entrance alone breaks the rule', () => {
        const session = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(room(['#########', '#.P....E#', '#########'],
            { E: { exit: 'east' } })));
        for (const op of [{ op: 'setSidedLock', x: 4, y: 1, side: 'W', item: 'key_red' },
            { op: 'setArrowTrap', x: 6, y: 0, id: null, signal: 'lock_1_open', fires: 'while_active', lane: ['6,1'] }]) {
            const r = session.apply(op);
            expect(r.ok, r.description).toBe(true);
        }
        const { tiles: _t, exits: _e, ...extra } = serializeMazeLevel(session.record());
        const record = worldOf(['#########', '#.P....E#', '#########'], { extra });
        // no door leads to the entrance: a player comes in at the far door, beyond the trap, and presses Reset Player
        record.regions[1].Home.exits = record.regions[1].Home.exits.filter((e) => e.connected_region !== 'Room');
        expect(JSON.stringify(record.regions[1].Room.exits[0].access_rule)).toContain('key_red');
        expect(names(record)).toEqual(['exit to Far']);
    });

    it('a hand rule in the room, stricter than the saved rule and right about the trap, does not silence it', () => {
        const trap = { trapLib: { t: { kind: 'arrow_trap', active: 'sw_T', fires: 'unless_active' } }, traps: [{ x: 4, y: 0, id: 't', lane: [{ x: 4, y: 1 }] }] };
        const handRules = [{ id: 'trap_rule', at: { x: 4, y: 1 }, opens_from: null,
            covers: [{ field: 'traps', id: 't' }, { lib: 'trapLib', id: 't' }], rule: { rule: 'False_' } }];
        const record = worldOf(['#######', 'W.P..LE', '#######'], { extra: { ...trap, [HAND_RULES_FIELD]: handRules } });
        expect(record.preset_sidecars[1].Room.playable_payload[HAND_RULES_FIELD]).toEqual(handRules);
        expect(record.regions[1].Room.exits.find((e) => e.name === 'to Far').access_rule).toEqual(TRUE);
        expect(names(record)).toEqual(['exit to Home', 'exit to Far', 'check Chest 1']);
    });

    it('a pull that takes the player off the only way on: an item can close a way, and a hand rule does not change that', () => {
        const pull = { obstacleLib: gate('pull_1', has('key_red')), pulls: [{ x: 4, y: 3, gate: 'pull_1', from: [{ x: 4, y: 1 }] }] };
        const handRules = [{ id: 'pull_rule', at: { x: 4, y: 1 }, opens_from: null,
            covers: [{ field: 'pulls', x: 4, y: 3 }, { lib: 'obstacleLib', id: 'pull_1' }], rule: { rule: 'False_' } }];
        const rows = ['#######', '#.P...E', '#######', '####.##'];
        for (const extra of [pull, { ...pull, [HAND_RULES_FIELD]: handRules }]) {
            const record = worldOf(rows, { extra: structuredClone(extra) });
            expect(record.regions[1].Room.exits[0].access_rule).toEqual(TRUE);
            expect(names(record)).toEqual(['exit to Far']);
        }
    });

    it('known limit: a pull into a dead end beside the way strands the player, and is not named', () => {
        const pull = { obstacleLib: gate('pull_1', has('key_red')), pulls: [{ x: 5, y: 3, gate: 'pull_1', from: [{ x: 2, y: 2 }] }] };
        const record = worldOf(['#######', 'W.P.L.E', '##.####', '#####.#'], { extra: pull });
        const world = deserializeMazeWorld(record.preset_sidecars[1].Room.playable_payload);
        expect([...truthCells(world, new Set(['key_red'])).cells]).toContain('5,3');
        expect([...truthCells({ ...world, entrance: { x: 5, y: 3 } }, new Set(['key_red'])).cells]).toEqual(['5,3']);
        expect(names(record)).toEqual([]);
    });

    it('a counted rule: one of two', () => {
        const extra = { obstacleLib: gate('g', has('Rope', 2)) };
        const at = (count) => worldOf(['#######', 'W.P.GLE', '#######'], {
            legend: { G: { obstacle: 'g' } }, extra, shortcut: false, pool: ['Rope', 'Rope'],
            rules: (r) => ({ ...r, locations: r.locations.map((l) => ({ ...l, access_rule: has('Rope', count) })) }),
        });
        expect(names(at(1))).toEqual(['check Chest 1']);
        expect(names(at(2))).toEqual([]);
    });
});

describe('looserRulesOf: what it cannot read', () => {
    const odd = { rule: 'CanReachRegion', args: { region_name: 'Far' } };
    const G = { legend: { G: { obstacle: 'g' } }, extra: { obstacleLib: gate('g', odd) } };

    it('the same unreadable condition in the rule and in the room is the same unknown: no warning', () => {
        const w = worldOf(['#######', 'W.P.GL#', '#######'], {
            ...G, shortcut: false, rules: (r) => ({ ...r, locations: r.locations.map((l) => ({ ...l, access_rule: odd })) }),
        });
        expect(ask(w)).toEqual({ looser: [], undecided: null, assumed: null });
    });

    it('a break that hangs on one is undecided and not named; a wall is a break whatever it says', () => {
        const free = (r) => ({ ...r, locations: r.locations.map((l) => ({ ...l, access_rule: TRUE })) });
        const hangs = ask(worldOf(['#######', 'W.P.GL#', '#######'], { ...G, shortcut: false, rules: free }));
        expect(hangs.looser).toEqual([]);
        expect(hangs.undecided).toContain('Chest 1');
        expect(ask(worldOf(['#######', 'W.PG#L#', '#######'], { ...G, shortcut: false, rules: free })).looser).toEqual([{ kind: 'check', name: 'Chest 1' }]);
    });

    it('a rule on the way in that nothing can decide counts as open, and the answer names it', () => {
        const helper = { rule: 'can_use_bombs', args: {} };
        const behind = (rows, o) => {
            const record = worldOf(rows, { shortcut: false, ...o });
            record.regions[1].Home.exits[0].access_rule = helper;
            return ask(record);
        };
        expect(behind(['#######', 'W.P#L.E', '#######'])).toEqual({ looser: [], undecided: null, assumed: null }); // the save's own rules close them
        const open = (r) => ({ exits: r.exits.map((e) => ({ ...e, access_rule: TRUE })), locations: r.locations });
        expect(behind(['#######', 'W.P#L.E', '#######'], { rules: open }))
            .toEqual({ looser: [{ kind: 'exit', name: 'to Far' }], undecided: null, assumed: 'Home: Home to room' });
        expect(behind(['#######', 'W.P.L.E', '#######'], { rules: open })).toEqual({ looser: [], undecided: null, assumed: null });
        // beside a way in that can be read, it is not needed and not named
        const two = worldOf(['#######', 'W.P#L.E', '#######'], { shortcut: false, rules: open });
        two.regions[1].Home.exits.unshift({ name: 'back door', connected_region: 'Room', access_rule: helper });
        expect(ask(two)).toEqual({ looser: [{ kind: 'exit', name: 'to Far' }], undecided: null, assumed: null });
        // one region further: what lies behind the rule is open too
        const far = worldOf(['#######', 'W.P#L.E', '#######'], { rules: open, farRule: helper });
        far.regions[1].Home.exits = far.regions[1].Home.exits.filter((e) => e.connected_region !== 'Room');
        expect(ask(far)).toMatchObject({ undecided: null, assumed: 'Home: Home to Far' });
        // a rule that can be read and does not hold stays closed
        const shut = worldOf(['#######', 'W.P#L.E', '#######'], { shortcut: false, rules: open });
        shut.regions[1].Home.exits[0].access_rule = { rule: 'And', children: [helper, { rule: 'False_' }] };
        expect(ask(shut)).toEqual({ looser: [], undecided: null, assumed: null });
    });

    it('a room whose items cannot be listed: a way in that needs two of an item counts', () => {
        const record = worldOf(['#######', 'W.P#L.E', '##G####', '##.####'], {
            legend: { G: { obstacle: 'g' } }, extra: { obstacleLib: gate('g', has('Rope', 2)) }, shortcut: false, pool: ['Rope', 'Rope'],
            rules: (r) => ({ exits: r.exits.map((e) => ({ ...e, access_rule: TRUE })), locations: [] }),
        });
        record.regions[1].Home.exits[0].access_rule = has('Rope', 2);
        expect(names(record)).toEqual(['exit to Far']);
    });

    it('an endpoint the room does not hold is undecided by name', () => {
        const w = worldOf(OPEN, { rules: (r) => ({ ...r, locations: [...r.locations, { name: 'Elsewhere', access_rule: TRUE }] }) });
        expect(ask(w)).toEqual({ looser: [], undecided: 'not in the room: Elsewhere', assumed: null });
    });
});

describe('looserRulesOf against the engine\'s own search', () => {
    it('over every cell of a small room as a wall or a red door, it names exactly what the search finds cut', () => {
        const base = ['#######', 'W.P.L.E', '#.....#', '#######'];
        let cut = 0;
        for (let y = 1; y < 3; y++) {
            for (let x = 1; x < 6; x++) {
                if (base[y][x] !== '.') continue;
                for (let x2 = x; x2 < 6; x2++) {
                    for (const part of '#R') {
                        const rows = base.map((r, yy) => [...r].map((c, xx) => (c === '.' && ((xx === x && yy === y) || (xx === x2 && yy === 2)) ? part : c)).join(''));
                        const record = worldOf(rows, RED);
                        const { playable_payload: p } = record.preset_sidecars['1'].Room;
                        const world = deserializeMazeWorld(p);
                        const { regions: { 1: { Room } } } = record;
                        const broken = new Set();
                        for (const inv of [new Set(), new Set(['key_red'])]) {
                            for (const from of [world.entrance, { x: 6, y: 1 }, { x: 0, y: 1 }]) {
                                const { cells } = truthCells({ ...world, entrance: from }, inv);
                                const test = (kind, name, at, rule) => {
                                    const holds = rule.rule === 'True_' || (rule.rule === 'Has' && inv.has(rule.args.item_name));
                                    expect(['True_', 'False_', 'Has']).toContain(rule.rule);
                                    if (holds && !cells.has(`${at.x},${at.y}`)) broken.add(`${kind} ${name}`);
                                };
                                Room.exits.forEach((e, i) => test('exit', e.name, p.exits[i], e.access_rule));
                                Room.locations.forEach((l, i) => test('check', l.name, p.items[i], l.access_rule));
                            }
                        }
                        cut += broken.size;
                        expect(names(record).sort(), rows.join('/')).toEqual([...broken].sort());
                    }
                }
            }
        }
        expect(cut).toBeGreaterThan(0);
    });
});
