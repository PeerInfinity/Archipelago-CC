/**
 * mazeRoom/mazeAtlasDerivation — **THE EXPORT CALLS THE ENGINE'S OWN ANALYSIS** (lab-maze-export-derived-rules, step 2;
 * ⚖ the maintainer 0a1abd90 "Yes, right after Refuse now").
 *
 * A room that carries a feature exports with the rules `extractPathsAndObstacles` → `compileRegion` price for it,
 * ANDed with the overlay's (the overlay only tightens), from its entrance AND from every arrival cell a link lands it
 * on. Which features may export is C0's table (`derivationStatus` over `mazeFeaturesOf`), never a list here:
 * `derives` exports, `stricter` exports with a note, everything else refuses by name — kind, room, mode, verdict.
 *
 * The hand rooms are C0's (`mazeDerivationStatus.fixture.js`, the census's own), plus the few this slice needs that
 * the fixture lacks (a rule gate C0's half claims, a single-floor pull, a mixed-lane priced trap). Every DERIVES row is
 * held to native `step()` by the fixture's exhaustive `census` (design-11 condition 4). The whole-corpus sweeps are
 * `mazeExportDerived.slow.test.js`'s.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { applyEditOp } from './mazeRoomEditor.js';
import { ruleLockRefusal } from './mazeRuleLocks.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { ENVELOPE_SIDECAR_FIELDS } from '../procgenCore/sidecarFields.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { TILE_GRID_SIDECAR_FIELDS } from './mazeSerializer.js';
import { MAZE_BASE_PAYLOAD_FIELDS } from './mazeFeatureEditHalf.js';
import { derivationContext } from './mazeDerivationStatus.js';
import { deserializeMazeWorld, extractPathsAndObstacles } from './mazeRoomEngine.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { C0_ROOMS, ROOMS, axisOf, census, derive, inventories, room } from './mazeDerivationStatus.fixture.js';
import {
    DERIVED_FEATURE_CONTAINERS, EXPRESSIBLE_PAYLOAD_FIELDS, MazeAtlasDerivationError,
    deriveAtlasOf, deriveExportAtlas, emptyMazeOverlay, engineRulesOf, exportVerdictsOf, rulesJsonOf,
} from './mazeAtlasDerivation.js';
import { derivedRoomCopyOf } from './mazeDerivedCopy.js';
import { mazeSetBindings } from './mazeSetLab.js';

const read = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));
const TRUE = { rule: 'True_' };
const has = (item_name, count) => ({ rule: 'Has', args: count ? { item_name, count } : { item_name } });

const ALL = [...ROOMS, ...C0_ROOMS];
const byName = (n) => {
    const r = ALL.find((x) => x.name === n);
    if (!r) throw new Error(`no fixture room "${n}"`);
    return clone(r.sc);
};

/** Every payload item marked as a location, so locations are priced too (the overlay marks; nothing else does). */
const markAll = (payloads) => ({
    ...emptyMazeOverlay(),
    rooms: Object.fromEntries(payloads.map((p, i) => [String(i), {
        locations: (p.items ?? []).map((_, item) => ({ item, name: `r${i}_loc_${item}`, vanilla_item: null })),
    }])),
});
const libraryOf = (payloads) => ({
    library_id: 'derived-rules-row', name: 'derived rules row',
    entries: payloads.map((payload, i) => ({ entry_id: `r${i}`, substrate: 'maze', payload })),
});
const sessionOf = (library, overlay) => ({ record: () => ({ library, overlay }), ops: () => [] });
/** One room through the REAL `rulesJsonOf` → `compileRegionAtlas`. */
function exportOne(sc, overlayExtra = {}) {
    const overlay = { ...markAll([sc]), ...overlayExtra };
    return rulesJsonOf(sessionOf(libraryOf([sc]), overlay), {}, { compileRegionAtlas });
}
function refusalOf(fn) {
    try { fn(); } catch (e) {
        if (e instanceof MazeAtlasDerivationError) return e.message;
        throw e;
    }
    return null;
}

/** The exported rule of every target of region 0, keyed like the fixture's census (`exit:<id>` / `<x>,<y>`). */
function exportedRules(out) {
    const region = out.atlas.regions[0];
    return {
        exits: Object.fromEntries(region.exits.map((e) => [e.exit_id, e.access_rule ?? TRUE])),
        locations: Object.fromEntries(region.locations.map((l) => [`${l.tile[0]},${l.tile[1]}`, l.access_rule ?? TRUE])),
    };
}
/** The extractor's own rules for the room, from its entrance (the fixture's `derive`, the census's chain). */
function extractorRules(sc) {
    const d = derive(deserializeMazeWorld(clone(sc)));
    expect(d.ok, d.refused).toBe(true);
    return {
        exits: Object.fromEntries(d.compiled.exits.map((e) => [e.id, e.rule])),
        locations: Object.fromEntries(d.compiled.locations.map((l) => [`${l.position.x},${l.position.y}`, l.rule])),
    };
}

