#!/usr/bin/env node
/**
 * The `seedling_playthrough_maze` preset: Seedling's PLAYTHROUGH atlas, restricted to a growing list of
 * levels, projected into the MAZE substrate (tile-primitives Stage 2, session tile-primitives-stage2-l15).
 *
 * ⚖ The user, 2026-10-21: "New tiny preset. I'll want to gradually expand it to include all of Seedling."
 * So the preset is named for that growth, and `LEVELS` below is the one place it grows: add a region id,
 * regenerate, and every level with an INTERACTION (a block, a button, a rock — derived from the semantics
 * tables, never listed by hand) plays as one shared level world; the rest project as they always have.
 *
 * The restricted atlas is the playthrough atlas with:
 *   - only the listed regions, each played in the maze (their `substrate: flash_seedling` dropped — the
 *     compile's maze flavour is the default);
 *   - only the vanilla connections between listed regions (the others are UNWIRED and omitted, which the
 *     compile report names);
 *   - the playthrough's start when its region is listed, else `START_LEVEL` (else the first listed region),
 *     at its first sub-region;
 *   - its identity restamped (a different document must not keep the source's content hash).
 * The shared-world ownership comes from the playthrough atlas's OWN persisted partition
 * (`atlases/seedling-subregion-partition.json`, keyed by the SOURCE atlas id).
 *
 * ⛓ THE GRID IS THE ATLAS'S OWN (session tile-primitives-levels-gap3; ⚖ the user, 2026-10-21: "Atlas's own
 * grid"). The playthrough atlas was analysed on its generator's OVERLAY grid over the DELIVERED (set-patched)
 * rooms, so the projection recomputes on exactly that (`playthroughGridFor` + `playthroughAnalyzerOptions`,
 * the pair the partition generator re-runs) and reads the entity rows off the delivered rooms too. On the
 * raw transcription 45 of the 115 regions disagreed with their own atlas (overlay cells, pruned pockets).
 * The grid is the hand-ruled one (`playthroughHandRuledGridFor`, session tile-primitives-sphere-order-6): it moves only the
 * conditions of L40's Fire cells, never which cells are gated, so the partition still holds. Since session tile-mechanisms-m2-w1
 * it carries the ANNOTATED PUZZLE LOCKS too (`playthroughPuzzleLockGridFor`, below): `enter` gates on the cell of a lock a
 * verdict names (L40's (32,30), inside one sub-region of the partition) and its interior piece cells' own conditions back.
 *
 * Deterministic, so `--check` is an exact byte gate.
 *
 * ⛓ THE SOURCE (ER E4c): `--source=<atlas.json>` compiles that atlas instead of the committed playthrough atlas — its rooms
 * must be the committed atlas's (only its connections may differ: an entrance shuffle's graph, `make-seedling-er-preset.mjs
 * --atlas-out=<file>`), and its output goes to `--out=<rules.json>`, which a `--source` run must name (it never writes the
 * preset above). See `buildPlaythroughMaze`'s `source`.
 *
 * Usage:
 *   node scripts/procgen/make-seedling-playthrough-maze.mjs [--check] [--quiet] [--source=<atlas.json> --out=<rules.json>]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { compileRegionAtlas, formatCompileReport } from '../../frontend/modules/procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity } from '../../frontend/modules/procgenPipeline/regionAtlasValidator.js';
import { stringifyRulesJson } from '../../frontend/modules/shared/rulesJsonBuilder.js';
import { seedlingMazeProjectionDeps } from '../../frontend/modules/flashPanel/seedlingAtlasAnalysis.js';
import { apRegionName } from '../../frontend/modules/procgenPipeline/regionAtlasValidator.js';
import { SHARED_WORLD_ALPHABET } from '../../frontend/modules/procgenPipeline/regionAtlasMazeProjection.js';
import { SEEDLING_TILE_SIZE } from '../../frontend/modules/flashPanel/seedlingSemantics.js';
import { crossRoomButtonsOf, inRoomLatchButtonsOf, persistenceEffect, IN_ROOM_POLE_GATE_KIND } from '../../frontend/modules/flashPanel/seedlingObstacleEvents.js';
import { PERSISTENCE_RESPONSE } from '../../frontend/modules/seedlingDemo/levelWorld.js';
import {
    PLAYTHROUGH_MAP, playthroughHandRuledGridFor, playthroughGridFor, playthroughAnalyzerOptions, playthroughRopeEvents,
    setPlaythroughLandingAtlas, playthroughLandingGates, buildPlaythroughAtlas, playthroughEventLayer, permissiveBindings,
    playthroughHandInputs, playthroughEncounterLockOpeners, playthroughRockFireSides, playthroughLavaTrapPullMap, playthroughSandTrapCuts,
} from './make-seedling-playthrough-rules.mjs';
import { levelWorldFits } from '../../frontend/modules/mazeRoom/tileSpike/deriveLevelWorldLogic.js';
import { stepsToFarthestGround } from '../../frontend/modules/mazeRoom/mazeGeometry.js';
import { deserializeMazeWorld } from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';
import { itemNamesInRule } from '../../frontend/modules/procgenCore/ruleItemNames.js';
import { VICTORY_ITEM } from '../../frontend/modules/seedlingDemo/seedlingAtlasDerivation.js';
import * as OV from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { PUSHABLE_KINDS } from '../../frontend/modules/flashPanel/seedlingBlockPaths.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { readDerivedRuleTable, applyDerivedRuleTable, composedDisagreeMessage } from './seedlingDerivedRuleTable.js';
import { withoutSandTrapCuts } from './seedlingSandTrapCut.js';
import { apExitNamesByEndpoint } from '../../frontend/modules/procgenPipeline/entranceRandomizationReach.js';

argvHelp(import.meta.url);
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ATLAS_DIR = resolve(REPO, 'frontend/modules/flashPanel/atlases');
export const OUT_FILE = resolve(REPO, 'frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');
/** The committed playthrough atlas: the default SOURCE, and the rooms every source must carry. */
export const PLAYTHROUGH_ATLAS_FILE = resolve(ATLAS_DIR, 'seedling-playthrough.json');

/**
 * ⚖ The levels this preset carries, in atlas order. It GROWS (the user's ruling above) — since session
 * tile-primitives-sphere-order-1 in the FIRST-REACH order of the `seedling_playthrough` seed-1 sphere log (⚖ 2026-10-25:
 * "Start adding levels, and the features they require, in the order of the other playthrough's sphere log"): sphere 0's
 * L2–L11 + L94 joined L0 + L13–L20; L86, the last of sphere 0, once its landing under L0's building1 was floor (the
 * playthrough grid takes a building's footprint from its Pixelmask, session tile-primitives-pixelmask-l86). Sphere 0.1 (session
 * tile-primitives-sphere-order-2, ⚖ 2026-10-26 "All 14"): L1 L12 L33 L35 L36 L44 L59 L60 L67 L87 L88 L89 L92 L95 — L12's touched event locks
 * and L67's struck block were built for them. Sphere 2.2 (session tile-primitives-sphere-order-3, ⚖ 2026-10-27 "All 12"): L21–L31 + L37,
 * which needed no new feature (L28's rope holds its fallrock on the grass lock's button — a minted rope, like L16's). Spheres 3.5 + 3.7
 * (session tile-primitives-sphere-order-4, ⚖ 2026-10-27 "L34 + L32"): L34 and L32 — L32's two locations on one tile spill one to the
 * nearest free floor cell (the projection's `location_stacked`); its boss fight stays the rules' static weapon gate. Sphere 4.5
 * (session tile-primitives-sphere-order-5, ⚖ 2026-10-27 "All 6"): L38 L45 L46 L47 L48 L49 — L38's ButtonRoom, which opens L39's wand lock,
 * is a location on its own cell (⚖ "Location on the cell"); the lock's side waits for L39. Sphere 5.3 (session
 * tile-primitives-sphere-order-6, ⚖ 2026-10-28 "All 3"): L39 L40 L43 — L39's wand lock is laid on its own cell, opened by that press
 * (⚖ "Lock cell opened by event"), and the pocket it seals has its doors gated on it (⚖ "Lay the producer's door gates"); L40's
 * Fire cells carry the rules' corpse ruling, Fire AND a weapon (`playthroughHandRuledGridFor`, ⚖ "Static now, mechanism later").
 * Sphere 5.6 (session tile-primitives-sphere-order-7, ⚖ 2026-10-28 "All 13"): L50–L56 L61–L63 L90 L91 L93 — L61's and L63's ButtonRooms light
 * L63's and L62's poles (press locations, as L38's); L63's two in-room poles, lit by a Spear thrust from a stance that is not the faced
 * cell, gate only the L65 landings, so they are not carried here (⚖ "5.6 now, footprints next, then poles"). Sphere 6.1 (session
 * tile-primitives-lightpoles, ⚖ 2026-10-28 "L64 + every pole"): L64 — and every LightPole whose light kills a DarkTrap is laid in its
 * level's world (⚖ "Rope-shaped, stances"): the DarkTraps are one obstacle, opened by a Spear thrust from one of the pole's stances or by
 * the event that lights it (L62's: L63's ButtonRoom press; L63's: their own in-room events, now produced and carried). Spheres 6.5, 6.10
 * and 7.8 (session tile-primitives-sphere-order-8, ⚖ 2026-10-29 "All 7"): L41 L42 (off L40), L57 L58 and L65 L66 L68 — L58's Yeti talk is
 * a location on its talk circle and its portal's cell carries the producer's gate (⚖ "Talk location + portal door"); L65's landings in
 * L63's two pole pockets carry the producer's in-room-pole gates on their exit cells in both worlds (⚖ "World doors + framing").
 * Sphere 8.5 (session tile-primitives-sphere-order-9, ⚖ 2026-10-29 "All 11 + LavaTrap pull"): L69–L75 L80 L83–L85 — L80's LavaTraps
 * reel the player across the lava onto their own cells (the rules producer's one-way Dark Suit lifts), so L80 plays as one level world
 * whose `pulls` are the producer's own discs (⚖ "Forced pull, rules' disc"). Sphere 9.10 (session tile-primitives-sphere-order-10,
 * ⚖ 2026-10-30 "All 4"): L76–L79 — L79's Dark Suit prices L80's pulls in the preset; L77 is one level world with its one trap; L78's
 * one step into two discs goes to the trap whose disc the walk enters first (⚖ "First range entered": the producer's `yields`).
 * Sphere 10.2 (session tile-primitives-sphere-order-11, ⚖ 2026-10-30 "All 12"): L82 L96–L106 — L101's pole is lit through a wall
 * from r4c2, so its event is that sub-region's location: every in-room pole entry carries the producer's place (⚖ "Producer's side,
 * all poles"). Sphere 11.6 (session tile-primitives-sphere-order-12, ⚖ 2026-10-31 "All 7"): L107–L109 L111–L114, which needed no new
 * feature. L107 plays as the rules have it (⚖ "As the rules have it"): its fire block and pulser sit in walled cells behind an
 * in-level latching ButtonRoom whose shove only tames the Crusher, a hazard neither model carries. L3 → L111 needs Swim in the maze
 * (the approach is water; probe-confirmed), which the rules do not charge: a named open row, the rules unchanged for now.
 * Spheres 12.2 + 12.3 (session tile-primitives-sphere-order-13, ⚖ 2026-11-01 "L115 + L110"): L115 and L110 — the last levels the
 * sphere log reaches (L81 is not in the atlas). L115 brings L113's FinalDoor lower row into L113's world, whose transcription gated it on
 * the Seals alone; one entity's body cells now share one gate (`unifyEntityGates` in the projection, ⚖ "Switch to (B) unified gate").
 */
