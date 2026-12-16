// Seedling map semantics — what a tile or an entity MEANS for traversal.
// (CC/docs/plans/region-atlas-plan.md, Phase 5a, Deliverable 1.)
//
// `atlases/seedling-map.json` is deliberately semantic-free: the Phase-2
// extractor keeps raw tileset identity so the marking tool renders what the
// game draws and nothing is invented. This module is the other half — the
// TRANSCRIPTION of the game's own collision rules, so the Phase-5 analyzer can
// partition a region into zero-item-reachable components and label the
// crossings between them with the items that open them.
//
// It is data, not policy: no atlas concepts, no AP graph, no DOM. The analyzer
// (procgenPipeline/regionAtlasAnalyzer.js) is game-agnostic and takes the grid
// this module builds; the Phase-5b maze-mode projection will take the same
// tables. Both the browser panel and the Node CLIs import it directly.
//
// --- provenance --------------------------------------------------------------
//
// Everything here is transcribed from a Seedling source checkout (MIT), which
// is OUT of this repo. Line references are to that source at the revision this
// was written against:
//
//   src/Game.as:1909-2004        the 45-case tileset-column switch
//   src/Scenery/Tile.as:23-26    the 38-entry static `types` table
//   src/Scenery/Tile.as:39-77    the type-number comment block (the names)
//   src/Mobile.as:17             `solids = ["Solid","Tree","Rock","Rope","ShieldBoss"]`
//                                — THE oracle for "does this block the player"
//   src/Game.as:2034-2213        the entity construction table (tag -> class)
//
// Because the source is out of repo, drift cannot be caught by a diff. The
// alarm is the census guard in seedlingSemantics.test.js: every `tx` column and
// every entity tag the COMMITTED extract contains must be classified here, and
// the table sizes are pinned. A silent gap is a red test, not a skipped tile.

import { PROFILE } from '../seedlingDemo/seedlingProfile.js';
import { ENTITY_COLLIDERS } from './seedlingEntityColliders.js';
import { SEEDLING_PIXEL_MASKS } from '../seedlingDemo/seedlingPixelMasks.js';
import { blockHolderVerdict, selfHoldTiles } from './seedlingBlockPaths.js';

// --- condition algebra -------------------------------------------------------
//
// Conditions are expressed over the game's ENGINE FLAGS (`hasSword`, `canSwim`,
// …) and its key indices, never over AP item names: the flag is what the source
// tests, and the AP item that sets it is a per-game binding question answered by
// buildFlagItemRules() below, from `games/seedling.json`. Keeping the two apart
// is what lets an item-shuffle change (a new progressive chain, a renamed item)
// land in the config without touching this transcription.

/** A single engine flag, e.g. `flag('hasSword')`. */
export const flag = (name) => ({ flag: name });

/** A boss-lock key index (0-4), which is `Player.hasKey(n)` in the source. */
export const key = (index) => ({ key: index });

/** Disjunction. Collapses a single operand — an `Or` of one is noise. */
export const anyOf = (...parts) => (parts.length === 1 ? parts[0] : { any: parts });

/** Conjunction. Collapses a single operand. */
export const allOf = (...parts) => (parts.length === 1 ? parts[0] : { all: parts });

// --- tile types (Tile.as) ----------------------------------------------------

export const SEEDLING_TILE_SIZE = PROFILE.seedlingTileSize;

/**
 * Tile type numbers -> names, from the comment block at Tile.as:39-77. The
 * INDEX is the `t` a Tile is constructed with; the name is documentation only.
 */
export const TILE_TYPE_NAMES = Object.freeze([
    'Ground', 'Water', 'Stone', 'Brick', 'Dirt', 'Dungeon Tile', 'Pit', 'Shield Tile',
    'Forest', 'Cliff', 'Cliff Stairs', 'Wood', 'Walkable Wood', 'Cave', 'Wood (natural)',
    'Dark Stone', 'Igneous Stone', 'Lava', 'Blue Tile', 'Blue Wall', 'Blue Wall (dark)',
    'Snow', 'Ice', 'Ice Wall', 'Ice Wall (glowing)', 'Waterfall', 'Body Floor', 'Body Wall',
    'Ghost Tile', 'Bridge', 'Ghost Tile Step', 'Igneous-to-Lava', 'Odd Tile', 'Fuchsia Tile',
    'Odd Tile (wall)', 'Rock Wall (dark)', 'Rock Wall', 'Rock Wall (floor)',
]);

/**
 * ⛓ Behaviour-parameters P1 (⚖ Q11): Seedling's tile types BY NAME — ONE
 * name ↔ int table, so a record that means "lava" can say `TILE_TYPE_IDS.lava`
 * instead of a bare 17. The int is the `t` a Tile is constructed with; each
 * name is `TILE_TYPE_NAMES`' entry at that index (the comment block at
 * `Scenery/Tile.as:32-69`, `* 0 = Ground` … `* 37= Rock Wall (floor)`) in
 * camelCase (vendor/seedling), and `TILE_COLUMN_TO_TYPE` (`Game.as:2097`'s
 * `switch(Math.floor(o.@tx / Tile.w))`) builds
 * only these ids. `seedlingSemantics.test.js` holds the two tables together,
 * holds the profile's `*State` keys to their names (one value, two places),
 * and holds every tile-keyed table in the model to a named id.
 */
export const TILE_TYPE_IDS = Object.freeze({
    ground: 0, water: 1, stone: 2, brick: 3, dirt: 4, dungeonTile: 5, pit: 6, shieldTile: 7,
    forest: 8, cliff: 9, cliffStairs: 10, wood: 11, walkableWood: 12, cave: 13, woodNatural: 14,
    darkStone: 15, igneousStone: 16, lava: 17, blueTile: 18, blueWall: 19, blueWallDark: 20,
    snow: 21, ice: 22, iceWall: 23, iceWallGlowing: 24, waterfall: 25, bodyFloor: 26, bodyWall: 27,
    ghostTile: 28, bridge: 29, ghostTileStep: 30, igneousToLava: 31, oddTile: 32, fuchsiaTile: 33,
    oddTileWall: 34, rockWallDark: 35, rockWall: 36, rockWallFloor: 37,
});

/**
 * `Tile.types` verbatim (Tile.as:23-26): the FlashPunk entity `type` each tile
 * number takes in `update()`. Only "Solid" blocks — see SOLID_ENTITY_TYPES.
 * Index 29 (Bridge) is "Unused" in the table because Bridge overwrites `type`
 * every frame from its own opening timer (Tile.as:381-404): closed => "Solid",
 * open => "Tile". It is handled as a gated crossing below.
 */
export const TILE_TYPE_ENTITY_TYPES = Object.freeze([
    'Tile', 'Tile', 'Solid', 'Tile', 'Tile', 'Tile', 'Tile', 'Tile', 'Tile', 'Solid',
    'Tile', 'Solid', 'Tile', 'Tile', 'Solid', 'Solid', 'Tile', 'Tile', 'Tile', 'Solid',
    'Solid', 'Tile', 'Tile', 'Solid', 'Solid', 'Tile', 'Tile', 'Solid', 'Tile', 'Unused',
    'Tile', 'Tile', 'Tile', 'Tile', 'Solid', 'Solid', 'Solid', 'Tile',
]);

/**
 * The types the player actually collides with, from `Mobile.solids`
 * (Mobile.as:17). This is the authoritative solidity oracle for BOTH tiles and
 * entities: an entity whose `type` is not in this set does not block movement,
 * however hostile it looks. Enemies are type "Enemy" and are therefore NOT
 * traversal blockers — enemy avoidance is a playback-bot concern (plan decision
 * 10, stage 5), not a region-split one.
 */
export const SOLID_ENTITY_TYPES = Object.freeze(['Solid', 'Tree', 'Rock', 'Rope', 'ShieldBoss']);

const SOLID_TYPE_SET = new Set(SOLID_ENTITY_TYPES);

/**
 * Tileset COLUMN -> tile type `t`, transcribed from the 45-case switch at
 * Game.as:1909-2004. Only the column matters: the game computes it as
 * `Math.floor(o.@tx / Tile.w)` and ignores `ty` entirely (every placement in
 * the committed extract has ty=0, which the census guard pins).
 *
 * Columns 27-32 all build type 25 (Waterfall) with different pit/continuous/
 * spray flags; those flags are cosmetic (spray emitter, pit shadow, whether the
 * fall continues) and change no collision, so they are recorded in
 * TILE_COLUMN_VARIANTS rather than forking the semantics.
 */
export const TILE_COLUMN_TO_TYPE = Object.freeze([
    /*  0 */ 0, /*  1 */ 0, /*  2 */ 1, /*  3 */ 2, /*  4 */ 3, /*  5 */ 4, /*  6 */ 5,
    /*  7 */ 6, /*  8 */ 7, /*  9 */ 8, /* 10 */ 8, /* 11 */ 9, /* 12 */ 10, /* 13 */ 11,
    /* 14 */ 12, /* 15 */ 13, /* 16 */ 14, /* 17 */ 15, /* 18 */ 16, /* 19 */ 17,
    /* 20 */ 18, /* 21 */ 19, /* 22 */ 20, /* 23 */ 21, /* 24 */ 22, /* 25 */ 23,
    /* 26 */ 24, /* 27 */ 25, /* 28 */ 25, /* 29 */ 25, /* 30 */ 25, /* 31 */ 25,
    /* 32 */ 25, /* 33 */ 26, /* 34 */ 27, /* 35 */ 28, /* 36 */ 29, /* 37 */ 30,
    /* 38 */ 31, /* 39 */ 32, /* 40 */ 33, /* 41 */ 34, /* 42 */ 35, /* 43 */ 36,
    /* 44 */ 37,
]);

/** Non-collision construction flags a column carries (Game.as:1909-2004). */
export const TILE_COLUMN_VARIANTS = Object.freeze({
    0: { grass: false },
    9: { grass: false },
    27: { pit: false, continuous: true, spray: false },
    28: { pit: false, continuous: false, spray: false },
    29: { pit: true, continuous: false, spray: false },
    30: { pit: true, continuous: true, spray: false },
    31: { pit: false, continuous: true, spray: true },
    32: { pit: false, continuous: false, spray: true },
});