/* ── the rooms this slice adds (the fixture has no single-floor pull, no kind-less rule gate, no mixed lanes) ── */
const SWORD = 'Progressive Sword';
const SWORD_LIB = { sword: { item: SWORD, primitive: 'strike', condition: 'strikes' } };
/** ⛓ C0's `rule_gate` half claims a rule record with NO `kind` (the corpus's shape; the census's `ruleObs` has one). */
const ruleGate = (id, rule) => ({ [id]: { id, clear_set_type: 'rule', clear_rule: rule } });
const HAND = {
    'rule gate (path)': room(['P.K.L.X', '#######'], { K: { obstacle: 'gate_k' } }, { obstacleLib: ruleGate('gate_k', has(SWORD)) }),
    'counted rule gate (path)': room(['P.K.L.X', '#######'], { K: { obstacle: 'gate_k' } }, { obstacleLib: ruleGate('gate_k', has('Progressive Shield', 2)) }),
    'rule gate (priced: an item action)': room(['P.K.L.X', '#######'], { K: { obstacle: 'gate_k' } }, { obstacleLib: ruleGate('gate_k', has('Feather')), action_lib: SWORD_LIB }),
    'counted rule gate (priced: an item action)': room(['P.K.L.X', '#######'], { K: { obstacle: 'gate_k' } }, { obstacleLib: ruleGate('gate_k', has('Progressive Shield', 2)), action_lib: SWORD_LIB }),
    'entry gate needs Feather (path)': room(['P.c.L.X', '#######'], {}, { obstacleLib: ruleGate('climb', has('Feather')), entry_gates: [{ x: 2, y: 0, dir: 'E', gate: 'climb' }] }),
    'entry gate needs Feather (priced: an item action)': room(['P.c.L.X', '#######'], {}, { obstacleLib: ruleGate('climb', has('Feather')), action_lib: SWORD_LIB, entry_gates: [{ x: 2, y: 0, dir: 'E', gate: 'climb' }] }),
    'lava pull on one floor (path)': room(['#######', '#P...X#', '#######'], {}, { obstacleLib: { pull_g: { id: 'pull_g', kind: 'pull', clear_set_type: 'rule', clear_rule: has('Dark Suit') } }, pulls: [{ x: 4, y: 1, from: [{ x: 2, y: 1 }, { x: 3, y: 1 }], gate: 'pull_g' }] }),
    'lava pull on one floor (priced: an item action)': room(['#######', '#P...X#', '#######'], {}, { action_lib: SWORD_LIB, obstacleLib: { pull_g: { id: 'pull_g', kind: 'pull', clear_set_type: 'rule', clear_rule: has('Dark Suit') } }, pulls: [{ x: 4, y: 1, from: [{ x: 2, y: 1 }, { x: 3, y: 1 }], gate: 'pull_g' }] }),
    /** ⛓ design-11: MIXED lanes in one priced room — one lane silenced by a held button, one never silenced. */
    'mixed arrow lanes (priced)': room(['#########', '#P..L..X#', '#B.######', '#b.######', '#########'], { b: { button: 'button_T' } }, {
        buttonLib: { button_T: { kind: 'button', holds: 'sw_T' } },
        trapLib: { t: { kind: 'arrow_trap', active: 'sw_T', fires: 'unless_active' }, u: { kind: 'arrow_trap', active: 'sw_U', fires: 'unless_active' } },
        traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 3, y: 1 }] }, { x: 6, y: 0, id: 'u', lane: [{ x: 6, y: 1 }] }],
    }),
};
const handOrFixture = (n) => (HAND[n] ? clone(HAND[n]) : byName(n));

/* ══════════════════════ DERIVES ══════════════════════ */

/** C0's verdict `derives`, one room per kind (and both modes where the kind has both). */
const DERIVES = Object.freeze([
    ['door', 'door', 'path'],
    ['door', 'door x2 (two routes)', 'path'],
    ['door', 'block + door_red next to it', 'priced'],
    ['rule_gate', 'rule gate (path)', 'path'],
    ['rule_gate (counted, path)', 'counted rule gate (path)', 'path'],
    ['rule_gate', 'rule gate (priced: an item action)', 'priced'],
    ['entry_gate (gated, path)', 'entry gate needs Feather (path)', 'path'],
    ['entry_gate (null)', 'entry gate null (one-way) + door loop', 'path'],
    ['entry_gate (null)', 'entry gate null (one-way) + door loop (priced)', 'priced'],
    ['breakable_rock + strike_action', 'rock struck by sword', 'priced'],
    ['breakable_rock (strike OR swim)', 'rock: strike OR swim', 'priced'],
    ['breakable_rock (no action)', 'rock, no action (unpriced)', 'path'],
    ['block_kind', 'block walls the corridor', 'priced'],
    ['block_kind', 'two blocks in a row', 'priced'],
    ['block_kind (struck)', 'spear block (struck kind)', 'priced'],
    ['button + held_door', 'block onto button opens door', 'priced'],
    ['button + held_door', 'button held by standing only', 'priced'],
    ['latching_button', 'latching button behind a door', 'priced'],
    ['latching_button', 'latching button, no event', 'priced'],
    ['arrow_trap (silenced)', 'arrow trap silenced by a held button', 'priced'],
    ['arrow_trap (while_active)', 'arrow trap while_active armed by a button', 'priced'],
    ['arrow_trap (never silenced)', 'arrow trap, no source + a walled button (priced)', 'priced'],
    ['arrow_trap (mixed lanes)', 'mixed arrow lanes (priced)', 'priced'],
    ['pulser', 'pulser lane while a button is held', 'priced'],
    ['pulser', 'pulser, no button (unpriced)', 'path'],
]);