export const LEVELS = Object.freeze([
    'level_0', 'level_1', 'level_2', 'level_3', 'level_4', 'level_5', 'level_6', 'level_7', 'level_8', 'level_9', 'level_10', 'level_11',
    'level_12', 'level_13', 'level_14', 'level_15', 'level_16', 'level_17', 'level_18', 'level_19', 'level_20', 'level_21', 'level_22',
    'level_23', 'level_24', 'level_25', 'level_26', 'level_27', 'level_28', 'level_29', 'level_30', 'level_31', 'level_32', 'level_33', 'level_34',
    'level_35', 'level_36', 'level_37', 'level_38', 'level_39', 'level_40', 'level_41', 'level_42', 'level_43', 'level_44', 'level_45', 'level_46',
    'level_47', 'level_48', 'level_49', 'level_50', 'level_51', 'level_52', 'level_53', 'level_54', 'level_55', 'level_56', 'level_57', 'level_58',
    'level_59', 'level_60', 'level_61', 'level_62', 'level_63', 'level_64', 'level_65', 'level_66', 'level_67', 'level_68', 'level_69',
    'level_70', 'level_71', 'level_72', 'level_73', 'level_74', 'level_75', 'level_76', 'level_77', 'level_78', 'level_79', 'level_80',
    'level_82', 'level_83', 'level_84', 'level_85', 'level_86',
    'level_87', 'level_88', 'level_89', 'level_90', 'level_91', 'level_92', 'level_93', 'level_94',
    'level_95', 'level_96', 'level_97', 'level_98', 'level_99', 'level_100', 'level_101', 'level_102', 'level_103', 'level_104',
    'level_105', 'level_106', 'level_107', 'level_108', 'level_109', 'level_110', 'level_111', 'level_112', 'level_113', 'level_114',
    'level_115',
]);

/**
 * Where the preset starts while the playthrough's own start (level_0) is not listed. Pinned rather than "the
 * first listed": growing LEVELS outward (⚖ "L13 + L17", session tile-primitives-grow-levels) put L13 first in
 * atlas order, and the start is what the in-app row and the sphere log are measured from. With level_0 listed
 * (ring 2, ⚖ "level_0, row walks in", session tile-primitives-grow-ring2) the preset starts where the game does
 * and this is only the fallback for a batch without it.
 */
export const START_LEVEL = 'level_14';

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** The playthrough atlas cut down to `levels`, restamped. Pure. */
export function restrictAtlas(atlas, levels, { start: fallback } = {}) {
    const keep = new Set(levels);
    const missing = levels.filter((id) => !atlas.regions.some((r) => r.region_id === id));
    if (missing.length > 0) throw new Error(`the playthrough atlas has no region(s) ${missing.join(', ')}`);
    const regions = atlas.regions.filter((r) => keep.has(r.region_id))
        // eslint-disable-next-line no-unused-vars
        .map(({ substrate, ...rest }) => rest);
    const layout = atlas.vanilla_layout ?? {};
    const startKept = keep.has(layout.start_region);
    const startRegion = regions.find((r) => r.region_id === fallback) ?? regions[0];
    const start = startKept ? layout.start_region : startRegion.region_id;
    const startSub = startKept ? layout.start_sub_region : startRegion.subgraph?.sub_regions?.[0];
    const restricted = {
        ...atlas,
        regions,
        vanilla_layout: {
            ...layout,
            start_region: start,
            ...(startSub !== undefined ? { start_sub_region: startSub } : {}),
            connections: (layout.connections ?? []).filter((c) => keep.has(c.from[0]) && keep.has(c.to[0])),
        },
    };
    if (startSub === undefined) delete restricted.vanilla_layout.start_sub_region;
    return stampAtlasIdentity(restricted, 'seedling');
}

/**
 * ⛓ ARROW TRAPS + ROPES (session tile-primitives-arrow-rope, ⚖ 2026-10-22 "Both: this visit + event item") — the
 * playthrough rules' ROPE EVENTS for `levels`: each minted rope's event location (cut in the sub-region its tile
 * borders) and the exit gates of the game landings in its lane (L17's stairs land in L16's lane: that departure
 * costs the cut). Derived by the rules producer (`playthroughRopeEvents`); PLACE is read off the atlas's persisted
 * partition, the same rule, since this compile does not run the producer's analysis pass. A gate or event whose
 * ends are not all in `levels` is left out (its exit is not wired here).
 */