// --- cell kinds --------------------------------------------------------------
//
// What the analyzer's flood does with a cell:
//
//   'open'        walk through it for free
//   'wall'        never passable, at any item state — the ordinary region border
//   'gated'       passable once the player has `condition`
//   'directional' passable, but not equally in every direction (see `faces`)
//   'sink'        enterable from anywhere, never leavable — a pit drop. It never
//                 joins two components; the analyzer reports it as a
//                 boundary-exit candidate instead of dropping it silently.
//   'manual'      a real blocker whose rule this transcription cannot derive
//                 (puzzle state, a moving hazard, destructive terrain). Splits
//                 the region and emits an internal exit with NO rule and
//                 `source: 'manual'`, listed as needs-hand-authoring.

export const CELL_KINDS = Object.freeze(['open', 'wall', 'gated', 'directional', 'sink', 'manual']);

const OPEN = Object.freeze({ kind: 'open' });
const WALL = Object.freeze({ kind: 'wall' });

/**
 * Per-tile-type semantics for the types whose behaviour is NOT just their
 * `Tile.types` entry. Everything absent here falls back to that entry: "Solid"
 * => wall, anything else => open.
 *
 * A directional cell carries one or both of:
 *
 *   `faces`  a gate on a geometric FACE of the tile, paid crossing it in either
 *            direction (the cave mouth's north wall)
 *   `dirs`   a gate on MOVING a given way while on the tile, paid only that way
 *            (climbing a waterfall)
 *
 * In both, `null` blocks and a condition node gates. Directions are compass
 * letters with y growing DOWNWARD, so 'N' is decreasing y. Keeping them apart
 * is what makes the cave right: its north face walls off the tile above in both
 * directions, while walking north INTO the cave from below crosses the south
 * face and is free.
 */
export const TILE_TYPE_SEMANTICS = Object.freeze({
    // Water (Tile.as:39, Player.checkDrowning at Player.as:1420): standing in
    // water with no `canSwim` starts the drown timer.
    1: { kind: 'gated', condition: flag('canSwim'), label: 'water' },

    // Pit (Player.checkFallingInPit, Player.as:718): falling in hands the
    // player to the level's <control> object's `fallthrough` target, which is
    // usually a different level entirely — so it leaves the region.
    6: { kind: 'sink', label: 'pit', note: 'drops to the level <control> fallthrough target' },

    // Cave (Tile.check case 13, Tile.as:~600): the tile spawns a 1px-tall Solid
    // along its TOP edge "so you can't enter from above". That entity blocks
    // BOTH ways across the north face — walking down into the cave mouth and
    // walking up out of it — so this is a face wall, not a one-way ledge.
    13: {
        kind: 'directional',
        label: 'cave',
        faces: { N: null },
        note: 'the cave-mouth Solid walls the north FACE — you cannot step down into the mouth or climb back out of it, but walking in from below or the side is free',
    },

    // Lava (Player.checkDrowning, Player.as:1424): without the Dark Suit it
    // damages and drowns.
    17: { kind: 'gated', condition: flag('hasDarkSuit'), label: 'lava' },

    // Ice: walkable, but the player SLIDES on it, which breaks the
    // 4-connectivity assumption this analyzer is built on (a sliding player
    // cannot stop on an arbitrary tile). Walkable so it does not falsely split
    // the region; the region is flagged for review instead.
    22: { kind: 'open', label: 'ice', review: 'sliding ice — 4-connectivity is not the real movement model here' },

    // Waterfall (Player.as:1521): `onWaterfall && (!hasFeather || v.y >= 0)`
    // adds downward acceleration — you are pushed down the fall unless you hold
    // the Feather and are already moving up. Down is free, up needs the Feather.
    25: {
        kind: 'directional',
        label: 'waterfall',
        dirs: { N: flag('hasFeather') },
        note: 'the fall pushes you down; climbing needs the Feather. A DIRECTION gate, not a face gate — going down is free from any side.',
    },

    // Bridge (Tile.as:381-404 + Player.genericHit, Player.as:1096): solid until
    // a "Spear"-typed hit runs its opening timer down. The Ghost Sword's slash
    // also types as "Spear" (Player.as:895), but holding the Ghost Sword
    // already implies holding the Ghost Spear (games/seedling.json's
    // `ghostsword` fusion requires the `spear` item), so that path is strictly
    // weaker and adds nothing to the rule.
    29: { kind: 'gated', condition: flag('hasSpear'), label: 'bridge' },

    // Igneous-to-Lava (Tile.render case 31, Tile.as:~470): standing near it
    // counts down and then turns the tile into Lava (t=17) permanently. Its
    // traversal cost therefore depends on the ORDER the player walks it, which
    // no static rule expresses.
    31: {
        kind: 'manual',
        label: 'igneous',
        reason: 'destructive terrain — becomes Lava once the player stands near it, so its cost depends on walk order',
    },
});

/**
 * ⛓ BLOCK SINKS (session tile-primitives-sphere-order-1, ⚖ 2026-10-25 "Sink from grid terrain") — the tile types a
 * pushed block is DESTROYED on: water, lava, pit (`PushableBlock.as:81`, `PushableBlockFire.as:43`: `myTile.t == 1 ||
 * myTile.t == 17 || myTile.t == 6` → `destroy = true`). Water and lava are type "Tile", not "Solid" (`Tile.as` `types`),
 * so the block slides onto them. `BLOCK_SINK_LABELS` are those types' analysis-grid labels, the form the grid carries.
 */
export const BLOCK_SINK_TILE_TYPES = Object.freeze([TILE_TYPE_IDS.water, TILE_TYPE_IDS.lava, TILE_TYPE_IDS.pit]);
export const BLOCK_SINK_LABELS = Object.freeze(BLOCK_SINK_TILE_TYPES.map((t) => TILE_TYPE_SEMANTICS[t].label));

/** The tile type a tileset column places, or null for an unmapped column. */
export function tileTypeForColumn(column) {
    return TILE_COLUMN_TO_TYPE[column] ?? null;
}

/** The tile type of a `[x, y, tx, ty]` placement from the map extract. */
export function tileTypeForPlacement(placement) {
    return tileTypeForColumn(Math.floor(placement[2] / SEEDLING_TILE_SIZE));
}

/** Traversal semantics of a tile type. Unknown types are treated as walls. */
export function tileSemantics(t) {
    const special = TILE_TYPE_SEMANTICS[t];
    if (special) return special;
    const entityType = TILE_TYPE_ENTITY_TYPES[t];
    if (entityType === undefined) return WALL;
    return SOLID_TYPE_SET.has(entityType) ? WALL : OPEN;
}

// --- entity semantics (Game.as:2034-2213) ------------------------------------
//
// Keyed by the Ogmo TAG, because that is what the extract records. `class` is
// the AS3 class the tag constructs, kept so a reader can find the source.
//
// ⛓ RULES footprints — THE FOOTPRINT IS THE MODEL'S HITBOX, never typed here.
// Every tag the physics model gives a box (`levelWorld.ENTITY_CLASSES`: rect,
// pixel-mask bounding box, trigger) gets it as `hitbox` from the generated
// `seedlingEntityColliders.js`: the constructor offset plus the `setHitbox`
// args, so the rect is `[x + left, x + left + w) x [y + top, y + top + h)`.
// This file used to claim "every scenery class places its hitbox's top-left
// at the Ogmo x/y" and typed a `size` in tiles; it was false for BeamTower
// (8 px up), BossTotem (centred, 12 px down), Totem (32 px down), the Statues
// (3 tiles wide) and the sub-tile NPCs, and nothing compared the two outside
// the gated rows. A `size` remains only on a row the model has NO box for
// (a body that is not there at boot: FallRockLarge, Moonrock; an unplaced
// tag) and on the Buildings, whose `manual` sprite rect contains the mask
// the model collides with; it defaults to 1x1. `entitySealedTiles` then claims only the tiles
// the rect covers COMPLETELY.
//
// `variant` records the constructor argument the tag pins (BreakableRock's
// rockType, MagicalLock's lockType, ShieldLock's shieldType) — it is why two
// tags share one class and get different rules.

const G = (condition, extra = {}) => ({ kind: 'gated', condition, ...extra });
/** A `pixelMaskFootprints` tile the mask covers in PART: the reason its `manual` claim carries. */
const PARTIAL_MASK_REASON = 'per-pixel collision mask (Scenery/Building.as:22) covers this tile in part, and a tile grid '
    + 'cannot hold the remainder — the physics model decides the crossing';
const M = (reason, extra = {}) => ({ kind: 'manual', reason, ...extra });

/**
 * Every entity tag the committed extract contains, classified. Tags whose
 * entity type is not in SOLID_ENTITY_TYPES are 'open' — they are decoration,
 * pickups, enemies, triggers or level furniture that the player walks through.
 */