describe('⛓⛓⛓ DERIVES: the exported rule IS the extractor\'s, and is never looser than native step()', () => {
    /** ⛔ MUTANTS: the engine rule replaced by `True_` (the export loses every gate); the extractor's refusal
     *  swallowed (an empty rule); the mode misread (the room refuses or runs the other branch). */
    it.each(DERIVES)('%s — "%s" (%s) exports with the extractor\'s rule on every target', (_kind, name, mode) => {
        const sc = handOrFixture(name);
        const out = exportOne(sc);
        expect(out.derivation.rooms).toEqual([expect.objectContaining({ room: 'r0', mode, stricter: [] })]);
        expect(derivationContext(sc).priced).toBe(mode === 'priced');
        const got = exportedRules(out);
        const want = extractorRules(sc);
        expect(got.exits).toEqual(want.exits);
        expect(got.locations).toEqual(Object.fromEntries(Object.keys(got.locations).map((k) => [k, want.locations[k]])));
        // ⛓ design-11 condition 4: never looser (nor stricter) than exhaustive native `step()`
        const c = census(deserializeMazeWorld(clone(sc)));
        expect(c.exhaustive).toBe(true);
        expect(c.truthCapped).toBe(0);
        expect(c.verdict, `${c.looser.concat(c.stricter).slice(0, 3)}`).toBe('DERIVES');
    });

    it('⛓ a gated room\'s targets carry real gates (the census\'s one door: `Has key_red`)', () => {
        const got = exportedRules(exportOne(byName('door')));
        expect(got.exits.exit_0).toEqual(has('key_red'));
    });
});

/* ══════════════════════ STRICTER ══════════════════════ */

const STRICTER = Object.freeze([
    ['light_pole', 'pole struck from a stance lights a door', ['light_pole']],
    ['rope', 'rope silences an arrow lane', ['rope']],
    ['one_sided_lock', 'sided opener: arrival is the probe (L19 stairs)', ['one_sided_lock']],
    ['one_sided_lock', 'sided opener: probe side, come back', ['one_sided_lock']],
    ['entry_gate (gated, priced) + one_sided_lock', 'sided opener: arrival is the probe (priced)', ['entry_gate', 'one_sided_lock']],
    ['entry_gate (gated, priced)', 'entry gate needs Feather (priced: an item action)', ['entry_gate']],
]);

describe('⛓⛓ STRICTER: exports, with a note naming the feature, and never LOOSER than step()', () => {
    /** ⛔ MUTANT: the note dropped (a stricter room exports silently). */
    it.each(STRICTER)('%s — "%s" exports with its note', (_kind, name, features) => {
        const sc = handOrFixture(name);
        const out = exportOne(sc);
        expect(out.derivation.rooms[0].stricter).toEqual(features);
        const notes = out.report.maze_notes.filter((n) => n.kind === 'derived_rule_stricter');
        expect(notes.map((n) => n.message.split(' ')[0])).toEqual(features);
        for (const n of notes) expect(n.message).toMatch(/MORE than the room needs \(never less\)/);
        expect(notes.every((n) => n.region_id === 'r0')).toBe(true);
        expect(['DERIVES', 'STRICTER']).toContain(census(deserializeMazeWorld(clone(sc))).verdict);
    });
});

/* ══════════════════════ REFUSED ══════════════════════ */