export function ropeEventsFor(atlas, partition, levels) {
    const keep = new Set(levels);
    const place = (row) => {
        const region = atlas.regions.find((r) => r.map_ref === row.level);
        const part = partition.regions?.[region?.region_id];
        if (!region?.subgraph?.sub_regions) return { region_id: region.region_id, side: apRegionName(region.region_id) };
        if (!part) throw new Error(`rope events: the partition has no entry for ${region.region_id}`);
        const [x, y] = [Math.floor(row.x / SEEDLING_TILE_SIZE), Math.floor(row.y / SEEDLING_TILE_SIZE)];
        const [px, py] = part.origin ?? [0, 0];
        const beside = new Set([[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]
            .map(([nx, ny]) => part.rows[ny - py]?.[nx - px]).filter((ch) => ch && ch !== '.')
            .map((ch) => part.sub_regions[SHARED_WORLD_ALPHABET.indexOf(ch)]));
        if (beside.size !== 1) {
            throw new Error(`rope events: L${row.level} rope@${row.x},${row.y} borders sub-regions [${[...beside].join(', ')}] — one was expected`);
        }
        const [sub] = beside;
        return { region_id: region.region_id, sub_region: sub, side: apRegionName(region.region_id, sub) };
    };
    const { events, exitGates } = playthroughRopeEvents(atlas, { place });
    const conns = atlas.vanilla_layout?.connections ?? [];
    return {
        events: events.filter((e) => keep.has(e.region_id)),
        exitGates: exitGates.filter((g) => keep.has(g.region_id) && conns.some((c) => c.from[0] === g.region_id
            && c.from[1] === g.exit_id && keep.has(c.to[0]))),
    };
}

/**
 * ⛓ LANDING GATES (session tile-primitives-gated-tiles, ⚖ 2026-10-22 "Landing gates now") — the playthrough rules'
 * `exitGates` for a landing on LETHAL terrain (L49 → L50 lands in water: the departure costs the Swim), for `levels`.
 * Derived by the rules producer (`playthroughLandingGates`) over the WHOLE atlas, never hand-coded: the maze world
 * already gates that water, and without these the preset's AP layer was looser than its own world (the whole-game
 * certifier: 17 exits). A gate whose crossing is not wired inside `levels` is left out, as `ropeEventsFor` does.
 */
export function landingGatesFor(atlas, levels) {
    const keep = new Set(levels);
    setPlaythroughLandingAtlas(atlas);
    const conns = atlas.vanilla_layout?.connections ?? [];
    return playthroughLandingGates(atlas).filter((g) => keep.has(g.region_id) && conns.some((c) => (
        (c.from[0] === g.region_id && c.from[1] === g.exit_id && keep.has(c.to[0]))
        || (c.one_way !== true && c.to[0] === g.region_id && c.to[1] === g.exit_id && keep.has(c.from[0])))));
}

/** The rule kinds whose args name items (`item_name`, `item_names`/`items` lists, `item_counts`/`items` maps), and those naming none. */
const ITEM_RULE_KINDS = new Set(['Has', 'HasAll', 'HasAny', 'HasAllCounts', 'HasAnyCount', 'HasFromList', 'HasFromListUnique', 'CountItem']);
const ITEMLESS_RULE_KINDS = new Set(['True_', 'False_', 'Constant', 'And', 'Or', 'Not', 'Compare', 'CanReachRegion', 'CanReachLocation', 'CanReachEntrance']);

/**
 * ⛓ An event no world can produce is carried only while a kept rule NEEDS it (session tile-primitives-sphere-order-7, ⚖ 2026-10-28
 * "5.6 now, footprints next, then poles"): L63's in-room LIGHTPOLES are lit by a Spear thrust from a stance that is not the faced
 * cell, which the maze cannot do yet, and their light kills only the darktraps over L63's L65 landings — with L65 unlisted the
 * events gate nothing, and carrying them would only add locations no world prices. Dropping one can leave another unneeded, so
 * to a fixpoint. The whole-game compile, where L65 is listed, still carries and names them. A rule names an item through any
 * item-bearing kind (a multi-item node naming an event keeps it, designer review); a kind whose items cannot be read is refused by
 * name rather than read as naming none. Pure: returns the kept `layer.events`.
 * @param {{events:object[], internalExitRules:object[], exitGates:object[]}} layer
 * @param {(name:string) => boolean} produced does a maze world produce this event
 */
export function neededEvents(layer, produced) {
    // The names: `itemNamesInRule` (keyed on the ARG, walking every nesting — children, args.rules, Not's condition, Compare's
    // sides, the count kinds' item MAPS); every nested rule node's kind must be one we know.
    const ruleNames = (rule, acc) => {
        for (const n of itemNamesInRule(rule)) acc.add(n);
        (function walk(v) {
            if (Array.isArray(v)) { for (const x of v) walk(x); return; }
            if (!v || typeof v !== 'object') return;
            if (typeof v.rule === 'string') {
                if (!ITEM_RULE_KINDS.has(v.rule) && !ITEMLESS_RULE_KINDS.has(v.rule)) {
                    throw new Error(`events: a kept rule has a "${v.rule}" node, whose items this layer cannot read — ${JSON.stringify(v)}`);
                }
            }
            for (const x of Object.values(v)) walk(x);
        })(rule);
        return acc;
    };
    let events = layer.events;
    for (let dropped = true; dropped;) {
        const needed = new Set();
        for (const e of events) ruleNames(e.access_rule, needed);
        for (const r of layer.internalExitRules) ruleNames(r.rule, needed);
        for (const g of layer.internalExitGates ?? []) ruleNames(g.rule, needed);
        for (const g of layer.exitGates) ruleNames(g.rule, needed);
        const before = events.length;
        // ⛓ rules-near-side-fixes: an event's CREDIT (a second place to earn its item, `eventCreditAt`) is kept with its item.
        events = events.filter((e) => produced(e.item ?? e.name) || needed.has(e.item ?? e.name));
        dropped = events.length < before;
    }
    return events;
}

/**
 * The rules producer's event layer over the WHOLE source atlas, built once per process and source (its analysis pass).
 * `rooms` (default: `atlas` itself) is the atlas whose ROOMS the source carries — it must be the producer's own build, byte
 * for byte. A source whose connections differ from its rooms' (`buildPlaythroughMaze`'s `source`) takes its layer over its
 * OWN connections (a landing gate or a rope lane follows the crossing that lands there), as the rules producer's compile does.
 */
const producerLayers = new Map();
function wholeEventLayer(atlas, rooms = atlas) {
    if (!producerLayers.has(atlas.atlas_id)) {
        const doc = buildPlaythroughAtlas();
        if (JSON.stringify(doc) !== JSON.stringify(rooms)) {
            throw new Error('the playthrough atlas is stale against its producer — run make-seedling-playthrough-rules.mjs');
        }
        const over = rooms === atlas ? doc : atlas;
        setPlaythroughLandingAtlas(over);
        producerLayers.set(atlas.atlas_id, playthroughEventLayer(over));
    }
    return producerLayers.get(atlas.atlas_id);
}

/** A latched lock event's `opens_from` (`playthroughEncounterLockOpeners`), or nothing for a lock that is not an encounter lock. */
function encounterOpensFrom(obstacle) {
    const opensFrom = obstacle ? playthroughEncounterLockOpeners(obstacle.level).get(`${obstacle.class}@${obstacle.x},${obstacle.y}`) : undefined;
    return opensFrom ? { opens_from: opensFrom } : {};
}

/**
 * ⛓ EVENTS AS LOCATIONS (session tile-primitives-events-as-locations, ⚖ 2026-10-23 "All AP; world rocks+locks" +
 * "Carry + name") — the playthrough rules' OBSTACLE, LOCK, BUTTON and TALK events for `levels`, with the exit gates
 * and the latched locks' internal exit rules they bring. Derived by the rules producer (`playthroughEventLayer`, the
 * one function its own compile calls), never hand-coded: without them the preset's AP layer was looser than the game
 * wherever a crossing depends on an event (whole game: 24 event locations, 18 gated exits, 10 lock returns). An event
 * the maze world cannot produce (a cross-room button, a talk) is carried all the same, so the AP layer is never looser
 * than the game; the certifier names it. A row whose region (or, for a gate, whose crossing) is not in `levels` is
 * left out, as `ropeEventsFor` does; a kept rule naming an event this compile does not mint throws by name.
 */
export function eventLayerFor(atlas, levels, { minted = [], rooms = atlas } = {}) {
    const keep = new Set(levels);
    const layer = wholeEventLayer(atlas, rooms);
    const conns = atlas.vanilla_layout?.connections ?? [];
    const out = {
        events: layer.events.filter((e) => keep.has(e.region_id)),
        internalExitRules: layer.internalExitRules.filter((r) => keep.has(r.region_id)),
        internalExitGates: (layer.internalExitGates ?? []).filter((g) => keep.has(g.region_id)),
        exitGates: layer.exitGates.filter((g) => keep.has(g.region_id) && conns.some((c) => c.from[0] === g.region_id
            && c.from[1] === g.exit_id && keep.has(c.to[0]))),
    };
    // The events the maze WORLD models (⚖ "All AP; world rocks+locks"): an obstacle's opens it once carried, a latched
    // lock's is what its far side's crossing costs. A cross-room press or a talk has no world mechanism (⚖ "Carry + name").
    // ⛓ A cross-room PRESS (session tile-primitives-sphere-order-5, ⚖ 2026-10-27 "Location on the cell") is produced in its
    // PRESSER's world: the event is a location on the ButtonRoom's own cell (`ButtonRoom.update`: a body standing on it presses
    // it, and the press latches). Its far side — the target the event opens in another level — is not modelled yet (⚖ "Later, with L39").
    // ⛓ An IN-ROOM POLE's event (session tile-primitives-lightpoles, ⚖ 2026-10-28 "Rope-shaped, stances") is produced in its
    // own level's world: a Spear thrust from one of the pole's stances lights it, and the cut IS the event (mode 'pole').
    const mode = new Map([
        ...layer.obstacle.events.map((e) => [e.name, 'open']), ...layer.locks.events.map((e) => [e.name, 'latch']),
        ...layer.buttons.events.filter((e) => e.fields.action?.presser).map((e) => [e.name, 'press']),
        ...layer.poles.events.map((e) => [e.name, 'pole']),
        // ⛓ A TALK (session tile-primitives-sphere-order-8, ⚖ 2026-10-29 "Talk location + portal door") is produced in its
        // writer's world: a location on a tile inside the NPC's talk circle (the L58 Yeti; the L114 Watcher).
        ...layer.talks.events.map((e) => [e.name, 'talk']),
    ]);
    out.events = neededEvents(out, (name) => mode.has(name));
    // `rule` = the event's own location rule: a sub-region world lays a touched lock no crossing uses by it (⚖ "Lay
    // touched event cells", session tile-primitives-sphere-order-2).
    out.world = out.events.filter((e) => mode.has(e.name)).map((e) => ({
        name: e.name, side: e.fields.side, mode: mode.get(e.name), obstacle: e.fields.obstacle, rule: e.access_rule ?? null,
        // ⛓ every target the press opens (session tile-lay-l40-latches: an in-room press's group, laid as its latch's locks)
        ...(mode.get(e.name) === 'press' ? { presser: e.fields.action.presser, targets: e.fields.targets ?? [e.fields.obstacle] } : {}),
        // ⛓ ENCOUNTER KILL ARMS (session tile-encounter-kill-arms): a latched encounter lock names the neighbours whose side
        // clears its room, and with what (`playthroughEncounterLockOpeners`, the rules' own side grades).
        ...(mode.get(e.name) === 'latch' ? encounterOpensFrom(e.fields.obstacle) : {}),
    }));
    // ⛓ A press's FAR side (session tile-primitives-sphere-order-6, ⚖ 2026-10-28 "Lock cell opened by event"): a target the press
    // REMOVES — the producer's own `persistenceEffect` says 'opens' (L39's wand lock, `tSet < 0`: built gone once {39,8} is in
    // `persistence_cleared`) — stands on its own cell in its own level's world (mode 'target'), opened by the event alone, when that
    // level is listed. A target the press does NOT remove is not laid: a cross-room LIGHTPOLE is lit, not gone (its light kills the
    // DarkTraps it reaches): its level's world takes the press as the pole's `opened_by` instead (mode 'lit', session
    // tile-primitives-lightpoles) — the pole's bodies open by the press, or by a thrust from one of its stances.
    // ⛓ RULES l20-button-latch: an IN-ROOM latch's target (`inRoomLatchButtonsOf`) is laid like a cross-room one when the press
    // OPENS it — a `Lock` (model response 'lock-despawn') handed `activate = true` (`publish`): its cell opens by the event alone,
    // as the game's lock does once its group is published (the producer's `inRoomLatchAnalysis` asks the same question).
    const targets = crossRoomButtonsOf(PLAYTHROUGH_MAP).flatMap((b) => b.targets);
    const inRoomTargets = inRoomLatchButtonsOf(PLAYTHROUGH_MAP).flatMap((b) => b.targets);
    const opens = (o) => {
        const t = targets.find((x) => x.level === o.level && x.type === o.class && x.x === o.x && x.y === o.y);
        if (!t) {
            const own = inRoomTargets.find((x) => x.level === o.level && x.type === o.class && x.x === o.x && x.y === o.y && x.tag === o.tag);
            if (own) return PERSISTENCE_RESPONSE[own.type] === 'lock-despawn' && own.publish === true;
            throw new Error(`press target ${o.class}@${o.x},${o.y} in L${o.level} is no cross-room button's target`);
        }
        return persistenceEffect(t, PERSISTENCE_RESPONSE[t.type]).effect === 'opens';
    };
    const opened = new Set();
    for (const e of out.world.filter((w) => w.mode === 'press')) {
        if (!atlas.regions.some((r) => r.map_ref === e.obstacle.level && keep.has(r.region_id))) continue;
        if (e.obstacle.class === 'lightpole') {
            // ⛓ rules-pole-credits (⚖ the maintainer 2026-12-22 "Fix it"): a pole its own room's thrust also earns the event at (a
            // CREDIT there) reports the event when struck, exactly as an in-room pole does (mode 'pole': the cut IS the event), and
            // the event, whoever earned it, lights it on every later visit. A pole with no credit is only lit by the press.
            const credits = layer.buttons.credits.filter((c) => c.fields.credit_of === e.name && keep.has(c.region_id));
            if (credits.length > 1) throw new Error(`events: ${e.name} is earned at ${credits.map((c) => c.fields.side).join(', ')} — one pole reports from one place`);
            out.world.push(credits.length === 1
                ? { name: e.name, side: credits[0].fields.side, mode: 'pole', obstacle: e.obstacle, rule: credits[0].access_rule }
                : { name: e.name, side: null, mode: 'lit', obstacle: e.obstacle, rule: null });
            continue;
        }
        if (!opens(e.obstacle)) continue;
        out.world.push({ name: e.name, side: null, mode: 'target', obstacle: e.obstacle, rule: null });
        opened.add(e.name);
    }
    // ⛓ ... and the pocket it seals (⚖ 2026-10-28 "Lay the producer's door gates"): each of the producer's cross-room-press
    // gates on a kept, wired door of a laid target is laid on that exit's cell in its world (mode 'door'), on the press's event.
    const all = new Set(layer.events.map((e) => e.name));
    const pressNames = new Set(layer.buttons.events.filter((e) => e.fields.action?.presser).map((e) => e.name));
    for (const g of out.exitGates.filter((x) => x.kind === 'cross-room-press')) {
        const named = [];
        (function walk(r) { if (r?.rule === 'Has' && pressNames.has(r.args.item_name)) named.push(r.args.item_name); for (const c of r?.children ?? []) walk(c); })(g.rule);
        if (named.length === 0) throw new Error(`${g.region_id}/${g.exit_id}: a cross-room-press gate on ${JSON.stringify(g.rule)} names no press`);
        if (!named.some((n) => opened.has(n))) continue;
        if (g.rule.rule !== 'Has') {
            throw new Error(`${g.region_id}/${g.exit_id}: the door of a laid press target is gated on ${JSON.stringify(g.rule)}, not on the press alone`);
        }
        const level = atlas.regions.find((r) => r.region_id === g.region_id).map_ref;
        out.world.push({ name: g.rule.args.item_name, side: null, mode: 'door', door: { level, exit_id: g.exit_id }, rule: null });
    }
    // ⛓ ... and the producer's IN-ROOM POLE and TALK gates (session tile-primitives-sphere-order-8, ⚖ 2026-10-29 "World doors +
    // framing", "Talk location + portal door"): a kept, wired exit the producer gates on a pole's light (the L63/L65 pocket
    // landings: no round trip into the dead end below a dark trap) or on a talk (the L58 Yeti's portal) carries that gate on its
    // cell in its world, the producer's rule as it stands (`gate`), once every event it names is produced here — a gate on an
    // event no world makes would only shut a door the certifier already names.
    const talkNames = new Set(layer.talks.events.map((e) => e.name));
    for (const g of out.exitGates) {
        const talk = (() => { const n = []; (function walk(r) { if (r?.rule === 'Has' && talkNames.has(r.args.item_name)) n.push(r.args.item_name); for (const c of r?.children ?? []) walk(c); })(g.rule); return n; })();
        if (g.kind !== IN_ROOM_POLE_GATE_KIND && talk.length === 0) continue;
        const events = [...itemNamesInRule(g.rule)].filter((n) => all.has(n));
        if (events.length === 0) throw new Error(`${g.region_id}/${g.exit_id}: a ${g.kind ?? 'talk'} gate on ${JSON.stringify(g.rule)} names no event`);
        if (!events.every((n) => out.world.some((w) => w.name === n && w.mode !== 'door'))) continue;
        const level = atlas.regions.find((r) => r.region_id === g.region_id).map_ref;
        out.world.push({ name: events.join(' + '), side: null, mode: 'door', door: { level, exit_id: g.exit_id }, rule: null, gate: g.rule });
    }
    const have = new Set([...out.events.map((e) => e.name), ...minted]);
    const named = (rule, acc = []) => {
        if (rule?.rule === 'Has' && all.has(rule.args.item_name)) acc.push(rule.args.item_name);
        for (const c of rule?.children ?? []) named(c, acc);
        return acc;
    };
    for (const [what, rule] of [
        ...out.events.map((e) => [`event "${e.name}"`, e.access_rule]),
        ...out.internalExitRules.map((r) => [`${r.region_id} ${r.from} -> ${r.to}`, r.rule]),
        ...out.internalExitGates.map((g) => [`${g.region_id} ${g.from} -> ${g.to} (gate)`, g.rule]),
        ...out.exitGates.map((g) => [`${g.region_id}/${g.exit_id}`, g.rule]),
    ]) {
        const stray = named(rule).filter((n) => !have.has(n));
        if (stray.length) throw new Error(`events: ${what} needs ${stray.join(', ')}, whose region is not in the levels`);
    }
    return out;
}

/**
 * ⛓ The rules producer's OWN permissive bound (`permissiveBindings`, `"<atlas region>/<binding>"`: what its analysis
 * pass leaves uncharged on purpose, e.g. L89's Feather), read from its run — never copied — for the certifier's
 * `permissive` option (session tile-primitives-sphere-order-2, ⚖ 2026-10-26: a STRICTER maze row there is accepted by name).
 */
export function playthroughPermissiveLocations({ source = null } = {}) {
    // ⛓ `source` (`buildPlaythroughMaze`'s): read off the SAME layer the compile took, so an ER process never takes a cache
    // miss on the vanilla atlas (which re-ran the analysis and re-pointed the producer's landing atlas at vanilla). The
    // bindings themselves are the rooms build's (`buildPlaythroughAtlas` takes no connections), pinned equal across sources.
    const rooms = source?.roomsAtlas ?? readJson(PLAYTHROUGH_ATLAS_FILE);
    const atlas = source?.atlas ?? rooms;
    if (atlas !== rooms) assertSourceCarriesRooms(atlas, rooms);
    wholeEventLayer(atlas, rooms);
    return [...permissiveBindings];
}

/**
 * ⛓⛓ ANNOTATED PUZZLE LOCKS (session tile-mechanisms-m2-w1, ⚖ user 2026-10-31: "For the version of Seedling that runs in the
 * maze substrate, instead of having code to turn the logic of the puzzle into Archipelago access rules, we could instead annotate
 * the locks that the puzzles unlock, to say which direction they unlock from and which objects are required to complete the
 * puzzle" — then "Fallback, build here", once W1 measured the simulated L40 chain far over the search's caps).
 *
 * The maze does not play the puzzle. The LOCK the puzzle opens carries it, as the region analyzer's own vocabulary for a lock
 * that opens from one side: its cell's `enter[dir]` gates (`regionAtlasAnalyzer.js` grid contract), which the projection
 * already lays as entry gates (`levelWorldEntryGates`) and both step arms already read (`tile.entry`). So there is no engine
 * code and no new tile helper. Every piece of an annotation is read, never listed:
 *   - WHICH lock, and what completing its puzzle requires: the rules producer's own puzzle verdicts — an overlay row that names
 *     its `door` (`<class>@<px>,<py>`), its `tile` and its `condition` (today one: `L40_EAST_RULE`, the corpse + fire-block chain
 *     that holds `wandlock@512,480` open, priced Fire AND a weapon);
 *   - WHICH DIRECTION it unlocks from: the side of the closed lock whose terrain reaches a HOLDER of its group
 *     (`buildGroupOpeners`) — for L40's door, the west, where the t2 button is;
 *   - the far side: a re-closing lock held open from its opener side is open both ways for the rest of that visit, so the far
 *     side's entry costs the same. That is exact only while no ARRIVAL stands on the far side (an arrival there meets the lock
 *     shut), so a far-side arrival — any exit's landing tile in the closed lock's far terrain — is REFUSED by name; so is a verdict
 *     on a lock the analyzer's block paths already DECIDE (`grid.lockVerdicts`; tile-mechanisms-m3: a hand row only where
 *     derivation fails — L39's and L41's puzzle locks are derived, L40's three are `pulser-arm`); so is a group
 *     that latches (a ButtonRoom / rope: open for good, an event — the OWED in-level latch), a door whose verdict names no
 *     entity, and a lock no holder reaches.
 * The puzzle's own PIECES are not gates any more: in a level with an annotated lock, the hand ruling's condition on a pushable
 * block's start cell that prices no crossing (every owned neighbour is ONE sub-region of the persisted partition — L40's
 * (30,30), inside r23c29) reverts to the analyzer's own (Fire: pushing the block aside). A piece cell that IS a crossing keeps
 * the ruling — it is the lock its puzzle opens (L40's (36,36), which the pulser shoves; the rules price r23c29 ↔ r32c36/r36c35
 * there). Cells that are no block's (L40's burnable-tree pocket) are untouched.
 */
const ENTER_STEPS = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });

