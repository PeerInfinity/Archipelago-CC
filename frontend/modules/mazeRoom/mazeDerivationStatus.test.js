/**
 * mazeDerivationStatus — every verdict PINNED to the engine (content sets C0; the tile designer's conditions,
 * 2026-12-05).
 *
 * Each pin room (the derivability census's hand rooms, copied in `mazeDerivationStatus.fixture.js`, plus C0's) is
 * run through the census harness: the rule extractor against an exhaustive `step` BFS, per target per inventory.
 * The law is NEVER LOOSER THAN THE LABEL:
 *   derives  → the room measures DERIVES
 *   stricter → DERIVES or STRICTER
 *   refuse   → anything (a refuse-labelled room that measures DERIVES is LISTED, so a stale refuse is visible)
 * An engine change that moves a verdict fails here, and the table is updated in the same slice.
 *
 * Measured runtime: the whole set runs in well under a second in node (the census's 42 rooms: 142 ms), so this is a
 * default-tier test.
 */

import { describe, expect, it } from 'vitest';

import { deserializeMazeWorld, extractPathsAndObstacles } from './mazeRoomEngine.js';
import { findPath, planItemActions } from './mazeAutopather.js';
import {
    DERIVATION_FEATURES, DERIVATION_VERDICTS, DerivationStatusError, MAZE_DERIVATION_STATUS, UNMODELLED_FEATURES,
    derivationContext, derivationStatus, isCountedRule, isGatedEntry, mazeFeaturesOf, mazeFeaturesOfRecord,
} from './mazeDerivationStatus.js';
import { C0_ROOMS, HAZARD_ROOMS, PINS, ROOMS, census, derive, room, truthCells } from './mazeDerivationStatus.fixture.js';
import { MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import { seedlingDerivedRooms } from './mazeFeatureCensus.testkit.js';

/** ⛓ The measured engine verdicts each label allows (`null` = anything). */
export const ALLOWED = Object.freeze({
    derives: ['DERIVES'],
    stricter: ['DERIVES', 'STRICTER'],
    refuse: null,
});

const ALL_ROOMS = [...ROOMS, ...C0_ROOMS];
const roomNamed = (n) => ALL_ROOMS.find((r) => r.name === n);

/** Every pin room measured once: `{name, priced, enginePriced, verdict}`. */
const MEASURED = Object.keys(PINS).map((name) => {
    const r = roomNamed(name);
    const world = deserializeMazeWorld(r.sc);
    const extracted = (() => { try { return extractPathsAndObstacles(world, { regionId: 'r' }); } catch { return null; } })();
    const targets = extracted ? [...extracted.exits, ...extracted.locations] : [];
    return {
        name,
        priced: derivationContext(r.sc).priced,
        /** ⛓ The ENGINE's branch, observed: a priced extraction stamps `access_rule` on its targets. */
        enginePriced: extracted ? (targets.length ? targets.some((t) => 'access_rule' in t) : null) : 'refused',
        censusPriced: derive(world).priced ?? null,
        verdict: census(world).verdict,
    };
});
const measuredOf = (n) => MEASURED.find((m) => m.name === n);

/** The rows a pin room pins, resolved: `{room, feature, ctx, cond, status, measured}`. */
const PINNED = Object.entries(PINS).flatMap(([name, rows]) => rows.map(([feature, cond = {}]) => {
    const m = measuredOf(name);
    return { room: name, feature, ctx: m.priced ? 'priced' : 'unpriced', cond, status: derivationStatus(feature, { priced: m.priced, ...cond }), measured: m.verdict };
}));

/** ⛓ The label order, least trusting last: a room is held to the worst label of the features it carries. */
const TRUST = ['derives', 'stricter', 'refuse'];
const worst = (verdicts) => verdicts.reduce((a, b) => (TRUST.indexOf(b) > TRUST.indexOf(a) ? b : a), 'derives');
/** Per pin room: `{room, label (the worst), measured, rows}`. A row is PINNED by a room whose worst label is its own. */
const BY_ROOM = Object.keys(PINS).map((room) => {
    const rows = PINNED.filter((p) => p.room === room);
    return { room, label: worst(rows.map((p) => p.status.verdict)), measured: measuredOf(room).verdict, rows };
});
const PINNING = BY_ROOM.flatMap((r) => r.rows.filter((p) => p.status.verdict === r.label));

/** ⛓ A refuse-labelled pin that measures DERIVES (listed, never hidden): the stale refuses. */
const STALE_REFUSES = [
    'held door, no presser (unpriced) :: held_door',
    'rope, no action (unpriced) :: rope',
    'pole, no action (unpriced) :: light_pole',
    'hazard (moving, cyclic) (priced) :: moving_hazard',
    'hazard on an item-action world :: moving_hazard',
];

describe('the table', () => {
    /** ⛓ F4: a side of a condition may be another condition. */
    const leavesOf = (r) => (r.condition ? [...leavesOf(r.true), ...leavesOf(r.false)] : [r]);
    it('every row is {unpriced, priced}, each a verdict row or a boolean condition over two (nested or not)', () => {
        for (const [id, entry] of Object.entries(MAZE_DERIVATION_STATUS)) {
            expect(Object.keys(entry).sort(), id).toEqual(['priced', 'unpriced']);
            for (const r of Object.values(entry)) {
                for (const l of leavesOf(r)) {
                    expect(DERIVATION_VERDICTS, id).toContain(l.verdict);
                    expect(typeof l.why === 'string' && l.why.length > 0, id).toBe(true);
                }
            }
        }
        expect(DERIVATION_FEATURES).toEqual(Object.keys(MAZE_DERIVATION_STATUS));
    });

    it('every verdict word is used, and the maze edit half names only rows the table holds', () => {
        const used = new Set(Object.values(MAZE_DERIVATION_STATUS).flatMap((e) => Object.values(e)
            .flatMap((r) => leavesOf(r).map((l) => l.verdict))));
        expect([...used].sort()).toEqual([...DERIVATION_VERDICTS].sort());
        for (const half of Object.values(MAZE_FEATURE_REALISATIONS)) expect(DERIVATION_FEATURES).toContain(half.derivation);
    });

    it('the unmodelled features are not_derivable in both contexts and have no maze edit half', () => {
        for (const id of UNMODELLED_FEATURES) {
            expect(derivationStatus(id, { priced: false }).verdict).toBe('not_derivable');
            expect(derivationStatus(id, { priced: true }).verdict).toBe('not_derivable');
            expect(Object.values(MAZE_FEATURE_REALISATIONS).map((h) => h.derivation)).not.toContain(id);
        }
    });

    it('the accessor refuses by name: an unknown feature, a missing context, a missing condition', () => {
        expect(() => derivationStatus('dragon', { priced: false })).toThrow(DerivationStatusError);
        expect(() => derivationStatus('dragon', { priced: false })).toThrow(/"dragon" is not a feature the table covers/);
        expect(() => derivationStatus('door', {})).toThrow(/needs the room context `\{priced: boolean\}`/);
        expect(() => derivationStatus('rule_gate', { priced: true })).toThrow(/depends on `counted`; pass it as a boolean/);
        expect(() => derivationStatus('entry_gate', { priced: true, gated: 'yes' })).toThrow(/depends on `gated`/);
        expect(() => derivationStatus('arrow_trap', { priced: true })).toThrow(/depends on `carried`; pass it as a boolean/);
        for (const priced of [true, false]) expect(() => derivationStatus('pulser', { priced })).toThrow(/depends on `carried`/);
        expect(() => derivationStatus('pulser', { priced: false, carried: false })).toThrow(/depends on `byLock`/);
        expect(() => derivationStatus('block_kind', { priced: true })).toThrow(/depends on `knocked`; pass it as a boolean/);
        expect(derivationStatus('rule_gate', { priced: false })).toMatchObject({ verdict: 'derives', context: 'unpriced' });
        expect(derivationStatus('rule_gate', { priced: true, counted: true })).toMatchObject({ verdict: 'refuse', context: 'priced' });
        expect(derivationStatus('door', { priced: true }).census).toMatch(/tile derivability census, 2026-12-05/);
    });

    it('the condition helpers read the record shapes', () => {
        expect(isCountedRule({ rule: 'Has', args: { item_name: 'S', count: 2 } })).toBe(true);
        expect(isCountedRule({ rule: 'Or', children: [{ rule: 'Has', args: { item_name: 'A' } }, { rule: 'Has', args: { item_name: 'S', count: 2 } }] })).toBe(true);
        expect(isCountedRule({ rule: 'Has', args: { item_name: 'S' } })).toBe(false);
        expect(isGatedEntry({ x: 0, y: 0, dir: 'E', gate: 'climb' })).toBe(true);
        expect(isGatedEntry({ x: 0, y: 0, dir: 'E', gate: null })).toBe(false);
    });
});

describe('the room context is the ENGINE\'s branch', () => {
    it('derivationContext agrees with the branch the extractor took, on every pin room', () => {
        const disagree = MEASURED.filter((m) => m.enginePriced !== 'refused' && m.enginePriced !== null && m.enginePriced !== m.priced);
        expect(disagree).toEqual([]);
        // and with the census harness's own reading, on every room
        expect(MEASURED.filter((m) => m.enginePriced !== 'refused' && m.censusPriced !== m.priced)).toEqual([]);
        expect(MEASURED.filter((m) => m.enginePriced === 'refused').map((m) => m.name)).toEqual(['counted rule (priced: + a button)']);
    });

    it('a not_applicable context cannot occur: the minimal room carrying that feature is priced', () => {
        const notApplicable = Object.entries(MAZE_DERIVATION_STATUS).filter(([, e]) => e.unpriced.verdict === 'not_applicable').map(([id]) => id);
        expect(notApplicable.sort()).toEqual(['block_kind', 'button', 'latching_button', 'strike_action']);
        for (const id of notApplicable) {
            const pinned = PINNED.filter((p) => p.feature === id);
            expect(pinned.length, id).toBeGreaterThan(0);
            for (const p of pinned) expect(p.ctx, `${p.room} :: ${id}`).toBe('priced');
        }
    });
});

describe('never looser than the label', () => {
    it('every pin room measures inside what its worst label allows', () => {
        const bad = BY_ROOM.filter((r) => ALLOWED[r.label] !== null && !ALLOWED[r.label].includes(r.measured))
            .map((r) => `${r.room} (worst label ${r.label} of ${r.rows.map((p) => `${p.feature}:${p.status.verdict}`).join(', ')}), measured ${r.measured}`);
        expect(bad).toEqual([]);
    });

    it('the refuse-labelled rooms that measure DERIVES are exactly the listed ones (a stale refuse stays visible)', () => {
        const stale = PINNING.filter((p) => p.status.verdict === 'refuse' && p.measured === 'DERIVES').map((p) => `${p.room} :: ${p.feature}`);
        expect(stale.sort()).toEqual([...STALE_REFUSES].sort());
    });

    it('every row with a measurable verdict is pinned by ≥1 room in its context (and condition)', () => {
        const missing = [];
        for (const [id, entry] of Object.entries(MAZE_DERIVATION_STATUS)) {
            for (const ctx of ['unpriced', 'priced']) {
                const casesOf = (r, cond = {}) => (r.condition
                    ? [true, false].flatMap((v) => casesOf(r[v], { ...cond, [r.condition]: v })) : [[cond, r]]);
                const cases = casesOf(entry[ctx]);
                for (const [cond, leaf] of cases) {
                    if (leaf.verdict === 'not_applicable' || leaf.verdict === 'not_derivable') continue;
                    const hit = PINNING.some((p) => p.feature === id && p.ctx === ctx
                        && Object.entries(cond).every(([k, v]) => p.cond[k] === v));
                    if (!hit) missing.push(`${id} ${ctx} ${JSON.stringify(cond)}`);
                }
            }
        }
        expect(missing).toEqual([]);
    });

    it('the measured corrections hold (quoted in the as-built)', () => {
        expect(measuredOf('arrow trap, no source (always armed) — path mode').verdict).toBe('LOOSER');
        expect(measuredOf('arrow trap, no source + a walled button (priced)').verdict).toBe('DERIVES');
        expect(measuredOf('sided opener: arrival is the probe (L19 stairs)').verdict).toBe('STRICTER');
        expect(measuredOf('sided opener: probe side, come back (priced)').verdict).toBe('STRICTER');
        expect(measuredOf('two pulls in a row (priced)').verdict).toBe('STRICTER');
        expect(measuredOf('pull onto an island across the only corridor (non-monotone)').verdict).toBe('LOOSER+STRICTER');
        expect(measuredOf('pull island (priced)').verdict).toBe('LOOSER+STRICTER');
        expect(measuredOf('counted rule (priced: + a button)').verdict).toBe('REFUSES');
    });
});

describe('moving hazards are measured against the RUNTIME, which `step` does not see', () => {
    const tile = (x, y) => ({ kind: 'tile', x, y });
    it('a hazard crossing the corridor is waited out; one bouncing along it blocks the far side', () => {
        const crossing = deserializeMazeWorld(HAZARD_ROOMS.crossing);
        expect(findPath(crossing, { x: 0, y: 1 }, tile(4, 1), { hazards: crossing.hazards, allowWait: true })).not.toBeNull();
        const along = deserializeMazeWorld(HAZARD_ROOMS.alongCorridor);
        expect(findPath(along, { x: 0, y: 1 }, tile(4, 1), { hazards: along.hazards, allowWait: true })).toBeNull();
        // …while the extractor, which reads `step`, prices the far exit as free: LOOSER than the runtime.
        const ex = extractPathsAndObstacles(along, { regionId: 'r' });
        expect(ex.exits.length).toBe(1);
        expect(ex.exits[0].paths.length).toBeGreaterThan(0);
        // ⛓ HAZ-EXPORT-1: so the unpriced row derives only through the export's VERIFIED hazard rule (`mazeHazardRule`).
        expect(derivationStatus('moving_hazard', { priced: false }).verdict).toBe('derives');
        expect(derivationStatus('moving_hazard', { priced: false }).why).toMatch(/verified per export/);
    });

    it('the runtime refuses an item-action world with hazards by name (the priced row\'s reason)', () => {
        const w = deserializeMazeWorld(C0_ROOMS.find((r) => r.name === 'hazard on an item-action world').sc);
        const state = { player_pos: { x: 0, y: 0 } };
        expect(() => planItemActions(w, state, tile(6, 0))).toThrow(/item-action world has hazards/);
        expect(derivationStatus('moving_hazard', { priced: true }).verdict).toBe('refuse');
    });
});

describe('the committed corpus', () => {
    const corpus = seedlingDerivedRooms();

    it('reads the Seedling-derived rooms from the committed presets', () => expect(corpus.length).toBe(125));

    it('every room carrying a rope or a light pole is priced (design-11: no lane silenced in path mode)', () => {
        const withRope = corpus.filter((pp) => mazeFeaturesOf(pp).some((f) => f === 'rope' || f === 'light_pole'));
        expect(withRope.length).toBe(6);
        expect(withRope.filter((pp) => !derivationContext(pp).priced)).toEqual([]);
    });

    it('mazeFeaturesOf / mazeFeaturesOfRecord read the edit half (no second list)', () => {
        const census = new Map();
        for (const pp of corpus) for (const f of mazeFeaturesOf(pp)) census.set(f, (census.get(f) ?? 0) + 1);
        // rule_gate 82→83 (train 311, rule T on every trap): +1 = maze room level_108__r2c0, whose tongue gates cut the AP sub-region level_108__r14c8.
        // rule_gate 83→86 (tile-maze-obstacle-memory): the remembered chests of L17, L36 and L90, whose shut sides ask for the chest's own name.
        // ⛓ rules-near-side-fixes: rule_gate 86→85: maze room L102 loses its one rule gate, the stairs back to level_101__r4c9, now free (⚖ the maintainer 2026-12-21).
        expect(Object.fromEntries([...census].sort())).toEqual({
            // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates; measured at the tip): entry_gate 50 -> 51, level_98__r2c4 carries the K-b′ entry gate.
            // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): entry_gate 51 -> 52, interior_exit 126 -> 125, rule_gate 85 -> 86 (its water asks for the Swim), L94 is one level world.
            arrow_trap: 5, block_kind: 10, block_sink: 8, breakable_rock: 12, button: 14, entry_gate: 52, held_door: 6,
            interior_exit: 125, latching_button: 2, lava_pull: 4, light_pole: 4, one_sided_lock: 14, rope: 2, rule_gate: 86,
            strike_action: 17,
        });
        expect(mazeFeaturesOfRecord({ kind: 'lib', name: 'obstacleLib' }, { kind: 'pole', activates: 'x' })).toEqual(['light_pole']);
        expect(mazeFeaturesOfRecord({ kind: 'lib', name: 'obstacleLib' },
            { clear_set_type: 'rule', clear_rule: { rule: 'True_' }, events: [{ name: 'e', side: 'r', probe: 'S' }] }))
            .toEqual(['rule_gate', 'one_sided_lock']);
    });
});

/** ⛔ MUTANT: the start's own exit is exempt from "a move onto an exit leaves the room" (as the engine's search has it). */
describe('the census\'s walk (`truthCells`) is play\'s', () => {
    it('stepping back onto the exit the player came in by leaves the room: the button across it is never pressed', () => {
        const parts = [
            { b: { button: 'button_A' }, D: { obstacle: 'door_A' }, S: { exit: 'start' }, E: { exit: 'end' } },
            { buttonLib: { button_A: { kind: 'button', holds: 'sw_A', latch: {} } }, obstacleLib: { door_A: { id: 'door_A', name: 'D', kind: 'door', clear_set: [['sw_A']] } } },
        ];
        const cells = (rows, entrance) => truthCells(deserializeMazeWorld({ ...room(rows, ...parts), entrance }), new Set()).cells;
        // the button west of the start exit, the door east of it
        const at = { x: 2, y: 1 };
        expect(cells(['#######', '#bS.DE#', '#######'], at).has('5,1')).toBe(false);
        // the same room with a way round the start exit
        expect(cells(['#######', '#bS.DE#', '#...###', '#######'], at).has('5,1')).toBe(true);
    });
});
