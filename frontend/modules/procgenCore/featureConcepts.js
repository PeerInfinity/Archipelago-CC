/**
 * procgenCore/featureConcepts — **THE FEATURE CONCEPTS: SEEDLING'S MECHANISMS, SAID IN NO SUBSTRATE'S WORDS**
 * (content sets C0; ⚖ the user 2026-12-05, R1 "Cross-substrate concepts", R4 "Maze edit half + labels").
 *
 * The concept library's `CONCEPTS` (`concepts.js`) holds what a PLANNER can ask for: a sword, water, a coloured
 * door. This table holds the second family: the FEATURES a level can be built from (a teleporter, an entry gate,
 * a lava pull, an arrow trap, a rope, a latching button, ...). They are the same idea — one neutral row, a
 * substrate's half declared on its own registry entry — but they serve the EDITOR, not the planner:
 *
 *   the NEUTRAL half  — this file's `FEATURE_CONCEPTS`: kind, presentation, a one-line `why`.
 *   the maze's half   — `featureRealisations` on the maze's registry entry (`mazeRoom/mazeFeatureEditHalf.js`): the
 *                       EDIT HALF — payload fields, engine primitive, link role, pending tools — checked by
 *                       `editHalf.assertEditHalf`.
 *   Seedling's half   — LABELS only (`seedlingDemo/featureLabels.js`): which entity classes realise each feature.
 *
 * ⛔ **OUTSIDE THE ENGINE CLOSURE, AND IT NEVER REACHES IT.** `concepts.js` is in the Seedling derived-rule table's
 * engine closure (`seedlingDerivedRuleTable.js --print-engine-closure`), so this table is NOT added to `CONCEPTS`:
 * it imports `concepts.js` and never writes to it. No closure file imports this one (pinned by the maze edit-half
 * test, which diffs the closure printout).
 *
 * ⛔ **NO PLANNER REACH.** The build-time selection path (`conceptSelection`, `presetRun.mergedItemLib`, the
 * pipeline's item picker, capability chart P6) keeps reading `CONCEPTS` / `conceptRealisations` only. A feature
 * concept in a world's planner would be a player-visible change. Pinned by `featureConcepts.test.js`, which walks
 * those modules' import closures.
 *
 * ⛓ **NO DUPLICATED IDENTITY.** A kind the closure already defines (`obstacle`, `hazard`) is REFERENCED from
 * `CONCEPT_KINDS`, and a row of such a kind is ALSO checked by the closure's own `assertConcept`. A thing the
 * closure already names (the coloured key door, `CONCEPTS.door`) is never copied here; `allConcepts()` refuses an
 * id both tables hold.
 */

import { CONCEPTS, CONCEPT_KINDS, ConceptContractError, RELATIONS, assertConcept } from './concepts.js';

const fail = (message) => { throw new ConceptContractError(message); };
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmptyString = (v) => typeof v === 'string' && v.length > 0;

const kindOf = (k) => {
    if (!CONCEPT_KINDS.includes(k)) throw new Error(`featureConcepts: "${k}" is not a CONCEPT_KINDS kind`);
    return k;
};
const OBSTACLE = kindOf('obstacle');
const HAZARD = kindOf('hazard');

/**
 * ⛓ The two kinds a feature may have that a planner concept never does: a `passage` takes the player somewhere (a
 * teleporter, stairs, a seam); a `mechanism` is operated (a button, a rope, an item action, a pushable block).
 */
export const FEATURE_ONLY_KINDS = Object.freeze(['passage', 'mechanism']);

/** ⛓ Every kind a feature may have: the closure's two that fit, by reference, and the feature-only two. */
export const FEATURE_KINDS = Object.freeze([OBSTACLE, HAZARD, ...FEATURE_ONLY_KINDS]);

const feature = (kind, name, why) => Object.freeze({ kind, presentation: Object.freeze({ name }), why });

/**
 * ⛓⛓⛓ **THE FEATURE CONCEPTS.** Each row: `kind`, `presentation.name`, `why` (what the feature IS, in no game's
 * words). The list is the maze ⇄ Seedling features plan § 3.1, refined by the 126-room census (§ 1.1).
 */