/** The rules producer's puzzle verdicts that name the lock their puzzle opens: every overlay row `{level, door, tile, condition}`. */
export function puzzleLockVerdicts(overlay = OV) {
    return Object.values(overlay).filter((v) => v && typeof v === 'object' && !Array.isArray(v)
        && typeof v.door === 'string' && Array.isArray(v.tile) && Number.isInteger(v.level) && v.condition);
}

/**
 * The annotated locks of one map level: `[{door, x, y, opensFrom: [side…], requires, group}]` (map tiles; `opensFrom` = the
 * SIDES (N/E/S/W of the lock) it unlocks from: those whose terrain reaches a holder of its group). Pure over its inputs; refuses by name (see above).
 */
export function puzzleLocksFor(level, grid, { arrivals = [], groups = OV.buildGroupOpeners(PLAYTHROUGH_MAP), verdicts = puzzleLockVerdicts() } = {}) {
    const { x: ox, y: oy } = grid.origin ?? { x: 0, y: 0 };
    const cellAt = (x, y) => {
        const lx = x - ox;
        const ly = y - oy;
        return lx < 0 || ly < 0 || lx >= grid.width || ly >= grid.height ? null : grid.cells[ly * grid.width + lx];
    };
    const open = (x, y) => { const c = cellAt(x, y); return c !== null && c.kind !== 'wall'; };
    // The terrain on one side of the CLOSED lock: every non-wall cell reachable without crossing it (geometry only — wider than
    // any item's reach, so a far-side arrival is never missed).
    const side = (sx, sy, door) => {
        const seen = new Set([`${sx},${sy}`]);
        const queue = [[sx, sy]];
        for (let head = 0; head < queue.length; head++) {
            const [x, y] = queue[head];
            for (const [dx, dy] of Object.values(ENTER_STEPS)) {
                const key = `${x + dx},${y + dy}`;
                if (key === door || seen.has(key) || !open(x + dx, y + dy)) continue;
                seen.add(key);
                queue.push([x + dx, y + dy]);
            }
        }
        return seen;
    };
    const out = [];
    for (const v of verdicts.filter((r) => r.level === level.level)) {
        const who = `puzzle lock ${v.door} (L${v.level})`;
        const [cls, at] = v.door.split('@');
        const [px, py] = (at ?? '').split(',').map(Number);
        const e = (level.entities ?? []).find((n) => n.type === cls && n.x === px && n.y === py);
        if (!e) throw new Error(`${who}: the verdict names no entity of L${v.level}`);
        const [x, y] = [Math.floor(px / SEEDLING_TILE_SIZE), Math.floor(py / SEEDLING_TILE_SIZE)];
        if (x !== v.tile[0] || y !== v.tile[1]) throw new Error(`${who}: its entity stands on (${x},${y}), the verdict says (${v.tile})`);
        const derived = (grid.lockVerdicts ?? []).find((lv) => lv.decided && lv.tiles.some(([tx, ty]) => tx === x && ty === y));
        if (derived) {
            throw new Error(`${who}: the analyzer already DERIVES its price (its block paths decide the lock) — a hand verdict `
                + 'belongs only on a lock they cannot decide');
        }
        const group = Number(e.attrs?.tset);
        const opener = groups.get(`${v.level}:${group}`);
        if (!opener) throw new Error(`${who}: its group t${group} has no opener in L${v.level}`);
        if (opener.latching) throw new Error(`${who}: its group t${group} LATCHES — an in-level latch is not built (owed)`);
        const holders = new Set(opener.holders.map(([hx, hy]) => `${hx},${hy}`));
        const door = `${x},${y}`;
        const opensFrom = [];
        const far = [];
        for (const [at, [dx, dy]] of Object.entries(ENTER_STEPS)) {
            const [fx, fy] = [x + dx, y + dy];   // the neighbour on side `at`; a move from it INTO the lock goes the other way
            if (!open(fx, fy)) continue;
            const terrain = side(fx, fy, door);
            if ([...holders].some((h) => terrain.has(h))) opensFrom.push(at);
            else far.push({ at, terrain });
        }
        if (opensFrom.length === 0) throw new Error(`${who}: no side of it reaches a holder of t${group} (${[...holders].join(' ')})`);
        for (const f of far) {
            const landing = arrivals.find(([ax, ay]) => f.terrain.has(`${ax},${ay}`));
            if (landing) {
                throw new Error(`${who}: an arrival (${landing}) stands on its ${f.at} side, where the lock is shut — `
                    + 'per-visit opening is not built');
            }
        }
        out.push({ door: v.door, x, y, opensFrom, requires: v.condition, group });
    }
    return out;
}

