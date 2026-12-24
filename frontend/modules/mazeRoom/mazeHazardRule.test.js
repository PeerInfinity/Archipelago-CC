/**
 * mazeHazardRule — the lab export's VERIFIED hazard rule (⛓ CONTENT SETS HAZ-EXPORT-1; ⚖ the maintainer ebd669c7 Q2).
 *
 * Hand rooms through the REAL `rulesJsonOf` → `deriveExportAtlas` → `compileRegionAtlas`, the oracle's own semantics,
 * and every refusal that stays, by name. Each row names the mutant it catches; the as-built quotes the reds.
 */
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { HAZARD_LAW_MAX_AXIS, conditionItems } from './mazeHazardLaw.js';
import { HAZARD_ROOMS, ROOMS, room } from './mazeDerivationStatus.fixture.js';
import { MazeAtlasDerivationError, emptyMazeOverlay, rulesJsonOf } from './mazeAtlasDerivation.js';
import {
    HAZARD_RULE_MAX_LCM, HAZARD_RULE_MAX_STATES, hazardExportRules, hazardReachCells, hazardReachRule, readableHazards,
    verifyHazardRules, withHazardRule,
} from './mazeHazardRule.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
const TRUE = { rule: 'True_' };
const FALSE = { rule: 'False_' };
const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const linear = (cells) => ({ shape: 'linear', length: cells.length, tiles: cells.map(([x, y]) => ({ x, y })), cycleLength: 2 * (cells.length - 1) });

/* ── the export harness (mazeExportDerivedRules.test.js's, for N rooms and authored links) ── */
const markAll = (payloads) => ({
    ...emptyMazeOverlay(),
    rooms: Object.fromEntries(payloads.map((p, i) => [String(i), {
        locations: (p.items ?? []).map((_, item) => ({ item, name: `r${i}_loc_${item}`, vanilla_item: null })),
    }])),
});
const libraryOf = (payloads) => ({
    library_id: 'hazard-rule-row', name: 'hazard rule row',
    entries: payloads.map((payload, i) => ({ entry_id: `r${i}`, substrate: 'maze', payload })),
});
const sessionOf = (library, overlay) => ({ record: () => ({ library, overlay }), ops: () => [] });
function exportAll(payloads, links = []) {
    const overlay = { ...markAll(payloads), links };
    return rulesJsonOf(sessionOf(libraryOf(payloads.map(clone)), overlay), {}, { compileRegionAtlas });
}
function refusalOf(fn) {
    try { fn(); } catch (e) {
        if (e instanceof MazeAtlasDerivationError) return e.message;
        throw e;
    }
    return null;
}
/** Region 0's exported rules: exits by id, locations by tile. */
function exported(out) {
    const region = out.atlas.regions[0];
    return {
        exits: Object.fromEntries(region.exits.map((e) => [e.exit_id, e.access_rule ?? TRUE])),
        locations: Object.fromEntries(region.locations.map((l) => [`${l.tile[0]},${l.tile[1]}`, l.access_rule ?? TRUE])),
    };
}

/* ── the hand rooms ── */
const DOOR_LIB = { door_r: { id: 'door_r', name: 'red door', color: 'red', clear_set: [['key_red']] } };
const HAND = {
    /** A hazard bouncing along the only corridor: the far exit is never reached, however long you wait. */
    kill: clone(HAZARD_ROOMS.alongCorridor),
    /** A hazard crossing the corridor: waited out (only with the phase in the state and the LCM as the period). */
    crossing: clone(HAZARD_ROOMS.crossing),
    /** Two routes to the exit: the free top one carries a hazard along it; the bottom one passes the red door. */
    twoRoutes: room(['#######', 'P.....X', '#.###.#', '#.D...#', '#######'], { D: { obstacle: 'door_r' } },
        { obstacleLib: DOOR_LIB, hazards: [linear([[2, 1], [3, 1], [4, 1]])] }),
    /** The entrance reaches the location; an arrival at exit_b does not (a hazard between them). */
    arrivalCut: room(['#########', 'P.L....YX', '#########'], { Y: { exit: 'exit_b' } }, { hazards: [linear([[4, 1], [5, 1], [6, 1]])] }),
};
/** A one-floor room whose exit is linked ONE-WAY into `arrivalCut`'s exit_b: exit_b becomes an arrival. */
const FEEDER = room(['P.X', '###']);
const ARRIVAL_LINKS = [{ from: [1, 'exit_0'], to: [0, 'exit_b'], one_way: true }];