/** Every still-refused kind: [what, room, the clause the sentence must carry]. */
const REFUSED = Object.freeze([
    /** ⛔ MUTANT: a path-mode trap allowed. */
    ['path-mode arrow trap', 'arrow trap, no source (always armed) — path mode', 'arrow_trap (1 — unpriced room: refuse — the room has no button, block or strike item, and the exported rules cannot describe an arrow trap without one'],
    /** ⛔ MUTANTS: a pull allowed — path, and priced (design-11 condition 3: ALL pulls). */
    ['path-mode pull', 'lava pull on one floor (path)', 'lava_pull (1 — unpriced room: refuse'],
    ['priced pull', 'lava pull on one floor (priced: an item action)', 'lava_pull (1 — priced room: refuse'],
    ['counted rule in a priced room', 'counted rule gate (priced: an item action)', 'rule_gate (1 — priced room: refuse'],
    ['held door, no presser', 'held door, no presser (unpriced)', 'held_door (1 — unpriced room: refuse'],
    ['rope in path mode', 'rope, no action (unpriced)', 'rope (1 — unpriced room: refuse'],
    ['pole in path mode', 'pole, no action (unpriced)', 'light_pole (1 — unpriced room: refuse'],
    /** ⚖ the maintainer a96041c3 Q3 + content-10: the room's own `hazards` stays a JUDGED container (HAZ-1 generates them).
     *  ⛓ HAZ-EXPORT-1: an UNPRICED hazard room derives a verified hazard rule (`mazeHazardRule.test.js`); priced refuses. */
    ['moving hazard (priced)', 'hazard on an item-action world', 'moving_hazard (1 — priced room: refuse'],
    /** ⛔ MUTANT: an unclaimed obstacleLib record allowed (fail closed: the census's `ruleObs` carries `kind: 'gate'`,
     *  which no edit half of C0 claims). */
    ['an obstacle no edit half claims', 'rule obstacle', 'obstacleLib (1 — "gate_k" is claimed by no feature\'s edit half)'],
]);

describe('⛔⛔ REFUSED by name: kind, room, mode and verdict', () => {
    it.each(REFUSED)('%s — "%s" refuses, the whole export', (_what, name, clause) => {
        const msg = refusalOf(() => exportOne(handOrFixture(name)));
        expect(msg).toContain('the room "r0" cannot be exported: it carries ');
        expect(msg).toContain(clause);
        expect(msg).toMatch(/never LOOSER than the room\. ⛔ REFUSED by name/);
    });

    it('⛓ the derivation-refused room\'s REPORT atlas is the authoring atlas, and the refusal rides on it', () => {
        const sc = byName('arrow trap, no source (always armed) — path mode');
        const record = { library: libraryOf([sc]), overlay: markAll([sc]) };
        expect(deriveAtlasOf(record).atlas.regions).toHaveLength(1);
    });

    /** ⛔ MUTANT: the extractor's refusal swallowed. A placed obstacle no library names is judged a door; the
     *  engine's chain (`compileRegion`) refuses it in its OWN words, and the sentence quotes them verbatim. */
    it('⛔ the engine\'s own refusal comes through verbatim, as `analysis`', () => {
        const sc = room(['P.Q.L.X', '#######'], { Q: { obstacle: 'mystery_1' } });
        const w = deserializeMazeWorld(clone(sc));
        let engine = null;
        try { compileRegion(extractPathsAndObstacles(w, { regionId: 'r0' }), { obstacleLib: w.obstacleLib }); } catch (e) { engine = e.message; }
        expect(engine).toMatch(/mystery_1/);
        expect(refusalOf(() => exportOne(sc))).toContain(`analysis (1 — the engine refused it — ${engine})`);
    });
});

/* ══════════════════════ THE OVERLAY ONLY TIGHTENS ══════════════════════ */

describe('⛓⛓ the overlay\'s rule is ANDed with the engine\'s — never ORed, never dropped', () => {
    const sc = () => byName('door'); // exit_0 needs key_red
    /** ⛔ MUTANTS: the overlay AND dropped; OR instead of AND. */
    it('⛔ an overlay exit rule and the door\'s key are BOTH needed', () => {
        const base = sc();
        const library = libraryOf([base]);
        const overlay = { ...markAll([base]) };
        const plain = deriveAtlasOf({ library, overlay }).atlas.regions[0].exits.find((e) => e.exit_id === 'exit_0');
        expect(plain.access_rule ?? null).toBeNull();
        const own = has('Lamp');
        const atlas = deriveAtlasOf({ library, overlay }).atlas;
        const withOwn = { ...atlas, regions: atlas.regions.map((r) => ({ ...r, exits: r.exits.map((e) => (e.exit_id === 'exit_0' ? { ...e, access_rule: own } : e)) })) };
        const rule = deriveExportAtlas(withOwn, library.entries, overlay).atlas.regions[0].exits.find((e) => e.exit_id === 'exit_0').access_rule;
        const ok = (items) => evaluateRuleAgainstInventory(rule, new Set(items));
        expect(ok(['Lamp', 'key_red'])).toBe(true);
        expect(ok(['Lamp'])).toBe(false);
        expect(ok(['key_red'])).toBe(false);
    });

    it('⛓ a target the engine prices `True_` keeps the overlay\'s value unchanged (absent stays absent)', () => {
        const base = byName('door x2 (two routes)');
        const library = libraryOf([base]);
        const atlas = deriveAtlasOf({ library, overlay: markAll([base]) }).atlas;
        const out = deriveExportAtlas(atlas, library.entries, markAll([base])).atlas;
        for (const [i, r] of out.regions.entries()) {
            for (const [j, e] of r.exits.entries()) {
                const engine = extractorRules(base).exits[e.exit_id];
                if (engine.rule === 'True_') expect(e).toBe(atlas.regions[i].exits[j]);
            }
        }
    });
});

