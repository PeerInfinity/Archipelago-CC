/**
 * ⛓ RULES obstacle-events — census rows → events + landing gates (`seedlingObstacleEvents.js`), driven
 * by synthetic rows for each verdict and by the fidelity ARRIVAL fixture for the real set.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
    crossRoomButtonsOf, inRoomLatchButtonsOf, IN_ROOM_PRESS_GATE_KIND, crossRoomPrerequisitesOf, deriveButtonEvents, deriveLockEvents, deriveTalkEvents, deriveObstacleEvents, persistenceEffect, OBSTACLE_EVENT_KIND, obstacleEventId, obstacleEventName, parseObstacleEventId,
    parseSolidId, poleKillsOf, poleLightReaches, POLE_LIGHT_ARM, rowVerdict, ruleItemNames,
    deriveInRoomPoleEvents, inRoomPolesOf, poleThrustStances, BUTTON_GATE_KIND, IN_ROOM_POLE_GATE_KIND,
    deriveRopeEvents, ropeEventCondition, ropeEventName, ropeLaneCharges, ropePeerEffect, ropesOf, ropeVerdict, encounterLockSides,
    eventCreditAt,
} from './seedlingObstacleEvents.js';
import { patchedMapDocument } from '../seedlingDemo/seedlingSetPatches.js';
import { buildLevelWorld, combatCensusOf, rectsOverlap } from '../seedlingDemo/levelWorld.js';
import { pressRectTouches, spearHitRect } from '../seedlingDemo/presses.js';
import { contactRect } from '../seedlingDemo/combat.js';
import { DARKTRAP_LIGHT_DEATH } from '../seedlingDemo/enemyDamage.js';

const FIXTURE = JSON.parse(readFileSync(
    new URL('../seedlingDemo/fixtures/arrival-solid-edges.json', import.meta.url), 'utf8'));

const row = (over = {}) => ({
    landing: { from: 12, door: 'teleporter@0,80', level: 0, x: 288, y: 176 },
    solid: 'breakablerock@288,176', cls: 'breakablerock', flag: { level: 0, tag: 1 }, response: 'despawn',
    action: 'broken by a sword strike', item: 'hasSword',
    flagHolds: { inside: true, stuck: true }, flagCleared: { inside: false, stuck: false },
    ...over,
});
const ctx = {
    departure: (L) => ({ region_id: `level_${L.from}`, exit_id: `out_${L.door.replace('@', '_').replace(',', '_')}` }),
    place: (r) => ({ region_id: `level_${r.flag.level}`, side: `level_${r.flag.level}`, across: [] }),
    rule: () => ({ rule: 'Has', args: { item_name: 'Progressive Sword' } }),
};

describe('ids and names', () => {
    it('event_id is flag:L<level>:<tag> and parses back; the name is the agreed display name', () => {
        expect(obstacleEventId({ level: 12, tag: 7 })).toBe('flag:L12:7');
        expect(parseObstacleEventId('flag:L12:7')).toEqual({ level: 12, tag: 7 });
        expect(parseObstacleEventId('Victory')).toBeNull();
        expect(obstacleEventName({ level: 0, tag: 1, cls: 'breakablerock', x: 288, y: 176 }))
            .toBe('L0 flag 1: breakablerock@288,176 cleared');
        expect(parseSolidId('magicallock@32,864')).toEqual({ cls: 'magicallock', x: 32, y: 864 });
        expect(() => parseSolidId('nonsense')).toThrow(/not <class>@<x>,<y>/);
    });
});

describe('row verdicts — read off the census measurements, never a class list', () => {
    it('inside + stuck held, outside cleared → gate', () => expect(rowVerdict(row())).toEqual({ gate: true }));
    it('the box walks out → skipped', () => expect(rowVerdict(row({ flagHolds: { inside: true, stuck: false } })).skip).toBeTruthy());
    it('a clear that ADDS the solid (a FallRock) → refused: AP has no Not(event)', () => {
        expect(rowVerdict(row({ response: 'arm', flagHolds: { inside: false, stuck: false } })).refuse).toMatch(/NOT\(event\)/);
    });
    it('a flag that leaves the box inside → refused', () => {
        expect(rowVerdict(row({ flagCleared: { inside: true, stuck: true } })).refuse).toMatch(/not what decides/);
    });
    it('no flag → refused', () => expect(rowVerdict(row({ flag: null })).refuse).toMatch(/no persistence flag/));
    it('stacked: stuck with this flag cleared but free once ALL are → gate', () => {
        expect(rowVerdict(row({ flagCleared: { inside: false, stuck: true },
            allCleared: { tags: [7, 12], inside: false, stuck: false } }))).toEqual({ gate: true });
        expect(rowVerdict(row({ flagCleared: { inside: false, stuck: true } })).refuse).toMatch(/another solid/);
    });
    it('a refused row fails the whole derivation by name', () => {
        expect(() => deriveObstacleEvents([row({ flag: null })], ctx)).toThrow(/1 census row\(s\) refused/);
    });
});

describe('the fidelity ARRIVAL fixture → the agreed schema', () => {
    const out = deriveObstacleEvents(FIXTURE.rows, ctx);

    it('one event per flag (8), every one game_state with the structured fields', () => {
        expect(out.events.map((e) => e.fields.event_id)).toEqual([
            'flag:L0:1', 'flag:L0:4', 'flag:L12:7', 'flag:L12:12', 'flag:L24:0', 'flag:L71:2', 'flag:L112:1', 'flag:L113:0',
        ]);
        for (const e of out.events) {
            expect(e.fields.event_kind).toBe(OBSTACLE_EVENT_KIND);
            expect(e.name).toBe(obstacleEventName({ ...parseObstacleEventId(e.fields.event_id), cls: e.fields.obstacle.class,
                x: e.fields.obstacle.x, y: e.fields.obstacle.y }));
            expect(Object.keys(e.fields.action)).toEqual(['verb', 'item']);
        }
        expect(out.skipped).toEqual([]);
    });

    it('one gate per landing edge (9), the stacked L83→L12 landing needs BOTH events', () => {
        expect(out.exitGates).toHaveLength(new Set(FIXTURE.edges.map((e) => `${e.edge.from}|${e.edge.door}`)).size);
        const stacked = out.exitGates.find((g) => g.region_id === 'level_83');
        expect(stacked.rule.rule).toBe('And');
        expect(stacked.rule.children.map((c) => c.args.item_name)).toEqual([
            'L12 flag 7: magicallock@32,864 cleared', 'L12 flag 12: bosslock@32,864 cleared']);
    });

    it('arrivals unreachable in play are still gated, never dropped (L1→L0, L115→L113 ×2)', () => {
        const from = out.exitGates.map((g) => g.region_id);
        expect(from.filter((r) => r === 'level_1')).toHaveLength(1);
        expect(from.filter((r) => r === 'level_115')).toHaveLength(2);
    });
});

// ⛓ RULES lock-events — the analyzer's latch projection → lock events + the compiler's internal exit rules.
describe('lock events (deriveLockEvents)', () => {
    const lock = (level, tag, x, y) => ({ level, tag, cls: 'bosslock', x, y, name: obstacleEventName({ level, tag, cls: 'bosslock', x, y }) });
    const L30 = lock(30, 0, 64, 32);
    const RED = [lock(12, 4, 416, 240), lock(12, 5, 432, 240)];
    const has = (n) => ({ rule: 'Has', args: { item_name: n } });
    const reach = (r) => ({ rule: 'CanReachRegion', args: { region_name: r } });
    const locks = [L30, ...RED];
    const lctx = (over = {}) => ({
        lockOf: (n) => locks.find((l) => l.name === n),
        place: (l) => ({ region_id: `level_${l.level}`, sub_region: 'south', side: `level_${l.level}__south`, across: [`level_${l.level}__north`] }),
        rule: () => has('Green Key'),
        action: () => ({ verb: 'opened', item: 'hasKey' }),
        ...over,
    });
    const projection = [{ region_id: 'level_30', from: 'north', to: 'south',
        base_rule: { rule: 'And', children: [reach('level_30__south'), has('Green Key')] },
        access_rule: { rule: 'And', children: [has(L30.name), has('Green Key')] } }];

    it('a one-sided lock → ONE game_state event at its open side + its return priced as the event', () => {
        const out = deriveLockEvents(projection, lctx());
        expect(out.events).toEqual([{
            region_id: 'level_30', sub_region: 'south', name: L30.name, access_rule: has('Green Key'),
            fields: { event_id: 'flag:L30:0', event_kind: OBSTACLE_EVENT_KIND, obstacle: { level: 30, tag: 0, class: 'bosslock', x: 64, y: 32 },
                action: { verb: 'opened', item: 'hasKey' }, side: 'level_30__south', across: ['level_30__north'] },
        }]);
        expect(out.internalExitRules).toEqual([{ region_id: 'level_30', from: 'north', to: 'south',
            expect: projection[0].base_rule, rule: projection[0].access_rule }]);
        expect(JSON.stringify(out.internalExitRules[0].rule)).not.toContain('CanReachRegion');
    });

    it('nothing projected (a two-sided lock, a non-separator) → nothing minted', () => {
        expect(deriveLockEvents([], lctx())).toEqual({ events: [], internalExitRules: [], reused: [] });
    });

    it('two locks side by side (L12\'s red pair) → two events, one return Or-ed over them', () => {
        const row = { region_id: 'level_12', from: 'north', to: 'south', base_rule: null,
            access_rule: { rule: 'Or', children: RED.map((l) => ({ rule: 'And', children: [has('Red Key'), has(l.name)] })) } };
        const out = deriveLockEvents([row], lctx({ rule: () => has('Red Key') }));
        expect(out.events.map((e) => e.fields.event_id)).toEqual(['flag:L12:4', 'flag:L12:5']);
        expect(out.internalExitRules).toHaveLength(1);
    });

    it('an event the obstacle census already minted is REUSED, never duplicated; a disagreeing one is refused by name', () => {
        const prior = { name: L30.name, fields: { event_id: 'flag:L30:0', side: 'level_30__south' } };
        const out = deriveLockEvents(projection, lctx({ existing: [prior] }));
        expect(out.events).toEqual([]);
        expect(out.reused).toEqual(['flag:L30:0']);
        expect(out.internalExitRules).toHaveLength(1);
        const other = { name: L30.name, fields: { event_id: 'flag:L30:0', side: 'level_30__north' } };
        expect(() => deriveLockEvents(projection, lctx({ existing: [other] }))).toThrow(/flag:L30:0 is already the obstacle event/);
    });

    it('a projected row naming no lock event is refused by name', () => {
        const bad = [{ ...projection[0], access_rule: has('Green Key') }];
        expect(() => deriveLockEvents(bad, lctx())).toThrow(/changed with no lock event/);
    });

    it('ruleItemNames reads Has, HasAny/HasAll and nesting', () => {
        expect(ruleItemNames({ rule: 'Or', children: [has('a'), { rule: 'HasAny', args: { item_names: ['b', 'c'] } }] }))
            .toEqual(['a', 'b', 'c']);
    });
});

describe('encounter-lock sides (encounterLockSides) — RULES rocklock-pocket', () => {
    // A 1-tile-high corridor, tile 16: [0 1] L [3 4 ... ] with the lock at x=2. The west side holds the body.
    const corridor = (width, body, extra = {}) => encounterLockSides({
        width, height: 1, tile: 16, passable: () => true, lockTiles: [[2, 0]], closed: new Set(['2,0']),
        bodies: [{ at: 'b@0,0', centre: body, runRange: null, ...extra }], reach: 20,
    });
    it('the side the body stands in CLEARS; the far side, out of every arm\'s reach, CANNOT', () => {
        const sides = corridor(8, [8, 8]);
        expect(sides.map((s) => s.verdict)).toEqual(['clears', 'cannot']);
        // the steps INTO the lock: from the west moving E, from the east moving W
        expect(sides.map((s) => s.steps)).toEqual([[{ tile: [2, 0], dir: 'E' }], [{ tile: [2, 0], dir: 'W' }]]);
        expect(sides[1].beyond).toEqual(['b@0,0']);
        expect(sides.map((s) => s.size)).toEqual([2, 5]);
    });
    it('a body the across-the-cut reach covers, or a chaser whose runRange covers the side, is reached ACROSS', () => {
        // 24 px from the east side's nearest tile point (x=48): beyond the default reach 20, inside the body's own 30
        expect(corridor(8, [24, 8]).map((s) => s.verdict)).toEqual(['clears', 'cannot']);
        expect(corridor(8, [24, 8], { reach: 30 }).map((s) => s.verdict)).toEqual(['clears', 'across']);
        // 40 px: a chaser whose runRange is 40 comes to the lock's face
        const chaser = corridor(8, [8, 8], { runRange: 40 });
        expect(chaser.map((s) => s.verdict)).toEqual(['clears', 'across']);
        expect(chaser[1]).toMatchObject({ across: ['b@0,0'], beyond: [] });
        expect(corridor(8, [8, 8], { runRange: 39 }).map((s) => s.verdict)).toEqual(['clears', 'cannot']);
    });
    it('a body no arm that passes a Solid hurts is never reached across (RULES l60-l71-killlock)', () => {
        expect(corridor(8, [8, 8], { runRange: 40, through: false }).map((s) => s.verdict)).toEqual(['clears', 'cannot']);
        expect(corridor(8, [24, 8], { reach: 30, through: false }).map((s) => s.verdict)).toEqual(['clears', 'cannot']);
    });
    it('a body whose own solid fills its tile stands in the side of a 4-neighbour', () => {
        const sides = encounterLockSides({
            width: 5, height: 1, tile: 16, passable: (x) => x !== 0, lockTiles: [[2, 0]], closed: new Set(['2,0']),
            bodies: [{ at: 'turret@0,0', centre: [8, 8], runRange: null }], reach: 0,
        });
        expect(sides.map((s) => s.verdict)).toEqual(['clears', 'cannot']);
    });
    it('a lock with no counted body clears from every side; a side the flood never reaches is not a side', () => {
        const none = encounterLockSides({
            width: 5, height: 1, tile: 16, passable: (x) => x !== 4, lockTiles: [[2, 0]], closed: new Set(['2,0']), bodies: [], reach: 0,
        });
        expect(none.map((s) => [s.verdict, s.size])).toEqual([['clears', 2], ['clears', 1]]);
    });
    // ⛓⛓ RULES l99-sided-killlock — `reachable`: a side is a component of the player's reachable CENTRES, and a body's
    // distance is measured from them. A 2-row room, tile 16: the lock at (2,0); every cell passable by tile, so the tile
    // flood is ONE side round row 1. The stub's "solid" fills column 2 (no centre in (2,1)): the points split the room in
    // two, and (2,1), the cell under the lock, holds no player position, so it is no step into the lock.
    describe('with `reachable` (the 1 px side flood)', () => {
        const centresOf = (start, tiles) => {
            if (start[0] === 2) return [];
            const west = start[0] < 2;
            const pts = [];
            for (const k of tiles) {
                const [tx, ty] = k.split(',').map(Number);
                if (tx === 2 || (west ? tx > 2 : tx < 2)) continue;
                for (let y = ty * 16 + 4; y < (ty + 1) * 16 - 4; y += 1) for (let x = tx * 16 + 4; x < (tx + 1) * 16 - 4; x += 1) pts.push([x, y]);
            }
            return pts;
        };
        const room = (body, runRange, reachable) => encounterLockSides({
            width: 5, height: 2, tile: 16, passable: () => true, lockTiles: [[2, 0]], closed: new Set(['2,0']),
            bodies: [{ at: 'runner@64,0', centre: body, runRange }], reach: 10, reachable,
        });
        it('without it the tile flood joins the two sides round the cut (the old reading)', () => {
            expect(room([72, 8], 30).map((s) => s.verdict)).toEqual(['clears']);
        });
        it('with it the cut makes two sides, and each step names the side its start cell\'s points are in', () => {
            const sides = room([72, 8], 30, centresOf);
            expect(sides.map((s) => s.steps)).toEqual([[{ tile: [2, 0], dir: 'E' }], [{ tile: [2, 0], dir: 'W' }]]);
            expect(sides.map((s) => s.size)).toEqual([4, 4]);
        });
        it('a chaser wakes on a reachable centre within its runRange, never on a tile corner no centre reaches', () => {
            // the west side's nearest centre to (72,8) is (27,8): 45 px. A tile-corner reading would say 40 (x = 32).
            const asleep = room([72, 8], 44, centresOf);
            expect(asleep.map((s) => s.verdict)).toEqual(['cannot', 'clears']);
            expect(asleep[0]).toMatchObject({ beyond: ['runner@64,0'], across: [], nearest: { 'runner@64,0': 45 } });
            const awake = room([72, 8], 45, centresOf);
            expect(awake.map((s) => s.verdict)).toEqual(['across', 'clears']);
        });
    });
});

describe('cross-room button events (deriveButtonEvents) — RULES l38-button-event', () => {
    const MAP = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
    const presser = { level: 38, x: 32, y: 48, t: 8, tag: 4, flip: true, room: 39 };
    const plug = { level: 39, type: 'wandlock', x: 144, y: 592, tset: -1, tag: 8 };
    const button = (over = {}) => ({ presser, write: { level: 39, tag: 8, value: false }, targets: [plug], ...over });
    const NAME = 'L39 flag 8: wandlock@144,592 cleared';
    const bctx = (over = {}) => ({
        effect: (t) => persistenceEffect(t, { wandlock: 'lock-despawn', fallrock: 'arm', lightpole: 'cosmetic' }[t.type]),
        pricedByButton: () => ({ free: true, why: 'with the button: open; without: gated' }),
        place: (p) => ({ region_id: `level_${p.level}`, sub_region: 'r0c9', side: `level_${p.level}__r0c9` }),
        reach: () => null,
        gates: () => [{ region_id: 'level_38', exit_id: 'out_teleporter_144_0' }, { region_id: 'level_39', exit_id: 'out_teleporter_144_624' }],
        ...over,
    });

    it('a CLEAR of a target priced free on the button\'s account → one event in the TARGET\'s flag, sitting at the BUTTON', () => {
        const out = deriveButtonEvents([button()], bctx());
        expect(out.events).toHaveLength(1);
        const [e] = out.events;
        expect(e).toMatchObject({ region_id: 'level_38', sub_region: 'r0c9', name: NAME, access_rule: null });
        expect(e.fields).toEqual({
            event_id: 'flag:L39:8', event_kind: OBSTACLE_EVENT_KIND,
            obstacle: { level: 39, tag: 8, class: 'wandlock', x: 144, y: 592 },
            action: { verb: 'press', item: null, presser: { level: 38, class: 'buttonroom', x: 32, y: 48 } },
            side: 'level_38__r0c9', across: [],
        });
        // the obstacle's level is NOT the side's: the collector keys off the flag the game writes
        expect(parseObstacleEventId(e.fields.event_id)).toEqual({ level: 39, tag: 8 });
        expect(out.exitGates).toEqual([
            { region_id: 'level_38', exit_id: 'out_teleporter_144_0', kind: 'cross-room-press', rule: { rule: 'Has', args: { item_name: NAME } } },
            { region_id: 'level_39', exit_id: 'out_teleporter_144_624', kind: 'cross-room-press', rule: { rule: 'Has', args: { item_name: NAME } } },
        ]);
    });

    it('a clear that ADDS the solid (a FallRock arm), a cosmetic target, or one priced without the button → skipped by name', () => {
        const rock = { level: 37, type: 'fallrock', x: 288, y: 32, tset: 0, tag: 4 };
        const pole = { level: 63, type: 'lightpole', x: 64, y: 88, tset: -1, tag: 1 };
        const out = deriveButtonEvents([
            button({ targets: [rock], write: { level: 37, tag: 4, value: false } }),
            button({ targets: [pole], write: { level: 63, tag: 1, value: false } }),
        ], bctx());
        expect(out.events).toEqual([]);
        expect(out.exitGates).toEqual([]);
        expect(out.skipped[0]).toMatch(/fallrock@288,32: a clear ADDS this solid/);
        expect(out.skipped[1]).toMatch(/lightpole@64,88: solid in neither state \(response 'cosmetic'\)/);
        const free = deriveButtonEvents([button()], bctx({ pricedByButton: () => ({ free: false, why: 'gated both ways' }) }));
        expect(free.events).toEqual([]);
        expect(free.skipped[0]).toMatch(/do not price it free on the button's account \(gated both ways\)/);
    });

    it('a press that SETS the flag opening its target is refused by name (it would need NOT(event))', () => {
        expect(() => deriveButtonEvents([button({ write: { level: 39, tag: 8, value: true } })], bctx()))
            .toThrow(/wandlock@144,592: the press SETS the flag that opens it/);
    });

    it('an event already minted with the same id is reused, never duplicated; one that disagrees is refused', () => {
        const prior = { name: NAME, fields: { event_id: 'flag:L39:8', side: 'level_38__r0c9' } };
        const out = deriveButtonEvents([button()], bctx({ existing: [prior] }));
        expect(out.events).toEqual([]);
        expect(out.reused).toEqual(['flag:L39:8']);
        expect(out.exitGates).toHaveLength(2);
        expect(() => deriveButtonEvents([button()], bctx({ existing: [{ ...prior, fields: { ...prior.fields, side: 'level_39__r2c11' } }] })))
            .toThrow(/flag:L39:8 is already the event/);
        expect(() => deriveButtonEvents([button(), button({ presser: { ...presser, x: 64 } })], bctx()))
            .toThrow(/already this slice's event for another button/);
    });

    it('persistenceEffect reads the model\'s response: despawn / lock-despawn with tSet < 0 open, arm closes, else nothing', () => {
        expect(persistenceEffect({ tset: -1 }, 'lock-despawn').effect).toBe('opens');
        expect(persistenceEffect({ tset: 0 }, 'lock-despawn').effect).toBe(null);
        expect(persistenceEffect({}, 'despawn').effect).toBe('opens');
        expect(persistenceEffect({}, 'arm').effect).toBe('closes');
        expect(persistenceEffect({}, 'cosmetic').effect).toBe(null);
        expect(persistenceEffect({}, undefined).why).toBe('no declared persistence response');
    });

    it('the census over the map: only room >= 0 buttons (a same-room self-latch stays as today), each with its write and targets', () => {
        const rows = crossRoomButtonsOf(MAP);
        const sameRoom = MAP.levels.flatMap((l) => l.entities.filter((e) => e.type === 'buttonroom' && Number(e.attrs.room) < 0));
        expect(sameRoom.length).toBeGreaterThan(0);
        expect(rows.every((r) => r.presser.room >= 0)).toBe(true);
        expect(rows.length).toBe(MAP.levels.flatMap((l) => l.entities.filter((e) => e.type === 'buttonroom'
            && Number(e.attrs.room) >= 0)).length);
        expect(rows.find((r) => r.presser.level === 38 && r.presser.y === 128)).toBeUndefined();
        const l38 = rows.find((r) => r.presser.level === 38 && r.presser.x === 32 && r.presser.y === 48);
        expect(l38.write).toEqual({ level: 39, tag: 8, value: false });
        expect(l38.targets).toEqual([plug]);
    });
});

// ⛓ RULES l20-button-latch — an IN-ROOM latching ButtonRoom through the same derivation: its flag is its OWN tag
// (`ButtonRoom.as:96`), its gates are INTERNAL crossings (`internalExitGates`), and a target no crossing passes through
// mints nothing.
describe('in-room latching button events (inRoomLatchButtonsOf + deriveButtonEvents) — RULES l20-button-latch', () => {
    const MAP = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
    const rows = inRoomLatchButtonsOf(MAP);
    const l20 = rows.find((r) => r.presser.level === 20);
    const NAME = 'L20 flag 4: lock@32,80 cleared';
    const ictx = (over = {}) => ({
        effect: (t) => (t.type === 'lock' && t.publish ? { effect: 'opens', why: 'latched' } : { effect: null, why: 'not a lock' }),
        pricedByButton: () => ({ free: true, why: 'only opener' }),
        place: (p) => ({ region_id: `level_${p.level}`, sub_region: 'r1c12', side: `level_${p.level}__r1c12` }),
        reach: () => null,
        gates: (t) => (t.level === 20 ? [{ region_id: 'level_20', from: 'r1c4', to: 'r3c1' }, { region_id: 'level_20', from: 'r3c1', to: 'r1c4' }] : []),
        ...over,
    });

    it('the census: every room == -1 ButtonRoom with a tset and a tag; the write is its OWN tag, cleared; targets share its tset', () => {
        const all = MAP.levels.flatMap((l) => l.entities.filter((e) => e.type === 'buttonroom' && Number(e.attrs.room) === -1
            && Number(e.attrs.tset) >= 0 && Number(e.attrs.tag) >= 0));
        expect(rows).toHaveLength(all.length);
        expect(rows.every((r) => r.presser.room === -1 && r.write.level === r.presser.level && r.write.value === false)).toBe(true);
        expect(l20.presser).toEqual({ level: 20, x: 192, y: 16, t: 0, tag: 4, flip: false, room: -1 });
        expect(l20.write).toEqual({ level: 20, tag: 4, value: false });
        expect(l20.targets).toEqual([{ level: 20, type: 'lock', x: 32, y: 80, tset: 0, tag: 4, inRoom: true, publish: true }]);
        // the cross-room census is unchanged by it: the two sets are disjoint
        expect(crossRoomButtonsOf(MAP).some((r) => r.presser.room === -1)).toBe(false);
    });

    it('one event in the BUTTON\'s flag at the button, its gates on the INTERNAL crossings; no exit gate', () => {
        const out = deriveButtonEvents([l20], ictx());
        expect(out.events).toHaveLength(1);
        expect(out.events[0]).toMatchObject({ region_id: 'level_20', sub_region: 'r1c12', name: NAME, access_rule: null });
        expect(out.events[0].fields).toMatchObject({
            event_id: 'flag:L20:4', obstacle: { level: 20, tag: 4, class: 'lock', x: 32, y: 80 },
            action: { verb: 'press', item: null, presser: { level: 20, class: 'buttonroom', x: 192, y: 16 } },
            side: 'level_20__r1c12', across: [],
        });
        expect(out.exitGates).toEqual([]);
        const has = { rule: 'Has', args: { item_name: NAME } };
        expect(out.internalExitGates).toEqual([
            { region_id: 'level_20', from: 'r1c4', to: 'r3c1', kind: IN_ROOM_PRESS_GATE_KIND, rule: has },
            { region_id: 'level_20', from: 'r3c1', to: 'r1c4', kind: IN_ROOM_PRESS_GATE_KIND, rule: has },
        ]);
    });

    it('⛓ tile-lay-l40-latches: a target no crossing passes through still MINTS its press\'s event, with NO gate; a non-lock target is skipped by its effect', () => {
        const l40 = rows.filter((r) => r.presser.level === 40);
        expect(l40.length).toBe(3);
        const out = deriveButtonEvents(l40, ictx({ effect: () => ({ effect: 'opens', why: 'latched' }) }));
        expect(out.internalExitGates).toEqual([]);
        expect(out.exitGates).toEqual([]);
        expect(out.skipped).toEqual([]);
        // ONE PRESS, ONE EVENT: in the BUTTON's flag (the N in "flag N" is the button's own tag, not a target's), named after
        // its FIRST target in map order, and its record lists EVERY target when there are several (rules-4, 2026-11-03)
        expect(out.events.map((e) => [e.fields.event_id, e.name, e.fields.targets?.length ?? 1])).toEqual([
            ['flag:L40:1', 'L40 flag 1: wandlock@176,80 cleared', 2],
            ['flag:L40:7', 'L40 flag 7: wandlock@208,128 cleared', 3],
            ['flag:L40:12', 'L40 flag 12: wandlock@480,560 cleared', 1],
        ]);
        const t0 = out.events.find((e) => e.fields.event_id === 'flag:L40:7');
        expect(t0.fields.targets.map((t) => `${t.class}@${t.x},${t.y}`)).toEqual(['wandlock@208,128', 'wandlock@208,144', 'wandlock@208,160']);
        expect(t0.fields.targets.every((t) => t.tag === 7)).toBe(true);
        expect(out.events.find((e) => e.fields.event_id === 'flag:L40:12').fields.targets).toBeUndefined();
        const l38 = deriveButtonEvents(rows.filter((r) => r.presser.level === 38), ictx());
        expect(l38.events).toEqual([]);
        expect(l38.skipped.every((x) => /solid in neither state \(not a lock\)/.test(x))).toBe(true);
    });

    it('two DIFFERENT in-room pressers on one flag are refused by name (one ButtonRoom writes one tag)', () => {
        const t0 = rows.find((r) => r.presser.level === 40 && r.presser.tag === 7);
        const twin = { ...t0, presser: { ...t0.presser, x: t0.presser.x + 16 } };
        expect(() => deriveButtonEvents([t0, twin], ictx({ effect: () => ({ effect: 'opens', why: 'latched' }) })))
            .toThrow(/flag:L40:7 is already this slice's event for another button/);
    });
    it('a CROSS-ROOM target no crossing passes through is still skipped by name (its gates() is the one that throws)', () => {
        const t0 = rows.find((r) => r.presser.level === 40 && r.presser.tag === 7);
        const cross = { ...t0, targets: t0.targets.map((t) => ({ ...t, inRoom: false })) };
        const out = deriveButtonEvents([cross], ictx({ effect: () => ({ effect: 'opens', why: 'x' }) }));
        expect(out.events).toEqual([]);
        expect(out.skipped.every((x) => /: no crossing passes through it$/.test(x))).toBe(true);
    });
});

describe('cross-room prerequisites (deriveTalkEvents) — RULES watcher-event', () => {
    const MAP = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
    const NAMED = JSON.parse(readFileSync(
        new URL('../seedlingDemo/fixtures/seedling-vanilla-set.json', import.meta.url), 'utf8')).named_rooms;
    const DECL = [{ gated: 'finaldoor', flag: { namedRoom: 'watcher_text', tag: 0 }, writer: 'watcher', verb: 'talk', cite: 'FinalDoor.as:50' }];
    const watcher = { level: 114, type: 'watcher', x: 72, y: 72 };
    const door = { level: 113, type: 'finaldoor', x: 112, y: 0 };
    const prereq = (over = {}) => ({ flag: { level: 114, tag: 0 }, writers: [watcher], gated: [door], verb: 'talk', ...over });
    const NAME = 'L114 flag 0: watcher@72,72 cleared';
    const DOOR_EVENT = { name: 'L113 flag 0: finaldoor@112,0 cleared',
        fields: { event_id: 'flag:L113:0', side: 'level_113', obstacle: { level: 113, tag: 0, class: 'finaldoor', x: 112, y: 0 } } };
    const tctx = (over = {}) => ({
        place: (w) => ({ region_id: `level_${w.level}`, side: `level_${w.level}` }),
        reach: () => null,
        gates: () => [{ region_id: 'level_113', exit_id: 'out_teleporter_128_0' }, { region_id: 'level_113', exit_id: 'out_teleporter_112_0' }],
        existing: [DOOR_EVENT],
        ...over,
    });

    it('the census reads the room off the level set and keeps only the SPEAKING writer of the tag', () => {
        const [row] = crossRoomPrerequisitesOf(MAP, DECL, NAMED);
        expect(row.flag).toEqual({ level: NAMED.watcher_text.level, tag: 0 });
        expect(row.writers).toEqual([watcher]);
        expect(row.gated).toEqual([door]);
        // other Watchers carry tag 0 in other rooms, and every other Watcher is silent: none is a writer
        const silent = MAP.levels.flatMap((l) => l.entities.filter((e) => e.type === 'watcher' && !e.attrs.text));
        expect(silent.length).toBeGreaterThan(0);
        // the room is the SET's: another set's named room moves the event with it
        const moved = crossRoomPrerequisitesOf(MAP, DECL, { watcher_text: { level: 103 } })[0];
        expect(moved.flag.level).toBe(103);
        expect(moved.writers).toEqual([]);
        expect(() => crossRoomPrerequisitesOf(MAP, DECL, {})).toThrow(/names no room "watcher_text"/);
    });

    it('one event at the WRITER, in its own flag; the crossings on the gated solid and the solid\'s own event need it', () => {
        const out = deriveTalkEvents([prereq()], tctx());
        expect(out.events).toHaveLength(1);
        const [e] = out.events;
        expect(e).toMatchObject({ region_id: 'level_114', name: NAME, access_rule: null });
        expect(e.fields).toEqual({
            event_id: 'flag:L114:0', event_kind: OBSTACLE_EVENT_KIND,
            obstacle: { level: 114, tag: 0, class: 'watcher', x: 72, y: 72 },
            action: { verb: 'talk', item: null, gates: [{ level: 113, class: 'finaldoor', x: 112, y: 0 }] },
            side: 'level_114', across: [],
        });
        expect(out.exitGates.map((g) => g.exit_id)).toEqual(['out_teleporter_112_0', 'out_teleporter_128_0']);
        for (const g of out.exitGates) expect(g.rule).toEqual({ rule: 'Has', args: { item_name: NAME } });
        expect(out.eventGates).toEqual([{ event_id: 'flag:L113:0', item_name: NAME }]);
    });

    it('refused by name: no writer, several writers, no gated solid, no crossing on it, an id already minted', () => {
        expect(() => deriveTalkEvents([prereq({ writers: [] })], tctx())).toThrow(/0 writer\(s\)/);
        expect(() => deriveTalkEvents([prereq({ writers: [watcher, { ...watcher, x: 8 }] })], tctx())).toThrow(/2 writer\(s\)/);
        expect(() => deriveTalkEvents([prereq({ gated: [] })], tctx())).toThrow(/no solid reads it/);
        expect(() => deriveTalkEvents([prereq()], tctx({ gates: () => [] }))).toThrow(/finaldoor@112,0 has no crossing on it/);
        expect(() => deriveTalkEvents([prereq()], tctx({ existing: [{ name: NAME, fields: { event_id: 'flag:L114:0', side: 'level_114' } }] })))
            .toThrow(/flag:L114:0 is already the event/);
    });
});

describe('a talk that opens a portal in the writer\'s own room (crossRoomPrerequisitesOf flag.room / gatedReads) — RULES yeti-event', () => {
    const MAP = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
    const NAMED = JSON.parse(readFileSync(
        new URL('../seedlingDemo/fixtures/seedling-vanilla-set.json', import.meta.url), 'utf8')).named_rooms;
    const YETI = { gated: 'teleporter', gatedReads: 'ownTag', flag: { room: 'writer', tag: 1 }, writer: 'yeti', verb: 'talk', cite: 'Yeti.as:48' };
    const WATCHER = { gated: 'finaldoor', flag: { namedRoom: 'watcher_text', tag: 0 }, writer: 'watcher', verb: 'talk', cite: 'FinalDoor.as:50' };
    const yeti = { level: 58, type: 'yeti', x: 56, y: 56 };
    const portal = { level: 58, type: 'teleporter', x: 80, y: 16 };
    const withL58 = (f) => ({ ...MAP, levels: MAP.levels.map((l) => (l.level === 58 ? { ...l, entities: f(l.entities) } : l)) });

    it('L58: the speaking Yeti writes {58,1} in its own room, and the tag-1 portal there reads it through its own tag', () => {
        const rows = crossRoomPrerequisitesOf(MAP, [YETI], NAMED);
        expect(rows).toEqual([{ flag: { level: 58, tag: 1 }, writers: [yeti], gated: [portal], closes: [], verb: 'talk', cite: 'Yeti.as:48' }]);
        // the Yeti's OWN tag is 0: the flag's tag is the class's constant, not the writer's
        const own = MAP.levels.find((l) => l.level === 58).entities.find((e) => e.type === 'yeti');
        expect(Number(own.attrs.tag)).toBe(0);
        // the room's other teleporters (tag -1, to L57) never read it
        expect(MAP.levels.find((l) => l.level === 58).entities.filter((e) => e.type === 'teleporter')).toHaveLength(3);
    });

    it('control: the Watcher row is unchanged by the generalisation (the named room, the writer\'s own tag, every finaldoor)', () => {
        const [row] = crossRoomPrerequisitesOf(MAP, [WATCHER], NAMED);
        expect(row).toEqual({ flag: { level: 114, tag: 0 }, writers: [{ level: 114, type: 'watcher', x: 72, y: 72 }],
            gated: [{ level: 113, type: 'finaldoor', x: 112, y: 0 }], closes: [], verb: 'talk', cite: 'FinalDoor.as:50' });
    });

    it('one row PER writer: a second speaking Yeti mints its own flag in its own room; a silent one writes nothing', () => {
        const extra = { ...MAP, levels: MAP.levels.map((l) => (l.level === 46
            ? { ...l, entities: [...l.entities, { type: 'yeti', x: 8, y: 8, attrs: { tag: '0', text: 'hi' } },
                { type: 'yeti', x: 24, y: 8, attrs: { tag: '0', text: '' } }] } : l)) };
        const rows = crossRoomPrerequisitesOf(extra, [YETI], NAMED);
        expect(rows.map((r) => `${r.flag.level}:${r.writers.map((w) => `${w.x},${w.y}`)}:${r.gated.length}`)).toEqual(['46:8,8:0', '58:56,56:1']);
        // L46 has no tag-1 portal, so that row is refused by name
        expect(() => deriveTalkEvents(rows, { place: (w) => ({ region_id: `level_${w.level}`, side: `level_${w.level}` }), reach: () => null,
            gates: () => [{ region_id: 'level_58', exit_id: 'out_teleporter_80_16' }] })).toThrow(/\{46,1\}: no solid reads it/);
    });

    it('refused by name: no speaking Yeti anywhere, and an INVERTED portal the talk would close', () => {
        const mute = withL58((es) => es.map((e) => (e.type === 'yeti' ? { ...e, attrs: { ...e.attrs, text: '' } } : e)));
        const ctx = { place: (w) => ({ region_id: `level_${w.level}`, side: `level_${w.level}` }), reach: () => null, gates: () => [] };
        expect(() => deriveTalkEvents(crossRoomPrerequisitesOf(mute, [YETI], NAMED), ctx)).toThrow(/<no yeti>,1\}: 0 writer\(s\)/);
        const inverted = withL58((es) => es.map((e) => (e.type === 'teleporter' && e.x === 80 ? { ...e, attrs: { ...e.attrs, invert: '1' } } : e)));
        const [row] = crossRoomPrerequisitesOf(inverted, [YETI], NAMED);
        expect(row.closes).toEqual([portal]);
        expect(() => deriveTalkEvents([row], ctx)).toThrow(/\{58,1\}: the talk CLOSES L58 teleporter@80,16/);
    });

    it('the event sits at the Yeti and gates the portal\'s own crossing', () => {
        const out = deriveTalkEvents(crossRoomPrerequisitesOf(MAP, [YETI], NAMED), {
            place: () => ({ region_id: 'level_58', sub_region: 'r3c3', side: 'level_58__r3c3' }),
            reach: () => null,
            gates: () => [{ region_id: 'level_58', exit_id: 'out_teleporter_80_16' }],
        });
        expect(out.events).toHaveLength(1);
        expect(out.events[0]).toMatchObject({ region_id: 'level_58', sub_region: 'r3c3', name: 'L58 flag 1: yeti@56,56 cleared', access_rule: null });
        expect(out.events[0].fields).toEqual({
            event_id: 'flag:L58:1', event_kind: OBSTACLE_EVENT_KIND,
            obstacle: { level: 58, tag: 1, class: 'yeti', x: 56, y: 56 },
            action: { verb: 'talk', item: null, gates: [{ level: 58, class: 'teleporter', x: 80, y: 16 }] },
            side: 'level_58__r3c3', across: [],
        });
        expect(out.exitGates).toEqual([{ region_id: 'level_58', exit_id: 'out_teleporter_80_16',
            rule: { rule: 'Has', args: { item_name: 'L58 flag 1: yeti@56,56 cleared' } } }]);
        expect(out.eventGates).toEqual([]);
    });
});

describe('a cross-room press that LIGHTS a pole (deriveButtonEvents ctx.kills / ctx.inRoom) — RULES darktrap-events', () => {
    const MAP = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
    const MODEL = { buildLevelWorld, combatCensusOf, contactRect, DARKTRAP_LIGHT_DEATH };
    const levelOf = (n) => MAP.levels.find((l) => l.level === n);
    const presser = { level: 63, x: 32, y: 64, t: 0, tag: 0, flip: true, room: 62 };
    const pole = { level: 62, type: 'lightpole', x: 120, y: 200, tset: -1, tag: 0 };
    const button = (over = {}) => ({ presser, write: { level: 62, tag: 0, value: false }, targets: [pole], ...over });
    const NAME = 'L62 flag 0: lightpole@120,200 cleared';
    const SPEAR = { rule: 'Has', args: { item_name: 'Ghost Spear' } };
    const GATES = [{ region_id: 'level_62', exit_id: 'out_teleporter_112_64' }, { region_id: 'level_64', exit_id: 'out_teleporter_32_96' }];
    const bctx = (over = {}) => ({
        effect: (t) => persistenceEffect(t, { lightpole: 'cosmetic' }[t.type]),
        kills: () => ({ bodies: ['darktrap@112,208'], why: 'lit, its light reaches darktrap@112,208' }),
        inRoom: () => SPEAR,
        pricedByButton: () => ({ free: true, why: 'the killed bodies are ruled [open]' }),
        place: () => ({ region_id: 'level_63', sub_region: 'r0c1', side: 'level_63__r0c1' }),
        reach: () => null,
        gates: () => GATES,
        ...over,
    });

    it('a pole whose clear KILLS bodies opens like a solid: ONE event in the POLE\'s flag at the button, each gate Or(event, the in-room arm)', () => {
        const out = deriveButtonEvents([button()], bctx());
        expect(out.events.map((e) => [e.name, e.region_id, e.sub_region])).toEqual([[NAME, 'level_63', 'r0c1']]);
        expect(out.events[0].fields).toMatchObject({
            event_id: 'flag:L62:0', obstacle: { level: 62, tag: 0, class: 'lightpole', x: 120, y: 200 },
            action: { verb: 'press', item: null, presser: { level: 63, class: 'buttonroom', x: 32, y: 64 } }, side: 'level_63__r0c1',
        });
        const rule = { rule: 'Or', children: [{ rule: 'Has', args: { item_name: NAME } }, SPEAR] };
        expect(out.exitGates).toEqual(GATES.map((g) => ({ ...g, kind: 'cross-room-press', rule })));
        // no in-room arm → the event alone
        expect(deriveButtonEvents([button()], bctx({ inRoom: () => null })).exitGates.map((g) => g.rule))
            .toEqual([{ rule: 'Has', args: { item_name: NAME } }, { rule: 'Has', args: { item_name: NAME } }]);
    });

    // ⛓ rules-pole-credits: the pole's own room sets the same flag.
    it('ctx.credits: each place the pole is struck from is a CREDIT of the button\'s event, at its own rule and deed; the event\'s own place is none', () => {
        const action = { verb: 'lit by a Spear thrust', item: 'hasSpear' };
        const at = (side, more) => ({ region_id: 'level_62', side, reach: SPEAR, action, ...more });
        const run = (places) => deriveButtonEvents([button()], bctx({ credits: () => places }));
        const out = run([at('level_62__a', { sub_region: 'a' }), at('level_62__a', { sub_region: 'a' }), at('level_63__r0c1')]);
        expect(out.events.map((e) => e.name)).toEqual([NAME]);
        expect(out.credits).toEqual([{
            region_id: 'level_62', sub_region: 'a', name: `${NAME} (from level_62__a)`, item: NAME, access_rule: SPEAR,
            fields: { ...out.events[0].fields, side: 'level_62__a', across: [], action, credit_of: NAME },
        }]);
        expect(run([]).credits).toEqual([]);
        expect(deriveButtonEvents([button()], bctx()).credits).toEqual([]);
        // the gates are the event's, credit or not
        expect(out.exitGates).toEqual(run([]).exitGates);
    });

    it('a pole that kills nothing (or no ctx.kills at all) stays skipped as cosmetic; a SET that would light it is refused', () => {
        for (const kills of [() => null, () => ({ bodies: [], why: '' }), undefined]) {
            const out = deriveButtonEvents([button()], bctx({ kills }));
            expect(out.events).toEqual([]);
            expect(out.skipped[0]).toMatch(/lightpole@120,200: solid in neither state \(response 'cosmetic'\)/);
        }
        expect(() => deriveButtonEvents([button({ write: { level: 62, tag: 0, value: true } })], bctx()))
            .toThrow(/the press SETS the flag that opens it/);
        // the rules already price the bodies (not open) → skipped, never doubled
        expect(deriveButtonEvents([button()], bctx({ pricedByButton: () => ({ free: false, why: 'gated' }) })).skipped[0])
            .toMatch(/do not price it free/);
    });

    it('poleLightReaches is levelRun.darkTrapsNow\'s band: MIN within radiusMin reaches (the bob sweeps it), else not', () => {
        const D = DARKTRAP_LIGHT_DEATH;
        // L62: light (128, 198..202), body centre (120, 216) → 15.6–19.4 px: reached
        const [l62] = poleLightReaches({ x: 120, y: 200 }, [{ id: 'a', cx: 120, cy: 216 }], D);
        expect(l62.min).toBeCloseTo(Math.hypot(8, 14), 6);
        expect(l62.max).toBeCloseTo(Math.hypot(8, 18), 6);
        // L101's pole@144,64 and darktrap@160,80 (centre 168,88): 27.2–30.5 px — straddles 28 with the bob, and the
        // MIN decides (the first tick inside starts the death)
        const [l101] = poleLightReaches({ x: 144, y: 64 }, [{ id: 'b', cx: 168, cy: 88 }], D);
        expect(l101.min).toBeCloseTo(Math.hypot(16, 22), 6);
        expect(l101.min).toBeLessThan(D.pole.radiusMin);
        expect(l101.max).toBeGreaterThan(D.pole.radiusMin);
        // L63 @80,64 (centre 88,72) from pole@64,88: 21.3–24.1 px
        expect(poleLightReaches({ x: 64, y: 88 }, [{ id: 'e', cx: 88, cy: 72 }], D)[0].max).toBeCloseTo(Math.hypot(16, 18), 6);
        // a body inside the bob's span: the min is the horizontal distance
        expect(poleLightReaches({ x: 0, y: 100 }, [{ id: 'c', cx: 28, cy: 101 }], D)[0].min).toBe(20);
        expect(poleLightReaches({ x: 0, y: 100 }, [{ id: 'd', cx: 40, cy: 130 }], D)).toEqual([]);
    });

    it('poleKillsOf over the map: the two Dungeon 6 poles and what they kill; an inverted pole or a non-pole kills nothing', () => {
        const ids = (n, t) => poleKillsOf(levelOf(n), t, MODEL)?.map((k) => k.id) ?? null;
        expect(ids(62, { x: 120, y: 200 })).toEqual(['darktrap@112,208']);
        expect(ids(63, { x: 64, y: 88 })).toEqual(['darktrap@64,96', 'darktrap@80,64']);
        const k = poleKillsOf(levelOf(62), { x: 120, y: 200 }, MODEL)[0];
        expect(k.rect).toEqual({ x: 112, y: 208, right: 128, bottom: 224, w: 16, h: 16 });
        expect(ids(62, { x: 112, y: 208 })).toBeNull();
        const L = levelOf(62);
        const inverted = { ...L, entities: L.entities.map((e) => (e.type === 'lightpole' ? { ...e, attrs: { ...e.attrs, invert: '1' } } : e)) };
        expect(poleKillsOf(inverted, { x: 120, y: 200 }, MODEL)).toBeNull();
        expect(POLE_LIGHT_ARM.item).toBe('hasSpear');
    });
});

describe('rope cuts as events (ropesOf / ropePeerEffect / deriveRopeEvents / ropeLaneCharges) — RULES rope-events', () => {
    const MAP = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
    const DELIVERED = patchedMapDocument(MAP);
    const levelOf = (doc, n) => doc.levels.find((l) => l.level === n);
    const ctxOf = (doc) => ({
        level: (n) => levelOf(doc, n),
        place: (row) => ({ region_id: `level_${row.level}`, side: `level_${row.level}` }),
        rule: () => ({ rule: 'Has', args: { item_name: 'Progressive Sword' } }),
    });

    it('the vanilla map holds three ropes, each with its tset group', () => {
        expect(ropesOf(MAP).map((r) => [r.level, `rope@${r.x},${r.y}`, r.tag, r.tset, r.peers.map((p) => `${p.type}@${p.x},${p.y}`)])).toEqual([
            [16, 'rope@32,16', 0, 0, ['arrowtrap@96,32', 'arrowtrap@112,32', 'arrowtrap@128,32']],
            [28, 'rope@160,64', 0, 1, ['fallrock@112,240']],
            [39, 'rope@96,384', 9, 6, ['fallrock@144,624', 'pulser@64,96']],
        ]);
    });

    it('a peer\'s effect: shoot=1 SILENCES, shoot=0 ARMS, a rock on a button HOLDS, a rock on a door CLOSES, a pulser ARMS', () => {
        const effect = (n, type, x, y) => ropePeerEffect({ ...levelOf(MAP, n).entities.find((e) => e.type === type && e.x === x && e.y === y) }, levelOf(MAP, n)).effect;
        expect(effect(16, 'arrowtrap', 112, 32)).toBe('silences');
        expect(effect(4, 'arrowtrap', 48, 16)).toBe('arms');
        expect(effect(28, 'fallrock', 112, 240)).toBe('holds');
        expect(effect(39, 'fallrock', 144, 624)).toBe('closes');
        expect(effect(39, 'pulser', 64, 96)).toBe('arms');
        expect(ropePeerEffect({ type: 'torch', x: 0, y: 0, attrs: {} }, levelOf(MAP, 16)).effect).toBe('unknown');
    });

    it('L16 and L28 are minted, one event each keyed on the ROPE\'s own tag; L39 is refused by name', () => {
        const { events, refused } = deriveRopeEvents(ropesOf(MAP), ctxOf(MAP));
        expect(events.map((e) => [e.fields.event_id, e.name])).toEqual([
            ['flag:L16:0', 'L16 flag 0: rope@32,16 cleared'],
            ['flag:L28:0', 'L28 flag 0: rope@160,64 cleared'],
        ]);
        expect(events[0]).toMatchObject({ region_id: 'level_16', fields: { event_kind: OBSTACLE_EVENT_KIND, across: [],
            obstacle: { level: 16, tag: 0, class: 'rope', x: 32, y: 16 }, action: { verb: 'cut', item: null } } });
        expect(events[1].fields.action.opens).toEqual([{ class: 'fallrock', x: 112, y: 240, effect: 'holds' }]);
        // VANILLA: the rock lands on the L38 teleporter AND the pulser arms — both named
        expect(refused).toHaveLength(1);
        expect(refused[0]).toMatch(/^L39 rope@96,384 \{39,9\}: fallrock@144,624 closes .*teleporter@144,624.*; pulser@64,96 arms/);
        // DELIVERED (`l39-fallrock-removed`): the pulser alone
        const delivered = deriveRopeEvents(ropesOf(DELIVERED), ctxOf(DELIVERED));
        expect(delivered.events.map((e) => e.fields.event_id)).toEqual(['flag:L16:0', 'flag:L28:0']);
        expect(delivered.refused).toEqual([expect.stringMatching(/^L39 rope@96,384 \{39,9\}: pulser@64,96 arms \(/)]);
    });

    it('the CONTROL: a rope with no tag, or with no peer, is refused; the event condition names the event', () => {
        expect(ropeVerdict({ level: 1, x: 0, y: 0, tag: -1, tset: 0, peers: [] }, { entities: [] }).refuse).toMatch(/no persistence tag/);
        expect(ropeVerdict({ level: 1, x: 0, y: 0, tag: 3, tset: 0, peers: [] }, { entities: [] }).refuse).toMatch(/no other entity/);
        expect(ropeEventCondition({ level: 16, tag: 0, x: 32, y: 16 })).toEqual({ event: ropeEventName({ level: 16, tag: 0, x: 32, y: 16 }) });
    });

    // a hand-built room: '#' wall, '.' floor, 'R' a gated rock; the lane is column 2 from row 0.
    const grid = (rows) => ({
        width: rows[0].length, height: rows.length,
        cells: rows.join('').split('').map((ch) => ({ kind: ch === '#' ? 'wall' : ch === 'R' ? 'gated' : 'open' })),
    });
    const LANE = [{ x0: 34, x1: 46, fromY: 0 }];
    const C = { event: 'E' };

    it('the lane runs down its column through a breakable rock to the first wall; a door in it stays open', () => {
        const g = grid(['#...#', '#...#', '#.R.#', '#...#', '##.##', '#####']);
        expect(ropeLaneCharges(g, LANE, C, new Set(), 16).map((c) => `${c.tile}${c.open ? ' open' : ''}`))
            .toEqual(['2,0', '2,1', '2,2', '2,3', '2,4']);
        // a door at the lane's foot, walled round: kept open (its own pocket)
        expect(ropeLaneCharges(g, LANE, C, new Set(['2,4']), 16).filter((c) => c.open).map((c) => String(c.tile))).toEqual(['2,4']);
    });

    it('…but a door in the lane with a neighbour OUTSIDE it is refused by name (the pocket would leak)', () => {
        const g = grid(['#...#', '#...#', '#.R.#', '#...#', '##.##', '#####']);
        expect(() => ropeLaneCharges(g, LANE, C, new Set(['2,1']), 16)).toThrow(/the door \[2,1\] stands in a lane, but its neighbour \[3,1\]/);
    });
});

describe('a pole only its own room\'s Spear lights (deriveInRoomPoleEvents / poleThrustStances / inRoomPolesOf) — RULES l63-darktrap', () => {
    const MAP = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
    const levelOf = (n) => MAP.levels.find((l) => l.level === n);
    const SPEAR = { rule: 'Has', args: { item_name: 'Ghost Spear' } };

    it('inRoomPolesOf: every tagged pole no cross-room press writes — the two Dungeon 6 presses\' poles are left out', () => {
        const poles = inRoomPolesOf(MAP).map((p) => `L${p.level}@${p.x},${p.y}#${p.tag}`);
        expect(poles).toEqual(expect.arrayContaining(['L63@48,272#6', 'L63@112,272#7', 'L65@128,168#0', 'L101@144,64#0']));
        expect(poles).not.toContain('L62@120,200#0');
        expect(poles).not.toContain('L63@64,88#1');
    });

    it('poleThrustStances: L63\'s pole@112,272 is reached from the trap\'s NORTH side only (the probe), never from the trap\'s own tile', () => {
        const L = levelOf(63);
        const pole = buildLevelWorld(L).pressResponders.find((r) => r.as3 === 'LightPole' && r.x === 112 && r.y === 272);
        // every tile walkable, so the geometry alone decides
        const trap = { x: 128, y: 272, w: 16, h: 16, right: 144, bottom: 288 };
        const st = poleThrustStances(pole.rect, { width: L.width, height: L.height, tile: 16, walkable: () => true,
            avoid: [trap], spearHitRect, pressRectTouches, rectsOverlap });
        const tiles = st.map((x) => x.tile.join(','));
        expect(tiles).toContain('8,16');
        expect(tiles).not.toContain('8,18');
        expect(tiles).not.toContain('8,17');
        // [8,16] thrusts WEST (direction 2), as the probe's north-thrust-leave did
        expect(st.find((x) => x.tile.join(',') === '8,16').dirs).toContain(2);
    });

    it('ONE event in the pole\'s flag where the cut places it; Has(event) on a door with no stance, Or(event, arm) on one with', () => {
        const pole = { level: 63, type: 'lightpole', x: 112, y: 272, tag: 7 };
        const NAME = 'L63 flag 7: lightpole@112,272 cleared';
        const cut = () => ({
            place: { region_id: 'level_63', sub_region: 'r6c9', side: 'level_63__r6c9' }, reach: SPEAR,
            gates: [{ region_id: 'level_65', exit_id: 'out_teleporter_128_0', arm: false },
                { region_id: 'level_63', exit_id: 'out_teleporter_128_304', arm: true }],
        });
        const ctx = { kills: () => ({ bodies: ['darktrap@128,272'], why: 'lit' }), cut, arm: SPEAR,
            action: { verb: POLE_LIGHT_ARM.verb, item: POLE_LIGHT_ARM.item } };
        const out = deriveInRoomPoleEvents([pole], ctx);
        expect(out.events.map((e) => [e.name, e.region_id, e.sub_region, e.access_rule])).toEqual([[NAME, 'level_63', 'r6c9', SPEAR]]);
        expect(out.events[0].fields).toEqual({ event_id: 'flag:L63:7', event_kind: OBSTACLE_EVENT_KIND,
            obstacle: { level: 63, tag: 7, class: 'lightpole', x: 112, y: 272 },
            action: { verb: 'lit by a Spear thrust', item: 'hasSpear' }, side: 'level_63__r6c9', across: [] });
        const has = { rule: 'Has', args: { item_name: NAME } };
        expect(out.exitGates).toEqual([
            { region_id: 'level_63', exit_id: 'out_teleporter_128_304', kind: 'in-room-pole', rule: { rule: 'Or', children: [has, SPEAR] } },
            { region_id: 'level_65', exit_id: 'out_teleporter_128_0', kind: 'in-room-pole', rule: has },
        ]);
        expect(IN_ROOM_POLE_GATE_KIND).toBe('in-room-pole');
        // a pole that kills nothing is skipped by name; a flag already minted is refused
        expect(deriveInRoomPoleEvents([pole], { ...ctx, kills: () => null }).skipped[0]).toMatch(/kills no body/);
        expect(() => deriveInRoomPoleEvents([pole], { ...ctx, existing: [{ fields: { event_id: 'flag:L63:7' } }] }))
            .toThrow(/already another event/);
    });

    // ⛓ rules-near-side-fixes: the cut's CREDITS (a second place to earn the flag) and the doors it FREED
    it('a cut\'s credits become CREDIT rows of the same item and flag; its freed doors carry no gate; its unlanded ones are listed', () => {
        const pole = { level: 101, type: 'lightpole', x: 144, y: 64, tag: 0 };
        const NAME = 'L101 flag 0: lightpole@144,64 cleared';
        const cut = () => ({
            place: { region_id: 'level_101', sub_region: 'r4c2', side: 'level_101__r4c2' }, reach: SPEAR, gates: [],
            freed: [{ region_id: 'level_101', exit_id: 'out_stairsup_144_96', why: 'w' }],
            unlanded: [{ region_id: 'level_102', exit_id: 'out_x', why: 'u' }],
            credits: [{ region_id: 'level_101', sub_region: 'r4c9', side: 'level_101__r4c9' }],
        });
        const out = deriveInRoomPoleEvents([pole], { kills: () => ({ bodies: ['darktrap@160,80'], why: 'lit' }), cut, arm: SPEAR,
            action: { verb: POLE_LIGHT_ARM.verb, item: POLE_LIGHT_ARM.item } });
        expect(out.exitGates).toEqual([]);
        expect(out.freed).toEqual([{ region_id: 'level_101', exit_id: 'out_stairsup_144_96', why: 'w', event: NAME }]);
        expect(out.unlanded).toEqual([{ region_id: 'level_102', exit_id: 'out_x', why: 'u', event: NAME }]);
        expect(out.credits).toEqual([eventCreditAt(out.events[0], cut().credits[0], SPEAR)]);
        expect(out.credits[0]).toEqual({
            region_id: 'level_101', sub_region: 'r4c9', name: `${NAME} (from level_101__r4c9)`, item: NAME, access_rule: SPEAR,
            fields: { ...out.events[0].fields, side: 'level_101__r4c9', across: [], credit_of: NAME },
        });
    });

    it('deriveButtonEvents: a gate marked arm: false costs the event alone (the cross-room presses\' doors keep the Or)', () => {
        const presser = { level: 63, x: 32, y: 64, t: 0, tag: 0, flip: true, room: 62 };
        const target = { level: 62, type: 'lightpole', x: 120, y: 200, tset: -1, tag: 0 };
        const out = deriveButtonEvents([{ presser, write: { level: 62, tag: 0, value: false }, targets: [target] }], {
            effect: () => ({ effect: null, why: 'light' }), kills: () => ({ bodies: ['darktrap@112,208'], why: 'lit' }),
            inRoom: () => SPEAR, pricedByButton: () => ({ free: true, why: '' }),
            place: () => ({ region_id: 'level_63', sub_region: 'r0c1', side: 'level_63__r0c1' }), reach: () => null,
            gates: () => [{ region_id: 'a', exit_id: 'out_x', arm: false }, { region_id: 'b', exit_id: 'out_y', arm: true }],
        });
        const has = { rule: 'Has', args: { item_name: 'L62 flag 0: lightpole@120,200 cleared' } };
        expect(out.exitGates).toEqual([{ region_id: 'a', exit_id: 'out_x', kind: BUTTON_GATE_KIND, rule: has },
            { region_id: 'b', exit_id: 'out_y', kind: BUTTON_GATE_KIND, rule: { rule: 'Or', children: [has, SPEAR] } }]);
        expect(BUTTON_GATE_KIND).toBe('cross-room-press');
    });
});
