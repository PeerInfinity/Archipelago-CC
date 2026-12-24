/**
 * mazeRoom/mazeAtlasDerivation — **A REGION ATLAS, DERIVED FROM A REGION
 * LIBRARY PLUS AN AUTHORED OVERLAY — and the FIRST maze-owned compile.**
 *
 * EDITOR v3 arc, slice E2a (the EDITOR v3 plan §22.1 #6,
 * §22.3, §22.6 Q2 — RULED; as-built §26).
 *
 * ── ⛓⛓⛓ WHY THE LINKS ARE AUTHORED AND EVERYTHING ELSE IS DERIVED ────────
 *
 * §16.3 ruled that a set session's document is `{set, overlay}` and that the
 * atlas is a FUNCTION of the set plus a small authored overlay. For Seedling
 * the links are IN the set — an OEL teleporter carries `@to`. For the maze they
 * cannot be: `regionLibraryValidator.js:22-33` makes every entry's
 * `targetRegion`/`targetExitId` **null BY CONTRACT**, because a library entry is
 * INTERCHANGEABLE content that `stitchGrid` wires at instantiate time, and
 * `:169-177` makes `carried_rules` null for the same reason. A region library
 * therefore holds ROOMS and no wiring at all.
 *
 * ⇒ the maze's overlay carries `links` beside the locations, the rules and the
 * start, and the atlas is still DERIVED: bounds ← the payload's size, `map_ref`
 * ← the entry INDEX, boundary exits ← `payload.exits[]`, locations ←
 * `payload.items[]` the overlay has MARKED, connections ← `overlay.links[]`.
 *
 * ⚠ **THE ATLAS POOL IS NOT REPRODUCED, AND THAT IS NOT A GAP.**
 * `frontend/atlas-pools/seedling-atlas-pool.json` is the OUTPUT of compiling
 * the SEEDLING atlas with the maze flavour (`regionAtlasPool.js:290`), so its
 * input contract is a real game map and not a library of interchangeable rooms.
 * There is no byte gate to be had between the two and this slice does not fake
 * one (§22.3's cross-check clause).
 *
 * ── ⛔⛔ THE TWO THINGS THE BRIEF SPECIFIED THAT THE FORMAT REFUSES ────────
 *
 *  1. **`kind: 'crossing'` IS NOT AN ATLAS EXIT KIND.** `region-atlas.schema.json`
 *     declares `kind` as the CLOSED enum `edge | teleporter`, and
 *     `regionAtlasValidator` enforces it — an atlas carrying `'crossing'` fails
 *     the structural pass, so the REPORT would refuse every maze export. A
 *     boundary exit is therefore an **`edge`**, and its `side` is DERIVED by
 *     `atlasOps.deriveEdgeSide` from the tiles and the bounds rather than
 *     carried: the payload's own `side` is used as a CROSS-CHECK and a
 *     disagreement refuses BY NAME.
 *  2. **`rules_source` IS THE CLOSED ENUM `analyzer | manual | mixed`**, so it
 *     cannot name this module. A maze region's rules come from the AUTHORED
 *     overlay, which is `'manual'` — the honest value of the three.
 *
 * ── ⛔ NO SUBGRAPH, AND THE REFUSAL THAT REPLACES IT ──────────────────────
 *
 * `regionAtlasMazeProjection.projectRegionToMaze` recomputes a region's
 * components from the grid and THROWS when they disagree with the declared
 * `subgraph` (`:344-356`). A single-component room needs no subgraph at all
 * (`bindingsFor` handles its absence, `:92-97`), and a maze room built by the
 * generator is one component by construction. ⇒ this derivation emits NO
 * subgraph and instead FLOODS the payload from its entrance: a payload whose
 * floor splits into two blobs is refused HERE, by name, rather than compiled
 * into an atlas the projection would reject with a sentence about staleness.
 */

import { AtlasSession, createEmptyAtlas } from '../regionMarkingTool/atlasSession.js';
import { TILE_FLOOR, TILE_WALL } from '../shared/procgen/mazeAlgorithms/gridTiles.js';
import { reachableFrom } from '../procgenCore/gridFlood.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { deserializeMazeWorld, extractPathsAndObstacles } from './mazeRoomEngine.js';
import {
    carriedClosingNames, carriedEventArms, carriedSignalNames, carriesUncredited, derivationContext, derivationStatus, isCountedRule, isGatedEntry, isOwnLockGate,
    lockArmsSignal, mazeFeaturesOf, mazeFeaturesOfRecord, pulserWaitsForLock,
} from './mazeDerivationStatus.js';
import { knockedBlocks, knockingItems } from './mazeForcedPush.js';
import { MAZE_BASE_PAYLOAD_FIELDS, MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import { derivationViewOf } from './mazeDerivedCopy.js';
import { GATE_NOTE_KIND, HAZARD_NOTE_KIND, gateRuleSentence, gateRulesOf, neverHolds } from './mazeGateRules.js';
import { conditionItems, hazardLawAxis } from './mazeHazardLaw.js';
import { hazardExportRules, hazardReachCells, readableHazards } from './mazeHazardRule.js';
import { rulesWithoutLocalNames } from './mazeLibraryEntry.js';
import {
    HAND_RULES_FIELD, askedNames, checkHandRuleRoom, coveredFeaturesOf, handRuleShapeErrors, handRuleStartsOf, handRulesOf,
    handRuleUnusedNote, handRuleVerdictNote, hasToken, keptResultOf, projectHandRules, savedStartsOf, substituteTokens, trustedStampOf,
} from './mazeHandRule.js';
import {
    BASE_LOCATION_FIELDS, OVERLAY_SCHEMA_VERSION, ROOM_OVERLAY_FIELDS, RULE_TARGET_PREFIXES,
    applyOverlayRules, createSetOverlay, exitRuleKey, locationRuleKey,
} from '../procgenCore/setOverlay.js';

export class MazeAtlasDerivationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'MazeAtlasDerivationError';
    }
}

const fail = (message) => { throw new MazeAtlasDerivationError(message); };

/**
 * ⛓⛓ **THE SUBSTRATE THIS DERIVATION CAN READ**, and the one spelling of it in
 * this file (EDITOR INTEGRATION W1).
 *
 * ⛔ It is a LOCAL constant only because all three importable homes are shut:
 * `shared/procgen/substrateRegistry.js` is reached through `mazeRoomLibrary.js`,
 * which drags `./index.js` — the PANEL — into a node-only module and registers a
 * substrate as a side effect of opening an editor session (`mazeSetAdapter.js`
 * documents the same refusal for the same reason); `mazeSetAdapter.js`'s own
 * `MAZE_CAPTURE_DEPS.substrate` imports THIS module, so reading it back is a
 * cycle; and `procgenPipeline/regionAtlasMazeProjection.js`'s `MAZE_SUBSTRATE`
 * is a PIPELINE dependency, which this module deliberately names none of —
 * that is why `rulesJsonOf` takes `compileRegionAtlas` injected.
 *
 * ⛓ So the second spelling is GATED instead of avoided: a row in
 * `mazeAtlasDerivation.test.js` asserts this equals both `MAZE_SUBSTRATE` and
 * `MAZE_CAPTURE_DEPS.substrate`, which a test file can import and this one
 * cannot. A drift is a red row, not a silent disagreement.
 */
export const READS_SUBSTRATE = 'maze';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE MAZE'S OVERLAY — the toolkit's shape, two fields of its own
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ The default a link takes when the author does not say. */
export const LINK_ONE_WAY_DEFAULT = false;

/** A link's endpoint, canonically — the key a duplicate is detected on. */
const endpointKey = (endpoint) => `${endpoint?.[0]}/${endpoint?.[1]}`;

const isEndpoint = (v, roomCount) => Array.isArray(v) && v.length === 2
    && Number.isInteger(v[0]) && v[0] >= 0 && (roomCount === null || v[0] < roomCount)
    && typeof v[1] === 'string' && v[1].length > 0;

const exitIdsOf = (entry) => (entry?.payload?.exits ?? []).map((e) => e.exit_id);

/**
 * ⛓⛓ **THE LINK CHECK, AND THE ONE PLACE THE DEFAULT IS STATED.**
 *
 * ⛔⛔ **`one_way` DEFAULTS TO `false` — THE OPPOSITE OF SEEDLING'S.** Seedling's
 * one transition primitive is a one-way JUMP (a teleporter fires and the player
 * lands; nothing comes back unless a second teleporter is placed), so
 * `seedlingAtlasDerivation` emits `{one_way: true}` on every connection. A maze
 * crossing is a TILE the player walks onto and can walk back off — the region
 * pair is symmetric by construction — so the maze's default is two-way, and a
 * `one_way: true` link is the author saying something extra.
 *
 * ⚠ The consequence is visible in the REPORT: `setEditorCore.gateabilityOf`
 * calls the ARRIVAL side of a one-way connection ungateable, so a maze author
 * who marks a link one-way loses the ability to gate its far end — which is
 * exactly what the compiler will do (`regionAtlasCompiler.js:341`, `arrivalOnly`).
 */
function linkErrors(links, { roomCount, entries = null }) {
    if (!Array.isArray(links)) return ['overlay.links must be an array'];
    const errors = [];
    const seen = new Map();
    links.forEach((link, i) => {
        const label = `overlay.links[${i}]`;
        if (!isPlainObject(link)) { errors.push(`${label} must be an object`); return; }
        for (const key of Object.keys(link)) {
            if (!['from', 'to', 'one_way'].includes(key)) {
                errors.push(`${label}.${key} is not a declared field — a link carries from, to `
                    + 'and one_way');
            }
        }
        for (const side of ['from', 'to']) {
            if (!isEndpoint(link[side], roomCount)) {
                errors.push(`${label}.${side} must be [roomIndex, exit_id]`
                    + (roomCount === null ? '' : ` with the room inside 0..${roomCount - 1}`)
                    + `, got ${JSON.stringify(link[side])}`);
                continue;
            }
            // ⛔ THE EXIT ID IS CHECKED AGAINST THE ENTRY'S OWN PAYLOAD when the
            // caller hands the entries in. `exit_id === exitName` is load-bearing
            // downstream (`regionAtlasMazeProjection.js:54-66`), so a link naming
            // an exit the room does not have would produce an atlas the compiler
            // silently leaves unwired — a door the author believes is joined.
            const entry = entries?.[link[side][0]];
            if (entry === undefined) continue;
            const ids = exitIdsOf(entry);
            if (!ids.includes(link[side][1])) {
                errors.push(`${label}.${side} names exit "${link[side][1]}", which entry `
                    + `"${entry.entry_id}" (room ${link[side][0]}) does not have. Its exits are `
                    + `${ids.join(', ') || '(none)'}.`);
            }
        }
        if (link.one_way !== undefined && typeof link.one_way !== 'boolean') {
            errors.push(`${label}.one_way must be a boolean when present (it defaults to `
                + `${LINK_ONE_WAY_DEFAULT} — a maze crossing is walkable both ways)`);
        }
        // ⛔ ONE ENDPOINT, ONE LINK. `atlasOps.connect` refuses a second
        // connection on an exit that already has one, so a duplicate caught here
        // names the pair instead of dying inside the derivation.
        for (const side of ['from', 'to']) {
            if (!Array.isArray(link[side])) continue;
            const key = endpointKey(link[side]);
            if (seen.has(key)) {
                errors.push(`${label}.${side} names ${key}, which overlay.links[${seen.get(key)}] `
                    + 'already joins — an exit crosses to exactly one place');
            } else {
                seen.set(key, i);
            }
        }
    });
    return errors;
}