/**
 * The grid the maze world plays for `level`: the hand-ruled grid (`playthroughHandRuledGridFor`), plus its annotated puzzle
 * locks (`puzzleLocksFor`) as `enter` gates, with the puzzle's interior piece cells reverted to the analyzer's own conditions.
 * `atlas` + `partition`: the arrivals (every exit's landing tile) and the sub-region rows the interior test reads.
 */
export function playthroughPuzzleLockGridFor(level, { atlas, partition }) {
    const grid = playthroughHandRuledGridFor(level);
    const region = atlas.regions.find((r) => r.map_ref === level.level);
    const arrivals = (region?.exits ?? []).map((e) => e.entrance_tile).filter(Boolean);
    const locks = puzzleLocksFor(level, grid, { arrivals });
    if (locks.length === 0) return grid;
    const { x: ox, y: oy } = grid.origin ?? { x: 0, y: 0 };
    const index = (x, y) => (y - oy) * grid.width + (x - ox);
    const cells = grid.cells.slice();
    for (const lock of locks) {
        const c = cells[index(lock.x, lock.y)];
        if (c.kind !== 'directional' && c.kind !== 'open') {
            throw new Error(`puzzle lock ${lock.door}: its cell is "${c.kind}", not a door the analyzer leaves open`);
        }
        const enter = { ...(c.enter ?? {}) };
        for (const dir of Object.keys(ENTER_STEPS)) if (enter[dir] !== null) enter[dir] = [lock.requires];
        cells[index(lock.x, lock.y)] = { ...c, kind: 'directional', enter, puzzle_lock: { door: lock.door, opens_from: lock.opensFrom } };
    }
    // The pieces: a pushable block's start cell the hand ruling re-priced, owned on every side by one sub-region, reverts.
    const base = playthroughGridFor(level);
    const part = partition?.regions?.[region?.region_id];
    const [px, py] = part?.origin ?? [0, 0];
    const ownerAt = (x, y) => {
        const ch = part?.rows?.[y - py]?.[x - px];
        return ch && ch !== '.' ? ch : null;
    };
    for (const e of level.entities ?? []) {
        if (!PUSHABLE_KINDS[e.type]) continue;
        const [x, y] = [Math.floor(e.x / SEEDLING_TILE_SIZE), Math.floor(e.y / SEEDLING_TILE_SIZE)];
        const i = index(x, y);
        if (JSON.stringify(cells[i].conditions) === JSON.stringify(base.cells[i].conditions)) continue;
        const owners = new Set(Object.values(ENTER_STEPS).map(([dx, dy]) => ownerAt(x + dx, y + dy)).filter(Boolean));
        if (owners.size === 1) cells[i] = base.cells[i];
    }
    return { ...grid, cells };
}