const TRANSCRIBED_ENTITY_SEMANTICS = Object.freeze({
    // --- item-conditional blockers -------------------------------------------
    // BreakableRock (Puzzlements/BreakableRock.as:41 type "Solid"; broken by
    // Player.genericHit -> hit(hasGhostSword ? 1 : 0), Player.as:1062). BOTH the
    // sword slash (Player.as:895, needs hasSword) and the spear thrust
    // (Player.as:960, needs hasSpear) route through genericHit, so either weapon
    // breaks a plain rock — the kickoff's "Sword" is the sword half of a
    // disjunction the source spells out.
    breakablerock: G(anyOf(flag('hasSword'), flag('hasSpear')), { class: 'BreakableRock', variant: { rockType: 0 } }),
    // The ghost variant only breaks on hit(1), which only the Ghost Sword
    // produces. Holding it already implies a weapon to swing (the fusion needs
    // the spear), so the flag alone is the rule.
    breakablerockghost: G(flag('hasGhostSword'), { class: 'BreakableRock', variant: { rockType: 1 } }),

    // BurnableTree (Scenery/BurnableTree.as:24 type "Solid"; hit(t) burns only
    // when t == "Fire", which Player.as:1003 emits under `if (hasFire)`).
    // ⛓ RULES burnable-trees — it EXTENDS `Tree` (BurnableTree.as:11, :21
    // `super(_x, _y, ...)`), so it inherits Tree's 32x32 hitbox
    // (Scenery/Tree.as:23 `setHitbox(32, 32, 16, 16)` after the +16,+16 move):
    // a 2x2 footprint, exactly as `tree` above. With a hand `size` missing it
    // claimed ONE tile, the flood walked round the other three, and the
    // crossings it blocks (L24's teleporters to L12, L44 r4c2, L37 r0c18)
    // shipped True_. The footprint now comes from the model (`hitbox`).
    burnabletree: G(flag('hasFire'), { class: 'BurnableTree' }),

    // MagicalLock (Puzzlements/MagicalLock.as:40 type "Solid"). Opened by a
    // WandShot whose `shotType` is 1 when the player holds the Fire Wand
    // (Projectiles/WandShot.as:58,120) and 0 otherwise; `lockType <= _t` breaks
    // it. So the plain lock takes either wand and the fire lock takes only the
    // Fire Wand — the disjunction that made leave-one-out ability diffing the
    // wrong tool for this game (ruling 1).
    magicallock: G(anyOf(flag('hasWand'), flag('hasFireWand')), { class: 'MagicalLock', variant: { lockType: 0 } }),
    magicallockfire: G(flag('hasFireWand'), { class: 'MagicalLock', variant: { lockType: 1 } }),

    // ShieldLock (Puzzlements/ShieldLock.as:33). shieldType 0 wants the plain
    // Shield, 1 the Dark Shield. Note the Ogmo tags are the other way round from
    // the class default: `shieldlock` is type 1 (Game.as:2145).
    // ⛓ RULES sided-openers — ONE-SIDED AND LATCHING, like the BossLock below:
    // - `probe: 'W'`: `update()` asks `collide("Player", x - 1, y)` (ShieldLock.as:32),
    //   the lock's box moved one pixel WEST, so only a player touching its WEST face
    //   opens it (the rows `seedlingBossLockCensus.LOCK_PROBE_SIDES` already read);
    // - `persistAttr: 'tag'`: the constructor hands `Lock` `tSet = -2` (ShieldLock.as:26),
    //   `activate` never resets (`Activators.as` holds `_active`), `Lock.turnOff()` writes
    //   `setPersistence(tag, false)` (Lock.as:96) and `Lock.check()` removes it on every
    //   later entry when `tag >= 0 && tSet < 0` (Lock.as:42).
    // Before this slice the two rows were two-way `gated`: a far side the game cannot
    // open it from crossed it on the Shield alone.
    shieldlocknorm: G(flag('hasShield'), { class: 'ShieldLock', variant: { shieldType: 0 }, probe: 'W', persistAttr: 'tag' }),
    shieldlock: G(flag('hasDarkShield'), { class: 'ShieldLock', variant: { shieldType: 1 }, probe: 'W', persistAttr: 'tag' }),

    // BossLock (Puzzlements/BossLock.as:17,34,63): `normType = "Solid"` until
    // `Player.hasKey(keyType)`. The key index is a per-placement attribute
    // (Game.as:2147 `o.@keyType`), so the condition is resolved per entity.
    // ⛓ SWIM T4 — `probe: 'S'`: the key is tested only against a player on the
    // one-pixel row BELOW the lock (BossLock.as:62), so it opens from the south
    // only. Read ONLY under `buildSeedlingRegionGrid`'s `directionalLocks`
    // option (default off), which turns it into `enter` gates.
    // ⛓ RULES (A) — `persistAttr: 'tag'`: once opened, a lock whose `tag` is
    // >= 0 STAYS open, on every later visit too (BossLock.as:43 removes it when
    // `!Game.checkPersistence(tag)`; :81 writes that when it fades). So its
    // `enter` gates refuse only while it is CLOSED: the cell is `latch`ed, and
    // the analyzer lets the far side back through once the near side opened it.
    bosslock: {
        kind: 'gated', class: 'BossLock', conditionFromAttr: 'keyType', condition: null, probe: 'S', persistAttr: 'tag',
    },

    // PushableBlockFire / PushableBlockSpear (Puzzlements/*.as:30 type "Solid";
    // pushed by Player.genericHit's Fire and Spear branches, Player.as:1092-1098).
    pushableblockfire: G(flag('hasFire'), { class: 'PushableBlockFire' }),
    pushableblockspear: G(flag('hasSpear'), { class: 'PushableBlockSpear' }),

    // RopeStart (Puzzlements/RopeStart.as:25 type "Rope" — in Mobile.solids, so
    // it blocks). Cut by genericHit with no type test (`Player.as:1095-1097`),
    // so every arm that reaches genericHit cuts it: the Sword's slash (`:917`),
    // the Spear's thrust (`:989`) and Fire (`:1032`) — ⚖ the user, 2026-10-21:
    // "Yes, fire should count too" (RULES rope-events).
    // Constructed specially at Game.as:2419-2427 with the rope's far end (the
    // x of its LAST node: the `for each` keeps the last), and until the cut its
    // hitbox spans that whole run (`setHitbox(_xend - _x + 16, 16, 8, 8)`,
    // RopeStart.as:26) — so the whole run is solid at the cut's condition. The
    // extract carries the far end in `nodes[]`, not as an attribute, so
    // `spanNode` reads it there (RULES rules-l39 F1). After the cut only the
    // pulley tile stays solid (`:40-47`); a cut on another visit is the rope's
    // event (`seedlingObstacleEvents`), and AP items never leave, so the run's
    // own condition is the crossing's price either way.
    rope: G(anyOf(flag('hasSword'), flag('hasSpear'), flag('hasFire')), { class: 'RopeStart', spanAttr: 'xend', spanNode: true }),

    // --- puzzle-state blockers: solid until a protocol is satisfied ----------
    // Activators subclasses that start `type = normType` ("Solid") and clear to
    // "" when their button/room-clear condition fires (Puzzlements/Lock.as:20,
    // 34, 88; Cover.as:20,34,48). No item is involved, so no rule is derivable.
    lock: M('button/room-clear puzzle — Lock clears when its tset button fires or the room is empty of enemies', { class: 'Lock' }),
    grasslock: M('button/room-clear puzzle (GrassLock extends Lock)', { class: 'GrassLock' }),
    wandlock: M('wand-shot puzzle (WandLock extends Lock) — clears on activation, not on holding the Wand', { class: 'WandLock' }),
    rocklock: M('rock-placement puzzle (RockLock extends Lock)', { class: 'RockLock' }),
    cover: M('Cover clears while something (a Chest) sits under it, and resets otherwise', { class: 'Cover' }),
    pushableblock: M('plain pushable block — solid, moved by walking into it; passability depends on push geometry', { class: 'PushableBlock' }),
    // ⛓ rules-ap-chest-solid — `persistAttr: 'tag'`: an opened chest STAYS open on every later visit — `open()` clears its
    // slot (`Chest.as:89`; `Pickups/APChest.as:92`) and `check()` removes it on a later entry while `tag >= 0`
    // (`Chest.as:41-43`; `APChest.as:66-68`). Read only where a row also gives the cell `enter` gates.
    chest: M('Chest is solid until opened (no item requirement, but an interaction)', { class: 'Chest', persistAttr: 'tag' }),
    fallrock: M('FallRock drops on a trigger and is solid where it lands', { class: 'FallRock' }),
    fallrocklarge: M('FallRockLarge drops on a trigger and is solid where it lands', { class: 'FallRockLarge', size: [2, 2] }),
    moonrock: M('Moonrock is solid until its puzzle clears', { class: 'Moonrock', size: [3, 3] }),

    // --- moving solids: solid, but not in one place -------------------------
    crusher: M('moving hazard — Crusher sweeps across tiles', { class: 'Crusher' }),
    pulser: M('moving hazard — Pulser', { class: 'Pulser' }),
    spinningaxe: M('moving hazard — SpinningAxe', { class: 'SpinningAxe' }),
    lavachain: M('moving hazard — LavaChain', { class: 'LavaChain' }),
    beamtower: M('BeamTower is solid and fires a beam across the room', { class: 'BeamTower' }),
    bombpusher: M('BombPusher is a solid that moves', { class: 'BombPusher' }),

    // --- bosses and set pieces ----------------------------------------------
    bosstotem: M('boss set piece (type "Enemy"+"Solid")', { class: 'BossTotem' }),
    finalboss: M('boss set piece', { class: 'FinalBoss' }),
    shieldboss: M('boss set piece (type "ShieldBoss", which Mobile.solids blocks on)', { class: 'ShieldBoss' }),
    frozenboss: M('boss set piece with an off-centre hitbox', { class: 'FrozenBoss' }),
    tentaclebeast: M('boss set piece — collides through a per-pixel mask; its footprint is the mask\'s bounding box', { class: 'TentacleBeast' }),
    finaldoor: M('FinalDoor opens on the endgame condition', { class: 'FinalDoor' }),
    treelarge: M('TreeLarge collides through a per-pixel mask (Scenery/TreeLarge.as:22-30); its footprint is the mask\'s bounding box, and the physics model decides each crossing', { class: 'TreeLarge' }),

    // --- unconditional solids ------------------------------------------------
    // Scenery. Footprints are the model's hitboxes (`hitbox`, attached below).
    tree: { kind: 'wall', class: 'Tree' },
    treebare: { kind: 'wall', class: 'Tree', variant: { bare: true } },
    opentree: { kind: 'wall', class: 'OpenTree' },
    rock: { kind: 'wall', class: 'Rock' },
    rock2: { kind: 'wall', class: 'Rock', variant: { rockType: 1 } },
    rock3: { kind: 'wall', class: 'Rock', variant: { rockType: 2 } },
    rock4: { kind: 'wall', class: 'Rock', variant: { rockType: 3 } },
    pole: { kind: 'wall', class: 'Pole' },
    brickpole: { kind: 'wall', class: 'BrickPole' },
    brickwell: { kind: 'wall', class: 'BrickWell' },
    dungeonspire: { kind: 'wall', class: 'DungeonSpire' },
    bar: { kind: 'wall', class: 'Bar' },
    barstool: { kind: 'wall', class: 'Barstool' },
    bed: { kind: 'wall', class: 'Bed' },
    dresser: { kind: 'wall', class: 'Dresser' },
    snowhill: { kind: 'wall', class: 'SnowHill' },
    statue1: { kind: 'wall', class: 'Statue' },
    statue2: { kind: 'wall', class: 'Statue', variant: { statueType: 1 } },
    shieldstatue: { kind: 'wall', class: 'ShieldStatue' },
    oraclestatue: { kind: 'wall', class: 'OracleStatue' },
    ruinedpillar: { kind: 'wall', class: 'RuinedPillar' },
    moonrockpile: { kind: 'wall', class: 'MoonrockPile' },
    planttorch: { kind: 'wall', class: 'PlantTorch' },
    bonetorch: { kind: 'wall', class: 'BoneTorch' },
    bonetorch2: { kind: 'wall', class: 'BoneTorch', variant: { boneType: 1 } },
    iceturret: { kind: 'wall', class: 'IceTurret' },
    // Buildings collide through a Pixelmask (Scenery/Building.as:22), so their
    // real outline is per-pixel and this transcription does not have it. Neither
    // rectangle approximation is safe: the sprite rect swallows the building's
    // OWN doorway (OverWorld.oel puts the teleporter into the house at the
    // centre of a 3x3 rect), and shrinking it would merge rooms a wall really
    // separates. So a building is `manual` — real crossing material with no
    // derivable outline. Everything walks THROUGH it in the flood, so a house
    // standing in open ground costs nothing, and a building that is genuinely
    // the only way between two areas becomes a hand-authoring row instead of an
    // invented wall. `size` is the sprite rectangle: it CONTAINS the mask's
    // bounding box (the model's), so every tile the mask can block is one the
    // model is asked about — see ENTITY_SEMANTICS below.
    // ⛓ PIXELMASK FOOTPRINTS: a grid built with `pixelMaskFootprints` takes the
    // outline from the mask itself (`entityMaskTiles`), and a building is `manual`
    // only on the tiles its mask covers in part (`PARTIAL_MASK_REASON`); the
    // reason below is the sprite-rect grid's, still true there.
    building: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [4, 4], pixelMask: true }),
    building1: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [3, 3], pixelMask: true, variant: { buildingType: 1 } }),
    building2: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [4, 4], pixelMask: true, variant: { buildingType: 2 } }),
    building3: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [3, 7], pixelMask: true, variant: { buildingType: 3 } }),
    building4: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [9, 9], pixelMask: true, variant: { buildingType: 4 } }),
    building5: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [4, 4], pixelMask: true, variant: { buildingType: 5 } }),
    building6: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [5, 8], pixelMask: true, variant: { buildingType: 6 } }),
    building7: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [5, 6], pixelMask: true, variant: { buildingType: 7 } }),
    building8: M('per-pixel collision mask (Scenery/Building.as:22) is not transcribed — its outline has to be authored by hand', { class: 'Building', size: [12, 4], pixelMask: true, variant: { buildingType: 8 } }),
    // NPCs size their hitbox from their graphic (NPCs/NPC.as) and are "Solid".
    adnanchar: { kind: 'wall', class: 'AdnanCharacter' },
    forestchar: { kind: 'wall', class: 'ForestCharacter' },
    hermit: { kind: 'wall', class: 'Hermit' },
    introchar: { kind: 'wall', class: 'IntroCharacter' },
    karlore: { kind: 'wall', class: 'Karlore' },
    oracle: { kind: 'wall', class: 'Oracle' },
    rekcahdam: { kind: 'wall', class: 'Rekcahdam' },
    sensei: { kind: 'wall', class: 'Sensei' },
    sign: { kind: 'wall', class: 'Sign' },
    totem: { kind: 'wall', class: 'Totem' },
    witch: { kind: 'wall', class: 'Witch' },
    yeti: { kind: 'wall', class: 'Yeti' },

    // --- non-blocking --------------------------------------------------------
    // Enemies: type "Enemy", absent from Mobile.solids, so they do not block.
    bob: { kind: 'open', class: 'Bob' },
    bobsoldier: { kind: 'open', class: 'BobSoldier' },
    bulb: { kind: 'open', class: 'Bulb' },
    darktrap: { kind: 'open', class: 'DarkTrap' },
    drill: { kind: 'open', class: 'Drill' },
    flyer: { kind: 'open', class: 'Flyer' },
    grenade: { kind: 'open', class: 'Grenade' },
    icetrap: { kind: 'open', class: 'IceTrap' },
    jellyfish: { kind: 'open', class: 'Jellyfish' },
    lavaboss: { kind: 'open', class: 'LavaBoss' },
    lavarunner: { kind: 'open', class: 'LavaRunner' },
    lavatrap: { kind: 'open', class: 'LavaTrap' },
    puncher: { kind: 'open', class: 'Puncher' },
    sandtrap: { kind: 'open', class: 'SandTrap' },
    spinner: { kind: 'open', class: 'Spinner' },
    turret: { kind: 'open', class: 'Turret' },
    wallflyer: { kind: 'open', class: 'WallFlyer' },
    lightbosscontroller: { kind: 'open', class: 'LightBossController' },
    lightbosstotem: { kind: 'open', class: 'LightBossTotem' },
    // Pickups: type is never set, so "".
    bosskey: { kind: 'open', class: 'BossKey' },
    conch: { kind: 'open', class: 'Conch' },
    darkshield: { kind: 'open', class: 'DarkShield' },
    darksuit: { kind: 'open', class: 'DarkSuit' },
    feather: { kind: 'open', class: 'Feather' },
    firewand: { kind: 'open', class: 'FireWand' },
    fire: { kind: 'open', class: 'Fire' },
    ghostspear: { kind: 'open', class: 'GhostSpear' },
    ghostsword: { kind: 'open', class: 'GhostSword' },
    health: { kind: 'open', class: 'HealthPickup' },
    seed: { kind: 'open', class: 'Seed' },
    shield: { kind: 'open', class: 'Shield' },
    sword: { kind: 'open', class: 'Sword' },
    torchpickup: { kind: 'open', class: 'TorchPickup' },
    totempart: { kind: 'open', class: 'BossTotemPart' },
    wand: { kind: 'open', class: 'Wand' },
    // Triggers, decoration and level furniture.
    arrowtrap: { kind: 'open', class: 'ArrowTrap' },
    button: { kind: 'open', class: 'Button' },
    buttonroom: { kind: 'open', class: 'ButtonRoom' },
    lightpole: { kind: 'open', class: 'LightPole' },
    lightray: { kind: 'open', class: 'LightRay' },
    littlestones: { kind: 'open', class: 'LittleStones' },
    orb: { kind: 'open', class: 'Orb' },
    pod: { kind: 'open', class: 'Pod' },
    pull: { kind: 'open', class: 'Pull' },
    shadow: { kind: 'open', class: 'Shadow' },
    torch: { kind: 'open', class: 'Torch' },
    watcher: { kind: 'open', class: 'Watcher' },
    whirlpool: { kind: 'open', class: 'Whirlpool' },
    wire: { kind: 'open', class: 'Wire' },
    // Level links. Not blockers — and not the analyzer's business either: a
    // boundary exit is authored in the marking tool, from these very entities.
    stairsup: { kind: 'open', class: 'Stairs', link: true },
    stairsdown: { kind: 'open', class: 'Stairs', link: true },
    teleporter: { kind: 'open', class: 'Teleporter', link: true },
});