/** ⛓ A link under a room renumbering; one touching a DEAD room is dropped. */
const renumberLinks = (links, mapping) => links
    .map((link) => ({
        ...link,
        from: [mapping.get(link.from[0]), link.from[1]],
        to: [mapping.get(link.to[0]), link.to[1]],
    }))
    .filter((l) => l.from[0] !== null && l.from[0] !== undefined
        && l.to[0] !== null && l.to[0] !== undefined);

const MAZE_OVERLAY = createSetOverlay({
    moduleName: 'mazeSetOverlay',
    ErrorClass: MazeAtlasDerivationError,
    schemaVersion: OVERLAY_SCHEMA_VERSION,

    /**
     * ⛓ `item` is an INDEX into the entry's `payload.items[]`. A maze location
     * is a captured slot POSITION (`mazeLibraryEntry.js:52-60` reduces every
     * placed item to `{x, y, id: 'slot_<i>'}`), so the ordinal is the address a
     * person clicking a room can produce — the maze's answer to the question
     * Seedling answers with `{type, x, y}` pixels.
     */
    locationFields: ['item', ...BASE_LOCATION_FIELDS],
    locationRowErrors: (row, label) => (Number.isInteger(row.item) && row.item >= 0
        ? []
        : [`${label}.item must be a non-negative INDEX into the entry's payload.items[] — a maze `
            + 'location is a captured slot position, and the ordinal is what addresses it']),

    exitIdHint: 'A maze exit id is the payload\'s own (`exit_0`, `exit_1`, …), and `exit_id === '
        + 'exitName` is load-bearing downstream; a location is named by the `mark-location` '
        + 'op\'s `name`.',

    extraFields: {
        links: { errors: linkErrors, renumber: renumberLinks },
        start: {
            errors: (start, { roomCount }) => (
                Number.isInteger(start) && start >= 0
                    && (roomCount === null || start < roomCount)
                    ? []
                    : [`overlay.start must be a room index${roomCount === null ? ''
                        : ` inside 0..${roomCount - 1}`}, got ${JSON.stringify(start)}`]),
            // ⛔ A start whose room is GONE becomes ABSENT, not 0: the derivation
            // then falls back to entry 0 and SAYS SO through `note`, which is a
            // reader telling the difference between "nobody chose" and "the
            // choice was silently rewritten".
            renumber: (start, mapping) => mapping.get(start) ?? undefined,
        },
    },
});

export const {
    LOCATION_FIELDS, assertOverlay, emptyOverlay, exitRulesByRoom, overlayErrors,
    overlayLocationNames, overlayRoomIndices, parseRuleTarget, renumberOverlay,
} = MAZE_OVERLAY;

export {
    BASE_LOCATION_FIELDS, OVERLAY_SCHEMA_VERSION, ROOM_OVERLAY_FIELDS, RULE_TARGET_PREFIXES,
    exitRuleKey, locationRuleKey,
};

/** ⛓ An EMPTY maze overlay carries the two extra fields' own empties. */
export const emptyMazeOverlay = () => ({ ...emptyOverlay(), links: [] });

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE GRID — the ONE thing the compiler says is the GAME's
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓⛓ **`gridFor` FOR A MAZE PAYLOAD, AND WHY THERE WAS NONE TO REUSE.**
 *
 * `compileRegionAtlas(..., {sidecarFlavor: 'maze'})` refuses without
 * `mazeProjection.gridFor` because *"the cell grid and the condition vocabulary
 * are the GAME's, not the compiler's"* (`regionAtlasCompiler.js:483`). Every
 * `gridFor` in the repo today is **`seedlingMazeProjectionDeps`'**
 * (`flashPanel/seedlingAtlasAnalysis.js:113`), which indexes SEEDLING levels out
 * of the map extract and runs them through `buildSeedlingRegionGrid` — a
 * semantics table over tile placements and entity boxes. None of that exists for
 * a maze payload, whose tiles ARE the grid, so this slice writes the maze's own
 * and it is nearly the identity.
 *
 * ⛓ The cell shape is the analyzer's (`regionAtlasAnalyzer.js:27`): `kind` plus
 * the four annotation lists. A maze payload declares no conditions, no faces and
 * no directional tiles — its geometry is exactly wall-or-floor — so every cell
 * carries the empty ones, and the components the projection recomputes are the
 * connected blobs of floor.
 *
 * ⛔⛔⛔ **AND IT REFUSES, BY NAME, A ROOM THAT GRID CANNOT EXPRESS**
 * (lab-maze-export-refuse-gates; ⚖ the maintainer 5c184d5c "Refuse now"). Wall-or-open
 * drops every lock, gate, rock, trap, pull and hazard, so the compile of such a
 * room is LOOSER than the room. Every compile of a maze payload that is NOT a
 * library set's export calls it (the world compiles and the all-maze download in
 * `mazeLabView.js`, a world's save in `mazeLibraryMembers.js`), and the compiler
 * does not catch a `gridFor` throw — so the WHOLE export refuses, never a partial
 * file. `room` is the region id the sentence names. ⛓ Step 2: a library set's
 * `rulesJsonOf` judges such a room by the derivation table and exports it with
 * the engine's rules (`deriveExportAtlas`); only a room it did not judge comes
 * through here.
 *
 * ⛓ `deriveAtlas` does NOT go through here (`structuralGridOf`): the derived atlas
 * also feeds AUTHORING — the `set-access-rule` op and the rule-target picker — and
 * refusing there would stop an author writing an exit rule anywhere in a set
 * holding one gated room (⚖ js-33 / lab-15, Phase 0 § 3).
 */