/**
 * ⛓ THE GOAL (session tile-primitives-completion, ⚖ the user 2026-11-02: "Derived Seed goal"): the rules preset's own
 * goal item (`VICTORY_ITEM`, the item the atlas's ending row places), when the restricted atlas still places it — else
 * undefined, and the compile keeps its constant-true scaffold goal, so a partial `levels` never asks for an item it
 * cannot place. Pure.
 */
export function completionItemFor(atlas) {
    const placed = atlas.regions.some((r) => (r.locations ?? []).some((l) => l.vanilla_item === VICTORY_ITEM));
    return placed ? VICTORY_ITEM : undefined;
}

/**
 * ⛓⛓ THE INPUT/OUTPUT SPLIT (session tile-rules-automation-r-a2, ⚖ the maintainer 2026-11-03 "3: Both at once"; designer GO).
 * The rules producer WRITES the atlas, and until this slice the maze worlds gated on the atlas's rules: every charge
 * the producer composed from the grid (`chargeSealedDoor`, `chargeNecessaryApproaches`, the analyzer's Pareto rows,
 * the event layer's lock returns) was copied into the worlds, so the maze-derived logic read it back and agreed by
 * construction (R-A1: 86 echoed elements). Now the worlds read only the overlay's HAND inputs
 * (`playthroughHandInputs`: `OV.handExitTerms` + `OV.handLocationTerms`), keyed `<region>/<exit_id>` and
 * `<region>/<location>`; everything composed is derived by walking the grid. The AP layer keeps the atlas's full rules —
 * they are what the certifier compares against. Pure over `atlas`.
 */
export function handInputsFor(atlas) {
    const { exitTerms, locationTerms } = playthroughHandInputs(atlas);
    const exits = new Map();
    for (const t of exitTerms) {
        const k = `${t.region_id}/${t.exit_id}`;
        exits.set(k, exits.has(k) ? { rule: 'And', children: [exits.get(k), t.rule] } : t.rule);
    }
    const locations = new Map();
    const found = new Set();
    for (const r of atlas.regions) {
        for (const l of r.locations ?? []) {
            const t = locationTerms.get(l.name);
            if (t) { locations.set(`${r.region_id}/${l.name}`, t.rule); found.add(l.name); }
        }
    }
    const missing = [...locationTerms.keys()].filter((n) => !found.has(n));
    if (missing.length) throw new Error(`hand location terms the atlas has no location for: ${missing.join(', ')}`);
    return { exits, locations };
}

/** The region the maze WORLDS are built from: `region` with only its hand rules (`handInputsFor`). Pure. */
export function projectionRegionOf(region, hand) {
    const strip = ({ access_rule: _rule, ...rest }) => rest;
    return {
        ...region,
        exits: (region.exits ?? []).map((e) => {
            const rule = hand.exits.get(`${region.region_id}/${e.exit_id}`);
            return rule ? { ...strip(e), access_rule: rule } : strip(e);
        }),
        locations: (region.locations ?? []).map((l) => {
            const rule = hand.locations.get(`${region.region_id}/${l.name}`);
            return rule ? { ...strip(l), access_rule: rule } : strip(l);
        }),
    };
}

/**
 * ⛓ A PLAIN LEVEL BECOMES ONE LEVEL WORLD when its item axis fits the certifier's lattice bound — `levelWorldFits`, the one
 * function the derives refuse by (lattice POINTS within `LEVEL_WORLD_MAX_POINTS`, the learner's memory bound; never a level
 * list; designer GO, L12 option (a); session tile-l12-one-world: L12's 15 items fit). The projection asks only for a level
 * whose crossings the grid prices (see `projectRegionToMaze`). Returns true, or why not. Pure. `maxPoints`: TEST-ONLY.
 */
export function plainLevelWorldFits(world, { maxPoints } = {}) {
    const carrier = Object.values(world.sidecars).find((sc) => sc.playable_payload)?.playable_payload;
    if (!carrier) return 'no level-world payload';
    return levelWorldFits(deserializeMazeWorld(carrier), maxPoints === undefined ? {} : { maxPoints });
}

/**
 * The departures of `atlas` whose connection lands elsewhere than in `rooms` (`"<region>/<exit_id>"`, sorted): a SOURCE
 * that rewires the playthrough's crossings over its own rooms (an entrance shuffle's doc) moves exactly these. Empty for
 * the playthrough atlas itself. A source that differs from its rooms in anything but its connections' landings (and its
 * identity) is refused first (`assertSourceCarriesRooms`). Pure.
 */
export function movedDepartures(atlas, rooms) {
    if (atlas !== rooms) assertSourceCarriesRooms(atlas, rooms);
    const at =(end) => `${end[0]}/${end[1]}`;
    const vanilla = new Map((rooms.vanilla_layout?.connections ?? []).map((c) => [at(c.from), at(c.to)]));
    return (atlas.vanilla_layout?.connections ?? []).filter((c) => vanilla.get(at(c.from)) !== at(c.to)).map((c) => at(c.from)).sort();
}

/**
 * ⛓ ONLY THE CONNECTIONS MAY DIFFER (design review of ER E4c): what a source may change against its rooms is exactly what the
 * entrance shuffle's `applyPlacements` changes on its copy — each connection's landing (`to`) — and what its restamp
 * (`stampAtlasIdentity`) rewrites: `atlas_id` and `provenance.content_hash`. These are `SOURCE_EXEMPT`, read off that producer,
 * not guessed. Everything else must be equal, and the DEPARTURE SET (each connection's `from`, once) must be the rooms'. A
 * source that edits a room, drops/adds/duplicates a connection, or changes a connection's other fields would otherwise compile
 * silently against the rooms' partition and table. Refuses by name (`SourceRoomsError`, `.problems`); returns nothing. Pure.
 */