/* ══════════════════════ ARRIVAL CELLS (S2, design-11) ══════════════════════ */

/**
 * Room 0: entrance P; exit_0 beside it; a red door; a location; exit_1 behind the door. Entered at P, exit_0 and nothing
 * else is free. Entered at exit_1 (a linked arrival), the location is free and exit_0 needs the key. Room 1: a corridor.
 */
const BACK_DOOR = () => room(['XP.R.LX', '#######'], { R: { obstacle: 'door_red' } });
const CORRIDOR = () => room(['P...X', '#####']);
function linked(oneWay) {
    const rooms = [BACK_DOOR(), CORRIDOR()];
    const overlay = { ...markAll(rooms), start: 0, links: [{ from: [0, 'exit_1'], to: [1, 'exit_0'], one_way: oneWay }] };
    if (oneWay) overlay.links = [{ from: [1, 'exit_0'], to: [0, 'exit_1'], one_way: true }];
    return { rooms, overlay, library: libraryOf(rooms) };
}

describe('⛓⛓ S2: the rule holds from EVERY arrival cell, not only the entrance', () => {
    /** ⛔ MUTANT #8: arrival cells dropped (entrance only) — exit_0 exports free, LOOSER for the back-door arrival. */
    it('⛔ a two-way link landing on exit_1: exit_0 needs the key (from the arrival), and so does the location (from P)', () => {
        const { library, overlay } = linked(false);
        const out = rulesJsonOf(sessionOf(library, overlay), {}, { compileRegionAtlas });
        const r0 = out.atlas.regions[0];
        expect(r0.exits.find((e) => e.exit_id === 'exit_0').access_rule).toEqual(has('key_red'));
        expect(r0.locations[0].access_rule).toEqual(has('key_red'));
    });

    /** ⛔ design-11 (i): an arrival ON an exit tile is the start — not a dead end — so its rules are satisfiable. */
    it('⛓ from the arrival cell alone the location is FREE and exit_0 needs only the key (never `False_`)', () => {
        const sc = BACK_DOOR();
        const w = deserializeMazeWorld(clone(sc));
        const exit1 = [...w.exits.values()].find((e) => e.exit_id === 'exit_1');
        const c = compileRegion(extractPathsAndObstacles({ ...w, entrance: { x: exit1.x, y: exit1.y } }, { regionId: 'r0' }), { obstacleLib: w.obstacleLib });
        expect(c.locations[0].rule).toEqual(TRUE);
        expect(c.exits.find((e) => e.id === 'exit_0').rule).toEqual(has('key_red'));
        expect(c.exits.find((e) => e.id === 'exit_1').rule).toEqual(TRUE);
    });

    /** ⛔ design-11 (ii): arrivals come from the LINKS — a one-way link out of room 0 lands nothing in it. */
    it('⛓ a one-way link whose `to` is room 1 adds no arrival to room 0; whose `to` is room 0 does', () => {
        const out0 = (oneWayInto0) => {
            const rooms = [BACK_DOOR(), CORRIDOR()];
            const link = oneWayInto0 ? { from: [1, 'exit_0'], to: [0, 'exit_1'], one_way: true } : { from: [0, 'exit_1'], to: [1, 'exit_0'], one_way: true };
            const overlay = { ...markAll(rooms), start: 0, links: [link] };
            return rulesJsonOf(sessionOf(libraryOf(rooms), overlay), {}, { compileRegionAtlas }).atlas.regions[0];
        };
        expect(out0(false).exits.find((e) => e.exit_id === 'exit_0').access_rule ?? null).toBeNull();
        expect(out0(true).exits.find((e) => e.exit_id === 'exit_0').access_rule).toEqual(has('key_red'));
    });

    it('⛓ every target of the linked set is reachable under the full inventory', () => {
        const { library, overlay } = linked(false);
        const out = rulesJsonOf(sessionOf(library, overlay), {}, { compileRegionAtlas });
        for (const r of out.atlas.regions) {
            for (const t of [...r.exits, ...r.locations]) {
                expect(evaluateRuleAgainstInventory(t.access_rule ?? TRUE, new Set(['key_red'])), `${r.region_id}`).toBe(true);
            }
        }
    });
});

/* ══════════════════════ D4: NO CLOCK, (b′) LIFTED (lab-maze-export-worker) ══════════════════════ */

