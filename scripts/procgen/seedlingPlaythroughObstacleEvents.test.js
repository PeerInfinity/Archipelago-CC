/**
 * ⛓ RULES obstacle-events — the playthrough's saved-obstacle EVENTS, end to end: the census the generator
 * runs over the delivered set agrees with the fidelity fixture (but the rock the delivery moved); the committed rules carry exactly the
 * events and gates a fresh derivation gives; the L0↔L1 binding is charged its rock; and the seed-1 export
 * (world_generator → Generate.py) carries every event field back.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import {
    buildPlaythroughAtlas, playthroughEncounterLocks, playthroughButtonEvents, playthroughInRoomPoleEvents, playthroughLockEvents, playthroughObstacleEvents, playthroughRopeEvents, playthroughTalkEvents, pocketDoorsCharged, doorwaysBesideLanding,
    withEventGates, creditedRockEvents,
} from './make-seedling-playthrough-rules.mjs';
import { PATCH_L0_ROCK_WEST } from '../../frontend/modules/seedlingDemo/seedlingSetPatches.js';
import { crossRoomButtonsOf, crossRoomPolesOf, inRoomPolesOf } from '../../frontend/modules/flashPanel/seedlingObstacleEvents.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const RULES = read('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
const EXPORT = read('frontend/presets/seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744_rules.json');
// ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): fidelity's census is of the raw map. The delivered set moves one of its
//   solids off the landing (L0's east rock), so that solid's row and edge are left out here, read off the patch itself.
const RAW_CENSUS = read('frontend/modules/seedlingDemo/fixtures/arrival-solid-edges.json');
const MOVED_SOLID = { level: PATCH_L0_ROCK_WEST.level, id: `${PATCH_L0_ROCK_WEST.match.type}@${PATCH_L0_ROCK_WEST.match.x},${PATCH_L0_ROCK_WEST.match.y}` };
const stays = (r) => !(r.flag.level === MOVED_SOLID.level && r.solid === MOVED_SOLID.id);
const FIXTURE = { rows: RAW_CENSUS.rows.filter(stays), edges: RAW_CENSUS.edges.filter(stays) };
const FIELDS = ['event_id', 'event_kind', 'obstacle', 'action', 'side', 'across'];

const eventsOf = (rules) => Object.entries(rules.regions['1']).flatMap(([region, r]) => r.locations
    .filter((l) => l.event_kind !== undefined).map((l) => ({ region, ...l })));
const levelOf = (region) => Number(/^level_(\d+)/.exec(region)?.[1]);
/** every exit whose rule asks for an event item, as `L<from>->L<to>` with the items it asks */
const gatesOf = (rules, names) => Object.entries(rules.regions['1']).flatMap(([from, r]) => r.exits.flatMap((e) => {
    const asked = JSON.stringify(e.access_rule).match(/"L\d+ flag \d+: [^"]+ cleared"/g) ?? [];
    const items = asked.map((s) => JSON.parse(s)).filter((n) => names.has(n)).sort();
    return items.length ? [{ edge: `L${levelOf(from)}->L${levelOf(e.connected_region)}`, from, to: e.connected_region, items }] : [];
}));

let atlas;
let derived;
let locks;
let buttons;
let talks;
let ropes;
let poles;
beforeAll(() => {
    atlas = buildPlaythroughAtlas();
    derived = playthroughObstacleEvents(atlas);
    // ⛓ RULES lock-events: the latching bosslocks' events ride beside the obstacle events
    locks = playthroughLockEvents(atlas, { existing: derived.events });
    // ⛓ RULES l38-button-event: and the cross-room button presses
    buttons = playthroughButtonEvents(atlas, { existing: [...derived.events, ...locks.events] });
    // ⛓ RULES l63-darktrap: and the poles only their own room's Spear lights
    poles = playthroughInRoomPoleEvents(atlas, { existing: [...derived.events, ...locks.events, ...buttons.events] });
    // ⛓ RULES watcher-event: and the cross-room prerequisites (the Watcher's talk)
    talks = playthroughTalkEvents(atlas, { existing: [...derived.events, ...locks.events, ...buttons.events, ...poles.events] });
    // ⛓ RULES rope-events: and the rope cuts
    ropes = playthroughRopeEvents(atlas);
}, 180_000);