export const SOURCE_EXEMPT = Object.freeze({ identity: Object.freeze(['atlas_id', 'provenance.content_hash']), connection: Object.freeze(['to']) });
export class SourceRoomsError extends Error {
    constructor(problems) {
        super(`source: only the connections may differ from the rooms atlas — ${problems.join('; ')}`);
        this.name = 'SourceRoomsError';
        this.problems = problems;
    }
}
export function sourceRoomsProblems(atlas, rooms) {
    const at = (end) => `${end?.[0]}/${end?.[1]}`;
    const strip = (doc) => {
        const out = structuredClone(doc);
        for (const path of SOURCE_EXEMPT.identity) {
            const keys = path.split('.');
            const parent = keys.slice(0, -1).reduce((o, k) => o?.[k], out);
            if (parent && typeof parent === 'object') delete parent[keys.at(-1)];
        }
        if (out.vanilla_layout) delete out.vanilla_layout.connections;
        return out;
    };
    const problems = [];
    const a = strip(atlas);
    const r = strip(rooms);
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(r)])].sort()) {
        const sub = k === 'regions' || k === 'vanilla_layout' || k === 'provenance';
        if (!sub && JSON.stringify(a[k]) !== JSON.stringify(r[k])) problems.push(`field ${k} differs`);
    }
    for (const k of ['provenance', 'vanilla_layout']) {
        const x = a[k] ?? {};
        const y = r[k] ?? {};
        for (const f of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) {
            if (JSON.stringify(x[f]) !== JSON.stringify(y[f])) problems.push(`field ${k}.${f} differs`);
        }
    }
    const roomsById = new Map((r.regions ?? []).map((g) => [g.region_id, g]));
    const srcIds = new Set((a.regions ?? []).map((g) => g.region_id));
    for (const g of a.regions ?? []) {
        if (!roomsById.has(g.region_id)) problems.push(`room ${g.region_id} is not in the rooms atlas`);
        else if (JSON.stringify(g) !== JSON.stringify(roomsById.get(g.region_id))) problems.push(`room ${g.region_id} differs`);
    }
    for (const id of roomsById.keys()) if (!srcIds.has(id)) problems.push(`room ${id} is missing`);
    if (!problems.some((p) => p.startsWith('room ')) && JSON.stringify(a.regions) !== JSON.stringify(r.regions)) problems.push('the rooms are in another order');
    const departures = (doc) => {
        const m = new Map();
        for (const c of doc.vanilla_layout?.connections ?? []) {
            const k = at(c.from);
            if (m.has(k)) problems.push(`departure ${k} has two connections`);
            const rest = { ...c };
            for (const f of SOURCE_EXEMPT.connection) delete rest[f];
            m.set(k, JSON.stringify(rest));
        }
        return m;
    };
    const src = departures(atlas);
    const own = departures(rooms);
    for (const [k, v] of src) {
        if (!own.has(k)) problems.push(`departure ${k} is in no connection of the rooms atlas`);
        else if (v !== own.get(k)) problems.push(`connection ${k} differs in more than its landing`);
    }
    for (const k of own.keys()) if (!src.has(k)) problems.push(`departure ${k} is missing (its connection was removed)`);
    return problems;
}
export function assertSourceCarriesRooms(atlas, rooms) {
    const problems = sourceRoomsProblems(atlas, rooms);
    if (problems.length) throw new SourceRoomsError(problems);
}

/**
 * Compile the preset (or, for a measurement, the playthrough restricted to `levels`). Returns `{text, report}`.
 * ⛓ `source` (ER E4c): `{atlas, roomsAtlas}` — compile `atlas` instead of the committed playthrough atlas. `roomsAtlas` (default:
 * the committed atlas) holds the rooms `atlas` carries: it keys the persisted partition and must equal the rules producer's
 * build. Only the CONNECTIONS may differ, and that is ENFORCED (`assertSourceCarriesRooms`, by name); a departure that lands elsewhere (`movedDepartures`) takes the derived-rule table
 * by its atlas endpoint and has its own row skipped by name, as the rules producer does on a shuffled doc. Absent, the
 * compile is the preset's, byte for byte.
 * ⛓ `plant` (session tile-rules-automation-r-a1, the ECHO test): called once with `{atlas, layer, ropes}` after the event
 * layer and the rope events are derived from the TRUE atlas and before anything is projected or compiled; it may rewrite
 * their access rules in place (it is handed copies of the layer and the ropes, never the producer's cached rows) (the derived-rules probe plants a sentinel item in each, `seedlingEchoSentinels.js`, and
 * looks for them in the payloads); since session tile-rules-automation-r-a2 it is also handed `hand` (`handInputsFor`), the
only rules the worlds copy, to plant in. Absent, the compile is the preset's, byte for byte. `embedSphereLog: false` skips the
 * sphere log (a sentinel compile places items no state can hold).
 */
export function buildPlaythroughMaze({
    levels = LEVELS, plant = null, embedSphereLog = true, analysisHook = null, plainLevelWorlds = true, derivedTable = readDerivedRuleTable(),
    levelWorlds = null, levelWorldBound = undefined, source = null, partition: partitionOverride = null,
} = {}) {
    // ⛓⛓ THE PLANTED COMPILE TAKES THE TRUE COMPILE'S LEVEL-WORLD DECISIONS (session tile-l12-one-world; latent since R-A2, found by
    // tile-l12-level-world). A plant REPLACES every rule with its sentinel, so the planted payload's axis is not the true one
    // (true items drop out, sentinels come in: L12 15 → 17); deciding on it could keep a level per sub-region in the echo test
    // that the true compile makes one world (at a bound of 16 the probe labelled L12's 10 one-world pairs "echoed"). So a
    // planted compile answers `plainLevelWorldFits` from `levelWorlds` (region_id → the true compile's answer; the probe passes
    // its own), and with none given it runs the true compile first. `levelWorldBound`: TEST-ONLY (`plainLevelWorldFits`'s maxPoints).
    if (plant && plainLevelWorlds && !levelWorlds) {
        levelWorlds = buildPlaythroughMaze({ levels, embedSphereLog: false, derivedTable, levelWorldBound, source, partition: partitionOverride }).levelWorlds;
    }
    const rooms = source?.roomsAtlas ?? readJson(PLAYTHROUGH_ATLAS_FILE);
    const atlas = source?.atlas ?? rooms;
    // `source.roomsMayDiffer`: TEST-ONLY, with `partition` — the dead-prune projection pin compiles the producer's PRE-prune atlas
    // (and single-member mutants of the shipped one), whose ROOMS differ from the committed ones by sub-regions only; its
    // connections are the rooms' own (the prune moves none), so no departure moves.
    if (source?.roomsMayDiffer && !partitionOverride) throw new Error('source.roomsMayDiffer is test-only and needs the source\'s own `partition`');
    const moved = new Set(source?.roomsMayDiffer ? [] : movedDepartures(atlas, rooms));
    const mapDoc = readJson(resolve(ATLAS_DIR, atlas.tile_space.map_document));
    const gameConfig = readJson(resolve(REPO, 'frontend/modules/flashPanel/games/seedling.json'));
    const partitionDoc = readJson(resolve(ATLAS_DIR, 'seedling-subregion-partition.json'));
    // `partition`: TEST-ONLY, the partition entry of `source.atlas` when its sub-regions differ from the rooms' (the dead-prune
    // projection pin compiles the producer's PRE-prune atlas, whose partition the committed document does not hold).
    const partition = partitionOverride ?? partitionDoc.atlases?.[rooms.atlas_id];
    if (!partition) {
        throw new Error(`the sub-region partition has no entry for "${rooms.atlas_id}" — run make-seedling-subregion-partition.mjs`);
    }
    let ropes = ropeEventsFor(atlas, partition, levels);
    let layer = eventLayerFor(atlas, levels, { minted: ropes.events.map((e) => e.name), rooms });
    // Read from the TRUE atlas, before any plant: the hand inputs are the overlay's, not the atlas's.
    const hand = handInputsFor(atlas);
    if (plant) {
        // The layer's rows are the producer's process-wide cache (`wholeEventLayer`): a plant rewrites COPIES.
        ropes = structuredClone(ropes);
        layer = structuredClone(layer);
        plant({ atlas, layer, ropes, hand });
    }
    const mazeProjection = seedlingMazeProjectionDeps({
        mapDoc: PLAYTHROUGH_MAP,
        events: layer.world,
        gameConfig,
        levelWorlds: { partition },
        // ⛓ tile-fire-breaks-rocks: the rocks' flame stances, the rules producer's own map (one input for rules and maze).
        rockFire: playthroughRockFireSides(),
        // ⛓⛓ rules-lavatrap-pull-line: the LavaTraps' line-cut discs, the rules producer's own (the disc rule T reads).
        lavaPulls: playthroughLavaTrapPullMap(),
        analysis: {
            // ⛓ rules-l8-weapon: the worlds have no sand traps, so the weapon they cost is the AP rules' alone (⚖ "2A for now").
            gridForLevel: (level) => withoutSandTrapCuts(playthroughPuzzleLockGridFor(level, { atlas, partition })),
            conditionKey: playthroughAnalyzerOptions.conditionKey,
            resolveCondition: playthroughAnalyzerOptions.resolveCondition,
        },
    });
    mazeProjection.projectionRegion = (region) => projectionRegionOf(region, hand);
    // ⛓ rules-l88-drill: a level split only by a cut the worlds leave out (`withoutSandTrapCuts`) is one open level there
    mazeProjection.opensCut = (region) => (playthroughSandTrapCuts.get(region.map_ref) ?? []).some((c) => c.gated.length > 0);
    // `plainLevelWorlds: false` keeps every plain level per sub-region (a regression row of that path; on main certifyLandingArrivals.test.js uses it for L29 + L31, and L12's per-sub-region subjects run on it since tile-l12-one-world).
    const decided = new Map();
    if (plainLevelWorlds) {
        mazeProjection.plainLevelWorldFits = (world, region) => {
            if (plant) {
                if (!levelWorlds.has(region.region_id)) {
                    throw new Error(`planted compile: the true compile made no level-world decision for ${region.region_id} — the plant moved the level's structure`);
                }
                return levelWorlds.get(region.region_id);
            }
            const fit = plainLevelWorldFits(world, levelWorldBound === undefined ? {} : { maxPoints: levelWorldBound });
            decided.set(region.region_id, fit);
            return fit;
        };
    }
    if (analysisHook) mazeProjection.analysisHook = analysisHook;
    const restricted = restrictAtlas(atlas, levels, { start: START_LEVEL });
    const { rules, report } = compileRegionAtlas(restricted, {
        mapDoc,
        completionItem: completionItemFor(restricted),
        embedSphereLog,
        sidecarFlavor: 'maze',
        // the Menu panel's Restart leads to the start of this world (`mazeRoom/mazeMenuRestart.js`; ⚖ the maintainer 2026-12-26, 0fb7430f)
        returnToMenu: true,
        mazeProjection,
        events: [...layer.events, ...ropes.events],
        internalExitRules: layer.internalExitRules,
        internalExitGates: layer.internalExitGates,
        exitGates: [...layer.exitGates, ...landingGatesFor(atlas, levels), ...ropes.exitGates],
    });
    // ⛓⛓ THE DERIVED-RULE TABLE onto the AP layer (session tile-rules-automation-r-a3), as the rules producer puts it onto AP_1,
    // so the certifier compares against what ships. AFTER the worlds are projected: they never read it (the sentinel pin,
    // derivedRuleOverride.test.js). The table rule is truth-table EQUAL to the composed one (guard 2, refused otherwise), so the
    // sphere log embedded above from the composed rules is the same log.
    const partial = levels.length !== LEVELS.length || levels.some((l, i) => l !== LEVELS[i]);
    let rekey = null;
    if (moved.size) {
        const endpoints = new Set(atlas.regions.flatMap((r) => (r.exits ?? []).map((e) => `${r.region_id}/${e.exit_id}`)));
        const names = apExitNamesByEndpoint(rules, '1', { endpoints });
        rekey = { moved, apExitOf: (rid, eid) => names.get(`${rid}/${eid}`) ?? null };
    }
    markRememberedObstacles(rules);
    chargeStepsInLoopMode(rules);
    const override = applyDerivedRuleTable(rules, derivedTable, rekey ? { partial, rekey } : { partial });
    if (override.composedDisagrees.length) throw new Error(override.composedDisagrees.map(composedDisagreeMessage).join('\n'));
    return {
        text: `${stringifyRulesJson(rules)}\n`, report, unresolved: mazeProjection.unresolved ?? [], levelWorlds: plant ? levelWorlds : decided,
        moved: [...moved], skipped: override.skipped,
    };
}