describe('⛓⛓ the hazard rule through the REAL export (hand rooms)', () => {
    /** ⛔ MUTANTS "hazard rule dropped" and "a tightening conjunct dropped": the engine says True_. */
    it('a hazard bouncing along the only corridor: the exit exports False_ (the engine alone says True_)', () => {
        const rules = exported(exportAll([HAND.kill]));
        expect(rules.exits).toEqual({ exit_0: FALSE });
    });

    /** ⛔ MUTANTS "wait bound 1, not the LCM" and "phase dropped from the state": the exit goes False_. */
    it('a hazard crossing the corridor is waited out: the exit exports the engine rule, byte for byte (True_)', () => {
        const rules = exported(exportAll([HAND.crossing]));
        expect(rules.exits).toEqual({ exit_0: TRUE });
        expect(rules.locations).toEqual({ '2,1': TRUE });
    });

    it('two routes: the hazard on the free route forces the key route — Has(key_red); without it, True_', () => {
        expect(exported(exportAll([HAND.twoRoutes])).exits).toEqual({ exit_0: has('key_red') });
        const bare = clone(HAND.twoRoutes);
        delete bare.hazards;
        expect(exported(exportAll([bare])).exits).toEqual({ exit_0: TRUE });
    });

    /** ⛔ MUTANT "OR for AND" over the starts: the location goes True_. */
    it('AND over the starts: a location the entrance reaches but a linked arrival does not exports False_', () => {
        const rules = exported(exportAll([HAND.arrivalCut, FEEDER], ARRIVAL_LINKS));
        expect(rules.locations).toEqual({ '2,1': FALSE });
        // from the entrance alone (no link) it is free
        expect(exported(exportAll([HAND.arrivalCut, FEEDER])).locations).toEqual({ '2,1': TRUE });
    });

    it('C0\'s pin room "hazard (moving, cyclic)" (readable since this slice) derives: the corridor is cut', () => {
        const sc = ROOMS.find((r) => r.name === 'hazard (moving, cyclic)').sc;
        const rules = exported(exportAll([sc]));
        expect(rules.exits).toEqual({ exit_0: FALSE });
        expect(rules.locations).toEqual({ '2,0': FALSE });
    });
});

describe('⛓ the oracle reads the panel\'s turn', () => {
    const reaches = (sc, x, y, from = null) => {
        const w = deserializeMazeWorld(clone(sc));
        return hazardReachCells(w, from ?? w.entrance, new Set(), readableHazards(w).hazards).cells.has(`${x},${y}`);
    };

    it('crossing: reached; along the corridor: not; with no hazards, both reached', () => {
        expect(reaches(HAND.crossing, 4, 1)).toBe(true);
        expect(reaches(HAND.kill, 4, 1)).toBe(false);
        expect(reaches({ ...clone(HAND.kill), hazards: [] }, 4, 1)).toBe(true);
    });

    it('a head-on swap is refused (Rule 2): a hazard ping-ponging over two cells seals the corridor', () => {
        // P(0,0) · hazard over (1,0)/(2,0) · X(3,0): entering (2,0) from (1,0) is head-on whenever the hazard is there
        const sc = room(['P..X', '####'], {}, { hazards: [linear([[1, 0], [2, 0]])] });
        expect(reaches(sc, 3, 0)).toBe(false);
        expect(reaches(sc, 1, 0)).toBe(true);
    });

    it('the generator\'s cycles bound the LCM, read off hazardPathGen', () => {
        expect(HAZARD_RULE_MAX_LCM).toBe(8);
        const w = deserializeMazeWorld(clone(HAND.twoRoutes));
        expect(readableHazards(w).lcm).toBe(4);
    });
});