/**
 * The transcription with the MODEL's hitbox attached: every tag
 * `seedlingEntityColliders.js` has a box for carries it as `hitbox`
 * (`{left, top, w, h}` in pixels from the placement), and that is the
 * footprint `entityPixelRect` reads. See the ⛓ RULES footprints note above.
 */
export const ENTITY_SEMANTICS = Object.freeze(Object.fromEntries(
    Object.entries(TRANSCRIBED_ENTITY_SEMANTICS).map(([tag, row]) => {
        const box = ENTITY_COLLIDERS[tag];
        // A Building (`pixelMask: true`) keeps its sprite rect: it is `manual`,
        // so its footprint is where the physics model is ASKED, and the sprite
        // contains the mask's bounding box (`scripts/procgen/seedlingFootprints.test.js` pins
        // that). Its tighter box would only rename sub-regions — the starter
        // atlas's hub among them — and move no crossing.
        if (!box || row.pixelMask) return [tag, row];
        return [tag, Object.freeze({ ...row, hitbox: Object.freeze({ left: box.left, top: box.top, w: box.w, h: box.h }) })];
    }),
));

/**
 * Ogmo tags that are LEVEL PROPERTIES, not map objects: Game.as reads them off
 * `xml.objects[0]` to set a world-wide flag and never constructs an entity
 * (Game.as:1871-1890 for the light/weather ones, 2048-2065 for control and
 * droplet). They have coordinates in the file but no presence on the map, so
 * they are deliberately unclassified rather than silently 'open'.
 */
export const LEVEL_PROPERTY_TAGS = Object.freeze([
    'blur', 'blur2', 'control', 'daynight', 'droplet', 'lightalpha', 'snow',
]);

const LEVEL_PROPERTY_SET = new Set(LEVEL_PROPERTY_TAGS);

/** True when a tag is a level property rather than a placed entity. */
export const isLevelPropertyTag = (tag) => LEVEL_PROPERTY_SET.has(tag);

/**
 * Traversal semantics of one placed entity, with per-placement attributes
 * resolved (BossLock's key index). Returns null for a level-property tag and
 * for a tag this transcription does not know — the caller reports those; the
 * census guard keeps the second case from ever reaching real data.
 */
export function entitySemantics(entity) {
    const tag = entity?.type;
    if (tag === undefined || isLevelPropertyTag(tag)) return null;
    const base = ENTITY_SEMANTICS[tag];
    if (!base) return null;
    // ⛓ RULES sided-openers — `persists` is read for EVERY row that names a `persistAttr` (the ShieldLock's
    // condition is a class constant, not a per-placement attribute; it used to be read only beside one).
    const withPersists = (row) => {
        if (!base.persistAttr) return row;
        const t = Number(entity.attrs?.[base.persistAttr]);
        return { ...row, persists: Number.isInteger(t) && t >= 0 };
    };
    if (base.conditionFromAttr) {
        const raw = entity.attrs?.[base.conditionFromAttr];
        const index = Number(raw);
        if (!Number.isInteger(index)) {
            return { ...base, kind: 'manual', reason: `${base.class}: ${base.conditionFromAttr}="${raw}" is not an integer key index` };
        }
        return withPersists({ ...base, condition: key(index) });
    }
    return withPersists(base);
}