/**
 * ⛓ OBSTACLE MEMORY (⚖ the maintainer 2026-12-16): the obstacles the game keeps open by its own save flag but that carry no
 * event are marked `memory: true` (`mazeRoom/mazeObstacleMemory.js` reads the mark). Read off the map, never listed:
 *   - a ROCK: an obstacle of kind 'rock' without an event whose map entity has a save flag (`tag` >= 0; a rock with tag -1,
 *     L92's two, comes back on each visit in the game as well). The mark goes on its library entry; rocks that share one
 *     entry must agree, and the memory tells them apart by their cells;
 *   - a CHEST: an item on a tagged chest whose cell has a SHUT side (an `entry_gates` row with no gate; with an event the
 *     projection already gates it). Those sides ask for a name of the chest's own, as an event's would, but it is no AP
 *     item: only the maze's memory ever holds it. A chest open on every side the map allows has nothing to remember.
 * AFTER the projection and only onto payloads: no rule, region, location or exit is read or changed. Returns what it marked.
 */
export function markRememberedObstacles(rules, map = PLAYTHROUGH_MAP) {
    const marked = { rocks: [], chests: [] };
    for (const [region, sidecar] of Object.entries(rules.preset_sidecars?.['1'] ?? {})) {
        const p = sidecar.playable_payload;
        if (!p || p.level === undefined) continue;
        const level = map.levels.find((l) => l.level === p.level);
        if (!level) throw new Error(`obstacle memory: ${region} is on level ${p.level}, which the map has not`);
        const tagAt = (type, x, y) => {
            const at = level.entities.filter((e) => type.test(e.type) && Math.floor(e.x / SEEDLING_TILE_SIZE) === x + (p.origin?.x ?? 0)
                && Math.floor(e.y / SEEDLING_TILE_SIZE) === y + (p.origin?.y ?? 0));
            if (at.length > 1) throw new Error(`obstacle memory: ${region} has ${at.length} of ${type} on (${x},${y})`);
            return at.length === 1 ? Number(at[0].attrs?.tag ?? -1) : null;
        };
        const saved = new Map();
        for (const { x, y, id } of p.obstacles ?? []) {
            const entry = p.obstacleLib[id];
            if (entry.kind !== 'rock' || entry.event || entry.events?.length) continue;
            const tag = tagAt(/^breakablerock/, x, y);
            if (tag === null) throw new Error(`obstacle memory: ${region}'s rock on (${x},${y}) is no rock of the map`);
            if (saved.has(id) && saved.get(id) !== tag >= 0) throw new Error(`obstacle memory: ${region}'s rocks "${id}" differ in their save flag`);
            saved.set(id, tag >= 0);
            if (tag >= 0) { entry.memory = true; marked.rocks.push(`L${p.level} ${x},${y}`); }
        }
        for (const { x, y } of p.items ?? []) {
            const shut = (p.entry_gates ?? []).filter((g) => g.x === x && g.y === y && g.gate === null);
            if (shut.length === 0 || !(tagAt(/^chest$/, x, y) >= 0)) continue;
            const name = `L${p.level} chest ${x},${y} open`;
            p.obstacleLib[name] = { id: name, name, clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: name } },
                color: '#b06eb8', display: { mode: 'tree' }, memory: true };
            for (const gate of shut) gate.gate = name;
            marked.chests.push(`L${p.level} ${x},${y}`);
        }
    }
    return marked;
}

/**
 * ⛓ STEPS COST MANA IN LOOP MODE (⚖ the maintainer 2026-12-23, 105c8f91-6c5a-499e-9758-f5bd3821dc75 and
 * bf71e608-f61e-48cc-999f-2f3be28f16e5): in this world every room says so, with the number of steps its cost is shared over:
 * the way to the farthest ground that can be reached (`stepsToFarthestGround`). No prices are stored: Loops asks for them. Outside Loop mode
 * the world stays free, so no room carries `manaEnabled` (the ROM builder would refuse it, too).
 * AFTER the projection and only onto payloads: no rule, region, location or exit is read or changed.
 */
export function chargeStepsInLoopMode(rules) {
    for (const { playable_payload: p } of Object.values(rules.preset_sidecars?.['1'] ?? {})) {
        if (!p) continue;
        p.loopModeMana = true;
        p.longestShortestPath = stepsToFarthestGround(deserializeMazeWorld(p));
    }
}

/** The CLI's flags: `{check, quiet, source, out}` (`source`/`out` absolute paths or null). Refuses a `--source` without `--out`. */
export function parseMazeArgs(argv) {
    /**
     * @own-argv an absent flag with no fallback answers null; lib's arg answers the string "undefined"
     */
    const arg = (k) => {
        const hit = argv.find((a) => a.startsWith(`--${k}=`));
        if (hit === undefined) return null;
        const v = hit.slice(k.length + 3);
        if (!v) throw new Error(`--${k}= names no file`);
        return resolve(v);
    };
    const source = arg('source');
    const out = arg('out');
    if (source && !out) throw new Error('--source needs --out: a source run never writes the seedling_playthrough_maze preset');
    if (out && !source) throw new Error('--out needs --source: the preset itself is written to its own path');
    if (out === OUT_FILE) throw new Error(`--out: ${OUT_FILE.slice(REPO.length + 1)} is the preset's own file`);
    return { check: argv.includes('--check'), quiet: argv.includes('--quiet'), source, out };
}

if (isEntryPoint(import.meta.url)) {
    let built;
    let flags;
    try {
        flags = parseMazeArgs(process.argv);
        built = buildPlaythroughMaze(flags.source ? { source: { atlas: readJson(flags.source), roomsAtlas: readJson(PLAYTHROUGH_ATLAS_FILE) } } : {});
    } catch (e) {
        console.error(`ERROR: ${e.message}`);
        process.exit(1);
    }
    const { check, quiet } = flags;
    const target = flags.out ?? OUT_FILE;
    if (!quiet) for (const line of formatCompileReport(built.report)) console.log(line);
    if (!quiet && flags.source) console.log(`source ${flags.source}: ${built.moved.length} departure(s) moved, ${built.skipped.length} derived-rule row(s) skipped by name`);
    const rel = target.startsWith(`${REPO}/`) ? target.slice(REPO.length + 1) : target;
    if (check) {
        if (!existsSync(target)) {
            console.error(`FAIL: ${rel} does not exist — run without --check to write it`);
            process.exit(1);
        }
        if (readFileSync(target, 'utf8') !== built.text) {
            console.error(`FAIL: ${rel} is not what the playthrough atlas compiles to — regenerate it`);
            process.exit(1);
        }
        console.log(`OK: ${rel} is byte-identical to the compiled atlas`);
        process.exit(0);
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, built.text);
    if (!quiet) console.log(`wrote ${rel} (${built.text.length} bytes)`);
}
