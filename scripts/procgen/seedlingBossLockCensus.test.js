/**
 * ⛓ SEEDLING SWIM T4, D2 — the one-sided lock census, pinned against the
 * COMMITTED playthrough atlas. A restamped atlas moves this row by name.
 *
 * ⛓ D4 moved it on purpose. The census read the v1 atlas (`seedling-ae833c1e`) as
 * 10 DISAGREES:LIVE, 1 DISAGREES:INERT (L68), 2 NOT, 1 NOT-SEALED. D4's
 * `enter` gates made every separating lock one-way, so all 11 read AGREES now.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { censusLocks, censusCounts, LOCK_PROBE_SIDES } from './seedlingBossLockCensus.js';
import { playthroughGridFor } from './make-seedling-playthrough-rules.mjs';
import { findComponents } from '../../frontend/modules/procgenPipeline/regionAtlasAnalyzer.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
const ATLAS = readJson('frontend/modules/flashPanel/atlases/seedling-playthrough.json');

describe('SWIM T4 D2 — every bosslock against the committed atlas', () => {
    const rows = censusLocks({ levels: MAP.levels, atlas: ATLAS, gridFor: playthroughGridFor, findComponents });
    it('the game places 14 bosslocks, every one probed from the SOUTH and persisted (tag >= 0)', () => {
        expect(rows).toHaveLength(14);
        expect(LOCK_PROBE_SIDES.bosslock).toBe('S');
        expect(rows.every((r) => r.probe === 'S' && r.persistTag >= 0)).toBe(true);
    });
    it('the counts: all 11 separating locks one-way from the probe side, 2 non-separators, 1 off-grid', () => {
        expect(censusCounts(rows)).toEqual({ AGREES: 11, NOT: 2, 'NOT-SEALED': 1 });
    });
    it('T3\'s L30 row: bosslock@64,32 splits the north pocket r0c4 (L22\'s teleporter lands there) from r2c10, crossed south -> north only', () => {
        const r = rows.find((x) => x.level === 30 && x.at === '64,32');
        expect(r).toMatchObject({ keyType: 1, probeSide: 'r2c10', farSide: 'r0c4', ruleDirections: 'r2c10->r0c4' });
        expect(r.rule.access_rule).toEqual({ rule: 'Has', args: { item_name: 'Green Key' } });
        expect(r.farEntrances).toEqual(['in_L22_96_192']);
        expect(r.verdict).toMatch(/^AGREES/);
    });
    it('L12\'s red locks keep a reverse row: the key once the lock is OPEN, and the WATER way back past the tree', () => {
        const r = rows.find((x) => x.level === 12 && x.at === '416,240');
        expect(r.verdict).toMatch(/^AGREES/);
        expect(r.returnRows).toEqual(['r0c37->r0c19']);
        const rows12 = ATLAS.regions.find((g) => g.map_ref === 12).subgraph.internal_exits;
        const back = rows12.find((x) => x.from === 'r0c37' && x.to === 'r0c19');
        // ⛓ RULES burnable-trees: the key half stays on the direct row. The WATER half left it: with the
        //   burnable tree at (480,640) claiming its 2x2 hitbox, the swim back runs r0c37 -> r42c28 past the
        //   tree (Fire) and then r42c28 -> r0c19 (Swim) — two rows, asserted below.
        expect(back.access_rule).toEqual({
            rule: 'And',
            children: [
                { rule: 'Has', args: { item_name: 'Red Key' } },
                { rule: 'CanReachRegion', args: { region_name: 'level_12__r0c19' } },
            ],
        });
        const between = (a, b) => rows12.find((x) => (x.from === a && x.to === b) || (x.bidirectional && x.from === b && x.to === a));
        expect(between('r0c37', 'r42c28').access_rule).toEqual({ rule: 'Has', args: { item_name: 'Fire' } });
        expect(between('r42c28', 'r0c19').access_rule).toEqual({ rule: 'Has', args: { item_name: 'Progressive Swim' } });
    });
    // ⛓ RULES (A) — every separating lock now has its RETURN row, priced on the
    // probe side having been reached; none is two-way on the key alone.
    it('every separating lock has a return row gated on reaching its probe side (RULES (A))', () => {
        const separating = rows.filter((x) => /^AGREES/.test(x.verdict));
        expect(separating).toHaveLength(11);
        expect(separating.filter((x) => x.returnRows.length > 0).map((x) => `L${x.level}@${x.at}`)).toEqual([
            'L12@416,240', 'L12@432,240', 'L12@80,656', 'L12@112,192', 'L19@48,32', 'L30@64,32', 'L30@224,208',
            'L31@192,432', 'L40@480,352', 'L48@48,144', 'L68@16,32',
        ]);
    });
    // ⛓ RULES lock-events — the RULES layer prices each of those returns as the lock's EVENT (the game's own
    // flag), not as "the probe side is reachable": read off the census, never a typed list.
    describe('rules lock-events: the committed seedling_playthrough rules', () => {
        const RULES = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
        const regions = RULES.regions['1'];
        const events = Object.values(regions).flatMap((r) => r.locations.filter((l) => l.event_kind === 'game_state')
            .map((l) => ({ ...l, region: r.name })));
        const eventOf = (x) => events.filter((e) => e.event_id === `flag:L${x.level}:${x.persistTag}`);
        const names = (rule) => (!rule ? [] : [rule.args?.item_name, ...(rule.args?.item_names ?? []),
            ...(rule.children ?? []).flatMap(names)].filter(Boolean));

        it('every separating lock → exactly ONE game_state event at its probe (south) side, across its far side', () => {
            for (const x of rows.filter((r) => /^AGREES/.test(r.verdict))) {
                const [e, ...dup] = eventOf(x);
                expect(dup, `L${x.level}@${x.at}`).toEqual([]);
                expect(e, `L${x.level}@${x.at}`).toMatchObject({
                    region: `level_${x.level}__${x.probeSide}`,
                    obstacle: { level: x.level, tag: x.persistTag, class: 'bosslock', x: Number(x.at.split(',')[0]), y: Number(x.at.split(',')[1]) },
                    action: { item: 'hasKey' },
                });
                expect(e.across).toContain(`level_${x.level}__${x.farSide}`);
                const keys = names(x.rule.access_rule).filter((n) => / Key$/.test(n));
                expect(keys.length, `L${x.level}@${x.at}`).toBeGreaterThan(0);
                for (const k of keys) expect(names(e.access_rule)).toContain(k);
            }
        });

        it('every return row now needs its lock\'s event; NO CanReachRegion term is left in the rules', () => {
            expect(JSON.stringify(RULES)).not.toContain('CanReachRegion');
            for (const x of rows.filter((r) => r.returnRows.length > 0)) {
                for (const ret of x.returnRows) {
                    const [from, to] = ret.split('->');
                    const exit = regions[`level_${x.level}__${from}`].exits.find((e) => e.connected_region === `level_${x.level}__${to}`);
                    expect(names(exit.access_rule), `L${x.level} ${ret}`).toContain(eventOf(x)[0].name);
                }
            }
        });

        it('a non-separating lock mints no lock event; the stacked L12 landing keeps its ONE obstacle event', () => {
            for (const x of rows.filter((r) => !/^AGREES/.test(r.verdict))) {
                const evs = eventOf(x);
                // an obstacle event (a gated landing) may name the same flag — never a second one
                expect(evs.length, `L${x.level}@${x.at}`).toBeLessThanOrEqual(1);
                // …and it gates a LANDING (a departure from another level), not a return inside the lock's level
                const own = (n) => n === `level_${x.level}` || n.startsWith(`level_${x.level}__`);
                for (const e of evs) {
                    const users = Object.values(regions).flatMap((r) => r.exits.filter((ex) => names(ex.access_rule).includes(e.name))
                        .map((ex) => r.name));
                    expect(users.length).toBeGreaterThan(0);
                    expect(users.filter(own), `L${x.level}@${x.at}`).toEqual([]);
                }
            }
            expect(eventOf({ level: 12, persistTag: 12 })).toHaveLength(1);
        });
    });

    // ⛓ RULES sided-openers — the two bosslocks that mint NO event (L56 @96,16, L66 @72,64) guard an EXIT, not a
    // place: L56's sits on its pit to L57 (`out_pit_6_10` binds to the lock's tile), L66's covers its door to L70
    // (`out_teleporter_72_64`, the off-grid lock's overlapped tiles). No game landing (`in_*`) binds beyond either, so
    // no entrance shuffle can put a player on the far side: the exit's own rule (the key) IS the sided rule. Pinned
    // so a later landing on that side reds here instead of silently loosening.
    describe('rules sided-openers: an event-less bosslock guards only an exit', () => {
        const RULES = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
        const events = Object.values(RULES.regions['1']).flatMap((r) => r.locations.filter((l) => l.event_kind === 'game_state'));
        const keyOf = new Map(rows.filter((r) => /^AGREES/.test(r.verdict))
            .map((r) => [r.keyType, JSON.stringify(r.rule.access_rule).match(/"([A-Za-z]+ Key)"/)[1]]));
        const eventLess = rows.filter((r) => !/^AGREES/.test(r.verdict)
            && !events.some((e) => e.event_id === `flag:L${r.level}:${r.persistTag}`));
        it('they are exactly L56@96,16 and L66@72,64', () => {
            expect(eventLess.map((r) => `L${r.level}@${r.at}`)).toEqual(['L56@96,16', 'L66@72,64']);
        });
        it('every exit bound under the lock is an out_ exit charged its key; no landing binds there', () => {
            for (const r of eventLess) {
                const [x, y] = r.at.split(',').map(Number);
                const under = new Set();
                for (let ty = Math.floor(y / 16); ty <= Math.floor((y + 15) / 16); ty += 1) {
                    for (let tx = Math.floor(x / 16); tx <= Math.floor((x + 15) / 16); tx += 1) under.add(`${tx},${ty}`);
                }
                const region = ATLAS.regions.find((g) => g.map_ref === r.level);
                const bound = region.exits.filter((e) => under.has(e.entrance_tile.join(',')));
                expect(bound.length, `L${r.level}@${r.at}`).toBeGreaterThan(0);
                expect(bound.filter((e) => !/^out_/.test(e.exit_id)), `L${r.level}@${r.at}`).toEqual([]);
                for (const e of bound) expect(JSON.stringify(e.access_rule), `${e.exit_id}`).toContain(JSON.stringify(keyOf.get(r.keyType)));
            }
        });
    });
});

// ⛓ RULES sided-openers — the ShieldLocks, by the same census (LOCK_PROBE_SIDES: W). Before this slice the
// semantics priced them two-way (no `probe`), so a far side crossed back on the Shield alone.
describe('rules sided-openers: every shieldlock against the committed atlas and rules', () => {
    const rows = censusLocks({ levels: MAP.levels, atlas: ATLAS, gridFor: playthroughGridFor, findComponents,
        tags: ['shieldlock', 'shieldlocknorm'] });
    const RULES = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
    const regions = RULES.regions['1'];
    const events = Object.values(regions).flatMap((r) => r.locations.filter((l) => l.event_kind === 'game_state')
        .map((l) => ({ ...l, region: r.name })));
    const names = (rule) => (!rule ? [] : [rule.args?.item_name, ...(rule.children ?? []).flatMap(names)].filter(Boolean));
    it('the game places 3, each probed from the WEST, persisted, and one-way from its probe side', () => {
        expect(rows.map((r) => `L${r.level}@${r.at}`)).toEqual(['L12@288,704', 'L20@176,16', 'L71@288,256']);
        expect(rows.every((r) => r.probe === 'W' && r.persistTag >= 0)).toBe(true);
        expect(censusCounts(rows)).toEqual({ AGREES: 3 });
    });
    it('each → ONE game_state event at its west side, and its far side\'s return needs that event', () => {
        for (const x of rows) {
            const evs = events.filter((e) => e.event_id === `flag:L${x.level}:${x.persistTag}`);
            expect(evs, `L${x.level}@${x.at}`).toHaveLength(1);
            expect(evs[0]).toMatchObject({ region: `level_${x.level}__${x.probeSide}`, obstacle: { class: x.tag } });
            expect(evs[0].across).toContain(`level_${x.level}__${x.farSide}`);
            expect(x.returnRows, `L${x.level}@${x.at}`).toEqual([`${x.farSide}->${x.probeSide}`]);
            const back = regions[`level_${x.level}__${x.farSide}`].exits
                .find((e) => e.connected_region === `level_${x.level}__${x.probeSide}`);
            expect(names(back.access_rule)).toContain(evs[0].name);
        }
    });
});

// ⛓ RULES l20-button-latch — the IN-ROOM latching presses (`inRoomLatchButtonsOf`), against the committed rules. A
// grouped lock opened only by a `room == -1` ButtonRoom stays open once pressed (the button's `check()` re-publishes
// its group from its own cleared tag), so a crossing through it costs the PRESS, from either side. Before this slice
// L20's `lock@32,80` cost the Shield both ways (`OV.GROUPED_LOCK_EXCEPTIONS`, the presser's reach): an arrival on the
// press-less side crossed on the Shield alone, without the press. ER v1 shuffles the STAIRS (coupled), and both of
// that side's doorways are stairs, so a shuffle reaches it — the residue was in scope, and is closed here.
describe('rules l20-button-latch: an in-room latch\'s crossings cost its press event', () => {
    const RULES = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
    const regions = RULES.regions['1'];
    const names = (rule) => (!rule ? [] : [rule.args?.item_name, ...(rule.children ?? []).flatMap(names)].filter(Boolean));
    const presses = Object.values(regions).flatMap((r) => r.locations.filter((l) => l.event_kind === 'game_state'
        && l.action?.presser && l.action.presser.level === l.obstacle.level).map((l) => ({ ...l, region: r.name })));
    const gatedBy = (e) => Object.values(regions).flatMap((r) => r.exits.filter((x) => names(x.access_rule).includes(e.name))
        .map((x) => ({ from: r.name, to: x.connected_region, rule: x.access_rule })));

    // ⛓ tile-lay-l40-latches: + L40's three, which gated nothing then (zero-gate mints).
    // ⛓ tile-rules-automation-r-a5: L40's wand locks now cost their presses (`IN_ROOM_PRESS_LOCK`), so all three GATE; flag 1's
    //   event sits in r4c4 (its button's new sub-region), which the region walk reaches after r0c53's flag 7.
    it('the in-room press events: L20\'s button and L40\'s three, each at its button in its own flag, and every one gates', () => {
        expect(presses.map((e) => e.event_id)).toEqual(['flag:L20:4', 'flag:L40:7', 'flag:L40:1', 'flag:L40:12']);
        expect(presses.filter((e) => gatedBy(e).length > 0).map((e) => e.event_id)).toEqual(['flag:L20:4', 'flag:L40:7', 'flag:L40:1', 'flag:L40:12']);
        expect(presses[0]).toMatchObject({
            name: 'L20 flag 4: lock@32,80 cleared', region: 'level_20__r1c12', side: 'level_20__r1c12', across: [],
            obstacle: { level: 20, tag: 4, class: 'lock', x: 32, y: 80 },
            action: { verb: 'press', item: null, presser: { level: 20, class: 'buttonroom', x: 192, y: 16 } },
        });
        expect(MAP.levels.find((l) => l.level === 20).entities.find((e) => e.type === 'buttonroom').attrs)
            .toMatchObject({ tset: '0', tag: '4', room: '-1' });
    });

    // ⛓ tile-rules-automation-r-a4 (⚖ the maintainer 2026-11-04 "Yes, in R-A4 (Recommended)"; rules-4's rewrite): the Shield term was
    // REDUNDANT (the press implies it, pinned below), so both directions cost exactly the press. Was And(Shield, press).
    it('both directions through the lock cost exactly the press, with no item; nothing else names it', () => {
        const [e] = presses;
        const has = { rule: 'Has', args: { item_name: e.name } };
        expect(gatedBy(e)).toEqual([
            { from: 'level_20__r1c4', to: 'level_20__r3c1', rule: has },
            { from: 'level_20__r3c1', to: 'level_20__r1c4', rule: has },
        ]);
    });

    it('the press-less side (no internal way to the button but through the lock) has only STAIRS doorways: ER v1 reaches it', () => {
        const [e] = presses;
        const gated = gatedBy(e);
        const level = e.obstacle.level;
        const own = (n) => n.startsWith(`level_${level}__`);
        const reachesPress = (start) => {
            const seen = new Set([start]);
            const queue = [start];
            while (queue.length) {
                const n = queue.shift();
                for (const x of regions[n].exits) {
                    if (!own(x.connected_region) || seen.has(x.connected_region)) continue;
                    if (gated.some((g) => g.from === n && g.to === x.connected_region)) continue;
                    seen.add(x.connected_region);
                    queue.push(x.connected_region);
                }
            }
            return seen.has(e.side);
        };
        const sides = [...new Set(gated.flatMap((g) => [g.from, g.to]))];
        const pressLess = sides.filter((n) => !reachesPress(n));
        expect(pressLess).toEqual(['level_20__r3c1']);
        // its doorways, by the class of the entity that makes them (an `out_` exit's own; an `in_L<n>` landing's
        // source entity in level n)
        const region = ATLAS.regions.find((g) => g.map_ref === level);
        const classOf = (id) => {
            const out = /^out_([a-z]+)_/.exec(id);
            if (out) return out[1];
            const [, n, x, y] = /^in_L(\d+)_(-?\d+)_(-?\d+)$/.exec(id);
            return MAP.levels.find((l) => l.level === Number(n)).entities.find((q) => q.x === Number(x) && q.y === Number(y)
                && Number(q.attrs?.to) === level).type;
        };
        const doors = region.exits.filter((x) => `level_${level}__${x.sub_region}` === pressLess[0])
            .map((x) => `${x.exit_id}:${classOf(x.exit_id)}`).sort();
        expect(doors).toEqual(['in_L13_96_32:stairsdown', 'out_stairsup_16_48:stairsup']);
        expect(doors.every((d) => /:stairs(up|down)$/.test(d))).toBe(true);
    });
});