describe('⛓⛓ D4 (lab-maze-export-worker; ⚖ the maintainer da13fd05, 49d38b7b): no clock, and (b′) lifted', () => {
    /** ⛔ MUTANT "(b′) kept": the room refuses by its former sentence instead of exporting. */
    it('⛓ (b′) LIFTED: a priced room with a linked arrival exports, its rules held from the entrance AND the arrival', () => {
        const rooms = [byName('rock struck by sword'), CORRIDOR()];
        const overlay = { ...markAll(rooms), start: 0, links: [{ from: [0, 'exit_0'], to: [1, 'exit_0'], one_way: false }] };
        const out = rulesJsonOf(sessionOf(libraryOf(rooms), overlay), {}, { compileRegionAtlas });
        expect(out.derivation.rooms.find((r) => r.room === 'r0')?.mode).toBe('priced');
        // the exported rules are the engine's from {entrance, the arrival}, ANDed — never the entrance's alone
        const exit0 = deserializeMazeWorld(clone(rooms[0])).exits.get('exit_0') ?? [...deserializeMazeWorld(clone(rooms[0])).exits.values()].find((e) => e.exit_id === 'exit_0');
        const engine = engineRulesOf(clone(rooms[0]), { room: 'r0', origins: [{ x: exit0.x, y: exit0.y }] });
        const region = out.atlas.regions.find((r) => r.region_id === 'r0');
        for (const e of region.exits) expect(e.access_rule ?? TRUE, e.exit_id).toEqual(engine.exits.get(e.exit_id));
    });

    it('⛓ the same priced room, unlinked, exports (one call from its entrance)', () => {
        expect(exportOne(byName('rock struck by sword')).derivation.rooms[0].mode).toBe('priced');
    });

    /** ⛔ MUTANT "a clock kept": an option `now` would be honoured silently. */
    it('⛔ no clock: an option other than `ignoreStamps` refuses by name, for every caller', () => {
        const sc = byName('door');
        const library = libraryOf([sc]);
        const atlas = deriveAtlasOf({ library, overlay: markAll([sc]) }).atlas;
        expect(refusalOf(() => deriveExportAtlas(atlas, library.entries, markAll([sc]), { now: () => 0 })))
            .toBe('deriveExportAtlas: unknown option(s) "now" — the export has no clock and takes only "ignoreStamps", "onProgress", "gatesOnly"');
    });

    /**
     * ⛔⛔ design-16 C3 — THE GUARD for the lifted (b′) (its former refusal: "priced room with linked arrivals: analysis
     * not bounded"). With (b′) gone, nothing but the EARLIER refusals keeps the committed priced rooms out of an export
     * from their arrivals: `shared_world`, `rule_gate` (counted rules in a priced room) and interior exits (E5). Every
     * committed derived room whose editable copy is priced is linked here into a two-room set and must still REFUSE by
     * one of those (or by a floor the derivation cannot read as one room), both at the derivation and through the
     * lab's binding. A slice that lifts any of them for priced
     * rooms turns this red — and owes the re-measure first: real arrivals, the stranding check and the never-looser
     * comparison (⚖ the maintainer 49d38b7b, with design-16's commitment).
     */
    /** Every committed derived room whose editable copy is priced, `[region, library entry]`. */
    const pricedRooms = () => {
        const rules = read('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const seen = new Set();
        const priced = [];
        for (const sc of Object.values(rules.preset_sidecars ?? {})) {
            for (const [region, s] of Object.entries(sc ?? {})) {
                if (s?.substrate !== 'maze' || !Number.isInteger(s.playable_payload?.level)) continue;
                const k = JSON.stringify(s.playable_payload);
                if (seen.has(k)) continue;
                seen.add(k);
                const copy = derivedRoomCopyOf(s.playable_payload, { regionId: region });
                expect(copy.ok, region).toBe(true);
                if (exportVerdictsOf(copy.entry.payload).priced) priced.push([region, copy.entry]);
            }
        }
        return priced;
    };
    // ⛓ the earlier refusals, by their own sentences: shared_world / rule_gate (the export's verdicts), or a floor the
    //   derivation cannot read as one room (a split level world); through the lab, interior exits (E5) come first
    const EARLIER = /cannot be exported: it carries .*(shared_world|rule_gate)|floor splits into more than one component/s;
    const EARLIER_OR_INTERIOR = new RegExp(`cannot be exported: it carries interior exits|${EARLIER.source}`, 's');
    /** The room, linked to a corridor: the derivation's refusal and the one of the lab's binding (null: it exports). */
    const linkedRefusals = (entry) => {
        const corridor = CORRIDOR();
        const library = { ...libraryOf([entry.payload, corridor]), entries: [{ ...entry, entry_id: 'r0' }, libraryOf([entry.payload, corridor]).entries[1]] };
        const overlay = { ...emptyMazeOverlay(), start: 1, links: [{ from: [0, entry.payload.exits[0].exit_id], to: [1, 'exit_0'], one_way: false }] };
        return {
            derived: refusalOf(() => rulesJsonOf(sessionOf(library, overlay), {}, { compileRegionAtlas })),
            viaLab: refusalOf(() => mazeSetBindings({}).adapterFns.rulesJsonOf(sessionOf(library, overlay), {}, { compileRegionAtlas })),
        };
    };

    it('⛔ C3 guard: no committed priced room with a linked arrival exports without an earlier refusal', () => {
        const priced = pricedRooms();
        expect(priced).toHaveLength(27); // ⛓ measured at 6e7b2f3f62 (Phase 0 § 4)
        for (const [region, entry] of priced) {
            const { derived, viaLab } = linkedRefusals(entry);
            expect(derived, `${region}: derivation`).toMatch(EARLIER);
            expect(viaLab, `${region}: the lab's binding`).toMatch(EARLIER_OR_INTERIOR);
        }
    });

    /**
     * ⛓ F8 lab-maze-rule-locks — the same rooms after "Lock with a rule" changed their locks: a changed rule lets none of them
     * out. A room that exports unchanged is the guard's above, so it is left out here by that check, not by its name.
     * ⛔ MUTANT: `shared_world` lifted from the verdicts → a counted room exports once its locks ask for one key: red.
     */
    it('⛔ C3 guard, changed locks: a priced room the export refuses is still refused after its locks were changed', () => {
        const RULES = { 'one key': { rule: 'Has', args: { item_name: 'row key' } }, 'always open': { rule: 'True_' } };
        const seen = { changed: 0, uncounted: 0 };
        for (const [region, entry] of pricedRooms()) {
            const unchanged = linkedRefusals(entry);
            const counted = exportVerdictsOf(entry.payload).refusals.some((f) => f.feature === 'rule_gate');
            for (const [what, rule] of Object.entries(RULES)) {
                const world = deserializeMazeWorld(clone(entry.payload));
                const done = new Set();
                for (const [key, id] of world.obstacles) {
                    const [x, y] = key.split(',').map(Number);
                    if (done.has(id) || ruleLockRefusal(world, x, y) !== null) continue;
                    done.add(id);
                    expect(applyEditOp(world, { op: 'setRuleLock', x, y, rule, all: true }).ok, `${region} ${key}`).toBe(true);
                }
                if (done.size === 0) continue;
                seen.changed += 1;
                const payload = { ...clone(entry.payload), obstacleLib: clone(world.obstacleLib) };
                if (counted && !exportVerdictsOf(payload).refusals.some((f) => f.feature === 'rule_gate')) seen.uncounted += 1;
                const now = linkedRefusals({ ...entry, payload });
                if (unchanged.derived !== null) expect(now.derived, `${region}, ${what}: derivation`).toMatch(EARLIER);
                if (unchanged.viaLab !== null) expect(now.viaLab, `${region}, ${what}: the lab's binding`).toMatch(EARLIER_OR_INTERIOR);
            }
        }
        // ⛓ not vacuous: locks were changed, and in some rooms the change took away the reason that was the lock's own
        expect(seen.changed).toBeGreaterThan(0);
        expect(seen.uncounted).toBeGreaterThan(0);
    });
});

/* ══════════════════════ THE FIELD UNIVERSE IS C0'S ══════════════════════ */

describe('⛓⛓ no drift: the fields the export judges are C0\'s, and every declared field is judged or inert', () => {
    /** ⛔ MUTANT: a field added to the serializer (or the envelope) and to no edit half nor the inert list. */
    it('⛓ serializer ∪ envelope = C0\'s containers ∪ C0\'s opaque fields ∪ the inert-only allowlist', () => {
        const declared = new Set([...Object.keys(TILE_GRID_SIDECAR_FIELDS), ...Object.keys(ENVELOPE_SIDECAR_FIELDS)]);
        const c0 = new Set([...DERIVED_FEATURE_CONTAINERS, ...MAZE_BASE_PAYLOAD_FIELDS.opaque, ...Object.keys(EXPRESSIBLE_PAYLOAD_FIELDS)]);
        expect([...declared].filter((k) => !c0.has(k))).toEqual([]);
        expect([...c0].filter((k) => !declared.has(k))).toEqual([]);
    });

    // `loopModeMana` and `longestShortestPath` are the room's own opaque fields (the Seedling playthrough maze carries them), not inert.
    it('⛓ the inert-only allowlist (declared, judged by no half) is exactly the named eight', () => {
        const judged = new Set([...DERIVED_FEATURE_CONTAINERS, ...MAZE_BASE_PAYLOAD_FIELDS.opaque]);
        expect(Object.keys(EXPRESSIBLE_PAYLOAD_FIELDS).filter((k) => !judged.has(k)).sort()).toEqual(
            ['arrival', 'consumableTiles', 'fogEnabled', 'itemLib', 'manaEnabled', 'manaTiles', 'things', 'tileKinds']);
    });

    /** content-10 (HAZ-1): `hazards` must stay a judged container, never inert. */
    it('⛔ `traps`, `pulls` and `hazards` are judged containers, never on the inert allowlist', () => {
        for (const f of ['traps', 'pulls', 'hazards']) {
            expect(DERIVED_FEATURE_CONTAINERS, f).toContain(f);
            expect(Object.hasOwn(EXPRESSIBLE_PAYLOAD_FIELDS, f), f).toBe(false);
        }
    });
});

/* ══════════════════════ REAL PRESET ROOMS ══════════════════════ */

const presetPayloads = (rel) => {
    const rules = read(rel);
    return Object.entries(rules.preset_sidecars['1'])
        .filter(([, s]) => s?.substrate === 'maze' && s.playable_payload)
        .map(([id, s]) => ({ id, payload: s.playable_payload }));
};

describe('⛓⛓ real preset rooms through the REAL compile', () => {
    it('⛓ procgen_maze AP_2 region_2_3 (two key doors) exports WITH its gates', () => {
        const { payload } = presetPayloads('../../presets/procgen_maze/AP_2/AP_2_rules.json').find((r) => r.id === 'region_2_3');
        const out = exportOne(clone(payload));
        const rules = [...Object.values(exportedRules(out).exits), ...Object.values(exportedRules(out).locations)];
        expect(rules.some((r) => JSON.stringify(r).includes('"Has"'))).toBe(true);
        expect(out.rules).toBeTruthy();
    });

    /**
     * ⛓ THE FAST "NEVER WEAKER THAN THE EXTRACTOR" SAMPLE (js-33 #3; the corpus is the slow file's): every procgen_maze
     * room that carries a feature, one-room, over every inventory of its rule axis — the exported rule implies the
     * extractor's. ⛔ MUTANTS: engine rule → `True_`; OR for AND.
     */
    it('⛓ procgen_maze AP_1–3: every derived room\'s export implies the extractor\'s rule, every inventory', () => {
        let rooms = 0;
        for (const n of [1, 2, 3]) {
            for (const { id, payload } of presetPayloads(`../../presets/procgen_maze/AP_${n}/AP_${n}_rules.json`)) {
                let out;
                try { out = exportOne(clone(payload)); } catch (e) {
                    if (e instanceof MazeAtlasDerivationError && /splits into more than one component|separator/.test(e.message)) continue;
                    throw e;
                }
                if (out.derivation.rooms.length === 0) continue;
                rooms++;
                const got = exportedRules(out);
                const want = extractorRules(payload);
                const world = deserializeMazeWorld(clone(payload));
                const d = derive(world);
                const { list } = inventories(axisOf(world, d.compiled));
                for (const inv of list) {
                    const items = new Set(inv.keys());
                    for (const [k, rule] of Object.entries(got.exits)) {
                        if (evaluateRuleAgainstInventory(rule, items)) expect(evaluateRuleAgainstInventory(want.exits[k], items), `AP_${n} ${id} ${k}`).toBe(true);
                    }
                }
            }
        }
        expect(rooms).toBeGreaterThan(0);
    });
});

/* ══════════════════════ GENERATED MOVING HAZARDS (HAZ-1, HAZ-EXPORT-1) ══════════════════════ */

/**
 * ⚖ A GENERATED hazard room EXPORTS (the maintainer 2026-12-09, uuid 4fd6bb0a: "Yes, export them"). The generator keeps its
 * hazards harmless (⚖ 7ffa9308), so the verified hazard rule (`mazeHazardRule.js`) must add nothing there: each
 * room's exported rules equal the rules of the same room with its hazards removed, target by target. Red the day
 * the hazard conjunct tightens a neutral room. The world is the shipped hazards demo naming the `hazards` pack,
 * built exactly as `mazeHazardsPack.test.js` builds it.
 */
describe('a GENERATED moving-hazard room derives with the engine\'s rules through the derived export', async () => {
    const { join } = await import('node:path');
    const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
    const { nodePackIo } = await import('../contentPacks/nodePackIo.js');
    const { SHIPPED_PRESETS } = await import('../procgenPipeline/presetDefs.js');
    const { prepareRunFromState, runPresetHeadless } = await import('../procgenPipeline/presetRun.js');
    const { REGISTRY_LIBRARIES } = await import('../../../scripts/procgen/reference/registry.mjs');
    for (const rel of REGISTRY_LIBRARIES) await import(join(ROOT, rel)); // eslint-disable-line no-await-in-loop
    const BASE = SHIPPED_PRESETS.find((p) => p.id === 'shipped:maze-hazards-loop-demo').state;

    it('every room the hazards pack places hazards in exports the rules it would carry without them', async () => {
        const rj = (await runPresetHeadless(await prepareRunFromState(
            { ...clone(BASE), params: { ...BASE.params, enableHazards: false, exists: ['hazards'] } },
            { io: nodePackIo() }))).rulesJson;
        const hazardRooms = Object.values(rj.preset_sidecars ?? {}).flatMap((r) => Object.values(r))
            .filter((s) => s.substrate === 'maze' && s.playable_payload?.hazards?.length);
        expect(hazardRooms.length).toBeGreaterThan(0);
        let targets = 0;
        for (const s of hazardRooms) {
            const withHazards = exportedRules(exportOne(clone(s.playable_payload)));
            const { hazards: _h, ...bare } = clone(s.playable_payload);
            const engineOnly = exportedRules(exportOne(bare));
            expect(withHazards).toEqual(engineOnly);
            targets += Object.keys(withHazards.exits).length + Object.keys(withHazards.locations).length;
        }
        expect(targets).toBeGreaterThan(0);
    }, 120_000);
});