describe('⛔ every refusal that stays, BY NAME', () => {
    const exportRefusal = (sc) => refusalOf(() => exportAll([sc]));

    it('an off-generator hazard (shape, length, cycle) refuses by name, with the hazard and its cell', () => {
        const line = room(['P...X', '#####'], {}, { hazards: [{ shape: 'line', length: 1, tiles: [{ x: 2, y: 0 }], cycleLength: 2 }] });
        expect(exportRefusal(line)).toMatch(/moving_hazard \(1 at \[2,0\] — hazard 0 is not one hazardPathGen makes: computeCycleLength: unknown shape 'line'\)/);
        const four = room(['P.....X', '#######'], {}, { hazards: [linear([[1, 0], [2, 0], [3, 0], [4, 0]])] });
        expect(exportRefusal(four)).toMatch(/linear length must be 2\/3\/5, got 4/);
        const cycle = room(['P...X', '#####'], {}, { hazards: [{ ...linear([[1, 0], [2, 0], [3, 0]]), cycleLength: 6 }] });
        expect(exportRefusal(cycle)).toMatch(/cycleLength 6, the generator's is 4 for a linear of 3/);
        for (const sc of [line, four, cycle]) expect(exportRefusal(sc)).toMatch(/⛔ REFUSED by name/);
    });

    it(`an axis over ${HAZARD_LAW_MAX_AXIS} items refuses by name, with its size`, () => {
        const items = Array.from({ length: HAZARD_LAW_MAX_AXIS + 2 }, (_, i) => `item_${i}`);
        const sc = room(['#.###', 'P.D.X', '#.###'], { D: { obstacle: 'door_big' } },
            { obstacleLib: { door_big: { id: 'door_big', name: 'big', color: 'grey', clear_set: [items] } }, hazards: HAND.crossing.hazards });
        expect(exportRefusal(sc)).toMatch(new RegExp(`moving_hazard \\(1 — .*axis ${HAZARD_LAW_MAX_AXIS + 2} > ${HAZARD_LAW_MAX_AXIS}\\)`));
    });

    it('a priced room refuses (C0\'s priced row, and the rule itself)', () => {
        const priced = { ...clone(HAND.crossing), action_lib: { sword: { item: 'Sword', primitive: 'strike', condition: 'strikes' } } };
        expect(exportRefusal(priced)).toMatch(/moving_hazard \(1 — priced room: refuse/);
        expect(hazardReachRule(deserializeMazeWorld(priced)).refusal.detail).toMatch(/the room is priced/);
    });

    it(`a search past its state cap refuses with its numbers (cap ${HAZARD_RULE_MAX_STATES})`, () => {
        const w = deserializeMazeWorld(clone(HAND.crossing));
        expect(hazardReachCells(w, w.entrance, new Set(), readableHazards(w).hazards, { maxStates: 5 })).toMatchObject({ capped: true });
    });
});

describe('a lock with a condition the law cannot read', () => {
    const REACH = { rule: 'CanReachRegion', args: { region_name: 'Far' } };
    const TWO = { rule: 'Has', args: { item_name: 'Coin', count: 2 } };
    const gate = (id, clear_rule) => ({ [id]: { id, clear_set_type: 'rule', clear_rule } });
    /** A corridor with the lock `rule`, and `hazards` behind it. */
    const corridor = (rule, hazards) => room(['P.K......X', '##########'], { K: { obstacle: 'gate_k' } }, { obstacleLib: gate('gate_k', rule), hazards });
    const BLOCKS = [linear([[5, 0], [6, 0], [7, 0]])];
    const AWAY = [linear([[1, 1], [2, 1], [3, 1]])];
    const AWAY_LAYOUT = (rule) => room(['P...K...X', '#...#####'], { K: { obstacle: 'gate_k' } }, { obstacleLib: gate('gate_k', rule), hazards: AWAY });
    const far = (payload) => exported(exportAll([payload])).exits.exit_0;
    /** Is `rule` true with exactly the conditions `met`? By hand, apart from the export's own reading. */
    const holds = (rule, met) => (rule.rule === 'And' ? rule.children.every((c) => holds(c, met))
        : rule.rule === 'Or' ? rule.children.some((c) => holds(c, met))
            : rule.rule === 'True_' || (rule.rule !== 'False_' && met.includes(JSON.stringify(rule))));

    it.each([['a region to reach', REACH], ['two of an item', TWO], ['both items of a list', { rule: 'HasAll', args: { item_names: ['A', 'B'] } }],
        // ⛓ lab-and-or-args: the law reads these two; the export has written their parts under `children` before it looks.
        ['an And with its parts under args', { rule: 'And', args: { rules: [has('A'), has('B')] } }, { rule: 'And', children: [has('A'), has('B')] }],
        ['an Or with its parts under args', { rule: 'Or', args: { rules: [has('A'), has('B')] } }, { rule: 'Or', children: [has('A'), has('B')] }]])(
        'exports, with the real condition in the rule: %s', (_, rule, asExported = rule) => {
            expect(far(AWAY_LAYOUT(rule))).toEqual(asExported);
            expect(JSON.stringify(exportAll([AWAY_LAYOUT(rule)]).rules)).not.toContain('\u00a7');
        });

    it('a hazard that blocks for good behind the lock is still found', () => {
        expect(holds(far(corridor(REACH, BLOCKS)), [JSON.stringify(REACH)])).toBe(false);
    });

    it('the verification sees the condition met: the engine\'s rule alone is looser there', () => {
        const { swap, swapIn } = conditionItems();
        const h = hazardReachRule(swapIn(deserializeMazeWorld(clone(corridor(REACH, BLOCKS)))));
        expect(verifyHazardRules(h, [['9,0', swap(REACH), 'exit']])).toHaveLength(1);
        expect(verifyHazardRules(h, [['9,0', REACH, 'exit']]), 'as it stands it counts as unmet: nothing is checked').toEqual([]);
    });

    it('the same condition on two locks is one item', () => {
        const items = conditionItems();
        const world = items.swapIn({ obstacleLib: { ...gate('a', REACH), ...gate('b', clone(REACH)), ...gate('c', TWO) } });
        expect(world.obstacleLib.a.clear_rule).toEqual(world.obstacleLib.b.clear_rule);
        expect(world.obstacleLib.c.clear_rule).not.toEqual(world.obstacleLib.a.clear_rule);
        const two = room(['P..K..Q..X', '#...######'], { K: { obstacle: 'gate_k' }, Q: { obstacle: 'gate_q' } },
            { obstacleLib: { ...gate('gate_k', REACH), ...gate('gate_q', clone(REACH)) }, hazards: AWAY });
        expect(holds(far(two), [JSON.stringify(REACH)])).toBe(true);
        expect(holds(far(two), [])).toBe(false);
    });

    it('a condition inside an Or', () => {
        const rule = { rule: 'Or', children: [has('Key'), { rule: 'And', children: [REACH, TWO] }] };
        expect(conditionItems().swap(rule).children[0], 'the part the law reads stays its own item').toEqual(has('Key'));
        const out = far(AWAY_LAYOUT(rule));
        const [key, reach, two] = [has('Key'), REACH, TWO].map((c) => JSON.stringify(c));
        for (const [met, open] of [[[], false], [[key], true], [[reach], false], [[two], false], [[reach, two], true]]) expect(holds(out, met), met.join()).toBe(open);
    });

    it('conditions count towards the most items a room may have', () => {
        const many = { rule: 'And', children: Array.from({ length: HAZARD_LAW_MAX_AXIS + 1 }, (_, i) => ({ rule: 'CanReachRegion', args: { region_name: `R${i}` } })) };
        expect(refusalOf(() => exportAll([AWAY_LAYOUT(many)]))).toMatch(new RegExp(`axis ${HAZARD_LAW_MAX_AXIS + 1} > ${HAZARD_LAW_MAX_AXIS}`));
        expect(refusalOf(() => exportAll([AWAY_LAYOUT({ ...many, children: many.children.slice(1) })]))).toBeNull();
    });

    it('an engine rule with a condition no lock holds refuses by name: the verification could not see it met', () => {
        const engine = { exits: new Map([['exit_0', { rule: 'Or', children: [has('Key'), TWO] }]]), locations: new Map(), mode: 'path' };
        expect(hazardExportRules(clone(AWAY_LAYOUT(REACH)), engine).refusals[0].detail).toMatch(/no lock of the room holds: .*"Coin"/);
    });

    it('a room without hazards, and one the law reads, are as they were', () => {
        const plain = AWAY_LAYOUT(REACH);
        delete plain.hazards;
        const engine = { exits: new Map([['exit_0', REACH]]), locations: new Map(), mode: 'path' };
        expect(hazardExportRules(plain, engine)).toBe(engine);
        const read = new Map([['exit_0', has('Key')]]);
        expect(hazardExportRules(clone(AWAY_LAYOUT(has('Key'))), { ...engine, exits: read }).exits).toEqual(read);
    });
});

describe('⛓ the verification and the conjunct', () => {
    it('the verifier names a rule that holds where the room does not reach', () => {
        const w = deserializeMazeWorld(clone(HAND.kill));
        const h = hazardReachRule(w);
        expect(verifyHazardRules(h, [['4,1', h.rules.get('4,1'), 'exit']])).toEqual([]);
        expect(verifyHazardRules(h, [['4,1', TRUE, 'exit "exit_0"']])).toEqual(['exit "exit_0" holds under {} and the room does not reach it']);
    });

    it('the export step rewrites the engine\'s rule with the hazard rule (the verifier then runs on that)', () => {
        const w = deserializeMazeWorld(clone(HAND.kill));
        const engine = { exits: new Map([['exit_0', TRUE]]), locations: new Map(), mode: 'path' };
        expect(hazardExportRules(clone(HAND.kill), engine).exits.get('exit_0')).toEqual(FALSE);
        expect(w.hazards.length).toBe(1);
    });

    it('the conjunct is dropped only when it cannot tighten; an off-axis item keeps it', () => {
        const axis = ['key_red'];
        const invs = [new Set(), new Set(['key_red'])];
        expect(withHazardRule(has('key_red'), has('key_red'), axis, invs)).toEqual(has('key_red'));
        expect(withHazardRule(TRUE, has('key_red'), axis, invs)).toEqual(has('key_red'));
        expect(withHazardRule(has('key_red'), TRUE, axis, invs)).toEqual(has('key_red'));
        // ⛔ the engine names an item off the axis: the tightening cannot be checked, so the conjunct stays
        expect(withHazardRule(has('Feather'), FALSE, axis, invs)).toEqual({ rule: 'And', children: [has('Feather'), FALSE] });
    });
});