describe('the playthrough\'s obstacle events', () => {
    it('the generator\'s census (the delivered set) is the fidelity fixture\'s, row for row, but the rock the delivery moved', () => {
        const key = (r) => `${r.landing.from}|${r.landing.door}|${r.solid}|${r.flag.level}:${r.flag.tag}`;
        expect([RAW_CENSUS.rows.length - FIXTURE.rows.length, RAW_CENSUS.edges.length - FIXTURE.edges.length]).toEqual([1, 1]);
        const fromRules = derived.events.map((e) => e.fields.event_id).sort();
        expect(fromRules).toEqual([...new Set(FIXTURE.rows.map((r) => `flag:L${r.flag.level}:${r.flag.tag}`))].sort());
        expect(derived.exitGates.length).toBe(new Set(FIXTURE.rows.map(key).map((k) => k.split('|').slice(0, 2).join('|'))).size);
    });

    it('the committed rules carry exactly the fresh derivation\'s events, each an AP event in the open side', () => {
        const committed = eventsOf(RULES);
        // ⛓ rules-near-side-fixes: an event's CREDITS (a second place to earn it) ride with it, holding ITS item.
        const all = [...withEventGates([...derived.events, ...locks.events, ...locks.credits, ...buttons.events, ...buttons.credits,
            ...poles.events, ...poles.credits],
            talks.eventGates), ...talks.events, ...ropes.events];
        expect(committed.map((e) => e.name).sort()).toEqual(all.map((e) => e.name).sort());
        for (const ev of all) {
            const c = committed.find((x) => x.name === ev.name);
            expect(c.region, ev.name).toBe(ev.fields.side);
            for (const f of FIELDS) expect(c[f], `${ev.name} ${f}`).toEqual(ev.fields[f]);
            const item = ev.item ?? ev.name;
            expect(c).toMatchObject({ id: null, locked: true, event: true, item: { name: item, type: 'Event' } });
            expect(RULES.items['1'][item]).toMatchObject({ id: null, event: true, groups: ['Event'] });
            expect(c.access_rule).toEqual(ev.access_rule ?? { rule: 'True_' });
        }
    });

    // ⛓ RULES rope-events — one event per MINTED rope, in the sub-region its own tile borders, at the cut's price;
    // L39's rope is refused by name (in the delivered set its group is the Pulser alone: `l39-fallrock-removed`).
    it('the rope cuts: L16 (silences three arrow traps) and L28 (drops the rock that holds the button); L39 refused', () => {
        expect(ropes.events.map((e) => [e.fields.event_id, e.name, e.fields.side])).toEqual([
            ['flag:L16:0', 'L16 flag 0: rope@32,16 cleared', 'level_16__r1c1'],
            ['flag:L28:0', 'L28 flag 0: rope@160,64 cleared', 'level_28__r0c6'],
        ]);
        expect(ropes.events[0].fields.action.opens.map((o) => `${o.class}@${o.x},${o.y} ${o.effect}`))
            .toEqual(['arrowtrap@96,32 silences', 'arrowtrap@112,32 silences', 'arrowtrap@128,32 silences']);
        expect(ropes.events[1].fields.action.opens).toEqual([{ class: 'fallrock', x: 112, y: 240, effect: 'holds' }]);
        const cut = { rule: 'Or', children: ['Progressive Sword', 'Ghost Spear', 'Fire'].map((n) => ({ rule: 'Has', args: { item_name: n } })) };
        expect(ropes.events[0].access_rule).toEqual(cut);
        // ⛓ rules-l88-drill (⚖ the maintainer 2027-01-01): L28's rope hangs where the drill sees the player, so the cut costs a weapon too: Fire alone is not enough.
        expect(ropes.events[1].access_rule).toEqual({ rule: 'And', children: [cut, { rule: 'Or', children: [...['Progressive Sword', 'Ghost Spear', 'Wand'].map((n) => ({ rule: 'Has', args: { item_name: n } })),
            { rule: 'Has', args: { item_name: 'Progressive Shield', count: 2 } }] }] });
        expect(ropes.refused).toHaveLength(1);
        expect(ropes.refused[0]).toMatch(/^L39 rope@96,384 \{39,9\}: pulser@64,96 arms/);
    });

    it('the L16 lanes gate west <-> east on the cut; L17\'s stairs land in the west part, outside them', () => {
        const regions = RULES.regions['1'];
        const has = { rule: 'Has', args: { item_name: 'L16 flag 0: rope@32,16 cleared' } };
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): the stairs stand outside the lane, so they are free both ways
        // and no landing carries a gate.
        expect(regions.level_17.exits.find((x) => x.connected_region === 'level_16__r1c1').access_rule).toEqual({ rule: 'True_' });
        expect(regions.level_16__r1c1.exits.find((x) => x.connected_region === 'level_17').access_rule).toEqual({ rule: 'True_' });
        expect(Object.keys(regions).filter((r) => r.startsWith('level_16')).sort()).toEqual(['level_16__r1c1', 'level_16__r1c9', 'level_16__r4c21']);
        expect(ropes.exitGates).toEqual([]);
        // the pairing is the game's return-spawn table, read off the landing: one door for a stairs landing, and the
        // gate rows of L16 name no other door (its falls into L17 stand outside the lane and are nobody's partner)
        expect(doorwaysBesideLanding({ from: 17, door: 'stairsup@32,48', level: 16 }))
            .toEqual([{ region_id: 'level_16', exit_id: 'out_stairsdown_128_112' }]);
        expect(doorwaysBesideLanding({ from: 15, door: 'stairsdown@144,16', level: 16 }))
            .toEqual([{ region_id: 'level_16', exit_id: 'out_stairsup_16_64' }]);
        for (const x of regions.level_16__r1c9.exits.filter((e) => e.connected_region === 'level_17')) {
            expect(x.access_rule, x.name).toEqual({ rule: 'True_' });
        }
        expect(regions.level_16__r1c1.exits.find((x) => x.connected_region === 'level_16__r1c9').access_rule).toEqual(has);
        expect(regions.level_16__r1c9.exits.find((x) => x.connected_region === 'level_16__r1c1').access_rule).toEqual(has);
        // the control: the L15 arrival's own side is not charged
        expect(regions.level_16__r1c1.exits.find((x) => x.connected_region === 'level_15__r1c9').access_rule).toEqual({ rule: 'True_' });
    });

    it('every census landing edge is gated (stacked: both events; moot edges too), and nothing else is', () => {
        const names = new Set(derived.events.map((e) => e.name));
        // ⛓ RULES sided-openers: a LOCK RETURN that reuses an obstacle event (L71's shield lock, a landing inside
        // it AND a one-sided latch) asks that event too; those rows are the next test's, not a landing edge.
        const lockReturns = new Set(locks.internalExitRules.map((r) => `${r.region_id}__${r.from}->${r.region_id}__${r.to}`));
        // ⛓ tile-fire-breaks-rocks §4: a rock's swing-only side inside its own level also opens on the rock's own minted
        // event (`creditedRockEvents`: L0's in-rock landings' rocks); those internal rows are §4's, not a landing edge.
        const credited = new Set(creditedRockEvents());
        const rockCredit = (g) => levelOf(g.from) === levelOf(g.to) && g.items.every((i) => credited.has(i));
        const gates = gatesOf(RULES, names).filter((g) => !lockReturns.has(`${g.from}->${g.to}`) && !rockCredit(g));
        const want = FIXTURE.edges.reduce((m, e) => {
            const k = `L${e.edge.from}->L${e.edge.to}|${e.edge.door}`;
            const name = derived.events.find((ev) => ev.fields.event_id === `flag:L${e.flag.level}:${e.flag.tag}`).name;
            m.set(k, [...(m.get(k) ?? []), name].sort());
            return m;
        }, new Map());
        expect(gates.map((g) => `${g.edge} ${g.items.join(' + ')}`).sort())
            .toEqual([...want].map(([k, items]) => `${k.split('|')[0]} ${items.join(' + ')}`).sort());
        expect(gates.find((g) => g.edge === 'L83->L12').items).toHaveLength(2);
        expect(gates.filter((g) => g.edge === 'L1->L0' || g.edge === 'L115->L113')).toHaveLength(3);
    });

    it('rules lock-events: exactly the derived returns ask a lock event, inside the lock\'s own level; only L71\'s shield lock reuses an obstacle event', () => {
        // ⛓ RULES sided-openers: L71's `shieldlock@288,256` is BOTH a landing inside a solid (its obstacle event)
        // and a one-sided latching lock (ShieldLock.as:32 west probe), so its return reuses that one event.
        expect(locks.reused).toEqual(['flag:L71:2']);
        const names = new Set([...locks.events.map((e) => e.name),
            ...derived.events.filter((e) => locks.reused.includes(e.fields.event_id)).map((e) => e.name)]);
        expect(locks.events.length).toBeGreaterThan(0);
        const all = gatesOf(RULES, names);
        // the reused obstacle event keeps gating its landing edge (another level): only its rows may leave the level
        const reusedNames = new Set(derived.events.filter((e) => locks.reused.includes(e.fields.event_id)).map((e) => e.name));
        const outside = all.filter((g) => levelOf(g.from) !== levelOf(g.to));
        for (const g of outside) expect(g.items.every((n) => reusedNames.has(n)), `${g.from}->${g.to}`).toBe(true);
        const gates = all.filter((g) => levelOf(g.from) === levelOf(g.to));
        const apName = (r, sub) => `${r}__${sub}`;
        expect(gates.map((g) => `${g.from}->${g.to}`).sort())
            .toEqual(locks.internalExitRules.map((r) => `${apName(r.region_id, r.from)}->${apName(r.region_id, r.to)}`).sort());
        expect(JSON.stringify(RULES)).not.toContain('CanReachRegion');
    });

    it('rules l38-button-event: the L38 press is ONE event in L39\'s flag at the button, gating exactly the plug\'s two crossings', () => {
        // (+ RULES darktrap-events' two pole presses, the next row)
        // ⛓ RULES l20-button-latch: + L20's IN-ROOM latch press (its own row, below)
        // ⛓ tile-lay-l40-latches: + L40's three in-room presses (zero-gate: no crossing passes through their wand locks)
        expect(buttons.events.map((e) => e.fields.event_id)).toEqual(['flag:L20:4', 'flag:L39:8', 'flag:L40:1', 'flag:L40:7', 'flag:L40:12', 'flag:L62:0', 'flag:L63:1']);
        expect(buttons.reused).toEqual([]);
        const e = buttons.events.find((x) => x.fields.event_id === 'flag:L39:8');
        // ⛓ rules-l39: L38 is ONE region now (its static pulser's empty pocket r12c5 is gone), and the plug's L39
        // side is the corridor r25c9 (the rope's run, solid until cut, splits it from the room r2c11)
        // ⛓ rules-ap-chest-solid: and L38 is two sub-regions again — its chest (9,7) opens only from below, so the upper half
        // r0c9 (L39's door, this button) is entered from r8c9 through the opened chest and never the other way
        expect(e.fields.side).toBe('level_38__r0c9');
        expect(e.fields.obstacle).toEqual({ level: 39, tag: 8, class: 'wandlock', x: 144, y: 592 });
        expect(e.fields.action.presser).toEqual({ level: 38, class: 'buttonroom', x: 32, y: 48 });
        expect(e.fields.across).toEqual([]);
        const gates = gatesOf(RULES, new Set([e.name]));
        expect(gates.map((g) => `${g.from}->${g.to}`).sort()).toEqual(['level_38__r0c9->level_39__r25c9', 'level_39__r25c9->level_38__r0c9']);
        // the fresh derivation gates exactly the departures the committed rules ask it on
        expect(buttons.exitGates.filter((g) => JSON.stringify(g.rule).includes(e.name)).map((g) => `${g.region_id}/${g.exit_id}`))
            .toEqual(['level_38/out_teleporter_144_0', 'level_39/out_teleporter_144_624']);
        // a solid target has no in-room arm: the event alone (darktrap-events' Or is the pole's)
        expect(buttons.exitGates.filter((g) => JSON.stringify(g.rule).includes(e.name)).map((g) => g.rule))
            .toEqual([{ rule: 'Has', args: { item_name: e.name } }, { rule: 'Has', args: { item_name: e.name } }]);
        // the lock's own region is NOT split by the event: the atlas carries no event and no gate. (⛓ rules-l39:
        // the room's chain north to r0c9 is a lock RUN held by fire blocks, priced Fire — the block paths, not this event)
        expect(RULES.regions['1'].level_39__r2c11.exits.find((x) => x.connected_region === 'level_39__r0c9').access_rule)
            .toEqual({ rule: 'Has', args: { item_name: 'Fire' } });
        // ⚖ rules l37-fallrock-patch: the delivered set drops L37's fallrock, so the L38 arrival button's write
        // reaches NO target on the playthrough's map (it was `-> {37,4} fallrock@288,32`, an arm).
        // ⛓ RULES darktrap-events: L61's and L63's presses are no longer skipped as cosmetic (next row).
        // ⛓ RULES l20-button-latch: + the in-room latches that gate nothing — L38's and L107's publish to a non-Lock (a
        // pulser, a cover). ⛓ tile-lay-l40-latches: L40's wand locks (the overlay rules them open: no crossing passes
        // through them) are no longer skipped — their presses MINT, with no gate (next row).
        expect(buttons.skipped.map((x) => x.split(':')[0]).sort()).toEqual([
            'L107 buttonroom@288,176 -> {107,1} pulser@80,32', 'L38 buttonroom@144,128 -> {38,0} cover@208,224',
            'L38 buttonroom@144,288 -> {37,4}', 'L38 buttonroom@208,224 -> {38,3} pulser@80,224',
        ]);
    });

    it('rules l20-button-latch: L20\'s in-room press is ONE event in the BUTTON\'s flag at the button; its lock\'s two internal crossings cost it', () => {
        const e = buttons.events.find((x) => x.fields.event_id === 'flag:L20:4');
        expect(e).toMatchObject({ region_id: 'level_20', sub_region: 'r1c12', name: 'L20 flag 4: lock@32,80 cleared', access_rule: null });
        expect(e.fields).toMatchObject({ side: 'level_20__r1c12', across: [], obstacle: { level: 20, tag: 4, class: 'lock', x: 32, y: 80 },
            action: { verb: 'press', item: null, presser: { level: 20, class: 'buttonroom', x: 192, y: 16 } } });
        const has = { rule: 'Has', args: { item_name: e.name } };
        // ⛓ tile-rules-automation-r-a4: NO event-layer gate any more. The overlay prices lock@32,80 as exactly its press
        // (`IN_ROOM_PRESS_LOCK`, by rule since R-A5), so the grid already charges both crossings with the event, and a second gate would
        // only spell And(e, e) (`crossingPaysPress`; its rows are in seedlingInRoomPressGate.test.js). The rules still name
        // the event on both directions, below.
        expect(buttons.internalExitGates).toEqual([]);
        expect(has.args.item_name).toBe('L20 flag 4: lock@32,80 cleared');
        expect(gatesOf(RULES, new Set([e.name])).map((g) => `${g.from}->${g.to}`).sort())
            .toEqual(['level_20__r1c4->level_20__r3c1', 'level_20__r3c1->level_20__r1c4']);
    });

    it('rules darktrap-events: the L61/L63 presses light L63\'s/L62\'s poles — events in the POLE\'s flag at the button, gating exactly the darktrap pockets\' doors on Or(event, Ghost Spear)', () => {
        const ev = Object.fromEntries(buttons.events.map((x) => [x.fields.event_id, x]));
        expect(ev['flag:L62:0'].fields).toMatchObject({ side: 'level_63__r0c1', across: [],
            obstacle: { level: 62, tag: 0, class: 'lightpole', x: 120, y: 200 },
            action: { verb: 'press', item: null, presser: { level: 63, class: 'buttonroom', x: 32, y: 64 } } });
        expect(ev['flag:L63:1'].fields).toMatchObject({ side: 'level_61__r0c10', across: [],
            obstacle: { level: 63, tag: 1, class: 'lightpole', x: 64, y: 88 },
            action: { verb: 'press', item: null, presser: { level: 61, class: 'buttonroom', x: 176, y: 40 } } });
        const orOf = (name) => ({ rule: 'Or', children: [{ rule: 'Has', args: { item_name: name } },
            { rule: 'Has', args: { item_name: 'Ghost Spear' } }] });
        // the fresh derivation: the L62 TOP pocket (L64's landing + the teleporter back) and L63's COLUMN 4 (L62's
        // second landing + the teleporter back) — the bottom of L62 and L63's left column stay ungated
        const fresh = (x) => buttons.exitGates.filter((g) => JSON.stringify(g.rule) === JSON.stringify(orOf(x.name)))
            .map((g) => `${g.region_id}/${g.exit_id}`);
        expect(fresh(ev['flag:L62:0'])).toEqual(['level_62/out_teleporter_112_64', 'level_64/out_teleporter_32_96']);
        expect(fresh(ev['flag:L63:1'])).toEqual(['level_62/out_teleporter_240_304', 'level_63/out_teleporter_64_0']);
        // the committed rules ask the same, as AP exits
        for (const [id, want] of [['flag:L62:0', ['level_62->level_64', 'level_64->level_62']],
            // ⛓ RULES l63-pole-crossings: + the struck block's crossing r6c9 -> r0c1, which the darktrap@64,96 it parks on costs
            ['flag:L63:1', ['level_62->level_63__r0c1', 'level_63__r0c1->level_62', 'level_63__r6c9->level_63__r0c1']]]) {
            const gates = gatesOf(RULES, new Set([ev[id].name]));
            expect(gates.map((g) => `${g.from}->${g.to}`).sort(), id).toEqual(want);
        }
        const exit = (from, to) => RULES.regions['1'][from].exits.filter((x) => x.connected_region === to).map((x) => x.access_rule);
        expect(exit('level_62', 'level_64')).toEqual([orOf(ev['flag:L62:0'].name)]);
        expect(exit('level_62', 'level_63__r0c1')).toEqual([{ rule: 'True_' }, orOf(ev['flag:L63:1'].name)]);
        expect(exit('level_62', 'level_61__r0c7')).toEqual([{ rule: 'True_' }]);
    });

    it('rules l63-darktrap: the in-room poles of L63, L65 and L101 are events where a stance lights them; the doors with no stance cost the event alone', () => {
        const ev = Object.fromEntries(poles.events.map((x) => [x.fields.event_id, x]));
        expect(Object.keys(ev)).toEqual(['flag:L63:6', 'flag:L63:7', 'flag:L65:0', 'flag:L101:0']);
        const SPEAR = { rule: 'Has', args: { item_name: 'Ghost Spear' } };
        // placed where a stance stands: beyond the barrier (L63's north halves, L65's own sub-region), or — L101's far
        // side holds none — elsewhere in the room: the r4c2 column's [7,4], a thrust THROUGH the wall [8,4] (the probe's
        // l101-wall-thrust; the vanilla route to L109's Firewand)
        expect(Object.values(ev).map((e) => [e.fields.event_id, e.fields.side, e.access_rule])).toEqual([
            ['flag:L63:6', 'level_63__r10c2', SPEAR], ['flag:L63:7', 'level_63__r6c9', SPEAR],
            ['flag:L65:0', 'level_65__r0c8', SPEAR], ['flag:L101:0', 'level_101__r4c2', SPEAR]]);
        expect(ev['flag:L63:7'].fields).toMatchObject({ obstacle: { level: 63, tag: 7, class: 'lightpole', x: 112, y: 272 },
            action: { verb: 'lit by a Spear thrust', item: 'hasSpear' }, across: [] });
        const has = (id) => ({ rule: 'Has', args: { item_name: ev[id].name } });
        const or = (id) => ({ rule: 'Or', children: [has(id), SPEAR] });
        const exit = (from, to) => RULES.regions['1'][from].exits.filter((x) => x.connected_region === to).map((x) => x.access_rule);
        // L63's two L65 landings are sealed until the pole is lit from the north: in = the event, out = the Spear too.
        // ⛓ RULES l63-pole-crossings: in = the event OR the Ghost Sword swing from the landing (`POLE_GHOST_ARM`).
        const GHOST = { rule: 'And', children: ['Ghost Sword Fusion', 'Ghost Spear', 'Progressive Sword'].map((n) => ({ rule: 'Has', args: { item_name: n } })) };
        const swing = (id) => ({ rule: 'Or', children: [has(id), GHOST] });
        // ⛓ rules-sharedbinding-witnesses (⚖ the maintainer 2026-11-06 "Accept reorder"): this exit is a derived-rule TABLE row
        // (L63 flag 6 is game-witnessed), so AP_1 carries the derivation's And order — truth-table equal to GHOST.
        const GHOST_DERIVED = { rule: 'And', children: ['Ghost Spear', 'Ghost Sword Fusion', 'Progressive Sword'].map((n) => ({ rule: 'Has', args: { item_name: n } })) };
        expect(exit('level_65__r0c2', 'level_63__r10c2')).toEqual([{ rule: 'Or', children: [has('flag:L63:6'), GHOST_DERIVED] }]);
        expect(exit('level_63__r10c2', 'level_65__r0c2')).toEqual([or('flag:L63:6')]);
        // L65's column is lit from both sides: Or both ways (ANDed with L63's on the shared door)
        expect(exit('level_65__r0c8', 'level_63__r6c9')).toEqual([{ rule: 'And', children: [swing('flag:L63:7'), or('flag:L65:0')] }]);
        expect(exit('level_63__r6c9', 'level_65__r0c8')).toEqual([{ rule: 'And', children: [or('flag:L63:7'), or('flag:L65:0')] }]);
        // L101's landing lights it, the far side does not. ⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21 "All three"): the
        // stairs are FREE both ways — the pocket's sub-region r4c9 is entered beyond the DarkTrap only from r4c2 holding the
        // Spear (where the event is earned), and everything of it beyond costs the Spear too (`pocketSeal`) — and the pocket
        // earns the event itself (a CREDIT in r4c9, below).
        expect(exit('level_102__r5c9', 'level_101__r4c9')).toEqual([{ rule: 'True_' }]);
        expect(exit('level_101__r4c9', 'level_102__r5c9')).toEqual([{ rule: 'True_' }]);
        // nothing else asks for them
        expect(gatesOf(RULES, new Set(Object.values(ev).map((e) => e.name))).length).toBe(4);
        expect(poles.skipped.every((x) => /its light kills no body/.test(x))).toBe(true);
    });

    // ⛓⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21 "All three"). The game earns two events from a second sub-region too
    // (slice rules-strict-walkins: L60 from r5c9 with the Ghost Spear alone, tick 479; L101 from r4c9 by one Spear thrust,
    // tick 18), so each gets a CREDIT there: its own name, the SAME item and flag. Derived (an across side's stand cells; a
    // pocket's thrust stances), never listed.
    // ⛓⛓ rules-pole-credits (⚖ the maintainer 2026-12-22 "Fix it"). And a pole a button in ANOTHER room lights is lit by a thrust in its
    // own room, which the game keeps too (slice rules-l62-l63-poles: L62 (7,12), L63 (4,5)): a CREDIT where it stands.
    it('every event a second place earns has a CREDIT there: L60 and L101 from the near side, L62\'s and L63\'s pole where it stands', () => {
        const SPEAR = { rule: 'Has', args: { item_name: 'Ghost Spear' } };
        const credits = [...locks.credits, ...buttons.credits, ...poles.credits];
        expect(credits.map((c) => [c.fields.event_id, c.fields.side, c.access_rule])).toEqual([
            ['flag:L60:0', 'level_60__r5c9', SPEAR],
            ['flag:L63:1', 'level_63__r0c1', SPEAR], ['flag:L62:0', 'level_62', SPEAR],
            ['flag:L101:0', 'level_101__r4c9', SPEAR]]);
        const own = [...locks.events, ...buttons.events, ...poles.events];
        for (const c of credits) {
            const ev = own.find((e) => e.name === c.fields.credit_of);
            expect(c.name).toBe(`${ev.name} (from ${c.fields.side})`);
            expect(c.item).toBe(ev.name);
            for (const f of ['event_id', 'event_kind', 'obstacle']) expect(c.fields[f], f).toEqual(ev.fields[f]);
            // the same deed from another side; or, for a pole a button lights, the thrust that lights any other pole
            expect(c.fields.action).toEqual(ev.fields.action.presser ? poles.events[0].fields.action : ev.fields.action);
            expect(c.fields.side).not.toBe(ev.fields.side);
            // committed: one item, counted once per place
            expect(RULES.items['1'][ev.name]).toMatchObject({ max_count: 2 });
            expect(RULES.itempool_counts['1'][ev.name]).toBe(2);
        }
    });

    it('rules-pole-credits: EVERY pole another room\'s button lights is credited in its own room, and no other pole is one', () => {
        const map = read('frontend/modules/flashPanel/atlases/seedling-map.json');
        const pressed = crossRoomPolesOf(map);
        // the count over all levels, measured from the map: a pole and a button elsewhere that writes its flag
        const writes = crossRoomButtonsOf(map).flatMap((b) => b.targets.filter((t) => t.type === 'lightpole').map((t) => `L${t.level}:${t.tag}`));
        expect(pressed.map((p) => `L${p.level}:${p.tag}`).sort()).toEqual([...new Set(writes)].sort());
        expect(pressed.map((p) => `L${p.level} (${p.x / 16 | 0},${p.y / 16 | 0})`)).toEqual(['L62 (7,12)', 'L63 (4,5)']);
        expect(inRoomPolesOf(map).filter((p) => writes.includes(`L${p.level}:${p.tag}`))).toEqual([]);
        expect(buttons.credits.map((c) => `L${c.fields.obstacle.level}:${c.fields.obstacle.tag}`).sort()).toEqual(pressed.map((p) => `L${p.level}:${p.tag}`).sort());
        for (const c of buttons.credits) expect(levelOf(c.fields.side), c.name).toBe(c.fields.obstacle.level);
        // no part of a pole's room holds a stance and earns nothing
        expect(buttons.strikes.map((s) => [s.credited.length, s.uncredited])).toEqual(pressed.map(() => [1, []]));
    });

    it('rules-near-side-fixes: a pocket door is freed only with a credit — L65\'s pocket passes the test unwitnessed and keeps its gates', () => {
        expect(poles.freed.map((f) => `${f.region_id}/${f.exit_id}`).sort()).toEqual(['level_101/out_stairsup_144_96', 'level_102/out_stairsdown_160_96']);
        expect(poles.unlanded.map((f) => `${f.event} ${f.region_id}/${f.exit_id}`).sort()).toEqual([
            'L65 flag 0: lightpole@128,168 cleared level_63/out_teleporter_128_304', 'L65 flag 0: lightpole@128,168 cleared level_65/out_teleporter_128_0']);
    });

    it('rules watcher-event: the Watcher\'s talk is ONE event in L114\'s flag, gating the FinalDoor\'s event and its two crossings', () => {
        expect(talks.events.map((e) => e.fields.event_id)).toEqual(['flag:L114:0', 'flag:L58:1']);
        const [e] = talks.events;
        expect(e.name).toBe('L114 flag 0: watcher@72,72 cleared');
        expect(e.fields).toMatchObject({ side: 'level_114', across: [],
            obstacle: { level: 114, tag: 0, class: 'watcher', x: 72, y: 72 },
            action: { verb: 'talk', item: null, gates: [{ level: 113, class: 'finaldoor', x: 112, y: 0 }] } });
        expect(e.access_rule).toBe(null);
        // the departures standing ON the door's footprint: its two teleporters to L115, nothing else
        expect(talks.exitGates.filter((g) => g.rule.args.item_name === e.name).map((g) => `${g.region_id}/${g.exit_id}`))
            .toEqual(['level_113/out_teleporter_112_0', 'level_113/out_teleporter_128_0']);
        expect(gatesOf(RULES, new Set([e.name])).map((g) => `${g.from}->${g.to}`))
            .toEqual(['level_113->level_115__r9c4', 'level_113->level_115__r9c4']);
        // the door's own event needs the talk as well as the seals
        expect(talks.eventGates).toEqual([{ event_id: 'flag:L113:0', item_name: e.name }]);
        const door = eventsOf(RULES).find((x) => x.event_id === 'flag:L113:0');
        expect(door.access_rule).toEqual({ rule: 'And', children: [
            { rule: 'Has', args: { item_name: 'Seal', count: 16 } }, { rule: 'Has', args: { item_name: e.name } }] });
    });

    it('rules yeti-event: the L58 Yeti\'s talk is ONE event in L58\'s flag 1, on its own island, gating the portal to L46', () => {
        const e = talks.events.find((x) => x.fields.event_id === 'flag:L58:1');
        expect(e.name).toBe('L58 flag 1: yeti@56,56 cleared');
        // the Yeti stands on tile (3,3), the r3c3 island — not the portal's r1c4, not the mouth arrival's r4c1
        expect(e).toMatchObject({ region_id: 'level_58', sub_region: 'r3c3', access_rule: null });
        expect(e.fields).toMatchObject({ side: 'level_58__r3c3', across: [],
            obstacle: { level: 58, tag: 1, class: 'yeti', x: 56, y: 56 },
            action: { verb: 'talk', item: null, gates: [{ level: 58, class: 'teleporter', x: 80, y: 16 }] } });
        // the portal's own crossing, nothing else in the room (its two tag -1 teleporters to L57 are untouched)
        expect(talks.exitGates.filter((g) => g.rule.args.item_name === e.name).map((g) => `${g.region_id}/${g.exit_id}`))
            .toEqual(['level_58/out_teleporter_80_16']);
        expect(gatesOf(RULES, new Set([e.name])).map((g) => `${g.from}->${g.to}`)).toEqual(['level_58__r1c4->level_46__r6c24']);
        expect(eventsOf(RULES).find((x) => x.event_id === 'flag:L58:1').access_rule).toEqual({ rule: 'True_' });
    });

    it('the L0↔L1 binding: the door in the house\'s doorway costs the rock under it', () => {
        // ⛓ tile-primitives-pixelmask-l86: the house's Pixelmask leaves its door tile clear, so the door and the L1
        // arrival (on the rock's tile) are their own sub-region, r6c5, and the ANALYZER charges the rock on the way in.
        // No door is left in a model pocket, so the census of pocket-charged doors is empty.
        expect(pocketDoorsCharged).toEqual([]);
        const R = RULES.regions['1'];
        const WEAPON = { rule: 'Or', children: [
            { rule: 'Has', args: { item_name: 'Progressive Sword' } }, { rule: 'Has', args: { item_name: 'Ghost Spear' } }] };
        // ⛓ tile-fire-breaks-rocks: from r7c6 the rock also breaks to Fire (that side holds a clean flame stance; game-witnessed,
        // fidelity FIREBREAK `L0 flag 4` and rules-6's `rules-l0-west-cross`).
        expect(R.level_0__r7c6.exits.find((e) => e.connected_region === 'level_0__r6c5').access_rule)
            .toEqual({ ...WEAPON, children: [...WEAPON.children, { rule: 'Has', args: { item_name: 'Fire' } }] });
        expect(R.level_0__r6c5.exits.find((e) => e.connected_region === 'level_1').access_rule).toEqual({ rule: 'True_' });
        expect(R.level_0__r7c6.exits.find((e) => e.connected_region === 'level_1')).toBeUndefined();
    });

    it('world_generator → Generate.py: the seed-1 export carries every event and every field back', () => {
        const back = eventsOf(EXPORT);
        expect(back.map((e) => e.name).sort()).toEqual(eventsOf(RULES).map((e) => e.name).sort());
        for (const c of eventsOf(RULES)) {
            const b = back.find((x) => x.name === c.name);
            expect(b.region).toBe(c.region);
            for (const f of FIELDS) expect(b[f], `${c.name} ${f}`).toEqual(c[f]);
            expect(b).toMatchObject({ id: null, event: true, locked: true });
            expect(EXPORT.items['1'][c.item.name]).toMatchObject({ id: null, event: true });
        }
    });
});

