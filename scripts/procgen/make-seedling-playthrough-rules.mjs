#!/usr/bin/env node
/**
 * RULES v1 — the honest playthrough's Archipelago logic, GENERATED
 * (R7 kickoff §3.5, §4 slice 4; the firewall ruling §6.3).
 *
 * One region per level for all 116 levels, sub-regions where the terrain
 * splits, access rules read off the game's own tables, vanilla placement of
 * every collectible in the §2.2 census — compiled through the EXISTING atlas
 * pipeline into a rules.json that `world_generator` and `Generate.py` turn into
 * a sphere log. **The sphere log is the deliverable**: it is AP's own answer to
 * "what order can this game be collected in", and the segments follow it.
 *
 * THREE LAYERS, and each is somebody else's work reused:
 *
 *   1. TERRAIN — `flashPanel/seedlingSemantics.js`'s transcription of the
 *      game's collision rules + `procgenPipeline/regionAtlasAnalyzer.js`'s
 *      component/crossing analysis. Already built for the 4-region starter
 *      atlas; this scales it to 116 levels unchanged.
 *   2. ITEM-GATED ENTITIES — `flashPanel/seedlingPlaythroughOverlay.js`, which
 *      rules on every family the transcription refuses, with a source citation
 *      per row and the ruled PUZZLE POLICY as its spine.
 *   3. BOSSES, PIXEL MASKS AND CHOREOGRAPHY — the overlay again for the boss
 *      bodies, plus the PHYSICS MODEL's own pixel masks
 *      (`seedlingDemo/levelWorld.js` + `seedlingPixelMasks.js`) for the
 *      building outlines (the grid's `pixelMaskFootprints`, and the model
 *      oracles on the tiles a mask covers in part). ⛓ That import is the
 *      firewall's ALLOWED direction (§6.3): the generator reads the model, the
 *      model reads nothing back, and the artifact is one-way.
 *
 * NO `procgen_metadata` (§8.3). Vanilla placement travels on `location.item`
 * + `--canonical-seed 1`. The original ⛔ reason — emitting `procgen_metadata`
 * moved every placement into `LOCKED_PLACEMENTS`, always-locked for EVERY seed
 * — is retired (topdown-locked-items R1: `procgen_metadata` no longer changes
 * placement; only a location's `pinned` does). Whether to emit it here now is a
 * separate decision; until then the output stays as it is.
 *
 * Deterministic — no clock, no Math.random — so `--check` is an exact
 * regeneration gate, the shape every other generator in this tree uses.
 *
 * Usage:
 *   node scripts/procgen/make-seedling-playthrough-rules.mjs [--check] [--quiet] [--rule-k-dstar]   (--rule-k-dstar: Rule K's no-weapon D* term ON; default OFF, see RULE_K_DSTAR_ENV)
 */
import { rebindToAtlas } from '../../frontend/modules/procgenPipeline/regionAtlasMazeProjection.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';


import { argvHelp } from './argvHelp.js';

argvHelp(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const imp = (p) => import(pathToFileURL(path.join(repoRoot, p)));

const ATLAS_DIR = path.join(repoRoot, 'frontend/modules/flashPanel/atlases');
const MAP_FILE = path.join(ATLAS_DIR, 'seedling-map.json');
const ATLAS_OUT = path.join(ATLAS_DIR, 'seedling-playthrough.json');
const PRESET_OUT = path.join(repoRoot,
    'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
const GAME_NAME = 'Seedling Playthrough';

const { AtlasSession } = await imp('frontend/modules/regionMarkingTool/atlasSession.js');
const { validateRegionAtlas, derivedRulesSource } = await imp('frontend/modules/procgenPipeline/regionAtlasValidator.js');
const { compactJsonFile } = await imp('frontend/modules/procgenPipeline/compactJson.js');
const { analyzeRegion, applyRegionAnalysis, simplifyRule, findComponents, componentForTile } = await imp('frontend/modules/procgenPipeline/regionAtlasAnalyzer.js');
const { compileRegionAtlas } = await imp('frontend/modules/procgenPipeline/regionAtlasCompiler.js');
const { findDeadSubRegions } = await import('./seedlingDeadSubRegions.js');
const { stringifyRulesJson } = await imp('frontend/modules/shared/rulesJsonBuilder.js');
const SEM = await imp('frontend/modules/flashPanel/seedlingSemantics.js');
const { substrateRegistryEntry: SEEDLING_ENTRY } = await imp('frontend/modules/flashPanel/flashSeedlingLibrary.js');
const OV = await imp('frontend/modules/flashPanel/seedlingPlaythroughOverlay.js');
const { R7_GOAL_LEDGER } = await imp('frontend/modules/seedlingDemo/r7Acceptance.js');
// ⛓ EDITOR v3 slice D0b — the derivation LIFTED out of this script (plan §16.3):
//   the atlas's regions, exits and connections are a FUNCTION of the rooms, and
//   only the OVERLAY below is authored. The vanilla 116 and an edited level set
//   now go through ONE `deriveAtlas`.
const {
    deriveAtlas, regionIdFor, outExitId, inExitId, LINK_TAGS, VICTORY_ITEM, levelName, labelFor, BOSS_LOCATION_ITEM, BOSS_FILLER_ITEM,
    TRIGGER_FOR_NAMED_ROOM,
} = await imp('frontend/modules/seedlingDemo/seedlingAtlasDerivation.js');
const { buildLevelWorld, ROLES, PERSISTENCE_RESPONSE, ACTIVATOR_PRESSERS, combatCensusOf, rectsOverlap } = await imp('frontend/modules/seedlingDemo/levelWorld.js');
const { censusFallsOntoDoors } = await imp('frontend/modules/seedlingDemo/fidelityDescent.js');
const { auditFire } = await imp('frontend/modules/seedlingDemo/presses.js');
const { plannerObstacleAt } = await imp('frontend/modules/seedlingDemo/botDriverV2.js');
const { buildRockFireSides, doorLandingTiles } = await imp('frontend/modules/flashPanel/seedlingRockBreakers.js');
const HP = await imp('scripts/procgen/seedlingHolderParking.js');
const FCG = await imp('scripts/procgen/seedlingFireChaserGuard.js');
const TT = await imp('scripts/procgen/seedlingTrapTongueGuard.js');
const KG = await imp('scripts/procgen/seedlingChaserPursuitGuard.js');
const { seedlingModelOracles, modelFloodTiles, modelFloodPoints, refuseUnboundMembers, seedlingArrivalSpawn } = await imp('frontend/modules/seedlingDemo/seedlingModelOracles.js');
const { returnSpawnTable, returnKey } = await imp('frontend/modules/flashPanel/seedlingReturnSpawns.js');
// ⛓ rules-er-arrival-charges: the entrance pool's classes (E1's), so an arrival's membership is read, never typed.
const { IN_SCOPE_CLASSES, OPPOSITE, censusErDoorways } = await import('./seedlingErDoorCensus.js');
// ⛓ rules-er-apworld-shuffle: the pool the APWorld shuffles is the ER mode's own classification (`staircaseShuffleEffect`).
const { classifySeedlingEntrances } = await imp('frontend/modules/flashPanel/seedlingEntranceClassifier.js');
const { lethalTerrainUnder, arrivalIsLethal, turnRoundWalk } = await imp('frontend/modules/seedlingDemo/seedlingLethalArrivals.js');

const { patchedMapDocument, SEEDLING_SET_PATCHES } = await imp('frontend/modules/seedlingDemo/seedlingSetPatches.js');
const { arrivalSolidCensus, gameLandings } = await imp('frontend/modules/seedlingDemo/fidelityArrival.js');
const { levelSourceFromAtlas } = await imp('frontend/modules/seedlingDemo/atlasSource.js');
// ⛓⛓ rules-axe-arc-build: the SpinningAxe spin-direction gates and the engine their certificate walks on.
const AXE = await import('./seedlingAxeArcGates.js');
const { createRunForStaging } = await imp('frontend/modules/seedlingDemo/tapeRunner.js');
const { bootStaging, GENERATED_BOOT_TIME } = await imp('frontend/modules/seedlingDemo/procgenOracle.js');
const {
    deriveObstacleEvents, obstacleEventNames, deriveLockEvents, deriveButtonEvents, crossRoomButtonsOf, inRoomLatchButtonsOf, persistenceEffect, obstacleEventName, parseSolidId,
    deriveTalkEvents, crossRoomPrerequisitesOf,
    poleKillsOf, POLE_LIGHT_ARM, POLE_GHOST_ARM, poleThrustStances, poleSwingStances, inRoomPolesOf, crossRoomPolesOf, deriveInRoomPoleEvents,
    ropesOf, ropeVerdict, deriveRopeEvents, ropeEventCondition, ropeEventName, ropeLaneCharges, encounterLockSides,
    refuseAliasedEvents, eventCreditAt, ENCOUNTER_DIRS,
} = await imp('frontend/modules/flashPanel/seedlingObstacleEvents.js');
// ⛓ rules-spinner-alias-guards (b): the map's tag -1 writers and the alias slot each clears (one derivation).
const { aliasWritersOf } = await imp('frontend/modules/seedlingDemo/outOfBandAliases.js');
const { arrowLane, arrowTrapEntityPoint } = await imp('frontend/modules/seedlingDemo/arrowTrap.js');
const { contactRect, ENEMY_CLASSES } = await imp('frontend/modules/seedlingDemo/combat.js');
const { spearHitRect, spearRect, pressRectTouches } = await imp('frontend/modules/seedlingDemo/presses.js');
const { swingHits, SLASH_SPRITES, SLASH_SCALE_NORMAL, SLASH_SCALE_DASH } = await imp('frontend/modules/seedlingDemo/combatVerbs.js');
const { DARKTRAP_LIGHT_DEATH } = await imp('frontend/modules/seedlingDemo/enemyDamage.js');
const { FLAG_ACTIONS } = await imp('frontend/modules/seedlingDemo/arrivalSolid.js');
const { apRegionName } = await imp('frontend/modules/procgenPipeline/regionAtlasValidator.js');
const { pitChainsFromCensus } = await import('./seedlingPitChains.js');
// ⛓⛓ THE DERIVED-RULE OVERRIDE (session tile-rules-automation-r-a3): the committed table the maze derivation emits (on CI)
// overrides the composed rule on every element it holds, in the atlas and in AP_1 (`seedlingDerivedRuleTable.js`).
const TBL = await import('./seedlingDerivedRuleTable.js');
const { apExitNamesByEndpoint } = await imp('frontend/modules/procgenPipeline/entranceRandomizationReach.js');
const DERIVED_TABLE = TBL.readDerivedRuleTable();
const { PUSHABLE_KINDS, blockCrossingCost, pulserShoveTarget, activatorReachCost, hitAwayStances } = await imp('frontend/modules/flashPanel/seedlingBlockPaths.js');
const { deriveWeaponFootprint } = await imp('frontend/modules/flashPanel/seedlingWeaponFootprints.js');
// ⛓⛓ RULES no-hit-directional — ⚖ the user, 2026-11-11: "Add the directional gates for now, but make a note to reexamine
// this later." The per-room table of directional no-hit gates and its reader (`seedlingNoHitDirectionalGates.js`, whose
// header carries the ruling and the general rule to re-examine); the witness plans the table must stand on.
const { wallFlyerBands } = await imp('frontend/modules/flashPanel/seedlingWallFlyerBands.js');
const { noHitDirectionalGatesFor, stampNoHitDirectionalGates } = await imp('frontend/modules/flashPanel/seedlingNoHitDirectionalGates.js');
export const NO_HIT_GATES_FILE = path.join(repoRoot, 'frontend/modules/flashPanel/seedlingNoHitDirectionalGates.json');
export const NO_HIT_PLANS_FILE = path.join(repoRoot, 'scripts/procgen/seedling-wallflyer-nohit-plans.json');
const NO_HIT_GATES = JSON.parse(fs.readFileSync(NO_HIT_GATES_FILE, 'utf8'));
const NO_HIT_PLANS = JSON.parse(fs.readFileSync(NO_HIT_PLANS_FILE, 'utf8'));

/**
 * ⛓⛓ RULES patched-set — **THE PLAYTHROUGH READS THE DELIVERED SET.** `seedling_playthrough` is the one
 * game that RECEIVES a delivery (`levelSetExporter.vanillaRecordSet` applies `SEEDLING_SET_PATCHES`), so its
 * rules derive from the same patched rooms the player is handed — ⚖ the user (2026-10-05): the moonrock
 * event is removed, L110's fall is NOT repointed. The extract on disk stays faithful; the starter atlas and
 * the atlas arms keep reading it VANILLA (they run the built-in map, Moonrock included).
 */
export const VANILLA_MAP = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
const MAP = patchedMapDocument(VANILLA_MAP);
/** The map document this generator derives from — the DELIVERED (patched) set. */
export const PLAYTHROUGH_MAP = MAP;
/**
 * ⛓⛓ tile-k-dstar-flag — RULE K'S NO-WEAPON TERM (D*) IS BEHIND ONE OPTION, DEFAULT OFF (⚖ the maintainer 2026-12-08: "Flag, off;
 * nightly check on" — costly accuracy goes behind a flag). OFF, no D* walk runs and every output is byte-for-byte what it
 * was before the term existed. ON (`SEEDLING_RULE_K_DSTAR=on`, or this producer's `--rule-k-dstar`, which sets it for
 * anything it builds), the term drops K's arm on the rows where a weaponless walk keeps clear of every chaser
 * (`chaserDStarOfRow`), at ~3,300 simulated walks per build. The committed artifacts are built OFF, so a build ON differs
 * from them by design: turning it on for real is a regenerate (`regen-seedling.mjs --write --rule-k-dstar`) plus the pins it
 * moves. The nightly `probe-rule-k-dstar-on.mjs` builds ON and holds the result against its committed expectation.
 */
export const RULE_K_DSTAR_ENV = 'SEEDLING_RULE_K_DSTAR';
if (!!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--rule-k-dstar')) {
    process.env[RULE_K_DSTAR_ENV] = 'on';
}
/** Whether Rule K's D* term is ON for a build: `on` / unset or `off`; any other value is refused by name. */
export function ruleKDStarOn(env = process.env) {
    const v = env[RULE_K_DSTAR_ENV] ?? '';
    if (v === 'on') return true;
    if (v === '' || v === 'off') return false;
    throw new Error(`${RULE_K_DSTAR_ENV}=${JSON.stringify(v)}: expected "on" or "off" (unset = off)`);
}
const GAME_CONFIG = JSON.parse(fs.readFileSync(
    path.join(repoRoot, 'frontend/modules/flashPanel/games/seedling.json'), 'utf8'));
const TILE = MAP.tile_size;
const LEVELS = [...MAP.levels].sort((a, b) => a.level - b.level);
const levelOf = (id) => LEVELS.find((l) => l.level === id);

const notes = [];
const note = (s) => notes.push(s);

// ── layer 3a: the pixel-mask outlines — see ⛔ THE MASK EXPANSION below ─────
//
// ⛓ PIXELMASK FOOTPRINTS (session tile-primitives-pixelmask-l86): the grid takes a
// Building's outline from its Pixelmask (`seedlingSemantics.buildSeedlingRegionGrid`'s
// `pixelMaskFootprints`, passed in `baseGridFor`), tile by tile.

// ── the analyzer's options, with the overlay's vocabulary folded in ─────────

const baseOptions = (await imp('frontend/modules/flashPanel/seedlingAtlasAnalysis.js'))
    .seedlingAnalyzerOptions(GAME_CONFIG);

// ⛔ THE OVERLAY HAS TO BE TRIED AT EVERY LEVEL OF A COMPOSITE, not only at the
// top. `seedlingSemantics.resolveCondition` recurses into `all`/`any` with the
// FLAG table alone, so an overlay-only leaf (`hasTotemPartsAll`) inside an
// `allOf(...)` resolves to null and the whole rule disappears — silently, in the
// permissive direction. This resolver interleaves the two.
const resolveFull = (c) => {
    if (c == null) return null;
    const own = OV.resolveOverlayCondition(c);
    if (own) return own;
    for (const [op, ruleName] of [['any', 'Or'], ['all', 'And']]) {
        if (!Array.isArray(c[op])) continue;
        const children = [];
        const seen = new Set();
        for (const part of c[op]) {
            const resolved = resolveFull(part);
            if (!resolved) return null;
            const flat = resolved.rule === ruleName && Array.isArray(resolved.children)
                ? resolved.children : [resolved];
            for (const child of flat) {
                const k = JSON.stringify(child);
                if (seen.has(k)) continue;
                seen.add(k);
                children.push(child);
            }
        }
        if (children.length === 0) return null;
        return children.length === 1 ? children[0] : { rule: ruleName, children };
    }
    return baseOptions.resolveCondition(c);
};

const analyzerOptions = {
    conditionKey: (c) => (c?.seals !== undefined ? `seals:${c.seals}` : SEM.conditionKey(c)),
    resolveCondition: resolveFull,
};

const CROSS_LEVEL_OPENERS = OV.buildCrossLevelOpeners(MAP);
const GROUP_OPENERS = OV.buildGroupOpeners(MAP);
// ⛓ RULES l112-owl-rocklock — the group openers that are scripts, not buttons (`OV.SCRIPT_GROUP_OPENERS`): a grouped
// lock whose level holds no in-level opener is priced by one of these or throws.
const SCRIPT_OPENERS = OV.buildScriptOpeners(MAP);
/** ⛓ RULES kill-locks — every kill-lock room's census and ruling (`OV.killLockRoomRuling`). */
const KILL_LOCKS = OV.buildKillLockRulings(MAP);
// ⛓ RULES block-path — who can hold each re-closing lock's button (the room's pushables; ⚖ enemies don't
// count). The grid builder prices an entry by the block paths where `seedlingBlockPaths.blockHolderVerdict`
// decides it.
const BLOCK_HOLDERS = OV.buildBlockHolders(MAP);
/** ⛓ RULES kill-locks — the census, for a reader that reports it. Additive. */
export const playthroughKillLocks = KILL_LOCKS;
// ⛓⛓ RULES rules-fire-breaks-rocks — each ordinary rock's flame stances and the entry sides that reach one
// (`seedlingRockBreakers.rockFireSides`, asked of the physics model over the delivered rooms; a landing tile counts
// where its occupant can only have arrived). The overlay credits Fire on those sides only (`rockFireRuling`).
let rockFireRawMemo = null;
const rockFireRaw = () => (rockFireRawMemo ??= buildRockFireSides(LEVELS, { buildLevelWorld, ROLES, auditFire, plannerObstacleAt }, {
    arrivalTilesOf: (n) => doorLandingTiles(MAP.levels).get(n) ?? [],
}));
/**
 * ⛓⛓ tile-fire-breaks-rocks — THE FIRE ARM DOES NOT COUNT WHERE A PARKED HOLDER NEEDS A KILL. ⚖ the maintainer 2026-11-12, to
 * rules-6: "Narrow it generally (Recommended)" (option text: "In the Fire slice, a rock's Fire arm doesn't count where the
 * census says a parked holder needs a kill, derived from the census with no level literal. L16's crossing stays Spear |
 * Sword; the other kept Fire rows are unchanged."). The flame does no damage (`Player.as:178` `fireDamage = 0`; an
 * Enemy's `hit` only knocks back), so a body that SETTLES on a holder block's route stops the block for good unless it is
 * killed, and Fire cannot kill it. The verdict is the block-stopper census's OWN (`seedlingHolderParking.holderParkVerdicts`:
 * the lock prices with and without each killable body parked on the cells it meets): where a TIGHTER row's parked price
 * LOSES `flag:hasFire`, the room's ordinary rocks whose Fire that entry's price came from (each rock re-prices the room with
 * its own flame stances dropped; it is one when the entry's Fire goes) lose their flame stances, so the rock keeps the swing (as L40's and L41's do).
 * The maze reads this same map (`playthroughRockFireSides`), so rules and maze drop Fire from one input.
 */
let rockFireMemo = null;
let rockFireNarrowing = false;
let rockFireForGrid = null;
export const rockFireNarrowings = [];
const hasFireTerm = (dnf) => Array.isArray(dnf) && dnf.some((t) => t.split(' & ').includes('flag:hasFire'));
const losesFire = (row) => row.moved.filter((m) => hasFireTerm(m.price) && Array.isArray(m.parked) && !hasFireTerm(m.parked));
function narrowRockFireByHolders(raw) {
    const out = new Map(raw);
    for (const level of LEVELS) {
        const heldBy = BLOCK_HOLDERS.get(level.level);
        if (!heldBy) continue;
        const rocks = [...raw].filter(([, r]) => r.level === level.level && r.stances.length > 0);
        if (rocks.length === 0) continue;
        const grid = gridFor(level, { guards: false });
        const tileTypes = HP.tileTypesOf(level, grid.width);
        const bodies = HP.holderRoomBodies(level, grid, tileTypes);
        const rows = HP.holderParkVerdicts(level, { grid, tileTypes, heldBy, bodies, entitySemantics: playthroughEntitySemantics }) ?? [];
        const entries = new Map();
        for (const row of rows.filter((r) => r.holderVerdict === 'TIGHTER')) {
            for (const m of losesFire(row)) if (!entries.has(m.entry)) entries.set(m.entry, { row, m });
        }
        for (const [entry, { row }] of entries) {
            for (const [key, rock] of rocks) {
                // Is THIS rock where the entry's Fire comes from (the block's route, or the player's reach to its holder
                // stances: the search prices both)? Re-price the room with its flame stances dropped.
                rockFireForGrid = new Map(raw).set(key, { ...rock, stances: [] });
                let without;
                try {
                    const g = gridFor(level, { guards: false });
                    without = HP.holderPrices(level, g, HP.tileTypesOf(level, g.width), [], { entitySemantics: playthroughEntitySemantics });
                } finally { rockFireForGrid = null; }
                if (hasFireTerm(without[entry])) continue;
                // ⛓ rules-fire-arm-chaser-guard: the fold is the guard's shared one, over the entry so far (the raw rock on
                // the first fold), so the two narrowings commute; the output is the one this pass always wrote.
                out.set(key, FCG.foldRockFire(out.get(key), 'narrowed',
                    { entry, body: row.body, block: `${row.block.type}@${row.block.x},${row.block.y}` }));
                rockFireNarrowings.push({ level: level.level, rock: key, entry, body: row.body });
            }
        }
    }
    return out;
}
/**
 * ⛓⛓ rules-fire-arm-chaser-guard — THE FIRE ARM DOES NOT COUNT WHERE A BODY FIRE CANNOT STOP GUARDS THE CROSSING.
 * ⚖ the maintainer 2026-11-16: "Build the general fix (Recommended)". A rock loses its flame stances where a body in its room is
 * (a) unstoppable by the Fire-only state (no Fire damage, no lethal tile on its border), (b) faster than the player on
 * its terrain and (c) a homer whose leash covers the crossing's corridor (`seedlingFireChaserGuard.chaserGuardVerdict`,
 * every term derived from the class constants, the patched map's bodies and the tiles; no level literal). ONE pass over
 * the same map the holder narrowing writes, so rules and maze drop Fire together. Pass order: holders, then this guard;
 * both decide from the RAW map and only fold Fire away (`foldRockFire`), so the order does not change the map. A rock
 * both passes narrow carries both reasons (`narrowed`, `guarded`).
 */
export const rockFireChaserGuards = [];
function narrowRockFireByChasers(sides, raw) {
    const roomOf = (n) => {
        const level = LEVELS.find((l) => l.level === n);
        if (!level) return null;
        const grid = gridFor(level, { guards: false });
        return { grid, tileTypes: HP.tileTypesOf(level, grid.width), bodies: combatCensusOf(level).enemies };
    };
    const { sides: out, narrowings } = FCG.narrowRockFireByChasers(sides, raw, { roomOf });
    for (const n of narrowings) rockFireChaserGuards.push({ level: n.level, rock: n.rock, guards: n.guards });
    return out;
}
const rockFireSides = () => {
    if (rockFireForGrid) return rockFireForGrid;
    if (rockFireMemo) return rockFireMemo;
    if (rockFireNarrowing) return rockFireRaw();
    rockFireNarrowing = true;
    try {
        const raw = rockFireRaw();
        rockFireMemo = narrowRockFireByChasers(narrowRockFireByHolders(raw), raw);
    } finally { rockFireNarrowing = false; }
    return rockFireMemo;
};
/** ⛓ RULES rules-fire-breaks-rocks — the rocks' Fire sides (narrowed by the holder census and the chaser guard), for the maze and the reports. */
export const playthroughRockFireSides = () => rockFireSides();
// The fidelity ARRIVAL census over THESE rooms (the obstacle events' rows), computed once: the event layer reads it after
// the atlas is built, and the rock rulings read the names it will mint before (`mintedRockEvents`).
let censusMemo = null;
const arrivalCensusRows = () => (censusMemo ??= arrivalSolidCensus(MAP, levelSourceFromAtlas(MAP)));
/**
 * ⛓ tile-fire-breaks-rocks §4 — the obstacle events this producer MINTS, by name: the same selection pass
 * `playthroughObstacleEvents` makes its events from (`obstacleEventNames`), over the same census rows. The rock ruling
 * credits a rock's own cleared event only when it is here (`seedlingPlaythroughOverlay.rockOwnEvent`).
 */
let mintedMemo = null;
export const mintedObstacleEvents = () => (mintedMemo ??= new Set(obstacleEventNames(arrivalCensusRows())));
/**
 * ⛓ tile-fire-breaks-rocks §4 — the rock events the rock rulings CREDIT (a rock with a flame stance whose own cleared
 * event is minted: `OV.rockOwnEvent`), by name.
 */
export function creditedRockEvents() {
    const sides = rockFireSides();
    const minted = mintedObstacleEvents();
    const out = [];
    for (const level of LEVELS) {
        for (const e of level.entities ?? []) {
            if (e.type !== 'breakablerock' || !(sides.get(`L${level.level}:${e.type}@${e.x},${e.y}`)?.stances.length > 0)) continue;
            const own = OV.rockOwnEvent(e, { level: level.level, mintedEvents: minted });
            if (own) out.push(own.event);
        }
    }
    return out;
}
/** The credited rock events that are no event location of `eventNames`, each as a refusal naming it (empty: sound). */
export function unmintedRockEvents(credited, eventNames) {
    const made = new Set(eventNames);
    return credited.filter((n) => !made.has(n))
        .map((n) => `a rock ruling credits "${n}", which no event location of this run grants (an unminted event is a Has of no item)`);
}
const entityOverride = (entity, base, level) => {
    return OV.overlayEntitySemantics(entity, base, {
        level: level.level, crossLevelOpeners: CROSS_LEVEL_OPENERS, groupOpeners: GROUP_OPENERS, scriptOpeners: SCRIPT_OPENERS, killLocks: KILL_LOCKS, blockHolders: BLOCK_HOLDERS,
        ...(entity?.type === 'breakablerock' ? { rockFire: rockFireSides(), mintedEvents: mintedObstacleEvents() } : {}),
    });
};
/** The overlay's entity ruling as the grid builder applies it (a census reads a lock's `opensFrom`/`heldBy` off it). */
export const playthroughEntitySemantics = (entity, level) => entityOverride(entity, SEM.entitySemantics(entity), level);

// ⛔⛔⛔ THE MASK EXPANSION WAS OFF BY DEFAULT, AND THAT WAS A MEASUREMENT (kept as history; the expansion is RETIRED).
//
// Layer 3 originally ran `expandPixelMasks` on every level: ask the physics
// model for a building's real per-pixel outline and hand the analyzer exact
// 1x1 walls instead of the transcription's sprite rect. More accurate, and
// **strictly worse**, because tile-granular masking can only ever ADD walls —
// a tile whose CENTRE is inside the mask becomes solid even when its walkable
// part is at the edge, and a chain of those seals a path.
//
// It sealed the first one. With masks on, L0's Owl's Nest stairs — the way to
// Dungeon 1 and the sword — landed in a different component from the player's
// own start, and AP's fixpoint stalled at 13 regions with every exit out of
// the start needing an item it could not yet have. With masks off:
//
//     13 -> 178 of 266 AP regions, 3 -> 30 of 41 locations, and the SEED
//
// ⛓ `seedlingSemantics`' own comment predicted this in advance and was not
// read carefully enough: *"Everything walks THROUGH it in the flood, so a
// house standing in open ground costs nothing, and a building that is
// genuinely the only way between two areas becomes a hand-authoring row
// instead of an invented wall."* A permissive refusal that produces a
// hand-authoring row beats an accurate wall that produces a sealed map.
//
// ⛓ PIXELMASK FOOTPRINTS (session tile-primitives-pixelmask-l86, ⚖ 2026-10-25 "3-way by coverage", "Retire
// --masks") replaced it. The coarsening was the PLAYER BOX at each tile's centre, which walls a tile whose edge is
// walkable. The grid now claims only what is certain — a tile wholly inside the mask is a wall, a tile with no
// mask pixel is not claimed — and leaves a tile the mask covers in PART `manual`, exactly as before, so the
// physics model still decides every crossing through one. That removed every one of L0's 23 building cells
// (16 wall, the rest free — among them (10,18), where L86 lands the player) and moved no location's sphere.
// `expandPixelMasks` and `--masks` are gone.
// ⛓ SWIM T4 (plan R-j) — THE ONE-SIDED LOCKS. `bosslock`'s `probe: 'S'`
// (BossLock.as:62 tests the key only against a player on the row BELOW the
// lock) is read as `enter` gates, so each lock crosses one way, south -> north.
// REFUTATION_LOG entry 3 is the row this retires.
// ON BY DEFAULT, because it was measured before it was turned on
// (CC/docs/cloud-reports/seedling-swim-t4.md § D4):
// - the seed-1 sphere order is byte-identical;
// - the survey's 21-step route (`--derive-only`) is byte-identical;
// - 9 reverse entrances go, and one Or narrows;
// - `--through=2.2`'s leg 2.2 now arrives at L30 from L31 (the south).
// `--no-directional-locks` rebuilds the two-way v1 rows, for comparison only
// (its output is not what `--check` compares against).
const DIRECTIONAL_LOCKS = !process.argv.includes('--no-directional-locks');
// ⛓ RULES re-closing locks — where the game can PUT the player in each level:
// the landing tile of every one-way connection's `to` end in the derived atlas.
// A re-closing lock lets its far side back only when that side holds none of
// these (whoever stands there came in through the held lock, this visit).
// Derived once, `quiet`: the real derivation's notes and guards belong to `main`.
let arrivalTilesByLevel = null;
const arrivalTilesFor = (levelNumber) => {
    if (!arrivalTilesByLevel) {
        const { atlas } = derivePlaythroughLayer(LEVELS, { quiet: true });
        const byRegion = new Map(atlas.regions.map((r) => [r.region_id, r]));
        arrivalTilesByLevel = new Map();
        for (const { to: [regionId, exitId] } of atlas.vanilla_layout?.connections ?? []) {
            const region = byRegion.get(regionId);
            const exit = region?.exits.find((x) => x.exit_id === exitId);
            if (!exit?.entrance_tile) continue;
            if (!arrivalTilesByLevel.has(region.map_ref)) arrivalTilesByLevel.set(region.map_ref, []);
            arrivalTilesByLevel.get(region.map_ref).push(exit.entrance_tile);
        }
    }
    return arrivalTilesByLevel.get(levelNumber) ?? [];
};
// ⛓⛓ rules-k-exempt-fix (term (b)): the DOORWAY each exit tile of a level belongs to, `"x,y" -> Set(identity)`, read off the
// same quiet atlas. An exit's identity is the doorway on the OTHER side of its connection: the peer region and the
// 4-connected run of that region's exit tiles the peer exit sits in (so a door and its own landing, whose peers are the
// neighbour's landing and door, name one doorway; two doors into the same level do not). Rule K charges a run of exempt
// cells inside a leash that names two doorways (`seedlingChaserPursuitGuard.chaserGuardCells`).
let doorwayIdsByLevel = null;
const doorwayIdsFor = (levelNumber) => {
    if (!doorwayIdsByLevel) {
        const { atlas } = derivePlaythroughLayer(LEVELS, { quiet: true });
        const byRegion = new Map(atlas.regions.map((r) => [r.region_id, r]));
        const tilesOf = (x) => [...(x.exit_tiles ?? []), ...(x.entrance_tile ? [x.entrance_tile] : [])];
        // per region: exit tile "x,y" -> the representative (least) tile of its 4-connected run of exit tiles
        const runOf = new Map();
        const runKey = (regionId) => {
            if (runOf.has(regionId)) return runOf.get(regionId);
            const all = new Set(byRegion.get(regionId).exits.flatMap(tilesOf).map((t) => `${t[0]},${t[1]}`));
            const rep = new Map();
            for (const s of all) {
                if (rep.has(s)) continue;
                const run = [s];
                rep.set(s, null);
                for (let k = 0; k < run.length; k += 1) {
                    const [x, y] = run[k].split(',').map(Number);
                    for (const n of [`${x},${y - 1}`, `${x + 1},${y}`, `${x},${y + 1}`, `${x - 1},${y}`]) {
                        if (all.has(n) && !rep.has(n)) { rep.set(n, null); run.push(n); }
                    }
                }
                const least = run.map((t) => t.split(',').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0])[0].join(',');
                for (const t of run) rep.set(t, least);
            }
            runOf.set(regionId, rep);
            return rep;
        };
        const peer = new Map();
        for (const c of atlas.vanilla_layout?.connections ?? []) {
            peer.set(c.from.join('|'), c.to);
            peer.set(c.to.join('|'), c.from);
        }
        doorwayIdsByLevel = new Map();
        for (const region of atlas.regions) {
            const ids = new Map();
            for (const exit of region.exits) {
                const p = peer.get(`${region.region_id}|${exit.exit_id}`);
                const pexit = p && byRegion.get(p[0])?.exits.find((x) => x.exit_id === p[1]);
                const id = pexit
                    ? `${p[0]}@${runKey(p[0]).get(tilesOf(pexit).map((t) => `${t[0]},${t[1]}`)[0])}`
                    : `${region.region_id}:${exit.exit_id}`;
                for (const t of tilesOf(exit)) {
                    const k = `${t[0]},${t[1]}`;
                    if (!ids.has(k)) ids.set(k, new Set());
                    ids.get(k).add(id);
                }
            }
            doorwayIdsByLevel.set(region.map_ref, ids);
        }
    }
    return doorwayIdsByLevel.get(levelNumber) ?? new Map();
};
// ⛓⛓ RULES rope-events — the ropes of the delivered set, and which are MINTED (every peer of the cut's group opens
// something: `seedlingObstacleEvents.ropeVerdict`). A minted rope's silenced traps charge their LANES its event
// (`ropeLaneCharges`), so a crossing of an armed lane costs the cut (⚖ the user, 2026-10-21: no tank-a-hit crossing).
const ROPES = ropesOf(MAP).map((row) => ({ ...row, verdict: ropeVerdict(row, levelOf(row.level)) }));
/** `"tx,ty"` of a level's game landings and its links: the doors a lane leaves open (`ropeLaneCharges`). */
const doorTilesOf = (level) => new Set([
    ...gameLandings(MAP).filter((g) => g.level === level.level).map((g) => `${Math.floor(g.x / TILE)},${Math.floor(g.y / TILE)}`),
    ...(level.entities ?? []).filter((e) => LINK_TAGS.includes(e.type)).map((e) => `${Math.floor(e.x / TILE)},${Math.floor(e.y / TILE)}`),
]);
const ropeChargesFor = (level, baseGrid) => ROPES.filter((r) => r.level === level.level && !r.verdict.refuse).flatMap((r) => {
    const lanes = r.verdict.effects.filter((e) => e.effect === 'silences')
        .map((e) => arrowLane({ id: `${e.peer.type}@${e.peer.x},${e.peer.y}`, t: r.tset, ...arrowTrapEntityPoint(e.peer.x, e.peer.y) }));
    return lanes.length ? ropeLaneCharges(baseGrid, lanes, ropeEventCondition(r), doorTilesOf(level), TILE) : [];
});
/**
 * ⛓⛓ ER E4a (entrance randomization) — **A LANDING'S DEPARTURES ARE THE DOC'S CONNECTIONS THAT LAND ON IT, NOT ITS
 * VANILLA DOOR.** A game landing (`gameLandings` row `{from, door, level, x, y}`) is a TILE of `level`; the atlas names
 * it by its ARRIVAL exit `in_L<from>_<door x>_<door y>` of `level` (`seedlingAtlasDerivation.inExitId`, the `to` end of
 * the connection the derivation wires from that door). A coupled stairs shuffle (⚖ Q2) RETARGETS connections onto
 * existing arrival exits, so every room keeps its landing tiles while WHO lands on each changes: a gate a landing
 * charges (an obstacle it lands inside, a barrier that cuts it off, a rope lane it stands in) belongs on every
 * departure whose connection now ends there. On the vanilla layout that is exactly the landing's own door.
 *
 * Returns `[{region_id, exit_id}]` in connection order. NONE is a refusal by name: the census and the doc disagree, or
 * a layout orphaned an arrival (a coupled shuffle permutes the arrival exits, so it never does).
 */
export function departuresLandingAt(doc, landing, why = 'landing') {
    const door = parseSolidId(landing.door);
    const to = [regionIdFor(landing.level), inExitId(landing.from, { x: door.x, y: door.y })];
    const deps = (doc.vanilla_layout?.connections ?? []).filter((c) => c.to[0] === to[0] && c.to[1] === to[1])
        .map((c) => ({ region_id: c.from[0], exit_id: c.from[1] }));
    if (deps.length === 0) throw new Error(`${why}: the atlas has no connection landing on ${to[0]}/${to[1]} (L${landing.from} ${landing.door})`);
    return deps;
}
/**
 * ⛓ RULES l16-l17-trap-transition — **THE DOORWAY A LANDING STANDS BESIDE**: the departures of the landing's OWN level
 * through the other half of its doorway pair. The pairing is the game's (`seedlingReturnSpawns.returnSpawnTable`, the
 * table the runtime binding and the ER door census pair by): a link of `landing.level` whose return spawn is reached
 * `via` the landing's door is the door a player standing on the landing leaves by. It is a TILE fact of the level, so
 * a coupled shuffle (which retargets where the door leads, never where it stands) does not move it.
 *
 * Returns `[{region_id, exit_id}]`; NONE is an answer (a one-way arrival has no door back), not a refusal.
 */
export function doorwaysBesideLanding(landing) {
    const door = parseSolidId(landing.door);
    return (levelOf(landing.level)?.entities ?? []).filter((e) => LINK_TAGS.includes(e.type)).filter((e) => {
        const via = RETURN_SPAWNS.get(returnKey(landing.level, Math.floor(e.x / TILE), Math.floor(e.y / TILE)))?.via;
        return via && via.level === landing.from && via.type === door.cls && via.x === door.x && via.y === door.y;
    }).map((e) => ({ region_id: regionIdFor(landing.level), exit_id: outExitId(e) }));
}
/**
 * The VANILLA reading E4a retired — the landing's own door, whatever the doc connects it to. Kept ONLY as the MUTANT the
 * ER swap pins (`seedlingErProducerDecoupling.test.js`) hand a reader to prove its pin goes red; no producer path uses it.
 */
export function vanillaDepartureOf(_doc, landing) {
    const door = parseSolidId(landing.door);
    return [{ region_id: regionIdFor(landing.from), exit_id: outExitId({ type: door.cls, x: door.x, y: door.y }) }];
}

/**
 * ⛓⛓ rules-er-arrival-charges (⚖ the maintainer 2026-12-21: L5 "No new tiles", L16 "Free both ways") — **AN ARRIVAL THAT CAN
 * TURN ROUND COSTS NOTHING.** Entrance randomization re-joins staircases, and a generic randomizer moves only the exits,
 * so a rule a staircase carries for the place it LANDS on stays behind on the wrong exit. This is the condition under which
 * an arrival charge G may be dropped (with G's twin on the door back), whatever departure leads there:
 *
 *   SEALED   the arrival's sub-region holds nothing for less than G: every location in it, and every way out of it other than
 *            the DOOR BACK (its internal crossings, its other `out_` doors), costs at least G (`sealImplies`). So standing
 *            there without G grants the logic exactly one thing, the sub-region itself, and nothing in the rules asks for that.
 *   DOOR     the landing stands beside exactly ONE door (`doorwaysBesideLanding`, the game's return-spawn pair), in the same
 *            sub-region. In a COUPLED layout that door leads back to where the player came from, so the way out grants
 *            nothing either.
 *   BACK     the player really gets out: the physics model, with no item, takes that door before the hazard hits or kills
 *            (`turnRoundWalk`: L5 `up` t8, before the drown at t31), so the no-hit ruling
 *            stands (⚖ 2026-10-21: the logic never expects a hit). A player who idles in L5's water instead loses nothing: a
 *            death there is `Game.restartLevel`, a `new Game` on the SAME arrival, and every life starts the same walk.
 *
 * Why it is sound: without G, the freed state adds {the sub-region} to what the rules reach and no way on from it; with G,
 * nothing changes. SEALED is read off the atlas rows here and RE-CHECKED on the compiled rules, where gates, events and the
 * derived-rule table have landed (`unsealedTurnRounds`, which every caller of the compile refuses on).
 *
 * ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): L16's armed lane was the second arrival this freed (`down` t6). The
 * room's stairs stand outside the lane now (`seedlingSetPatches.L16_STAIRS_MOVE`), so that arrival carries no charge and
 * L12 → L5 is the one left.
 *
 * ⛔ APPLIED ONLY INSIDE THE STAIRCASE POOL (`inPool`): the landing's own door and the door back are both staircases of
 * opposite classes, E1's `IN_SCOPE_CLASSES` / `OPPOSITE`. An arrival outside it (a screen edge, a pit) that fits the condition
 * keeps its charge and is listed (`turnRoundsOutsidePool`): the ruling names staircases only.
 *
 * @param {object} doc the atlas
 * @param {{from:number, door:string, level:number, x:number, y:number}} landing a `gameLandings` row
 * @param {object} charge G, a rules.json rule
 * @returns {{fits:boolean, inPool:boolean, why:string, region_id:string, sub_region:string|null, door:object|null}}
 */
export function arrivalTurnsRound(doc, landing, charge, { levelSource = levelSourceFromAtlas(MAP), walk = turnRoundWalk } = {}) {
    const region_id = regionIdFor(landing.level);
    const region = doc.regions.find((r) => r.region_id === region_id);
    const own = parseSolidId(landing.door);
    const arrival = (region?.exits ?? []).find((e) => e.exit_id === inExitId(landing.from, { x: own.x, y: own.y }));
    const beside = doorwaysBesideLanding(landing);
    const doorOf = (d) => (levelOf(landing.level)?.entities ?? []).find((e) => LINK_TAGS.includes(e.type) && outExitId(e) === d.exit_id);
    const door = beside.length === 1 ? beside[0] : null;
    const entity = door && doorOf(door);
    const inPool = Boolean(entity) && IN_SCOPE_CLASSES.includes(own.cls) && OPPOSITE[own.cls] === entity.type;
    const sub = arrival?.sub_region ?? null;
    const no = (why) => ({ fits: false, inPool, why, region_id, sub_region: sub, door });
    if (!arrival) return no('the atlas has no arrival exit for it');
    if (!door) return no(`it stands beside ${beside.length} doors, not one`);
    const back = region.exits.find((e) => e.exit_id === door.exit_id);
    if (!back || (back.sub_region ?? null) !== sub) return no(`its door back ${door.exit_id} is not in its own sub-region`);
    const T = { rule: 'True_' };
    const cheap = [];
    for (const r of region.subgraph?.internal_exits ?? []) {
        for (const [from, to] of [[r.from, r.to], ...(r.bidirectional ? [[r.to, r.from]] : [])]) {
            if (from === sub && to !== sub && !sealImplies(r.access_rule ?? T, charge)) cheap.push(`the crossing ${from} -> ${to}`);
        }
    }
    for (const e of region.exits) {
        if (!e.exit_id.startsWith('out_') || e.exit_id === door.exit_id || (e.sub_region ?? null) !== sub) continue;
        if (!sealImplies(e.access_rule ?? T, charge)) cheap.push(`the door ${e.exit_id}`);
    }
    for (const l of region.locations ?? []) {
        if ((l.sub_region ?? null) === sub && !sealImplies(l.access_rule ?? T, charge)) cheap.push(`the location ${l.name}`);
    }
    if (cheap.length) return no(`${cheap.join(', ')} cost(s) less than ${JSON.stringify(charge)}`);
    const out = walk(levelOf(landing.level), landing.x, landing.y, entity, { levelSource });
    if (!out) return no('no held direction takes its door back before the hazard hits or kills');
    return { ...no(`sealed at ${JSON.stringify(charge)}; \`${out.keys}\` is back out of ${door.exit_id} at t${out.t}, unhurt`), fits: true };
}
/** The arrivals the last compile freed (`arrivalTurnsRound`, in the pool), and those outside the pool it only lists. */
export const turnRounds = [];
export const turnRoundsOutsidePool = [];
/** Ask the condition for one charged landing and file the answer; true = the charge is dropped. `writer` names the asker;
 *  `turnRound` is the condition (a test hands one that never fits: the charges come back, the mutant). */
function freesArrival(doc, landing, charge, writer, turnRound = arrivalTurnsRound) {
    const v = turnRound(doc, landing, charge);
    if (!v.fits) return false;
    const row = { writer, landing, charge, ...v };
    (v.inPool ? turnRounds : turnRoundsOutsidePool).push(row);
    return v.inPool;
}
/** Forget a writer's rows (each writer is run more than once in a process: the census, the maze, every layout). */
function forgetTurnRounds(writer) {
    for (const list of [turnRounds, turnRoundsOutsidePool]) {
        const keep = list.filter((r) => r.writer !== writer);
        list.splice(0, list.length, ...keep);
    }
}
/**
 * ⛓ rules-er-arrival-charges — SEALED, on the COMPILED rules: every way out of a freed arrival's AP region but its door back,
 * and every location (events included) in it, still costs the dropped charge. One line per breach, naming the staircase
 * arrival, so a room edit that opens a way past the hazard stops the build instead of shipping it.
 */
export function unsealedTurnRounds(rules, rows = turnRounds) {
    const regions = rules.regions?.['1'] ?? rules.regions;
    const names = apExitNamesByEndpoint(rules);
    const out = [];
    for (const r of rows) {
        const name = apRegionName(r.region_id, r.sub_region ?? undefined);
        const back = names.get(`${r.door.region_id}/${r.door.exit_id}`);
        const T = { rule: 'True_' };
        const cheap = [...(regions[name]?.exits ?? []).filter((e) => e.name !== back), ...(regions[name]?.locations ?? [])]
            .filter((e) => !sealImplies(e.access_rule ?? T, r.charge));
        if (!regions[name]) out.push(`${name}: the freed arrival's region is not in the rules`);
        for (const e of cheap) {
            out.push(`${name} (the arrival from L${r.landing.from} ${r.landing.door}) is free, but "${e.name}" costs less than ${JSON.stringify(r.charge)}`);
        }
    }
    return out;
}
/**
 * ⛓ RULES l55-waterfall — **AN ALL-WATER LEVEL IS FLOORED BY ITS ENTRY GATE.**
 *
 * The analyzer's components are DRY cells, so a level whose every exit and location stands on water binds
 * nothing ("binds to NO walkable component") and shipped as ONE undivided region, its crossings never priced.
 * L52 is three pools split by waterfalls (`dirs: {N: hasFeather}`; `Player.as:1557` adds `v.y += 0.8` on a
 * waterfall unless the Feather is held and the player climbs): undivided, the bottom pool (L51/L56) reached the
 * L55 door on Swim alone, where the game needs the Feather (probe-seedling-l55-waterfall.mjs, 8/8).
 *
 * So when NO binding of a level reaches a dry component on the base grid, and every binding's own cell carries
 * the SAME gate set G, the cells gated by exactly G are FLOOR for the analysis. G is already charged on every way
 * in (a landing on water drowns without Swim: `playthroughLandingGates`; CHECKED on the compiled rules by
 * `playthroughEntryGateUncharged`, which the producer refuses on), and every other cell keeps its kind,
 * so a waterfall stays `directional` and the analyzer's own crossings price it per direction. A level whose
 * bindings sit on different gates (L57: water and the tentacle beast's manual cell) is left as it was.
 *
 * Decided HERE, per level and memoized, so every reader of `playthroughGridFor` (the partition, the maze, the
 * census) sees the grid the atlas was analysed on. A kinds-only call (`arrivals: false`, made from inside the
 * derivation) is never lifted: lifting needs the derived region, and floor is standable either way.
 */
const ENTRY_GATE_PENDING = Symbol('pending');
const entryGateMemo = new Map();
const entryGateConditions = new Map();
let derivedRegionsByLevel = null;
const derivedRegions = () => new Map(derivePlaythroughLayer(LEVELS, { quiet: true }).atlas.regions.map((r) => [r.map_ref, r]));
const gateKeyOf = (cell) => cell.conditions.map((c) => JSON.stringify(c)).sort().join('+');
function entryGateOf(level, base) {
    const memo = entryGateMemo.get(level.level);
    if (memo !== undefined) return memo === ENTRY_GATE_PENDING ? null : memo;
    entryGateMemo.set(level.level, ENTRY_GATE_PENDING);
    derivedRegionsByLevel ??= derivedRegions();
    const region = derivedRegionsByLevel.get(level.level);
    const tiles = region ? [...(region.exits ?? []).map((e) => e.entrance_tile), ...(region.locations ?? []).map((l) => l.tile)] : [];
    const cellAt = ([x, y]) => base.cells[(y - (base.origin?.y ?? 0)) * base.width + (x - (base.origin?.x ?? 0))];
    let gate = null;
    if (tiles.length > 0 && tiles.every((t) => cellAt(t)?.kind === 'gated')) {
        const keys = new Set(tiles.map((t) => gateKeyOf(cellAt(t))));
        if (keys.size === 1) {
            const options = playthroughAnalyzerOptionsFor(level);
            const comps = findComponents(base);
            if (!tiles.some((t) => componentForTile(base, comps, t, options).component)) {
                gate = [...keys][0];
                entryGateConditions.set(level.level, cellAt(tiles[0]).conditions);
            }
        }
    }
    entryGateMemo.set(level.level, gate);
    return gate;
}
/** ⛓ RULES l55-waterfall — the gate set a level is floored by (`entryGateOf`), or null. For the unit rows. */
export const playthroughEntryGate = (level) => entryGateOf(level, baseGridFor(level));
/**
 * ⛓ RULES l55-waterfall — the floor's PREMISE, checked (tile-primitives-design-2's review): G is charged on every
 * way in. Lists each exit of the compiled `rules` that enters a floored level (its region or a sub-region) from
 * OUTSIDE it and whose access rule does not imply every condition of G. A door added later that lands dry would
 * otherwise admit a G-free walk into cells the analysis treated as floor. The producer refuses on a non-empty list.
 */
export function playthroughEntryGateUncharged(rules, levels = LEVELS) {
    const regions = rules.regions?.['1'] ?? rules.regions;
    const implies = (rule, want) => {
        if (!rule) return false;
        if (want.rule === 'And') return want.children.every((w) => implies(rule, w));
        if (rule.rule === 'And') return rule.children.some((c) => implies(c, want));
        if (rule.rule === 'Or') return rule.children.length > 0 && rule.children.every((c) => implies(c, want));
        return rule.rule === 'Has' && want.rule === 'Has' && rule.args.item_name === want.args.item_name
            && (rule.args.count ?? 1) >= (want.args.count ?? 1);
    };
    const uncharged = [];
    for (const level of levels) {
        if (playthroughEntryGate(level) === null) continue;
        const options = playthroughAnalyzerOptionsFor(level);
        const wants = entryGateConditions.get(level.level).map((c) => options.resolveCondition(c));
        const inside = (name) => name === `level_${level.level}` || name.startsWith(`level_${level.level}__`);
        for (const [from, region] of Object.entries(regions)) {
            if (inside(from)) continue;
            for (const exit of region.exits ?? []) {
                if (!inside(exit.connected_region)) continue;
                if (!wants.every((w) => implies(exit.access_rule, w))) uncharged.push({ level: level.level, exit: exit.name });
            }
        }
    }
    return uncharged;
}
const gridFor = (level, options = {}) => {
    const base = baseGridFor(level, options);
    if (options.arrivals === false) return base;
    const gate = entryGateOf(level, baseGridFor(level));
    if (gate === null) return base;
    return { ...base, cells: base.cells.map((c) => (c.kind === 'gated' && gateKeyOf(c) === gate ? { ...c, kind: 'open', conditions: [] } : c)) };
};
/**
 * ⛓⛓ tile-door-sink (B1L; ⚖ the maintainer 2026-12-10 via rules-17, the door fix) — **A DOOR NOBODY LANDS ON IS AN EXIT SINK.**
 * A tile under a transition primitive's box (an `out_*` entrance tile) that is not also an arrival tile (an `in_*`
 * entrance tile) cannot be walked through in the game: the first tick the player's box overlaps it after not overlapping
 * it fires the jump (`Teleporter.as:88-106`; Stairs share the class). An arrival tile is standable (the arrival overlap is
 * latched, `Teleporter.as:66-72`, `Game.as:870-878`). So such a tile is the analyzer's `sink` (enterable from anywhere,
 * leavable from nowhere), labelled `door` (`regionAtlasAnalyzer.isDoorSink`: counted OPEN for naming, so no sub-region is
 * renamed by it, and the maze projection keeps its entrance on it). All of it is read off the quiet atlas; no level literal.
 *
 * ⛔ B1 — A DOOR THAT IS ITS BINDING'S ONLY CELL STAYS OPEN: a door whose own component, on the unsinked grid, is made only
 * of door tiles. Sinking it would delete that component, and the binding charge that would replace its crossing price is
 * weaker (measured in tile-arrival-strict: 3 composite LOOSER rows). Decided from `findComponents`, per level.
 *
 * ⛔ ONLY the ANALYZER's grid (`analysisGridFor`) carries the sinks, and every reader that must see the analysed grid: the
 * partition and the maze (`playthroughGridFor`, `playthroughHandRuledGridFor`). The producer's own geometric floods (the
 * button-event sides, the entry-gate floor premise, T/K, which already exempt doors) keep reading `gridFor`, unsinked: a
 * door is still part of the side it stands in (stamping earlier broke the L55-waterfall entry-gate floor and 7 button-lock
 * rows, tile-arrival-strict bugs 1 and 2).
 *
 * `grid.doorLandings`: each sunk door's own LANDING tile (the return-spawn pairing, `seedlingReturnSpawns`), which breaks a
 * size tie in `stableComponentIds` and which `bindSinkDoorsToLanding` binds the door to.
 */
const analysisGridFor = (level, options = {}) => stampLocationLedges(level,
    stampDoorSinks(level, gridFor(level, options), options.arrivals !== false), options.arrivals !== false);
export const playthroughDoorsKeptOpen = new Map();
export const playthroughDoorSinks = new Map();
let doorSinkTilesByLevel = null;
/** Per level: `[{exitId, tile, landing}]` for every `out_*` door that is not an arrival tile (`landing` may be null). */
export function doorSinkTilesFor(levelNumber) {
    if (!doorSinkTilesByLevel) {
        const { atlas } = derivePlaythroughLayer(LEVELS, { quiet: true });
        doorSinkTilesByLevel = new Map();
        const k = (t) => `${t[0]},${t[1]}`;
        for (const region of atlas.regions) {
            const byId = new Map(region.exits.map((e) => [e.exit_id, e]));
            const lands = new Set(region.exits.filter((e) => e.exit_id.startsWith('in_') && e.entrance_tile).map((e) => k(e.entrance_tile)));
            const landingOf = new Map();
            for (const e of (levelOf(region.map_ref)?.entities ?? []).filter((x) => LINK_TAGS.includes(x.type))) {
                const via = RETURN_SPAWNS.get(returnKey(region.map_ref, Math.floor(e.x / TILE), Math.floor(e.y / TILE)))?.via;
                const landing = via ? byId.get(inExitId(via.level, { x: via.x, y: via.y })) : null;
                if (landing?.entrance_tile) landingOf.set(outExitId(e), { exitId: landing.exit_id, tile: landing.entrance_tile });
            }
            const doors = region.exits.filter((e) => e.exit_id.startsWith('out_') && e.entrance_tile && !lands.has(k(e.entrance_tile)))
                .map((e) => ({ exitId: e.exit_id, tile: e.entrance_tile, landing: landingOf.get(e.exit_id) ?? null }));
            if (!doorSinkTilesByLevel.has(region.map_ref)) doorSinkTilesByLevel.set(region.map_ref, []);
            doorSinkTilesByLevel.get(region.map_ref).push(...doors);
        }
    }
    return doorSinkTilesByLevel.get(levelNumber) ?? [];
}
function stampDoorSinks(level, grid, arrivals) {
    // a kinds-only call (`arrivals: false`, the quiet atlas's own) gets none: the sinks read that atlas (as the arrival tiles do).
    if (!arrivals) return grid;
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const doors = doorSinkTilesFor(level.level);
    const doorSet = new Set(doors.map(({ tile: [x, y] }) => `${x - ox},${y - oy}`));
    const keepOpen = new Set();
    for (const c of findComponents(grid).components) {
        if (c.tiles.every(([x, y]) => doorSet.has(`${x},${y}`))) for (const [x, y] of c.tiles) keepOpen.add(`${x + ox},${y + oy}`);
    }
    if (keepOpen.size) playthroughDoorsKeptOpen.set(level.level, [...keepOpen].sort());
    let cells = null;
    const stamped = [];
    const doorLandings = [];
    for (const { exitId, tile: [x, y], landing } of doors) {
        if (keepOpen.has(`${x},${y}`)) continue;
        const gx = x - ox;
        const gy = y - oy;
        if (gx < 0 || gy < 0 || gx >= grid.width || gy >= grid.height) continue;
        const i = gy * grid.width + gx;
        const c = (cells ?? grid.cells)[i];
        if (!c || c.kind === 'wall' || c.kind === 'sink') continue;
        cells ??= [...grid.cells];
        cells[i] = { ...c, kind: 'sink', sunkFrom: c.kind, labels: [...(c.labels ?? []), 'door'] };
        stamped.push({ exitId, tile: [x, y], was: c.kind });
        if (landing) doorLandings.push(landing.tile);
    }
    if (!cells) return grid;
    playthroughDoorSinks.set(level.level, stamped);
    return { ...grid, cells, doorLandings };
}
/**
 * ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29) — **A LOCATION THAT CANNOT GET BACK IS A PLACE OF ITS OWN.**
 *
 * The analyzer's components are dry cells, so a location on gated material belongs to a component that reaches it, and
 * the rules then let the player go on from that component. That is wrong when the way in is a drop: L89's Feather lies on
 * water between two waterfalls, one Swim down from the top pool, and climbing back needs the Feather too.
 *
 * So when the location's tile, holding no more than the way in costs, does not reach the component it is bound to, the
 * tile and the cells of the same gate around it become a component (kind `open`), and the analyzer's own crossings price
 * every way in and out. ⛔ The cells KEEP their conditions: entering still costs them (the analyzer's step cost reads the
 * conditions of any cell), and the maze lays them as the gated terrain they are. That is the difference from the entry-gate floor
 * (`entryGateOf`), whose gate is already charged on every way into the level.
 *
 * Decided per level on the default grid and memoized, so every reader of the analysed grid sees the same cells.
 */
const ledgeMemo = new Map();
function stampLocationLedges(level, grid, arrivals) {
    // a kinds-only call (`arrivals: false`) gets none, as for the door sinks: the decision reads the quiet atlas.
    if (!arrivals) return grid;
    if (!ledgeMemo.has(level.level)) {
        derivedRegionsByLevel ??= derivedRegions();
        const region = derivedRegionsByLevel.get(level.level);
        const own = region?.locations?.length ? stampDoorSinks(level, gridFor(level), true) : null;
        ledgeMemo.set(level.level, own ? locationLedges(region, own, playthroughAnalyzerOptionsFor(level)) : []);
    }
    const ledges = ledgeMemo.get(level.level);
    return ledges.length ? liftLedges(grid, ledges.flatMap((l) => l.tiles)) : grid;
}
/** The grid with the cells at these atlas `tiles` as component cells (`open`), each keeping its conditions, faces and direction gates. */
function liftLedges(grid, tiles) {
    const cells = [...grid.cells];
    for (const [x, y] of tiles) {
        const i = (y - (grid.origin?.y ?? 0)) * grid.width + (x - (grid.origin?.x ?? 0));
        cells[i] = { ...cells[i], kind: 'open' };
    }
    return { ...grid, cells };
}
/** The ledges of one level, `[{location, tiles, from, way}]` (`tiles` in atlas coordinates): for the unit rows and the censuses. */
export function playthroughLocationLedges(level) {
    analysisGridFor(level);
    return ledgeMemo.get(level.level);
}
/**
 * The decision, pure (gadget-pinned in seedlingLocationLedge.test.js): which locations of `region` lie on a ledge of `grid`.
 * `options` = the analyzer's (`conditionKey`, `resolveCondition`, the oracles). A location whose way in is not known exactly
 * (`cheapestLocationBinding` refuses) is left alone, and so is one inside a solid (`sealedIn`).
 */
export function locationLedges(region, grid, options) {
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const cellAt = ([x, y]) => (x < ox || y < oy || x >= ox + grid.width || y >= oy + grid.height
        ? null : grid.cells[(y - oy) * grid.width + (x - ox)]);
    const around = ([x, y]) => [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]];
    const candidates = (region.locations ?? []).filter((l) => ['gated', 'directional'].includes(cellAt(l.tile ?? [-1, -1])?.kind));
    if (candidates.length === 0) return [];
    const key = options.conditionKey;
    const analysis = analyzeRegion(region, grid, options);
    const landingSubRegion = ([x, y]) => {
        const e = (region.exits ?? []).find((q) => !q.exit_id.startsWith('out_') && q.entrance_tile?.[0] === x && q.entrance_tile?.[1] === y);
        return e ? analysis.bindings.find((b) => b.kind === 'exit' && b.id === e.exit_id)?.component?.id ?? null : null;
    };
    const out = [];
    for (const loc of candidates) {
        const b = analysis.bindings.find((x) => x.kind === 'location' && x.id === loc.name);
        if (!b?.component || b.exact || b.manual || b.sealedIn) continue;
        const bound = b.free ? { component: b.component, way: [] } : cheapestLocationBinding(b, analysis.crossings, landingSubRegion, key);
        if (bound.refused) continue;
        if (walksBack(loc.tile, new Set(bound.component.tiles.map(([x, y]) => `${x + ox},${y + oy}`)), cellAt, new Set(bound.way.map(key)), key)) continue;
        const tiles = poolAround(loc.tile, cellAt, around, key);
        // The component flood joins neighbouring `open` cells whatever a face says, so a ledge beside dry floor would merge with it.
        const dry = tiles.flatMap(around).find((t) => cellAt(t)?.kind === 'open');
        if (dry) throw new Error(`${region.region_id}: the ledge of "${loc.name}" touches the walkable tile [${dry}] — not settled`);
        out.push({ location: loc.name, tiles, from: bound.component.id, way: bound.way });
    }
    return out;
}
/**
 * Does a player on `tile`, holding only the conditions keyed in `budget`, walk to one of the `goal` tiles? A step is priced as the
 * analyzer's (`regionAtlasAnalyzer.stepCost`, which it keeps to itself): faces and direction gates from both cells, the entered
 * cell's `enter` gate and conditions; never through a wall or manual material, never out of a sink.
 */
export function walksBack(tile, goal, cellAt, budget, key) {
    const steps = [['N', 0, -1, 'S'], ['E', 1, 0, 'W'], ['S', 0, 1, 'N'], ['W', -1, 0, 'E']];
    const paid = (gate) => gate === undefined || (gate !== null && [].concat(gate).every((c) => budget.has(key(c))));
    const seen = new Set([String(tile)]);
    const queue = [tile];
    for (const [x, y] of queue) {
        if (goal.has(`${x},${y}`)) return true;
        const u = cellAt([x, y]);
        if (u.kind === 'sink') continue;
        for (const [dir, dx, dy, face] of steps) {
            const n = [x + dx, y + dy];
            const v = cellAt(n);
            if (!v || seen.has(String(n)) || v.kind === 'wall' || v.kind === 'manual') continue;
            if (![u.faces?.[dir], v.faces?.[face], u.dirs?.[dir], v.dirs?.[dir], v.enter?.[dir], v.conditions ?? []].every(paid)) continue;
            seen.add(String(n));
            queue.push(n);
        }
    }
    return false;
}
/** The tile and the gated cells joined to it that carry the same conditions and no face, direction or entry gate, sorted by (y, x). */
function poolAround(tile, cellAt, around, key) {
    const plain = (c) => c?.kind === 'gated' && ['faces', 'dirs', 'enter'].every((f) => Object.keys(c[f] ?? {}).length === 0);
    const gate = (c) => (c.conditions ?? []).map(key).sort().join('+');
    const pool = [tile];
    if (plain(cellAt(tile))) {
        const seen = new Set([String(tile)]);
        for (const t of pool) {
            for (const n of around(t)) {
                const c = cellAt(n);
                if (seen.has(String(n)) || !plain(c) || gate(c) !== gate(cellAt(tile))) continue;
                seen.add(String(n));
                pool.push(n);
            }
        }
    }
    return pool.sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
}
/**
 * ⛓ tile-door-sink (landing-bind) — **A SINK DOOR IS WALKED INTO FROM ITS LANDING'S SIDE.** The game puts a player who
 * comes back through a door on its LANDING (the return-spawn pairing), so that is the side the door is taken from. The
 * analyzer binds a non-exact tile to the NEAREST piece; when a sink split a component that is the piece BEYOND the door
 * (reachable only through it: L31's stairs up and L40's stairs down in tile-arrival-strict's census), which would strand
 * a game-used exit. So the binding moves to the piece holding the door's own landing when that piece is one of the
 * candidates that reach the door (its ways then price the step). A sink door whose landing piece is not a candidate is a
 * REFUSAL, by name: nothing is left stranded silently. The maze compile follows the atlas's `sub_region` the same way
 * (`regionAtlasMazeProjection.js`, `rebindToAtlas`).
 */
export const playthroughDoorRebinds = [];
function bindSinkDoorsToLanding(level, region, analysis) {
    const sunk = playthroughDoorSinks.get(level.level) ?? [];
    if (!sunk.length) return;
    const pieceOf = (exitId) => analysis.bindings.find((b) => b.kind === 'exit' && b.id === exitId)?.component?.id ?? null;
    const landingOf = new Map(doorSinkTilesFor(level.level).map((d) => [d.exitId, d.landing]));
    for (const { exitId } of sunk) {
        const b = analysis.bindings.find((x) => x.kind === 'exit' && x.id === exitId);
        const landing = landingOf.get(exitId);
        if (!b?.component || b.exact || !landing) continue;
        const target = pieceOf(landing.exitId);
        if (!target || target === b.component.id) continue;
        const alt = (b.alternatives ?? []).find((a) => a.component?.id === target);
        if (!alt) {
            throw new Error(`${region.region_id}: sink door ${exitId} binds to ${b.component.id}, but its landing ${landing.exitId} `
                + `stands in ${target}, which does not reach the door — the door would be stranded (tile-door-sink landing-bind)`);
        }
        playthroughDoorRebinds.push({ level: level.level, door: exitId, from: b.component.id, to: target });
        const prev = { component: b.component, free: b.free, manual: b.manual, depth: null, conditionSets: b.conditionSets };
        Object.assign(b, { component: alt.component, free: alt.free, manual: alt.manual, conditionSets: alt.conditionSets,
            alternatives: [prev, ...(b.alternatives ?? []).filter((a) => a !== alt)],
            reason: `${b.reason}; bound to the piece holding its landing ${landing.exitId} (tile-door-sink landing-bind)` });
    }
}
/**
 * ⛓⛓ rules-axe-arc-build — THE SPINNING AXE'S SPIN DIRECTION (⚖ the maintainer 2026-11-28: the axe "is intended to block travel in
 * that direction"; "Dash counts"; `seedlingAxeArcGates.js` holds the rule, its terms and its citations). Per level, the
 * census runs IN-PROCESS on the grid K and T finished (`baseGridForUnaxed`'s default call): the sweep zone, the transits,
 * the per-direction corridor closure, each corridor certified by the doorstep-stall walk on `levelRun` with the axe billed.
 * A direction blocked at walk speed whose reverse passes is GATED through `v.enter[d]` on its corridor steps, costing never
 * (`null`) or, when the sword's dash chain has a hitless member, the sword. Both-blocked transits are reported, not gated.
 * Stamped on every grid variant (the census's own zone excludes nothing a variant changes: it reads passability with
 * keys and events permissive). Memoized per level; deterministic (fixed staging, the engine's own stepping).
 */
export const playthroughAxeArcCensus = new Map();
const axeArcMemo = new Map();
const AXE_ARC_PENDING = Symbol('pending');
let axeArcCertify = null;
function axeArcGatesFor(level) {
    const memo = axeArcMemo.get(level.level);
    if (memo === AXE_ARC_PENDING) throw new Error(`axe arc: L${level.level}'s census re-entered its own grid`);
    if (memo) return memo;
    if (AXE.axesOf(level).length === 0) { axeArcMemo.set(level.level, AXE_NONE); return AXE_NONE; }
    axeArcMemo.set(level.level, AXE_ARC_PENDING);
    axeArcCertify ??= AXE.walkCertificate({ createRunForStaging, bootStaging, levelSource: levelSourceFromAtlas(MAP) });
    const rows = AXE.axeArcCensus({ level, grid: baseGridForUnaxed(level), certify: axeArcCertify });
    const out = AXE.axeArcGatesOf(rows);
    playthroughAxeArcCensus.set(level.level, { rows, ...out });
    axeArcMemo.set(level.level, out);
    return out;
}
const AXE_NONE = Object.freeze({ gates: [], reported: [] });
const baseGridFor = (level, options) => AXE.stampAxeArcGates(baseGridForUnaxed(level, options), axeArcGatesFor(level).gates);
const baseGridForUnaxed = (level, { directionalLocks = DIRECTIONAL_LOCKS, arrivals = true, encounter = true, guards = true } = {}) => {
    const grid = rawBaseGridFor(level, { directionalLocks, arrivals });
    const stamped = encounter ? stampEncounterLocks(level, grid) : grid;
    // ⛓⛓ rules-lavatrap-neck: RULE T's gates price the PLAYER's walk. They are left off (`guards: false`) where a census
    // models something else on the grid: a kinds-only call (`arrivals: false`, the pit census's: the gates add no kind, and
    // their landing exemption reads the atlas that census is part of, a cycle); the rock Fire narrowings (the holder census
    // and the chaser guard decide from the rooms as they were); and the block push model (a block is not stopped by a
    // tongue: `seedlingBlockPaths` refuses a block on any gated cell).
    // ⛓⛓ rules-k-pursuit-speed: RULE K (with term (b)) is measured on the grid before T and stamped after T, under the same
    // exclusions (a block is not stopped by a body's leash either), so T's arms and seal test read the grid they read before K.
    return arrivals && guards ? stampChaserGuards(level, stamped, stampTrapTongues(level, stamped)) : stamped;
};
/**
 * ⛓⛓ rules-k-pursuit-speed — RULE K with TERM (b) (`seedlingChaserPursuitGuard.js` holds the rule, its terms, the measured
 * speeds and their citations; ⚖ the maintainer 2026-11-18 "Wire (b) after T"): every cell on the leash cut of a contact chaser that
 * OUTRUNS the player on some tile of its own flood is a GATED cell costing that body's kill-lock arm, the kill-lock shape,
 * so the analyzer prices a route that cannot avoid the cut and leaves one that can. Stamped over T's grid with T's own
 * `stampOccupancy` (a cell holding the arm or a disjunct of it is left; a T cell gains the arm beside T's gate). Read off the
 * patched map's bodies, the class constants, the ports and the grid; no level literal.
 */
export const playthroughChaserGuards = new Map();
function stampChaserGuards(level, grid, onto) {
    const bodies = combatCensusOf(level).enemies;
    if (bodies.length === 0) return onto;
    const toIndex = ([x, y]) => (y - (grid.origin?.y ?? 0)) * grid.width + (x - (grid.origin?.x ?? 0));
    // Never charged: an arrival landing (landing there is not crossing), a door (stepping on it leaves the room) and a
    // LavaTrap's own tile (the pull's landing, which `applyLavaTrapPulls` and the maze's `pulls` need as a sub-region).
    const exempt = new Set([
        ...arrivalTilesFor(level.level).map(toIndex),
        ...[...doorTilesOf(level)].map((k) => toIndex(k.split(',').map(Number))),
        ...playthroughLavaTrapPulls(level).map((p) => toIndex(p.tile)),
    ]);
    const centreOf = (b) => {
        const ctor = ENEMY_CLASSES[b.tag]?.ctor;
        if (!ctor) throw new Error(`chaser guards: L${level.level} ${b.tag}@${b.x},${b.y} has no ENEMY_CLASSES ctor row`);
        return [b.x + ctor.dx, b.y + ctor.dy];
    };
    // rules-k-exempt-fix (b): an exempt cell's doorway identities: its atlas exits' peer doorways (`doorwayIdsFor`), a
    // LavaTrap's tile its own; an exempt cell with neither is its own doorway (so it chains with nothing: the strict side).
    const trapCells = new Set(playthroughLavaTrapPulls(level).map((p) => toIndex(p.tile)));
    const exitIds = doorwayIdsFor(level.level);
    const doorwayOf = (i) => {
        const [x, y] = [(i % grid.width) + (grid.origin?.x ?? 0), Math.floor(i / grid.width) + (grid.origin?.y ?? 0)];
        const ids = [...(exitIds.get(`${x},${y}`) ?? [])];
        if (trapCells.has(i)) ids.push(`trap@${x},${y}`);
        return ids.length ? ids : [`cell@${x},${y}`];
    };
    const out = KG.stampChaserGuards({ grid, onto, tileTypes: HP.tileTypesOf(level, grid.width), bodies, centreOf, exempt, doorwayOf,
        standLure: chaserStandLure(level.level, centreOf), movingLure: chaserMovingLure(level.level),
        clocksOf: () => KG.dstarClocksFor(level.entities ?? [], GENERATED_BOOT_TIME) });
    if (out.refused.length) throw new Error(`chaser guards: L${level.level}: ${out.refused.join('; ')}`);
    if (out.guards.length || out.dropped.length) {
        playthroughChaserGuards.set(level.level, { guards: out.guards, dropped: out.dropped, charged: out.charged });
    }
    if (out.bottlenecks.length) playthroughChaserBottlenecks.set(level.level, out.bottlenecks);
    return out.grid;
}
/**
 * ⛓⛓ tile-k-bprime-lure — K-b′, THE PIN TERM (`seedlingChaserPursuitGuard.js` § K-b′; ⚖ the maintainer 2026-12-07 "Build the moving
 * lure"): a contact homer K keeps no cut for, spawned on a cut vertex of the open graph, gates the step into each of its
 * resting cut cells from every side no lure frees. Both lures run on the production run (`createRunForStaging`: the chaser
 * port `chasers.chaserStep`, `Bob.as:55-76`, `Puncher.as:62-73`; every body on the level live), staged as
 * `chaserStandReach` stages (`bootStaging`, the tile's top-left pixel, the pins, rng seed 1). Memoized per call key, since
 * `stampChaserGuards` runs once per grid variant. `playthroughChaserBottlenecks` records every body and side, per level.
 */
export const playthroughChaserBottlenecks = new Map();
const lureMemo = new Map();
const lureMemoOf = (k, f) => { if (!lureMemo.has(k)) lureMemo.set(k, f()); return lureMemo.get(k); };
/** The STANDING lure (the census's resting cells): the player, holding nothing, stands on [x, y]; the body (matched by its
 * spawn centre) ends `drown` (removed with no hit), `killed`, `reach` (its hit lands), `other-hit`, `left`, `refused` or
 * `pin` (still for `KG.STAND_LURE.still` ticks, or at the end of `KG.STAND_LURE.ticks`). */
function chaserStandLure(levelNo, centreOf) {
    return (body, [cx, cy]) => lureMemoOf(`stand|${levelNo}|${body.tag}@${body.x},${body.y}|${cx},${cy}`, () => {
        chaserStandSource ??= levelSourceFromAtlas(MAP);
        const [bx, by] = centreOf(body);
        const staging = bootStaging({ boot: { level: levelNo, x: cx * HP.T, y: cy * HP.T }, items: STAND_ITEMS, pins: [...PIN_NAMES] });
        staging.rng = { ...staging.rng, seed: 1, split: true };
        const run = createRunForStaging(staging, chaserStandSource);
        const find = () => (run.entities('chasers') ?? []).filter((e) => e.tag === body.tag);
        const first = find().sort((a, b) => Math.hypot(a.x - bx, a.y - by) - Math.hypot(b.x - bx, b.y - by))[0];
        if (!first) return { outcome: 'absent' };
        const id = first.id ?? null;
        const me = () => find().find((e) => (id !== null ? e.id === id : true));
        const cellOf = (e) => [Math.floor(e.x / HP.T), Math.floor(e.y / HP.T)];
        let still = 0; let last = [first.x, first.y];
        for (let t = 0; t < KG.STAND_LURE.ticks; t += 1) {
            try { run.advance(new Set()); } catch { return { outcome: 'refused' }; }
            if (run.level !== levelNo) return { outcome: 'left' };
            const e = me();
            if (!e || e.destroy) return { outcome: (e?.hits ?? 0) > 0 ? 'killed' : 'drown' };
            if (run.playerHits.some((h) => String(h.id ?? '').includes(`${body.tag}@${body.x},${body.y}`))) return { outcome: 'reach', at: cellOf(e) };
            if (run.playerHits.length) return { outcome: 'other-hit', at: cellOf(e) };
            still = Math.hypot(e.x - last[0], e.y - last[1]) < 0.01 ? still + 1 : 0;
            last = [e.x, e.y];
            if (still > KG.STAND_LURE.still) return { outcome: 'pin', at: cellOf(e) };
        }
        return { outcome: 'pin', at: cellOf(me()) };
    });
}
/** The MOVING lure: the player boots on `path[0]` holding only `flags`, stands `delay` ticks, then drives to each path cell's
 * centre in turn (offset across the line of travel by `hug`), at most `KG.NAKED_WALK.perCell` ticks a cell and
 * `KG.NAKED_WALK.maxTicks` in all, until it enters the last cell. `clean` = it entered it with no player hit of any source
 * (and the model did not refuse). */
export function chaserMovingLure(levelNo) {
    return ({ path, flags = {}, delay = 0, hug = null, time = GENERATED_BOOT_TIME }) => lureMemoOf(
        `move|${levelNo}|${path.map((c) => c.join(',')).join(';')}|${JSON.stringify(flags)}|${delay}|${hug ? `${hug.x},${hug.y}` : '-'}|${time}`,
        () => chaserLureWalk(levelNo, path, { flags, delay, hug, time }));
}
export function chaserLureWalk(levelNo, path, { flags = {}, delay = 0, hug = null, time = GENERATED_BOOT_TIME } = {}) {
    chaserStandSource ??= levelSourceFromAtlas(MAP);
    const W = KG.NAKED_WALK;
    const T16 = HP.T;
    const [bx, by] = path[0];
    const [gx, gy] = path[path.length - 1];
    const staging = bootStaging({ boot: { level: levelNo, x: bx * T16, y: by * T16 }, items: { ...STAND_ITEMS, ...flags }, pins: [...PIN_NAMES], time });
    staging.rng = { ...staging.rng, seed: 1, split: true };
    const run = createRunForStaging(staging, chaserStandSource);
    let t = 0;
    const at = () => run.level === levelNo && Math.floor(run.state.x / T16) === gx && Math.floor(run.state.y / T16) === gy;
    const step = (k) => { run.advance(new Set(k)); t += 1; };
    try {
        for (let i = 0; i < delay && !run.playerHits.length; i += 1) step([]);
        for (let j = 1; j < path.length && !run.playerHits.length && !at(); j += 1) {
            const [cx, cy] = path[j]; const [, py] = path[j - 1];
            const horiz = cy === py;
            const tx = cx * T16 + T16 / 2 + (hug && !horiz ? hug.x : 0);
            const ty = cy * T16 + T16 / 2 + (hug && horiz ? hug.y : 0);
            for (let i = 0; i < W.perCell && t < W.maxTicks; i += 1) {
                const dx = tx - run.state.x; const dy = ty - run.state.y;
                if (Math.abs(dx) <= W.tol && Math.abs(dy) <= W.tol) break;
                const k = [];
                if (Math.abs(dx) > W.tol) k.push(dx > 0 ? 'right' : 'left');
                if (Math.abs(dy) > W.tol) k.push(dy > 0 ? 'down' : 'up');
                step(k);
                if (run.level !== levelNo || run.playerHits.length || at()) break;
            }
            if (run.level !== levelNo) break;
        }
    } catch (err) { return { clean: false, refused: String(err.message).slice(0, 120), t }; }
    const hits = run.playerHits.length;
    return { clean: hits === 0 && at(), hits, firstHit: hits ? `${run.playerHits[0].source}:${run.playerHits[0].id ?? ''}` : null, t };
}
/**
 * ⛓⛓ tile-k-arm-prime — ARM' (`seedlingChaserPursuitGuard.js` § ARM'; ⚖ the maintainer 2026-12-06 "Build + witness in parallel"):
 * on every analyzer row (internal exit) whose rule carries K's arm, the row's LANE (its crossing tiles and its two
 * sub-regions' tiles within `KG.PINCH_LANE_RADIUS`) is stood on (`chaserStandReach`); when 2 or more of the level's guard
 * bodies reach it inside `KG.PINCH_WINDOW` (`Enemy.hitsTimerMax`), every copy of the arm in the row's rule loses its
 * pinch-limited disjuncts (`KG.pinchArmOf`: the Wand). It only removes a disjunct, so no row loosens. (A LavaRunner's arm
 * has no Wand to lose since tile-weapon-effect; the verdict still decides which rows D* may walk.) Runs over the
 * finished rows (after every charge pass and the hand rulings, the trap-pull rows included), before the derived-rule
 * table. `playthroughChaserPinch` records each priced row.
 */
export const playthroughChaserPinch = [];
const ruleKey = (r) => JSON.stringify(r);
// An Or carries the arm when its disjuncts include every disjunct of the arm (the arm itself, or a flattened Or(Suit, arm)).
const carriesArm = (r, armKeys) => r?.rule === 'Or' && armKeys.every((k) => (r.children ?? []).some((c) => ruleKey(c) === k));
function narrowArm(rule, armKeys, dropKeys) {
    if (!rule || typeof rule !== 'object' || !Array.isArray(rule.children)) return rule;
    if (carriesArm(rule, armKeys)) {
        const children = rule.children.filter((c) => !dropKeys.has(ruleKey(c)));
        return children.length === 1 ? children[0] : { ...rule, children };
    }
    const children = rule.children.map((c) => narrowArm(c, armKeys, dropKeys));
    return children.every((c, k) => c === rule.children[k]) ? rule : { ...rule, children };
}
const containsArm = (rule, armKeys) => !!rule && typeof rule === 'object'
    && (carriesArm(rule, armKeys) || (rule.children ?? []).some((c) => containsArm(c, armKeys)));
function applyChaserPinch(atlas, regionId, level, analysis) {
    const guards = playthroughChaserGuards.get(level.level)?.guards ?? [];
    if (guards.length === 0) return;
    // The arm is the one K STAMPED for the level's guards (tile-weapon-effect narrows it per class), so a row is matched on
    // what it carries. A level whose guards hold different arms has no single key: refused, never guessed.
    const stamped = [...new Map(guards.map((g) => [JSON.stringify(g.arm), g.arm])).values()];
    if (stamped.length !== 1) throw new Error(`chaser pinch: L${level.level}'s guards hold ${stamped.length} different arms`);
    const arm = analyzerOptions.resolveCondition(stamped[0]);
    if (arm?.rule !== 'Or') throw new Error(`chaser pinch: K's arm resolved to ${ruleKey(arm)}, not an Or`);
    const armKeys = arm.children.map(ruleKey);
    const narrow = analyzerOptions.resolveCondition(KG.pinchArmOf(stamped[0]));
    const kept = new Set((narrow.rule === 'Or' ? narrow.children : [narrow]).map(ruleKey));
    const dropKeys = new Set(armKeys.filter((k) => !kept.has(k)));
    const region = atlas.regions.find((r) => r.region_id === regionId);
    const grid = gridFor(level);
    const tileTypes = HP.tileTypesOf(level, grid.width);
    const ox = grid.origin?.x ?? 0, oy = grid.origin?.y ?? 0;
    const standable = (x, y) => {
        const i = (y - oy) * grid.width + (x - ox);
        return !KG.STAND_UNSAFE_TILES.includes(tileTypes.get(i)) && grid.cells[i]?.kind !== undefined;
    };
    const bodies = guards.map((g) => g.body);
    const memo = new Map();
    const reachOf = ([x, y]) => {
        const k = `${x},${y}`;
        if (!memo.has(k)) memo.set(k, chaserStandReach(level.level, x, y, bodies));
        return memo.get(k);
    };
    const tilesOf = (id) => analysis.components.find((c) => c.id === id)?.tiles ?? [];
    // tile-k-dstar-flag: OFF (the default), nothing below the pinch term runs, so no D* walk.
    const dstarOn = ruleKDStarOn();
    const theta = dstarOn ? KG.dstarThetaFor([...new Set(guards.map((g) => g.body.split('@')[0]))]) : null;
    const clocks = dstarOn ? KG.dstarClocksFor(level.entities ?? [], GENERATED_BOOT_TIME) : null;
    for (const e of region?.subgraph?.internal_exits ?? []) {
        if (!containsArm(e.access_rule, armKeys)) continue;
        const cr = analysis.crossings.find((c) => (c.from === e.from && c.to === e.to) || (c.from === e.to && c.to === e.from));
        const lane = KG.laneOf(cr?.tiles ?? [], [...tilesOf(e.from), ...tilesOf(e.to)], standable);
        const { pinch, reach } = KG.pinchOfLane(lane, reachOf);
        playthroughChaserPinch.push({ region: regionId, pair: `${e.from}->${e.to}`, pinch, lane: lane.length,
            reach: reach.map((r) => `${r.body}@${r.at.join(',')}t${r.tick}`) });
        if (pinch) { e.access_rule = narrowArm(e.access_rule, armKeys, dropKeys); continue; }
        if (!dstarOn) continue;
        // tile-k-dstar-loosen: NotC2 here; the no-weapon term D* ≥ θ drops the arm.
        const d = chaserDStarOfRow({ region, e, analysis, grid, level, theta, clocks, armKeys });
        playthroughChaserDStar.push({ region: regionId, pair: `${e.from}->${e.to}`, bidirectional: e.bidirectional !== false,
            theta, clocks: clocks.length, ...d });
        if (d.loosen) e.access_rule = dropArmTerm(e.access_rule, armKeys);
    }
}
/**
 * ⛓⛓ tile-k-dstar-loosen — K's NO-WEAPON TERM (`seedlingChaserPursuitGuard.js` § D*; ⚖ the maintainer 2026-12-06 "License 19-row
 * build", 2026-12-07 "A: clock-robust, 18 rows"): on a K row that is NOT a pinch (NotC2), the arm is dropped when
 * D* ≥ θ (`KG.dstarThetaFor`: the level's guards' max-axis contact gap + one tile; 25 px for LavaRunners).
 * D* = the MINIMUM over the level's clock phases (`KG.dstarClocksFor`: one phase without a scheduled hazard in the room, a
 * full LavaChain period with one) of: per direction, the BEST arrival's naked walk (`chaserNakedWalk`: no item but the Dark
 * Suit where the row's rule asks for it) scored by the closest any live chaser comes before arrival (0 on a hit from any
 * source, a model refusal or no arrival), and the WORSE of the row's directions. The lane is the first BFS path over the
 * cells a holder of the arm (and the suit, when asked) may enter; the arrivals are the source's landings, its location tiles
 * and EVERY tile of it beside ANY way of another crossing (`KG.crossingTilesAllWays`), so neither the analyzer's way order
 * nor a choice of representative tile can move a verdict. Computed here, at build time; no runtime term.
 * `dstar` is exact at the base phase; the other phases are walked only to decide the threshold (a row that fails at the base
 * phase is not swept; a phase passes as soon as one arrival per direction reaches θ). `failPhase` names the first phase that
 * failed. `playthroughChaserDStar` records every NotC2 row. A row that still asks for the Dark Suit is never loosened
 * (`KG.dstarMayLoosen`; recorded `suitKept`, its `dstar` at the base phase only).
 */
export const playthroughChaserDStar = [];
function dropArmTerm(rule, armKeys) {
    if (!rule || typeof rule !== 'object') return rule;
    if (carriesArm(rule, armKeys)) return { rule: 'True_' };
    if (!Array.isArray(rule.children)) return rule;
    const ch = rule.children.map((c) => dropArmTerm(c, armKeys));
    if (rule.rule === 'And') {
        const kept = ch.filter((c) => c.rule !== 'True_');
        return kept.length === 0 ? { rule: 'True_' } : kept.length === 1 ? kept[0] : { ...rule, children: kept };
    }
    if (rule.rule === 'Or' && ch.some((c) => c.rule === 'True_')) return { rule: 'True_' };
    return ch.every((c, k) => c === rule.children[k]) ? rule : { ...rule, children: ch };
}
// The suit's item, as the analyzer resolves its flag (a `Has` on it, whatever its count spelling).
const suitItem = analyzerOptions.resolveCondition({ flag: KG.DSTAR_SUIT_FLAG })?.args?.item_name;
if (!suitItem) throw new Error(`chaser D*: ${KG.DSTAR_SUIT_FLAG} does not resolve to a Has`);
const holdsItem = (rule, item) => !!rule && typeof rule === 'object'
    && ((rule.rule === 'Has' && rule.args?.item_name === item) || (rule.children ?? []).some((c) => holdsItem(c, item)));
/** The rows' arrivals per direction (`[[from, to, [{boot, why, path}…]]…]`) — the geometry half of D*. */
export function chaserDStarArrivals({ region, e, analysis, grid, suit }) {
    const armFlags = Object.fromEntries(KG.DSTAR_LANE_FLAGS.map((f) => [f, true]));
    const ok = KG.walkableCells(grid, { ...armFlags, ...(suit ? { [KG.DSTAR_SUIT_FLAG]: true } : {}) });
    const comp = (id) => analysis.components.find((c) => c.id === id)?.tiles ?? [];
    const sameRow = (c) => (c.from === e.from && c.to === e.to) || (c.from === e.to && c.to === e.from);
    const dirOf = (from, to) => {
        const src = comp(from);
        const srcKeys = new Set(src.map(([x, y]) => `${x},${y}`));
        const entries = [];
        for (const x of region.exits ?? []) if (/^in_/.test(x.exit_id) && x.sub_region === from && x.entrance_tile) entries.push({ why: `landing ${x.exit_id}`, c: x.entrance_tile.join(',') });
        for (const l of region.locations ?? []) if (l.sub_region === from && l.tile) entries.push({ why: `location ${l.name}`, c: l.tile.join(',') });
        for (const o of analysis.crossings) {
            if (sameRow(o) || !(o.from === from || o.to === from)) continue;
            const other = o.from === from ? o.to : o.from;
            const tiles = KG.crossingTilesAllWays(o);
            const own = new Set(tiles.map(([u, v]) => `${u},${v}`));
            for (const [x, y] of tiles) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const k = `${x + dx},${y + dy}`;
                if (srcKeys.has(k) && !own.has(k)) entries.push({ why: `from ${other}`, c: k });
            }
        }
        const dst = comp(to).map(([x, y]) => `${x},${y}`);
        const arrivals = KG.nakedArrivals({ src, entries, ok, to }).map(([b, why]) => ({ boot: b, why, path: KG.lanePath(ok, b, dst) }))
            .sort((p, q) => (p.boot < q.boot ? -1 : p.boot > q.boot ? 1 : 0));
        return [from, to, dst, arrivals];
    };
    return (e.bidirectional !== false ? [[e.from, e.to], [e.to, e.from]] : [[e.from, e.to]]).map(([a, b]) => dirOf(a, b));
}
function chaserDStarOfRow({ region, e, analysis, grid, level, theta, clocks, armKeys }) {
    // The walk holds what the row still asks for once the arm is dropped: And(Dark Suit, ARM) walks with the suit;
    // Or(Dark Suit, ARM) (the suit an ALTERNATIVE to the arm) walks naked, since dropping the arm frees it entirely.
    const suit = holdsItem(dropArmTerm(e.access_rule, armKeys), suitItem);
    const dirs = chaserDStarArrivals({ region, e, analysis, grid, suit });
    const score = (a, dst, time) => (a.path ? KG.nakedWalkScore(chaserNakedWalk(level.level, a.boot, a.path, dst, { suit, time })) : 0);
    const [base, ...rest] = clocks;
    const baseScores = dirs.map(([, , dst, arrivals]) => arrivals.map((a) => score(a, dst, base)));
    const dstar = KG.dStarOf(baseScores.map((ss) => ss.map((minD) => ({ tEnd: 0, minD }))));
    const out = { suit, dstar: Number.isFinite(dstar) ? dstar : null,
        dirs: dirs.map(([a, b, , arrivals], k) => ({ dir: `${a}->${b}`, walks: arrivals.map((x, j) => ({ boot: x.boot, why: x.why, score: baseScores[k][j] })) })) };
    // tile-base-walls: a suit row keeps its arm whatever its walk scored, so its other phases are not walked.
    if (!KG.dstarMayLoosen({ suit })) return { ...out, loosen: false, failPhase: null, suitKept: true };
    if (!(dstar >= theta)) return { ...out, loosen: false, failPhase: base };
    for (const time of rest) {
        for (const [k, [, , dst, arrivals]] of dirs.entries()) {
            const order = arrivals.map((a, j) => [a, baseScores[k][j]]).sort((p, q) => q[1] - p[1]).map(([a]) => a);
            if (!order.some((a) => score(a, dst, time) >= theta)) return { ...out, loosen: false, failPhase: time };
        }
    }
    return { ...out, loosen: true, failPhase: null };
}
/**
 * tile-k-dstar-loosen — one NAKED walk on the production run (`createRunForStaging`: the chaser port `chasers.chaserStep`,
 * `Bob.as:55-76`, `LavaRunner.as:17-18,84-93`; the staging is `chaserStandReach`'s at boot clock `time`, plus the Dark Suit
 * when asked): the player boots on `boot` and drives to each `path` cell's centre in turn (at most `KG.NAKED_WALK.perCell`
 * ticks a cell, `maxTicks` in all). `minD`: the closest any live chaser's centre comes to the player's before arrival;
 * `hits`/`firstHit`: a player hit of any source before arrival; `tEnd`: the tick the player's centre enters a `dst` tile;
 * `refused`: the model threw.
 * tile-k-dstar-flag, two changes from the branch's walker, neither moving a score (`KG.nakedWalkScore`: 0 on any hit, else
 * `minD`): (1) the walk STOPS AT ITS FIRST HIT, since the score is 0 from there (a hit walk's `tEnd`/`minD` past that tick
 * are no longer measured); (2) ONE run, damage on, not a second `noDamage` run for `tEnd`: with no hit the two runs are the
 * same run (measured: equal `tEnd` on all 2,543 no-hit walks of the delivered set), and with a hit `tEnd` scores nothing.
 * Measured on the delivered set: the same atlas and the same `playthroughChaserDStar` records, ~20 s less per build.
 */
let dstarWalkSource = null;
export function chaserNakedWalk(levelNo, boot, path, dst, { suit = false, time = GENERATED_BOOT_TIME } = {}) {
    dstarWalkSource ??= levelSourceFromAtlas(MAP);
    const items = { ...STAND_ITEMS, ...(suit ? { [KG.DSTAR_SUIT_FLAG]: true } : {}) };
    const [bx, by] = boot.split(',').map(Number);
    const dstSet = new Set(dst);
    const W = KG.NAKED_WALK;
    const T16 = HP.T;
    const staging = bootStaging({ boot: { level: levelNo, x: bx * T16, y: by * T16 }, items, pins: [...PIN_NAMES], time });
    staging.rng = { ...staging.rng, seed: 1, split: true };
    staging.noDamage = false;
    const run = createRunForStaging(staging, dstarWalkSource);
    let t = 0; let tEnd = null; let refused = null; let minD = Infinity; let hits = 0; let nHit = 0; let firstHit = null;
    const step = (k) => {
        run.advance(new Set(k)); t += 1;
        const hs = run.playerHits ?? [];
        for (const h of hs.slice(nHit)) {
            if (tEnd === null) { hits += 1; firstHit ??= `${h.source}:${h.id ?? ''}@t${t - 1}`; }
        }
        nHit = hs.length;
        for (const c of run.entities('chasers') ?? []) {
            if (!c.destroy && !c.dying && tEnd === null) minD = Math.min(minD, Math.hypot(c.x - run.state.x, c.y - run.state.y));
        }
        if (run.level === levelNo && dstSet.has(`${Math.floor(run.state.x / T16)},${Math.floor(run.state.y / T16)}`)) tEnd ??= t;
    };
    try {
        for (const c of path.slice(1)) {
            const [tx, ty] = c.split(',').map((v) => +v * T16 + T16 / 2);
            for (let i = 0; i < W.perCell && tEnd === null && t < W.maxTicks; i += 1) {
                const dx = tx - run.state.x; const dy = ty - run.state.y;
                if (Math.abs(dx) <= W.tol && Math.abs(dy) <= W.tol) break;
                const k = [];
                if (Math.abs(dx) > W.tol) k.push(dx > 0 ? 'right' : 'left');
                if (Math.abs(dy) > W.tol) k.push(dy > 0 ? 'down' : 'up');
                step(k);
                if (run.level !== levelNo || hits > 0) break;
            }
            if (tEnd !== null || run.level !== levelNo || hits > 0) break;
        }
    } catch (err) { refused = String(err.message).slice(0, 120); }
    return { tEnd, minD: Number.isFinite(minD) ? +minD.toFixed(1) : Infinity, hits, firstHit, refused };
}
/**
 * tile-k-arm-prime — the STAND behind ARM's pinch term: the player boots on cell `i` holding no item (so no arm and no
 * suit) and holds still on the production run (`createRunForStaging`: the chaser port `chasers.chaserStep`, `Bob.as:55-76`,
 * `LavaRunner.as:17-18,84-93`) for `KG.PINCH_WINDOW` ticks. Returns the FIRST guard body (`guardBodies`, `tag@x,y`) whose
 * hit lands, and its tick, or null (no guard hit, a drown, a level exit, a refusal). Another hazard's hit is ignored and the
 * stand goes on. The boot point is the tile's top-left pixel, as the witness classifier booted it.
 */
let chaserStandSource = null;
const { PIN_NAMES } = await imp('frontend/modules/seedlingDemo/tapeFormat.js');
const STAND_ITEMS = Object.freeze(Object.fromEntries(AXE.ITEM_FLAGS.map((f) => [f, false])));
function chaserStandReach(levelNo, x, y, guardBodies) {
    chaserStandSource ??= levelSourceFromAtlas(MAP);
    const staging = bootStaging({ boot: { level: levelNo, x: x * 16, y: y * 16 }, items: STAND_ITEMS, pins: [...PIN_NAMES] });
    staging.rng = { ...staging.rng, seed: 1, split: true };
    const run = createRunForStaging(staging, chaserStandSource);
    const where = guardBodies.map((b) => [b, b.split('@')[1]]);
    let seen = 0;
    for (let t = 0; t <= KG.PINCH_WINDOW; t += 1) {
        try { run.advance(new Set()); } catch { return null; }
        if (run.level !== levelNo) return null;
        for (; seen < run.playerHits.length; seen += 1) {
            const h = run.playerHits[seen];
            const hit = where.find(([, at]) => String(h.id ?? '').includes(at));
            if (hit) return { body: hit[0], tick: t };
        }
        const d = run.state.drown;
        if (d && (d.timer > 0 || d.drowning)) return null;
    }
    return null;
}
/**
 * ⛓⛓ rules-lavatrap-neck — RULE T (`seedlingTrapTongueGuard.js` holds the rule, its terms and its citations; ⚖ the maintainer
 * 2026-11-17 "T wired + K measured, 2 parallel"): every cell in a killing trap's clear-line reach is a GATED cell costing
 * `Or(Dark Suit, <the arms that kill it from outside its reach>)`, the kill-lock shape, so the analyzer prices a route that
 * cannot avoid the reach and leaves one that can. Stamped last, over the finished grid (the encounter locks included), so a
 * gate already on a cell is ANDed, never replaced. The arms are derived per level from the room's own geometry (the 1 px
 * flood of the player through the room's solids, from its landings, avoiding every live reach), memoized per level.
 * Read off the patched map's traps, the class constants and the grid; no level literal.
 */
export const playthroughTrapTongues = new Map();
/**
 * ⛓⛓ rules-lavatrap-pull-line — ONE LavaTrap disc per level (⚖ the maintainer 2026-11-20 "Fix pull disc, then K"): `OV.lavaTrapPulls`
 * cut by the game's launch line (`LavaTrap.as:86-88` `!collideLine("Solid", trap, player)`), with this producer's analyzer
 * grid's `wall` cells standing for `"Solid"`: the tiles `Tile.as:24-27` types `"Solid"` and the scenery that sets `type =
 * "Solid"` (trees, rocks, statues, …) are the grid's walls; a pit, lava or water tile is `"Tile"` and never cuts (the tongue
 * crosses it: L108's ferry). A gated solid (a lock, a breakable rock, a chain) is not a wall: the disc is the cleared
 * state's, the state in which a player stands beside it. The walls are the RAW grid's (`rawBaseGridFor`): no stamp (the
 * encounter locks, the off-grid solids, rule T) turns a cell into or out of `wall`, so every grid variant reads the same
 * walls. Rule T's reach (`stampTrapTongues`), its arms (`playthroughTrapKillArms`), the lifts (`applyLavaTrapPulls`) and the
 * maze's `pull` rows (`seedlingMazeProjectionDeps({lavaPulls})`) all read THIS disc: the tiles the tongue kills on are the
 * tiles it reels from. No level literal.
 */
const lavaTrapPullsMemo = new Map();
export function playthroughLavaTrapPulls(level) {
    if (lavaTrapPullsMemo.has(level.level)) return lavaTrapPullsMemo.get(level.level);
    const placed = (level.entities ?? []).some((e) => e.type === OV.LAVATRAP_PULL.tag);
    let solid = null;
    if (placed) {
        const g = rawBaseGridFor(level, { directionalLocks: DIRECTIONAL_LOCKS, arrivals: true });
        const ox = g.origin?.x ?? 0;
        const oy = g.origin?.y ?? 0;
        solid = (x, y) => g.cells[(y - oy) * g.width + (x - ox)]?.kind === 'wall';
    }
    const out = placed ? OV.lavaTrapPulls(level, TILE, { solid }) : [];
    lavaTrapPullsMemo.set(level.level, out);
    return out;
}
/** Every level's line-cut LavaTrap pulls (`playthroughLavaTrapPulls`), `level number -> pulls`, for the maze compile. */
export const playthroughLavaTrapPullMap = () => new Map(LEVELS.map((l) => [l.level, playthroughLavaTrapPulls(l)]).filter(([, p]) => p.length > 0));
const trapKillArmsMemo = new Map();
export function playthroughTrapKillArms(level, grid = null) {
    if (trapKillArmsMemo.has(level.level)) return trapKillArmsMemo.get(level.level);
    const pulls = playthroughLavaTrapPulls(level).map((p) => ({ ...p, tag: OV.LAVATRAP_PULL.tag }));
    if (!pulls.some((p) => TT.tongueKills(p.tag))) {
        trapKillArmsMemo.set(level.level, []);
        return [];
    }
    const g = grid ?? stampEncounterLocks(level, rawBaseGridFor(level, { directionalLocks: DIRECTIONAL_LOCKS, arrivals: true }));
    const ox = g.origin?.x ?? 0;
    const oy = g.origin?.y ?? 0;
    const tilesOf = (e) => SEM.entityClaims(e, playthroughEntitySemantics(e, level) ?? SEM.entitySemantics(e), { pixelMaskFootprints: true })
        .map((c) => c.tile);
    // The world WITHOUT every entity that claims a cell the grid calls `gated` (the L99 sided kill-lock's permissive
    // world): the grid prices those (`enterable` asks the arm's items), and what stays solid is what no item removes.
    const world = buildLevelWorld({
        ...level,
        entities: (level.entities ?? []).filter((e) => !((playthroughEntitySemantics(e, level) ?? SEM.entitySemantics(e)) && tilesOf(e)
            .some(([x, y]) => g.cells[(y - oy) * g.width + (x - ox)]?.kind === 'gated'))),
    });
    const room = TT.tongueRoomOf({
        level, grid: g, world, pulls, seeds: arrivalTilesFor(level.level),
        resolveCondition: (c) => analyzerOptions.resolveCondition(c),
    });
    const out = TT.trapKillArms(room);
    trapKillArmsMemo.set(level.level, out);
    return out;
}
function stampTrapTongues(level, grid) {
    const pulls = playthroughLavaTrapPulls(level).map((p) => ({ ...p, tag: OV.LAVATRAP_PULL.tag }));
    if (pulls.length === 0) return grid;
    const toIndex = ([x, y]) => (y - (grid.origin?.y ?? 0)) * grid.width + (x - (grid.origin?.x ?? 0));
    // Never charged: an arrival landing and a door (the trap's own tile is left out by `trapTongueCells`).
    const exempt = new Set([
        ...arrivalTilesFor(level.level).map(toIndex),
        ...[...doorTilesOf(level)].map((k) => toIndex(k.split(',').map(Number))),
    ]);
    const killArms = new Map(playthroughTrapKillArms(level, grid).map((r) => [r.id, r.arms]));
    // The seal test's anchors: the derived region's exits and locations (the atlas the analyzer prices, as `entryGateOf`
    // reads it) and the landings. A cell is passable WITHOUT the Dark Suit when every condition it holds is satisfied by
    // every item but the suit. ⛓ tile-t-every-trap (⚖ the maintainer 2026-12-05 "Build: gate every trap"): the seal test is a
    // DIAGNOSTIC (`sealed`, recorded in `playthroughTrapTongues`); every live disc is stamped whatever it says, so L80 and
    // L108 are gated too (witness: cloud-report-rules-k-wand-rows-witness, § L80 r8c4 → r9c5).
    derivedRegionsByLevel ??= derivedRegions();
    const region = derivedRegionsByLevel.get(level.level);
    const anchors = [
        ...(region?.exits ?? []).map((e) => e.entrance_tile), ...(region?.locations ?? []).map((l) => l.tile), ...arrivalTilesFor(level.level),
    ].filter(Boolean).map(toIndex);
    const suit = new Set(Object.keys(TT.inventoryOf(analyzerOptions.resolveCondition(OV.LAVATRAP_PULL.condition))));
    const allButSuit = new Proxy({}, { get: (_, item) => (suit.has(item) ? 0 : Infinity) });
    const passable = (i) => {
        const cell = grid.cells[i];
        if (!cell || HP.BLOCKING.has(cell.kind)) return false;
        const conds = [...(cell.conditions ?? []), ...Object.values(cell.dirs ?? {}).flatMap((g) => (Array.isArray(g) ? g : g ? [g] : []))];
        return conds.every((c) => TT.satisfies(analyzerOptions.resolveCondition(c), allButSuit));
    };
    const out = TT.stampTrapTongues({ grid, exempt, pulls, killArms, anchors, passable });
    playthroughTrapTongues.set(level.level, { traps: out.traps, sealed: out.sealed });
    return out.grid;
}
const rawBaseGridFor = (level, { directionalLocks, arrivals }) => {
    const build = (extra) => SEM.buildSeedlingRegionGrid(
        { x: 0, y: 0, w: level.width, h: level.height }, level,
        {
            entityOverride,
            tileOverride: OV.overlayTileSemantics,
            pixelMaskFootprints: true,
            ...(directionalLocks ? { directionalLocks, ...(arrivals ? { arrivalTiles: arrivalTilesFor(level.level) } : {}) } : {}),
            ...extra,
        },
    );
    const base = build({});
    if (!ROPES.some((r) => r.level === level.level && !r.verdict.refuse)) return stampNoHitGates(level, stampOffGridGatedSolids(level, base));
    const cellCharges = ropeChargesFor(level, base);
    return stampNoHitGates(level, stampOffGridGatedSolids(level, cellCharges.length ? build({ cellCharges }) : base));
};
/**
 * ⛓⛓ RULES no-hit-directional — one level's directional no-hit gates (⚖ the user 2026-11-11, a per-room table FOR NOW,
 * to be re-examined: `seedlingNoHitDirectionalGates.js`), checked against the level's own flyer bands and the witness
 * plans, and stamped on its grid as `dirs` gates. `doorOf` hands the reader each door's tile and the tile its landing
 * stands on (the far room's link back), so a witness is checked to cross the band the way the gate says.
 */
const noHitGatesMemo = new Map();
export function playthroughNoHitGatesFor(level, { table = NO_HIT_GATES, plans = NO_HIT_PLANS } = {}) {
    const memo = table === NO_HIT_GATES && plans === NO_HIT_PLANS;
    if (memo && noHitGatesMemo.has(level.level)) return noHitGatesMemo.get(level.level);
    let gates = [];
    if ((table.gates ?? []).some((g) => g.level === level.level)) {
        const tileOf = (x, y) => [Math.floor(Number(x) / TILE), Math.floor(Number(y) / TILE)];
        const doorOf = (levelNo, to) => {
            const door = (levelOf(levelNo)?.entities ?? []).find((e) => LINK_TAGS.includes(e.type) && Number(e.attrs?.to) === to);
            const back = (levelOf(to)?.entities ?? []).find((e) => LINK_TAGS.includes(e.type) && Number(e.attrs?.to) === levelNo);
            return door && back ? { door: tileOf(door.x, door.y), landing: tileOf(back.attrs.playerx, back.attrs.playery) } : null;
        };
        gates = noHitDirectionalGatesFor(table, plans, level, wallFlyerBands(level, buildLevelWorld(level)), doorOf);
    }
    if (memo) noHitGatesMemo.set(level.level, gates);
    return gates;
}
/** ⛓⛓ RULES no-hit-directional — every gate of the committed table, read (so a row of a level the set lacks is refused). */
export function playthroughNoHitGates(options = {}) {
    const table = options.table ?? NO_HIT_GATES;
    for (const g of table.gates ?? []) if (!levelOf(g.level)) throw new Error(`no-hit directional gates: the set holds no level ${g.level}`);
    return LEVELS.flatMap((level) => playthroughNoHitGatesFor(level, options));
}
const stampNoHitGates = (level, grid) => stampNoHitDirectionalGates(grid, playthroughNoHitGatesFor(level), doorTilesOf(level));

/**
 * ⛓⛓ RULES rocklock-pocket — **AN ENCOUNTER LOCK ONE SIDE CANNOT CLEAR, AS A LATCH FROM THAT SIDE.** The geometry and
 * the why are `seedlingObstacleEvents.encounterLockSides`; this answers its atlas-side questions for one kill-lock
 * room (`KILL_LOCKS`, `OV.killLockRoomRuling`):
 *   - the room's shut kill-locks and their tiles (`SEM.entityClaims`, as the grid lays them);
 *   - passability: the grid's own cells, any kind but `wall`/`sink` (permissive);
 *   - the bodies: the ruling's counted bodies that do not die on their own, each at its CENTRE (`ENEMY_CLASSES[tag].ctor`,
 *     the constructor's offset) with its `runRange` when it runs at the player (`aggro.kind` a chase), and an across-the-cut
 *     reach = the farther of the two arms that pass a `Solid`: the Ghost Sword's slash rect (`SLASH_SPRITES.ghostsword`, the
 *     larger of its two scales: `Player.as:917` skips the line test for it) and the Spear's thrust rect (`presses.spearRect`,
 *     `SPEAR_LENGTH` x `SPEAR_THICK` off `spearOrigin`: `Player.as:966-985` never line-tests it), plus the body's own half
 *     hitbox.
 * A lock FIRES when one side `clears` and another `cannot`: each step into it from a `cannot` side is walled, and the
 * cell is a latch when its tag records the opening (`tset == -1`, `tag >= 0`). Not fired, by name: a lock whose tag a
 * cross-level ButtonRoom also clears (`CROSS_LEVEL_OPENERS`: that button opens it from either side, its own event), and
 * a room no side clears (the analyzer would drop every way through).
 *
 * ⛓ RULES l60-l71-killlock — **AN `across` SIDE PAYS THE ARMS THAT PASS A SOLID** (`row.through`; the game witness is
 * `probe-seedling-killlock-arms.mjs`, the why `encounterLockSides`). Those arms are read off the bodies' own kill arms
 * (`KILL_LOCKS` `items`): the Spear's thrust under `hasSpear`, and the slash under `hasSword` only as the Ghost Sword
 * (`hasGhostSword`). A body neither hurts is never reached across (`through: false`). Each step into the lock from an
 * `across` side then costs:
 *   - where another side `clears` and the tag records the opening: `Or(<the lock's event>, <the arms>)`, the cell a
 *     latch from that side (`latchLocksOf` hands the analyzer both halves);
 *   - else the arms alone, as an `enter` gate (no side mints an event the side could wait for).
 * A cross-level lock is left alone, as before.
 *
 * ⛓⛓ RULES l99-sided-killlock — **A SIDE IS WHERE THE PLAYER CAN STAND, AND A CHASER WAKES ON A CENTRE.** (⚖ the maintainer
 * 2026-11-15, "Rule + ER regen slice (Recommended)"; the game witness `rules-l99-l6-witness`.) The tile flood above walks
 * every cell but wall and sink, so a tile a pixel mask covers in part (a `CliffSide`, `Scenery/CliffSide.as:33`) joins
 * what the player's own box cannot: L99's west plateau (the L100 landing) and its lower floor were ONE side, and the room
 * was priced `clears` from both. Each side is now refined by the model's 1 px flood of the player's box
 * (`seedlingModelOracles.modelFloodPoints`), kept inside the side's tiles and run over the level WITHOUT its gated
 * entities (the tile flood's permissive direction, kept), and a body's distance is measured from those reachable
 * CENTRES (`Bob.as:58`: a chaser measures `runRange` to the player's position). From L99's pocket the nearest centres
 * to its three lavarunners are 74, 82.6 and 98.5 px (the witness's own flood: the same three numbers), so two never
 * wake (`runRange` 80, `Bob.as:21,59`), the pocket `cannot`, and the lock is a latch from it: the crossing needs
 * `L99 flag 0`, earned on the lower floor. Every other kill-lock's sides, verdicts and across/beyond lists read the same
 * (the census, before and after, in the slice's report). The maze reads the same rows (`playthroughEncounterLockOpeners`).
 */
const THROUGH_SOLID_ARMS = Object.freeze({ hasSpear: 'hasSpear', hasSword: 'hasGhostSword' });
const ENCOUNTER_CHASE_KINDS = new Set(['chase', 'chase-through-walls', 'teleport-hop']);
const ghostReach = (() => {
    const g = SLASH_SPRITES.ghostsword;
    // `combatVerbs.slashRect`: the ghost rect is w along the swing and 2w across it.
    const slash = Math.max(...[SLASH_SCALE_NORMAL, SLASH_SCALE_DASH].map((sc) => Math.hypot(g.w * sc.x, (g.w * 2 * sc.y) / 2)));
    // `presses.spearRect` off the player's centre, every facing: the farthest corner of the thrust rect.
    const spear = Math.max(...[0, 1, 2, 3].map((d) => {
        const r = spearRect(0, 0, d);
        return Math.max(...[[r.x, r.y], [r.right, r.y], [r.x, r.bottom], [r.right, r.bottom]]
            .map(([x, y]) => Math.hypot(x, y)));
    }));
    return Math.max(slash, spear);
})();
const encounterMemo = new Map();
export function encounterLocksOf(level, grid = null) {
    if (encounterMemo.has(level.level)) return encounterMemo.get(level.level);
    const room = KILL_LOCKS.get(level.level);
    if (!room) {
        encounterMemo.set(level.level, []);
        return [];
    }
    const g = grid ?? rawBaseGridFor(level, { directionalLocks: DIRECTIONAL_LOCKS, arrivals: true });
    const ox = g.origin?.x ?? 0;
    const oy = g.origin?.y ?? 0;
    const lockEntities = (level.entities ?? []).filter((e) => room.locks.includes(`${e.type}@${e.x},${e.y}`));
    const tilesOf = (e) => SEM.entityClaims(e, playthroughEntitySemantics(e, level) ?? SEM.entitySemantics(e), { pixelMaskFootprints: true })
        .map((c) => c.tile);
    const closed = new Set(lockEntities.flatMap((e) => tilesOf(e).map(([x, y]) => `${x},${y}`)));
    const bodies = room.bodies.filter((b) => !b.free).map((b) => {
        const [tag, xy] = b.at.split('@');
        const [x, y] = xy.split(',').map(Number);
        const row = ENEMY_CLASSES[tag];
        if (!row?.ctor || !row.hitbox) throw new Error(`encounter locks: L${level.level} ${b.at} has no ENEMY_CLASSES ctor/hitbox row`);
        const { kind, range } = row.aggro ?? {};
        const arms = Object.entries(THROUGH_SOLID_ARMS).filter(([item]) => b.items.includes(item)).map(([, flag]) => flag).sort();
        return {
            at: b.at,
            centre: [x + row.ctor.dx, y + row.ctor.dy],
            runRange: ENCOUNTER_CHASE_KINDS.has(kind) && typeof range === 'number' ? range : null,
            reach: ghostReach + Math.hypot(row.hitbox.w, row.hitbox.h) / 2,
            through: arms.length > 0,
            arms,
        };
    });
    const armsOf = new Map(bodies.map((b) => [b.at, b.arms]));
    // ⛓⛓ RULES l99-sided-killlock — THE PIXEL FLOOD IS AS PERMISSIVE AS THE TILE FLOOD. The tile flood walks gated
    // material (a rock an item breaks, a lock a key opens): "a side clears MORE rooms, the old rule's direction". So the
    // model is asked over the level WITHOUT every entity that claims a cell the grid itself calls `gated` (the room's
    // shut kill-locks among them: their tiles are never entered, `closed`). What stays solid is what no item removes:
    // the tiles, the pixel masks (a CliffSide, `Scenery/CliffSide.as:33`; a Building) and every ungated entity. Read off
    // the grid, never a class list. Without it, L53's jellyfish room is cut at `breakablerock@128,160`.
    let permissiveMemo = null;
    const permissive = () => (permissiveMemo ??= {
        ...level,
        entities: (level.entities ?? []).filter((e) => !((playthroughEntitySemantics(e, level) ?? SEM.entitySemantics(e)) && tilesOf(e)
            .some(([x, y]) => g.cells[(y - oy) * g.width + (x - ox)]?.kind === 'gated'))),
    });
    const out = lockEntities.map((e) => {
        const tag = Number(e.attrs?.tag);
        const lock = { level: level.level, tag, cls: e.type, x: e.x, y: e.y };
        lock.name = obstacleEventName(lock);
        const sides = encounterLockSides({
            width: g.width, height: g.height, tile: TILE,
            passable: (x, y) => !['wall', 'sink'].includes(g.cells[(y - oy) * g.width + (x - ox)]?.kind ?? 'wall'),
            lockTiles: tilesOf(e), closed, bodies,
            // ⛓⛓ RULES l99-sided-killlock: a side is what the player's own box reaches with the lock shut (the model's
            // 1 px flood, inside the side's tiles), and a chaser wakes on a reachable CENTRE within its runRange.
            reachable: (start, tiles) => modelFloodPoints(permissive(), [start], (x, y) => tiles.has(`${x},${y}`)),
        });
        const crossLevel = CROSS_LEVEL_OPENERS.has(`${level.level}:${e.attrs?.tag}`);
        const clears = sides.some((s) => s.verdict === 'clears');
        const cannot = sides.filter((s) => s.verdict === 'cannot');
        const across = sides.filter((s) => s.verdict === 'across');
        const fires = !crossLevel && clears && cannot.length > 0;
        const records = Number(e.attrs?.tset) === -1 && Number.isInteger(tag) && tag >= 0;
        // The across-the-cut arms: per body reached across, any of its arms; every such body (a conjunction, deduped).
        const disjunctions = [...new Set(across.flatMap((s) => s.across).map((at) => armsOf.get(at).join('|')))].sort();
        const through = crossLevel || across.length === 0 ? null : {
            flags: disjunctions.map((d) => d.split('|')),
            // With a side that clears and a tag that records it, the side may also wait for the event.
            event: clears && records,
        };
        if (through?.event && fires) {
            throw new Error(`encounter locks: ${lock.name} has a \`cannot\` side and an \`across\` side: one latch cell prices one way in`);
        }
        const why = crossLevel ? 'a cross-level ButtonRoom also clears its tag'
            : fires || through ? null
                : !clears ? 'no side clears the room' : 'every side clears the room';
        return {
            ...lock, at: `${e.type}@${e.x},${e.y}`, sides, fires, through, why,
            latch: (fires || !!through?.event) && records,
            tiles: tilesOf(e),
        };
    });
    encounterMemo.set(level.level, out);
    return out;
}
/**
 * An `across` lock's arms as a grid condition: every disjunction of `through.flags`. An arm whose items already hold
 * another arm of the same disjunction is dropped (the Ghost Sword is fused FROM the Spear: holding it is holding the
 * Spear's item, so naming it adds no inventory), which is read off the resolver, never a flag list.
 */
const throughCondition = (through) => {
    const resolved = (flag) => JSON.stringify(analyzerOptions.resolveCondition({ flag }));
    const holds = (a, b) => {
        const rule = analyzerOptions.resolveCondition({ flag: a });
        return rule?.rule === 'And' && (rule.children ?? []).some((c) => JSON.stringify(c) === resolved(b));
    };
    const any = through.flags.map((d) => d.filter((a) => !d.some((b) => b !== a && holds(a, b))))
        .map((d) => (d.length === 1 ? { flag: d[0] } : { any: d.map((flag) => ({ flag })) }));
    return any.length === 1 ? any[0] : { all: any };
};
function stampEncounterLocks(level, grid) {
    const rows = encounterLocksOf(level).filter((r) => r.fires || r.through);
    if (rows.length === 0) return grid;
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const cells = grid.cells.slice();
    const stamp = (side, gate, latch) => {
        for (const { tile: [tx, ty], dir } of side.steps) {
            const i = (ty - oy) * grid.width + (tx - ox);
            const cell = cells[i];
            cells[i] = { ...cell, enter: { ...(cell.enter ?? {}), [dir]: gate }, ...(latch ? { latch: true } : {}) };
        }
    };
    for (const row of rows) {
        if (row.fires) for (const side of row.sides.filter((s) => s.verdict === 'cannot')) stamp(side, null, row.latch);
        if (!row.through) continue;
        // ⛓ RULES l60-l71-killlock: with the event to wait for, a latch (priced `Or(event, arms)` by `latchEvent`);
        // without one, the arms themselves.
        for (const side of row.sides.filter((s) => s.verdict === 'across')) {
            stamp(side, row.through.event ? null : throughCondition(row.through), row.through.event && row.latch);
        }
    }
    return { ...grid, cells };
}
/** ⛓ RULES rocklock-pocket — the census over every kill-lock room, for a reader that reports it. */
export const playthroughEncounterLocks = () => LEVELS.flatMap((level) => encounterLocksOf(level));
/**
 * ⛓ ENCOUNTER KILL ARMS (session tile-encounter-kill-arms) — **WHICH NEIGHBOUR OF A LATCHED ENCOUNTER LOCK OPENS IT, AND
 * WITH WHAT**, for a cell-level reader (the maze's level world). Per latched encounter lock of `level` (`encounterLocksOf`,
 * `latch`), keyed `"<class>@<x>,<y>"`: `opens_from` = `{<dir>: true | <AP rule>}`, `dir` the neighbour of the lock the
 * player stands on (the opposite of the census step INTO the lock), from the side grades of `encounterLockSides`:
 *   - `clears`: `true` — the side clears the room by the room's own rule (the cell's clearance);
 *   - `across`: the arms that pass a Solid (`throughCondition`, resolved): `Or(<the event>, <those arms>)` is also what the
 *     step INTO the lock from there costs (the rules' `latchEvent`);
 *   - `cannot`: no key — that side never clears the room, with any inventory.
 * Read off the census, never a level list. A lock of more than one tile is refused by name (a direction then names
 * several neighbours; none exists).
 */
const OPPOSITE_DIR = Object.freeze({ N: 'S', S: 'N', E: 'W', W: 'E' });
export function playthroughEncounterLockOpeners(levelNumber) {
    const level = LEVELS.find((l) => l.level === levelNumber);
    const out = new Map();
    for (const row of level ? encounterLocksOf(level).filter((r) => r.latch) : []) {
        if (row.tiles.length !== 1) throw new Error(`encounter locks: ${row.name} has ${row.tiles.length} tiles; opens_from names one neighbour per direction`);
        const opensFrom = {};
        for (const side of row.sides) {
            if (side.verdict === 'cannot') continue;
            let value = true;
            if (side.verdict === 'across') {
                value = analyzerOptions.resolveCondition(throughCondition(row.through));
                if (!value) throw new Error(`encounter locks: ${row.name}'s across-the-cut arms do not resolve to items`);
            }
            for (const { dir } of side.steps) opensFrom[OPPOSITE_DIR[dir]] = value;
        }
        out.set(row.at, opensFrom);
    }
    return out;
}

/**
 * ⛓ RULES l66-door — **AN ITEM-GATED SOLID THAT CLAIMS NO WHOLE TILE STILL COSTS THE DOOR UNDER IT.**
 *
 * `SEM.entitySealedTiles` claims a tile only when the hitbox covers it COMPLETELY, and that rounding is
 * right for the grid (a partly-covered tile is walkable; `planttorch@120,152` once sealed L62). But it
 * left one gated solid with NO tile at all: L66's `bosslock@72,64 {keyType 4}` (`Puzzlements/BossLock.as:29-36`,
 * 16x16 at 72..88 x 64..80, `normType "Solid"` :17) fills building8's doorway notch (`Building8Mask.png`
 * x 72-87, y 64-79), half a tile off the grid, so the grid never carried its key and `chargeSealedDoor`
 * never saw `out_teleporter_72_64` as sealed: the only door into Dungeon 6 shipped True_. The game refuses
 * it without the Yellow Key (`probe-seedling-l66-door.mjs`, CI 40221632410, 64/0).
 *
 * So such an entity contributes its condition to every tile its hitbox OVERLAPS — but only to a cell that
 * is already material the grid cannot walk on its own (`gated`, `sink`, `manual`: the kinds
 * `regionAtlasAnalyzer.sealedInOf` reads). An `open` cell is left alone: there the player's box goes round,
 * which is exactly the rounding `entitySealedTiles` protects. Whether the body has a place is still the
 * physics model's answer (`tileSolid`), never this list's. Read off `ENTITY_SEMANTICS` (no overlay), like
 * `gameGatedSolidTiles`.
 *
 * ⛔ WHY LEAVING AN OPEN CELL UNCHARGED IS NOT LOOSER. A partly-covered tile is walkable only while the free
 * remainder fits the player's 4x5 box; `SEM.entityStrandedTiles` names every tile where it does not, and for
 * these entities it is EMPTY (pinned in `seedlingPlaythroughOffGridLock.test.js`), so on an open footprint cell
 * the player can stand beside the lock without crossing it, and the cell costs nothing the game charges. Today
 * the case is vacuous: L66's two footprint cells are both building8 `manual`, so no open cell is in the census
 * (pinned too), and no game witness covers one; the probe's game truth is the door itself
 * (`probe-seedling-l66-door.mjs`: `bare` stalls at y 82.05 under the lock, `yellow-key` enters L70).
 */
export function offGridGatedSolids(level) {
    const out = [];
    for (const entity of level.entities ?? []) {
        const base = SEM.entitySemantics(entity);
        if (base?.kind !== 'gated' || !base.condition) continue;
        if (SEM.entityClaims(entity, base, { pixelMaskFootprints: true }).map((c) => c.tile).length > 0) continue;
        const f = SEM.entityFootprint(entity, base);
        const tiles = [];
        for (let ty = f.y; ty < f.y + f.h; ty += 1) for (let tx = f.x; tx < f.x + f.w; tx += 1) tiles.push([tx, ty]);
        out.push({ entity, condition: base.condition, tiles });
    }
    return out;
}
const OFF_GRID_STAMPED_KINDS = new Set(['gated', 'sink', 'manual']);
function stampOffGridGatedSolids(level, grid) {
    const solids = offGridGatedSolids(level);
    if (solids.length === 0) return grid;
    const cells = grid.cells.slice();
    for (const { condition, tiles } of solids) {
        const key = SEM.conditionKey(condition);
        for (const [tx, ty] of tiles) {
            const x = tx - (grid.origin?.x ?? 0);
            const y = ty - (grid.origin?.y ?? 0);
            if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue;
            const cell = cells[y * grid.width + x];
            if (!OFF_GRID_STAMPED_KINDS.has(cell.kind)) continue;
            if (cell.conditions.some((c) => SEM.conditionKey(c) === key)) continue;
            cells[y * grid.width + x] = { ...cell, conditions: [...cell.conditions, condition] };
        }
    }
    return { ...grid, cells };
}
/** ⛓ SWIM T4 — the analyzer grid this generator builds for one level (the census's read). Additive. */
export const playthroughGridFor = (level, options) => analysisGridFor(level, options); // ⛓ tile-door-sink: the analysed grid
/** ⛓ tile-door-sink — the same grid WITHOUT the door sinks (the producer's own floods read it): the naming pins' baseline. */
export const playthroughUnsunkGridFor = (level, options) => gridFor(level, options);
/**
 * ⛓ L40's HAND RULING ON THE GRID (session tile-primitives-sphere-order-6, ⚖ 2026-10-28 "Static now, mechanism later") — the
 * grid a cell-level reader (the maze world) plays, with `OV.L40_EAST_RULE` applied as this generator applies it to the
 * atlas: every L40 crossing whose rule is FIRE_RULE becomes Fire AND a weapon (the IceTurret's corpse on the t2 button
 * costs a kill), so every L40 cell whose conditions resolve to FIRE_RULE takes the ruling's condition. The corpse, the
 * fire-pushed block and the grouped locks are not modelled. Every other level's grid is `playthroughGridFor`'s.
 */
export const playthroughHandRuledGridFor = (level, options) => {
    const grid = analysisGridFor(level, options); // ⛓ tile-door-sink: the maze plays the analysed grid (door sinks)
    if (level.level !== OV.L40_EAST_RULE.level) return grid;
    const ruled = resolveFull(OV.L40_EAST_RULE.condition);
    if (JSON.stringify(ruled) !== JSON.stringify({ rule: 'And', children: [FIRE_RULE, WEAPON_RULE] })) {
        throw new Error(`L40_EAST_RULE resolves to ${JSON.stringify(ruled)}, not the Fire AND weapon its crossings take`);
    }
    // A cell's rule as the projection reads it (`occupancyRule`): its conditions resolved and conjoined.
    const cellRule = (c) => {
        const parts = (c.conditions ?? []).map(resolveFull);
        if (parts.length === 0 || parts.some((r) => !r)) return null;
        return simplifyRule(parts.length === 1 ? parts[0] : { rule: 'And', children: parts });
    };
    const fireOnly = (c) => JSON.stringify(cellRule(c)) === JSON.stringify(FIRE_RULE);
    return { ...grid, cells: grid.cells.map((c) => (fireOnly(c) ? { ...c, conditions: [OV.L40_EAST_RULE.condition] } : c)) };
};
/**
 * ⛓ LOGICAL LINKS — the analyzer options this generator runs with, so a reader that re-runs the analysis
 * (`make-seedling-subregion-partition.mjs`: which tile is in which sub-region) gets this run's components
 * exactly. Additive.
 */
export const playthroughAnalyzerOptions = analyzerOptions;

// ── ⛓ RULES logical-links: the PHYSICS MODEL answers what the transcription cannot ──
//
// The two oracles (`manualCrossingVerdict`, `modelReach`) and the refusal of an
// unbound member live in `seedlingDemo/seedlingModelOracles.js`, SHARED with the
// starter atlas producer (`make-seedling-starter-atlas.mjs`), so every Seedling
// atlas asks the model the same question the same way. Re-exported here for the
// readers that import them from this generator.
export { modelFloodTiles, refuseUnboundMembers };

/**
 * ⛓ RULES burnable-trees — the tiles an ITEM-GATED SOLID of the game's own
 * transcription seals in `level` (`seedlingSemantics.ENTITY_SEMANTICS` rows of
 * kind `gated`, read WITHOUT the overlay). A door inside one is used only once
 * the item has removed it (a burnable tree, a breakable rock, a magical lock).
 * The overlay's puzzle-policy rulings are left out on purpose: a `lock` it prices
 * as a weapon is a POLICY about a room-clear puzzle, and charging a door under
 * one (L5's way to L6, before the Sword) seals the map — measured, this slice.
 *
 * ⛓ RULES kill-locks — EXCEPT a kill-lock whose room the census DECIDED
 * (`OV.killLockRoomRuling` verdict `gated`): its rule is the game's own, read
 * off the room's counted bodies, so a door under it costs it. L5 (the
 * burnable-trees seal) is now decided FREE (the arrows kill its bobs), so it
 * is never charged; an UNDECIDED room still keeps its door uncharged.
 */
function gameGatedSolidTiles(level) {
    const tiles = new Set();
    const room = KILL_LOCKS.get(level.level);
    for (const entity of level.entities ?? []) {
        const base = SEM.entitySemantics(entity);
        const killLock = room?.verdict === 'gated' && Number(entity.attrs?.tset) === -1
            && room.locks.includes(`${entity.type}@${entity.x},${entity.y}`);
        // ⛓ RULES location-crossing — and a body the OVERLAY marks `solidBody`: solid in the game
        // (`Mobile.solids`) and removed only by its item (the ShieldBoss, the FinalDoor, Karlore). Each
        // row cites the source for both halves; a policy pricing (a puzzle, a kill-lock) is never marked.
        const solidBody = Boolean(OV.PLAYTHROUGH_ENTITY_OVERLAY[entity.type]?.solidBody);
        if (base?.kind !== 'gated' && !killLock && !solidBody) continue;
        for (const [tx, ty] of SEM.entityClaims(entity, base, { pixelMaskFootprints: true }).map((c) => c.tile)) tiles.add(`${tx},${ty}`);
    }
    // ⛓ RULES l66-door — and the overlapped tiles of a gated solid that claims no whole tile (`offGridGatedSolids`).
    for (const { tiles: overlapped } of offGridGatedSolids(level)) for (const [tx, ty] of overlapped) tiles.add(`${tx},${ty}`);
    return tiles;
}

/**
 * ⛓ RULES lock-events — the LATCHING locks of one level, by tile: every placed entity whose semantics mark it
 * `persists` (a one-sided lock whose persistence tag keeps it open: today the BossLock, `persistAttr: 'tag'`), as
 * `"x,y"` -> `{level, tag, cls, x, y, name}`. Read off the semantics, never a class list here.
 */
const latchLocksMemo = new Map();
function latchLocksOf(level) {
    if (latchLocksMemo.has(level.level)) return latchLocksMemo.get(level.level);
    const out = new Map();
    for (const e of level.entities ?? []) {
        const sem = SEM.entitySemantics(e);
        if (!sem?.persists) continue;
        const lock = { level: level.level, tag: Number(e.attrs[sem.persistAttr]), cls: e.type, x: e.x, y: e.y };
        lock.name = obstacleEventName(lock);
        for (const [tx, ty] of SEM.entityClaims(e, sem, { pixelMaskFootprints: true }).map((c) => c.tile)) out.set(`${tx},${ty}`, lock);
    }
    // ⛓ RULES rocklock-pocket — and every encounter lock latched from a side that cannot clear its room.
    // ⛓ RULES l60-l71-killlock — an `across` side's latch also opens to its own arms (`through`).
    for (const row of encounterLocksOf(level).filter((r) => r.latch)) {
        const lock = { level: row.level, tag: row.tag, cls: row.cls, x: row.x, y: row.y, name: row.name,
            ...(row.through?.event ? { through: throughCondition(row.through) } : {}) };
        for (const [tx, ty] of row.tiles) out.set(`${tx},${ty}`, lock);
    }
    latchLocksMemo.set(level.level, out);
    return out;
}

/** The analyzer options for ONE level: the shared ones plus the model oracles. */
export function playthroughAnalyzerOptionsFor(level) {
    const oracles = seedlingModelOracles(level, gridFor(level), { tileSize: TILE });
    const gated = gameGatedSolidTiles(level);
    const locks = latchLocksOf(level);
    return {
        ...analyzerOptions,
        ...oracles,
        tileSolid: ({ tile }) => gated.has(`${tile[0]},${tile[1]}`) && oracles.tileSolid({ tile }),
        // ⛓ RULES lock-events: a latched cell is opened once its lock's flag is cleared — the lock's event.
        latchEvent: ([x, y]) => {
            const lock = locks.get(`${x},${y}`);
            if (!lock) return null;
            const event = { rule: 'Has', args: { item_name: lock.name } };
            if (!lock.through) return event;
            // ⛓ RULES l60-l71-killlock: the side waits for the event, or clears the room across the cut itself.
            const arms = analyzerOptions.resolveCondition(lock.through);
            if (!arms) throw new Error(`encounter locks: ${lock.name}'s across-the-cut arms do not resolve to items`);
            return { rule: 'Or', children: [event, arms] };
        },
        // ⛓ RULES waterfall-door: a landing is a way in, so an approach cost is never charged past one.
        arrivalTiles: () => arrivalTilesFor(level.level),
    };
}

// ── what the derivation needs, and what this script keeps ─────────────────
//
// ⛓⛓ EDITOR v3 slice D0b — `linksOf`, `pitOf`, `tileOf`/`arrivalTileOf`,
// `regionIdFor`/`outExitId`/`inExitId`, `locationsFor`, `levelName`/`labelFor`
// and the region-building core of `buildPlaythroughAtlas` all LIVE IN
// `seedlingDemo/seedlingAtlasDerivation.js` now (plan §16.3, ⚖ ruled). They
// were never about THIS generator: they are what turns a list of Seedling
// rooms into an atlas, and a level-set editor needs exactly the same function.
//
// ⛔ WHAT STAYED HERE IS THE POINT, NOT THE LEFTOVERS. Everything below —
// the analyzer pass, `applyCrossingCostToBindings`, `applyLavaTrapPulls`,
// `applyHandRulings`, `pruneUnreachableSubRegions` — is the VANILLA OVERLAY,
// and §16.3 says an atlas is `derive(rooms) + authored overlay`. That the
// 116-room vanilla build needs one is the evidence the shape is right; a
// derivation that had swallowed the hand rulings would have proved the
// opposite.

// ── build ──────────────────────────────────────────────────────────────────

/**
 * ⛓ EDITOR v3 E1 — **THE DERIVED LAYER, ON ITS OWN.** Everything below this
 * call in `buildPlaythroughAtlas` is the VANILLA OVERLAY (the analyzer pass,
 * the lava-trap pulls, the hand rulings, the pocket pruning), so a caller that
 * wants to know what the ROOMS alone say had no way to ask: the only export was
 * the finished document with all four layers folded in.
 *
 * ⛔ ADDITIVE AND BYTE-INERT — `buildPlaythroughAtlas` calls it, so there is
 * exactly ONE `deriveAtlas` call site with exactly one set of arguments, and
 * `--check` still regenerates both committed files byte for byte.
 *
 * ⛓ `rooms` DEFAULTS TO THE MAP EXTRACT'S LEVELS, and the parameter exists for
 * exactly one caller: E1's cross-check runs this SAME derivation, with the SAME
 * authored overlay and the SAME deps, over the same 116 rooms arriving as
 * `parseOelLevel(recordToOel(record))` instead of as map records, and compares
 * the region set, the boundary exits and the connections — the three fact-sets
 * this function owns and the overlay never touches. Passing the rooms in is what
 * makes that a difference of ONE variable instead of a second derivation.
 */
/**
 * ⛓ RULES game-truth-gaps — the `named_rooms` warps this generator wires: ONLY the exits created on an
 * arena boss's death (`OV.DEATH_EXIT_ARENAS`), each read off the vanilla set's manifest (the runtime-exit
 * census as data). The rest of the manifest (the Moonrock's, the Oracle's, the Watcher's warps) stays out:
 * none is an arena's exit.
 */
const VANILLA_NAMED_ROOMS = JSON.parse(fs.readFileSync(
    path.join(repoRoot, 'frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json'), 'utf8')).named_rooms;
export const ARENA_NAMED_ROOMS = Object.freeze(Object.fromEntries(OV.DEATH_EXIT_ARENAS.map((a) => {
    const entry = VANILLA_NAMED_ROOMS[a.namedRoom];
    if (!entry) throw new Error(`death-exit arena L${a.level}: the vanilla manifest has no ${a.namedRoom}`);
    return [a.namedRoom, entry];
})));

export function derivePlaythroughLayer(rooms = LEVELS, { quiet = false } = {}) {
    // `quiet` (the re-closing locks' arrival tiles) takes the chains' outcome WITHOUT the notes/records.
    const { pitOutcome: loud, pure } = pitChainsFor(rooms);
    const pitOutcome = quiet ? pure : loud;
    return deriveAtlas(rooms, {
        locations: R7_GOAL_LEDGER,
        locationGuard: OV.locationGuard,
        neverEnter: { levels: OV.NEVER_ENTER_LEVELS, cite: OV.NEVER_ENTER_CITE },
    }, {
        tileSize: TILE,
        tileTypeForPlacement: SEM.tileTypeForPlacement,
        resolveCondition: (c) => analyzerOptions.resolveCondition(c),
        note: quiet ? () => {} : note,
        onGuard: quiet ? () => {} : (loc, guard) => locationGuards.push(`${loc.name} — ${guard.cite}`),
        pitOutcome,
        namedRooms: ARENA_NAMED_ROOMS,
        atlas: {
            game: 'seedling',
            name: 'Seedling — the honest playthrough (rules v1)',
            description: 'GENERATED — do not edit. One region per level for all 116 levels, '
                + 'sub-regions and their crossing rules computed by the Phase-5a reachability '
                + 'analyzer over seedlingSemantics\' transcription, with seedlingPlaythroughOverlay '
                + 'supplying the item rulings the transcription refuses and the physics model\'s '
                + 'own pixel masks supplying the building outlines. Every link is ONE-WAY, because '
                + 'the game has exactly one transition primitive and it is a one-way jump. '
                + 'Regenerate with scripts/procgen/make-seedling-playthrough-rules.mjs.',
            mapSource: 'ogmo-extract',
            mapDocument: path.basename(MAP_FILE),
        },
    });
}

/**
 * ⛓ RULES patched-set — **A FALL ENDS WHERE THE GAME ENDS IT.** The fidelity DESCENT census
 * (`censusFallsOntoDoors`, the model's own descent) over THESE rooms names every pit whose fall fires a live
 * door; `seedlingPitChains` turns it into the derivation's `pitOutcome`, so such a pit exits to the door's
 * target, not the intermediate landing. No hand row. A chain ending on a cell the analyzer grid does not
 * stand on refuses by name. Memoized per rooms array (the census builds every level's world).
 */
const STANDABLE_KINDS = new Set(['open', 'gated', 'directional']);
const pitChainMemo = new WeakMap();
export const pitChains = [];
function pitChainsFor(rooms) {
    if (pitChainMemo.has(rooms)) return pitChainMemo.get(rooms);
    const census = censusFallsOntoDoors(rooms);
    const byId = new Map(rooms.map((r) => [r.level, r]));
    const out = pitChainsFromCensus(census, {
        tileSize: TILE,
        standable: (n, [tx, ty]) => {
            const room = byId.get(n);
            if (!room) return `L${n} is not in the set`;
            // Kinds only, which arrival tiles never change — and asking for them would derive the atlas this
            // census is part of (the re-closing locks' arrivals), a cycle.
            const grid = gridFor(room, { arrivals: false });
            const kind = grid.cells[ty * grid.width + tx]?.kind;
            return STANDABLE_KINDS.has(kind) ? true : `the analyzer grid reads it as ${JSON.stringify(kind ?? null)}`;
        },
    });
    const wrapped = {
        census,
        pure: out.pitOutcome,
        pitOutcome: (room, group) => {
            const end = out.pitOutcome(room, group);
            if (end) {
                const c = out.chains.at(-1);
                pitChains.push(c);
                note(`${regionIdFor(c.from)}: pit [${c.tiles.map((t) => t.join(',')).join(' ')}] CHAINS — lands in `
                    + `L${c.landing.level} [${c.landing.tile}], the descent fires ${c.via} at t${c.t}, the fall ends `
                    + `in L${c.ends.level} [${c.ends.tile}] (fidelityDescent.censusFallsOntoDoors)`);
            }
            return end;
        },
    };
    pitChainMemo.set(rooms, wrapped);
    return wrapped;
}

export function buildPlaythroughAtlas() {
    notes.length = 0;
    // ⛓⛓ RULES no-hit-directional: every row of the table is read (a row of a level the set lacks, or one that lost a
    // witness plan, refuses here by name), and each is named in the run's notes.
    for (const g of playthroughNoHitGates()) {
        note(`level_${g.gate.level}: NO-HIT DIRECTIONAL GATE (per-room table, to be re-examined): moving ${g.blocked} across `
            + `${g.gate.band.join(' + ')} costs ${g.gate.arms.join(' | ')} (witnesses ${[...g.gate.witness.notFound, ...Object.values(g.gate.witness.arms)].join(', ')})`);
    }
    prunedPockets.length = 0;
    droppedRegions.length = 0;
    lavaTrapLifts.length = 0;
    locationGuards.length = 0;
    permissiveBindings.length = 0;
    modelVerdicts.length = 0;
    crossingCharged.length = 0;
    sealedDoorsCharged.length = 0;
    directionalDoorsCharged.length = 0;
    necessaryDoorsCharged.length = 0;
    pocketDoorsCharged.length = 0;
    sealedLocationsCharged.length = 0;
    locationsRebound.length = 0;
    arrivalsUncharged.length = 0;
    exitComponents.clear();
    regionAnalyses.clear();
    derivedTableAtlasRows.length = 0;
    pitChains.length = 0;
    playthroughChaserPinch.length = 0;
    playthroughChaserDStar.length = 0;
    /**
     * ⛓⛓ THE ATLAS IS DERIVED; ONLY THE OVERLAY IS AUTHORED (plan §16.3, ⚖
     * ruled by the user 2026-08-25). Everything this call produces — one region
     * per room, the boundary exits from the link entities and the pits, the
     * one-way connections, the ledger locations — is a FUNCTION of the rooms.
     * The three authored things travel in `overlay`.
     *
     * ⚠ THE MAP EXTRACT'S LEVELS ARE ALREADY THE RECORD SHAPE `deriveAtlas`
     * TAKES: `{level, width, height, layers, entities}`. A level set's parsed
     * room (`procgenLevelOel.parseOelLevel`) presents the same record MINUS
     * `level`, which the set supplies — the adaptation is at the call site, by
     * design, because the two sources mean different numberings.
     */
    const derived = derivePlaythroughLayer();
    droppedRegions.push(...derived.dropped);
    const session = new AtlasSession(derived.atlas);

    // ── the analysis pass ────────────────────────────────────────────────
    for (const region of [...session.atlas.regions]) {
        const regionId = region.region_id;
        const level = levelOf(region.map_ref);
        const levelOptions = playthroughAnalyzerOptionsFor(level);
        const analysis = analyzeRegion(region, analysisGridFor(level), levelOptions);
        bindSinkDoorsToLanding(level, region, analysis);
        for (const l of playthroughLocationLedges(level)) {
            note(`${regionId}: location "${l.location}" is a LEDGE [${l.tiles.map((t) => t.join(',')).join(' ')}]: reached from ${l.from} `
                + `for ${l.way.map((c) => SEM.conditionKey(c)).join(' + ') || 'nothing'}, which does not lead back — a sub-region of its own`);
        }
        const floor = entryGateOf(level, baseGridFor(level));
        if (floor !== null) {
            note(`${regionId}: no binding reaches a dry component — FLOORED by its entry gate ${floor} `
                + `(${analysis.components.length} sub-region(s); the gate is charged on every way in)`);
        }
        const applied = applyRegionAnalysis(session.atlas, analysis, { stamp: false });
        for (const p of applied.problems) note(`${regionId}: ${p.message}`);
        for (const n of analysis.needs_authoring) {
            note(`${regionId}: ${n.from} ${n.bidirectional ? '<->' : '->'} ${n.to} `
                + `NEEDS A HAND-WRITTEN RULE — ${n.reasons.join('; ')}`);
        }
        for (const v of analysis.model_verdicts) {
            const ways = v.ways.map((w) => (w.length === 0 ? 'free' : w.map((c) => SEM.conditionKey(c)).join(' + ')));
            modelVerdicts.push(`${regionId}/${v.from}->${v.to} ${v.walkable ? `WALKABLE [${ways.join(' | ')}]` : 'SEALED'}`);
            note(`${regionId}: ${v.from} -> ${v.to} through ${v.reasons.join('; ')} — the physics model's flood `
                + (v.walkable
                    ? `walks it: an analyzer row costing ${ways.join(' OR ')} (${v.sealed} way(s) sealed)`
                    : 'cannot walk any way of it: NO crossing (was a True_ hand-authoring default)'));
        }
        const unbound = analysis.bindings.filter((b) => !b.component);
        for (const b of unbound) note(`${regionId}: ${b.kind} "${b.id}" binds to NO walkable component — ${b.reason}`);
        for (const b of analysis.bindings) {
            if (b.model) note(`${regionId}: ${b.kind} "${b.id}" at [${b.tile}] bound to "${b.component.id}" by the physics model — ${b.reason}`);
        }
        exitComponents.set(regionId, componentTestsFor(level, analysis));
        regionAnalyses.set(regionId, analysis);
        applyCrossingCostToBindings(session.atlas, regionId, analysis);
        chargeDirectionalApproaches(session.atlas, regionId, level, analysis);
        chargeSealedPockets(session.atlas, regionId, level, analysis, levelOptions);
        applyLavaTrapPulls(session.atlas, regionId, level, analysis);
        pruneUnreachableSubRegions(session.atlas, regionId);
        refuseUnboundMembers(session.atlas.regions.find((r) => r.region_id === regionId), unbound);
    }
    applyHandRulings(session.atlas);
    // After the hand rulings, so a condition a ruled door already asks for is not written twice (L82's arena door).
    for (const [regionId, analysis] of regionAnalyses) chargeNecessaryApproaches(session.atlas, regionId, analysis);
    // tile-k-arm-prime: ARM' over the finished rows (the trap-pull and hand rows included), before the table.
    for (const [regionId, analysis] of regionAnalyses) {
        const region = session.atlas.regions.find((r) => r.region_id === regionId);
        if (region) applyChaserPinch(session.atlas, regionId, levelOf(region.map_ref), analysis);
    }
    // ⛓⛓ THE DERIVED-RULE TABLE OVERRIDES THE COMPOSITION (session tile-rules-automation-r-a3; designer GO, rules-4 PASS):
    // last, over every charge above, and before the id is stamped. A hand term on a table element is refused by name.
    TBL.refuseHandRowsUnderTable(DERIVED_TABLE, playthroughHandInputs(session.atlas));
    derivedTableAtlasRows.push(...TBL.applyDerivedRuleTableToAtlas(session.atlas, DERIVED_TABLE));
    pruneDeadSubRegions(session);
    return session.toDocument();
}

const plainAnalyses = new WeakMap();
/** The maze projection's own analysis of a region: the plain analyzer, no physics model (memoized per atlas region object). */
function plainAnalysisOf(region) {
    if (!plainAnalyses.has(region)) {
        const analysis = analyzeRegion(region, analysisGridFor(levelOf(region.map_ref)), {
            conditionKey: analyzerOptions.conditionKey, resolveCondition: analyzerOptions.resolveCondition,
        });
        rebindToAtlas(region, analysis);
        plainAnalyses.set(region, analysis);
    }
    return plainAnalyses.get(region);
}

/**
 * The dead members the maze projection would project differently without, so they are KEPT (design-16 ruling (C)): an
 * endpoint of a PHYSICS-ONLY crossing — one between two sub-regions through material the grid cannot price (the PLAIN
 * analysis's `needs_authoring`: the maze analyses without the physics model). Its maze room and the way into it go with it.
 *
 * ⛓ tile-dead-kept-cleanup (⚖ the maintainer 2026-12-16 "Remove all 8", uuid 516f339f): a dead member that borders a SEAL, or is its level's
 * first (the level world's CARRIER), is pruned like any other. The atlas RECORDS what was pruned
 * (`subgraph.pruned_sub_regions`, with each member's old place in the list), the partition carries its tiles (`pruned`),
 * and `regionAtlasMazeProjection` reads them: the seal, the level world and its entrance stay as they were.
 */
function seedKeptByProjection(atlas, deadNames) {
    const out = [];
    for (const region of atlas.regions) {
        const regionId = region.region_id;
        const comps = regionAnalyses.get(regionId)?.components ?? [];
        if (!comps.some((c) => deadNames.has(`${regionId}__${c.id}`))) continue;
        const subs = new Set(region.subgraph?.sub_regions ?? []);
        for (const n of plainAnalysisOf(region).needs_authoring ?? []) {
            if (!subs.has(n.from) || !subs.has(n.to)) continue;
            for (const m of [n.from, n.to]) {
                if (deadNames.has(`${regionId}__${m}`)) out.push({ name: `${regionId}__${m}`, why: `physics-only crossing: an endpoint of ${n.from} <-> ${n.to} (needs_authoring), which keeps the maze's level per sub-region` });
            }
        }
    }
    return out;
}

/**
 * ⛓ tile-dead-prune: drop every DEAD sub-region (`seedlingDeadSubRegions.js`: empty + adds no path, exact and
 * seed-free, inside its level) with its rows. Decided on a compile of the finished atlas, because events and the lock,
 * button and pole gates exist only there. Order (design-16 (B)): fewest tiles first, ties by name — the smallest empty
 * island goes first, so of two alternate ways through the larger one stays. STRICTER (rows only go) and reach-EQUAL.
 */
function pruneDeadSubRegions(session) {
    deadSubRegions.length = 0;
    deadKeptByPlainBinder.length = 0;
    deadKeptByProjection.length = 0;
    deadDroppedDStar.length = 0;
    const pre = session.toDocument();
    const compiled = compilePlaythroughRules(structuredClone(pre));
    const tilesOf = (name) => {
        const [regionId, sub] = name.split('__');
        const comp = regionAnalyses.get(regionId)?.components.find((c) => c.id === sub);
        if (!comp) throw new Error(`dead-prune: no analysed component for ${name}`);
        return comp.tiles.length;
    };
    const order = (xs) => [...xs].sort((a, b) => tilesOf(a) - tilesOf(b) || (a < b ? -1 : a > b ? 1 : 0));
    // The maze projection binds with the PLAIN analyzer (no physics model): a location or exit off the floor can land in
    // another component there. Any component that binder stands something in is owned; re-test until no dead member is.
    const alsoOwned = new Set();
    let dead;
    for (;;) {
        ({ dead } = findDeadSubRegions(compiled.rules.regions['1'], pre, { order, alsoOwned: [...alsoOwned] }));
        const regionsHit = new Set(dead.map((d) => d.name.split('__')[0]));
        let grew = false;
        const deadNames = new Set(dead.map((d) => d.name));
        // ⛓ design-16 ruling (C), 2026-12-12: a dead member whose removal would change the maze projection is KEPT, so the
        // maze world stays exactly base (stricter, never looser).
        for (const name of seedKeptByProjection(pre, deadNames)) {
            if (alsoOwned.has(name.name)) continue;
            alsoOwned.add(name.name);
            grew = true;
            deadKeptByProjection.push(`${name.name}: ${name.why}`);
        }
        for (const regionId of regionsHit) {
            const region = pre.regions.find((r) => r.region_id === regionId);
            const plain = plainAnalysisOf(region);
            for (const b of plain.bindings) {
                const name = b.component ? `${regionId}__${b.component.id}` : null;
                if (name && dead.some((d) => d.name === name) && !alsoOwned.has(name)) {
                    alsoOwned.add(name);
                    grew = true;
                    deadKeptByPlainBinder.push(`${name}: ${b.kind} "${b.id}" at [${b.tile}] — ${b.reason}`);
                }
            }
        }
        if (!grew) break;
    }
    deadSubRegions.push(...dead);
    Object.assign(deadPruneInputs, { apRegions: compiled.rules.regions['1'], atlas: pre, order, alsoOwned: [...alsoOwned], tilesOf });
    const byRegion = new Map();
    for (const d of dead) {
        const [regionId, sub] = d.name.split('__');
        if (!byRegion.has(regionId)) byRegion.set(regionId, new Set());
        byRegion.get(regionId).add(sub);
    }
    for (const [regionId, subsDead] of byRegion) {
        const region = session.atlas.regions.find((r) => r.region_id === regionId);
        const rows = region.subgraph.internal_exits ?? [];
        // ⛓ the record the maze projection reads (the member's cells and its place in the list outlive its name)
        region.subgraph.pruned_sub_regions = region.subgraph.sub_regions.map((s, index) => ({ sub_region: s, index })).filter((p) => subsDead.has(p.sub_region));
        region.subgraph.sub_regions = region.subgraph.sub_regions.filter((s) => !subsDead.has(s));
        region.subgraph.internal_exits = rows.filter((r) => !subsDead.has(r.from) && !subsDead.has(r.to));
        // a pruned HAND row can leave only analyzer rows: rules_source is derived from the rows (as l.2352 does)
        if (region.annotations?.rules_source) region.annotations.rules_source = derivedRulesSource(region) ?? region.annotations.rules_source;
        // ⚠ NO COLLAPSE: a level left with ONE sub-region keeps its subgraph, so the survivor keeps its stable name
        // (`level_N__rYcX`, never `level_N`): pruning renames nothing (design-16 edit 5).
    }
    // Rule K's D* walk stays where it is (applyChaserPinch, before the table); a record whose row the prune removed
    // describes no row of the atlas, so it leaves `playthroughChaserDStar` here, kept in `deadDroppedDStar` for the
    // nightly probe (its rows may be missing ON only for a pruned endpoint).
    const prunedEnd = (r) => {
        const subsDead = byRegion.get(r.region);
        if (!subsDead) return false;
        const [from, to] = r.pair.split('->');
        return subsDead.has(from) || subsDead.has(to);
    };
    const keptDStar = playthroughChaserDStar.filter((r) => !prunedEnd(r));
    deadDroppedDStar.push(...playthroughChaserDStar.filter(prunedEnd));
    playthroughChaserDStar.length = 0;
    playthroughChaserDStar.push(...keptDStar);
}

/** Every sub-region `pruneDeadSubRegions` dropped this run: `{name, iteration, rowsIn, rowsOut, reason}`. */
export const deadSubRegions = [];

/** The last run's dead-test inputs (the pre-prune compile, its atlas, the order, the plain-binder owned set): for pins. */
export const deadPruneInputs = {};

/** Every member kept only because the maze projection's plain binder stands a location or exit in it. */
export const deadKeptByPlainBinder = [];

/** Every member kept only because pruning it would change the maze projection (design-16 ruling (C)): `name: why`. */
export const deadKeptByProjection = [];

/** Rule K's D* records (`playthroughChaserDStar`) whose row the prune removed: one endpoint is a dead sub-region. */
export const deadDroppedDStar = [];

/** The atlas rows the derived-rule table rewrote this run: `{key, composed, table, compare}` (`main` refuses compare ≠ equal). */
export const derivedTableAtlasRows = [];

/**
 * ⛔⛔ THE COST OF STANDING ON THE DOOR (R7 slice 5).
 *
 * An exit drawn on crossing material is not free to use: you have to get onto
 * that material first. The analyzer now says which component reaches such a
 * tile AND what the crossing charges (`binding.conditionSets`); dropping the
 * charge is a PERMISSIVENESS defect with teeth, and the sphere log is where it
 * showed:
 *
 *   L12's teleporter to L83 sits on a cave tile whose only approach is the
 *   stacked `bosslock{key 4}` + `magicallock` cell one south. Bound to the
 *   component and charged NOTHING, it opened all of Dungeon 7 in sphere 1 and
 *   put the DARK SHIELD twelve steps before the Ghost Spear that
 *   `worlds/seedling/Rules.py` says it needs.
 *
 * So the crossing's own Pareto-minimal ways are ORed, ANDed onto whatever the
 * exit already carries, and the row says where it came from.
 *
 * ⛔⛔ AND IT IS OFF BY DEFAULT, BECAUSE IT IS MEASURED AND IT SEALS THE MAP.
 * Charging all 21 such exits (departures only; arrivals measure the mirror
 * question and were excluded first) takes the fill from **240 of 250 AP regions
 * to 19**, with the SWORD unreachable. The cause is visible in one row:
 * `level_3/out_teleporter_0_64` stands on a water cell whose cheapest approach
 * the search prices as `And(Ghost Sword Fusion, Ghost Spear, Progressive Sword,
 * Progressive Swim)` — a CONJUNCTION of everything one path crosses, which is a
 * sound cost for that path and a wrong cost for the door.
 *
 * So the general charge stays behind `--charge-crossings`, runnable by whoever
 * makes the cost per-approach rather than per-path, and the ONE door whose
 * dropped cost visibly distorts the sphere order is hand-ruled instead
 * (`OV.D7_APPROACH_RULE`). Everything else is counted in `permissiveBindings`
 * and named as a bound rather than folded into the green.
 *
 * ⚠ THE OTHER BOUND: the analyzer answers "which component can REACH this
 * tile", the DEPARTURE question. An ARRIVAL needs the mirror of it, the two
 * differ across a one-way face, and the atlas exit row carries no direction —
 * so arrivals are never charged and are counted in `arrivalsUncharged`.
 */
const CHARGE_CROSSINGS = process.argv.includes('--charge-crossings');

function applyCrossingCostToBindings(atlas, regionId, analysis) {
    const region = atlas.regions.find((r) => r.region_id === regionId);
    for (const b of analysis.bindings) {
        if (b.kind === 'location') {
            if (b.sealedIn) chargeSealedLocation(region, regionId, b);
            else if (b.conditionSets?.length > 0 && !rebindLocationByCost(region, regionId, b, analysis)) countUnchargedLocation(region, regionId, b);
            continue;
        }
        if (b.kind !== 'exit' || !b.component || !b.reachable) continue;
        if (!b.conditionSets || b.conditionSets.length === 0) {
            // ⛓ RULES l66-door — a departure bound THROUGH material (no priced way at all) but sealed inside
            // its own cell still costs that cell: the solid has to be gone before the door is touched.
            if (b.sealedIn && b.id.startsWith('out_')) chargeSealedDoor(region, regionId, b);
            continue;
        }
        // ⛔ DEPARTURES ONLY. The analyzer answers "which component can REACH
        // this tile", which is the DEPARTURE question. Charging an ARRIVAL the
        // same cost measured the wrong direction and sealed the map — 19 of 250
        // regions, with the SWORD unreachable — so the arrival side is left
        // permissive and counted instead.
        if (!b.id.startsWith('out_')) { arrivalsUncharged.push(`${regionId}/${b.id}`); continue; }
        if (!CHARGE_CROSSINGS) {
            chargeSealedDoor(region, regionId, b);
            continue;
        }
        const ways = [];
        for (const set of b.conditionSets) {
            const parts = set.conditions.map((c) => analyzerOptions.resolveCondition(c));
            if (parts.some((p) => !p)) { ways.length = 0; break; }
            ways.push(parts.length === 1 ? parts[0] : { rule: 'And', children: parts });
        }
        if (ways.length === 0) {
            permissiveBindings.push(`${regionId}/${b.id}`);
            note(`${regionId}: exit "${b.id}" stands on gated material whose conditions do NOT `
                + 'resolve to items — the approach cost is DROPPED, which is permissive');
            continue;
        }
        const cost = ways.length === 1 ? ways[0] : { rule: 'Or', children: ways };
        const exit = (region.exits ?? []).find((e) => e.exit_id === b.id);
        if (!exit) continue;
        exit.access_rule = exit.access_rule === undefined
            ? cost
            : { rule: 'And', children: [exit.access_rule, cost] };
        crossingCharged.push(`${regionId}/${b.id}`);
    }
}

/**
 * ⛓ RULES burnable-trees — **A DOOR INSIDE AN ITEM-GATED SOLID COSTS ITS SOLID.**
 *
 * The general charge above stays off (it prices one PATH's whole conjunction).
 * What is always sound is narrower: when the physics model has no place for the
 * player's body on the door's own tile (`binding.sealedIn`, the analyzer's
 * `tileSolid` oracle), the door is touched only once that solid is gone, so its
 * own cell's conditions are NECESSARY on every way in. L24's two teleporters to
 * L12 sit inside `burnabletree@32,128` and shipped True_; this charges them Fire.
 * Only the transcription's OWN item-gated solids count (`gameGatedSolidTiles`), plus the overlay bodies the
 * game makes solid that only an item removes (`solidBody`: the ShieldBoss, the FinalDoor, Karlore).
 * The departure is still counted permissive when the rest of its approach costs
 * more than its own cell.
 */
function chargeSealedDoor(region, regionId, b) {
    const own = b.sealedIn?.conditions ?? [];
    const parts = own.map((c) => analyzerOptions.resolveCondition(c));
    const exit = (region.exits ?? []).find((e) => e.exit_id === b.id);
    if (own.length === 0 || parts.some((p) => !p) || !exit) {
        permissiveBindings.push(`${regionId}/${b.id}`);
        return;
    }
    const cost = parts.length === 1 ? parts[0] : { rule: 'And', children: parts };
    exit.access_rule = exit.access_rule === undefined ? cost : { rule: 'And', children: [exit.access_rule, cost] };
    sealedDoorsCharged.push(`${regionId}/${b.id}`);
    const ownKey = own.map((c) => analyzerOptions.conditionKey(c)).sort().join('+');
    const whole = b.conditionSets.length === 1
        && b.conditionSets[0].conditions.map((c) => analyzerOptions.conditionKey(c)).sort().join('+') === ownKey;
    if (!whole) permissiveBindings.push(`${regionId}/${b.id}`);
    note(`${regionId}: exit "${b.id}" at [${b.tile}] sits INSIDE an item-gated solid (the physics model has no `
        + `place for the body on it) — CHARGED its own cell (${own.map((c) => SEM.conditionKey(c)).join(' + ')})`
        + (whole ? '' : '; the rest of its approach stays uncharged (permissive)'));
}

/**
 * ⛓ RULES waterfall-door — **A DOOR ONLY REACHED BY MOVING A GATED WAY COSTS THAT WAY.**
 *
 * The general charge stays off (one path's conjunction). What the analyzer also answers is the binding's
 * `necessary`: the conditions EVERY way onto the door's tile pays, from every component and every landing
 * (`arrivalTiles`), so charging any of them is never stricter than the game. Of those, a departure is charged
 * the ones a DIRECTION gate of its grid prices (`cell.dirs`, today the waterfall's `N: hasFeather`,
 * `Player.as:1557`): the door is touched only by moving that way on that tile. L89's teleporter to L91 sits atop a
 * two-tile fall whose one way up is the fall itself, and shipped on Swim alone; the game needs the Feather
 * (probe-seedling-l89-waterfall.mjs). Other necessary conditions (the water the fall stands in) are the region's
 * entry gates, already charged on every way in, and are left alone.
 */
function chargeDirectionalApproaches(atlas, regionId, level, analysis) {
    const region = atlas.regions.find((r) => r.region_id === regionId);
    const directional = new Set(gridFor(level).cells
        .flatMap((c) => Object.values(c.dirs ?? {}))
        .flatMap((g) => (Array.isArray(g) ? g : g ? [g] : []))
        .map((c) => analyzerOptions.conditionKey(c)));
    if (directional.size === 0) return;
    for (const b of analysis.bindings) {
        if (b.kind !== 'exit' || !b.id.startsWith('out_') || !b.reachable || b.exact) continue;
        const own = new Set((b.sealedIn?.conditions ?? []).map((c) => analyzerOptions.conditionKey(c)));
        const due = (b.necessary ?? []).filter((c) => directional.has(analyzerOptions.conditionKey(c))
            && !own.has(analyzerOptions.conditionKey(c)));
        const exit = (region.exits ?? []).find((e) => e.exit_id === b.id);
        if (due.length === 0 || !exit) continue;
        const parts = due.map((c) => analyzerOptions.resolveCondition(c));
        if (parts.some((p) => !p)) {
            note(`${regionId}: exit "${b.id}" is reached only by moving a direction-gated way whose conditions do NOT `
                + 'resolve to items — left uncharged (permissive)');
            continue;
        }
        const cost = parts.length === 1 ? parts[0] : { rule: 'And', children: parts };
        exit.access_rule = exit.access_rule === undefined ? cost : { rule: 'And', children: [exit.access_rule, cost] };
        directionalDoorsCharged.push(`${regionId}/${b.id}`);
        note(`${regionId}: exit "${b.id}" at [${b.tile}] is reached only by moving a direction-gated way — CHARGED `
            + `${due.map((c) => SEM.conditionKey(c)).join(' + ')} (every way onto the tile pays it)`);
    }
}

/**
 * ⛓ RULES certifier-tail — **A DOOR EVERY WAY ONTO WHICH PAYS A CONDITION COSTS THAT CONDITION.**
 *
 * `chargeDirectionalApproaches` charged only the direction gates of the binding's `necessary`, on the
 * assumption that every other necessary condition is the region's entry gate, already charged on every way
 * in. That held for the water levels and failed for L3: its door to L111 (`out_teleporter_0_64`, [0,4]) is
 * one water tile ([1,4]) west of r0c4's DRY lane, and r0c4 is entered dry from L2 and L4. The rules charged
 * the ghost rock on the door and dropped the Swim, which the game needs (probe-seedling-certifier-tail.mjs
 * `l3-noswim`: no Swim, the player drowns at x 21, `Player.as:1456`, and never touches the door).
 * `necessary` is what EVERY way onto the tile pays, from every component and every landing (a landing on
 * gated material pays that cell's own conditions), so charging all of it is never stricter than the game;
 * a condition the sub-region's entry already costs is only a redundant conjunct. A departure whose charged
 * conditions now cover one whole way of its component is no longer permissive.
 */
function chargeNecessaryApproaches(atlas, regionId, analysis) {
    const region = atlas.regions.find((r) => r.region_id === regionId);
    if (!region) return;
    for (const b of analysis.bindings) {
        if (b.kind !== 'exit' || !b.id.startsWith('out_') || !b.reachable || b.exact || !(b.necessary ?? []).length) continue;
        const exit = (region.exits ?? []).find((e) => e.exit_id === b.id);
        if (!exit) continue;
        // A condition already riding on the exit (its own cell, a direction gate, a hand ruling) is not written twice.
        const due = (b.necessary ?? []).filter((c) => !ruleImplies(exit.access_rule, analyzerOptions.resolveCondition(c) ?? { rule: 'False_' }));
        const parts = due.map((c) => analyzerOptions.resolveCondition(c));
        if (parts.some((p) => !p)) continue;
        if (due.length > 0) {
            const cost = parts.length === 1 ? parts[0] : { rule: 'And', children: parts };
            exit.access_rule = exit.access_rule === undefined ? cost : { rule: 'And', children: [exit.access_rule, cost] };
            necessaryDoorsCharged.push(`${regionId}/${b.id}`);
        }
        // No longer permissive once the rule requires one whole way of the component.
        const covers = (b.conditionSets ?? []).some((set) => set.conditions
            .every((c) => ruleImplies(exit.access_rule, analyzerOptions.resolveCondition(c) ?? { rule: 'False_' })));
        const at = permissiveBindings.indexOf(`${regionId}/${b.id}`);
        if (covers && at >= 0) permissiveBindings.splice(at, 1);
        if (due.length === 0) continue;
        note(`${regionId}: exit "${b.id}" at [${b.tile}] — every way onto its tile pays `
            + `${due.map((c) => SEM.conditionKey(c)).join(' + ')}: CHARGED${covers ? ' (no longer permissive)' : ''}`);
    }
}

/**
 * ⛓ RULES location-crossing — **A LOCATION INSIDE AN ITEM-GATED SOLID COSTS ITS SOLID.**
 *
 * `chargeSealedDoor`'s family, for a location: a pickup is taken only on OVERLAP, so when the physics
 * model has no place for the body on the location's own tile (`binding.sealedIn`), the solid has to be
 * gone first and its own cell's conditions are NECESSARY on every way in. Never the binding's whole
 * `conditionSets` (one path's conjunction — the `--charge-crossings` defect above): only the cell the
 * body must occupy. L19's Boss Key 0 lies inside `shieldboss@80,32`'s 48x48 body and shipped True_;
 * this charges it the Sword. Unlike a door it has no direction, so it needs no departure test.
 */
function chargeSealedLocation(region, regionId, b) {
    const own = b.sealedIn.conditions;
    const parts = own.map((c) => analyzerOptions.resolveCondition(c));
    const loc = (region.locations ?? []).find((l) => l.name === b.id);
    if (parts.some((p) => !p) || !loc) {
        permissiveBindings.push(`${regionId}/${b.id}`);
        note(`${regionId}: location "${b.id}" sits INSIDE an item-gated solid whose conditions do NOT resolve `
            + 'to items — left uncharged (permissive)');
        return;
    }
    const cost = parts.length === 1 ? parts[0] : { rule: 'And', children: parts };
    loc.access_rule = loc.access_rule === undefined ? cost : { rule: 'And', children: [loc.access_rule, cost] };
    sealedLocationsCharged.push(`${regionId}/${b.id}`);
    note(`${regionId}: location "${b.id}" at [${b.tile}] sits INSIDE an item-gated solid (the physics model has `
        + `no place for the body on it) — CHARGED its own cell (${own.map((c) => SEM.conditionKey(c)).join(' + ')})`);
}

/**
 * ⛓ RULES l89-feather — **A LOCATION REACHED ONLY THROUGH GATED MATERIAL BINDS TO ITS CHEAPEST WAY, NOT ITS NEAREST.**
 *
 * The analyzer binds a tile no component holds to the NEAREST component that reaches it, and a location has no
 * direction, so the nearest way's cost was dropped (`countUnchargedLocation`, permissive). L89's Feather lies on
 * water between two waterfalls: its nearest component, the west ledge r9c6, reaches it only by CLIMBING the south
 * fall (Swim + Feather, `Player.as:1557`), while the top pool r1c10 comes DOWN the north one on Swim alone. Bound to
 * r9c6 and charged nothing, it was collected from below on one Swim; the game needs the Feather it holds
 * (ROUTE-WALLS-CENSUS W2, solver legs 923/924).
 *
 * So when some reaching component has a way that pays EXACTLY the binding's `necessary` (what every way onto the tile
 * pays, the cheapest any way can be), the location is rebound to the first such component in the analyzer's order and
 * charged that way. That rule is never looser than the game (it is a real way). It is never stricter either, which is
 * CHECKED, not assumed: every other reaching component's way must imply reaching the chosen one, through the
 * analyzer's own crossings, each hop paying no more than that way pays. If any is not implied, nothing is rebound and
 * the binding stays permissive (`countUnchargedLocation`), as before. Returns whether it rebound.
 */
export const locationsRebound = [];

/**
 * The decision, pure (gadget-pinned in seedlingLocationRebind.test.js). `binding` = the analyzer's (`componentForTile` +
 * `alternatives`, `landingWays`, `necessary`, `reachOverflowed`); `crossings` = `analysis.crossings`; `landingSubRegion(tile)`
 * = the sub-region the atlas binds an arrival landing on that tile to (null = none); `key(condition)` = condition identity.
 * Returns `{component, way}` to rebind, or `{refused: [why…]}`.
 *
 * WHAT IS CHECKED. The location's true cost is the OR, over every way onto its tile, of "stand where that way starts"
 * AND "hold what it pays". The ways start at a component (`binding` + `alternatives`) or at a landing that meets no
 * component first (`landingWays`). The rule written is ONE term: reach(C) AND W, with W a way of C that pays exactly
 * `necessary`. It equals the OR when every other term implies it:
 *   - a component c with way w: some path of the analyzer's crossings c → … → C, each hop having a way whose
 *     conditions ⊆ w. Holding w at c you walk to C, and W = necessary ⊆ w, so you hold W at C;
 *   - a landing with way w: the sub-region the AP arrival puts the player in is C, or reaches C the same way.
 * Never looser: W is a real way from C. Refused, so left as before (permissive), when: the vocabulary overflowed, a
 * reaching component has only MANUAL ways (no derivable cost to check), a landing has no AP sub-region, no component
 * pays exactly `necessary`, or any term is not implied. Among several components that pay exactly `necessary` the
 * first in the analyzer's order wins (free → non-manual → depth → id), so the choice is deterministic.
 */
export function cheapestLocationBinding(binding, crossings, landingSubRegion, key) {
    const refused = [];
    if (binding.reachOverflowed) return { refused: ['a way overflowed the condition vocabulary'] };
    if (!(binding.necessary ?? []).length) return { refused: ['no condition is necessary'] };
    const keys = (conds) => new Set(conds.map(key));
    const subset = (a, b) => [...a].every((k) => b.has(k));
    const need = keys(binding.necessary);
    const all = [binding, ...(binding.alternatives ?? [])].filter((c) => c.component);
    for (const c of all) if (c.manual) refused.push(`${c.component.id} reaches it only through manual material`);
    const candidates = all.filter((c) => !c.manual && !c.free);
    const chosen = candidates.find((c) => c.conditionSets.some((set) => subset(keys(set.conditions), need)));
    if (!chosen) refused.push('no component has a way paying exactly what every way pays');
    if (refused.length) return { refused };
    const way = chosen.conditionSets.find((set) => subset(keys(set.conditions), need)).conditions;
    const target = chosen.component.id;
    const reaches = (from, budget) => {
        const seen = new Set([from]);
        const queue = [from];
        while (queue.length) {
            const at = queue.shift();
            if (at === target) return true;
            for (const x of crossings) {
                if (x.from !== at || seen.has(x.to) || x.manual) continue;
                if (!x.free && !x.conditionSets.some((set) => subset(keys(set.conditions), budget))) continue;
                seen.add(x.to);
                queue.push(x.to);
            }
        }
        return false;
    };
    for (const c of candidates) {
        if (c === chosen) continue;
        for (const set of c.conditionSets) {
            if (!reaches(c.component.id, keys(set.conditions))) refused.push(`${c.component.id} [${set.conditions.map(key).join(' + ')}] does not reach ${target} first`);
        }
    }
    for (const l of binding.landingWays ?? []) {
        const at = landingSubRegion(l.tile);
        if (!at) { refused.push(`the landing at [${l.tile}] has no AP sub-region`); continue; }
        for (const set of l.conditionSets) {
            if (!reaches(at, keys(set.conditions))) refused.push(`the landing at [${l.tile}] (${at}) [${set.conditions.map(key).join(' + ')}] does not reach ${target} first`);
        }
    }
    return refused.length ? { refused } : { component: chosen.component, way, conditionSets: chosen.conditionSets };
}

function rebindLocationByCost(region, regionId, b, analysis) {
    const loc = (region.locations ?? []).find((l) => l.name === b.id);
    if (!loc || loc.access_rule !== undefined) return false;
    const landingSubRegion = ([x, y]) => (region.exits ?? [])
        .find((e) => !e.exit_id.startsWith('out_') && e.entrance_tile?.[0] === x && e.entrance_tile?.[1] === y)?.sub_region ?? null;
    const out = cheapestLocationBinding(b, analysis.crossings, landingSubRegion, (c) => analyzerOptions.conditionKey(c));
    if (out.refused) {
        if (b.necessary?.length) note(`${regionId}: location "${b.id}" — NOT rebound to its cheapest way: ${out.refused.join('; ')}`);
        return false;
    }
    const parts = out.way.map((c) => analyzerOptions.resolveCondition(c));
    if (parts.some((p) => !p)) return false;
    const from = b.component.id;
    loc.sub_region = out.component.id;
    loc.access_rule = parts.length === 1 ? parts[0] : { rule: 'And', children: parts };
    b.component = out.component;
    b.conditionSets = out.conditionSets;
    locationsRebound.push(`${regionId}/${b.id}: ${from} → ${out.component.id}`);
    note(`${regionId}: location "${b.id}" at [${b.tile}] — REBOUND from ${from} (nearest) to ${out.component.id}, `
        + `whose way pays only what every way pays (${out.way.map((c) => SEM.conditionKey(c)).join(' + ')}): CHARGED; `
        + 'every other way onto the tile reaches it first');
    return true;
}

/**
 * ⛓ RULES location-crossing — a location on FREE material that the analyzer binds through a gated way is NOT
 * charged that way: it is one approach's conjunction (the `--charge-crossings` class), not a cell the body must
 * occupy. L89's Feather lies on water between two waterfalls; the binder's nearest component climbs the south
 * one (Swim + Feather), but the arrivals from L90/L91 come DOWN the north one on Swim alone, which every way
 * into its sub-region already costs. Counted in `permissiveBindings` and named, unless a rule already rides
 * on the location (a boss kill the overlay rules).
 */
function countUnchargedLocation(region, regionId, b) {
    const loc = (region.locations ?? []).find((l) => l.name === b.id);
    if (!loc || loc.access_rule !== undefined) return;
    permissiveBindings.push(`${regionId}/${b.id}`);
    note(`${regionId}: location "${b.id}" at [${b.tile}] is bound through gated material on one approach `
        + `(${b.conditionSets.map((s) => s.conditions.map((c) => SEM.conditionKey(c)).join(' + ')).join(' OR ')}) `
        + '— not charged: a path\'s conjunction, not its own cell (permissive)');
}

/**
 * ⛓ RULES obstacle-events — **A DOOR WHOSE POCKET ONLY A SOLID OPENS COSTS THAT SOLID.**
 *
 * The same family as `chargeSealedDoor`, one step out: the door's own tile is free, but the analyzer
 * binds it only THROUGH material it cannot price (a building's sprite rect), so `conditionSets` is
 * empty and nothing was charged. The physics model is asked for the door's pocket
 * (`seedlingModelOracles.sealedPocket`): when it reaches no component and every gated cell around it
 * is a model SOLID, one of those solids must be gone first, so their conditions (Or over the cells)
 * are necessary on every way in. L0's door to L1 stands in the house's doorway behind
 * breakablerock@80,112 — the binding defect `rules-footprints` found ("binds through material, never
 * charging the rock"). Departures only: an arrival is not charged (see `arrivalsUncharged`); one that
 * lands inside a saved solid is the obstacle EVENTS' business.
 */
function chargeSealedPockets(atlas, regionId, level, analysis, options) {
    if (typeof options.sealedPocket !== 'function') return;
    const region = atlas.regions.find((r) => r.region_id === regionId);
    const grid = gridFor(level);
    const { indexOf } = analysis.componentsResult;
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const cellAt = ([x, y]) => (x - ox < 0 || y - oy < 0 || x - ox >= grid.width || y - oy >= grid.height
        ? null : (y - oy) * grid.width + (x - ox));
    const enterable = (x, y) => {
        const i = cellAt([x, y]);
        return i !== null && ['open', 'wall', 'manual'].includes(grid.cells[i].kind);
    };
    const inComponent = (t) => {
        const i = cellAt(t);
        return i !== null && indexOf[i] >= 0;
    };
    for (const b of analysis.bindings) {
        if (b.kind !== 'exit' || !b.manual || !b.id.startsWith('out_')) continue;
        const border = options.sealedPocket({ tile: b.tile, enterable, inComponent });
        if (!border) continue;
        const ways = border.map((cell) => {
            const parts = cell.conditions.map((c) => analyzerOptions.resolveCondition(c));
            if (parts.some((p) => !p)) return null;
            return parts.length === 1 ? parts[0] : { rule: 'And', children: parts };
        });
        const exit = (region.exits ?? []).find((e) => e.exit_id === b.id);
        if (ways.some((w) => !w) || !exit) {
            note(`${regionId}: exit "${b.id}" sits in a pocket only solids open, and they do NOT resolve to items — `
                + 'left uncharged (permissive)');
            continue;
        }
        const cost = ways.length === 1 ? ways[0] : { rule: 'Or', children: ways };
        exit.access_rule = exit.access_rule === undefined ? cost : { rule: 'And', children: [exit.access_rule, cost] };
        pocketDoorsCharged.push(`${regionId}/${b.id}`);
        note(`${regionId}: exit "${b.id}" at [${b.tile}] is bound through material the transcription cannot price, `
            + `and the physics model's pocket around it opens only through ${border.map((c) => `[${c.tile}]`).join(', ')} `
            + `— CHARGED ${border.map((c) => c.conditions.map((x) => SEM.conditionKey(x)).join(' + ')).join(' OR ')}`);
    }
}

/**
 * ⛓ THE LAVATRAP LIFTS — a transport the tile grid has no vocabulary for.
 *
 * This is NOT a weakened rule (the shape `applyHandRulings` forbids): it is an
 * EDGE the source proves exists and terrain analysis cannot see, the same class
 * as the pits the link pass wires from `<control>`. `LavaTrap.as` reels the
 * player onto the trap's own tile with `onGround = false` — crossing a pit that
 * would otherwise kill — and the arrival is survivable only with the Dark Suit
 * (`OV.LAVATRAP_PULL` carries the citation).
 *
 * One ONE-WAY internal exit per (source sub-region -> trap sub-region) pair,
 * gated on the Dark Suit. A pull inside one sub-region is nothing to add.
 */
function applyLavaTrapPulls(atlas, regionId, level, analysis) {
    const pulls = playthroughLavaTrapPulls(level);
    if (pulls.length === 0) return;
    const region = atlas.regions.find((r) => r.region_id === regionId);
    const subs = new Set(region?.subgraph?.sub_regions ?? []);
    if (subs.size < 2) return;
    const { indexOf, components } = analysis.componentsResult;
    const subOf = ([x, y]) => {
        const i = indexOf[y * level.width + x];
        return i >= 0 && subs.has(components[i].id) ? components[i].id : null;
    };
    // ⛓⛓ rules-lavatrap-neck: a disc tile RULE T gated (`seedlingTrapTongueGuard`) is no sub-region of its own; the player
    // steps onto it from a sub-region beside it (paying its gate, which the lift's own Dark Suit implies), so the lift
    // leaves from those.
    // ⛓⛓ rules-k-pursuit-speed: a disc tile RULE K gated (a lavarunner's leash cut, `seedlingChaserPursuitGuard`) is no
    // sub-region of its own either; the player stands on it to be reeled, so the lift leaves from the sub-regions beside it
    // and costs the Dark Suit AND the cell's K arm (the suit does not imply the arm: a tile both rules gate needs both).
    const tGated = new Set((playthroughTrapTongues.get(level.level)?.traps ?? []).flatMap((t) => t.cells.map(([x, y]) => `${x},${y}`)));
    const kArms = new Map();
    for (const g of playthroughChaserGuards.get(level.level)?.guards ?? []) {
        for (const [x, y] of g.cut) kArms.set(`${x},${y}`, g.arm);
    }
    const ruleFor = ([x, y]) => {
        const arm = kArms.get(`${x},${y}`);
        return arm ? { rule: 'And', children: [DARKSUIT_RULE, analyzerOptions.resolveCondition(arm)] } : DARKSUIT_RULE;
    };
    const fromSubs = ([x, y]) => {
        const own = subOf([x, y]);
        if (own) return [{ from: own, rule: DARKSUIT_RULE }];
        if (!tGated.has(`${x},${y}`) && !kArms.has(`${x},${y}`)) return [];
        const rule = ruleFor([x, y]);
        return [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => [x + dx, y + dy])
            .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < level.width && ny < level.height).map(subOf).filter(Boolean)
            .map((from) => ({ from, rule }));
    };
    const added = new Map();
    for (const pull of pulls) {
        const to = subOf(pull.tile);
        if (!to) continue;
        for (const { from, rule } of pull.from.flatMap(fromSubs)) {
            if (from === to) continue;
            const k = `${from}>${to}`;
            const prev = added.get(k);
            // one lift per pair: a plain Dark Suit lift subsumes a K-charged one; two K-charged ones carry the same arm
            if (prev && (prev.access_rule === DARKSUIT_RULE || rule !== DARKSUIT_RULE)) continue;
            if (prev) { prev.access_rule = rule; continue; }
            const exit = { from, to, bidirectional: false, source: 'manual', access_rule: rule };
            added.set(k, exit);
            region.subgraph.internal_exits.push(exit);
        }
    }
    if (added.size === 0) return;
    region.subgraph.internal_exits.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    region.annotations.rules_source = 'mixed';
    lavaTrapLifts.push(...[...added.keys()].map((k) => `${regionId}/${k}`));
    note(`${regionId}: ${added.size} LavaTrap lift(s) added, one-way and gated on the Dark Suit — `
        + `${OV.LAVATRAP_PULL.why} (${OV.LAVATRAP_PULL.cite})`);
}

/**
 * The two rows a hand ruled, each STRICTLY STRONGER than what the general rule
 * produced — which is the only shape a hand ruling is allowed to take here. A
 * hand ruling that WEAKENED a computed rule would be an unwitnessed claim that
 * the game is easier than the tables say.
 */
function applyHandRulings(atlas) {
    // ── L40, from slice 3's measured route (§12.2-12.4) ───────────────────
    //
    // Under the puzzle policy the general rule already says the right thing
    // about the wandlock (a grouped lock is choreography), and the analyzer
    // already gates L40's interior on FIRE through link 2's burnable tree. What
    // the general rule cannot see is the other half of the measured route: the
    // second holder on `button@480,384 {t 2}` is the ICETURRET'S CORPSE, and a
    // corpse costs a kill. So every fire-gated crossing inside L40 gains the
    // weapon term, and nothing else moves.
    const l40 = atlas.regions.find((r) => r.region_id === regionIdFor(OV.L40_EAST_RULE.level));
    let strengthened = 0;
    for (const row of l40?.subgraph?.internal_exits ?? []) {
        if (JSON.stringify(row.access_rule) !== JSON.stringify(FIRE_RULE)) continue;
        row.access_rule = { rule: 'And', children: [FIRE_RULE, WEAPON_RULE] };
        row.source = 'manual';
        strengthened += 1;
    }
    if (strengthened > 0) l40.annotations.rules_source = 'mixed';
    note(`level_40: ${strengthened} fire-gated crossing(s) strengthened to fire AND a weapon `
        + `— ${OV.L40_EAST_RULE.why} (${OV.L40_EAST_RULE.cite})`);

    // ── ⛔ THE L76 IGNEOUS RULING IS GONE, AND ITS DELETION IS THE SLICE'S
    //    FIRST REFUTATION (`OV.REFUTATION_LOG[0]`, R7 §14).
    //
    // §13.5 ruled the Igneous-to-Lava crossing DARK SUIT on a worst-case
    // reading. It put the Dark Suit behind ITSELF: L76 is the only door into
    // D7, the suit is the only collectible past it, and AP refused seven
    // locations for it. At source the tile is walkable until eight frames of
    // proximity start a conversion that the next level entry rebuilds away, so
    // the ruling now lives in the overlay as `IGNEOUS_IS_FREE` and applies to
    // every igneous tile in the game rather than to one level's leftovers.
    // ── the hand-charged doors (§14): the exits whose dropped approach cost
    //    the SPHERE LOG caught — D7's entrance (the endgame door's two rows
    //    retired in RULES location-crossing: the FinalDoor is a `solidBody`, so
    //    `chargeSealedDoor` charges them) — and the LavaBoss arena's doors.
    // ⛓ The overlay's HAND exit terms (`OV.handExitTerms`, session tile-rules-automation-r-a2): the maze compile reads the
    // same terms, and only these, so a composed charge below is never copied into its worlds.
    for (const term of OV.handExitTerms(atlas, { resolveCondition: (c) => analyzerOptions.resolveCondition(c), regionIdFor })) {
        const region = atlas.regions.find((r) => r.region_id === term.region_id);
        const exit = region.exits.find((e) => e.exit_id === term.exit_id);
        exit.access_rule = exit.access_rule === undefined
            ? term.rule : { rule: 'And', children: [exit.access_rule, term.rule] };
        // `rules_source` is DERIVED from the internal exits (the validator's
        // rule); a charged EXIT is not one, so it only fills the gap.
        region.annotations.rules_source = derivedRulesSource(region) ?? 'mixed';
        crossingCharged.push(`${term.region_id}/${term.exit_id}`);
        if (term.source === 'charged-door') {
            note(`${term.region_id}: ${term.exit_id} CHARGED its approach by hand — ${term.why} (${term.cite})`);
        } else {
            note(`${term.region_id}: ${term.exit_id} -> ${term.to.join('/')} CHARGED the L${term.arenaLevel} arena — ${term.why} (${term.cite})`);
        }
    }

    note(`igneous tiles: ruled OPEN everywhere — ${OV.IGNEOUS_IS_FREE.why} `
        + `(${OV.IGNEOUS_IS_FREE.cite}). ⛔ This REFUTES the level_76 Dark Suit row shipped at `
        + 'R7 §13.5; the refutation log carries it.');
}

const FIRE_RULE = { rule: 'Has', args: { item_name: 'Fire' } };
const WEAPON_RULE = {
    rule: 'Or',
    children: [
        { rule: 'Has', args: { item_name: 'Progressive Sword' } },
        { rule: 'Has', args: { item_name: 'Ghost Spear' } },
    ],
};
const DARKSUIT_RULE = { rule: 'Has', args: { item_name: 'Dark Suit' } };

/**
 * ⛔ THE POCKETS, PRUNED — and the bound NAMED rather than folded into the
 * green (`feedback_bounded_sweep_must_name_what_it_bounded`).
 *
 * A 4-connected flood over a 60x58 dungeon finds every walkable cluster,
 * including the one-tile nook behind a wall that no door reaches and nothing
 * stands in. The analyzer is right to find them and the atlas validator is
 * right to refuse them ("sub_region X is unreachable from any entry point") —
 * an AP region nothing can enter is not a place.
 *
 * So they are dropped HERE, deliberately, with two rules:
 *   - a pocket that hosts a LOCATION is never dropped. It is a target our logic
 *     cannot reach, which is a DEFECT IN THE LOGIC and gets said out loud
 *     (the user's standing instruction, §3.5) instead of being tidied away.
 *   - every drop is counted and the count is printed.
 */
function pruneUnreachableSubRegions(atlas, regionId) {
    const region = atlas.regions.find((r) => r.region_id === regionId);
    const subs = region.subgraph?.sub_regions;
    if (!subs) return;
    const rows = region.subgraph.internal_exits ?? [];
    const entries = new Set((region.exits ?? []).map((e) => e.sub_region).filter(Boolean));
    if (atlas.vanilla_layout?.start_region === regionId && atlas.vanilla_layout.start_sub_region) {
        entries.add(atlas.vanilla_layout.start_sub_region);
    }
    const out = new Map();
    for (const r of rows) {
        if (!out.has(r.from)) out.set(r.from, []);
        out.get(r.from).push(r.to);
        if (r.bidirectional === true) {
            if (!out.has(r.to)) out.set(r.to, []);
            out.get(r.to).push(r.from);
        }
    }
    const reachable = new Set(entries);
    const queue = [...entries];
    while (queue.length > 0) {
        for (const next of out.get(queue.pop()) ?? []) {
            if (reachable.has(next)) continue;
            reachable.add(next);
            queue.push(next);
        }
    }
    const held = new Set((region.locations ?? []).map((l) => l.sub_region).filter(Boolean));
    const dropped = subs.filter((s) => !reachable.has(s) && !held.has(s));
    const stranded = subs.filter((s) => !reachable.has(s) && held.has(s));
    for (const s of stranded) {
        note(`⛔ ${regionId}: sub-region "${s}" holds a LOCATION and NO entry point reaches it — `
            + 'a target unreachable in our logic is a defect in the logic, not a fact about the game');
    }
    if (dropped.length === 0) return;
    prunedPockets.push(...dropped.map((s) => `${regionId}/${s}`));
    const keep = new Set(subs.filter((s) => !dropped.includes(s)));
    region.subgraph.sub_regions = subs.filter((s) => keep.has(s));
    region.subgraph.internal_exits = rows.filter((r) => keep.has(r.from) && keep.has(r.to));
    if (region.subgraph.sub_regions.length <= 1) {
        delete region.subgraph;
        for (const e of region.exits ?? []) delete e.sub_region;
        for (const l of region.locations ?? []) delete l.sub_region;
        if (atlas.vanilla_layout?.start_region === regionId) delete atlas.vanilla_layout.start_sub_region;
    }
}

/** Every manual crossing the physics model settled (walkable or sealed). */
export const modelVerdicts = [];

/** Every pocket this run dropped, so the count is derived and never typed. */
export const prunedPockets = [];

/** Every region this run dropped for having no door at all. */
export const droppedRegions = [];

/** Every LavaTrap lift this run added, so the count is derived and never typed. */
export const lavaTrapLifts = [];

/** Every ledger location this run gave a guard rule (OV.LOCATION_GUARDS). */
export const locationGuards = [];

/**
 * ⛓ The overlay's HAND inputs to the atlas rules, for the maze compile's input/output split (session
 * tile-rules-automation-r-a2): the exit terms (`OV.handExitTerms`) and the location terms (`OV.handLocationTerms`, over this
 * producer's ledger, named as deriveAtlas names its locations). Pure over `atlas`: no producer state is read, so it is the
 * same in any process, before or after a build.
 */
export function playthroughHandInputs(atlas) {
    const resolveCondition = (c) => analyzerOptions.resolveCondition(c);
    return {
        exitTerms: OV.handExitTerms(atlas, { resolveCondition, regionIdFor }),
        locationTerms: OV.handLocationTerms(R7_GOAL_LEDGER, { resolveCondition, nameOf: (row) => `${levelName(row.level)} - ${labelFor(row)}` }),
    };
}

/**
 * Every exit or location whose tile is reachable only THROUGH gated crossing
 * material — the binding carries the component, the rules row does NOT carry
 * the gate. A named PERMISSIVENESS bound, counted rather than assumed.
 */
export const permissiveBindings = [];

/** Every exit this run CHARGED its approach cost to (applyCrossingCostToBindings). */
export const crossingCharged = [];

/** ⛓ RULES burnable-trees — every departure charged its OWN cell because it sits inside an item-gated solid. */
export const sealedDoorsCharged = [];

/** ⛓ RULES waterfall-door — every departure charged the direction gate every way onto its tile pays. */
export const directionalDoorsCharged = [];

/** ⛓ RULES certifier-tail — every departure charged the conditions EVERY way onto its tile pays (`chargeNecessaryApproaches`). */
export const necessaryDoorsCharged = [];

/** ⛓ RULES obstacle-events — every departure charged the solids that alone open its model pocket. */
export const pocketDoorsCharged = [];
/** ⛓ RULES location-crossing — every LOCATION this run charged the item-gated solid it sits inside. */
export const sealedLocationsCharged = [];

/**
 * Every ARRIVAL exit standing on gated material whose approach cost was NOT
 * charged. The analyzer measures reach-TO, an arrival needs reach-FROM, and the
 * two differ across a one-way face — so this is the permissive side, counted.
 */
export const arrivalsUncharged = [];

/**
 * ⛓ RULES arrival-spawns — per region, per exit: "is this tile in the component the analyzer bound the exit
 * to?" (walkable in the transcription, same component). The approach cell of a door that cannot be stood on
 * must be on the door's own side, not across a wall in another sub-region.
 */
export const exitComponents = new Map();

function componentTestsFor(level, analysis) {
    const grid = gridFor(level);
    const { indexOf, components } = analysis.componentsResult;
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const byExit = new Map();
    for (const b of analysis.bindings) {
        if (b.kind !== 'exit') continue;
        const id = b.component?.id ?? null;
        byExit.set(b.id, ([tx, ty]) => {
            const gx = tx - ox;
            const gy = ty - oy;
            if (id === null || gx < 0 || gy < 0 || gx >= grid.width || gy >= grid.height) return false;
            const c = indexOf[gy * grid.width + gx];
            return c >= 0 && components[c].id === id;
        });
    }
    return byExit;
}

/** ⛓ RULES obstacle-events — each region's analysis from the last `buildPlaythroughAtlas` (its components). */
const regionAnalyses = new Map();

/**
 * ⛓⛓ RULES obstacle-events — **THE SAVED OBSTACLES AS AP EVENTS** (`flashPanel/seedlingObstacleEvents.js`
 * holds the schema and the why). The rows are the fidelity ARRIVAL census over THESE rooms (the delivered
 * set), so the set is derived, never typed; this function answers the three atlas-side questions:
 *   - DEPARTURE: the landing's door is `out_<door>` in its own level, and the atlas must connect it to
 *     `in_L<from>_<door>` in the landing's level (else a refusal by name);
 *   - PLACE, the obstacle's OPEN side: the sub-regions touching the solid's footprint, less the pocket the
 *     back door (the landing level's door to `from`, the in-order way on) stands in — the side the player
 *     breaks it from before ever using the edge. One answer or a refusal by name; an unsplit level has one;
 *   - RULE: the solid's own crossing cost as this generator prices it (the transcription + the overlay), so
 *     the event costs what crossing the obstacle costs; none (a rock-placement puzzle) = True_.
 * Run after `buildPlaythroughAtlas(…)` on the document it returned.
 */
export function playthroughObstacleEvents(doc, { rows = arrivalCensusRows(), departures = departuresLandingAt } = {}) {
    const regionOf = (id) => doc.regions.find((r) => r.region_id === id);
    const entityOf = (level, { cls, x, y }) => {
        const e = (level.entities ?? []).find((en) => en.type === cls && en.x === x && en.y === y);
        if (!e) throw new Error(`obstacle events: L${level.level} has no ${cls}@${x},${y}`);
        return e;
    };
    const rowOf = (entity, level) => {
        const base = SEM.entitySemantics(entity);
        return entityOverride(entity, base, level) ?? base;
    };
    return deriveObstacleEvents(rows, {
        // ⛓ ER E4a: every departure the doc lands on this landing (`departuresLandingAt`), not its vanilla door.
        departure: (L) => departures(doc, L, 'obstacle events'),
        place: (row, solid) => {
            const regionId = regionIdFor(row.flag.level);
            const region = regionOf(regionId);
            if (!region) throw new Error(`obstacle events: ${regionId} is not in the atlas`);
            const subs = region.subgraph?.sub_regions;
            if (!subs) return { region_id: regionId, side: apRegionName(regionId), across: [] };
            const level = levelOf(row.flag.level);
            const grid = gridFor(level);
            const analysis = regionAnalyses.get(regionId);
            const { indexOf, components } = analysis.componentsResult;
            const ox = grid.origin?.x ?? 0;
            const oy = grid.origin?.y ?? 0;
            const componentAt = ([x, y]) => {
                const gx = x - ox;
                const gy = y - oy;
                if (gx < 0 || gy < 0 || gx >= grid.width || gy >= grid.height) return null;
                const i = indexOf[gy * grid.width + gx];
                return i >= 0 && subs.includes(components[i].id) ? components[i].id : null;
            };
            const entity = entityOf(level, solid);
            const tiles = SEM.entityClaims(entity, rowOf(entity, level), { pixelMaskFootprints: true }).map((c) => c.tile);
            const own = new Set(tiles.map(([x, y]) => `${x},${y}`));
            const touching = new Set();
            for (const [x, y] of tiles) {
                for (const n of [[x, y - 1], [x - 1, y], [x + 1, y], [x, y + 1]]) {
                    if (own.has(`${n[0]},${n[1]}`)) continue;
                    const c = componentAt(n);
                    if (c) touching.add(c);
                }
            }
            const backDoors = (level.entities ?? []).filter((e) => LINK_TAGS.includes(e.type)
                && Number(e.attrs?.to) === row.landing.from).map((e) => outExitId(e));
            const behind = new Set(analysis.bindings.filter((b) => b.kind === 'exit' && backDoors.includes(b.id))
                .map((b) => b.component?.id).filter(Boolean));
            const open = [...touching].filter((c) => !behind.has(c));
            const side = open.length > 0 ? open : [...touching];
            if (side.length !== 1) {
                throw new Error(`obstacle events: ${row.solid} in ${regionId} has ${side.length} open side(s) `
                    + `[${side.join(', ')}] (touching [${[...touching].join(', ')}], back door pocket [${[...behind].join(', ')}])`);
            }
            return {
                region_id: regionId, sub_region: side[0], side: apRegionName(regionId, side[0]),
                across: [...touching].filter((c) => c !== side[0]).sort().map((c) => apRegionName(regionId, c)),
            };
        },
        rule: (row, solid) => {
            const level = levelOf(row.flag.level);
            const r = rowOf(entityOf(level, solid), level);
            if (r?.kind !== 'gated' || r.condition == null) return null;
            const rule = analyzerOptions.resolveCondition(r.condition);
            if (!rule) throw new Error(`obstacle events: ${row.solid}'s condition does not resolve to items`);
            return rule;
        },
    });
}

/**
 * ⛓⛓ RULES lock-events — **THE LATCHING LOCKS AS AP EVENTS** (`flashPanel/seedlingObstacleEvents.js`
 * `deriveLockEvents` holds the schema and the why). The rows are the analyzer's `latch_projection` from the
 * last `buildPlaythroughAtlas` (the internal exits whose rule changes when each latched cell is priced as its
 * lock's event), so the set is derived: a lock no return crosses mints nothing. This answers the atlas-side
 * questions:
 *   - PLACE: the ONE component the analyzer saw OPEN the lock (its `latches` openers; several = a refusal by
 *     name), and `across` = the other sub-regions its footprint touches;
 *   - RULE: Or over that opener's condition sets, resolved as every crossing is (the key, and whatever the
 *     step into the lock crossed);
 *   - ACTION: the census's `FLAG_ACTIONS` row for the class.
 * The atlas keeps RULES (A)'s rows; the compiler swaps them (`internalExitRules`, refused when a row moved).
 */
export function playthroughLockEvents(doc, { existing = [] } = {}) {
    const projection = [];
    for (const [regionId, analysis] of regionAnalyses) {
        for (const row of analysis.latch_projection ?? []) projection.push({ region_id: regionId, ...row });
    }
    const regionOf = (id) => doc.regions.find((r) => r.region_id === id);
    const locksOfRegion = (regionId) => latchLocksOf(levelOf(regionOf(regionId).map_ref));
    const tilesOf = (lock, regionId) => [...locksOfRegion(regionId)].filter(([, l]) => l === lock)
        .map(([k]) => k.split(',').map(Number));
    const openersOf = (lock, regionId) => tilesOf(lock, regionId)
        .flatMap(([x, y]) => regionAnalyses.get(regionId).latches?.get(`latch:${x},${y}`) ?? []);
    const derived = deriveLockEvents(projection, {
        existing,
        lockOf: (name, regionId) => [...locksOfRegion(regionId).values()].find((l) => l.name === name),
        place: (lock, regionId) => {
            const region = regionOf(regionId);
            const subs = region.subgraph?.sub_regions ?? [];
            const from = [...new Set(openersOf(lock, regionId).map((o) => o.from))];
            if (from.length !== 1 || !subs.includes(from[0])) {
                throw new Error(`lock events: ${lock.name} in ${regionId} is opened from [${from.join(', ')}] — `
                    + `one sub-region of [${subs.join(', ')}] was expected`);
            }
            const { indexOf, components } = regionAnalyses.get(regionId).componentsResult;
            const grid = gridFor(levelOf(region.map_ref));
            const own = new Set(tilesOf(lock, regionId).map(([x, y]) => `${x},${y}`));
            const touching = new Set();
            for (const [x, y] of tilesOf(lock, regionId)) {
                for (const [nx, ny] of [[x, y - 1], [x - 1, y], [x + 1, y], [x, y + 1]]) {
                    if (own.has(`${nx},${ny}`) || nx < 0 || ny < 0 || nx >= grid.width || ny >= grid.height) continue;
                    const i = indexOf[ny * grid.width + nx];
                    if (i >= 0 && subs.includes(components[i].id)) touching.add(components[i].id);
                }
            }
            return {
                region_id: regionId, sub_region: from[0], side: apRegionName(regionId, from[0]),
                across: [...touching].filter((c) => c !== from[0]).sort().map((c) => apRegionName(regionId, c)),
            };
        },
        rule: (lock, regionId) => {
            const ways = openersOf(lock, regionId).flatMap((o) => o.conditionSets).map((set) => {
                const parts = set.map((c) => analyzerOptions.resolveCondition(c));
                if (parts.some((p) => !p)) return null;
                // ⛓ rules-ap-chest-solid: an opener whose step costs nothing (an AP chest reached free on its probe side) is
                // the event's True_ — the event is still placed in that one sub-region, so it is earned by being there.
                return parts.length === 0 ? { rule: 'True_' } : simplifyRule(parts.length === 1 ? parts[0] : { rule: 'And', children: parts });
            });
            if (ways.some((w) => w === null)) throw new Error(`lock events: ${lock.name}'s opening cost does not resolve to items`);
            return simplifyRule(ways.length === 1 ? ways[0] : { rule: 'Or', children: ways });
        },
        action: (cls) => ({ verb: FLAG_ACTIONS[cls]?.action ?? null, item: FLAG_ACTIONS[cls]?.item ?? null }),
    });
    return { ...derived, credits: encounterLockCredits(derived.events) };
}

/**
 * ⛓⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three": L60) — **AN ENCOUNTER LOCK'S EVENT, EARNED ACROSS IT.**
 * A latched encounter lock whose room a side clears only ACROSS the shut lock (`encounterLocksOf`: verdict `across`, with
 * `through.event` — a side clears it too and its tag records the clear) is cleared from that side by the arms that pass a
 * Solid (`throughCondition`; the game: L60 from r5c9, the Ghost Spear alone, tick 479 of the slice rules-strict-walkins).
 * The flag it records is the same one, so the event gets a CREDIT (`eventCreditAt`) in the sub-region the across side's
 * player stands in (the cell behind each step into the lock), at those arms, when that is not the event's own place.
 * The same grades the maze reads (`playthroughEncounterLockOpeners`). Read off the census, never a level list; a step
 * whose stand cell no sub-region holds is refused by name.
 */
function encounterLockCredits(events) {
    const credits = [];
    for (const ev of events) {
        const o = ev.fields.obstacle;
        const level = levelOf(o.level);
        const row = level && encounterLocksOf(level).find((r) => r.tag === o.tag && r.cls === o.class && r.x === o.x && r.y === o.y);
        if (!row?.through?.event) continue;
        const rule = analyzerOptions.resolveCondition(throughCondition(row.through));
        if (!rule) throw new Error(`encounter lock credits: ${ev.name}'s across-the-cut arms do not resolve to items`);
        const subs = new Set();
        for (const side of row.sides.filter((s) => s.verdict === 'across')) {
            for (const { tile: [tx, ty], dir } of side.steps) {
                const [dx, dy] = ENCOUNTER_DIRS[dir];
                const sub = analyzerSubRegionAt(ev.region_id, o.level, [tx - dx, ty - dy]);
                if (sub === null) throw new Error(`encounter lock credits: ${ev.name}'s across step from (${tx - dx},${ty - dy}) stands in no sub-region`);
                subs.add(sub);
            }
        }
        for (const sub of [...subs].filter((s) => s !== ev.sub_region).sort()) {
            credits.push(eventCreditAt(ev, { region_id: ev.region_id, sub_region: sub, side: apRegionName(ev.region_id, sub) }, rule));
        }
    }
    return credits;
}

/**
 * ⛓⛓ RULES l38-button-event — **THE CROSS-ROOM BUTTON PRESSES AS AP EVENTS** (`flashPanel/seedlingObstacleEvents.js`
 * `deriveButtonEvents` holds the schema and the why). The rows are every cross-room `ButtonRoom` of the delivered
 * map (`crossRoomButtonsOf`), so the set is derived; this answers the atlas-side questions:
 *   - EFFECT: what a cleared tag does to the target, from the model's `PERSISTENCE_RESPONSE`;
 *   - PRICED BY THE BUTTON: the overlay rules the target FREE with the cross-level openers and NOT without them
 *     (`OV.lockRuling`'s cross-level arm) — the one ruling that assumed the press;
 *   - PLACE: the presser's sub-region (the component its tile is in; none = a refusal by name);
 *   - KILLS (RULES darktrap-events): a target solid in neither state whose clear removes other bodies — a model
 *     `LightPole` (`pressResponders`, as3 `LightPole`) not `invert`ed, whose light then reaches the level's census
 *     `DarkTrap`s (`poleLightReaches`). Those bodies are the barrier; `inRoom` is the pole's own arm
 *     (`POLE_LIGHT_ARM`: a Spear thrust), and every gate is `Or(<event>, <arm>)`;
 *   - GATES, measured on the physics model: for every game landing into the target's level, the box's flood with
 *     the barrier standing (the default build: the flag held — the target itself, or the killed bodies' contact
 *     rects, `modelFloodTiles`' `avoid`) against the level without it (the build once the flag is cleared). A
 *     landing whose standing flood is strictly smaller is CUT OFF by the barrier. The cut-off landings group into
 *     the barrier's SIDES (landings whose standing floods share a tile). A side is a POCKET when it holds no
 *     location and no kill-lock body, borders no item crossing (⛓ RULES l63-darktrap: a `gated`/`directional` cell
 *     is another way out), stays in one sub-region, and every door of it — the landings' departures and
 *     the `out_` exits standing in it — connects ONE outside AP region: then crossing the barrier is exactly
 *     entering or leaving the pocket (a round trip into a location-free dead end is the one walk the gate
 *     forbids that the game allows, and it gains nothing). Its doors cost the event. One side: it must be a pocket
 *     (L38's plug: the landing sealed in 2 tiles). Several sides (a darktrap cutting its room in two, both halves
 *     with landings): the pockets are gated and at least one side must not be one. Refused by name: one side that
 *     is not a pocket, several sides of which none or all are pockets (the crossing would be internal: an atlas
 *     split, not a gate), or a barrier that cuts off no landing;
 *   - CREDITS (⛓ rules-pole-credits, ⚖ the maintainer 2026-12-22 "Fix it"): a pole a press lights is also lit by a thrust in its
 *     own room, which writes the same flag (`LightPole.as:94-97`), so the event is earned there too, at `POLE_LIGHT_ARM`,
 *     in every sub-region the thrust is always possible from (`strikePlaces`). `strikes` lists, per pole, those places and
 *     the sub-regions that hold a stance but earn nothing, with why.
 * The atlas carries NO event or gate (a rules-layer projection, as for the obstacle and lock events).
 */
export function playthroughButtonEvents(doc, { existing = [], departures = departuresLandingAt } = {}) {
    const B = barrierAnalysis(doc, { departures });
    const { entityOf, killsOf } = B;
    const ruling = (t, crossLevelOpeners) => OV.overlayEntitySemantics(entityOf(t), SEM.entitySemantics(entityOf(t)), {
        level: t.level, crossLevelOpeners, groupOpeners: GROUP_OPENERS, scriptOpeners: SCRIPT_OPENERS, killLocks: KILL_LOCKS, blockHolders: BLOCK_HOLDERS,
    });
    const latch = inRoomLatchAnalysis(doc);
    const strikes = [];
    const derived = deriveButtonEvents([...crossRoomButtonsOf(MAP), ...inRoomLatchButtonsOf(MAP)], {
        existing,
        effect: (t) => (t.inRoom ? latch.effect(t) : persistenceEffect(t, PERSISTENCE_RESPONSE[t.type])),
        kills: (t) => {
            if (t.inRoom) return null;
            const k = killsOf(t);
            return k && { bodies: k.map((b) => b.id), why: B.killsWhy(k) };
        },
        inRoom: (t) => (!t.inRoom && killsOf(t) ? B.arm : null),
        pricedByButton: (t) => {
            if (t.inRoom) return latch.pricedByButton(t);
            const k = killsOf(t);
            if (k) {
                // The rules price a crossing through a body free when the overlay rules the body OPEN — then nothing
                // in the rules asks whether the pole was lit.
                // (The overlay answers only what it overrides; the rest is the base semantics.)
                const kinds = k.map((b) => {
                    const body = { level: t.level, type: b.type, x: b.x, y: b.y };
                    return (ruling(body, CROSS_LEVEL_OPENERS) ?? SEM.entitySemantics(entityOf(body)))?.kind ?? 'no ruling';
                });
                return { free: kinds.every((x) => x === 'open'), why: `the killed bodies are ruled [${kinds.join(', ')}]` };
            }
            const withButton = ruling(t, CROSS_LEVEL_OPENERS);
            const without = ruling(t, new Set());
            return {
                free: withButton?.kind === 'open' && without?.kind !== 'open',
                why: `with the button: ${withButton?.kind ?? 'no ruling'}; without: ${without?.kind ?? 'no ruling'}`,
            };
        },
        place: (p) => {
            const regionId = regionIdFor(p.level);
            const region = B.regionOf(regionId);
            if (!region) throw new Error(`button events: ${regionId} is not in the atlas`);
            const subs = region.subgraph?.sub_regions;
            if (!subs) return { region_id: regionId, side: apRegionName(regionId) };
            const c = B.subRegionAt(regionId, p.level, B.tileOf(p));
            if (!c || !subs.includes(c)) {
                throw new Error(`button events: L${p.level} buttonroom@${p.x},${p.y} stands in no sub-region of ${regionId} `
                    + `(tile [${B.tileOf(p)}]) — where the event sits cannot be said`);
            }
            return { region_id: regionId, sub_region: c, side: apRegionName(regionId, c) };
        },
        // ButtonRoom.update: any body on it presses it — standing in its sub-region is the whole cost.
        reach: () => null,
        // A pole's doors carry their `arm` (⛓ RULES l63-darktrap: the Spear way only where a stance stands).
        // ⛓ RULES l20-button-latch: an in-room latch's gates are the internal crossings through its target.
        gates: (t, eventName) => (t.inRoom ? latch.gates(t) : B.barrierCut(t, eventName).pockets.flatMap((v) => v.doors)),
        // ⛓ rules-pole-credits: a pole a press lights is lit by its own room's thrust too: the same flag, at the strike's rule.
        credits: (t, eventName) => {
            if (t.inRoom || !killsOf(t)) return [];
            const { credited, uncredited } = B.strikePlaces(t);
            strikes.push({ event: eventName, credited: credited.map((c) => c.side), uncredited });
            return credited.map((place) => ({ ...place, reach: B.arm, action: { verb: POLE_LIGHT_ARM.verb, item: POLE_LIGHT_ARM.item } }));
        },
    });
    return { ...derived, strikes };
}

/**
 * ⛓⛓ RULES l20-button-latch — **AN IN-ROOM LATCHING PRESS AS AN AP EVENT, THROUGH THE CROSS-ROOM PATH.** The rows are
 * `inRoomLatchButtonsOf(MAP)` (every `room == -1` ButtonRoom with a tag: the press clears its OWN tag and its `check()`
 * re-publishes the group on every build, so the opening is durable — law 1 of the overlay). `deriveButtonEvents` mints
 * the event (`flag:L<level>:<the button's tag>`, side = the button's sub-region, `action.presser`) exactly as for a
 * cross-room press; this answers the three questions that differ in-room:
 *   - EFFECT: a target the model answers `lock-despawn` (a `Lock`: `set activate(true)` fades it and `turnOff()` types
 *     it `""`, `Lock.as:activationStep`) handed `activate = true` (`publish`, `!flip`) → 'opens'; anything else → null;
 *   - PRICED BY THE BUTTON: the target's group has NO other in-level opener (`OV.isLatchingOpener`/`isHoldingOpener`
 *     over the level's `tset` group) — with two, crossing it is an `Or` of their events, which this does not state;
 *   - GATES: the analyzer's crossings of the target's region whose EVERY way steps through the target's tiles (the
 *     lock separates them), as the atlas's internal exit rows in that direction (`internalExitGates`: the compiler ANDs
 *     the event onto whatever the row already costs). A target no crossing passes through (the overlay rules it OPEN
 *     and the analyzer folded it, or it walls nothing) gates nothing, but its press still MINTS the event, with no gate
 *     (session tile-lay-l40-latches: the maze world lays the press as a latch location, so the AP layer holds it — today
 *     L40's three presses, by census). Every target of one press shares the press's one event.
 */
function inRoomLatchAnalysis(doc) {
    const regionOf = (id) => doc.regions.find((r) => r.region_id === id);
    const entityAt = (level, type, x, y) => (levelOf(level)?.entities ?? []).find((e) => e.type === type && e.x === x && e.y === y);
    const tilesOf = (t) => {
        const e = entityAt(t.level, t.type, t.x, t.y);
        const sem = SEM.entitySemantics(e);
        const claimed = SEM.entityClaims(e, sem, { pixelMaskFootprints: true }).map((c) => c.tile);
        return new Set((claimed.length ? claimed : [[Math.floor(t.x / TILE), Math.floor(t.y / TILE)]]).map(([x, y]) => `${x},${y}`));
    };
    return {
        // ⛓ R-A5: the classes a group publish opens are `OV.isPublishOpenedLock` (RockLock too: `RockLock.as:40-46,56-66`), the
        // same predicate the overlay's in-room press rule names its event by; `lock-despawn` alone missed RockLock.
        effect: (t) => ((PERSISTENCE_RESPONSE[t.type] === 'lock-despawn' || OV.isPublishOpenedLock(t.type)) && t.publish === true
            ? { effect: 'opens', why: 'a Lock handed activate = true by its latching group (ButtonRoom.as:79-89, Lock.as:activationStep)' }
            : { effect: null, why: `${t.type}: not a Lock opened by the group's publish (response '${PERSISTENCE_RESPONSE[t.type]}', publish ${t.publish})` }),
        pricedByButton: (t) => {
            const others = (levelOf(t.level)?.entities ?? []).filter((e) => Number(e.attrs?.tset) === t.tset
                && (OV.isLatchingOpener(e) || OV.isHoldingOpener(e)) && !(e.type === 'buttonroom' && Number(e.attrs?.tag) === t.tag));
            return others.length === 0
                ? { free: true, why: 'the group\'s ONLY in-level opener is this press' }
                : { free: false, why: `the group has other openers [${others.map((e) => `${e.type}@${e.x},${e.y}`).join(', ')}]` };
        },
        gates: (t) => {
            const regionId = regionIdFor(t.level);
            const region = regionOf(regionId);
            const analysis = regionAnalyses.get(regionId);
            const rows = region?.subgraph?.internal_exits ?? [];
            if (!analysis || rows.length === 0) return [];
            const tiles = tilesOf(t);
            const out = [];
            for (const c of analysis.crossings) {
                if (c.free || c.conditionSets.length === 0) continue;
                if (!c.conditionSets.every((w) => w.tiles.some(([x, y]) => tiles.has(`${x},${y}`)))) continue;
                // ⛓ R-A4 — a crossing whose EVERY way the grid already charges with this press's own event (the overlay
                // prices such a lock as exactly its press, `IN_ROOM_PRESS_LOCK`, since R-A5 by rule) already requires it: ANDing the
                // event again would only spell `And(e, e)`. A way without it keeps the gate (the producer's "not gated: the
                // departure already requires" idiom, `ruleImplies`).
                const press = obstacleEventName({ level: t.level, tag: t.tag, cls: t.type, x: t.x, y: t.y });
                if (crossingPaysPress(c.conditionSets, press, (k) => analyzerOptions.resolveCondition(k))) continue;
                const row = rows.find((r) => (r.from === c.from && r.to === c.to) || (r.bidirectional === true && r.from === c.to && r.to === c.from));
                if (row) out.push({ region_id: regionId, from: c.from, to: c.to });
            }
            return out;
        },
    };
}

/**
 * ⛓⛓ RULES l63-darktrap — **THE POLES ONLY THE ROOM'S OWN SPEAR LIGHTS, AS AP EVENTS** (`flashPanel/seedlingObstacleEvents.js`
 * `deriveInRoomPoleEvents` holds the schema and the why). The rows are `inRoomPolesOf(MAP)`; the barrier, its sides
 * and pockets are the cross-room presses' (`barrierAnalysis`), and the stances decide the rest:
 *   - GATES: each pocket's doors, a door INTO the pocket with the arm when the pocket holds a stance, a door OUT of it
 *     (reached by crossing from the far side) with the arm when the far side does — ⛓ RULES l63-pole-crossings: and
 *     with the Ghost Sword swing's arm (`POLE_GHOST_ARM`) when that side holds no thrust stance but a swing one;
 *   - PLACE: where a stance stands, in this order — the far side's sub-region when the far side holds one (the pocket
 *     is entered from outside only with the event, so the event is lit from beyond the barrier); else a stance on
 *     NEITHER side, elsewhere in the room (L101's pole is lit through a wall from its r4c2 column — the vanilla
 *     route to L109); else the pocket's ONE outside sub-region, whose door is the only way to the pocket's stance
 *     (placing it in the pocket's own sub-region would let the far side, which holds no stance, collect it). ONE
 *     place: a stance in another sub-region is a way the rules drop, never one they add (the safe direction).
 *     REACH = the arm. Refused by name: no stance anywhere, pockets that disagree on the place, or stances of one
 *     rank spanning sub-regions.
 * The atlas carries NO event or gate.
 */
export function playthroughInRoomPoleEvents(doc, { existing = [], departures = departuresLandingAt } = {}) {
    const B = barrierAnalysis(doc, { departures });
    return deriveInRoomPoleEvents(inRoomPolesOf(MAP), {
        existing,
        kills: (p) => {
            const k = B.killsOf(p);
            return k && { bodies: k.map((b) => b.id), why: B.killsWhy(k) };
        },
        arm: B.arm,
        action: { verb: POLE_LIGHT_ARM.verb, item: POLE_LIGHT_ARM.item },
        cut: (p, eventName) => {
            const { pockets } = B.barrierCut(p, eventName);
            const places = pockets.map((v) => {
                const regionId = regionIdFor(p.level);
                for (const [subs, where] of [[v.farStanceSubs, 'beyond the barrier'], [v.elsewhereSubs, 'on neither side of it']]) {
                    if (subs.length > 1) {
                        throw new Error(`in-room pole events: ${eventName}'s stances ${where} span sub-regions `
                            + `[${subs.join(', ')}] — where the event sits cannot be said`);
                    }
                    if (subs.length === 1) return { region_id: regionId, sub_region: subs[0], side: apRegionName(regionId, subs[0]) };
                }
                if (v.pocketStances.length === 0) {
                    throw new Error(`in-room pole events: ${eventName} — no tile of its room is a stance `
                        + '(no Spear thrust reaches the pole), so nothing lights it');
                }
                const outside = v.outsideSubs;
                if (outside.length !== 1) {
                    throw new Error(`in-room pole events: ${eventName}'s pocket opens on [${outside.map((o) => o.side).join(', ')}], `
                        + 'not one outside sub-region — where the event sits cannot be said');
                }
                return outside[0];
            });
            const keyOf = (x) => `${x.region_id}|${x.sub_region ?? ''}`;
            if (new Set(places.map(keyOf)).size !== 1) {
                throw new Error(`in-room pole events: ${eventName}'s pockets disagree on where it is lit `
                    + `[${places.map((x) => x.side).join(', ')}]`);
            }
            // ⛓⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three": L101) — the pocket's doors and its stances,
            // read against the REST of the pocket's sub-region (`pocketSeal`).
            const place = places[0];
            const has = { rule: 'Has', args: { item_name: eventName } };
            // ⛔ LANDED ONLY WITH A CREDIT (the brief's restriction: a rule outside the licensed rows does not land). A door is
            // freed only on a pocket that also gets a credit — the witnessed class, L101: lit from inside the pocket, placed
            // in another sub-region. A pocket whose own sub-region already holds the event (L65's, placed beyond it in r0c8)
            // passes the same test unwitnessed: its doors keep their gates and are listed as `unlanded`.
            const gates = [];
            const freed = [];
            const unlanded = [];
            const credits = [];
            for (const v of pockets) {
                const seal = pocketSeal(B, regionIdFor(p.level), v, place, has);
                for (const g of v.doors) {
                    const why = seal.doorFree(g);
                    if (why && seal.credit) freed.push({ region_id: g.region_id, exit_id: g.exit_id, why });
                    else gates.push(g);
                    if (why && !seal.credit) unlanded.push({ region_id: g.region_id, exit_id: g.exit_id, why });
                }
                if (seal.credit) credits.push(seal.credit);
            }
            return { place, reach: B.arm, gates, freed, unlanded, credits };
        },
    });
}

/** Does `rule` imply `want` (both rules.json rules, read structurally: `And` needs every child, `Or` any)? Sound, not complete. */
export function sealImplies(rule, want) {
    if (!rule || !want) return false;
    if (want.rule === 'True_') return true;
    if (want.rule === 'And') return want.children.every((w) => sealImplies(rule, w));
    if (rule.rule === 'And' && rule.children.some((c) => sealImplies(c, want))) return true;
    if (rule.rule === 'Or') return rule.children.length > 0 && rule.children.every((c) => sealImplies(c, want));
    if (want.rule === 'Or') return want.children.some((w) => sealImplies(rule, w));
    return rule.rule === 'Has' && want.rule === 'Has' && rule.args.item_name === want.args.item_name
        && (rule.args.count ?? 1) >= (want.args.count ?? 1);
}

/**
 * ⛓⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three": the L101 stairs free, the pole creditable from r4c9) —
 * **WHAT A POCKET'S DOORS AND STANCES COST, AGAINST THE REST OF ITS SUB-REGION.** The barrier's door gates
 * (`deriveInRoomPoleEvents`) are charged on the AP region, which can be more than the pocket: L101's pocket (the L102 stairs,
 * tiles (9,4)–(9,6)) is part of r4c9, whose other part lies beyond the DarkTrap. The game: arriving at the pocket and
 * walking back to the stairs crosses no barrier (slice rules-strict-walkins, 2/2, nothing held, the pole unlit), and a
 * thrust from the pocket lights the pole (tick 18). The gate is still owed wherever the rest of the sub-region could be
 * reached by it, so it is dropped only when that rest is shut by the rules themselves:
 *   - a door INTO the pocket (arriving in it) is free when every way OUT of the sub-region that does not stand in the
 *     pocket — its internal crossings, its `out_` doors beyond, its locations — already costs what crossing the barrier
 *     from the pocket costs (the door's own gate; `sealImplies`): nothing beyond is cheaper than lighting the pole first;
 *   - a door OUT of the pocket is free when every way INTO the sub-region that does not land in the pocket comes with
 *     the event: its rule implies the door's gate, or it is an internal crossing from the event's own place that implies
 *     the event's reach (so the event was earnable where it came from). A landing beyond the barrier is no such way;
 *   - a CREDIT (`eventCreditAt`) stands in the pocket's sub-region, at the arm, when the pocket holds a thrust stance, that
 *     sub-region is not the event's place, and the second condition holds for `Has(<event>)` (no one stands beyond in
 *     it without having earned the event already: the far part holds no stance).
 * Read off the atlas's own rows (internal crossings, doors, locations), never a level list. ⚠ The compile may still
 * rewrite those rows (gates AND onto them; a derived-rule table row replaces one): the premise is read here, not
 * re-checked on the compiled rules — the slice's census reads the compiled crossings (L101: r4c2 <-> r4c9 unchanged).
 * @returns {{doorFree:(door:object) => string|null, credit:object|null}}
 */
export function pocketSeal(B, regionId, v, place, has) {
    const region = B.regionOf(regionId);
    const sub = v.sub;
    const inPocket = (tile) => Array.isArray(tile) && v.tiles.has(B.key(tile));
    const T = { rule: 'True_' };
    const outDoors = new Set((region.exits ?? []).filter((e) => e.exit_id.startsWith('out_') && inPocket(e.entrance_tile))
        .map((e) => `${regionId}/${e.exit_id}`));
    // The rest of the sub-region: the ways in that do not land in the pocket, and the ways out (and locations) not in it.
    const waysIn = [];
    const waysOut = [];
    if (sub !== null) {
        for (const r of region.subgraph?.internal_exits ?? []) {
            for (const [from, to] of [[r.from, r.to], ...(r.bidirectional ? [[r.to, r.from]] : [])]) {
                if (to === sub && from !== sub) waysIn.push({ what: `${from} -> ${to}`, from, rule: r.access_rule ?? T });
                if (from === sub && to !== sub) waysOut.push({ what: `${from} -> ${to}`, rule: r.access_rule ?? T });
            }
        }
        for (const e of region.exits ?? []) {
            if (e.sub_region !== sub || inPocket(e.entrance_tile)) continue;
            if (e.exit_id.startsWith('in_')) waysIn.push({ what: `the landing ${e.exit_id}`, from: null, rule: T });
            else waysOut.push({ what: `the door ${e.exit_id}`, rule: e.access_rule ?? T });
        }
        for (const loc of region.locations ?? []) {
            if (inPocket(loc.tile) || B.subRegionAt(regionId, region.map_ref, loc.tile) !== sub) continue;
            waysOut.push({ what: `the location ${loc.name}`, rule: loc.access_rule ?? T });
        }
    }
    const placedHere = place.region_id === regionId;
    const credited = (gate) => (sub === null ? ['the pocket stands in no sub-region'] : waysIn
        .filter((w) => !sealImplies(w.rule, gate) && !(placedHere && w.from === place.sub_region && sealImplies(w.rule, B.arm)))
        .map((w) => `${w.what} enters ${sub} without the event`));
    const shut = (gate) => (sub === null ? ['the pocket stands in no sub-region'] : waysOut
        .filter((w) => !sealImplies(w.rule, gate)).map((w) => `${w.what} leaves ${sub} for less than ${JSON.stringify(gate)}`));
    const gateOf = (g) => (!g.arm ? has : { rule: 'Or', children: [has, g.armRule ?? B.arm] });
    const doorFree = (g) => {
        const gate = gateOf(g);
        const out = outDoors.has(`${g.region_id}/${g.exit_id}`);
        const blockers = out ? credited(gate) : shut(gate);
        return blockers.length > 0 ? null
            : out ? `every way into ${sub} beyond the pocket brings the event` : `everything of ${sub} beyond the pocket costs ${JSON.stringify(gate)}`;
    };
    const credit = v.pocketStances.length > 0 && sub !== null && !(placedHere && place.sub_region === sub) && credited(has).length === 0
        ? { region_id: regionId, sub_region: sub, side: apRegionName(regionId, sub) } : null;
    return { doorFree, credit };
}

/**
 * ⛓⛓ RULES l63-pole-crossings — **A STRUCK BLOCK'S CROSSING, PRICED BY ITS PUSH PATHS.** The transcription claims a
 * fire/spear block's start cell as a crossing gated on its push item; the analyzer joins the sub-regions on either side
 * with that item and nothing else. `seedlingBlockPaths.blockCrossingCost` holds the model and the why: a block stops at
 * a body that never moves and cannot be killed by a hit (the model's combat rows: `aggro.kind` static, `speed` 0, `kill`
 * null — a DarkTrap), so a crossing whose only way pushes the block onto one needs that body GONE, which only the light
 * of a pole that kills it does (`poleKillsOf`): that pole's event. Per pushable whose start cell borders two
 * sub-regions, per direction of the atlas row between them, the Pareto-minimal stopper sets the crossing needs; a
 * direction that needs one is gated `Or` over them (`internalExitGates`, ANDed onto that one direction by the compiler,
 * so the atlas row is not edited). The stances are the push action's weapon footprint (`deriveWeaponFootprint`); a
 * walk-in block (no item) claims no crossing and is not read, and a room with no stopper is left to the claim (named).
 * Refused by name: a row between the two sides whose rule is not the push item's (another crossing joins them too),
 * a stopper whose body is not one tile, and a direction no stopper set opens (the model and the analyzer disagree).
 * ⛓ RULES rules-block-stoppers: the cases are `playthroughBlockCrossingCases` and the stoppers `playthroughBlockStoppers`,
 * shared with `census-seedling-block-stoppers.mjs`, which measures the bodies left out (killable or mobile): none moves a
 * price here (L65's one mobile Bob is game-witnessed, `probe-seedling-l65-bob-block.mjs`).
 */
export function playthroughBlockCrossings(doc, { events = [] } = {}) {
    const minted = new Set(events.map((e) => e.name));
    const internalExitGates = [];
    const notes = [];
    for (const room of playthroughBlockCrossingCases(doc)) {
        const { level, grid, tileTypes, pushables } = room;
        const stoppers = playthroughBlockStoppers(level, minted);
        // ⛓ RULES rules-l40-bk2-witness: the room's OTHER pushables are Solid bodies to a struck block (`blockPushSearch`'s
        // `bodies`), and a Pulser can shove a fire block where the player's own push cannot (`playthroughPulserShoves`).
        const allBlocks = (level.entities ?? []).filter((e) => PUSHABLE_KINDS[e.type]);
        const shoves = playthroughPulserShoves(level, grid, minted);
        // No stopper and no other body in the room: the transcription's claim is all a push could cost here (this
        // derivation adds nothing).
        if (stoppers.length === 0 && allBlocks.length < 2) { notes.push(`L${level.level}: ${pushables.length} struck block(s), no stopper`); continue; }
        for (const c of room.cases) {
            if (c.note) { notes.push(c.note); continue; }
            const { label, from, to, row, pushRule } = c;
            if (!row) { notes.push(`${label}: no internal exit ${from} -> ${to}`); continue; }
            // A hand ruling may make the row STRICTLY STRONGER (`applyHandRulings`: an And that keeps the push item).
            const rowRule = row.access_rule;
            const keepsPush = JSON.stringify(rowRule) === JSON.stringify(pushRule)
                || (rowRule?.rule === 'And' && rowRule.children.some((k) => JSON.stringify(k) === JSON.stringify(pushRule)));
            if (!keepsPush) {
                throw new Error(`block crossings: ${label}'s crossing ${room.regionId} ${from} -> ${to} is priced `
                    + `${JSON.stringify(row.access_rule)}, not its push item's ${JSON.stringify(pushRule)} — another crossing joins the sides`);
            }
            const bodies = allBlocks.filter((e) => e !== c.entity)
                .map((e) => Math.floor(e.y / TILE) * grid.width + Math.floor(e.x / TILE));
            const cost = blockCrossingCost(grid, {
                block: c.block, stances: c.stances, stoppers, bodies, tileTypes, keyOf: SEM.conditionKey, held: c.held,
            }, c.start, c.goal);
            if (cost.refused) throw new Error(`block crossings: ${label} ${from} -> ${to}: ${cost.refused}`);
            if (cost.sets.length === 0) {
                // A near side the player only ever enters THROUGH this block's cell (no location, no door, no other way in):
                // nobody stands there with the block at its start, so the case prices nothing (named, not refused).
                if (sealedBehindBlock(room, c)) { notes.push(`${label}: ${from} -> ${to}: ${from} is entered only through the block's cell — nothing to price`); continue; }
                // The player's own push cannot open it: a Pulser's shove may (priced by the events its activator walk needs).
                const others = room.cases.filter((o) => o.entity === c.entity && o.from !== from && o.start !== undefined).map((o) => o.start);
                const shove = pulserCrossing(grid, c, shoves, { stoppers, bodies, tileTypes, others });
                if (shove.refused) throw new Error(`block crossings: ${label} ${from} -> ${to}: ${shove.refused}`);
                if (shove.sets.length === 0) {
                    throw new Error(`block crossings: ${label} ${from} -> ${to}: no stopper set and no Pulser shove opens the crossing `
                        + `the analyzer prices ${JSON.stringify(pushRule)} — the push model and the analyzer disagree`);
                }
                if (shove.sets.some((set) => set.length === 0)) {
                    notes.push(`${label}: ${from} -> ${to} free beyond the push item (${shove.by}'s shove)`);
                    continue;
                }
                const ways = shove.sets.map((set) => simplifyRule(set.length === 1 ? { rule: 'Has', args: { item_name: set[0] } }
                    : { rule: 'And', children: set.map((n) => ({ rule: 'Has', args: { item_name: n } })) }));
                const rule = ways.length === 1 ? ways[0] : { rule: 'Or', children: ways };
                const why = `${label}: no push of the player's from ${from} opens it (beside it: ${shove.stoppedBy}); only ${shove.by}'s shove does, and `
                    + `its group's activator is walked to (from ${shove.walked}) only with ${shove.sets.map((set) => set.join(' + ')).join(' OR ')}`;
                internalExitGates.push({ region_id: room.regionId, from, to, rule, why });
                notes.push(why);
                continue;
            }
            if (cost.sets.some((set) => set.length === 0)) { notes.push(`${label}: ${from} -> ${to} free beyond the push item`); continue; }
            const ways = cost.sets.map((set) => simplifyRule(set.length === 1 ? { rule: 'Has', args: { item_name: set[0] } }
                : { rule: 'And', children: set.map((n) => ({ rule: 'Has', args: { item_name: n } })) }));
            const rule = ways.length === 1 ? ways[0] : { rule: 'Or', children: ways };
            const named = new Set(cost.sets.flat());
            const why = `${label}: pushed from ${from} it stops at ${stoppers.filter((st) => st.keys.some((k) => named.has(k))).map((st) => st.label).join(', ')} unless `
                + `${cost.sets.map((set) => set.join(' + ')).join(' OR ')}`;
            internalExitGates.push({ region_id: room.regionId, from, to, rule, why });
            notes.push(why);
        }
    }
    return { internalExitGates, notes };
}

/**
 * ⛓⛓ RULES rules-l40-bk2-witness — **A PULSER'S SHOVE, AND WHAT ITS ACTIVATOR COSTS.** Per Pulser of `level`: its
 * group (`tset`), the cells of that group's activators (the level's `ACTIVATOR_PRESSERS` entities with that `tset`:
 * `Button.activateAll`, `ButtonRoom`), and the LATCHED locks the walk to them may meet — every target of an in-room
 * latching `ButtonRoom` (`inRoomLatchButtonsOf`) whose class the model opens by its group (`PERSISTENCE_RESPONSE`
 * `lock-despawn`: `Lock.activationStep`) and whose press is a minted event; such a lock stands Solid until its event
 * is held. ⛔ The rules' grid rules a grouped lock FREE (the puzzle policy: any body presses it), so its cell is open
 * there; this walk alone puts it back, because the press is the one thing the walk cannot do from the struck block's
 * near side without it (game-witnessed on L40: `rules-l40-bk2-witness`).
 */
export function playthroughPulserShoves(level, grid, minted = new Set()) {
    const ents = level.entities ?? [];
    const cellOf = (e) => Math.floor(e.y / TILE) * grid.width + Math.floor(e.x / TILE);
    const latched = inRoomLatchButtonsOf({ levels: [level] }).flatMap((b) => b.targets
        .filter((t) => PERSISTENCE_RESPONSE[t.type] === 'lock-despawn')
        .map((t) => ({ key: obstacleEventName({ level: level.level, tag: b.write.tag, cls: t.type, x: t.x, y: t.y }), cells: [cellOf(t)] }))
        .filter((l) => minted.has(l.key)));
    // The re-closing grouped locks (a HELD button opens them: `OV.buildGroupOpeners`' non-latching groups with holders).
    const reclosing = ents.filter((e) => PERSISTENCE_RESPONSE[e.type] === 'lock-despawn' && Number(e.attrs?.tset) >= 0)
        .map((e) => ({ e, g: GROUP_OPENERS.get(`${level.level}:${Number(e.attrs.tset)}`) }))
        .filter(({ g }) => g && !g.latching && g.holders.length > 0)
        .map(({ e, g }) => ({ cells: [cellOf(e)], holders: g.holders.map(([x, y]) => y * grid.width + x) }));
    return ents.filter((e) => e.type === 'pulser' && e.attrs?.tset !== undefined).map((p) => {
        const t = Number(p.attrs.tset);
        const activators = ents.filter((e) => ACTIVATOR_PRESSERS.has(e.type) && Number(e.attrs?.tset) === t).map(cellOf);
        return { pulser: p, label: `${p.type}@${p.x},${p.y}`, tset: t, activators, latched, reclosing };
    });
}

/**
 * ⛓ RULES rules-l40-bk2-witness — a case's near side that the player can only ever enter THROUGH the block's own cell:
 * it holds no location and no boundary exit, and every internal exit it has leads to another side of this same block.
 */
export function sealedBehindBlock(room, c) {
    const sides = new Set(room.cases.filter((o) => o.entity === c.entity && o.from).map((o) => o.from));
    const r = room.region;
    if ((r.locations ?? []).some((l) => l.sub_region === c.from)) return false;
    if ((r.exits ?? []).some((e) => e.sub_region === c.from)) return false;
    return (r.subgraph?.internal_exits ?? []).filter((e) => e.from === c.from || e.to === c.from)
        .every((e) => sides.has(e.from === c.from ? e.to : e.from));
}

/**
 * ⛓ RULES rules-l40-bk2-witness — a struck block's crossing by a PULSER's shove (`playthroughPulserShoves`): the block
 * shoved one tile (`pulserShoveTarget`), then the push search from the near side with the block THERE must reach the
 * far side; the cost is what the walk from the near side to the Pulser's group's activator needs in latched-lock events
 * (`activatorReachCost`). Returns `{sets, by, stoppedBy, refused}`; no shove = no sets.
 */
function pulserCrossing(grid, c, shoves, { stoppers, bodies, tileTypes, others = [] }) {
    const all = [];
    let by = null;
    let walkedFrom = null;
    for (const sh of shoves) {
        const target = pulserShoveTarget({ tx: c.block.tx, ty: c.block.ty, type: c.entity.type }, sh.pulser, TILE);
        if (!target) continue;
        if (target.refused) return { sets: [], by: sh.label, stoppedBy: null, refused: target.refused };
        const ti = target.ty * grid.width + target.tx;
        if (bodies.includes(ti) || ['wall', 'sink', 'manual'].includes(grid.cells[ti]?.kind)) continue;
        const moved = { ...c.block, tx: target.tx, ty: target.ty };
        const after = blockCrossingCost(grid, { block: moved, stances: c.stances, stoppers, bodies, tileTypes, keyOf: SEM.conditionKey, held: c.held },
            c.start, c.goal);
        if (after.refused) return { sets: [], by: sh.label, stoppedBy: null, refused: after.refused };
        if (!after.sets.some((set) => set.length === 0)) continue;
        // The activator is walked to from the near side; where the near side holds none in reach (a room entered only after
        // the shove), from the block's other sides — the shove that let the player in was made from there.
        let reach = { sets: [], refused: null };
        for (const from of [c.start, ...others]) {
            walkedFrom = from;
            reach = activatorReachCost(grid, { start: from, activators: sh.activators, latched: sh.latched, reclosing: sh.reclosing,
                occupied: [c.block.ty * grid.width + c.block.tx], keyOf: SEM.conditionKey, held: c.held });
            if (reach.refused || reach.sets.length > 0) break;
        }
        if (reach.refused) return { sets: [], by: sh.label, stoppedBy: null, refused: reach.refused };
        for (const set of reach.sets) if (!all.some((f) => f.every((k) => set.includes(k)))) all.push(set);
        by = sh.label;
    }
    const W = grid.width;
    const beside = (i) => Math.abs((i % W) - c.block.tx) + Math.abs(Math.floor(i / W) - c.block.ty) === 1;
    const stoppedBy = bodies.filter(beside).map((i) => `the pushable at (${i % W},${Math.floor(i / W)})`).join(', ') || 'a wall';
    const walked = walkedFrom === null ? null : `(${walkedFrom % W},${Math.floor(walkedFrom / W)})`;
    return { sets: all, by, stoppedBy, walked, refused: null };
}

/**
 * ⛓ RULES rules-block-stoppers — the STOPPERS `playthroughBlockCrossings` hands the push search: static, unkillable
 * bodies (the model's combat rows: `aggro.kind` static, `speed` 0, `kill` null — a DarkTrap), each removed by the
 * events (of `minted`) of the poles whose light kills it (`poleKillsOf`). A body that is not one tile is refused by name.
 */
export function playthroughBlockStoppers(level, minted = new Set()) {
    const poles = (level.entities ?? []).filter((e) => e.type === 'lightpole');
    const kills = poles.map((p) => ({ pole: p, bodies: poleKillsOf(level, p, { buildLevelWorld, combatCensusOf, contactRect, DARKTRAP_LIGHT_DEATH }) ?? [] }));
    return combatCensusOf(level).enemies.filter((e) => e.row?.aggro?.kind === 'static' && e.row?.speed === 0 && e.row?.kill === null)
        .map((e) => {
            const r = contactRect(e);
            const [tx, ty] = [r.x / TILE, r.y / TILE];
            if (!Number.isInteger(tx) || !Number.isInteger(ty) || r.w !== TILE || r.h !== TILE) {
                throw new Error(`block crossings: L${level.level} ${e.tag}@${e.x},${e.y}'s body ${JSON.stringify(r)} is not one tile`);
            }
            const keys = kills.filter((k) => k.bodies.some((b) => b.id === `${e.tag}@${e.x},${e.y}`))
                .map((k) => obstacleEventName({ level: level.level, tag: Number(k.pole.attrs?.tag), cls: k.pole.type, x: k.pole.x, y: k.pole.y }))
                .filter((n) => minted.has(n));
            return { tx, ty, keys, label: `${e.tag}@${e.x},${e.y}` };
        });
}

/**
 * ⛓ RULES rules-block-stoppers — **THE CROSSINGS A STRUCK BLOCK'S PUSH PATHS PRICE**, set up once for the producer
 * (`playthroughBlockCrossings`) and the census (`census-seedling-block-stoppers.mjs`) alike: per level with a struck
 * block (fire/spear) and sub-regions, its grid, tile types and, per pushable whose start cell borders two sub-regions,
 * per ordered pair of those sides, the case (a block with fewer than two sides is a `{note}` case, in order) — the near side's start cell, the far side's cells (`goal`), the atlas row
 * between them (`row`, null when none) and its push item's rule, the push stances (`deriveWeaponFootprint`) and the
 * held key. Nothing is refused here; the producer refuses what it prices.
 */
export function playthroughBlockCrossingCases(doc) {
    const rooms = [];
    for (const level of MAP.levels) {
        const pushables = (level.entities ?? []).filter((e) => PUSHABLE_KINDS[e.type]?.push);
        if (pushables.length === 0) continue;
        const regionId = regionIdFor(level.level);
        const region = doc.regions.find((r) => r.region_id === regionId);
        const analysis = regionAnalyses.get(regionId);
        if (!region?.subgraph?.sub_regions || !analysis) continue;
        // ⛓ rules-lavatrap-neck: the push model's grid carries no T gates (`baseGridFor` says why).
        const grid = gridFor(level, { guards: false });
        if ((grid.origin?.x ?? 0) !== 0 || (grid.origin?.y ?? 0) !== 0) throw new Error(`block crossings: L${level.level}'s grid is not whole-level`);
        const { indexOf, components } = analysis.componentsResult;
        const subOf = (i) => (indexOf[i] >= 0 && region.subgraph.sub_regions.includes(components[indexOf[i]].id) ? components[indexOf[i]].id : null);
        const tileTypes = new Map();
        for (const layer of level.layers ?? []) {
            if (layer.name === 'cliffsides') continue;
            for (const placement of layer.tiles ?? []) {
                const t = SEM.tileTypeForPlacement(placement);
                if (t !== null) tileTypes.set(placement[1] * grid.width + placement[0], t);
            }
        }
        const cases = [];
        for (const b of pushables) {
            const [bx, by] = [Math.floor(b.x / TILE), Math.floor(b.y / TILE)];
            const label = `L${level.level} ${b.type}@${b.x},${b.y}`;
            const pushFlag = PUSHABLE_KINDS[b.type].push;
            const pushRule = analyzerOptions.resolveCondition(SEM.flag(pushFlag));
            const footprint = deriveWeaponFootprint(pushFlag.replace(/^has/, '').toLowerCase(), 'block');
            const stances = PUSHABLE_KINDS[b.type].hitAway ? hitAwayStances(footprint) : footprint;
            const sides = new Map();
            for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                const [nx, ny] = [bx + dx, by + dy];
                if (nx < 0 || ny < 0 || nx >= grid.width || ny >= grid.height) continue;
                const sub = subOf(ny * grid.width + nx);
                if (sub && !sides.has(sub)) sides.set(sub, ny * grid.width + nx);
            }
            if (sides.size < 2) { cases.push({ note: `${label}: its cell borders ${sides.size} sub-region(s) — no crossing` }); continue; }
            for (const [from, start] of sides) {
                for (const to of sides.keys()) {
                    if (to === from) continue;
                    const row = region.subgraph.internal_exits.find((r) => (r.from === from && r.to === to) || (r.bidirectional && r.from === to && r.to === from)) ?? null;
                    const goal = new Set();
                    for (let i = 0; i < indexOf.length; i += 1) if (subOf(i) === to) goal.add(i);
                    cases.push({
                        entity: b, label, pushFlag, pushRule, stances, from, to, start, goal, row,
                        block: { tx: bx, ty: by, condition: SEM.flag(pushFlag) }, held: [SEM.conditionKey(SEM.flag(pushFlag))],
                    });
                }
            }
        }
        rooms.push({ level, regionId, region, grid, tileTypes, pushables, cases });
    }
    return rooms;
}

/**
 * ⛓ The barrier analysis the cross-room presses and the in-room poles share: the atlas lookups, the bodies a pole's
 * light kills (`poleKillsOf`) and `barrierCut` — the GATES measurement of `playthroughButtonEvents`' doc (the
 * landings a barrier cuts off, their SIDES and POCKETS), each pocket with its DOORS (`{region_id, exit_id, arm}`) and,
 * for a pole, its STANCES (`poleThrustStances`): those in the pocket, those beyond the barrier (the tiles the
 * pocket's landings reach once it is cleared and not before), and the sub-regions they stand in.
 */
/** The analyzer's sub-region holding a level tile, or null (a cell no component holds). */
function analyzerSubRegionAt(regionId, n, [x, y]) {
    const grid = gridFor(levelOf(n));
    const { indexOf, components } = regionAnalyses.get(regionId).componentsResult;
    const gx = x - (grid.origin?.x ?? 0);
    const gy = y - (grid.origin?.y ?? 0);
    const i = gx >= 0 && gy >= 0 && gx < grid.width && gy < grid.height ? indexOf[gy * grid.width + gx] : -1;
    return i >= 0 ? components[i].id : null;
}
function barrierAnalysis(doc, { departures = departuresLandingAt } = {}) {
    const regionOf = (id) => doc.regions.find((r) => r.region_id === id);
    const conns = (doc.vanilla_layout?.connections ?? []);
    const entityOf = (t) => {
        const e = (levelOf(t.level)?.entities ?? []).find((x) => x.type === t.type && x.x === t.x && x.y === t.y);
        if (!e) throw new Error(`button events: L${t.level} has no ${t.type}@${t.x},${t.y}`);
        return e;
    };
    const tileOf = ({ x, y }) => [Math.floor(x / TILE), Math.floor(y / TILE)];
    const key = ([x, y]) => `${x},${y}`;
    const subRegionAt = analyzerSubRegionAt;
    // ⛓ darktrap-events: the bodies a cleared target removes besides itself (a lit pole's darktraps), from the
    // model's own rows: its press responders (which entity is a `LightPole`) and its combat census (the bodies,
    // their centres and contact rects). null = the target removes nothing but itself.
    const killsOf = (t) => poleKillsOf(levelOf(t.level), t, { buildLevelWorld, combatCensusOf, contactRect, DARKTRAP_LIGHT_DEATH });
    const killsWhy = (k) => `lit, its light reaches ${k.map((b) => `${b.id} (${b.min.toFixed(1)}–${b.max.toFixed(1)} px)`).join(', ')} `
        + `within \`radiusMin\` ${DARKTRAP_LIGHT_DEATH.pole.radiusMin}: DarkTrap.update kills them`;
    const arm = analyzerOptions.resolveCondition(SEM.flag(POLE_LIGHT_ARM.item));
    const ghostArm = analyzerOptions.resolveCondition(SEM.flag(POLE_GHOST_ARM.item));
    /** What a target's barrier leaves to stand on: the free cells, the flood with the barrier standing, and a pole's thrust stances. */
    const strikeGround = (t, killed) => {
        const level = levelOf(t.level);
        // The flood enters only the cells the analyzer walks for FREE — `open`, and `manual` (a blocker the
        // transcription leaves to the model, which is what this flood asks). A `gated`/`directional` cell is an
        // item's crossing the rules price themselves, and a `sink` is a pit drop, so the flood measures the
        // barrier and nothing else (L63's halves would otherwise join across its Spear-gated cells, and L62's
        // across the pit corners its darktrap sits between).
        const grid = gridFor(level);
        const all = (tx, ty) => {
            const gx = tx - (grid.origin?.x ?? 0);
            const gy = ty - (grid.origin?.y ?? 0);
            const kind = gx >= 0 && gy >= 0 && gx < grid.width && gy < grid.height ? grid.cells[gy * grid.width + gx]?.kind : null;
            return kind === 'open' || kind === 'manual';
        };
        const standing = killed
            ? (seeds) => modelFloodTiles(level, seeds, all, { avoid: killed.map((b) => b.rect) })
            : (seeds) => modelFloodTiles(level, seeds, all);
        // ⛓ RULES l63-darktrap: where the pole's own Spear way can be taken from (a pole only; none otherwise).
        const pole = killed
            ? buildLevelWorld(level).pressResponders.find((r) => r.as3 === 'LightPole' && r.x === t.x && r.y === t.y) : null;
        const stances = pole ? poleThrustStances(pole.rect, {
            width: grid.width, height: grid.height, origin: grid.origin, tile: TILE, walkable: all,
            avoid: killed.map((b) => b.rect), spearHitRect, pressRectTouches, rectsOverlap,
        }) : [];
        return { grid, all, standing, pole, stances };
    };
    /**
     * ⛓ rules-pole-credits — **WHERE IN ITS OWN ROOM A POLE IS SURELY LIT FROM.** A sub-region (the whole region when it is not
     * split) earns the pole's event at the thrust's arm when EVERY piece the standing barrier cuts it into holds a stance:
     * whichever piece the player stands in, the thrust reaches the pole. A piece without one would let the rules light the pole
     * from where the game cannot, so such a sub-region is `uncredited`, by name (the strict direction).
     * @returns {{credited:{region_id:string, sub_region?:string, side:string}[], uncredited:string[]}}
     */
    const strikePlaces = (t) => {
        const killed = killsOf(t);
        const { grid, all, standing, stances } = strikeGround(t, killed);
        const regionId = regionIdFor(t.level);
        const subs = regionOf(regionId).subgraph?.sub_regions ?? null;
        const free = [];
        for (let gy = 0; gy < grid.height; gy += 1) {
            for (let gx = 0; gx < grid.width; gx += 1) {
                const tile = [gx + (grid.origin?.x ?? 0), gy + (grid.origin?.y ?? 0)];
                const component = all(...tile) ? subRegionAt(regionId, t.level, tile) : null;
                if (component !== null && (!subs || subs.includes(component))) free.push({ tile, sub: subs ? component : undefined });
            }
        }
        const at = new Set(stances.map((st) => key(st.tile)));
        const credited = [];
        const uncredited = [];
        for (const sub of new Set(free.filter((f) => at.has(key(f.tile))).map((f) => f.sub))) {
            const side = apRegionName(regionId, sub);
            const seen = new Set();
            const without = [];
            for (const { tile } of free.filter((f) => f.sub === sub)) {
                if (seen.has(key(tile))) continue;
                const piece = standing([tile]).map(key);
                for (const k of piece) seen.add(k);
                // (an empty flood: the player's box does not stand on the tile while the barrier does)
                if (piece.length > 0 && !piece.some((k) => at.has(k))) without.push(`(${key(tile)})`);
            }
            if (without.length === 0) credited.push({ region_id: regionId, ...(sub === undefined ? {} : { sub_region: sub }), side });
            else uncredited.push(`${side}: no thrust reaches the pole from its piece(s) at ${without.join(', ')}`);
        }
        return { credited, uncredited };
    };
    const barrierCut = (t, eventName) => {
        const level = levelOf(t.level);
        const killed = killsOf(t);
        const regionId = regionIdFor(t.level);
        const region = regionOf(regionId);
        const { grid, all, standing, pole, stances } = strikeGround(t, killed);
        const without = killed ? level : { ...level, entities: level.entities.filter((e) => e !== entityOf(t)) };
        // ⛓ RULES l63-pole-crossings: the Ghost Sword swing's stances (`POLE_GHOST_ARM`), for a side no thrust reaches.
        const swings = pole ? poleSwingStances(pole.rect, {
            width: grid.width, height: grid.height, origin: grid.origin, tile: TILE, walkable: all,
            avoid: killed.map((b) => b.rect), swingHits, rectsOverlap,
        }) : [];
        const cut = [];
        for (const L of gameLandings(MAP).filter((g) => g.level === t.level)) {
            const held = standing([tileOf(L)]);
            const cleared = modelFloodTiles(without, [tileOf(L)], all);
            if (held.length >= cleared.length) continue;
            // ⛓ ER E4a: the departures the doc lands HERE (`departuresLandingAt`), not the landing's vanilla door.
            const tiles = new Set(held.map(key));
            for (const dep of departures(doc, L, `button events (${eventName})`)) {
                cut.push({ dep, tiles, beyond: new Set(cleared.map(key).filter((k) => !tiles.has(k))) });
            }
        }
        if (cut.length === 0) {
            throw new Error(`button events: ${eventName} cuts off no landing of L${t.level} on the model — its crossing would be `
                + 'internal to the region (an atlas split, not a gate)');
        }
        // The SIDES: cut-off landings whose standing floods share a tile.
        const sides = [];
        for (const c of cut) {
            const joined = sides.filter((sd) => [...c.tiles].some((k) => sd.tiles.has(k)));
            const merged = {
                deps: [c.dep, ...joined.flatMap((sd) => sd.deps)],
                tiles: new Set([...c.tiles, ...joined.flatMap((sd) => [...sd.tiles])]),
                beyond: new Set([...c.beyond, ...joined.flatMap((sd) => [...sd.beyond])]),
            };
            for (const sd of joined) sides.splice(sides.indexOf(sd), 1);
            sides.push(merged);
        }
        const verdicts = sides.map((sd) => {
            const has = (tile) => sd.tiles.has(key(tile));
            const exits = (region.exits ?? []).filter((e) => e.exit_id.startsWith('out_') && has(e.entrance_tile))
                .map((e) => ({ region_id: regionId, exit_id: e.exit_id,
                    to: conns.find((c) => c.from[0] === regionId && c.from[1] === e.exit_id)?.to[0] ?? null }));
            const outside = [...new Set([...sd.deps.map((d) => d.region_id), ...exits.map((e) => e.to)])];
            const subs = region.subgraph?.sub_regions
                ? [...new Set([...sd.tiles].map((k) => subRegionAt(regionId, t.level, k.split(',').map(Number))).filter(Boolean))] : [];
            // ⛓ RULES l63-darktrap: an item crossing bordering the side (a `gated`/`directional` cell, which the
            // flood does not enter) is another way out of it — the side is no dead end (L63's darktrap@32,272 cuts
            // its column below the Spear bridge [2,9]: the half with the bridge is not a pocket).
            const crossings = [...new Set([...sd.tiles].flatMap((k) => {
                const [x, y] = k.split(',').map(Number);
                return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([nx, ny]) => {
                    const gx = nx - (grid.origin?.x ?? 0);
                    const gy = ny - (grid.origin?.y ?? 0);
                    const kind = gx >= 0 && gy >= 0 && gx < grid.width && gy < grid.height ? grid.cells[gy * grid.width + gx]?.kind : null;
                    return kind === 'gated' || kind === 'directional';
                }).map(key);
            }))];
            const why = [
                ...(region.locations ?? []).filter((loc) => has(loc.tile)).map((loc) => `holds "${loc.name}"`),
                ...(crossings.length ? [`it borders the item crossing(s) [${crossings.join('; ')}]`] : []),
                ...(KILL_LOCKS.get(t.level)?.bodies ?? []).filter((b) => has(tileOf(parseSolidId(b.at)))).map((b) => `holds kill-lock body ${b.at}`),
                ...(outside.length !== 1 ? [`its doors connect [${outside.join(', ')}], not one region`] : []),
                ...(subs.length > 1 ? [`it spans sub-regions [${subs.join(', ')}]`] : []),
            ];
            return { side: sd, exits, outside, subs, why };
        });
        const name = (v) => `the side of [${v.side.deps.map((d) => `${d.region_id}/${d.exit_id}`).join(', ')}]`;
        const pockets = verdicts.filter((v) => v.why.length === 0);
        if (sides.length === 1 && pockets.length === 0) {
            throw new Error(`button events: ${eventName} cuts off ${name(verdicts[0])}, which is not a pocket — `
                + `${verdicts[0].why.join('; ')}`);
        }
        if (sides.length > 1 && (pockets.length === 0 || pockets.length === sides.length)) {
            throw new Error(`button events: ${eventName} cuts L${t.level} into ${sides.length} sides and `
                + `${pockets.length === 0 ? 'none' : 'every one'} of them is a pocket (${verdicts.map((v) => `${name(v)}: `
                + `${v.why.join('; ') || 'pocket'}`).join(' · ')}) — the crossing is internal: an atlas split, not a gate`);
        }
        return {
            pockets: pockets.map((v) => {
                const pocketStances = stances.filter((st) => v.side.tiles.has(key(st.tile)));
                const farStances = stances.filter((st) => v.side.beyond.has(key(st.tile)));
                // A stance on neither side: the pole is lit from somewhere else in its room (L101's [7,4], a thrust E
                // through the wall [8,4] — `collideRectInto` tests no Solid between — from the r4c2 column).
                const elsewhere = stances.filter((st) => !v.side.tiles.has(key(st.tile)) && !v.side.beyond.has(key(st.tile)));
                // A door INTO the pocket leads to its crossing from inside; a door OUT of it was reached by crossing
                // from beyond. A target that is not a pole has no arm to place (`arm` stays unsaid).
                // ⛓ RULES l63-pole-crossings: a side with no thrust stance but a Ghost Sword swing stance takes the swing's arm.
                const onPocket = (st) => v.side.tiles.has(key(st.tile));
                const onFar = (st) => v.side.beyond.has(key(st.tile));
                const arm = (here, on) => (!pole ? {} : here.length > 0 ? { arm: true }
                    : swings.some(on) ? { arm: true, armRule: ghostArm } : { arm: false });
                return {
                    // ⛓ rules-near-side-fixes: the pocket's own tiles and its ONE sub-region (a pocket stays in one), for
                    // the writer's question whether the barrier stands between the pocket and the rest of that sub-region.
                    tiles: v.side.tiles,
                    sub: v.subs[0] ?? null,
                    doors: [
                        ...v.side.deps.map((d) => ({ ...d, ...arm(pocketStances, onPocket) })),
                        ...v.exits.map((e) => ({ region_id: e.region_id, exit_id: e.exit_id, ...arm(farStances, onFar) })),
                    ],
                    pocketStances,
                    farStances,
                    farStanceSubs: [...new Set(farStances.map((st) => subRegionAt(regionId, t.level, st.tile)).filter(Boolean))],
                    elsewhereSubs: [...new Set(elsewhere.map((st) => subRegionAt(regionId, t.level, st.tile)).filter(Boolean))],
                    outsideSubs: [...new Map(v.side.deps.map((d) => {
                        const exit = regionOf(d.region_id)?.exits?.find((e) => e.exit_id === d.exit_id);
                        const sub = exit?.sub_region;
                        const place = { region_id: d.region_id, ...(sub === undefined ? {} : { sub_region: sub }), side: apRegionName(d.region_id, sub) };
                        return [`${place.region_id}|${sub ?? ''}`, place];
                    })).values()],
                };
            }),
        };
    };
    return { regionOf, conns, entityOf, tileOf, key, subRegionAt, killsOf, killsWhy, arm, barrierCut, strikePlaces };
}

/**
 * ⛓⛓ RULES watcher-event — **THE CROSS-ROOM PREREQUISITES AS AP EVENTS** (`flashPanel/seedlingObstacleEvents.js`
 * `deriveTalkEvents` holds the schema and the why). The rows are the overlay's `CROSS_ROOM_PREREQUISITES` read
 * against the delivered map and the vanilla set's named rooms (`crossRoomPrerequisitesOf`), so the writer, its room
 * and the gated solids are derived; this answers the atlas-side questions:
 *   - PLACE: the writer's sub-region (the component its tile is in; none = a refusal by name);
 *   - REACH: True_ — a speaking Watcher opens its dialogue on entering its circle, with nothing held
 *     (`keyNeeded = !checkPersistence(tag)`, false until the talk); the L58 Yeti (⛓ RULES yeti-event) on the talk
 *     key inside the same circle (`NPC.keyNeeded` stays true), still with nothing held;
 *   - GATES: every departure of the gated solid's region whose entrance tile lies ON the solid's sealed footprint
 *     (the FinalDoor's two teleporters to L115 stand on its cells; the Yeti's tag-1 portal IS its own footprint)
 *     — a crossing there passes through the solid.
 * The atlas carries NO event or gate (a rules-layer projection, as for the other events).
 */
export function playthroughTalkEvents(doc, { existing = [] } = {}) {
    const regionOf = (id) => doc.regions.find((r) => r.region_id === id);
    const tileOf = ({ x, y }) => [Math.floor(x / TILE), Math.floor(y / TILE)];
    return deriveTalkEvents(crossRoomPrerequisitesOf(MAP, OV.CROSS_ROOM_PREREQUISITES, VANILLA_NAMED_ROOMS), {
        existing,
        place: (w) => {
            const regionId = regionIdFor(w.level);
            const region = regionOf(regionId);
            if (!region) throw new Error(`talk events: ${regionId} is not in the atlas`);
            const subs = region.subgraph?.sub_regions;
            if (!subs) return { region_id: regionId, side: apRegionName(regionId) };
            const grid = gridFor(levelOf(w.level));
            const { indexOf, components } = regionAnalyses.get(regionId).componentsResult;
            const [x, y] = tileOf(w);
            const gx = x - (grid.origin?.x ?? 0);
            const gy = y - (grid.origin?.y ?? 0);
            const i = gx >= 0 && gy >= 0 && gx < grid.width && gy < grid.height ? indexOf[gy * grid.width + gx] : -1;
            const c = i >= 0 ? components[i].id : null;
            if (!c || !subs.includes(c)) {
                throw new Error(`talk events: L${w.level} ${w.type}@${w.x},${w.y} stands in no sub-region of ${regionId} `
                    + `(tile [${x},${y}]) — where the event sits cannot be said`);
            }
            return { region_id: regionId, sub_region: c, side: apRegionName(regionId, c) };
        },
        reach: () => null,
        gates: (g) => {
            const level = levelOf(g.level);
            const entity = (level?.entities ?? []).find((e) => e.type === g.type && e.x === g.x && e.y === g.y);
            if (!entity) throw new Error(`talk events: L${g.level} has no ${g.type}@${g.x},${g.y}`);
            const base = SEM.entitySemantics(entity);
            const footprint = new Set(SEM.entityClaims(entity, entityOverride(entity, base, level) ?? base, { pixelMaskFootprints: true }).map((c) => c.tile)
                .map(([x, y]) => `${x},${y}`));
            const regionId = regionIdFor(g.level);
            return (regionOf(regionId)?.exits ?? [])
                .filter((e) => e.exit_id.startsWith('out_') && e.entrance_tile && footprint.has(`${e.entrance_tile[0]},${e.entrance_tile[1]}`))
                .map((e) => ({ region_id: regionId, exit_id: e.exit_id }));
        },
    });
}

/**
 * ⛓⛓ RULES rope-events — **THE ROPE CUTS AS AP EVENTS** (`flashPanel/seedlingObstacleEvents.js` `deriveRopeEvents`
 * holds the schema and the why). The rows are every rope of the delivered map (`ROPES`), so the set is derived. The
 * GATES are not here: the analyzer prices them, since a minted rope's silenced lanes are charged its event in the grid
 * (`gridFor`) and its rock on a holder is a block-path holder through the event (`OV.buildBlockHolders`). This answers:
 *   - PLACE: the ONE sub-region the rope's own tile borders (several or none = a refusal by name);
 *   - RULE: the rope's own cut condition (`SEM.entitySemantics`'s rope row), resolved as every crossing is.
 * One gate IS here: a game LANDING on a charged lane cell (or a door the lane leaves open) stands in the armed lane on
 * arrival, so its departure costs the cut too (`exitGates`, as a landing inside an obstacle costs its event) — ⚖ the
 * user 2026-10-21: logic never expects tanking a hit. The door that landing stands beside (`doorwaysBesideLanding`) costs the
 * cut as well. ⛓⛓ UNLESS it is a staircase that can turn round (`arrivalTurnsRound`; ⚖ the maintainer 2026-12-21).
 * ⛓ No landing of the delivered map stands in an armed lane today: L17's stairs landed in L16's (tile (7,3)) until slice
 * rules-l16-stairs-moved (⚖ the maintainer 2026-12-22) moved L16's stairs behind three walls, on the room's west side.
 * Refused ropes are printed by name; a rope event NAME in the rules that this mints nowhere is refused (`main`).
 *
 * `place` (optional) answers PLACE without this run's analysis (`regionAnalyses`, filled by `buildPlaythroughAtlas`):
 * the maze preset (`make-seedling-playthrough-maze.mjs`, session tile-primitives-arrow-rope) places the rope by the
 * atlas's PERSISTED partition instead — the same rule, the one sub-region the rope's tile borders.
 * `landings` (optional) replaces the game's own landings: the tests plant one in an armed lane, since no real one is there.
 */
export function playthroughRopeEvents(doc, { place = null, departures = departuresLandingAt, turnRound = arrivalTurnsRound, landings = gameLandings(MAP) } = {}) {
    const regionOf = (id) => doc.regions.find((r) => r.region_id === id);
    const derived = deriveRopeEvents(ROPES, {
        level: (n) => levelOf(n),
        place: place ?? ((row) => {
            const regionId = regionIdFor(row.level);
            const region = regionOf(regionId);
            if (!region) throw new Error(`rope events: ${regionId} is not in the atlas`);
            const subs = region.subgraph?.sub_regions;
            if (!subs) return { region_id: regionId, side: apRegionName(regionId) };
            const grid = gridFor(levelOf(row.level));
            const { indexOf, components } = regionAnalyses.get(regionId).componentsResult;
            const [x, y] = [Math.floor(row.x / TILE), Math.floor(row.y / TILE)];
            const beside = new Set();
            for (const [nx, ny] of [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]) {
                if (nx < 0 || ny < 0 || nx >= grid.width || ny >= grid.height) continue;
                const i = indexOf[ny * grid.width + nx];
                if (i >= 0 && subs.includes(components[i].id)) beside.add(components[i].id);
            }
            if (beside.size !== 1) {
                throw new Error(`rope events: L${row.level} rope@${row.x},${row.y} borders sub-regions [${[...beside].join(', ')}] of `
                    + `${regionId} — one was expected`);
            }
            const [c] = beside;
            return { region_id: regionId, sub_region: c, side: apRegionName(regionId, c) };
        }),
        rule: (row) => {
            const entity = levelOf(row.level).entities.find((e) => e.type === 'rope' && e.x === row.x && e.y === row.y);
            const rule = analyzerOptions.resolveCondition(SEM.entitySemantics(entity)?.condition);
            if (!rule) throw new Error(`rope events: L${row.level} rope@${row.x},${row.y}'s cut does not resolve to items`);
            return rule;
        },
    });
    const exitGates = [];
    forgetTurnRounds('rope');
    for (const row of derived.minted) {
        const level = levelOf(row.level);
        const lane = new Set(ropeChargesFor(level, gridFor(level, {})).filter((c) => c.condition.event === ropeEventName(row))
            .map((c) => `${c.tile[0]},${c.tile[1]}`));
        const cut = { rule: 'Has', args: { item_name: ropeEventName(row) } };
        for (const L of landings.filter((g) => g.level === row.level)) {
            if (!lane.has(`${Math.floor(L.x / TILE)},${Math.floor(L.y / TILE)}`)) continue;
            // ⛓⛓ rules-er-arrival-charges (⚖ the maintainer 2026-12-21): a staircase arrival that can turn
            // round before the volley costs nothing, and neither does its door back.
            if (freesArrival(doc, L, cut, 'rope', turnRound)) continue;
            // ⛓ ER E4a: gate every departure whose doc CONNECTION lands in the lane (`departuresLandingAt`), not the
            // landing's vanilla door — a retargeted arrival would otherwise go ungated (the permissive direction).
            for (const dep of departures(doc, L, 'rope events')) exitGates.push({ ...dep, rule: cut });
            // An arrival that is NOT freed stands in the armed lane: the way back OUT through the same doorway
            // (`doorwaysBesideLanding`) costs the cut as well, whatever the doc connects it to.
            for (const dep of doorwaysBesideLanding(L)) exitGates.push({ ...dep, rule: cut });
        }
    }
    return { ...derived, exitGates };
}

/** `events` with each `eventGates` row's `Has(<item_name>)` ANDed onto its event's access rule (a new object; none = as is). */
export function withEventGates(events, eventGates) {
    return events.map((e) => {
        const has = eventGates.filter((g) => g.event_id === e.fields.event_id)
            .map((g) => ({ rule: 'Has', args: { item_name: g.item_name } }));
        if (has.length === 0) return e;
        const children = [...(e.access_rule ? [e.access_rule] : []), ...has];
        return { ...e, access_rule: children.length === 1 ? children[0] : { rule: 'And', children } };
    });
}

/**
 * ⛓ THE EVENT LAYER (session tile-primitives-events-as-locations, ⚖ 2026-10-23 "Extract one producer fn") — the
 * obstacle, lock, button and talk events of `doc`, in the order each derivation needs the ones before it, with the
 * exit gates and internal exit rules they bring. ONE function, so this producer's compile and the maze preset's
 * (`make-seedling-playthrough-maze.mjs`) read the same events in the same order. Ropes and landing gates are not in
 * it: each caller places those itself. Run after `buildPlaythroughAtlas(…)` on the document it returned, and after
 * `setPlaythroughLandingAtlas(doc)`.
 */
export function playthroughEventLayer(doc) {
    const obstacle = playthroughObstacleEvents(doc);
    const locks = playthroughLockEvents(doc, { existing: obstacle.events });
    const buttons = playthroughButtonEvents(doc, { existing: [...obstacle.events, ...locks.events] });
    // ⛓ RULES l63-darktrap: the poles only their own room's Spear lights.
    const poles = playthroughInRoomPoleEvents(doc, { existing: [...obstacle.events, ...locks.events, ...buttons.events] });
    // ⛓ RULES watcher-event: the gated solid's OWN event needs the prerequisite too (its flag cannot clear first).
    const talks = playthroughTalkEvents(doc, { existing: [...obstacle.events, ...locks.events, ...buttons.events, ...poles.events] });
    // ⛓ rules-near-side-fixes: an event's CREDITS (a second place to earn it, `eventCreditAt`) follow its own row; they share
    // its flag, so a talk's event gate reaches them too.
    const priorEvents = withEventGates([...obstacle.events, ...locks.events, ...locks.credits, ...buttons.events, ...buttons.credits,
        ...poles.events, ...poles.credits], talks.eventGates);
    // ⛓ RULES l63-pole-crossings: a struck block's crossing costs the events that clear the bodies it would stop at.
    const blocks = playthroughBlockCrossings(doc, { events: [...priorEvents, ...talks.events] });
    return {
        obstacle, locks, buttons, poles, talks, blocks,
        events: [...priorEvents, ...talks.events],
        // ⛓ RULES lock-events: a latched lock's far-side return costs its event, not the reach of its open side.
        internalExitRules: locks.internalExitRules,
        // ⛓ RULES l20-button-latch: and an in-room latching press's crossings through its lock.
        internalExitGates: [...blocks.internalExitGates, ...buttons.internalExitGates],
        exitGates: [...obstacle.exitGates, ...buttons.exitGates, ...poles.exitGates, ...talks.exitGates],
    };
}

/** Every exit whose arrival spawn is NOT its entrance tile, and why — derived, printed, never typed. */
export const movedArrivalSpawns = [];

const RETURN_SPAWNS = returnSpawnTable(MAP);

/**
 * ⚖ (user, 2026-10-04) a door tile is kept as a spawn ONLY where a real game link lands on it: the tiles of a
 * region's LANDING exits (the `to` end of each one-way connection), from the atlas this run compiles.
 */
const landingTiles = new Map();
let landingTilesAtlas = null;
export function setPlaythroughLandingAtlas(atlasDoc) {
    landingTilesAtlas = atlasDoc;
    landingTiles.clear();
}
function landingTilesOf(regionId) {
    if (!landingTilesAtlas) throw new Error('playthroughArrivalSpawn: setPlaythroughLandingAtlas(doc) first');
    if (landingTiles.size === 0) {
        const exitOf = new Map(landingTilesAtlas.regions.flatMap((r) => r.exits.map((e) => [`${r.region_id}|${e.exit_id}`, e])));
        for (const c of landingTilesAtlas.vanilla_layout?.connections ?? []) {
            const [region, exitId] = c.to;
            const e = exitOf.get(`${region}|${exitId}`);
            if (!e) continue;
            if (!landingTiles.has(region)) landingTiles.set(region, new Set());
            landingTiles.get(region).add(`${e.entrance_tile[0]},${e.entrance_tile[1]}`);
        }
    }
    return landingTiles.get(regionId) ?? new Set();
}

/**
 * ⛓ RULES arrival-spawns — the compiler's `arrivalSpawn` hook for this atlas: a landing as the game has it; a
 * door's own tile only where a game link lands on it and the physics model can stand there; else the game's
 * own landing beside the door, else the door's approach cell, else a named refusal (`seedlingModelOracles.seedlingArrivalSpawn`). Run after `buildPlaythroughAtlas`, whose
 * analysis pass recorded each exit's component.
 */
export function playthroughArrivalSpawn(region, exit, { entranceSpawn, landing }) {
    const spawn = arrivalSpawnFor(region, exit, { entranceSpawn, landing });
    if (spawn.via !== 'entrance' && spawn.via !== 'landing') {
        movedArrivalSpawns.push(`${region.region_id}/${exit.exit_id}: (${entranceSpawn.x}, ${entranceSpawn.y}) is `
            + `${spawn.why} → ${spawn.via} (${spawn.x}, ${spawn.y})`);
    }
    return spawn;
}

/** `playthroughArrivalSpawn`'s answer without the bookkeeping (the landing gates ask it again). */
function arrivalSpawnFor(region, exit, { entranceSpawn, landing }) {
    const level = levelOf(region.map_ref);
    const [tx, ty] = exit.entrance_tile;
    const back = RETURN_SPAWNS.get(returnKey(region.map_ref, tx, ty)) ?? null;
    const inComponent = exitComponents.get(region.region_id)?.get(exit.exit_id) ?? (() => false);
    const landedOn = landingTilesOf(region.region_id).has(`${tx},${ty}`);
    return seedlingArrivalSpawn(level, exit, entranceSpawn, {
        landing, landedOn, returnSpawn: back, inComponent, tileSize: TILE,
    });
}

/**
 * ⛓ R-A4 — does EVERY way of a crossing (`conditionSets`, the analyzer's) already pay the press event `press` (a name)?
 * Then the in-room latch's gate on it is redundant (`And(e, e)`). One way without it, or a way charged with ANOTHER
 * event, answers false and keeps the gate. `resolve` maps a condition node to its AP rule. Exported for its unit rows.
 */
export function crossingPaysPress(conditionSets, press, resolve) {
    const gate = { rule: 'Has', args: { item_name: press } };
    return conditionSets.length > 0
        && conditionSets.every((w) => (w.conditions ?? []).some((k) => ruleImplies(resolve(k) ?? { rule: 'False_' }, gate)));
}

/** Does `own` already require `gate` (equal, a conjunct of it, or the same item at a count at least as high)? */
function ruleImplies(own, gate) {
    if (!own) return false;
    if (JSON.stringify(own) === JSON.stringify(gate)) return true;
    if (own.rule === 'Has' && gate.rule === 'Has' && own.args.item_name === gate.args.item_name) {
        return (own.args.count ?? 1) >= (gate.args.count ?? 1);
    }
    if (own.rule === 'And') return own.children.some((c) => ruleImplies(c, gate));
    return false;
}

/** ⛓ RULES game-truth-gaps (R2) — the landings `playthroughLandingGates` measured, gated or not, and why. */
export const lethalLandings = [];

/**
 * ⛓⛓ RULES game-truth-gaps (R2) — **A LANDING ON LETHAL TERRAIN COSTS THE ITEM THAT SURVIVES IT**
 * (`seedlingDemo/seedlingLethalArrivals.js` holds the why and the game source). For every atlas connection,
 * each direction the graph wires: the landing is where the runtime binding puts the player
 * (`seedlingRegionBinding.resolveArrivalSpawn`: the game's return spawn for the landing tile, else this
 * generator's arrival spawn). When the physics model says an item-less arrival there dies IDLE on lethal
 * terrain (⚖ game truth first: no walk-off exemption; ⛓ but a STAIRCASE arrival that turns round, `arrivalTurnsRound`, is
 * free: L5's water from L12, ⚖ the maintainer 2026-12-21), the DEPARTURE door is gated (`exitGates`) on that terrain's own transcription cost. A
 * gate the departure's own rule already requires is not written twice. The arrival-side mirror of
 * `chargeSealedDoor`: never the whole approach path, only the cell the game puts the body on.
 * Run after `buildPlaythroughAtlas(…)` and `setPlaythroughLandingAtlas(…)` on the document it returned.
 */
export function playthroughLandingGates(doc, { levelSource = levelSourceFromAtlas(MAP), turnRound = arrivalTurnsRound } = {}) {
    lethalLandings.length = 0;
    const exitOf = new Map(doc.regions.flatMap((r) => (r.exits ?? []).map((e) => [`${r.region_id}|${e.exit_id}`, { region: r, exit: e }])));
    const verdicts = new Map();
    const gates = [];
    const legs = [];
    forgetTurnRounds('landing');
    // ⛓ rules-er-arrival-charges: an arrival exit's own game landing (`in_L<from>_<x>_<y>`); a pit or a warp has none.
    const landingOf = new Map(gameLandings(MAP).map((L) => {
        const door = parseSolidId(L.door);
        return [`${regionIdFor(L.level)}|${inExitId(L.from, { x: door.x, y: door.y })}`, L];
    }));
    for (const c of doc.vanilla_layout?.connections ?? []) {
        legs.push({ from: c.from, to: c.to, oneWay: c.one_way === true });
        if (c.one_way !== true) legs.push({ from: c.to, to: c.from, oneWay: false });
    }
    for (const leg of legs) {
        const dep = exitOf.get(`${leg.from[0]}|${leg.from[1]}`);
        const arr = exitOf.get(`${leg.to[0]}|${leg.to[1]}`);
        if (!dep || !arr) continue;
        const level = levelOf(arr.region.map_ref);
        const [tx, ty] = arr.exit.entrance_tile;
        const back = RETURN_SPAWNS.get(returnKey(arr.region.map_ref, tx, ty)) ?? null;
        const spawn = back ?? arrivalSpawnFor(arr.region, arr.exit, { entranceSpawn: { x: tx * TILE, y: ty * TILE }, landing: leg.oneWay });
        const terrain = lethalTerrainUnder(level, spawn.x, spawn.y, { tileSize: TILE });
        if (!terrain) continue;
        const key = `${level.level},${spawn.x},${spawn.y}`;
        if (!verdicts.has(key)) verdicts.set(key, arrivalIsLethal(level, spawn.x, spawn.y, { levelSource }));
        const { lethal, outcome } = verdicts.get(key);
        const where = `${dep.region.region_id}/${dep.exit.exit_id} -> L${level.level} (${spawn.x}, ${spawn.y})`;
        if (!lethal) {
            lethalLandings.push({ where, gated: false, why: `an idle item-less arrival lives (${outcome})` });
            continue;
        }
        const placement = (level.layers ?? []).filter((l) => l.name !== 'cliffsides')
            .flatMap((l) => l.tiles ?? []).find(([x, y]) => x === terrain.tile[0] && y === terrain.tile[1]);
        const type = placement ? SEM.tileTypeForPlacement(placement) : null;
        const base = type === null ? null : SEM.tileSemantics(type);
        const ruled = base && (OV.overlayTileSemantics(type, base, level) ?? base);
        const rule = ruled?.kind === 'gated' && ruled.condition != null ? analyzerOptions.resolveCondition(ruled.condition) : null;
        if (!rule) {
            throw new Error(`landing gates: ${where} is lethal terrain (model tile type ${terrain.type} at `
                + `[${terrain.tile}]) whose transcription cost does not resolve to items`);
        }
        if (ruleImplies(dep.exit.access_rule, rule)) {
            lethalLandings.push({ where, gated: false, why: `the departure already requires ${JSON.stringify(rule)}` });
            continue;
        }
        const landing = landingOf.get(`${leg.to[0]}|${leg.to[1]}`);
        if (landing && landing.x === spawn.x && landing.y === spawn.y && freesArrival(doc, landing, rule, 'landing', turnRound)) {
            lethalLandings.push({ where, gated: false, why: `a staircase arrival that turns round: ${turnRounds.at(-1).why}` });
            continue;
        }
        gates.push({ region_id: dep.region.region_id, exit_id: dep.exit.exit_id, rule });
        lethalLandings.push({ where, gated: true, rule, why: `${ruled.label} at [${terrain.tile}]; idle ${outcome}` });
    }
    return gates;
}

export const analysisNotes = notes;
export const PLAYTHROUGH_ATLAS_PATH = ATLAS_OUT;
export const PLAYTHROUGH_PRESET_PATH = PRESET_OUT;

/** The provenance block the artifact carries. Every input, named. */
export function provenanceOf(atlasDoc) {
    return {
        generator: 'scripts/procgen/make-seedling-playthrough-rules.mjs',
        map_document: path.basename(MAP_FILE),
        map_generator: MAP.generator ?? null,
        map_source: MAP.source ?? null,
        set_patches: SEEDLING_SET_PATCHES.map((p) => p.id),
        pit_chains: 'frontend/modules/seedlingDemo/fidelityDescent.js censusFallsOntoDoors',
        semantics: 'frontend/modules/flashPanel/seedlingSemantics.js',
        overlay: 'frontend/modules/flashPanel/seedlingPlaythroughOverlay.js',
        pixel_masks: 'frontend/modules/seedlingDemo/seedlingPixelMasks.js (via levelWorld)',
        ledger: 'frontend/modules/seedlingDemo/r7Acceptance.js R7_GOAL_LEDGER',
        never_enter_levels: OV.NEVER_ENTER_LEVELS,
        overlay_rows: Object.entries(OV.PLAYTHROUGH_ENTITY_OVERLAY)
            .map(([tag, row]) => ({ tag, kind: row.kind, cite: row.cite })),
        hand_rulings: [{ id: 'L40_EAST', cite: OV.L40_EAST_RULE.cite, why: OV.L40_EAST_RULE.why }],
        refutations: OV.REFUTATION_LOG,
        atlas_id: atlasDoc.atlas_id,
    };
}

/**
 * ⛓⛓ R4b (rules-boss-locations; ⚖ the user 2026-10-19, "Both, default Seal/16") — THE TWO OPTIONS.
 *
 * - `boss_location_items` (`seal` | `filler`, default `seal`): what the seven boss kills hold. `seal` is
 *   upstream parity (`boss_locations` adds a Seal per boss: 23 in the pool); `filler` puts upstream's filler
 *   (`BOSS_FILLER_ITEM`) there instead, leaving the 16 chest Seals.
 * - `seals_required` (1–23, default 16): the Seals the FinalDoor event and so the goal need. With `filler`
 *   only 16 exist, and the generated world REFUSES N > 16 by name (`generate_early`: the item's pooled
 *   count is the bound, measured, never a second constant).
 *
 * ⛔ THIS FILE'S RULES STAY THE DEFAULT, LITERALLY. Every JS evaluator of AP_1 (the solver, the runtime, the
 * stateManager) reads `Has(Seal, 16)` as it always has; the options act in the WORLD only, through
 * `world[p].option_effects`, which `world_generator` reads (an opt-in block: a document without one
 * generates as before). The Generate.py export resolves the options to constants, as for any world.
 *
 * The HOST CONTRACT (R4b part 2) rides in `world[p].slot_data` (→ the world's `fill_slot_data`, from the
 * options): `seals_required` = N and `boss_location_items` = 0 (seal) | 1 (filler).
 */
function applyBossLocationOptions(rules) {
    const p = '1';
    const items = rules.items[p];
    const bossRows = R7_GOAL_LEDGER.filter((r) => r.kind === 'boss');
    const locs = Object.values(rules.regions[p]).flatMap((r) => r.locations ?? []);
    const bossLocations = bossRows.map((row) => {
        const name = `${levelName(row.level)} - ${row.label}`;
        const loc = locs.find((l) => l.name === name);
        if (!loc) throw new Error(`R4b: boss row ${row.id} compiled no location "${name}"`);
        if (loc.item?.name !== BOSS_LOCATION_ITEM) {
            throw new Error(`R4b: boss location "${name}" holds ${loc.item?.name}, not ${BOSS_LOCATION_ITEM}`);
        }
        return name;
    }).sort();
    const sealItem = BOSS_LOCATION_ITEM;
    const sealsInPool = rules.itempool_counts[p][sealItem];
    const required = OV.PLAYTHROUGH_ENTITY_OVERLAY.finaldoor.condition.seals;
    if (!Number.isInteger(required) || !Number.isInteger(sealsInPool) || required > sealsInPool - bossLocations.length) {
        throw new Error(`R4b: the FinalDoor needs ${required} ${sealItem}s, but only ${sealsInPool} are pooled `
            + `(${bossLocations.length} of them on bosses): the default must hold under both options`);
    }
    if (items[BOSS_FILLER_ITEM]) throw new Error(`R4b: ${BOSS_FILLER_ITEM} is already an item of this world`);
    // ⛔ APPENDED after the sorted block (`regionAtlasCompiler` ids by sorted NAME): no existing item id moves.
    const nextId = Math.max(...Object.values(items).map((i) => i.id).filter(Number.isInteger)) + 1;
    items[BOSS_FILLER_ITEM] = {
        name: BOSS_FILLER_ITEM, id: nextId, groups: [], classification: 'filler', type: null, max_count: 0,
    };
    const world = rules.world[p];
    world.options = { ...world.options, boss_location_items: 0, seals_required: required };
    world.option_definitions = {
        boss_location_items: {
            type: 'choice', name_lookup: { 0: 'seal', 1: 'filler' }, default: 0, display_name: 'Boss Location Items',
        },
        seals_required: {
            type: 'range', range_start: 1, range_end: sealsInPool, default: required, display_name: 'Seals Required',
        },
    };
    world.slot_data = { boss_location_items: 0, seals_required: required };
    world.option_effects = [
        {
            kind: 'item_count', option: 'seals_required', item: sealItem, count: required,
            why: 'every Has(Seal, default) in these rules (the FinalDoor event, the doorway behind it) reads N',
        },
        {
            kind: 'location_items', option: 'boss_location_items', value: 1, item: BOSS_FILLER_ITEM,
            locations: bossLocations,
            why: 'with `filler`, the seven boss kills hold the filler and the pool keeps the 16 chest Seals',
        },
    ];
}

/** The APWorld option that shuffles the staircases (rules-er-apworld-shuffle). */
export const STAIRCASE_SHUFFLE_OPTION = 'shuffle_staircases';
/** How the spoiler names a staircase of each class. */
const STAIRCASE_WORDS = Object.freeze({ stairsdown: 'stairs down', stairsup: 'stairs up' });

/**
 * ⛓⛓ rules-er-apworld-shuffle (⚖ the maintainer 2026-12-22) — **THE POOL THE APWORLD SHUFFLES**, as the `entrance_shuffle`
 * option effect `world_generator` reads: every staircase the ER mode classifies as free (`classifySeedlingEntrances` over
 * E1's census of this atlas: `IN_SCOPE_CLASSES`, `OPPOSITE`, the pins), named by the AP exit it compiled to. Nothing here
 * is typed, so a room edit moves the pool with the atlas. The rules need no edit: a free staircase's rule is its departure
 * part whatever it is joined to (`seedlingErStaircaseRules.js`), as long as the stairs are COUPLED.
 *
 * Refused by name: a staircase whose AP exit also carries another door (re-joining it would move that door too), and one
 * whose exit does not land where its reverse leaves from (the coupled contract).
 *
 * `place` is the atlas region a staircase stands in, i.e. its level: the sub-regions a level compiles to are one place, and
 * the shuffle joins no place to itself (⚖ the maintainer 2026-12-23, "Don't allow them").
 *
 * @returns {{kind, option, target_groups, exits: Array<{exit, reverse, group, place, label, doorway}>,
 *   fixed: Array<{exit, reverse, group}>, source: {atlas_id}, why}}
 */
export function staircaseShuffleEffect(doc, rules) {
    const census = censusErDoorways({
        atlas: doc, mapDoc: MAP, returnTable: RETURN_SPAWNS, returnKey, pitChains, permissiveBindings: [...permissiveBindings],
        triggerKeys: Object.fromEntries(Object.entries(TRIGGER_FOR_NAMED_ROOM).map(([key, t]) => [t, key])),
    });
    const { doorways, target_group_lookup: groups } = classifySeedlingEntrances(doc, { census, inScopeClasses: IN_SCOPE_CLASSES, opposite: OPPOSITE });
    const names = apExitNamesByEndpoint(rules);
    const carried = new Map();
    for (const [end, name] of names) if (name) carried.set(name, [...(carried.get(name) ?? []), end]);
    const exits = new Map(Object.entries(rules.regions['1']).flatMap(([region, r]) => (r.exits ?? []).map((e) => [e.name, { region, to: e.connected_region }])));
    const nameOf = new Map(doorways.map((d) => [d.id, names.get(d.from.join('/'))]));
    const free = doorways.filter((d) => !d.pinned);
    const problems = [];
    for (const d of free) {
        const name = nameOf.get(d.id);
        const [there, back] = [exits.get(name), exits.get(nameOf.get(d.reverse))];
        if (!there || !back) { problems.push(`${d.id} or its reverse ${d.reverse} compiled to no AP exit`); continue; }
        if (carried.get(name).length !== 1) problems.push(`${d.id}: its AP exit "${name}" also carries ${carried.get(name).filter((e) => e !== d.from.join('/')).join(', ')}`);
        if (there.to !== back.region) problems.push(`${d.id}: "${name}" lands in ${there.to}, but its reverse leaves from ${back.region}`);
    }
    if (problems.length) throw new Error(`the staircase shuffle's pool: ${problems.join('; ')}`);
    return {
        kind: 'entrance_shuffle', option: STAIRCASE_SHUFFLE_OPTION, target_groups: groups,
        exits: free.map((d) => {
            const [, x, y] = /_(-?\d+)_(-?\d+)$/.exec(d.from[1]);
            return {
                exit: nameOf.get(d.id), reverse: nameOf.get(d.reverse), group: d.group, place: d.from[0], doorway: d.id,
                label: `${levelName(Number(/\d+$/.exec(d.from[0])[0]))} - ${STAIRCASE_WORDS[d.group]} at ${x},${y}`,
            };
        }),
        fixed: doorways.filter((d) => d.pinned).map((d) => ({ exit: nameOf.get(d.id), reverse: nameOf.get(d.reverse), group: d.group })),
        source: { atlas_id: doc.atlas_id },
        why: 'every staircase the entrance-shuffle classifier leaves free, in its pairs; the pinned ones stay',
    };
}

/** The option and its effect onto the VANILLA compile (an entrance-randomized compile is already one layout). */
function applyStaircaseShuffleOption(doc, rules) {
    const world = rules.world['1'];
    world.options = { ...world.options, [STAIRCASE_SHUFFLE_OPTION]: false };
    world.option_definitions[STAIRCASE_SHUFFLE_OPTION] = {
        type: 'toggle', default: false, display_name: 'Shuffle Staircases',
        description: [
            'Staircases lead to different places.',
            '',
            'Every staircase down is joined to a random staircase up, and going back always takes you where you came',
            'from. One pair near the start stays as it is. The spoiler log lists where each staircase leads.',
            'No staircase leads back into the level it leaves.',
            'Needs randomize_items. Seed 1 always gives the original game.',
        ].join('\n'),
    };
    world.option_effects.push(staircaseShuffleEffect(doc, rules));
}

/**
 * ⛓⛓ ER E4b — **THE PRODUCER'S COMPILE, ON ANY DOC `buildPlaythroughAtlas` RETURNED (OR A COUPLED RETARGET OF IT).**
 * Everything `main` did after the atlas: the event layer, the landing and rope gates, `compileRegionAtlas`, the boss
 * options, the derived-rule table and the producer's own guards — returned rather than printed, so the entrance-shuffle
 * mode (`procgenPipeline/entranceShuffleSteps.js`, through `seedlingEntranceShuffleHooks.mjs`) compiles a shuffled doc
 * through the SAME code that compiles AP_1. `main` is its vanilla caller; `--check` holds AP_1 byte-identical.
 *
 * Run after `buildPlaythroughAtlas()` in this process (the analysis pass's per-region state is read here). The doc's
 * room-local rows are the analysis's; the connections may be any permutation of the vanilla arrivals (E4a: every reader
 * of WHERE a door leads reads the doc's connections).
 *
 * @param {object} doc the atlas
 * @param {object} [o]
 * @param {object} [o.table] the derived-rule table (default: the committed one)
 * @param {{moved: Set<string>}|null} [o.rekey] ER: apply the table by ATLAS ENDPOINT (`TBL.applyDerivedRuleTable`'s `rekey`,
 *   names read off this compile's sidecars, `apExitNamesByEndpoint`), skipping the exits the shuffle moved
 *   (`"<region_id>/<exit_id>"`) by name
 * @param {object|null} [o.roomsAtlas] ER: the AUTHORED atlas `doc` re-wires — the play-time references (`atlas_ref`,
 *   `region_atlas`) name its rooms (`compileRegionAtlas` `roomsAtlasId`, which refuses a doc whose rooms differ)
 * @param {string} [o.gameName] the compiled game's name (default `Seedling Playthrough`; an ER world is its own game)
 * @returns {{rules, report, layer, landingGates, ropes, override, disagrees, uncharged, stray, strayRockEvents, unsealed, rulesText}}
 */
export function compilePlaythroughRules(doc, { table = DERIVED_TABLE, rekey = null, roomsAtlas = null, gameName = GAME_NAME } = {}) {
    movedArrivalSpawns.length = 0;
    setPlaythroughLandingAtlas(doc);
    const layer = playthroughEventLayer(doc);
    const { obstacle, locks, buttons, poles, talks } = layer;
    const landingGates = playthroughLandingGates(doc);
    const ropes = playthroughRopeEvents(doc);
    // ⛓ rules-spinner-alias-guards (b): no event on a slot a tag -1 writer clears (Main.as:222) — refused by name.
    refuseAliasedEvents([...layer.events, ...ropes.events], aliasWritersOf(MAP));
    const { rules, report } = compileRegionAtlas(doc, {
        mapDoc: MAP,
        gameName,
        seed: 1,
        completionItem: VICTORY_ITEM,
        provenance: provenanceOf(doc),
        // ⛓ RULES RA: the graph is DIRECTED and MEASURED so — `strand.py` reads
        // 0 of 242 stranded since fixes (A)+(B). Declared, it stops the runtime's
        // auto-detection from covering the one-way pits and locks with reverse
        // edges that do not exist in the game.
        assumeBidirectionalExits: false,
        arrivalSpawn: playthroughArrivalSpawn,
        // ⛓ RETURN TO MENU (⚖ the user, 2026-10-05): the Menu panel's Restart warps to the start, so returning to
        // the menu is always possible — a per-player flag, never an edge. Read off the substrate's declaration.
        returnToMenu: Boolean(SEEDLING_ENTRY.restartWarp),
        // ⛓ RULES obstacle-events: the saved obstacles' events and the landing edges they gate.
        // ⛓ RULES l38-button-event: and the cross-room button presses (obstacle = the target, side = the button).
        // ⛓ RULES watcher-event: and the cross-room prerequisites (the Watcher's talk, read by the FinalDoor).
        // ⛓ RULES rope-events: and the rope cuts (their gates are priced by the analyzer).
        events: [...layer.events, ...ropes.events],
        // ⛓ RULES lock-events: a latched lock's far-side return costs its event, not the reach of its open side.
        internalExitRules: layer.internalExitRules,
        // ⛓ RULES l63-pole-crossings: and a struck block's crossings, priced by its push paths.
        internalExitGates: layer.internalExitGates,
        // ⛓ RULES game-truth-gaps (R2): and the landings on lethal terrain.
        exitGates: [...layer.exitGates, ...landingGates, ...ropes.exitGates],
        ...(roomsAtlas ? { roomsAtlasId: roomsAtlas.atlas_id, roomsAtlasOf: roomsAtlas } : {}),
    });
    applyBossLocationOptions(rules);
    if (!rekey && !roomsAtlas) applyStaircaseShuffleOption(doc, rules);
    // ⛓⛓ THE DERIVED-RULE TABLE onto AP_1 (session tile-rules-automation-r-a3). Guard 2: the composed rule must equal the
    // table's, truth table for truth table (in the atlas rows before the override, and in the compiled rules, where an event
    // or landing gate ANDs onto the atlas row); the count is held at zero, each disagreement named with what to do.
    // ⛓ ER E4b: on a shuffled doc, by ATLAS ENDPOINT with the moved exits skipped by name (`rekey`); vanilla: by name.
    const names = rekey ? apExitNamesByEndpoint(rules) : null;
    const override = TBL.applyDerivedRuleTable(rules, table, rekey
        ? { rekey: { moved: rekey.moved, apExitOf: (rid, eid) => names.get(`${rid}/${eid}`) ?? null } } : {});
    const disagrees = [...derivedTableAtlasRows.filter((r) => r.compare !== 'equal'), ...override.composedDisagrees];
    // ⛓ RULES l55-waterfall: a floored level is sound only if its entry gate is charged on every way in.
    const uncharged = playthroughEntryGateUncharged(rules);
    const rulesText = stringifyRulesJson(rules);
    // ⛓ RULES rope-events: a rope event the rules NAME must be one this run minted (a refused rope's name in a
    // block-path or lane condition would be an item nothing places).
    const mintedRopes = new Set(ropes.events.map((e) => e.name));
    const named = [...new Set(ROPES.map((r) => ropeEventName(r)).filter((n) => rulesText.includes(JSON.stringify(n))))];
    const stray = named.filter((n) => !mintedRopes.has(n));
    // ⛓ tile-fire-breaks-rocks §4: every rock event the rock rulings credit is an event location this run made.
    const strayRockEvents = unmintedRockEvents(creditedRockEvents(), layer.events.map((e) => e.name));

    // ⛓ rules-er-arrival-charges: a freed staircase arrival is sound only while its region stays sealed in the rules that ship.
    const unsealed = unsealedTurnRounds(rules);

    return { rules, report, layer, landingGates, ropes, override, disagrees, uncharged, stray, strayRockEvents, unsealed, rulesText };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

function main() {
    const check = process.argv.includes('--check');
    const quiet = process.argv.includes('--quiet');
    const doc = buildPlaythroughAtlas();
    const atlasText = compactJsonFile(doc);

    const result = validateRegionAtlas(doc, { mapDoc: MAP });
    if (!quiet) for (const n of notes) console.log(`ANALYSIS: ${n}`);
    for (const e of result.errors) console.error(`ERROR: ${e}`);
    if (!result.ok) process.exit(1);

    const compiled = compilePlaythroughRules(doc);
    const { layer, landingGates, ropes, override, disagrees, uncharged, stray, strayRockEvents, unsealed, rulesText, report } = compiled;
    const { obstacle, locks, buttons, poles, talks } = layer;
    if (disagrees.length) {
        for (const d of disagrees) console.error(`ERROR: ${TBL.composedDisagreeMessage(d)}`);
        process.exit(1);
    }
    // Guard 3: the table's inputs (the maze world payloads, the derivation engine) — on --check a stale table fails.
    const stale = fs.existsSync(TBL.MAZE_PRESET) ? TBL.tableStaleness(DERIVED_TABLE, JSON.parse(fs.readFileSync(TBL.MAZE_PRESET, 'utf8'))) : [];
    for (const s of stale) console.error(`${check ? 'ERROR' : 'WARN'}: ${s}`);
    if (check && stale.length) process.exit(1);
    if (uncharged.length) {
        console.error(`ERROR: a way into a floored level is not charged its entry gate: ${uncharged.map((u) => u.exit).join(', ')}`);
        process.exit(1);
    }
    if (stray.length) {
        console.error(`ERROR: the rules name rope event(s) never minted: ${stray.join(', ')}`);
        process.exit(1);
    }
    if (strayRockEvents.length) {
        console.error(`ERROR: ${strayRockEvents[0]}`);
        process.exit(1);
    }
    if (unsealed.length) {
        for (const u of unsealed) console.error(`ERROR: ${u}`);
        process.exit(1);
    }

    if (check) {
        let bad = 0;
        for (const [file, text] of [[ATLAS_OUT, atlasText], [PRESET_OUT, rulesText]]) {
            const committed = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
            if (committed !== text) {
                console.error(`ERROR: ${path.relative(repoRoot, file)} differs from a fresh build`);
                if (ruleKDStarOn()) console.error(`  (Rule K's D* term is ON here; the committed artifacts are built OFF, so an ON build differs by design)`);
                bad += 1;
            } else {
                console.log(`OK: ${path.relative(repoRoot, file)} matches a fresh build`);
            }
        }
        if (bad) process.exit(1);
    } else {
        fs.mkdirSync(path.dirname(PRESET_OUT), { recursive: true });
        fs.writeFileSync(ATLAS_OUT, atlasText);
        fs.writeFileSync(PRESET_OUT, rulesText);
        console.log(`wrote ${path.relative(repoRoot, ATLAS_OUT)}`);
        console.log(`wrote ${path.relative(repoRoot, PRESET_OUT)}`);
    }

    const s = result.stats;
    const rows = doc.regions.flatMap((r) => r.subgraph?.internal_exits ?? []);
    console.log(
        `${doc.atlas_id} — ${s.regions} regions, ${s.sub_regions} sub-regions, ${s.exits} exits, `
        + `${s.locations} locations, ${s.connections} one-way connections; `
        + `${rows.filter((e) => e.source === 'analyzer').length} computed internal exit(s), `
        + `${rows.filter((e) => (e.source ?? 'manual') !== 'analyzer').length} awaiting a hand-written rule`,
    );
    console.log(`derived-rule table: ${override.applied} element(s) overridden in AP_1, ${derivedTableAtlasRows.length} atlas row(s); `
        + `composed ≠ table: ${disagrees.length}; ${DERIVED_TABLE.excluded?.length ?? 0} exact element(s) excluded by name`);
    console.log(`rules.json — ${report.ap_regions} AP regions, ${report.exits} exits, `
        + `${report.locations ?? s.locations} locations, ${report.unwired_exits?.length ?? 0} unwired exit(s)`);
    console.log(`${movedArrivalSpawns.length} departure-door spawn(s) moved off the door tile (no game link lands there, or the model cannot stand there)`
        + `${quiet ? '' : movedArrivalSpawns.map((m) => `\n  ${m}`).join('')}`);
    console.log(`${obstacle.events.length} obstacle event(s), ${obstacle.exitGates.length} landing edge(s) gated`
        + `${quiet ? '' : obstacle.events.map((e) => `\n  ${e.fields.event_id} ${e.name} @ ${e.fields.side}`).join('')}`
        + `${obstacle.skipped.length ? `; ${obstacle.skipped.length} skipped: ${obstacle.skipped.join('; ')}` : ''}`);
    console.log(`${locks.events.length} lock event(s), ${locks.internalExitRules.length} far-side return(s) priced as their event`
        + `${locks.reused.length ? ` (${locks.reused.join(', ')} reused from the obstacle events)` : ''}`
        + `${quiet ? '' : locks.events.map((e) => `\n  ${e.fields.event_id} ${e.name} @ ${e.fields.side} `
            + `across [${e.fields.across.join(', ')}] rule ${JSON.stringify(e.access_rule)}`).join('')}`
        + `${quiet ? '' : locks.internalExitRules.map((r) => `\n  ${r.region_id} ${r.from} -> ${r.to}: ${JSON.stringify(r.rule)}`).join('')}`);
    console.log(`${buttons.events.length} button event(s), ${buttons.exitGates.length} crossing(s) through their targets gated, `
        + `${buttons.internalExitGates.length} internal crossing(s) through an in-room latch's lock gated`
        + `${buttons.reused.length ? ` (${buttons.reused.join(', ')} reused)` : ''}`
        + `${quiet ? '' : buttons.events.map((e) => `\n  ${e.fields.event_id} ${e.name} @ ${e.fields.side} `
            + `(pressed at L${e.fields.action.presser.level} buttonroom@${e.fields.action.presser.x},${e.fields.action.presser.y})`).join('')}`
        + `${quiet ? '' : buttons.exitGates.map((g) => `\n  gated ${g.region_id}/${g.exit_id}`).join('')}`
        + `${quiet ? '' : buttons.internalExitGates.map((g) => `\n  gated ${g.region_id} ${g.from} -> ${g.to} (in-room press): ${JSON.stringify(g.rule)}`).join('')}`
        + `${buttons.skipped.length ? `; ${buttons.skipped.length} skipped: ${buttons.skipped.join('; ')}` : ''}`);
    console.log(`${locks.credits.length + buttons.credits.length + poles.credits.length} event credit(s) (a second place to earn an event), `
        + `${poles.freed.length} pocket door(s) the barrier does not stand behind`
        + `${quiet ? '' : [...locks.credits, ...buttons.credits, ...poles.credits].map((e) => `\n  ${e.fields.event_id} ${e.name} rule ${JSON.stringify(e.access_rule)}`).join('')}`
        + `${quiet ? '' : poles.freed.map((f) => `\n  free ${f.region_id}/${f.exit_id} (${f.event}): ${f.why}`).join('')}`
        + `; ${poles.unlanded.length} more not landed (no credit on their pocket)`
        + `${quiet ? '' : poles.unlanded.map((f) => `\n  NOT LANDED ${f.region_id}/${f.exit_id} (${f.event}): ${f.why}`).join('')}`);
    // ⛓ rules-pole-credits: the poles another room's button also lights, and where in their own room a thrust earns the event.
    const pressed = crossRoomPolesOf(MAP);
    console.log(`${pressed.length} pole(s) lit by a button in another room: `
        + `${pressed.map((p) => `L${p.level} ${p.type}@${p.x},${p.y} (${Math.floor(p.x / TILE)},${Math.floor(p.y / TILE)}) tag ${p.tag}`).join('; ')}`
        + `${buttons.strikes.map((s) => `\n  ${s.event}: struck from [${s.credited.join(', ')}]${s.uncredited.map((u) => `\n    NOT CREDITED ${u}`).join('')}`).join('')}`);
    console.log(`${poles.events.length} in-room pole event(s), ${poles.exitGates.length} crossing(s) through the bodies they kill gated`
        + `${quiet ? '' : poles.events.map((e) => `\n  ${e.fields.event_id} ${e.name} @ ${e.fields.side}`).join('')}`
        + `${quiet ? '' : poles.exitGates.map((g) => `\n  gated ${g.region_id}/${g.exit_id}: ${JSON.stringify(g.rule)}`).join('')}`
        + `${poles.skipped.length ? `; ${poles.skipped.length} skipped: ${poles.skipped.join('; ')}` : ''}`);
    console.log(`${ropes.events.length} rope cut event(s) [${ropes.events.map((e) => `${e.name} @ ${e.fields.side}`).join('; ')}]; `
        + `${ropes.exitGates.length} departure(s) through a doorway whose landing stands in a lane gated${quiet ? '' : ropes.exitGates.map((g) => `\n  gated ${g.region_id}/${g.exit_id}`).join('')}; `
        + `${ropes.refused.length} rope(s) refused${quiet ? '' : ropes.refused.map((r) => `\n  refused ${r}`).join('')}`);
    console.log(`${talks.events.length} cross-room prerequisite event(s), ${talks.exitGates.length} crossing(s) and `
        + `${talks.eventGates.length} event(s) gated on them`
        + `${quiet ? '' : talks.events.map((e) => `\n  ${e.fields.event_id} ${e.name} @ ${e.fields.side} (${e.fields.action.verb}; gates `
            + `${e.fields.action.gates.map((g) => `L${g.level} ${g.class}@${g.x},${g.y}`).join(', ')})`).join('')}`
        + `${quiet ? '' : talks.exitGates.map((g) => `\n  gated ${g.region_id}/${g.exit_id}`).join('')}`
        + `${quiet ? '' : talks.eventGates.map((g) => `\n  gated event ${g.event_id}`).join('')}`);
    console.log(`${landingGates.length} landing edge(s) gated on the lethal terrain they land on; `
        + `${lethalLandings.filter((l) => !l.gated).length} lethal-terrain landing(s) not gated`
        + `${quiet ? '' : lethalLandings.map((l) => `\n  ${l.gated ? 'GATED' : 'not gated'} ${l.where}: ${l.why}`).join('')}`);
    const turned = (r) => `L${r.landing.from} ${r.landing.door} -> ${apRegionName(r.region_id, r.sub_region ?? undefined)}: ${r.why}`;
    console.log(`${turnRounds.length} staircase arrival(s) free because they turn round`
        + `${quiet ? '' : turnRounds.map((r) => `\n  FREE ${turned(r)}`).join('')}`
        + `; ${turnRoundsOutsidePool.length} charged arrival(s) outside the staircase pool fit too (kept charged)`
        + `${quiet ? '' : turnRoundsOutsidePool.map((r) => `\n  KEPT ${turned(r)}`).join('')}`);
    console.log(`${necessaryDoorsCharged.length} departure(s) charged what every way onto their tile pays`
        + `${quiet ? '' : necessaryDoorsCharged.map((m) => `\n  ${m}`).join('')}`);
    console.log(`${pocketDoorsCharged.length} departure(s) charged the solids that alone open their pocket`
        + `${quiet ? '' : pocketDoorsCharged.map((m) => `\n  ${m}`).join('')}`);
    console.log(`${notes.length} analysis note(s)${quiet ? ' (suppressed; drop --quiet to read them)' : ''}`);
}