/**
 * The entity's hitbox in PIXELS: the model's `hitbox` placed at its Ogmo x/y,
 * or — for a row the model has no box for — `size` tiles from the x/y.
 */
export function entityPixelRect(entity, semantics) {
    const box = semantics?.hitbox;
    let [w, h] = semantics?.size ?? [1, 1];
    let pw = box ? box.w : Math.max(1, w) * SEEDLING_TILE_SIZE;
    const ph = box ? box.h : Math.max(1, h) * SEEDLING_TILE_SIZE;
    const x = entity.x + (box?.left ?? 0);
    const y = entity.y + (box?.top ?? 0);
    // RopeStart's hitbox spans from its x to the rope's far end (Game.as:2419-2427,
    // RopeStart.as:26), so its width is per placement: an attribute, or (`spanNode`)
    // the x of the entity's LAST node.
    if (semantics?.spanAttr) {
        const raw = entity.attrs?.[semantics.spanAttr] ?? (semantics.spanNode ? entity.nodes?.at(-1)?.x : undefined);
        const end = Number(raw);
        if (raw !== undefined && Number.isInteger(end) && end >= entity.x) pw = end - entity.x + SEEDLING_TILE_SIZE;
    }
    return { x, y, w: pw, h: ph };
}

/** The tile rect an entity's hitbox touches: every tile it overlaps, whole or in part. */
export function entityFootprint(entity, semantics) {
    const rect = entityPixelRect(entity, semantics);
    const T = SEEDLING_TILE_SIZE;
    const x = Math.floor(rect.x / T);
    const y = Math.floor(rect.y / T);
    return {
        x,
        y,
        w: Math.max(1, Math.ceil((rect.x + rect.w) / T) - x),
        h: Math.max(1, Math.ceil((rect.y + rect.h) / T) - y),
    };
}

/**
 * ⛔ THE TILES AN ENTITY ACTUALLY SEALS — not the ones it merely touches
 * (R7 slice 5).
 *
 * `entityFootprint` claims every tile the hitbox touches. For the 994
 * grid-aligned wall entities that is exactly the hitbox. For the **29 that are placed off the 16 px grid** it is a lie in the
 * dangerous direction: `planttorch@120,152`'s 16x16 rect covers the bottom-right
 * QUARTER of tile (7,9) and three more quarters elsewhere, and calling all four
 * tiles walls sealed the only route to L62's north island — and with it the
 * Ghost Spear, and with it every location `worlds/seedling/Rules.py` puts behind
 * the Ghost Spear.
 *
 * A tile-granular grid cannot hold a quarter-tile obstacle, and the arc's law
 * says which way to round: a permissive refusal costs a hand-authoring row, an
 * accurate-looking wall seals a map
 * (`feedback_accurate_wall_beats_permissive_refusal`). So an entity claims a
 * tile only when its hitbox covers that tile COMPLETELY; a partly-covered tile
 * is walkable, because the player's 4x5 box goes round.
 *
 * ⚠ The bound this rounds away, named: an entity offset by 13 px or more would
 * leave a strip narrower than the player. `entityStrandedTiles` reports every
 * partly-covered tile whose free remainder is too thin, so the bound is counted
 * rather than assumed — it is currently ZERO across all 116 levels.
 */
export function entitySealedTiles(entity, semantics) {
    const r = entityPixelRect(entity, semantics);
    const T = SEEDLING_TILE_SIZE;
    const tiles = [];
    for (let ty = Math.floor(r.y / T); ty * T < r.y + r.h; ty += 1) {
        for (let tx = Math.floor(r.x / T); tx * T < r.x + r.w; tx += 1) {
            if (tx * T >= r.x && ty * T >= r.y && (tx + 1) * T <= r.x + r.w && (ty + 1) * T <= r.y + r.h) {
                tiles.push([tx, ty]);
            }
        }
    }
    return tiles;
}

/**
 * The tiles one entity CLAIMS on a region grid, each with the semantics it claims there — the one place
 * `buildSeedlingRegionGrid` and the census (`census-seedling-offgrid-blockers.mjs`) both read, so the grid's
 * seal and the census's question are the same tiles.
 *
 * With `pixelMaskFootprints`, a Building (`pixelMask: true`) and every entity that SEALS (any kind but
 * `manual`) whose model collider is a pixel mask claim by the MASK (`entityMaskTiles`, the same
 * `seedlingEntityColliders` row the model collides with) instead of its bounding rect, each tile getting what
 * the entity's own law gives a tile its body covers whole or in part:
 *   - a Building: a fully opaque tile is a wall, a partly covered one stays `manual` (`PARTIAL_MASK_REASON`) —
 *     the 3-way law, ⚖ 2026-10-25;
 *   - a sealing entity (a pixel-mask wall: snowhill, opentree): a fully opaque tile is sealed as the entity's
 *     kind, a partly covered one is walkable — the rounding law `entitySealedTiles` applies to a rect.
 * A clear tile is never claimed. A `manual` set piece (TreeLarge, the TentacleBeast) keeps its rect: it seals
 * nothing, and its rect is where the model is asked. ⛓ RULES collider-mismatch: this used to be the Buildings
 * only, so a pixel-mask wall sealed its mask's bounding rect, and the notch the game lets the player into (L47's
 * door, the open trees' doorways) was a wall (`probe-seedling-collider-cells.mjs`).
 */
export function entityClaims(entity, semantics, { pixelMaskFootprints = false } = {}) {
    const byMask = pixelMaskFootprints && (semantics.pixelMask || semantics.kind !== 'manual');
    const masked = byMask ? entityMaskTiles(entity) : null;
    if (!masked) return entitySealedTiles(entity, semantics).map((tile) => ({ tile, semantics }));
    const manual = semantics.kind === 'manual';
    return masked.filter(({ cover }) => cover === 'full' || (cover === 'partial' && manual)).map(({ tile, cover }) => ({
        tile,
        semantics: !manual ? semantics : (cover === 'full' ? { ...semantics, kind: 'wall' } : { ...semantics, reason: PARTIAL_MASK_REASON }),
    }));
}

/**
 * ⛓ PIXELMASK FOOTPRINTS (session tile-primitives-pixelmask-l86) — the tiles a
 * pixel-mask entity's BITMAP touches, each with its coverage: `'full'` (every
 * pixel opaque), `'none'` (not one) or `'partial'`. The bitmap is the model's
 * (`seedlingPixelMasks.js`, named per tag by `seedlingEntityColliders.js`),
 * placed at the collider's offset from the Ogmo x/y. Null for a tag with no
 * bitmap. `buildSeedlingRegionGrid`'s `pixelMaskFootprints` reads it.
 */
export function entityMaskTiles(entity) {
    const box = ENTITY_COLLIDERS[entity.type];
    const mask = box?.mask ? SEEDLING_PIXEL_MASKS[box.mask] : null;
    if (!mask) return null;
    const T = SEEDLING_TILE_SIZE;
    const mx = entity.x + box.left;
    const my = entity.y + box.top;
    const out = [];
    for (let ty = Math.floor(my / T); ty * T < my + mask.h; ty += 1) {
        for (let tx = Math.floor(mx / T); tx * T < mx + mask.w; tx += 1) {
            let n = 0;
            for (let py = ty * T; py < (ty + 1) * T; py += 1) {
                const row = mask.rows[py - my];
                if (row === undefined) continue;
                for (let px = tx * T; px < (tx + 1) * T; px += 1) if (row[px - mx] === '#') n += 1;
            }
            out.push({ tile: [tx, ty], cover: n === T * T ? 'full' : (n === 0 ? 'none' : 'partial') });
        }
    }
    return out;
}

/** The player's collision box, from the physics model (playerPhysicsV2). */
export const SEEDLING_PLAYER_BOX = Object.freeze({ w: 4, h: 5 });

/**
 * Partly-covered tiles whose free remainder is thinner than the player box in
 * BOTH axes — the tiles `entitySealedTiles` calls walkable and might be wrong
 * about. Reported so the bound is measured; see that function's ⚠.
 */
export function entityStrandedTiles(entity, semantics) {
    const r = entityPixelRect(entity, semantics);
    const T = SEEDLING_TILE_SIZE;
    const out = [];
    for (let ty = Math.floor(r.y / T); ty * T < r.y + r.h; ty += 1) {
        for (let tx = Math.floor(r.x / T); tx * T < r.x + r.w; tx += 1) {
            const x0 = Math.max(tx * T, r.x);
            const y0 = Math.max(ty * T, r.y);
            const x1 = Math.min((tx + 1) * T, r.x + r.w);
            const y1 = Math.min((ty + 1) * T, r.y + r.h);
            if (x1 - x0 >= T && y1 - y0 >= T) continue; // fully sealed, not stranded
            // The widest free strip left in each axis: the tile minus the
            // covered band, taken on whichever side of it is larger.
            const freeX = Math.max(x0 - tx * T, (tx + 1) * T - x1);
            const freeY = Math.max(y0 - ty * T, (ty + 1) * T - y1);
            const spansX = x1 - x0 >= T;
            const spansY = y1 - y0 >= T;
            if ((spansY && freeX < SEEDLING_PLAYER_BOX.w) || (spansX && freeY < SEEDLING_PLAYER_BOX.h)) {
                out.push([tx, ty]);
            }
        }
    }
    return out;
}

// --- flag -> AP item rules ---------------------------------------------------
//
// The tables above speak the game's flags. Rules in an atlas have to speak AP
// ITEM NAMES, and the mapping between them lives in the per-game engine binding
// (`flashPanel/games/seedling.json`, plan decision 6), not here:
//
//   items[]              flash item name -> the engine property it sets
//   ap_items[]           flash item name -> AP item name
//   progressive_items{}  a '!'-prefixed AP item whose Nth copy grants the Nth
//                        flash item in the list  => Has(name, count = N)
//   fusion_items[]       a flash item that appears only when several other
//                        things are held => And of their rules
//
// A flag with no AP item behind it resolves to null, and the analyzer turns that
// crossing into a hand-authoring row rather than inventing a rule.

const has = (itemName, count = 1) => (count === 1
    ? { rule: 'Has', args: { item_name: itemName } }
    : { rule: 'Has', args: { item_name: itemName, count } });