describe('encounter locks a side cannot clear — RULES rocklock-pocket', () => {
    const named = (rows) => rows.map((r) => r.name);
    it('the census fires on the kill-locks whose door pocket no inventory clears the room from, and names why the rest do not', () => {
        const rows = playthroughEncounterLocks();
        expect(named(rows.filter((r) => r.fires))).toEqual([
            'L18 flag 0: lock@144,112 cleared', 'L26 flag 0: rocklock@112,208 cleared', 'L53 flag 2: lock@144,208 cleared',
            // ⛓ rules-l99-sided-killlock: the west pocket (the L100 landing) wakes one lavarunner of three
            'L99 flag 0: lock@80,96 cleared']);
        expect(rows.filter((r) => r.fires).every((r) => r.latch)).toBe(true);
        const why = Object.fromEntries(rows.filter((r) => !r.fires).map((r) => [r.name, r.why]));
        expect(why['L39 flag 8: wandlock@144,592 cleared']).toBe('a cross-level ButtonRoom also clears its tag');
        // L26: the census's pocket (the L28 door's) cannot reach puncher@32,208 by any arm
        const l26 = rows.find((r) => r.level === 26).sides.find((s) => s.verdict === 'cannot');
        expect(l26).toMatchObject({ beyond: ['puncher@32,208'], steps: [{ tile: [7, 13], dir: 'W' }] });
    });

    // ⛓⛓ RULES l99-sided-killlock — the game witness `rules-l99-l6-witness`: from the west pocket (the L100 landing) the
    // lock never opens with any arm, from the lower floor it opens hitless with the Sword or the Ghost Spear. The pocket is
    // a SIDE because the player's own 1 px flood says so (a cliffside's pixel mask cuts the tile flood's one component),
    // and two of its three lavarunners never wake: no reachable centre comes within their class's runRange.
    it('L99: the west pocket wakes one lavarunner of three (the 1 px flood\'s centres), so only the lower floor clears', async () => {
        const { ENEMY_CLASSES } = await import('../../frontend/modules/seedlingDemo/combat.js');
        const runRange = ENEMY_CLASSES.lavarunner.aggro.range;
        const row = playthroughEncounterLocks().find((r) => r.name === 'L99 flag 0: lock@80,96 cleared');
        expect(row).toMatchObject({ fires: true, latch: true, through: null });
        const west = row.sides.find((s) => s.verdict === 'cannot');
        const east = row.sides.find((s) => s.verdict === 'clears');
        expect(row.sides).toHaveLength(2);
        // the steps INTO the lock: the plateau's (from its north and west), the lower floor's (from its south)
        expect(west.steps.map((s) => s.dir).sort()).toEqual(['E', 'S']);
        expect(east.steps.map((s) => s.dir)).toEqual(['N']);
        expect(west.beyond.sort()).toEqual(['lavarunner@176,64', 'lavarunner@192,64']);
        expect(west.across).toEqual(['lavarunner@160,32']);
        for (const at of west.beyond) expect(west.nearest[at], at).toBeGreaterThan(runRange);
        expect(west.nearest['lavarunner@160,32']).toBeLessThanOrEqual(runRange);
        // the rules: the pocket's crossing asks for the event, earned on the lower floor; the floor's own does not
        const R = RULES.regions['1'];
        const asks = (e) => JSON.stringify(e.access_rule).includes(JSON.stringify(row.name));
        // ⛓ rules-k-pursuit-resume: rule K cuts the lower floor at its lavarunners' leashes; the pocket's neighbour is its member r7c5 (was r2c7)
        expect(asks(R.level_99__r2c4.exits.find((e) => e.connected_region === 'level_99__r7c5'))).toBe(true);
        expect(asks(R.level_99__r7c5.exits.find((e) => e.connected_region === 'level_99__r2c4'))).toBe(false);
        //   (the lock's lower-floor side is K's member r7c5, the stairs' landing member, which the cut separates from r2c7)
        expect(eventsOf(RULES).find((e) => e.name === row.name)).toMatchObject({ region: 'level_99__r7c5', side: 'level_99__r7c5' });
    });

    it('each fired lock is a lock event on the side that clears it, and only the pocket\'s crossing asks for it', () => {
        const R = RULES.regions['1'];
        for (const row of playthroughEncounterLocks().filter((r) => r.fires)) {
            const ev = locks.events.find((e) => e.name === row.name);
            expect(ev, row.name).toBeDefined();
            const side = ev.fields.side;
            expect(eventsOf(RULES).find((e) => e.name === row.name)).toMatchObject({ region: side, event_kind: 'game_state' });
            const asks = (e) => JSON.stringify(e.access_rule).includes(JSON.stringify(row.name));
            for (const pocket of ev.fields.across) {
                const back = R[pocket].exits.find((e) => e.connected_region === side);
                const forth = R[side].exits.find((e) => e.connected_region === pocket);
                expect(asks(back), `${pocket} -> ${side}`).toBe(true);
                expect(asks(forth), `${side} -> ${pocket}`).toBe(false);
            }
        }
    });

    // ⛓ RULES l60-l71-killlock — an `across` side: the game kills a chaser parked behind a Solid with the Spear's thrust and
    // the Ghost Sword's slash, and with nothing else (`probe-seedling-killlock-arms.mjs`).
    const has = (item_name) => ({ rule: 'Has', args: { item_name } });
    const exitRule = (from, to) => RULES.regions['1'][from].exits.find((e) => e.connected_region === to)?.access_rule;
    it('an across side pays the arms that pass a Solid: the census names them, never a level', () => {
        const through = playthroughEncounterLocks().filter((r) => r.through);
        expect(through.every((r) => !r.fires && r.why === null)).toBe(true);
        expect(through.map((r) => [r.name, r.through.event, r.sides.map((s) => s.verdict).sort()])).toEqual([
            ['L60 flag 0: lock@128,80 cleared', true, ['across', 'clears']],
            ['L71 flag 0: lock@112,192 cleared', false, ['across', 'across']],
        ]);
        // the arms are the bodies' own kill arms that pass a Solid: the thrust, and the slash as the Ghost Sword
        for (const r of through) expect(r.through.flags).toEqual([['hasGhostSword', 'hasSpear']]);
        // only a lock with a side that clears, and a tag that records it, is a latch
        expect(through.map((r) => r.latch)).toEqual([true, false]);
    });

    it('L60: the pocket crosses on the room\'s cleared lock OR the Spear; the room\'s own crossing is unchanged', () => {
        const event = 'L60 flag 0: lock@128,80 cleared';
        const forth = exitRule('level_60__r5c0', 'level_60__r5c9');
        const back = exitRule('level_60__r5c9', 'level_60__r5c0');
        expect(JSON.stringify(forth)).not.toContain('cleared');
        expect(back).toEqual({ rule: 'And', children: [...forth.children, { rule: 'Or', children: [has(event), has('Ghost Spear')] }] });
        expect(eventsOf(RULES).find((e) => e.name === event)).toMatchObject({ region: 'level_60__r5c0', event_kind: 'game_state' });
        // ⛓ rules-near-side-fixes: and its CREDIT across the lock, where the Spear clears the room through it
        expect(eventsOf(RULES).find((e) => e.credit_of === event)).toMatchObject({ region: 'level_60__r5c9', item: { name: event },
            access_rule: has('Ghost Spear') });
    });

    it('L71: no side clears the room by walking, so each crossing pays the Spear and no event is minted', () => {
        for (const [from, to] of [['level_71__r13c7', 'level_71__r11c7'], ['level_71__r11c7', 'level_71__r13c7']]) {
            const rule = exitRule(from, to);
            // ⛓ rules-fire-breaks-rocks: the analyzer's absorption (`A ∧ (A ∨ B) = A`) spells And(Ghost Spear, Or(Sword,
            // Ghost Spear)) as Ghost Spear alone: the same logic, and the crossing still pays the Spear.
            const terms = rule.rule === 'And' ? rule.children : [rule];
            expect(terms, `${from} -> ${to}`).toContainEqual(has('Ghost Spear'));
            expect(JSON.stringify(rule)).not.toContain('cleared');
        }
        expect(eventsOf(RULES).find((e) => e.name === 'L71 flag 0: lock@112,192 cleared')).toBeUndefined();
    });

    it('L26: the pocket\'s crossing is the weapon AND the room\'s cleared lock; the room\'s own is the weapon alone', () => {
        const R = RULES.regions['1'];
        const forth = R.level_26__r2c4.exits.find((e) => e.connected_region === 'level_26__r13c8').access_rule;
        const back = R.level_26__r13c8.exits.find((e) => e.connected_region === 'level_26__r2c4').access_rule;
        expect(back).toEqual({ rule: 'And', children: [forth, { rule: 'Has', args: { item_name: 'L26 flag 0: rocklock@112,208 cleared' } }] });
        expect(JSON.stringify(forth)).not.toContain('cleared');
    });
});