export const FEATURE_CONCEPTS = Object.freeze({
    interior_exit: feature('passage', 'Interior exit',
        'an exit inside the room rather than on an edge: a teleporter, stairs, a door to another room, or a seam'),
    entry_gate: feature(OBSTACLE, 'Entry gate',
        'entering a cell while moving ONE way needs something (climbing a waterfall north), or is refused (one-way)'),
    rule_gate: feature(OBSTACLE, 'Rule gate', 'a cell that opens for whoever meets its access rule'),
    held_door: feature(OBSTACLE, 'Held door', 'a door open only while something in the room holds its signal'),
    breakable_rock: feature(OBSTACLE, 'Breakable rock', 'a cell that an item action breaks, possibly only from some stances'),
    light_pole: feature('mechanism', 'Light pole', 'struck from a stance, it lights and holds a signal (and may raise an event)'),
    rope: feature('mechanism', 'Rope', 'cut by an item action, it holds a signal (and may raise an event)'),
    one_sided_lock: feature(OBSTACLE, 'One-sided lock', 'a lock that opens only from one side, raising an event'),
    strike_action: feature('mechanism', 'Item action', 'using an item on the cell faced (a strike), keyed, with a footprint'),
    button: feature('mechanism', 'Button', 'holds a signal while something stands on it'),
    latching_button: feature('mechanism', 'Latching button', 'a button that stays pressed once pressed, and may raise an event'),
    block_kind: feature('mechanism', 'Block kind', 'a movable block: walk-pushed, or moved or woken by an item action'),
    block_sink: feature(HAZARD, 'Block sink', 'a cell (water, lava, a pit) that swallows a block pushed into it'),
    arrow_trap: feature(HAZARD, 'Arrow trap', 'a lane the player may not stop on while the trap is armed'),
    lava_pull: feature(HAZARD, 'Lava pull', 'a tongue that reels a protected player from a disc of cells onto the trap'),
    pulser: feature(HAZARD, 'Pulser', 'while armed, pushes blocks off its reach and bars the player from it'),
    moving_hazard: feature(HAZARD, 'Moving hazard', 'a hazard that moves along a fixed cycle of cells'),
});

/** ⛓ One feature row, checked. A row of a closure kind also passes the closure's own `assertConcept`. */
export function assertFeatureConcept(id, row) {
    const who = `feature concept "${id}"`;
    if (!nonEmptyString(id)) fail(`featureConcepts: a feature concept needs a non-empty id (got ${JSON.stringify(id)}).`);
    if (!isPlainObject(row)) fail(`featureConcepts: ${who} is not an object.`);
    if (!FEATURE_KINDS.includes(row.kind)) {
        fail(`featureConcepts: ${who} declares kind ${JSON.stringify(row.kind)}; a feature kind is one of [${FEATURE_KINDS.join(', ')}].`);
    }
    if (!isPlainObject(row.presentation) || !nonEmptyString(row.presentation.name)) {
        fail(`featureConcepts: ${who} needs a \`presentation\` with a \`name\`.`);
    }
    if (!nonEmptyString(row.why)) fail(`featureConcepts: ${who} needs a \`why\` — what the feature IS.`);
    if (row.item !== undefined || row.params !== undefined) {
        fail(`featureConcepts: ${who} carries ${row.item !== undefined ? '`item`' : '`params`'} — a feature is placed, never held or parameterised.`);
    }
    if (row.relations !== undefined) {
        if (!isPlainObject(row.relations)) fail(`featureConcepts: ${who}'s \`relations\` is not an object.`);
        for (const rel of Object.keys(row.relations)) {
            if (!RELATIONS.includes(rel)) fail(`featureConcepts: ${who} declares relation "${rel}"; a relation is one of [${RELATIONS.join(', ')}].`);
        }
    }
    if (CONCEPT_KINDS.includes(row.kind)) assertConcept(id, row);
}

/** ⛓⛓ The whole feature table, checked, and checked against `CONCEPTS`: no id in both. */
export function assertFeatureTable(features = FEATURE_CONCEPTS, concepts = CONCEPTS) {
    if (!isPlainObject(features)) fail('featureConcepts: the feature table is not an object keyed by id.');
    for (const [id, row] of Object.entries(features)) {
        assertFeatureConcept(id, row);
        if (Object.prototype.hasOwnProperty.call(concepts, id)) {
            fail(`featureConcepts: "${id}" is both a feature concept and a concept in CONCEPTS — one identity, one table.`);
        }
    }
    return features;
}

assertFeatureTable();

/**
 * ⛓⛓ **THE ONE ACCESSOR FOR BOTH TABLES** — `{...CONCEPTS, ...FEATURE_CONCEPTS}`, frozen. A reader that wants
 * "every concept a substrate may realise" reads this; ⛔ the planner's selection path does not (see the header).
 */
export function allConcepts() {
    return ALL;
}
const ALL = Object.freeze({ ...CONCEPTS, ...FEATURE_CONCEPTS });

/** ⛓ Is this id a feature concept (and not a planner concept)? */
export const isFeatureConcept = (id) => Object.prototype.hasOwnProperty.call(FEATURE_CONCEPTS, id);