/**
 * Build `{ flags, keys, unresolved }` from a flashPanel per-game config.
 *
 * `flags[property]` is the Rule Builder tree for "the engine flag `property` is
 * set"; `keys[n]` is the tree for `Player.hasKey(n)`.
 */
export function buildFlagItemRules(gameConfig) {
    const apByFlash = new Map();
    for (const item of gameConfig?.ap_items ?? []) {
        if (typeof item?.flash_name === 'string' && typeof item?.ap_name === 'string') {
            apByFlash.set(item.flash_name, item.ap_name);
        }
    }

    // flash item name -> rule. Direct items first, then the progressive chains
    // (whose members are not themselves AP items), then fusions (which are built
    // out of both).
    const ruleByFlash = new Map();
    for (const [flashName, apName] of apByFlash) {
        if (!flashName.startsWith('!')) ruleByFlash.set(flashName, has(apName));
    }
    for (const [progressive, chain] of Object.entries(gameConfig?.progressive_items ?? {})) {
        const apName = apByFlash.get(progressive);
        if (!apName || !Array.isArray(chain)) continue;
        chain.forEach((flashName, i) => ruleByFlash.set(flashName, has(apName, i + 1)));
    }
    const unresolved = [];
    for (const fusion of gameConfig?.fusion_items ?? []) {
        const parts = [];
        let ok = true;
        for (const flagName of fusion.requires_flags ?? []) {
            const apName = apByFlash.get(flagName);
            if (apName) parts.push(has(apName)); else ok = false;
        }
        for (const itemName of fusion.requires_items ?? []) {
            const rule = ruleByFlash.get(itemName);
            if (rule) parts.push(rule); else ok = false;
        }
        for (const [progressive, count] of Object.entries(fusion.requires_progressive ?? {})) {
            const apName = apByFlash.get(progressive);
            if (apName) parts.push(has(apName, count)); else ok = false;
        }
        if (!ok || parts.length === 0) {
            unresolved.push(`fusion item "${fusion.result}" has requirements with no AP item behind them`);
            continue;
        }
        ruleByFlash.set(fusion.result, parts.length === 1 ? parts[0] : { rule: 'And', children: parts });
    }

    // engine property -> rule, via items[].
    const flags = {};
    for (const item of gameConfig?.items ?? []) {
        if (item?.op !== undefined || item?.value !== true) continue; // counters, not flags
        const rule = ruleByFlash.get(item.flash_name);
        if (!rule) {
            unresolved.push(`flash item "${item.flash_name}" (property ${item.property}) has no AP item behind it`);
            continue;
        }
        flags[item.property] = rule;
    }

    // Key indices. Keys set no engine property (Player.hasKey reads its own
    // array), so they are matched on the `key<N>` flash-name convention.
    const keys = {};
    for (const [flashName, apName] of apByFlash) {
        const m = /^key(\d+)$/.exec(flashName);
        if (m) keys[Number(m[1])] = has(apName);
    }

    return { flags, keys, unresolved };
}

/**
 * Turn a condition node from the tables above into a Rule Builder tree, or null
 * when any leaf has no AP item behind it (the crossing then needs hand
 * authoring). `And`/`Or` children are flattened and de-duplicated so a crossing
 * whose two paths share a requirement does not emit it twice.
 */
export function resolveCondition(condition, flagRules) {
    if (condition == null) return null;
    if (condition.flag !== undefined) return flagRules?.flags?.[condition.flag] ?? null;
    if (condition.key !== undefined) return flagRules?.keys?.[condition.key] ?? null;
    for (const [op, ruleName] of [['any', 'Or'], ['all', 'And']]) {
        if (!Array.isArray(condition[op])) continue;
        const children = [];
        const seen = new Set();
        for (const part of condition[op]) {
            const resolved = resolveCondition(part, flagRules);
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
    return null;
}

/** Stable identity for a condition node, so equal conditions merge. */
export function conditionKey(condition) {
    if (condition == null) return 'none';
    if (condition.flag !== undefined) return `flag:${condition.flag}`;
    if (condition.key !== undefined) return `key:${condition.key}`;
    if (condition.event !== undefined) return `event:${condition.event}`;
    if (Array.isArray(condition.any)) return `any(${condition.any.map(conditionKey).sort().join('|')})`;
    if (Array.isArray(condition.all)) return `all(${condition.all.map(conditionKey).sort().join('&')})`;
    return `unknown:${JSON.stringify(condition)}`;
}

// --- cliffsides --------------------------------------------------------------

/**
 * ⛔ A CLIFFSIDE IS HALF A TILE, NOT A TILE (R7 slice 5).
 *
 * `Game.as:2084-2089` builds one `CliffSide` per `<cliffsides>` placement with
 * `frame = floor(tx / 16)`, and `Scenery/CliffSide.as:15-34` gives each frame a
 * **Pixelmask**, not a hitbox. All five masks are 16x16 images whose opaque part
 * is a HALF of the tile (measured from the model's own extraction of the PNGs,
 * `seedlingDemo/seedlingPixelMasks.js`):
 *
 *   0 `CliffSideMaskL`   x 0..7   solid — the left half
 *   1 `CliffSideMaskR`   x 8..15  solid — the right half
 *   2 `CliffSideMaskLU`  the top half AND the left half (an L corner)
 *   3 `CliffSideMaskRU`  the top half AND the right half
 *   4+ `CliffSideMaskU`  the top half
 *
 * Calling the whole cell a wall is therefore an OVER-approximation, and the
 * arc's own law says which direction that error runs in: an accurate-looking
 * wall seals a map, where a permissive refusal only costs a hand-authoring row
 * (`feedback_accurate_wall_beats_permissive_refusal`; the mask expansion of
 * slice 4 was the same mistake pointing the other way). It sealed L100: the
 * teleporter to L101 sits east of a column of `MaskL` cells whose free RIGHT
 * half is the way past, and the whole-tile wall closed the only route to
 * Dungeon 8's tail.
 *
 * The honest reading needs no new vocabulary — a half-solid tile is exactly
 * what `faces` describes. The free half always touches three of the four edges,
 * so only the face on the solid side is blocked: you cannot enter a `MaskL`
 * cell across its WEST face (you would have to be inside the mask), but the
 * free right half reaches its north, south and east edges. The player box is
 * 4 px wide against an 8 px free half, so the half really is passable
 * (`playerPhysicsV2.playerBoxAt`).
 */
export const CLIFFSIDE_FRAME_FACES = Object.freeze({
    0: Object.freeze({ W: null }),
    1: Object.freeze({ E: null }),
    2: Object.freeze({ W: null, N: null }),
    3: Object.freeze({ E: null, N: null }),
});
const CLIFFSIDE_DEFAULT_FACES = Object.freeze({ N: null });

/** Traversal semantics of one `<cliffsides>` placement, from its frame. */
export function cliffSideSemantics(placement) {
    const frame = Math.floor(placement[2] / SEEDLING_TILE_SIZE);
    return {
        kind: 'directional',
        label: 'cliffside',
        faces: CLIFFSIDE_FRAME_FACES[frame] ?? CLIFFSIDE_DEFAULT_FACES,
        note: 'a half-tile Pixelmask (Scenery/CliffSide.as:15-34); only the face on the solid '
            + 'half is blocked, and the free half carries the other three edges',
    };
}

// --- grid construction -------------------------------------------------------

const DIRECTIONS = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });

export { DIRECTIONS as SEEDLING_DIRECTIONS };

/**
 * Build the analyzer's cell grid for one atlas region.
 *
 * The grid it returns is GAME-AGNOSTIC — the analyzer core reads only `kind`,
 * `conditions` (ANDed to occupy the cell), `faces` (per-direction overrides,
 * `null` blocking) and `manual` (why a blocker has no derivable rule). All the
 * Seedling knowledge is spent here.
 *
 * Coordinates: the extract's tile placements are `[x, y, tx, ty]` with x/y
 * already in TILES (the Phase-2 extractor divides by 16), while entity x/y stay
 * in raw pixels and are snapped here. Cells are indexed in REGION-LOCAL
 * coordinates; `origin` translates back.
 *
 * Layering matches the game's own load order: the `tiles` layer, then
 * `cliffsides` (a HALF-tile per-pixel mask, read as a face gate —
 * `cliffSideSemantics`), then entities. Everything claiming a cell is kept,
 * and the cell takes the
 * STRONGEST claim — wall > manual > sink > gated/directional > open — with the
 * conditions of every gated claim ANDed, so a breakable rock standing in water
 * reads as "you need to get through both" rather than as whichever was applied
 * last.
 *
 * ⛓ R7 slice 4 — `entityOverride`, and why it is a HOOK rather than an edit to
 * the tables above. The honest-playthrough generator needs entity rulings this
 * transcription deliberately refuses (`manual` rows: a kill-lock's weapon, a
 * grouped lock's choreography, a boss body that is a door). Those rulings are
 * SOURCE-CITED AND OPINIONATED — a puzzle policy, not a transcription — and
 * folding them in here would silently move the two committed atlas presets,
 * whose `--check` gates are the only thing keeping this table honest. So the
 * overlay lives in its own module and rides in through one optional argument;
 * omitting it reproduces the previous behaviour byte for byte, which
 * `make-seedling-starter-atlas.mjs --check` proves on every run.
 *
 * @param {{ x:number, y:number, w:number, h:number }} bounds region bounds
 * @param {object} level a level record from seedling-map.json
 * @param {{ entityOverride?: (entity:object, base:object|null, level:object) => object|null,
 *           tileOverride?: (tileType:number, base:object, level:object) => object|null }} [options]
 *   `entityOverride` returns replacement semantics for one placed entity, and
 *   `tileOverride` the same for one TILE TYPE — either may return null/undefined
 *   to keep what the tables say. Both see the BASE ruling, so an overlay can
 *   refine rather than restate, and omitting both reproduces the previous
 *   behaviour byte for byte.
 *   `pixelMaskFootprints` (⛓ PIXELMASK FOOTPRINTS, ⚖ 2026-10-25 "3-way by coverage",
 *   "Playthrough only") — a Building (`pixelMask: true`), and since RULES
 *   collider-mismatch every pixel-mask wall, claims its MASK, tile by tile
 *   (`entityClaims`), instead of its rect: for a Building a fully opaque tile is
 *   a wall, a partly covered one stays `manual` (the physics model decides the
 *   crossing), a clear one is not claimed; a pixel-mask wall keeps the rounding
 *   law over its mask. L0's building1 is a 48x40 sprite over a
 *   48x32 mask, and the free row under it is where L86 lands the player. Omitted,
 *   nothing changes: only the playthrough generator passes it, so the starter atlas
 *   and its presets keep the sprite rect.
 *   `cellCharges` (RULES rope-events) — `{tile, condition, open}` rows the caller
 *   charges on cells (a silenced trap's lane costs its rope's event): an open
 *   cell becomes gated material; omitted, nothing changes.
 */