export function mazeGridFor(payload, { room = null } = {}) {
    const grid = structuralGridOf(payload);
    const why = inexpressibleFeaturesOf(payload);
    if (why.length > 0) fail(exportRefusalSentence(room, why));
    return grid;
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛔⛔⛔ WHAT THE WALL/OPEN MAP CAN EXPRESS — AN ALLOWLIST, IN ONE PLACE
 * (lab-maze-export-refuse-gates; ⚖ the maintainer 2026-12-05 5c184d5c "Refuse now")
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓ **THE FIELDS A ROOM MAY CARRY AND STILL EXPORT.** `mazeGridFor` above
 * projects a payload onto wall-or-open and nothing else, so a rules file
 * compiled from it gates only what the overlay's AUTHORED rules gate. Every
 * other access-affecting field — a lock, a gate, a rock, a button, a trap, a
 * pull, a moving hazard — would be DROPPED, and the rules file would be LOOSER
 * than the room.
 *
 * ⛔ **FAIL CLOSED: an ALLOWLIST, not a denylist** (design-11's condition). It
 * names what IS expressible or inert; every OTHER non-empty field refuses by
 * name, so a field a later slice teaches the engine is refused until somebody
 * decides it HERE. Each key is a field the maze DECLARES
 * (`mazeSerializer.TILE_GRID_SIDECAR_FIELDS`, or an envelope field of
 * `procgenCore/sidecarFields.js`) — `mazeAtlasDerivation.test.js` holds that, so
 * a misspelt key cannot silently allow anything.
 *
 * ⛓ Refused today (the rest of the declared fields): `obstacles`, `entry_gates`,
 * `blocks`, `buttons`, `buttonLib`, `action_lib`, `block_lib`, `block_sinks`,
 * `traps`, `trapLib`, `pulls`, `pulsers`, `hazards` (⚖ the maintainer a96041c3 "Refuse
 * until hazard-aware": the Maze Room panel's play loop blocks a move into one and
 * sends the player back to the entrance) and `shared_world` (the room crosses
 * into ANOTHER AP region mid-room, and the atlas exports it as one region).
 */
export const EXPRESSIBLE_PAYLOAD_FIELDS = Object.freeze({
    width: 'the grid',
    height: 'the grid',
    tiles: 'the grid — every cell TILE_FLOOR or TILE_WALL, checked per cell',
    entrance: 'the start cell',
    exits: 'the region\'s own exits (a teleporter is an atlas exit kind)',
    items: 'AP locations — AP mode grants nothing on pickup',
    itemLib: 'item DEFINITIONS (a placement is `items`)',
    obstacleLib: 'obstacle DEFINITIONS (a placement is `obstacles`, which refuses)',
    longestShortestPath: 'a loop-mode cost, derived',
    fogEnabled: 'a view flag',
    manaEnabled: 'a loop-mode flag',
    arrival: 'which cell a visit starts on',
    consumableTiles: 'loop-mode pickups — not AP, and `step` never reads them',
    manaTiles: 'loop-mode pickups — not AP, and `step` never reads them',
    things: 'look-only (`mazeThings.js`)',
    tileKinds: 'a LOOK whose logic the editor bakes onto `tiles` (blocked → wall) — checked per entry below',
    level: 'provenance',
    tile_size: 'provenance',
    origin: 'provenance',
    atlas_region: 'provenance',
    atlas_sub_region: 'provenance',
});

/**
 * ⛔ **NEVER INERT** (the tile-derivability census § 1): an arrow trap with no
 * silencer and a lava pull are LOOSER under the engine's path-mode derivation
 * (a pull is non-monotone — the Suit can remove a target), so neither may ever
 * be allowed as a field the grid "expresses": asserted at load. ⛓ Step 2: a trap
 * reaches the export only through C0's verdict (priced room: derives), a pull
 * never (every verdict refuses).
 */
export const NEVER_EXPRESSIBLE_PAYLOAD_FIELDS = Object.freeze(['traps', 'pulls']);
for (const f of NEVER_EXPRESSIBLE_PAYLOAD_FIELDS) {
    if (Object.hasOwn(EXPRESSIBLE_PAYLOAD_FIELDS, f)) {
        throw new Error(`mazeAtlasDerivation: "${f}" is never expressible and may not be allowed`);
    }
}

/**
 * ⛓ A placed tile kind's baked `pass`, and the only two the wall/open map holds:
 * none written (walkable — the cell must be FLOOR) and `blocked` (the cell must
 * be WALL). ⛔ Any other pass (`needs`, `one-way`) IS a gate — its lowered
 * obstacle or entry gate refuses on its own, and a payload whose lowering is
 * missing must not export as open floor either (design-11's condition 1).
 */
const TILE_KIND_BLOCKED_PASS = 'blocked';

const isEmptyValue = (v) => v === undefined || v === null || (Array.isArray(v) && v.length === 0)
    || (isPlainObject(v) && Object.keys(v).length === 0);

const cellText = (x, y) => `[${x},${y}]`;

/** The first cell a field's rows name — `{x, y}` or, for a hazard, its first `tiles` cell — or null. */
function firstCellOf(value) {
    for (const row of Array.isArray(value) ? value : []) {
        if (Number.isInteger(row?.x) && Number.isInteger(row?.y)) return cellText(row.x, row.y);
        const t = Array.isArray(row?.tiles) ? row.tiles[0] : null;
        if (Number.isInteger(t?.x) && Number.isInteger(t?.y)) return cellText(t.x, t.y);
    }
    return null;
}

/** `tileKinds` entries whose baked pass the wall/open grid does not hold, as `{count, cell, detail}`, or null. */
function tileKindMismatch(payload) {
    const { width, tiles, tileKinds } = payload;
    if (!Array.isArray(tileKinds) || !Array.isArray(tiles)) return null;
    const bad = tileKinds.filter((k) => {
        const cell = tiles[k?.y * width + k?.x];
        if (k?.pass === undefined) return cell !== TILE_FLOOR;
        if (k.pass === TILE_KIND_BLOCKED_PASS) return cell !== TILE_WALL;
        return true;
    });
    if (bad.length === 0) return null;
    const [first] = bad;
    return {
        count: bad.length,
        cell: cellText(first?.x, first?.y),
        detail: `"${first?.kind}" pass ${JSON.stringify(first?.pass ?? 'walkable')}`,
    };
}

/**
 * ⛓ EVERY feature of `payload` the wall/open map cannot express, in payload key
 * order: `[{feature, count, cell, detail}]`. Empty ⇔ the room exports exactly as
 * it did before this check existed.
 */
export function inexpressibleFeaturesOf(payload) {
    const out = [];
    for (const [key, value] of Object.entries(payload ?? {})) {
        if (key === 'tiles' && Array.isArray(value)) {
            const odd = (t) => t !== TILE_FLOOR && t !== TILE_WALL;
            const at = value.findIndex(odd);
            if (at >= 0) {
                const w = payload.width;
                out.push({
                    feature: 'tiles', count: value.filter(odd).length,
                    cell: cellText(at % w, Math.floor(at / w)), detail: `tile value ${JSON.stringify(value[at])}`,
                });
            }
            continue;
        }
        if (key === 'tileKinds') {
            const m = tileKindMismatch(payload);
            if (m) out.push({ feature: 'tileKinds', ...m });
            continue;
        }
        if (Object.hasOwn(EXPRESSIBLE_PAYLOAD_FIELDS, key) || isEmptyValue(value)) continue;
        const count = Array.isArray(value) ? value.length : isPlainObject(value) ? Object.keys(value).length : 1;
        const named = Array.isArray(value) ? value.find((r) => typeof r?.id === 'string') : null;
        out.push({ feature: key, count, cell: firstCellOf(value), detail: named ? `"${named.id}"` : null });
    }
    return out;
}

/**
 * ⛓⛓ **THE ONE SENTENCE** — the REPORT's compile row, the all-maze download, a
 * world compile and the maze library's won't-play draft (⚖ the maintainer a96041c3
 * "Name room + feature") all print it. It names the room and EVERY feature,
 * each with its count, its first id and its first cell.
 */
export function exportRefusalSentence(room, features) {
    const listed = features.map((f) => (f.derivation
        ? `${f.feature} (${f.count}${f.cell ? ` at ${f.cell}` : ''} — ${f.detail})`
        : `${f.feature} (${f.count}${f.detail ? `, first ${f.detail}` : ''}${f.cell ? ` at ${f.cell}` : ''})`)).join(', ');
    // ⛓ step 2: a refusal the engine's analysis made (a verdict of C0's table, the extractor's own refusal, the mode,
    //   the budget) is not the wall/open map's; the sentence says which, and still ends REFUSED by name.
    const why = features.some((f) => f.derivation)
        ? 'which neither the wall/open map nor the engine\'s own analysis can turn into a rule that is never LOOSER than '
            + 'the room. ⛔ REFUSED by name (the whole export, never a partial file).'
        : 'which the wall/open map cannot express, so a rules file would be LOOSER than the room. ⛔ REFUSED by name '
            + '(the whole export, never a partial file); a hand rule or a derived rule for the feature will let it through.';
    return `the room ${room === null ? '(unnamed)' : `"${room}"`} cannot be exported: it carries ${listed}, ${why}`;
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ STEP 2 — THE ENGINE'S OWN ANALYSIS, CALLED (lab-maze-export-derived-rules;
 * ⚖ the maintainer 0a1abd90 "Yes, right after Refuse now")
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ The payload containers whose records the maze's edit halves (C0) DECLARE — read off
 * `MAZE_FEATURE_REALISATIONS` and `MAZE_BASE_PAYLOAD_FIELDS.records`, never listed here. A non-empty one is judged
 * feature by feature (`derivationStatus`), not refused as a field. Every other field Refuse-now refuses (odd tile
 * values, a tile kind off its grid, `shared_world`, anything undeclared) STILL refuses as a field.
 */
export const DERIVED_FEATURE_CONTAINERS = Object.freeze([...new Set([
    ...Object.values(MAZE_FEATURE_REALISATIONS).flatMap((h) => h.fields.map((c) => c.field ?? c.lib)),
    ...MAZE_BASE_PAYLOAD_FIELDS.records.map((c) => c.field ?? c.lib),
// ⛓ F7: `hand_rules` is the room's own record (C0 declares it), judged by the hand-rule check, never by C0's table; it
//   is no serializer field (the lab's set entry carries it; no rules-file sidecar does).
].filter((c) => c !== HAND_RULES_FIELD))]);

/** ⛓ A library obstacle no edit half claims is a plain coloured KEY DOOR only with exactly these keys. */
const PLAIN_DOOR_KEYS = new Set(['id', 'name', 'color', 'opened_by', 'clear_set', 'clear_set_type']);
const isPlainDoor = (e) => isPlainObject(e) && Object.keys(e).every((k) => PLAIN_DOOR_KEYS.has(k))
    && (e.clear_set_type === undefined || e.clear_set_type === 'combo_list');

/**
 * ⛓ F1 owns interior exits; Refuse-now let `exits` through whatever their side, and this slice changes neither way.
 */
const NOT_JUDGED_HERE = new Set(['interior_exit']);

const verdictRefusal = (room, s, extra = {}) => ({
    derivation: true, feature: s.feature, count: extra.count ?? 1, cell: extra.cell ?? null,
    detail: `${s.context} room: ${s.verdict} — ${s.why}`,
});

/** The mark of the older kind of button's door (`MazeRoomEditor._setButton`, and the generator's guards). */
const GUARD_DOOR = 'element_guard';
/** ⛓ M29 (⚖ the maintainer 51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17), a text a person reads. */
const OLD_GUARD_DOOR = 'this door belongs to an older kind of button, which the export cannot describe; replace both with the Button and Door tools';

/** Every string of a saved room, values and keys. */
function wordsOf(value, out = new Set()) {
    if (typeof value === 'string') out.add(value);
    else if (Array.isArray(value)) value.forEach((v) => wordsOf(v, out));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { out.add(k); wordsOf(v, out); }
    return out;
}

const withoutRecords = (payload, records) => {
    const out = { ...payload };
    for (const { lib, id } of records) out[lib] = Object.fromEntries(Object.entries(out[lib]).filter(([k]) => k !== id));
    return out;
};

/**
 * ⛓ F5 lab-maze-mechanisms (⚖ the maintainer 2026-12-17, 1f216e17 Q3) — THE OLD BUTTON AND GUARD-DOOR RECORDS NOTHING IN THE ROOM USES,
 * `[{lib, id}]`: the older button tool writes both, and erasing either leaves its record. The export does not judge them, so
 * a room whose old button and door are gone can be exported again. It only reads: the room's bytes and the extractor's input
 * keep them (the rules are the same with and without, pinned per case in `mazeUnusedRecords.test.js`).
 *
 * A record is USED when its id, or its signal, occurs ANYWHERE else in the saved room, as a value or a key: no list of places
 * to keep, and a field nobody thought of counts. Judged without its one dead partner (the other kind, same signal), so an
 * erased button and its erased door do not keep each other alive; a third record naming the signal counts, dead or not. For
 * a door, a signal a placed button sends is that button's, not a use of the door.
 */
export function unusedGuardRecords(payload) {
    const entriesOf = (lib) => (isPlainObject(payload?.[lib]) ? Object.entries(payload[lib]) : []);
    const sent = new Set((Array.isArray(payload?.buttons) ? payload.buttons : []).map((b) => payload.buttonLib?.[b?.id]?.holds));
    let unused = [
        ...entriesOf('buttonLib').filter(([, e]) => e?.kind === 'button' && e.latch === undefined)
            .map(([id, e]) => ({ lib: 'buttonLib', id, signals: [e.holds], asks: [e.holds] })),
        ...entriesOf('obstacleLib').filter(([, e]) => e?.feature === GUARD_DOOR && (e.clear_set_type ?? 'combo_list') === 'combo_list' && Array.isArray(e.clear_set))
            .map(([id, e]) => { const signals = [...new Set(e.clear_set.flat())]; return { lib: 'obstacleLib', id, signals, asks: signals.filter((n) => !sent.has(n)) }; }),
    ];
    for (;;) {
        const still = unused.filter((c) => {
            const partners = unused.filter((o) => o.lib !== c.lib && o.signals.some((n) => c.signals.includes(n)));
            const words = wordsOf(withoutRecords(payload, partners.length === 1 ? [c, partners[0]] : [c]));
            return ![c.id, ...c.asks].some((n) => words.has(n));
        });
        if (still.length === unused.length) return still.map(({ lib, id }) => ({ lib, id }));
        unused = still;
    }
}

/**
 * ⛓⛓ **WHAT THE EXPORT DECIDES FOR ONE ROOM, BEFORE ANY ANALYSIS RUNS** — `{refusals, stricter, priced}`.
 *
 * `priced` is `derivationContext` (C0, the engine's own pieces); the extractor's own branch is compared with it
 * after the call (`engineRulesOf`), and a disagreement refuses by name (design-11 condition 1).
 * `gameItems`: every item the exported set places. A room judged without it cannot see the other rooms' items.
 */
export function exportVerdictsOf(payload, { gameItems = [] } = {}) {
    const refusals = [];
    const stricter = [];
    for (const f of inexpressibleFeaturesOf(payload)) {
        if (f.feature === HAND_RULES_FIELD) continue; // ⛓ F7: judged below, never a field refusal
        if (f.feature === 'tiles' || f.feature === 'tileKinds' || !DERIVED_FEATURE_CONTAINERS.includes(f.feature)) {
            refusals.push(f);
        }
    }
    // ⛓ F7 (lab-maze-hand-rules): a malformed hand rule refuses by name — there is nothing to check.
    for (const why of handRuleShapeErrors(payload)) {
        refusals.push({ derivation: true, feature: HAND_RULES_FIELD, count: 1, cell: null, detail: why });
    }
    let priced;
    try {
        ({ priced } = derivationContext(payload));
    } catch (e) {
        refusals.push({ derivation: true, feature: 'payload', count: 1, cell: null, detail: `the engine cannot read it — ${e.message}` });
        return { refusals, stricter, priced: null };
    }
    const lib = isPlainObject(payload.obstacleLib) ? payload.obstacleLib : {};
    const libFeatures = (e) => mazeFeaturesOfRecord({ kind: 'lib', name: 'obstacleLib' }, e);
    const unused = unusedGuardRecords(payload);
    const isUnused = (id) => unused.some((c) => c.lib === 'obstacleLib' && c.id === id);
    const judge = (feature, ctx, extra) => {
        let s;
        try {
            s = derivationStatus(feature, { priced, ...ctx });
        } catch (e) {
            refusals.push({ derivation: true, feature, count: 1, cell: null, detail: `${e.name}: ${e.message}` });
            return;
        }
        if (s.verdict === 'derives') return;
        if (s.verdict === 'stricter') stricter.push({ feature, context: s.context, why: s.why });
        else refusals.push(verdictRefusal(null, s, extra));
    };
    try {
        for (const feature of mazeFeaturesOf(withoutRecords(payload, unused))) {
            if (NOT_JUDGED_HERE.has(feature)) continue;
            const ctx = {};
            if (feature === 'rule_gate') {
                ctx.counted = Object.values(lib).some((e) => libFeatures(e).includes('rule_gate') && isCountedRule(e.clear_rule));
            }
            if (feature === 'rope' || feature === 'light_pole') { // ⛓ F4: a carried name that arms a trap is refused
                const kind = feature === 'rope' ? 'rope' : 'pole';
                ctx.arms = carriedEventArms(payload, kind);
                ctx.uncredited = carriesUncredited(payload, kind);
            }
            if (feature === 'arrow_trap' || feature === 'pulser') {
                const world = deserializeMazeWorld(payload);
                ctx.carried = carriedSignalNames(world, feature, { gameItems, strikeFamily: false }).length > 0
                    || lockArmsSignal(world, feature, { gameItems });
                if (feature === 'pulser') ctx.byLock = pulserWaitsForLock(world);
            }
            if (feature === 'block_kind') ctx.knocked = knockedBlocks(deserializeMazeWorld(payload), { gameItems }).length > 0;
            if (feature === 'entry_gate') { // ⛓ F5: not a lab-made lock's own gates, which the rules get exactly (⚖ the maintainer 51dff996, 2026-12-17)
                const on = new Map((payload.obstacles ?? []).map((o) => [`${o.x},${o.y}`, o.id]));
                ctx.gated = (payload.entry_gates ?? []).some((g) => isGatedEntry(g) && !isOwnLockGate(lib, on.get(`${g.x},${g.y}`), g.gate));
            }
            judge(feature, ctx);
        }
    } catch (e) {
        refusals.push({ derivation: true, feature: 'edit half', count: 1, cell: null, detail: `${e.name}: ${e.message}` });
    }
    // ⛔ A library obstacle no edit half claims is a plain key door or it refuses (fail closed): a new kind a later
    //   slice teaches the engine must not export through the extractor before somebody decides it in C0's table.
    const plainDoors = [];
    for (const [id, e] of Object.entries(lib)) {
        if (libFeatures(e).length > 0 || isUnused(id)) continue;
        if (isPlainDoor(e)) plainDoors.push(id);
        else refusals.push({ derivation: true, feature: 'obstacleLib', count: 1, cell: null,
            detail: e?.feature === GUARD_DOOR ? `"${id}": ${OLD_GUARD_DOOR}` : `"${id}" is claimed by no feature's edit half` });
    }
    const placed = (payload.obstacles ?? []).filter((o) => !lib[o?.id] || plainDoors.includes(o.id));
    if (placed.length > 0) judge('door', {}, { count: placed.length, cell: firstCellOf(placed) });
    return { ...handCoverOf(payload, refusals), stricter, priced };
}

/**
 * ⛓⛓ F7 (lab-maze-hand-rules; ⚖ the maintainer R8, 60423bc0, 9696ab76): the refusals a hand rule COVERS leave the list (the
 * export then derives the room through the hand rules, `deriveExportAtlas`). A hand rule is USED when it covers a
 * record of a refused feature, UNUSED otherwise: the feature derives, and the derived rule replaces it (S4).
 * `{refusals, hand: {used, unused}}`, both lists of hand-rule ids; a room without hand rules is unchanged.
 */
function handCoverOf(payload, refusals) {
    const hand = handRulesOf(payload);
    if (hand.length === 0 || refusals.some((r) => r.feature === HAND_RULES_FIELD)) {
        return { refusals, hand: { used: [], unused: [] } };
    }
    const covered = coveredFeaturesOf(payload);
    const refusedFeatures = new Set(refusals.filter((r) => r.derivation).map((r) => r.feature));
    const kept = refusals.filter((r) => !(r.derivation && covered.has(r.feature)));
    const used = [];
    const unused = [];
    for (const h of hand) {
        const features = (h.covers ?? []).flatMap((ref) => {
            const box = ref.lib !== undefined ? payload[ref.lib] : payload[ref.field];
            const record = ref.lib !== undefined ? box?.[ref.id]
                : (box ?? []).find((r) => (ref.id !== undefined ? r?.id === ref.id : r?.x === ref.x && r?.y === ref.y));
            return record ? mazeFeaturesOfRecord(ref.lib !== undefined ? { kind: 'lib', name: ref.lib } : { kind: 'field', name: ref.field }, record) : [];
        });
        (features.some((f) => refusedFeatures.has(f)) ? used : unused).push(h.id);
    }
    return { refusals: kept, hand: { used, unused } };
}

/** `And` of the rules that are not `True_`, duplicates dropped; `True_` when none is left. */
function andOf(rules) {
    const seen = new Set();
    const kept = [];
    for (const r of rules) {
        if (r?.rule === 'True_') continue;
        const k = JSON.stringify(r);
        if (seen.has(k)) continue;
        seen.add(k);
        kept.push(r);
    }
    if (kept.length === 0) return { rule: 'True_' };
    return kept.length === 1 ? kept[0] : { rule: 'And', children: kept };
}

/**
 * ⛓⛓⛓ **THE ENGINE'S RULES FOR ONE ROOM**: `extractPathsAndObstacles` → `compileRegion` with the world's MERGED
 * obstacleLib (the census's chain; the APWorld editor's save and the set capture call the same two), once from the
 * entrance and once from every ARRIVAL cell `origins` names, the rules ANDed per target. A room entered through a
 * linked exit is not entered at its entrance, so the entrance's rule alone can be LOOSER for that arrival (Phase 0
 * § 1.3 measured 80 corpus rooms where it is).
 *
 * @returns {{exits: Map<string, object>, locations: Map<string, object>, mode: 'path'|'priced'|null}}
 */
export function engineRulesOf(payload, { room = null, origins = [], onStart = null } = {}) {
    const world = deserializeMazeWorld(payload);
    const exits = new Map();
    const locations = new Map();
    let mode = null;
    const seen = new Set();
    // ⛓ the starts, de-duplicated first so a progress count names them all ({s} of {S}); same order, same set as before
    const starts = [null, ...origins.filter((o) => o.x !== world.entrance.x || o.y !== world.entrance.y)].filter((o) => {
        const key = o === null ? 'entrance' : `${o.x},${o.y}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    for (const [si, o] of starts.entries()) {
        tell(onStart, { s: si + 1, S: starts.length });
        const w = o === null ? world : { ...world, entrance: { x: o.x, y: o.y } };
        // ⛓ F5: a lock's private name is no item, so no exported rule asks for it (as in a placed library room)
        const { extracted_rules: extracted, obstacle_defs: defs = {} } = rulesWithoutLocalNames(
            extractPathsAndObstacles(w, { regionId: room ?? 'maze_room' }), world.obstacleLib);
        // ⛓ design-11 condition 1: the MODE is read off the extractor's own result (`access_rule` rides on every
        //   target of the priced branch and on none of the path branch), never re-derived.
        const targets = [...extracted.exits, ...extracted.locations];
        const withRule = targets.filter((t) => t.access_rule !== undefined).length;
        const m = targets.length === 0 ? null : withRule === targets.length ? 'priced' : withRule === 0 ? 'path' : 'mixed';
        if (m === 'mixed' || (mode !== null && m !== null && m !== mode)) {
            fail(`the extractor's branch is not one branch for room ${room === null ? '(unnamed)' : `"${room}"`} (${m}/${mode})`);
        }
        mode = mode ?? m;
        const compiled = compileRegion(extracted, { obstacleLib: { ...world.obstacleLib, ...defs } });
        for (const e of compiled.exits) exits.set(e.id, [...(exits.get(e.id) ?? []), e.rule]);
        for (const l of compiled.locations) {
            const k = `${l.position.x},${l.position.y}`;
            locations.set(k, [...(locations.get(k) ?? []), l.rule]);
        }
    }
    const fold = (m) => new Map([...m].map(([k, rs]) => [k, andOf(rs)]));
    return { exits: fold(exits), locations: fold(locations), mode };
}

/** ⛓ The engine rule ANDed onto the overlay's: the overlay only TIGHTENS; a `True_` engine rule changes nothing. */
function withEngineRule(own, engine) {
    if (engine.rule === 'True_') return own;
    if (own === undefined || own === null) return engine;
    return { rule: 'And', children: [engine, own] };
}

/**
 * ⛓⛓ NO CLOCK (lab-maze-export-worker; ⚖ the maintainer da13fd05 Q1, design-16 E1, js-40 E3). The export's result is a
 * function of the set's content and this code only: no time limit, for every caller. Every run is finite by the
 * engine's own COUNTED bounds (the block-world axis and state caps, the hazard and hand-check caps); the lab runs it in
 * a worker the reader can cancel (`mazeExportDerivations.js`). There are three options: `ignoreStamps` (the Full check),
 * `onProgress` (the lab worker's progress listener: counts only, output-only, `tell`) and `gatesOnly` (a world's maze part:
 * the items' gates in rooms with no feature; a room with one stays as it is and is refused by the compile). Any other key — a caller
 * still passing a clock — refuses by name, so a test that injects one cannot pass while testing nothing.
 */
export const EXPORT_DERIVATION_OPTIONS = Object.freeze(['ignoreStamps', 'onProgress', 'gatesOnly']);

/**
 * ⛓ lab-maze-export-worker (⚖ the maintainer 49d38b7b Q2 "show progress", 5ba9428d the line): a progress listener is
 * told COUNTS only — never a time — and is OUTPUT-ONLY (js-40 P2): its return value is ignored and anything it throws
 * is swallowed, so the export's bytes are the same with no listener, a listener, or a throwing one. Only the lab's
 * worker passes one; every other caller passes none (P4).
 */
function tell(listener, event) {
    if (typeof listener !== 'function') return;
    try {
        listener(Object.freeze(event));
    } catch { /* the listener's failure is the listener's, never the export's */ }
}

/**
 * ⛓ The version of the export derivation's CODE, part of the lab's worker cache key (`mazeExportDerivations.js`,
 * design-16 E2): bump it when a change here can move an export's bytes, so a result from older code is never served.
 * ⛓ 2: F4 lab-maze-strike-family — a rope or pole whose carried name arms a trap or a pulser refuses.
 * ⛓ 3: tile-carried-arms — an arrow trap or a pulser whose signal the player can bring in refuses.
 * ⛓ 4: tile-forced-push — a block that could be knocked through a door an item opens refuses.
 * ⛓ 5: F5 lab-maze-mechanisms — a trap or a pulser waiting for a one-sided lock an item opens refuses; a lock's private name
 *   leaves the rules; old button and guard-door records nothing uses are not judged.
 * ⛓ 6: F5's second landing — in a room with no button, block or strike item a pulser waiting for any one-sided lock refuses.
 * ⛓ 7: F6 lab-maze-pull-tool — a trap that pulls you in still refuses, with a new sentence (`PULL_NEEDS_HAND_RULE`); no rule moves.
 * ⛓ 8: maze-finished-promises — an exit or check behind an item's gate also asks for what opens it.
 * ⛓ 9: lab-item-rules — a rule typed on a marked item reaches the file.
 * ⛓ 10: topdown-way-back — a room with moving hazards and a lock condition the hazard law can't read exports.
 * ⛓ 11: lab-and-or-args — an And or Or with its parts under `args` is read, and exported, with them under `children`.
 */
export const MAZE_EXPORT_DERIVATION_VERSION = 11;

/**
 * ⛓ `region` with its rules, each target's also asking for the item gates in its way in the finished room
 * (`mazeGateRules`, ⚖ the maintainer 2026-12-23), and REPORT's lines. `rules` = the engine's, by exit id and cell; null
 * for a room exported with no rules of the engine's.
 */
function withGateRules(region, payload, overlay, origins, rules) {
    const leaves = new Set((overlay?.links ?? []).flatMap((l) => (l.one_way === true ? [l.from] : [l.from, l.to]))
        .filter(([room]) => room === region.map_ref).map(([, id]) => id));
    const cell = (loc) => `${loc.tile[0]},${loc.tile[1]}`;
    const laid = (own, engine) => (engine === undefined ? own : withEngineRule(own, engine));
    const more = gateRulesOf({
        payload,
        exits: region.exits.map((e) => ({
            id: e.exit_id, x: e.entrance_tile[0], y: e.entrance_tile[1], rule: laid(e.access_rule, rules?.exits.get(e.exit_id)), leaves: leaves.has(e.exit_id),
        })),
        items: region.locations.map((l) => ({ name: l.name, x: l.tile[0], y: l.tile[1], rule: laid(l.access_rule, rules?.locations.get(cell(l))) })),
        entrance: payload.entrance,
        arrivals: origins,
    });
    const and = (engine, extra) => (extra === undefined ? engine : withEngineRule(engine?.rule === 'True_' ? undefined : engine, extra.rule));
    const at = new Map(region.locations.map((l) => [cell(l), more.items.get(l.name)]));
    return {
        rules: rules && {
            ...rules,
            exits: new Map([...rules.exits].map(([id, r]) => [id, and(r, more.exits.get(id))])),
            locations: new Map([...rules.locations].map(([k, r]) => [k, and(r, at.get(k))])),
        },
        more,
        notes: [['exit', more.exits], ['check', more.items]].flatMap(([kind, asks]) => [...asks].map(([id, m]) => ({
            kind: GATE_NOTE_KIND, region_id: region.region_id, id, message: gateRuleSentence(kind, id, m),
        }))),
    };
}

/** A copy of `rule` with the parts of every `And` and `Or` under `children`: a lock's own condition can have them under `args.rules`. */
const withChildren = (rule) => {
    const parts = rule?.args?.rules ?? rule?.children;
    return Array.isArray(parts) ? { ...rule, children: parts.map(withChildren) } : rule;
};

/**
 * The cells the player reaches with the hazards moving, one Set for each way into the room (the entrance and every arrival),
 * with every item the room asks for: an item only ever adds moves, so what is not reached with all of them never is.
 */
function hazardReachByStart(payload, origins) {
    const world = conditionItems().swapIn(deserializeMazeWorld(payload));
    const starts = new Map([world.entrance, ...origins].map(({ x, y }) => [`${x},${y}`, { x, y }]));
    const { hazards } = readableHazards(world);
    return [...starts.values()].map((from) => hazardReachCells(world, from, new Set(hazardLawAxis(world).items), hazards).cells);
}

/**
 * ⛓ lab-moving-hazards (⚖ the maintainer 2026-12-24) — REPORT's lines for the exits and checks of `region` that the room's moving
 * hazards take away: `engine`'s rule can be met and `hazarded`'s, the same with the hazards, never can. A rule asks for EVERY
 * way in, so one blocked way is enough for "never": the line says whether no way in reaches the target, or only some do.
 * Searched only when a rule became "never", which is after `hazardExportRules` has read the room without refusing.
 */
function hazardBlockNotes(region, engine, hazarded, payload, origins) {
    const never = (kind, id) => neverHolds(withChildren(hazarded[kind].get(id))) && !neverHolds(withChildren(engine[kind].get(id)));
    const cellOf = new Map((payload.exits ?? []).map((e) => [e.exit_id, `${e.x},${e.y}`]));
    const lost = [
        ...region.exits.filter((e) => never('exits', e.exit_id)).map((e) => ['exit', e.exit_id, cellOf.get(e.exit_id)]),
        ...region.locations.map((l) => ['check', l.name, `${l.tile[0]},${l.tile[1]}`]).filter(([, , cell]) => never('locations', cell)),
    ];
    if (lost.length === 0) return [];
    const reached = hazardReachByStart(payload, origins);
    return lost.filter(([, , cell]) => !reached.every((cells) => cells.has(cell))).map(([kind, id, cell]) => ({
        kind: HAZARD_NOTE_KIND, region_id: region.region_id, id,
        message: reached.some((cells) => cells.has(cell))
            ? `moving hazards block ${kind} "${id}" from at least one way in, so the exported rule says it can't be reached`
            : `moving hazards keep the player from ${kind} "${id}" for good`,
    }));
}

/** The arrival cells of room `index`, `{x, y, exitId}`: every exit a link lands on (both ends of a two-way link, a one-way's `to`). The export's search and the hand-rule check both start there. */
function arrivalsOf(entries, overlay, index) {
    const exitsById = new Map((entries[index]?.payload?.exits ?? []).map((e) => [e.exit_id, e]));
    const out = [];
    for (const link of overlay?.links ?? []) {
        const ends = link.one_way === true ? [link.to] : [link.from, link.to];
        for (const [room, exitId] of ends) {
            const e = room === index ? exitsById.get(exitId) : null;
            if (e) out.push({ x: e.x, y: e.y, exitId });
        }
    }
    return out;
}

/** The kind of the note a hand rule's verdict writes (none for `verified`). */
const HAND_NOTE_KIND = Object.freeze({ unverified: 'hand_rule_unverified', looser: 'hand_rule_looser' });

/**
 * ⛓⛓⛓ **THE DERIVED EXPORT ATLAS**: the overlay's atlas, each room's exits and marked locations carrying the
 * engine's rule ANDed with the overlay's. Refuses BY NAME (the whole export) at the first room it cannot derive.
 *
 * @returns {{atlas: object, notes: object[], rooms: object[]}}
 */
export function deriveExportAtlas(atlas, entries, overlay, options = {}) {
    const unknown = Object.keys(options ?? {}).filter((k) => !EXPORT_DERIVATION_OPTIONS.includes(k));
    if (unknown.length > 0) {
        fail(`deriveExportAtlas: unknown option(s) ${unknown.map((k) => `"${k}"`).join(', ')} — the export has no clock `
            + `and takes only ${EXPORT_DERIVATION_OPTIONS.map((k) => `"${k}"`).join(', ')}`);
    }
    const ignoreStamps = options?.ignoreStamps === true;
    const onProgress = typeof options?.onProgress === 'function' ? options.onProgress : null;
    // ⛓ progress: R counts only the rooms that are analysed (a room Refuse-now already exports is skipped at once)
    const R = onProgress ? atlas.regions.filter((g) => inexpressibleFeaturesOf(entries[g.map_ref]?.payload).length > 0).length : 0;
    let r = 0;
    const notes = [];
    const rooms = [];
    const handRules = [];
    const handResults = {}; // room → its check's result, for the lab to save (`handRules` goes into rules.json, this does not)
    // ⛓ every item the exported game has: `compileRegionAtlas` makes them from these and nothing else
    const gameItems = [...new Set(atlas.regions.flatMap((g) => g.locations ?? []).map((l) => l.vanilla_item).filter((n) => typeof n === 'string' && n !== ''))];
    const regions = atlas.regions.map((region) => {
        const index = region.map_ref;
        const payload = entries[index]?.payload;
        const room = region.region_id;
        // ⛔ A room Refuse-now already exports is NOT re-derived: its export stays byte-equal to base (the licence).
        //   Phase 0 § 1.4: the extractor's dead-end exits would turn 5 such committed rooms' True_ into False_.
        //   Only the gate of an item with a rule of its author's is asked for, as in every room.
        if (inexpressibleFeaturesOf(payload).length === 0) {
            const { more, notes: gateNotes } = withGateRules(region, payload, overlay, arrivalsOf(entries, overlay, index), null);
            if (gateNotes.length === 0) return region;
            notes.push(...gateNotes);
            const also = (list, id, asks) => list.map((t) => (asks.has(t[id]) ? { ...t, access_rule: withEngineRule(t.access_rule, asks.get(t[id]).rule) } : t));
            return { ...region, exits: also(region.exits, 'exit_id', more.exits), locations: also(region.locations, 'name', more.items) };
        }
        if (options.gatesOnly) return region;
        const { refusals, stricter, priced: roomPriced, hand } = exportVerdictsOf(payload, { gameItems });
        if (refusals.length > 0) fail(exportRefusalSentence(room, refusals));
        for (const id of hand.unused) {
            notes.push({
                kind: 'hand_rule_unused', region_id: room, id,
                message: handRuleUnusedNote(id, room),
            });
        }
        // ⛓ F7: a room whose refused features its hand rules cover derives through the TOKEN PROJECTION (`mazeHandRule`):
        //   the engine's rules on P, each token replaced by its hand rule, then checked against the REAL room.
        const used = new Set(hand.used);
        const usedPayload = used.size === 0 ? null
            : { ...payload, [HAND_RULES_FIELD]: handRulesOf(payload).filter((h) => used.has(h.id)) };
        const projected = usedPayload ? projectHandRules(usedPayload) : null;
        const analysed = projected ? projected.payload : payload;
        let priced = roomPriced;
        if (projected) {
            try {
                ({ priced } = derivationContext(analysed));
            } catch (e) {
                fail(exportRefusalSentence(room, [{ derivation: true, feature: HAND_RULES_FIELD, count: used.size, cell: null, detail: `the hand rules' projection cannot be read — ${e.message}` }]));
            }
        }
        const origins = arrivalsOf(entries, overlay, index);
        r += 1;
        const at = { r, R, room };
        // ⛓ (b′) LIFTED (⚖ the maintainer 49d38b7b, "Lift it, but also show progress somehow."): a priced room with linked
        //   arrivals is analysed from every arrival like any other room; the analysis runs in the lab's worker, which
        //   the reader can cancel. It newly exported 0 rooms when lifted: every committed priced room (and its editable
        //   copy) refuses earlier, by shared_world, rule_gate or interior exits. ⛔ design-16 C3: a slice that lifts any
        //   of those for priced rooms re-measures them (real arrivals, stranding, never-looser) before they export —
        //   the guard row in `mazeExportDerivedRules.test.js` fails if one exports without them.
        let rules;
        try {
            rules = engineRulesOf(analysed, {
                room, origins,
                ...(onProgress ? { onStart: ({ s, S }) => tell(onProgress, { ...at, step: 'start', s, S }) } : {}),
            });
        } catch (e) {
            fail(exportRefusalSentence(room, [{ derivation: true, feature: 'analysis', count: 1, cell: null, detail: `the engine refused it — ${e.message}` }]));
        }
        // ⛓ HAZ-EXPORT-1: `step` and the extractor never read `hazards`; the room's hazard rule (`mazeHazardRule`, the
        //   native oracle from the same starts) is ANDed on and VERIFIED, or the room refuses by name.
        tell(onProgress, { ...at, step: 'hazards' }); // ⛓ from the call site: no hook in mazeHazardRule (content-14's)
        const hazarded = hazardExportRules(analysed, rules, { origins });
        if (hazarded.refusals) fail(exportRefusalSentence(room, hazarded.refusals));
        notes.push(...hazardBlockNotes(region, rules, hazarded, analysed, origins));
        rules = hazarded;
        if (projected) {
            const sub = (m) => new Map([...m].map(([k, r]) => [k, substituteTokens(r, projected.tokens)]));
            rules = { ...rules, exits: sub(rules.exits), locations: sub(rules.locations) };
        }
        const gated = withGateRules(region, payload, overlay, origins, rules);
        rules = gated.rules;
        notes.push(...gated.notes);
        if (projected) {
            const world = deserializeMazeWorld(payload);
            const exitTile = new Map([...world.exits.values()].map((e) => [e.exit_id, `${e.x},${e.y}`]));
            const exported = [
                ...[...rules.exits].map(([id, r]) => [exitTile.get(id), r, `exit "${id}"`]),
                ...[...rules.locations].map(([k, r]) => [k, r, `location [${k}]`]),
            ];
            if (exported.some(([, r]) => hasToken(r))) fail(exportRefusalSentence(room, [{ derivation: true, feature: HAND_RULES_FIELD, count: 1, cell: null, detail: 'a hand rule\'s token survived its substitution' }]));
            // ⛓ F7 Full check (⚖ the maintainer 9696ab76 Q5 (a)): the lab's worker and `verify-hand-rules.mjs` run THIS path with
            //   `ignoreStamps: true` — one code path, no second copy of the check. With no clock, the export's check runs
            //   to the same counted bounds; a trusted stamp is the only difference.
            const foreign = [carriedClosingNames, knockingItems, askedNames].some((f) => f(world, { gameItems }).length > f(world).length);
            // ⛓ a stamp's key is the room alone: when ANOTHER room's item can set a trap off, open a block's way or be what a gate asks for, the stamp never saw it
            // ⛓ …nor the room's links: a stamp says which starts it was checked from, and counts only while they are today's
            const { starts, unknown } = handRuleStartsOf(world, origins);
            const startsNow = savedStartsOf({ starts, unknown });
            const stamped = ignoreStamps || foreign ? null : trustedStampOf(payload, startsNow);
            let result;
            let source = 'stamp';
            if (stamped) {
                result = stamped;
            } else {
                source = 'export';
                result = checkHandRuleRoom(payload, exported, {
                    starts, unknownArrival: unknown, gameItems,
                    ...(onProgress ? { onInventory: ({ i, I }) => tell(onProgress, { ...at, step: 'hand', i, I }) } : {}),
                });
            }
            handResults[room] = keptResultOf({ ...result, starts: startsNow });
            for (const id of used) {
                handRules.push({ room, id, verdict: result.verdict, ...(result.reason ? { reason: result.reason } : {}), source });
                if (result.verdict === 'verified') continue;
                notes.push({
                    kind: HAND_NOTE_KIND[result.verdict], region_id: room, id, reason: result.reason ?? null, source,
                    message: handRuleVerdictNote(id, room, result),
                });
            }
        }
        if (rules.mode !== null && (rules.mode === 'priced') !== priced) {
            fail(exportRefusalSentence(room, [{
                derivation: true, feature: 'mode', count: 1, cell: null,
                detail: `the extractor ran its ${rules.mode} branch, and the derivation table read the room as ${priced ? 'priced' : 'unpriced'}`,
            }]));
        }
        const exits = region.exits.map((exit) => {
            const engine = rules.exits.get(exit.exit_id);
            if (engine === undefined) fail(exportRefusalSentence(room, [{ derivation: true, feature: 'analysis', count: 1, cell: null, detail: `the engine priced no rule for exit "${exit.exit_id}"` }]));
            const access = withEngineRule(exit.access_rule, engine);
            return access === exit.access_rule ? exit : { ...exit, access_rule: access };
        });
        const locations = region.locations.map((loc) => {
            const engine = rules.locations.get(`${loc.tile[0]},${loc.tile[1]}`);
            if (engine === undefined) fail(exportRefusalSentence(room, [{ derivation: true, feature: 'analysis', count: 1, cell: null, detail: `the engine priced no rule for location "${loc.name}"` }]));
            const access = withEngineRule(loc.access_rule, engine);
            return access === loc.access_rule ? loc : { ...loc, access_rule: access };
        });
        for (const s of stricter) {
            notes.push({
                kind: 'derived_rule_stricter', region_id: room,
                message: `${s.feature} in a ${s.context} room: the derived rule may demand MORE than the room needs (never less) — ${s.why}`,
            });
        }
        rooms.push({ room, mode: rules.mode, stricter: stricter.map((s) => s.feature) });
        return { ...region, exits, locations };
    });
    return { atlas: { ...atlas, regions }, notes, rooms, handRules, handResults };
}


/** The structural half: a well-formed payload's wall/open cells. */
function structuralGridOf(payload) {
    const { width, height, tiles, entrance } = payload ?? {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
        fail('mazeAtlasDerivation: a payload needs integer width/height, got '
            + `${JSON.stringify({ width, height })}`);
    }
    if (!Array.isArray(tiles) || tiles.length !== width * height) {
        fail(`mazeAtlasDerivation: a ${width}x${height} payload needs ${width * height} tiles, `
            + `got ${Array.isArray(tiles) ? tiles.length : JSON.stringify(tiles)}`);
    }
    return {
        width,
        height,
        cells: tiles.map((t) => ({
            kind: t === TILE_WALL ? 'wall' : 'open',
            conditions: [],
            faces: {},
            dirs: {},
            manual: [],
            labels: [],
        })),
        origin: { x: 0, y: 0 },
        // the finished room starts where the author's does: the rules are worked out from there
        ...(Number.isInteger(entrance?.x) && Number.isInteger(entrance?.y) ? { entrance: { x: entrance.x, y: entrance.y } } : {}),
        unclassified: [],
        review: [],
        sinks: [],
    };
}

/** ⛓ The sentence REPORT and the access-rule form show for a room whose floor is split (⚖ the maintainer 2026-12-20). `room` is the number on screen. */
function splitFloorText(room, name, { stranded, first, pulls }) {
    const one = stranded === 1;
    return `Room ${room} ("${name}") can't be exported: ${one ? '1 tile' : `${stranded} tiles`} of its floor can't be reached from the entrance, `
        + `${one ? '' : 'the first '}at (${first.x},${first.y}). `
        + (one ? 'Connect it, or turn it into a wall.' : 'Connect them, or turn them into walls.')
        + (pulls ? ' A trap that pulls you in doesn\'t count as a connection.' : '');
}

/**
 * ⛔⛔ **ONE COMPONENT, ASSERTED — the refusal that stands in for a subgraph.**
 *
 * @returns {null|{why: string, split?: {stranded: number, first: {x, y}, pulls: boolean}}} why the payload is not one component, or null
 */
function multiComponentReason(payload, label) {
    const { width, height, tiles, entrance } = payload;
    const floors = [];
    tiles.forEach((t, i) => { if (t !== TILE_WALL) floors.push(i); });
    if (floors.length === 0) return { why: `${label} has no floor tile at all` };
    if (!isPlainObject(entrance) || !Number.isInteger(entrance.x) || !Number.isInteger(entrance.y)) {
        return { why: `${label} carries no integer \`entrance\` to flood from` };
    }
    const isWalkable = (x, y) => tiles[y * width + x] !== TILE_WALL;
    if (!isWalkable(entrance.x, entrance.y)) {
        return { why: `${label}'s entrance [${entrance.x},${entrance.y}] stands on a WALL` };
    }
    // ⛓ `reachableFrom` answers in `"x,y"` KEYS, not indices — the spelling
    //   both substrates' overlays already use.
    const reached = reachableFrom(width, height, isWalkable, entrance);
    const stranded = floors.filter((i) => !reached.has(`${i % width},${Math.floor(i / width)}`));
    if (stranded.length === 0) return null;
    const [first] = stranded;
    const why = `${label}'s floor splits into more than one component — ${stranded.length} tile(s) `
        + `cannot be reached from the entrance [${entrance.x},${entrance.y}] (the first is `
        + `[${first % width},${Math.floor(first / width)}]). ⛔ REFUSED here rather than emitted `
        + 'as a `subgraph`: `regionAtlasMazeProjection` recomputes the components and THROWS a '
        + 'sentence about a stale atlas when they disagree, and a room whose two halves are '
        + 'separate is a room the author has not finished, not a sub-region.';
    return {
        why,
        split: { stranded: stranded.length, first: { x: first % width, y: Math.floor(first / width) }, pulls: (payload.pulls ?? []).length > 0 },
    };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE DERIVATION
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ A region's id is the ENTRY's own id — author-chosen, unique within the
 * library (`regionLibraryValidator.js`) and STABLE across a restamp, so a
 * reorder moves `map_ref` and leaves every AP region name where it was.
 * `map_ref` is the INDEX, because that is what addresses the room.
 */
const regionIdFor = (entry, index) => {
    if (typeof entry?.entry_id !== 'string' || entry.entry_id.length === 0) {
        fail(`mazeAtlasDerivation: entries[${index}] carries no \`entry_id\`. ⛔ REFUSED rather `
            + 'than numbered: the entry id is what the AP region is named after and what a '
            + 'reorder must NOT move, and inventing one here would give two libraries the same '
            + 'region names.');
    }
    return entry.entry_id;
};

/**
 * Build a region atlas from a region LIBRARY's entries plus an authored overlay.
 *
 * @param {object[]} entries  a region library's `entries[]` (substrate 'maze')
 * @param {object} overlay    `{rooms, links, start}` — the AUTHORED half
 * @param {object} [deps]
 * @param {number} [deps.tileSize]  a maze payload's coordinates ARE tiles, so 1
 * @param {Function} [deps.note]
 * @param {object} [deps.atlas]     the envelope for `createEmptyAtlas`
 * @returns {{atlas: object, dropped: string[], stats: object}} UNSTAMPED — the
 *   caller owns identity, exactly as the Seedling derivation leaves it.
 */
export function deriveAtlas(entries, overlay = {}, deps = {}) {
    const { note } = deps;
    const tileSize = deps.tileSize ?? 1;
    if (!Array.isArray(entries) || entries.length === 0) {
        fail('mazeAtlasDerivation: deriveAtlas needs a non-empty `entries` array — a region '
            + 'library with no entries is not a set anybody can edit');
    }
    /**
     * ⛔⛔ **THE MAP DOCUMENT IS REQUIRED, AND THE VALIDATOR IS WHY.** Every
     * region here names a `map_ref`, and `regionAtlasValidator` refuses an atlas
     * that names one without saying which document those ids live in — *"a
     * region names a map_ref, so the document those level ids live in has to be
     * identified"*. For the maze that document is the LIBRARY the entries came
     * from, which this function is not handed; `deriveAtlasOf` supplies it from
     * `library_id`. ⛔ REFUSED rather than defaulted: an atlas that named some
     * other library's id would compile and be traceable to the wrong rooms.
     */
    if (typeof deps.atlas?.mapDocument !== 'string' || deps.atlas.mapDocument.length === 0) {
        fail('mazeAtlasDerivation: deriveAtlas needs `deps.atlas.mapDocument` — the region '
            + 'LIBRARY these entries came from. Every region carries a `map_ref` (its entry '
            + 'INDEX) and the atlas validator refuses a map_ref whose document is unnamed.');
    }
    /**
     * ⛓⛓ **THE REFUSAL IS PER ENTRY NOW, AND THAT IS THE WHOLE POINT** (EDITOR
     * INTEGRATION W1, plan §2.2 #1).
     *
     * It used to be per DOCUMENT: `[...new Set(entries.map(e => e.substrate))]`
     * had to be exactly one id, and a library mixing maze with anything else
     * was refused whole — while the refusal's own text conceded *"a region
     * library may legally mix them"*. That was the honest thing to say when
     * nothing downstream could carry a per-room substrate. Now the atlas region
     * can (`region.substrate`) and `compileRegionAtlas` dispatches on it, so the
     * document-level refusal is the last thing standing between a mixed library
     * and a mixed world.
     *
     * ⛔ WHAT DOES NOT CHANGE: an entry this derivation cannot READ is still
     * refused. `mazeGridFor` reads a tile-grid maze payload and a bounce entry's
     * `{size, platforms[], springs[]}` is not one — it would be mis-read, not
     * merely mis-labelled. So the refusal survives at the ENTRY, naming which
     * one and what it declared, which is what lets a library mixing maze with a
     * substrate W2 teaches this about fail at the row rather than at the
     * document.
     */
    entries.forEach((entry, index) => {
        const declared = entry?.substrate;
        if (declared === READS_SUBSTRATE) return;
        fail(`mazeAtlasDerivation: entry ${index} (\`${entry?.entry_id ?? '?'}\`) declares `
            + `${JSON.stringify(declared)}; this derivation reads \`${READS_SUBSTRATE}\` payloads `
            + '(a tile grid) and would silently mis-read any other kind. ⛓ A region library may '
            + 'legally mix substrates and the ATLAS can now carry one per region — so this is a '
            + 'refusal about what THIS derivation can read, not about the library.');
    });

    /**
     * ⛓⛓ **`game` IS A GAME, NOT A SUBSTRATE** (EDITOR INTEGRATION W1, plan §1).
     *
     * This used to put the ENTRIES' substrate in the `game` slot — a category
     * error that only looked right while a maze library's substrate and its
     * identity were the same word. They are different questions: `game` says
     * WHAT THIS DOCUMENT IS OF (it reaches `rules.region_atlas.game`, the
     * compiler's `substrateIdFor(atlas.game)` and, unstamped, `atlas_id`),
     * while the substrate says WHAT PLAYS IT — and that now lives on the
     * regions, one per entry, where it belongs.
     *
     * ⛓ The LIBRARY is what this atlas is of, so `deriveAtlasOf` supplies its
     * `name ?? library_id`. A caller holding only a bare `entries[]` array —
     * which is what `deriveAtlas` takes — names no library at all, and the
     * readable substrate is the only true thing left to say about the document;
     * that is what this fallback is, and `deriveAtlasOf` overrides it through
     * the same `deps.atlas` seam every other envelope field travels on.
     * ⛔ `createEmptyAtlas` REFUSES a nameless `game` (it used to default to
     * `'seedling'`), so there is no silent mislabelling either way.
     */
    const session = new AtlasSession(createEmptyAtlas({
        game: READS_SUBSTRATE, tileSize, ...(deps.atlas ?? {}),
    }));

    // Regions first, so a link can name any of them.
    entries.forEach((entry, index) => {
        const regionId = regionIdFor(entry, index);
        const payload = entry.payload ?? {};
        // ⛔ THE GRID IS BUILT HERE TOO, so a payload the COMPILE would choke on
        // is refused while the reader is still looking at the derivation.
        structuralGridOf(payload);
        const broken = multiComponentReason(payload, `entry "${regionId}" (room ${index})`);
        if (broken) {
            const error = new MazeAtlasDerivationError(`mazeAtlasDerivation: ${broken.why}`);
            // ⛓ `reportTextAt(offset)`: the same sentence with a world's room number, where this set's rooms start at `offset`
            if (broken.split) {
                error.reportTextAt = (offset) => splitFloorText(index + offset, regionId, broken.split);
                error.reportText = error.reportTextAt(0);
            }
            throw error;
        }
        session.addRegion({
            region_id: regionId,
            name: entry.name ?? regionId,
            bounds: { x: 0, y: 0, w: payload.width, h: payload.height },
            map_ref: index,
            // ⛓⛓ THE ENTRY'S OWN SUBSTRATE, WRITTEN ON ITS OWN REGION — never
            //   the DOCUMENT's. Today the per-entry refusal above means every
            //   entry that gets here declares the same id, so the two readings
            //   agree; the moment W2 teaches this derivation a second payload
            //   kind they stop agreeing, and a document-wide value would then
            //   label every region with whatever the first entry happened to be.
            //   Read it off the entry now, while the two are still the same, so
            //   the change that separates them is not also the change that has
            //   to notice this line.
            substrate: entry.substrate,
            // ⛓ `manual`: a maze region's access rules come from the AUTHORED
            //   overlay. The enum is analyzer|manual|mixed and nothing else.
            rules_source: 'manual',
        });
    });

    // Boundary exits: one per payload exit, `exit_id` VERBATIM.
    entries.forEach((entry, index) => {
        const regionId = regionIdFor(entry, index);
        for (const exit of entry.payload?.exits ?? []) {
            if (typeof exit?.exit_id !== 'string' || exit.exit_id.length === 0) {
                fail(`mazeAtlasDerivation: entry "${regionId}" has an exit with no \`exit_id\``);
            }
            const tile = [exit.x, exit.y];
            const added = session.addExit(regionId, {
                exit_id: exit.exit_id,
                tiles: [tile],
                // ⛓ A TELEPORTER SAYS SO; anything else is an EDGE whose side
                //   `deriveEdgeSide` reads off the bounds. ⛔ `kind` is a CLOSED
                //   enum (edge|teleporter) — 'crossing' would fail the atlas's
                //   own structural pass.
                //   ⛔ F1: an exit whose `side` is null is INTERIOR (teleporter, door, seam) whatever its tile — it is
                //   never handed to `deriveEdgeSide` (⚖ design-11 condition 2).
                ...(exit.isTeleporter === true || exit.side === null ? { kind: 'teleporter' } : {}),
            });
            // ⛔ THE PAYLOAD'S `side` IS A CROSS-CHECK, NOT A CARRIED VALUE. The
            // atlas derives the side from the tile and the bounds; if the two
            // disagree the payload's geometry and its metadata have drifted, and
            // an atlas that trusted the metadata would place the door on the
            // wrong wall of the projected world.
            if (added.kind === 'edge' && exit.side && added.side !== exit.side) {
                fail(`mazeAtlasDerivation: entry "${regionId}" exit "${exit.exit_id}" says side `
                    + `"${exit.side}" but its tile [${tile}] is on the "${added.side}" bounds `
                    + `line of the ${entry.payload.width}x${entry.payload.height} room. ⛔ The `
                    + 'side is DERIVED from the geometry and the payload\'s own label disagrees '
                    + '— the entry is stale against its tiles.');
            }
        }
    });

    // Connections: the AUTHORED links, and nothing else knows them.
    for (const [i, link] of (overlay.links ?? []).entries()) {
        const from = [regionIdFor(entries[link.from[0]], link.from[0]), link.from[1]];
        const to = [regionIdFor(entries[link.to[0]], link.to[0]), link.to[1]];
        try {
            session.connect(from, to, { one_way: link.one_way ?? LINK_ONE_WAY_DEFAULT });
        } catch (e) {
            fail(`mazeAtlasDerivation: overlay.links[${i}] (${endpointKey(link.from)} → `
                + `${endpointKey(link.to)}) could not be wired — ${e.message}`);
        }
    }

    // Locations: a payload item the overlay has MARKED, and only those.
    entries.forEach((entry, index) => {
        const regionId = regionIdFor(entry, index);
        const items = entry.payload?.items ?? [];
        for (const row of overlay.rooms?.[String(index)]?.locations ?? []) {
            const item = items[row.item];
            if (item === undefined) {
                fail(`mazeAtlasDerivation: the overlay marks item ${row.item} of room ${index} `
                    + `("${row.name}"), but entry "${regionId}" holds ${items.length} item slot(s)`);
            }
            session.addLocation(regionId, {
                name: row.name,
                tile: [item.x, item.y],
                vanilla_item: row.vanilla_item,
                // ⛓ lab-item-rules (⚖ the maintainer 2026-12-23): the rule typed on the item, like an exit's
                access_rule: overlay.rooms[String(index)].rules?.[locationRuleKey(row.name)],
            });
        }
    });

    /**
     * ⛓ THE START. `overlay.start` is a room INDEX; absent, entry 0 is the
     * start and the note SAYS so — a reader can then tell "nobody chose" from
     * "the choice was applied".
     */
    const startRoom = Number.isInteger(overlay.start) ? overlay.start : 0;
    if (!Number.isInteger(overlay.start)) {
        note?.('the overlay names no `start`, so entry 0 is the start region');
    }
    if (entries[startRoom] === undefined) {
        fail(`mazeAtlasDerivation: overlay.start names room ${startRoom}, and the library has `
            + `${entries.length}`);
    }
    session.setStart(regionIdFor(entries[startRoom], startRoom));

    /**
     * ⛔ A ROOM WITH NO DOOR AT ALL IS **KEPT**, and that is the opposite of the
     * Seedling derivation's ruling — deliberately. Seedling DROPS a doorless
     * region because a vanilla room with no link is a trap room or an orphan
     * that no link in the whole map reaches (`seedlingAtlasDerivation.js:405-418`).
     * A maze library entry with no link yet is a room the author has ADDED and
     * not wired, which is the normal state of an editor mid-edit; dropping it
     * would make it vanish from the strip. The REPORT names it instead — an
     * unwired exit is a `warn` and an unreachable region REFUSES the export.
     */
    const atlas = session.atlas;
    return {
        atlas,
        dropped: [],
        stats: {
            rooms: entries.length,
            regions: atlas.regions.length,
            exits: atlas.regions.reduce((n, r) => n + r.exits.length, 0),
            locations: atlas.regions.reduce((n, r) => n + r.locations.length, 0),
            connections: atlas.vanilla_layout.connections.length,
        },
    };
}

/**
 * ⛓ The derivation a SESSION's record goes through: derive, then hang the
 * overlay's authored EXIT rules on it.
 *
 * ⛓ `applyOverlayRules` comes from `procgenCore/setOverlay.js` — E3b moved it
 * there, which is what §26.5 asked for. It is a pure function of an atlas and a
 * `Map<room, Map<exit_id, rule>>` with nothing Seedling in it, and its refusal
 * (*"a rule that vanished would leave the author believing a door is gated and
 * the compiler treating it as free"*) is exactly the refusal the maze wants.
 * ⛓ Until E3b this import reached across into `seedlingDemo/`, which is the
 * cross-substrate reach the move retires.
 */
export function deriveAtlasOf(recordIn, deps = {}) {
    // ⛓ F2 (⚖ js-35): a view-only room is derived as the pre-F2 capture wrote it — see `derivationViewOf`
    const record = derivationViewOf(recordIn);
    const library = record?.library ?? {};
    const derived = deriveAtlas(library.entries ?? [], record?.overlay ?? {}, {
        ...deps,
        // ⛓ THE ENVELOPE IS THE LIBRARY'S OWN — its id is the map document,
        //   its name and description travel, and a caller may still override.
        atlas: {
            mapDocument: library.library_id,
            // ⛓⛓ THE LIBRARY IS WHAT THIS ATLAS IS *OF* — its `game` (W1).
            //   Not the entries' substrate: that answers "what plays it" and
            //   rides on the regions now. `name` first because it is what a
            //   reader sees in `rules.region_atlas.game`; `library_id` when the
            //   pack is unnamed, so the slot is never empty and never a literal.
            //   ⚠ Both are the library's own — every committed pack carries a
            //   `name` (demo-maze/bounce/runner, measured), so the fallback is
            //   for hand-assembled and in-editor libraries.
            ...(library.name || library.library_id
                ? { game: library.name || library.library_id } : {}),
            ...(library.name ? { name: library.name } : {}),
            ...(library.description ? { description: library.description } : {}),
            ...(deps.atlas ?? {}),
        },
    });
    const { atlas, applied } = applyOverlayRules(derived.atlas, exitRulesByRoom(record?.overlay));
    return { ...derived, atlas, applied };
}

/**
 * ⛓⛓ **THE EXPORT'S ATLAS** (lab-maze-export-derived-rules): `deriveAtlasOf`, then the engine's rules on every room
 * that carries a feature (`deriveExportAtlas`). The maze set's REPORT derives through this AND `rulesJsonOf` compiles
 * through it, so the atlas the report shows and the atlas the rules were compiled from are one atlas (the lab door's
 * `atlasAtDoor` compares their regions). ⛔ It does not throw for a room the export refuses: it hands back the
 * authoring atlas with `derivation.refused` (the error), and `rulesJsonOf` throws that.
 */
export function deriveExportAtlasOf(recordIn, deps = {}, exportOpts = {}) {
    const record = derivationViewOf(recordIn); // ⛓ F2 (⚖ js-35) — see `derivationViewOf`
    const derived = deriveAtlasOf(record, deps);
    try {
        const exported = deriveExportAtlas(derived.atlas, record?.library?.entries ?? [], record?.overlay, exportOpts);
        return {
            ...derived, atlas: exported.atlas,
            derivation: { rooms: exported.rooms, notes: exported.notes, handRules: exported.handRules, handResults: exported.handResults, refused: null },
        };
    } catch (e) {
        if (!(e instanceof MazeAtlasDerivationError)) throw e;
        return { ...derived, derivation: { rooms: [], notes: [], handRules: [], refused: e } };
    }
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE FIRST MAZE-OWNED `compileRegionAtlas` CALLER
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ The condition vocabulary. An EDITOR's author has already typed the rule
 * tree, so `resolveCondition` is the IDENTITY and `conditionKey` is the tree's
 * canonical text — the same ruling D1 made for the Seedling overlay's
 * `locationGuard` (§20.2: *"a second indirection would name a thing already in
 * hand"*). ⚠ A maze payload declares no cell conditions at all, so neither is
 * reached by the projection today; they are supplied because the compiler
 * refuses without them and a caller that passed `undefined` would be relying on
 * that.
 */
export const MAZE_CONDITION_DEPS = Object.freeze({
    resolveCondition: (condition) => condition ?? null,
    conditionKey: (condition) => JSON.stringify(condition),
});

/**
 * ⛓⛓ **`rules.json` FOR A MAZE LIBRARY** — the same signature Seedling's
 * `rulesJsonOf` has, so `setEditorCore.reportOver` binds either one.
 *
 * ⛔ `gridFor` reads the ENTRY the region's `map_ref` names. A region without an
 * integer `map_ref` gets no grid and the projection reports it as
 * `regions_without_map_ref` — this derivation gives every region one, so that
 * list is empty and the REPORT would say so if it ever were not.
 */
export function rulesJsonOf(session, deps = {}, { compileRegionAtlas, gameName = 'Maze Library', derived: given = null } = {}) {
    if (typeof compileRegionAtlas !== 'function') {
        fail('mazeAtlasDerivation: rulesJsonOf needs `compileRegionAtlas` injected — it lives in '
            + '`procgenPipeline/` and this module names no pipeline dependency of its own');
    }
    const record = derivationViewOf(session.record()); // ⛓ F2 (⚖ js-35) — see `derivationViewOf`
    const entries = record?.library?.entries ?? [];
    // ⛓ lab-maze-export-worker (js-40 H1 b): `derived` is THIS record's `deriveExportAtlasOf` result, worked out in the
    //   lab's worker (`mazeExportDerivations.js` checks the key before handing it in); without it, derive here as before.
    const derived = given ?? deriveExportAtlasOf(record, deps);
    if (derived.derivation.refused) throw derived.derivation.refused;
    const judged = new Set(derived.derivation.rooms.map((r) => r.room));
    const handRules = derived.derivation.handRules ?? [];
    const { rules, report } = compileRegionAtlas(derived.atlas, {
        gameName,
        // ⛓ F7 (⚖ the maintainer 9696ab76 Q3 (a)): every hand rule's verdict rides the slot's OPAQUE `provenance`, read by no
        //   game and no generator; sent ONLY when a hand rule was used, so every other export is byte-equal.
        ...(handRules.length > 0 ? { provenance: { hand_rules: handRules } } : {}),
        sidecarFlavor: 'maze',
        mazeProjection: {
            ...MAZE_CONDITION_DEPS,
            // ⛓ A room `deriveExportAtlas` judged and derived compiles on its wall/open grid with the ENGINE's rules on
            //   its targets; any other region goes through Refuse-now's strict `mazeGridFor`.
            gridFor: (region) => {
                const entry = entries[region.map_ref];
                if (!entry) return null;
                return judged.has(region.region_id) ? structuralGridOf(entry.payload)
                    : mazeGridFor(entry.payload, { room: region.region_id });
            },
        },
    });
    if (Array.isArray(report?.maze_notes)) report.maze_notes.push(...derived.derivation.notes);
    return {
        rules, report, atlas: derived.atlas, stats: derived.stats, dropped: derived.dropped,
        derivation: { rooms: derived.derivation.rooms, notes: derived.derivation.notes, handRules },
    };
}

/** ⛓ Re-exported so the tile vocabulary has ONE spelling here too. */
export { TILE_FLOOR, TILE_WALL };