export function buildSeedlingRegionGrid(bounds, level, options = {}) {
    const { w: width, h: height } = bounds;
    const claims = Array.from({ length: width * height }, () => []);

    const unclassified = [];
    const review = [];
    const tileTypeAt = new Map();
    const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
    const claim = (x, y, semantics, origin) => {
        if (inside(x, y)) claims[y * width + x].push({ semantics, origin });
    };

    for (const layer of level?.layers ?? []) {
        const cliffside = layer.name === 'cliffsides';
        for (const placement of layer.tiles ?? []) {
            const [tx, ty] = placement;
            const x = tx - bounds.x;
            const y = ty - bounds.y;
            if (!inside(x, y)) continue;
            if (cliffside) {
                claim(x, y, cliffSideSemantics(placement), 'cliffsides');
                continue;
            }
            const t = tileTypeForPlacement(placement);
            if (t === null) {
                unclassified.push({ tile: [tx, ty], what: `tileset column ${Math.floor(placement[2] / SEEDLING_TILE_SIZE)}` });
                continue;
            }
            tileTypeAt.set(y * width + x, t);
            const base = tileSemantics(t);
            const ruled = options.tileOverride ? (options.tileOverride(t, base, level) ?? base) : base;
            claim(x, y, ruled, `tile ${TILE_TYPE_NAMES[t] ?? t}`);
        }
    }

    const { entityOverride = null } = options;
    const reclosing = [];
    for (const entity of level?.entities ?? []) {
        if (isLevelPropertyTag(entity.type)) continue;
        const base = entitySemantics(entity);
        const semantics = entityOverride ? (entityOverride(entity, base, level) ?? base) : base;
        if (!semantics) {
            unclassified.push({
                tile: [Math.floor(entity.x / SEEDLING_TILE_SIZE), Math.floor(entity.y / SEEDLING_TILE_SIZE)],
                what: `entity "${entity.type}"`,
            });
            continue;
        }
        if (semantics.kind === 'open') continue;
        for (const { tile: [tx, ty], semantics: ruled } of entityClaims(entity, semantics, options)) {
            claim(tx - bounds.x, ty - bounds.y, ruled, `entity ${entity.type}`);
        }
        if (semantics.opensFrom) {
            reclosing.push({
                tiles: entityClaims(entity, semantics, options).map((c) => c.tile), opensFrom: semantics.opensFrom, heldBy: semantics.heldBy ?? null,
            });
        }
        for (const [tx, ty] of entityStrandedTiles(entity, semantics)) {
            if (!inside(tx - bounds.x, ty - bounds.y)) continue;
            review.push({
                tile: [tx, ty],
                reason: `entity ${entity.type} leaves less than the ${SEEDLING_PLAYER_BOX.w}x${SEEDLING_PLAYER_BOX.h} `
                    + 'player box free on this tile, and a tile grid cannot hold the remainder — called WALKABLE, '
                    + 'the permissive direction',
            });
        }
    }

    // Fold the claims. The cell takes the STRONGEST kind; every claim still
    // contributes its conditions, faces and manual reasons.
    const RANK = { open: 0, gated: 1, directional: 1, sink: 2, manual: 3, wall: 4 };
    // ⛓ SWIM T4 — a one-sided lock (`probe`) is entered only by stepping in FROM
    // its probe side; every other entry is walled. Leaving is free, because once
    // it is open it stays open (the persistence tag). ⛓ RULES (A): and so is
    // ENTERING it from the far side, once it is open — a lock that `persists`
    // marks its cell `latch`, and the analyzer prices that re-entry as "the
    // lock was opened" instead of refusing it.
    const { directionalLocks = false } = options;
    const STEP_FROM = { S: 'N', N: 'S', E: 'W', W: 'E' };
    const cells = new Array(width * height);
    const sinks = [];
    // ⛓ rules-ap-chest-solid — the cells a `pocketReentry` probe walls (index -> its walled entry dirs), and the cells some
    // OTHER claim gave `enter` gates to (those are never re-opened below).
    const pocketWalled = new Map();
    const otherEnter = new Set();
    for (let i = 0; i < cells.length; i += 1) {
        const cell = { kind: 'open', conditions: [], faces: {}, dirs: {}, manual: [], labels: [] };
        const x = i % width;
        const y = (i - x) / width;
        for (const { semantics, origin } of claims[i]) {
            if (RANK[semantics.kind] >= RANK[cell.kind]) cell.kind = semantics.kind;
            if (semantics.label) cell.labels.push(semantics.label);
            if (semantics.condition) cell.conditions.push(semantics.condition);
            if (semantics.kind === 'manual') {
                cell.manual.push(`${origin}: ${semantics.reason ?? 'no derivable rule'}`);
            }
            // A blocked face/direction always wins; two gated ones AND together,
            // which the analyzer does by seeing the list.
            const enterOf = directionalLocks && semantics.probe
                ? Object.fromEntries(['N', 'E', 'S', 'W'].filter((d) => d !== STEP_FROM[semantics.probe]).map((d) => [d, null]))
                : null;
            if (enterOf && semantics.pocketReentry) pocketWalled.set(i, { dirs: Object.keys(enterOf), persists: Boolean(semantics.persists) });
            else if (enterOf || semantics.enter) otherEnter.add(i);
            // ⛓ RULES rules-fire-breaks-rocks — a row may also carry its own condition-valued `enter` gates (a rock's
            // flame is credited only from a side with a stance: `seedlingPlaythroughOverlay.rockFireRuling`).
            for (const key of ['faces', 'dirs', 'enter']) {
                const gates = key === 'enter' ? (enterOf ?? semantics.enter ?? null) : semantics[key];
                if (!gates) continue;
                if (key === 'enter') {
                    cell.enter ??= {};
                    // ⛓ rules-ap-chest-solid: a `pocketReentry` row latches only where the pass below leaves a walled side
                    // that holds a landing (no uniform latch).
                    if (semantics.persists && !semantics.pocketReentry) cell.latch = true;
                }
                for (const [dir, cond] of Object.entries(gates)) {
                    if (cell[key][dir] === null) continue;
                    if (cond === null) cell[key][dir] = null;
                    else cell[key][dir] = [...(cell[key][dir] ?? []), cond];
                }
            }
            if (semantics.review) review.push({ tile: [x + bounds.x, y + bounds.y], reason: semantics.review });
            if (semantics.kind === 'sink') sinks.push({ tile: [x + bounds.x, y + bounds.y], label: semantics.label ?? null });
        }
        cells[i] = cell;
    }

    // ⛓ RULES rope-events — conditions the CALLER charges on cells
    // (`cellCharges`: a silenced trap's lane costs its rope's event,
    // `seedlingObstacleEvents.ropeLaneCharges`). An open cell becomes gated
    // material; a cell marked `open` (a door in the lane) is left as it is.
    for (const { tile: [tx, ty], condition, open } of options.cellCharges ?? []) {
        const x = tx - bounds.x;
        const y = ty - bounds.y;
        if (open || !inside(x, y)) continue;
        const cell = cells[y * width + x];
        if (cell.kind === 'wall') continue;
        if (cell.kind === 'open') cell.kind = 'gated';
        cell.conditions.push(condition);
    }

    // ⛓ RULES re-closing locks — a lock the game rebuilds CLOSED on every
    // entry (`opensFrom`: the tiles of the buttons that hold it open, this
    // visit only) is ENTERED from a neighbour only at the price of walking
    // from that neighbour to one of those buttons without crossing the lock:
    // a Pareto flood out of the buttons over every cell a step can stand on
    // (walls, sinks and manual cells stop it; gated cells add their
    // conditions; a blocked face stops it). A neighbour the flood reaches for
    // free enters freely, one it reaches only through gates enters on Or over
    // those condition sets, and one it never reaches is walled. Leaving is
    // free: whoever came in held it open from the button side.
    const lockVerdicts = [];
    if (directionalLocks) {
        const { arrivalTiles = null } = options;
        const arrivals = new Set((arrivalTiles ?? []).map(([tx, ty]) => (ty - bounds.y) * width + (tx - bounds.x)));
        const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
        const STEPS = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];
        const closedCells = new Set(reclosing.flatMap(({ tiles }) => tiles
            .filter(([tx, ty]) => inside(tx - bounds.x, ty - bounds.y))
            .map(([tx, ty]) => (ty - bounds.y) * width + (tx - bounds.x))));
        // Each closed cell's GROUP (its buttons), for the lock runs below.
        const groupOfCell = new Map();
        for (const { tiles, opensFrom } of reclosing) {
            for (const [tx, ty] of tiles) {
                if (inside(tx - bounds.x, ty - bounds.y)) groupOfCell.set((ty - bounds.y) * width + (tx - bounds.x), JSON.stringify(opensFrom));
            }
        }
        // ⛓ tile-mechanisms-m3 — each re-closing lock's verdict, for the reader that may hand-price ONLY a lock the block
        // paths cannot decide (`make-seedling-playthrough-maze.mjs` `puzzleLocksFor`). Not read by the analyzer.
        for (const { tiles, opensFrom, heldBy } of reclosing) {
            const lockCells = new Set(tiles.filter(([tx, ty]) => inside(tx - bounds.x, ty - bounds.y))
                .map(([tx, ty]) => (ty - bounds.y) * width + (tx - bounds.x)));
            // ⛓ RULES block-path — the button is held by a BODY, not by the
            // player (`seedlingBlockPaths.js`). Where the room's census decides
            // it, an entry costs what putting a block on a button costs from
            // there; otherwise (named in `blockHolderVerdict`) the player-reach
            // price below stands.
            const verdict = heldBy ? blockHolderVerdict({ width, height, cells }, {
                heldBy,
                holders: opensFrom.map(([tx, ty]) => [tx - bounds.x, ty - bounds.y]),
                lockCells,
                closedCells,
                tileTypes: tileTypeAt,
                keyOf: conditionKey,
            }) : null;
            lockVerdicts.push({ tiles, decided: Boolean(verdict?.decided), why: verdict ? verdict.why : 'no-holder-census' });
            const selfHold = selfHoldTiles(opensFrom.map(([tx, ty]) => [tx - bounds.x, ty - bounds.y]), lockCells, width);
            const standable = (i) => !lockCells.has(i) && !['wall', 'sink', 'manual'].includes(cells[i].kind);
            const byKey = new Map();
            const keysOf = (conds) => conds.map((c) => {
                const k = conditionKey(c);
                byKey.set(k, c);
                return k;
            });
            // labels[i] = Pareto-minimal key sets (sorted arrays) reaching cell i.
            const labels = new Map();
            const subset = (a, b) => a.every((k) => b.includes(k));
            const offer = (i, set) => {
                const list = labels.get(i) ?? [];
                if (list.some((have) => subset(have, set))) return false;
                labels.set(i, [...list.filter((have) => !subset(set, have)), set]);
                return true;
            };
            const queue = [];
            for (const [tx, ty] of opensFrom) {
                const x = tx - bounds.x;
                const y = ty - bounds.y;
                if (!inside(x, y) || !standable(y * width + x)) continue;
                const set = [...new Set(keysOf(cells[y * width + x].conditions))].sort();
                if (offer(y * width + x, set)) queue.push([y * width + x, set]);
            }
            while (queue.length) {
                const [i, set] = queue.shift();
                if (!(labels.get(i) ?? []).includes(set)) continue;
                const x = i % width;
                const y = (i - x) / width;
                for (const [dir, dx, dy] of STEPS) {
                    const nx = x + dx;
                    const ny = y + dy;
                    const n = ny * width + nx;
                    if (!inside(nx, ny) || !standable(n)) continue;
                    const f1 = cells[i].faces?.[dir];
                    const f2 = cells[n].faces?.[OPP[dir]];
                    if (f1 === null || f2 === null) continue;
                    const add = keysOf([...cells[n].conditions, ...(f1 ?? []), ...(f2 ?? [])]);
                    const next = [...new Set([...set, ...add])].sort();
                    if (offer(n, next)) queue.push([n, next]);
                }
            }
            // A neighbour no button reaches is let back in only when nobody
            // can be standing on its side except by having come through this
            // lock while it was held: the area it reaches (any cell a step can
            // stand on, gates and all, not through the lock) holds none of the
            // level's `arrivalTiles`. Without `arrivalTiles` every far side is
            // assumed to have another way in, and is walled.
            const farSideHasArrival = (start) => {
                if (!arrivalTiles) return true;
                const seen = new Set([start]);
                const stack = [start];
                while (stack.length) {
                    const i = stack.pop();
                    if (arrivals.has(i)) return true;
                    const x = i % width;
                    const y = (i - x) / width;
                    for (const [, dx, dy] of STEPS) {
                        const n = (y + dy) * width + (x + dx);
                        if (!inside(x + dx, y + dy) || seen.has(n)) continue;
                        // A landing the transcription walls (a door in a solid)
                        // still puts the player beside it.
                        if (arrivals.has(n) && !lockCells.has(n)) return true;
                        if (!standable(n)) continue;
                        seen.add(n);
                        stack.push(n);
                    }
                }
                return false;
            };
            // A step INTO the lock moving `dir` comes from the neighbour on the
            // opposite side.
            for (const li of lockCells) {
                const x = li % width;
                const y = (li - x) / width;
                const cell = cells[li];
                for (const [dir, dx, dy] of STEPS) {
                    const nx = x - dx;
                    const ny = y - dy;
                    const n = ny * width + nx;
                    if (inside(nx, ny) && lockCells.has(n)) continue;
                    // ⛓ RULES rules-l39 — A LOCK RUN. Where the neighbour is
                    // ANOTHER re-closing lock (L39's chain (9,4)/(9,3)/(9,2):
                    // three groups crossed in one walk), the player stands in
                    // no cell between them, so this lock is priced from the
                    // run's OUTER cell — the first non-lock cell back along the
                    // walk — like every other lock of the run, and the walk
                    // through them costs the AND. Every group of the run must be
                    // held at once, by DIFFERENT bodies: a run with more groups
                    // than the room has bodies is walled. That count is the
                    // only simultaneity checked (a lower bound, named): the
                    // order the bodies are placed in, the Covers over their
                    // buttons and a lock a body would have to pass are not.
                    let start = n;
                    let runGoal;
                    let runWalled = false;
                    if (verdict?.decided && inside(nx, ny) && closedCells.has(n)) {
                        const groups = new Set([JSON.stringify(opensFrom)]);
                        let [rx, ry] = [nx, ny];
                        while (inside(rx, ry) && closedCells.has(ry * width + rx)) {
                            groups.add(groupOfCell.get(ry * width + rx));
                            rx -= dx;
                            ry -= dy;
                        }
                        const bodies = (heldBy?.blocks?.length ?? 0) + (heldBy?.fallers?.length ?? 0);
                        start = inside(rx, ry) ? ry * width + rx : null;
                        runWalled = start === null || groups.size > bodies;
                        runGoal = new Set([start]);
                    }
                    // Decided: the block paths REPLACE the player-reach labels,
                    // except from a button beside the lock, which the player
                    // holds and steps off into it (none = no holder from here,
                    // priced as below).
                    const sets = !inside(nx, ny) || runWalled ? []
                        : verdict?.decided && !verdict.search.entries(start, runGoal).refused ? [
                            ...verdict.search.entries(start, runGoal).sets.map((set) => set.map((k) => {
                                byKey.set(k, verdict.search.byKey.get(k));
                                return k;
                            })),
                            ...(selfHold.has(start) ? labels.get(start) ?? [] : []),
                        ]
                            : labels.get(n) ?? [];
                    if (sets.some((set) => set.length === 0)) continue;
                    if (sets.length === 0 && inside(nx, ny) && standable(n) && !farSideHasArrival(n)) continue;
                    cell.enter ??= {};
                    if (sets.length === 0) {
                        cell.enter[dir] = null;
                        continue;
                    }
                    const ways = sets.map((set) => allOf(...set.map((k) => byKey.get(k))));
                    cell.enter[dir] = [anyOf(...ways)];
                }
            }
        }
    }

    // ⛓⛓ rules-ap-chest-solid — **A ONE-SIDED SOLID NOBODY CAN BE BEHIND EXCEPT THROUGH IT.** A `pocketReentry` probe (the
    // AP chest: `Pickups/APChest.as:75` opens it only from the line under it, `:89` makes it a passage, and no latch event is
    // minted for it) walls every entry but the probe side's. A walled entry is let back in for free when its side holds
    // none of the level's `arrivalTiles` — the area a step can stand on from that neighbour (gates and all, never through
    // this cell) reaches no landing — because then whoever stands there came in through this cell, which they could only
    // do by opening it from the probe side: it is open behind them (`check()` removes an opened one on a later entry). The
    // re-closing locks' far-side rule above, for a lock that never re-closes. Without `arrivalTiles` every side is assumed
    // to have another way in, and stays walled. A cell another claim gave `enter` gates to is left as it is.
    // ⛓⛓ rules-ap-chest-solid (⚖ the maintainer 2026-11-22 "Make it exact") — **AND A SIDE THAT HOLDS A LANDING IS LATCHED**, when the
    // row `persists` (the opened chest stays open: `APChest.as:92` clears its slot, `:66-68` removes it on a later entry).
    // Only such a side: the cell is `latch`ed exactly when some walled entry comes from a standable neighbour whose side
    // reaches a landing (the same test that keeps it walled), so a chest whose every far side is a pocket mints nothing.
    // The analyzer then prices that entry as "the latched cell was opened" — the step INTO it from the probe side, i.e.
    // reaching the probe cell (`APChest.as:75`) — and the rules mint it as a lock event (BossLock's path).
    if (directionalLocks && pocketWalled.size > 0) {
        const arrivals = options.arrivalTiles ? new Set(options.arrivalTiles
            .filter(([tx, ty]) => inside(tx - bounds.x, ty - bounds.y))
            .map(([tx, ty]) => (ty - bounds.y) * width + (tx - bounds.x))) : null;
        const DELTA = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
        const standable = (i) => !['wall', 'sink', 'manual'].includes(cells[i].kind);
        const sideHasArrival = (start, self) => {
            if (!arrivals) return true;
            const seen = new Set([start, self]);
            const stack = [start];
            if (arrivals.has(start)) return true;
            while (stack.length) {
                const i = stack.pop();
                const x = i % width;
                const y = (i - x) / width;
                for (const [dx, dy] of Object.values(DELTA)) {
                    const n = (y + dy) * width + (x + dx);
                    if (!inside(x + dx, y + dy) || seen.has(n)) continue;
                    // A landing the transcription walls (a door in a solid) still puts the player beside it.
                    if (arrivals.has(n)) return true;
                    if (!standable(n)) continue;
                    seen.add(n);
                    stack.push(n);
                }
            }
            return false;
        };
        for (const [li, { dirs, persists }] of pocketWalled) {
            if (otherEnter.has(li)) continue;
            const x = li % width;
            const y = (li - x) / width;
            for (const dir of dirs) {
                if (cells[li].enter?.[dir] !== null) continue;
                // A step INTO the cell moving `dir` comes from the neighbour on the opposite side.
                const nx = x - DELTA[dir][0];
                const ny = y - DELTA[dir][1];
                if (!inside(nx, ny)) continue;
                const n = ny * width + nx;
                if (!standable(n)) continue;
                if (sideHasArrival(n, li)) {
                    if (persists) cells[li].latch = true;
                    continue;
                }
                delete cells[li].enter[dir];
                review.push({ tile: [x + bounds.x, y + bounds.y], reason: `one-sided solid: entry ${dir} re-opened, its side holds no landing` });
            }
        }
    }

    return {
        width,
        height,
        cells,
        origin: { x: bounds.x, y: bounds.y },
        unclassified,
        review,
        sinks,
        lockVerdicts,
    };
}
