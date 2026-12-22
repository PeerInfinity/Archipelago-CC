/**
 * mazeRoom/mazeRoomRender — **THE ONE CANVAS DRAW** for a maze world.
 *
 * CONSTRUCTIVE-MODE arc, slice 3 (the constructive-mode kickoff
 * §3.5). ⚖ Ruling 7: the maze lab page is NEW and built from the
 * headless modules, *"with the canvas draw extracted from `mazeRoomUI`"* — not
 * a refactor of the 4,145-line panel into a page. This file is that extraction,
 * and it is the whole of it: `MazeRoomUI._drawWorld` is now a five-line adapter
 * that builds a `view` from `this` and calls `drawWorld` here, and
 * `mazeRoom/lab.html` calls the SAME function with a view of its own.
 *
 * ── ⛔⛔ `view` IS THE **WHOLE** INPUT — THERE ARE NO HIDDEN READS ──────
 *
 * The body below used to read fourteen things off `this`: the player's
 * position, the inventory (local or external), the fog set, three visibility
 * predicates, the playback flag, the checked-location set, the rule evaluator,
 * the consumable-collected probe, and the region id that probe is keyed by. In
 * the panel every one of them is a method or a field; on a standalone page
 * NONE of them exist. So they are PARAMETERS, all of them, in one frozen bag —
 * and the reason that is a law rather than a style is that a single surviving
 * `this.` read would make the function work in the panel and silently draw a
 * different picture on the page, which is exactly the "one renderer" claim the
 * lab pages rest on.
 *
 * ⚠ `assertView` REFUSES A MISSING FIELD BY NAME rather than defaulting it. A
 * default for `isTileVisible` would be "everything is visible", which is a
 * picture — and a caller that forgot to pass fog would get a plausible room
 * with the fog silently off. Every field is named; `null` is how "I have no
 * such thing" is spelled, and each one says what `null` means.
 *
 * ── THE `view` CONTRACT, FIELD BY FIELD ───────────────────────────────
 *
 *   tilePx                number   the side of one tile in canvas pixels. ⛔ NOT
 *                                  defaulted here: the panel's canvas is sized
 *                                  `width*TILE_PX` by the panel, and a renderer
 *                                  that assumed a different number would draw
 *                                  outside it.
 *   playerPos             {x,y}|null   null = draw no player (the pre-play view)
 *   inventory             Set          what the player HOLDS — decides whether a
 *                                  door reads cleared and (outside playback)
 *                                  whether an item is still on the floor
 *   isPlayback            boolean  playback tracks pickups PER LOCATION, dev
 *                                  flow by inventory. Two different truths; the
 *                                  flag chooses which, it does not merge them.
 *   checkedLocations      Set      playback's per-location pickup truth
 *   ruleEvaluator         fn|null  `(rule) => boolean` for `clear_set_type:
 *                                  'rule'` obstacles; null = the library's own
 *                                  local subset evaluator (dev / standalone)
 *   fogEnabled            boolean
 *   isTileVisible         (x,y)=>boolean   consulted ONLY when `fogEnabled`
 *   seenTiles             Set|null "x,y" keys; the fog blackout paints every
 *                                  tile NOT in it. null blacks the room out
 *                                  whole, which is what an unseeded fog is.
 *   isExitVisible         (exit)=>boolean   discovery filter (playback only)
 *   isLocationVisible     (name)=>boolean   discovery filter (playback only)
 *   isConsumableCollected (x,y)=>boolean|null  null = nothing tracks them (the
 *                                  panel closes its region id into this; the
 *                                  page has no regions at all)
 *   broken                string[]|null  ITEM ACTIONS: `state.broken` — the posKeys (an obstacle's `at`)
 *                                  of obstacles struck down this visit, drawn as
 *                                  open floor; null = none (every other world)
 *   facing                'N'|'E'|'S'|'W'|null  ITEM ACTIONS: `state.facing`, drawn
 *                                  as a tick on the player; null draws nothing
 *   armedTraps            boolean[]|null  ARROW TRAPS: per `world.traps` entry, is its
 *                                  lane live (engine `armedTraps`); null = none drawn as
 *                                  armed (a world with traps then shows them silent)
 *   seedlingSkin          {layer, markerAlpha}|null  SEEDLING ART (maze-seedling-art-1):
 *                                  `layer` is the level's room baked once at `tilePx`
 *                                  per cell (`mazeSeedlingSkin.bakeSeedlingLayer`); it is
 *                                  blitted INSTEAD of the floor/wall fill and the grid,
 *                                  and the markers are drawn at `markerAlpha` over it.
 *                                  null = today's draw, op for op. ⛓ S2 (maze-seedling-art-2):
 *                                  `sprites` {ops, cells, player, paint}|null — the live
 *                                  sprites (`mazeSeedlingSprites.seedlingSprites`): `paint(ctx,
 *                                  ops)` draws `ops` over the layer, the marker of every cell in
 *                                  `cells` is not drawn (the art owns it, shown or cleared), and
 *                                  `player` replaces the player's disc and facing tick.
 *   blocks                string[]|null  BLOCKS (maze-seedling-art-3): `state.blocks` — the posKeys
 *                                  the pushable blocks stand on NOW; null = the world's own
 *                                  layout (`world.blocks`, the pre-play view — the element
 *                                  overlay's spelling). A button reads DOWN under the player
 *                                  or a block (the engine's `heldTokens`).
 *   blockKinds            {[posKey]: kind}|null  BLOCK KINDS (maze-seedling-art-4): `state.blockKinds` —
 *                                  the `block_lib` kind of each live block (a woken turret is its
 *                                  corpse); null = the kinds the world lays (`world.blocks`' values),
 *                                  which is also every world without a `block_lib`.
 *   livePulsers           boolean[]|null  PULSERS (maze-seedling-art-4): per `world.pulsers` entry, is
 *                                  its token held now (`livePulsers` below); null = none drawn live.
 *   latched               string[]|null  LATCHING BUTTONS (session tile-mechanisms-m4-latch): `state.latched`
 *                                  — the latching buttons pressed this visit, drawn DOWN with nothing
 *                                  on them (and so is one whose event `inventory` carries); null = none.
 *   tileArt               {art, images}|null  CONTENT SETS R2b: the maze's tiles from a pack stack
 *                                  (`mazeTileArt.loadMazeTileArt`) — each thing in `mazeTileArt.MAZE_ART_KEYS`
 *                                  whose key the art carries (and whose sheet decoded) is drawn from it, every
 *                                  other thing exactly as with null. Ignored under `seedlingSkin` (the Seedling
 *                                  skin draws its level's own art). null = today's draw, op for op.
 *
 * ── ⛓ THE GATE IS AN ORDERED DRAW-OP LOG, AND WHY THAT IS THE PIXELS ──
 *
 * The unit runner is `environment: 'node'` with no jsdom and no `canvas`
 * package (`vitest.config.js`), so nothing here can rasterise and
 * `getImageData` is not available at any price. `mazeRoomRender.test.js`
 * instead drives BOTH paths through a context that RECORDS every call and
 * every property assignment in order — and **throws on any member it does not
 * know**, so an unrecorded operation is a loud failure rather than a hole in
 * the gate. Since the log contains every state mutation (`fillStyle`,
 * `lineWidth`, `globalAlpha`, `save`/`restore`, `setLineDash`, the font trio)
 * as well as every geometry call, two runs with equal logs paint equal pixels
 * on equal-sized canvases: the log is a SUPERSET of what determines the raster.
 * It is therefore a STRICTER gate than a pixel hash — two op sequences that
 * happen to paint the same pixels would still differ — which is the right
 * direction for a behaviour-preserving extraction. Stated here because a
 * reader is entitled to know the gate is not literally `getImageData`.
 *
 * ⛔ NO DOM AND NO NODE IMPORTS: this module is on the panel's path, on the lab
 * page's path, and in a node unit runner.
 */

import {
    DEFAULT_ITEMS, DEFAULT_OBSTACLES, getItemRenderHints, isObstacleCleared,
} from '../shared/procgen/library.js';
import { drawOtherPlayersItem, isOtherPlayersItemId } from '../procgenCore/placedMazeItems.js';
import { drawHazards } from '../shared/procgen/contentModules/hazardRender.js';
import { TILE_WALL, effectiveInventory, getTile, latchesDown } from './mazeRoomEngine.js';
import { isConceptGate, paintConceptGate } from './mazeConcepts.js';
import { conceptArtFrame, drawConceptArt, drawMazeTile, tileArtRefusal } from './mazeTileArt.js';

export class MazeRenderError extends Error {
    constructor(message) {
        super(message);
        this.name = 'MazeRenderError';
    }
}

const fail = (message) => { throw new MazeRenderError(message); };

/** The panel's tile size, and the page's default. One number, one home. */
export const TILE_PX = 20;

export const COLORS = {
    floor: '#2a2a2a',
    wall: '#000000',
    // §5 tile-rendering rules:
    // - Entrance: 2px solid green border
    // - Exit (no gate / open gate): solid green fill
    // - Exit (closed gate): solid red fill
    // - Location (closed gate): item sprite + 2px solid red border
    // - Both entrance and exit: follow the exit row
    entrance: '#3aa85a',
    exit: '#3aa85a',
    exitBlocked: '#d04040',
    locationBlocked: '#d04040',
    player: '#4aa8ff',
    grid: '#1a1a1a',
    // X1: mana-refill tiles get a fixed blue; cross-game consumable
    // tiles get a per-substrate hue from consumableTileColor below.
    manaTile: '#5ac8e8',
    // ARROW TRAPS (session tile-primitives-arrow-rope): a lane red while armed, grey while silenced.
    laneArmed: '#d04040',
    laneSilent: '#808080',
    trap: '#e0c040',
    // BLOCKS AND BUTTONS (maze-seedling-art-3): the element overlay's own look (`ELEMENT_COLORS`), so the lab's
    // gadget drawn over a maze block is the same square, not a second picture.
    block: '#c8a06a',
    blockEdge: '#2a1c0c',
    button: '#ffd75f',
    // BLOCK SINKS (lab-maze-hazards): a tile that swallows a pushed block (`drawBlockSink`), its square and its edge.
    blockSink: '#10264f',
    blockSinkEdge: '#5a94ff',
    // PULLS (maze-seedling-art-3): the disc while the pull would fire (its gate held), grey while it would not.
    pullLive: '#d0602a',
    pullInert: '#808080',
    pullTrap: '#a8401a',
    pullMouth: '#000000',
    // BLOCK KINDS (maze-seedling-art-4): a struck block (fire / spear / corpse) and a dormant one (a turret) — the
    // walked block keeps `block`. A pulser's body on its wall cell; its reach is a lane (`laneArmed` / `laneSilent`).
    blockStruck: '#d05a3a',
    blockDormant: '#7ab8d8',
    pulser: '#e0e070',
    // ⛓ CONTENT SETS S2: a region's sign (a piece of information no character or object holds), drawn beside
    // `drawWorld` by `mazeThingOverlay.js` when the stack has no art for it.
    sign: '#b89868',
};

/**
 * Stable hue per owning substrate for X1 consumable tiles, so every
 * omsi tile looks like every other omsi tile without needing a
 * registry-wide color declaration. Same hash-to-HSL trick
 * getItemRenderHints uses for items with no library entry.
 */
export function consumableTileColor(substrateId) {
    let hash = 0;
    for (let i = 0; i < (substrateId?.length ?? 0); i++) {
        hash = ((hash << 5) - hash + substrateId.charCodeAt(i)) | 0;
    }
    return `hsl(${Math.abs(hash) % 360}, 70%, 60%)`;
}

/**
 * ⛓ THE FIELD LIST IS DECLARED, so `assertView` and this docblock cannot drift
 * — and so a page author can print it. `fn` fields are checked as functions
 * because passing a boolean where a predicate belongs would silently make the
 * whole room visible.
 */
export const VIEW_FIELDS = Object.freeze([
    'tilePx', 'playerPos', 'inventory', 'isPlayback', 'checkedLocations', 'ruleEvaluator',
    'fogEnabled', 'isTileVisible', 'seenTiles', 'isExitVisible', 'isLocationVisible',
    'isConsumableCollected', 'broken', 'facing', 'armedTraps', 'seedlingSkin', 'blocks', 'blockKinds', 'livePulsers',
    'latched', 'tileArt',
]);

/**
 * ⛓⛓⛓ DEDUP M8 — **ONE OBJECT-AND-FIELD-LIST CHECK, THREE DRAWS.** The two
 * overlays wrote this loop again over their own declared list and QUOTED this
 * file's law in their error text; one owner is the law and the three copies.
 *
 * ⛔ **IT RETURNS THE SENTENCE, IT DOES NOT THROW.** Each module refuses with
 * its OWN error class — `MazeRenderError`, `AreaOverlayError`,
 * `ElementOverlayError` — and a shared thrower would hand a caller the wrong
 * one (`mazeAreaOverlay.test.js` asserts `toThrow(AreaOverlayError)` on exactly
 * this path). The caller does `const why = viewFieldsRefusal(…); if (why) fail(why);`
 * and keeps its own extra checks after it.
 *
 * ⚠ **`own` IS THE ONE SPELLING THE THREE COPIES DID NOT SHARE, AND IT IS
 * PRESERVED RATHER THAN UNIFIED.** This file tested presence with
 * `hasOwnProperty`, both overlays with `in` — so an INHERITED field is a field
 * to them and is not to this one. MEASURED before the dedup, over views built
 * on `Object.create`: render refuses all 12, the overlays accept all 5.
 * Unifying either way moves behaviour on an input no caller constructs today,
 * which is not this slice's to decide.
 *
 * @param {*} view                    the caller's view, unchecked
 * @param {object} spec               the module's own declaration
 * @param {string} spec.module        the module name every sentence opens with
 * @param {string} spec.draw          the draw the view is FOR
 * @param {ReadonlyArray<string>} spec.fields  the declared field list
 * @param {boolean} [spec.own]        `hasOwnProperty` (true) or `in` (false)
 * @param {Function} [spec.notObjectDetail]  `(view) => string` spliced before `(fields: …)`
 * @param {string} [spec.notObjectTail]      spliced after it
 * @param {string} spec.missingWhy    the module's own "why every field" sentence
 * @returns {string|null} the refusal sentence, or `null` when the view passes
 */
export function viewFieldsRefusal(view, {
    module, draw, fields, own = false, notObjectDetail = () => '',
    notObjectTail = '.', missingWhy,
}) {
    if (!view || typeof view !== 'object') {
        return `${module}: ${draw} needs a view object ${notObjectDetail(view)}`
            + `(fields: ${fields.join(', ')})${notObjectTail}`;
    }
    for (const key of fields) {
        const present = own
            ? Object.prototype.hasOwnProperty.call(view, key)
            : key in view;
        if (!present) return `${module}: the view is missing "${key}". ${missingWhy}`;
    }
    return null;
}

/** ⛓ THIS FILE'S OWN DECLARATION — the sentences, verbatim, in one place. */
export const VIEW_SPEC = Object.freeze({
    module: 'mazeRoomRender',
    draw: 'drawWorld',
    fields: VIEW_FIELDS,
    own: true,
    notObjectDetail: (view) => `— got ${JSON.stringify(view)}. The view is the WHOLE input `,
    notObjectTail: '; there is no reading of a panel instance left in this file for it to fall '
        + 'back on.',
    missingWhy: 'Every field is REQUIRED and `null` is how "I have no such thing" is spelled '
        + '— a default would be a PICTURE chosen by this file (an absent fog reads as "no fog", '
        + 'an absent visibility predicate as "everything is visible"), drawn under a caller\'s '
        + 'name.',
});

/** ⛔ Refuses a MISSING field by name; `null` is the way to say "none". */
export function assertView(view) {
    const why = viewFieldsRefusal(view, VIEW_SPEC);
    if (why) fail(why);
    if (!Number.isFinite(view.tilePx) || view.tilePx <= 0) {
        fail(`mazeRoomRender: view.tilePx must be a positive number, got `
            + `${JSON.stringify(view.tilePx)} — the canvas is sized from it by the caller, so `
            + 'a renderer that picked its own would draw outside the element.');
    }
    const skin = view.seedlingSkin;
    if (skin !== null && (!skin?.layer || !(skin.markerAlpha > 0 && skin.markerAlpha <= 1))) {
        fail('mazeRoomRender: view.seedlingSkin must be null or {layer, markerAlpha} with a baked '
            + `layer and 0 < markerAlpha <= 1, got ${JSON.stringify(skin)}.`);
    }
    const sprites = skin?.sprites ?? null;
    if (sprites !== null && (!Array.isArray(sprites.ops) || !(sprites.cells instanceof Set)
        || typeof sprites.paint !== 'function' || !(sprites.player === null || Array.isArray(sprites.player)))) {
        fail('mazeRoomRender: view.seedlingSkin.sprites must be null or {ops: [], cells: Set, player: []|null, '
            + 'paint: (ctx, ops) => void}.');
    }
    if (view.blocks !== null && !Array.isArray(view.blocks)) {
        fail('mazeRoomRender: view.blocks must be null or an array of "x,y" position keys (`state.blocks`), got '
            + `${JSON.stringify(view.blocks)}.`);
    }
    if (view.blockKinds !== null && (typeof view.blockKinds !== 'object' || Array.isArray(view.blockKinds))) {
        fail('mazeRoomRender: view.blockKinds must be null or an object of "x,y" → kind (`state.blockKinds`), got '
            + `${JSON.stringify(view.blockKinds)}.`);
    }
    if (view.latched !== null && !Array.isArray(view.latched)) {
        fail('mazeRoomRender: view.latched must be null or an array of "x,y" position keys (`state.latched`), got '
            + `${JSON.stringify(view.latched)}.`);
    }
    const tileArtWhy = tileArtRefusal(view.tileArt);
    if (tileArtWhy) fail(`mazeRoomRender: view.${tileArtWhy}.`);
    if (view.livePulsers !== null && !Array.isArray(view.livePulsers)) {
        fail('mazeRoomRender: view.livePulsers must be null or one boolean per `world.pulsers` entry, got '
            + `${JSON.stringify(view.livePulsers)}.`);
    }
    for (const key of ['isTileVisible', 'isExitVisible', 'isLocationVisible']) {
        if (typeof view[key] !== 'function') {
            fail(`mazeRoomRender: view.${key} must be a function, got `
                + `${JSON.stringify(view[key])}.`);
        }
    }
    return view;
}

/**
 * ⛓ THE PANEL'S OWN VIEW, WITH EVERY FILTER OFF — what a standalone page wants
 * for a world it just generated: no fog, no playback, no discovery, no regions.
 *
 * ⚠ It is a CONSTRUCTOR, not a default inside `drawWorld`. A default would be
 * this picture chosen silently; a named function is the caller saying which
 * picture they meant, and the lab page's own overrides sit on top of it.
 */
export function plainView({
    tilePx = TILE_PX, playerPos = null, inventory = null, ruleEvaluator = null,
    broken = null, facing = null, armedTraps = null, seedlingSkin = null, blocks = null, blockKinds = null,
    livePulsers = null, latched = null, tileArt = null,
} = {}) {
    return {
        tilePx,
        playerPos,
        inventory: inventory ?? new Set(),
        isPlayback: false,
        checkedLocations: new Set(),
        ruleEvaluator,
        fogEnabled: false,
        isTileVisible: () => true,
        seenTiles: null,
        isExitVisible: () => true,
        isLocationVisible: () => true,
        isConsumableCollected: null,
        broken,
        facing,
        armedTraps,
        seedlingSkin,
        blocks,
        blockKinds,
        livePulsers,
        latched,
        tileArt,
    };
}

/**
 * ⛓ PULSERS (maze-seedling-art-4) — per `world.pulsers` entry, is its token held right now for `state` (the
 * EFFECTIVE inventory: a button the player or a block holds, the engine's `pulsingAt` rule) — the panel's reach tint,
 * as `armedTraps` is the lane's. `null` on a world with no pulsers.
 */
export function livePulsers(world, state, inventoryOverride) {
    if (!world?.pulsers?.length || !state) return null;
    const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
    const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
    return world.pulsers.map((p) => inv.has(p.token));
}

/**
 * A live block's marker look from its `block_lib` entry — DATA, never the kind's name: `walk` (or no `block_lib`) =
 * the S3 square; a kind a strike WAKES and nothing moves (the IceTurret) = `dormant`, a disc; any other = `struck`,
 * the square in the struck colour (fire, spear, a woken corpse).
 */
export function blockLook(world, kind) {
    const entry = world.blockLib?.[kind];
    if (!entry || entry.walk) return 'walk';
    if (entry.wake && !(entry.struckBy?.length) && !entry.pulsed) return 'dormant';
    return 'struck';
}

/**
 * ⛓ THE MAZE'S LIVE THINGS (slice maze-seedling-art-3): pulls, buttons and pushable blocks — none of which the panel
 * drew before (S2's review: the plain view showed no block and no button at all). Drawn by `drawWorld` after the
 * arrow traps and under the fog; exported so its log can be pinned alone (`mazeLiveMarkers.test.js`).
 *   · a PULL (sphere-order-9's LavaTrap): every disc cell but the trap's tinted — `pullLive` while its gate is
 *     cleared for `view.inventory` (a step in would reel the player), `pullInert` while it is not — and the trap's
 *     cell a disc with a mouth;
 *   · a BUTTON: a ring, filled while DOWN (the player or a block on it, or a latch that stays down: `view.latched`, or its
 *     event carried — `latchesDown`);
 *   · a BLOCK: a square at `view.blocks` (null = `world.blocks`, the world's own layout) — BY KIND (maze-seedling-art-4,
 *     `blockLook`): the walked square, a struck square in `blockStruck`, a dormant disc in `blockDormant`; a woken
 *     block switches look with its kind (`view.blockKinds`);
 *   · a PULSER (maze-seedling-art-4): its reach an armed lane — `laneArmed` while its token is held
 *     (`view.livePulsers`), `laneSilent` otherwise, like an arrow trap's — and its wall cell a disc with a ring.
 * `spriteCells` (S2's `sprites.cells`, or null): a cell the art owns draws no marker. The art draws the LIVE blocks
 * whenever it owns every block of the world, so their markers then go whole; the disc tint stays (like a lane's).
 * A world with none of the three draws nothing, so every other draw log is unchanged.
 */
/**
 * ⛓ CONTENT SETS R5 — a passed concept gate drawn from art is drawn at this alpha: the cleared skin's own
 * (`mazeConcepts.paintConceptGate` strokes its dashed outline at 0.4), so "passed" reads the same either way.
 */
export const CONCEPT_ART_CLEARED_ALPHA = 0.4;

/** A block look (`blockLook`) → its thing in `mazeTileArt.MAZE_ART_KEYS`. */
const BLOCK_ART = Object.freeze({ walk: 'block', struck: 'blockStruck', dormant: 'blockDormant' });

/**
 * ⛓ lab-maze-hazards (⚖ the maintainer 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20: "every such tile in the plain view") — the
 * marker of a place where blocks sink, in the cell at `(x0, y0, px)`: a dark blue square with a light blue edge and an arrow
 * down. Both views call it per cell over the cell's floor, wall, exit and obstacle and under its item, so an item, a button,
 * a block and the player on the tile hide it and it hides none of them. ⛔ Never under the Seedling skin, which draws the
 * water, lava or pit that the tile is. A theme may replace it (`maze:object/block-sink`, through the one chain).
 */
export function drawBlockSink(ctx, tileArt, x0, y0, px) {
    return drawMazeTile(ctx, tileArt, 'blockSink', x0, y0, px, { own: () => {
        const inset = Math.min(Math.max(3, Math.round(px * 0.22)), Math.floor(px / 3));
        const side = px - 2 * inset;
        ctx.save();
        ctx.fillStyle = COLORS.blockSink;
        ctx.fillRect(x0 + inset, y0 + inset, side, side);
        ctx.strokeStyle = COLORS.blockSinkEdge;
        ctx.lineWidth = Math.max(1.5, px / 14);
        ctx.strokeRect(x0 + inset, y0 + inset, side, side);
        const [cx, top, half] = [x0 + px / 2, y0 + px * 0.42, px * 0.13];
        ctx.beginPath();
        ctx.moveTo(cx - half, top);
        ctx.lineTo(cx, top + half * 1.2);
        ctx.lineTo(cx + half, top);
        ctx.stroke();
        ctx.restore();
    } });
}

export function drawLiveMarkers(ctx, w, view, spriteCells = null) {
    const px = view.tilePx;
    // ⛓ TILE-1: the cell origin (the composite map's cell, `mazeCompositeMap.js`; 0 in the one-region view).
    const ox = view.offX ?? 0;
    const oy = view.offY ?? 0;
    const X = (x) => ox + x * px;
    const Y = (y) => oy + y * px;
    // ⛓ R2b: the seam (`mazeTileArt.drawTileArt`); null under the Seedling skin, and for a view built before R2b.
    // ⛓ TILE-1: every kind through the one chain (`mazeTileArt.drawMazeTile`): the art, else the shape below.
    const tileArt = view.seedlingSkin ? null : (view.tileArt ?? null);
    const tile = (thing, x, y, own) => drawMazeTile(ctx, tileArt, thing, X(x), Y(y), px, { own });
    const owned = (x, y) => spriteCells?.has(`${x},${y}`) ?? false;
    if (Array.isArray(w.pulsers) && w.pulsers.length > 0) {
        ctx.save();
        w.pulsers.forEach((p, i) => {
            ctx.globalAlpha = 0.3;
            ctx.fillStyle = view.livePulsers?.[i] ? COLORS.laneArmed : COLORS.laneSilent;
            for (const key of p.reach) {
                const [rx, ry] = key.split(',').map(Number);
                ctx.fillRect(X(rx), Y(ry), px, px);
            }
            ctx.globalAlpha = 1;
            if (owned(p.x, p.y)) return;
            ctx.fillStyle = COLORS.pulser;
            ctx.strokeStyle = view.livePulsers?.[i] ? COLORS.laneArmed : COLORS.laneSilent;
            ctx.lineWidth = 2;
            tile('pulser', p.x, p.y, () => {
                ctx.beginPath();
                ctx.arc(X(p.x) + px / 2, Y(p.y) + px / 2, px * 0.25, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.beginPath();
            ctx.arc(X(p.x) + px / 2, Y(p.y) + px / 2, px * 0.42, 0, Math.PI * 2);
            ctx.stroke();
        });
        ctx.restore();
    }
    if (Array.isArray(w.pulls) && w.pulls.length > 0) {
        const lib = w.obstacleLib ?? DEFAULT_OBSTACLES;
        const clearOpts = view.ruleEvaluator ? { evaluateRule: view.ruleEvaluator } : undefined;
        const inv = view.inventory ?? new Set();
        ctx.save();
        for (const p of w.pulls) {
            const trap = `${p.x},${p.y}`;
            ctx.globalAlpha = 0.25;
            ctx.fillStyle = isObstacleCleared(p.gate, inv, lib, clearOpts) ? COLORS.pullLive : COLORS.pullInert;
            for (const key of p.disc) {
                if (key === trap) continue;
                const [dx, dy] = key.split(',').map(Number);
                ctx.fillRect(X(dx), Y(dy), px, px);
            }
            ctx.globalAlpha = 1;
            if (owned(p.x, p.y)) continue;
            tile('pull', p.x, p.y, () => {
                ctx.fillStyle = COLORS.pullTrap;
                ctx.beginPath();
                ctx.arc(X(p.x) + px / 2, Y(p.y) + px / 2, px * 0.32, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = COLORS.pullMouth;
                ctx.fillRect(X(p.x) + px * 0.3, Y(p.y) + px * 0.45, px * 0.4, px * 0.1);
            });
        }
        ctx.restore();
    }
    const placed = w.blocks ? [...w.blocks.keys()] : [];
    const live = view.blocks ?? placed;
    if (!w.buttons?.size && live.length === 0) return;
    const onCell = new Set(live);
    if (view.playerPos) onCell.add(`${view.playerPos.x},${view.playerPos.y}`);
    for (const key of latchesDown(w, view.inventory, view.latched)) onCell.add(key);
    ctx.save();
    ctx.strokeStyle = COLORS.button;
    ctx.fillStyle = COLORS.button;
    ctx.lineWidth = 2;
    for (const key of w.buttons?.keys() ?? []) {
        const [x, y] = key.split(',').map(Number);
        if (owned(x, y)) continue;
        tile(onCell.has(key) ? 'buttonDown' : 'button', x, y, () => {
            ctx.beginPath();
            ctx.arc(X(x) + px / 2, Y(y) + px / 2, px * 0.28, 0, Math.PI * 2);
            if (onCell.has(key)) ctx.fill();
            ctx.stroke();
        });
    }
    const artBlocks = placed.length > 0 && placed.every((key) => spriteCells?.has(key));
    if (!artBlocks && live.length > 0) {
        ctx.fillStyle = COLORS.block;
        ctx.strokeStyle = COLORS.blockEdge;
        for (const key of live) {
            const [x, y] = key.split(',').map(Number);
            const look = w.blockLib ? blockLook(w, view.blockKinds?.[key] ?? w.blocks.get(key)) : 'walk';
            tile(BLOCK_ART[look], x, y, () => {
                if (look === 'dormant') {
                    ctx.fillStyle = COLORS.blockDormant;
                    ctx.beginPath();
                    ctx.arc(X(x) + px / 2, Y(y) + px / 2, px * 0.36, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = COLORS.block;
                    return;
                }
                if (look === 'struck') ctx.fillStyle = COLORS.blockStruck;
                ctx.fillRect(X(x) + px * 0.15, Y(y) + px * 0.15, px * 0.7, px * 0.7);
                ctx.strokeRect(X(x) + px * 0.15, Y(y) + px * 0.15, px * 0.7, px * 0.7);
                if (look === 'struck') ctx.fillStyle = COLORS.block;
            });
        }
    }
    ctx.restore();
}

/**
 * ⛓ TILE-1 — **THE ARROW TRAPS**, moved out of `drawWorld` whole so the composite map draws them too: each trap's lane
 * tinted while armed (`view.armedTraps`) and grey while silenced, its own cell marked along its top edge (the `trap`
 * kind, through the chain). `view` needs `tilePx`, `armedTraps`, `seedlingSkin`, `tileArt` and the optional cell
 * origin `offX`/`offY`. A world with no traps draws nothing.
 */
export function drawArrowTraps(ctx, w, view, spriteCells = null) {
    if (!Array.isArray(w.traps) || w.traps.length === 0) return;
    const px = view.tilePx;
    const ox = view.offX ?? 0;
    const oy = view.offY ?? 0;
    const tileArt = view.seedlingSkin ? null : (view.tileArt ?? null);
    w.traps.forEach((trap, i) => {
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = view.armedTraps?.[i] ? COLORS.laneArmed : COLORS.laneSilent;
        for (const key of trap.lane) {
            const [lx, ly] = key.split(',').map(Number);
            ctx.fillRect(ox + lx * px, oy + ly * px, px, px);
        }
        ctx.globalAlpha = 1;
        if (spriteCells?.has(`${trap.x},${trap.y}`)) return;
        drawMazeTile(ctx, tileArt, 'trap', ox + trap.x * px, oy + trap.y * px, px, {
            own: () => {
                ctx.fillStyle = COLORS.trap;
                ctx.fillRect(ox + trap.x * px + 2, oy + trap.y * px, px - 4, Math.max(2, Math.floor(px / 5)));
            },
        });
    });
}

/**
 * ⛓ TILE-1 — **A MANA OR CONSUMABLE TILE**, moved out of `drawWorld`'s cell loop whole so the composite map draws it
 * too. Drawn as a DIAMOND rather than a circle so it reads as categorically different from an AP item pickup — which
 * it is: not a location, not tracked, no bearing on winnability. A mana tile is the `manaTile` kind (through the
 * chain: its art, else the diamond labelled M); a cross-game consumable is its substrate's hue with its type's
 * letter. `collected` fades it to 0.25 either way: under loop mode it comes back on the next reset (X1-R1), so showing
 * where it is stays useful.
 */
export function drawConsumableTile(ctx, tileArt, x0, y0, px, { mana = null, consumable = null, collected = undefined } = {}) {
    if (!mana && !consumable) return;
    const diamond = () => {
        const cx = x0 + px / 2;
        const cy = y0 + px / 2;
        const r = px * 0.32;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        if (mana) {
            ctx.fillStyle = COLORS.manaTile;
        } else {
            // Hash the owning substrate id to a stable hue so each foreign game's tiles read as a family,
            // mirroring getItemRenderHints' fallback.
            ctx.fillStyle = consumableTileColor(consumable.substrate);
        }
        ctx.fill();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        const label = mana
            ? 'M'
            : (consumable.type?.[0] ?? '?').toUpperCase();
        ctx.fillStyle = '#000';
        ctx.font = `bold ${Math.floor(px * 0.4)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, cy);
    };
    ctx.save();
    if (collected) ctx.globalAlpha = 0.25;
    if (mana) drawMazeTile(ctx, tileArt, 'manaTile', x0, y0, px, { own: diamond });
    else diamond();
    ctx.restore();
}

/**
 * ⛓ TILE-1 — **THE PLAYER**, moved out of `drawWorld` whole: the `player` kind through the chain (its art, else the
 * disc) at `view.playerPos`, and the facing tick over it either way (`view.facing`). Nothing when there is no
 * position. `view` needs `tilePx`, `playerPos`, `facing`, `seedlingSkin`, `tileArt` and the optional `offX`/`offY`.
 * The Seedling skin's live sprites, when they carry the player, draw it instead (`drawWorld`).
 */
export function drawMazePlayer(ctx, view) {
    if (!view.playerPos) return;
    const px = view.tilePx;
    const ox = view.offX ?? 0;
    const oy = view.offY ?? 0;
    const tileArt = view.seedlingSkin ? null : (view.tileArt ?? null);
    const { x, y } = view.playerPos;
    drawMazeTile(ctx, tileArt, 'player', ox + x * px, oy + y * px, px, {
        own: () => {
            ctx.fillStyle = COLORS.player;
            ctx.beginPath();
            ctx.arc(ox + x * px + px / 2, oy + y * px + px / 2, px * 0.35, 0, Math.PI * 2);
            ctx.fill();
        },
    });
    // ITEM ACTIONS: a tick on the side the player faces (the use target).
    const tick = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[view.facing];
    if (tick) {
        const cx = ox + x * px + px / 2 + tick[0] * px * 0.38;
        const cy = oy + y * px + px / 2 + tick[1] * px * 0.38;
        ctx.fillStyle = COLORS.wall;
        ctx.fillRect(cx - px * 0.08, cy - px * 0.08, px * 0.16, px * 0.16);
    }
}

/**
 * ⛓ AN OPEN OBSTACLE IS DRAWN OPEN (slice maze-open-obstacle-drawn; ⚖ the maintainer 2026-12-21 "Draw them open", "Fix them
 * too"): the inventory an obstacle's clearance is drawn for is the one `step` asks — the EFFECTIVE inventory: what the
 * player holds plus the tokens of held or latched buttons, cut ropes and struck poles. A view with no player has no
 * stance to derive a hold from: what is held, alone.
 */
function clearanceInventory(world, view) {
    const carried = view.inventory ?? new Set();
    if (!view.playerPos) return carried;
    return effectiveInventory(world, carried, view.playerPos, view.blocks ?? undefined, view.broken ?? undefined, view.latched ?? undefined);
}

/**
 * Is the obstacle on `key` open and drawn as plain FLOOR? Struck this visit — read at its canonical cell (`at`), as the
 * engine's `shutObstacleAt` does, so every cell of a cut rope opens — or a rope-shaped one (an item action strikes
 * it, `struck_by`, and its cut `activates` a token: a rope, a pole) that is cleared because it was cut on an earlier visit
 * (⚖ the maintainer 2026-12-21 "Plain floor"). Every other cleared obstacle (a colored door, a button's lock, a rock whose
 * event is held) keeps the dashed outline. Held equal to `step` by
 * `mazeOpenObstacleDrawn.test.js`; composed here because the engine does not export the question.
 */
function openAsFloor(obstacleId, key, broken, clearInv, obstacleLib, clearOpts) {
    const entry = obstacleId ? obstacleLib[obstacleId] : null;
    if (!entry) return false;
    if (broken?.has(entry.at ?? key)) return true;
    return Array.isArray(entry.struck_by) && !!entry.activates && isObstacleCleared(obstacleId, clearInv, obstacleLib, clearOpts);
}

/**
 * DRAW ONE MAZE WORLD onto a 2D context.
 *
 * ⛔ The body below is `MazeRoomUI._drawWorld`'s, moved, with every `this.*`
 * read replaced by the corresponding `view` field and `TILE_PX` by
 * `view.tilePx`. Nothing else changed — the draw ORDER, the branch structure,
 * the constants and the comments are the panel's, because the gate is that the
 * panel paints the same pixels.
 */
export function drawWorld(ctx, world, view) {
    if (!ctx) fail('mazeRoomRender: drawWorld needs a 2D context.');
    if (!world) fail('mazeRoomRender: drawWorld needs a world.');
    assertView(view);
    const w = world;
    const px = view.tilePx;
    const itemLib = w.itemLib ?? DEFAULT_ITEMS;
    const obstacleLib = w.obstacleLib ?? DEFAULT_OBSTACLES;
    const currentInv = view.inventory ?? new Set();
    // Build a clearance options bag once. When stateManager has
    // a snapshot ready, isObstacleCleared dispatches rule-typed
    // obstacles through the shared rule engine (full Rule Builder
    // schema). When it doesn't (dev/standalone), the local subset
    // evaluator handles Has/And/Or/True_/False_ as before.
    const clearOpts = view.ruleEvaluator ? { evaluateRule: view.ruleEvaluator } : undefined;

    // ⛓ SEEDLING ART: the level's own room, baked once by the caller, is the
    // base layer; the maze's markers go over it at `markerAlpha`.
    const skin = view.seedlingSkin;
    // ⛓ S2: the live sprites, over the room and under the markers; a cell they own draws no marker.
    const sprites = skin?.sprites ?? null;
    const spriteCells = sprites?.cells ?? null;
    // ⛓ CONTENT SETS R2b: the pack's tiles, beside the Seedling skin and never under it. Every use below is
    // `tileArt !== null && drawTileArt(…)`, so a null (no art in the stack) runs exactly the ops it always ran.
    const tileArt = skin ? null : view.tileArt;
    // ⛓ TILE-1: every kind through the one chain (`mazeTileArt.drawMazeTile`): the art, else the `own` shape.
    const tile = (thing, x, y, own) => drawMazeTile(ctx, tileArt, thing, x * px, y * px, px, { own });
    if (skin) {
        ctx.drawImage(skin.layer, 0, 0);
        if (sprites?.ops.length) sprites.paint(ctx, sprites.ops);
        ctx.globalAlpha = skin.markerAlpha;
    } else {
        // Tile base layer: floor / wall.
        for (let y = 0; y < w.height; y++) {
            for (let x = 0; x < w.width; x++) {
                const kind = getTile(w, x, y) === TILE_WALL ? 'wall' : 'floor';
                tile(kind, x, y, () => {
                    ctx.fillStyle = COLORS[kind];
                    ctx.fillRect(x * px, y * px, px, px);
                });
            }
        }
    }

    // Build a quick lookup from tile coords to the exit at that
    // position (if any), so the per-tile rendering decisions
    // below don't have to walk world.exits each time.
    const exitAt = new Map();
    for (const e of w.exits.values()) {
        exitAt.set(`${e.x},${e.y}`, e);
    }

    // Per-location pickup truth in playback mode — see
    // _currentCheckedLocations for why inventory-keyed checks
    // can't stand in for this (multi-instance items, e.g.
    // Adventure's 12 Freeincarnates).
    const isPlayback = view.isPlayback;
    const checkedLocations = view.checkedLocations ?? new Set();
    // ITEM ACTIONS: a struck-down obstacle is not drawn at all — it is floor now.
    const broken = Array.isArray(view.broken) && view.broken.length > 0 ? new Set(view.broken) : null;
    const clearInv = clearanceInventory(w, view);

    // §5 rendering pass — exits, entrance border, combo-list
    // obstacles, items, and gate borders, in an order that gets
    // each tile's stack of overlays right.
    for (let y = 0; y < w.height; y++) {
        for (let x = 0; x < w.width; x++) {
            const key = `${x},${y}`;
            // Fog of war: tiles outside the seen-set get blacked
            // out at the end of this method. Skip overlay work
            // here so undiscovered items / exits / gate borders
            // don't even render before the blackout.
            if (view.fogEnabled && !view.isTileVisible(x, y)) continue;
            const artOwned = spriteCells?.has(key) ?? false;
            const placedId = w.obstacles.get(key);
            const obstacleId = openAsFloor(placedId, key, broken, clearInv, obstacleLib, clearOpts) ? undefined : placedId;
            const obstacle = obstacleId ? obstacleLib[obstacleId] : null;
            const isLogicGate = obstacle?.clear_set_type === 'rule';
            const gateClosed = isLogicGate
                && !isObstacleCleared(obstacleId, clearInv, obstacleLib, clearOpts);
            const exit = exitAt.get(key);
            const isExit = !!exit;
            const isEntrance = (x === w.entrance.x && y === w.entrance.y);
            const itemId = w.items.get(key);
            // Playback mode tracks pickups per-location (locationName
            // baked into the sidecar) so multi-instance items only
            // disappear at the specific tile that was checked.
            // Generate dev flow has no locationNames — falls back
            // to the inventory-keyed check.
            const locationName = isPlayback ? w.itemLocationNames?.get(key) : null;
            const itemCollected = isPlayback
                ? (locationName ? checkedLocations.has(locationName) : false)
                : currentInv.has(itemId);
            const itemHere = itemId && !itemCollected;

            // Discovery filter — only applies in playback mode.
            // Exits hide their fill and items hide their sprite
            // when discovery mode is active and the entry hasn't
            // been discovered yet. Underlying tile (floor / wall /
            // entrance) still renders; only the AP-overlays gate.
            const exitVisible = !isPlayback || !exit
                || view.isExitVisible(exit);
            const locationVisible = !isPlayback || !locationName
                || view.isLocationVisible(locationName);

            // Exit fill: green by default, red when a logic gate
            // sits on the tile and isn't cleared. (Both-row of
            // §5 table is "follows the exit row" — this branch
            // covers it because we don't paint the entrance
            // border when isExit is true.)
            // R2b: an OPEN exit is a thing (`maze:tile/exit`); a closed one is a state signal and stays red.
            // ⛓ tile-offgrid-display: in the Seedling-art mode an exit whose door the game has OFF the 16 px grid is
            //   marked on the door's own box (`skin.exitBoxes`, level px, `mazeOffGridDisplay.offGridDoorBoxes`); the
            //   exit's cell, what play steps on, is unchanged. Every other exit, and the marker mode, draw as before.
            const exitBox = isExit ? (skin?.exitBoxes?.get(key) ?? null) : null;
            const exitRect = exitBox
                ? [exitBox.x * px / 16, exitBox.y * px / 16, exitBox.w * px / 16, exitBox.h * px / 16]
                : [x * px, y * px, px, px];
            if (isExit && exitVisible && isLogicGate && gateClosed) {
                ctx.fillStyle = COLORS.exitBlocked;
                ctx.fillRect(...exitRect);
            } else if (isExit && exitVisible) {
                tile('exit', x, y, () => {
                    ctx.fillStyle = COLORS.exit;
                    ctx.fillRect(...exitRect);
                });
            }

            // Combo-list obstacles (colored doors) keep their
            // existing rendering. Logic gates are NOT painted as
            // tile-fill obstacles — their visual is handled
            // through the exit-fill / location-border paths.
            if (obstacle && !isLogicGate && !artOwned) {
                const color = obstacle.color ?? '#b84040';
                // combo_list obstacles (colored doors) don't use
                // the rule engine — clearOpts is harmless here
                // but unnecessary; pass it for symmetry.
                const cleared = isObstacleCleared(obstacleId, clearInv, obstacleLib, clearOpts);
                if (cleared) {
                    ctx.save();
                    ctx.globalAlpha = 0.4;
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([3, 3]);
                    ctx.strokeRect(x * px + 3, y * px + 3, px - 6, px - 6);
                    ctx.restore();
                } else {
                    ctx.fillStyle = color;
                    ctx.fillRect(x * px + 2, y * px + 2, px - 4, px - 4);
                    ctx.strokeStyle = '#000';
                    ctx.lineWidth = 2;
                    ctx.strokeRect(x * px + 2, y * px + 2, px - 4, px - 4);
                }
            }

            // ⛓ CONCEPT LIBRARY T1 — a rule gate that carries a `concept` is
            // the concept's SKIN: painted in its colour and symbol, dimmed
            // once cleared (`mazeConcepts.paintConceptGate`). A plain
            // logic_gate has no `concept` and is drawn exactly as above.
            // ⛓ CONTENT SETS R5 — or the concept's ART, when the world's stack gives the mechanic an art key for the
            // `gate` role (`mazeTileArt.conceptArtFrame`): drawn whole while the gate is closed, and at the skin's own
            // cleared alpha once it is passed. What goes over it is unchanged (the red border of a blocked location).
            if (isConceptGate(obstacle)) {
                if (conceptArtFrame(tileArt, 'gate', obstacle.concept)) {
                    ctx.save();
                    if (!gateClosed) ctx.globalAlpha = CONCEPT_ART_CLEARED_ALPHA;
                    drawConceptArt(ctx, tileArt, 'gate', obstacle.concept, x * px, y * px, px, px);
                    ctx.restore();
                } else {
                    paintConceptGate(ctx, { x0: x * px, y0: y * px, px, def: obstacle, cleared: !gateClosed });
                }
            }

            // ⛓ lab-maze-hazards: a place where blocks sink, in the plain view only; nothing in a world without one.
            if (!skin && w.blockSinks?.has(key)) drawBlockSink(ctx, tileArt, x * px, y * px, px);

            // Items: a circle in the library's color. Skipped
            // when the player already collected the item, or when
            // discovery mode hides this location. Foreign items
            // (no library entry) get a hash-derived color and a
            // first-letter label so they're visually distinguishable
            // from each other and from known items.
            // ⛓ CONTENT SETS R5: an item row that names its mechanic (`concept`) draws the concept's ART when the world's
            // stack gives one for the `item` role; otherwise the circle below. A collected item is not drawn either way.
            const itemConcept = itemHere ? itemLib?.[itemId]?.concept : undefined;
            const itemArt = typeof itemConcept === 'string' && locationVisible && !artOwned
                && tileArt !== null && drawConceptArt(ctx, tileArt, 'item', itemConcept, x * px, y * px, px, px);
            if (itemHere && locationVisible && !artOwned && isOtherPlayersItemId(itemId)) {
                drawOtherPlayersItem(ctx, x * px, y * px, px);
            } else if (itemHere && locationVisible && !artOwned && !itemArt) {
                const hints = getItemRenderHints(itemId, itemLib);
                ctx.fillStyle = hints.color;
                const cx = x * px + px / 2;
                const cy = y * px + px / 2;
                ctx.beginPath();
                ctx.arc(cx, cy, px * 0.3, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#000';
                ctx.lineWidth = 1.5;
                ctx.stroke();
                if (hints.label) {
                    ctx.save();
                    ctx.fillStyle = '#000';
                    ctx.font = `bold ${Math.floor(px * 0.45)}px sans-serif`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(hints.label, cx, cy);
                    ctx.restore();
                }
            }

            // X1 consumable tiles (⛓ TILE-1: `drawConsumableTile`, shared with the composite map). Not gated on
            // locationVisible: discovery mode filters AP locations, and these aren't any.
            const consumableHere = w.consumableTiles?.get(key);
            const manaHere = w.manaTiles?.get(key);
            if (consumableHere || manaHere) {
                drawConsumableTile(ctx, tileArt, x * px, y * px, px, {
                    mana: manaHere, consumable: consumableHere, collected: view.isConsumableCollected?.(x, y),
                });
            }

            // Closed logic gate marker: 2px red border. Drawn
            // independently of the item sprite so the gate stays
            // visible even after its underlying location's item
            // has been "collected" — which can happen for any
            // tile sharing an item id with an already-checked
            // location, since `currentInv` is keyed by item name
            // not location name. (See §5 — the spec's "Location
            // closed" row anticipated only the item-present case;
            // this fallback covers the no-item case too.) Skipped
            // on exit tiles, which already render their closed
            // state via the full red fill above. Also hidden when
            // discovery mode filters this location — otherwise
            // the border would leak "something's here" before the
            // location was supposed to be visible.
            if (isLogicGate && gateClosed && !isExit && locationVisible) {
                ctx.strokeStyle = COLORS.locationBlocked;
                ctx.lineWidth = 2;
                ctx.strokeRect(x * px + 1, y * px + 1, px - 2, px - 2);
            }

            // Entrance border: 2px solid green, only when the
            // tile isn't also an exit (per the §5 "both = exit
            // row" rule).
            if (isEntrance && !isExit) {
                tile('entrance', x, y, () => {
                    ctx.strokeStyle = COLORS.entrance;
                    ctx.lineWidth = 2;
                    ctx.strokeRect(x * px + 1, y * px + 1, px - 2, px - 2);
                });
            }
        }
    }

    // No grid over the art: the tiles are the grid.
    if (!skin) {
        ctx.strokeStyle = COLORS.grid;
        ctx.lineWidth = 1;
        for (let x = 0; x <= w.width; x++) {
            ctx.beginPath();
            ctx.moveTo(x * px + 0.5, 0);
            ctx.lineTo(x * px + 0.5, w.height * px);
            ctx.stroke();
        }
        for (let y = 0; y <= w.height; y++) {
            ctx.beginPath();
            ctx.moveTo(0, y * px + 0.5);
            ctx.lineTo(w.width * px, y * px + 0.5);
            ctx.stroke();
        }
    }

    // Hazard overlays — red paths + facing triangles. Drawn after
    // grid lines (so the path is visually on top of the grid
    // texture) and before the fog overlay (so unseen hazards
    // properly hide behind fog). Hazards live on world.hazards
    // when a content-module-aware procgen pipeline produced this
    // region; legacy worlds without the field render normally.
    drawHazards(ctx, w.hazards, px);

    // ⛓ ARROW TRAPS (session tile-primitives-arrow-rope, ⚖ "Lane tint + named refusal"): each trap's lane
    // tinted red while armed and grey while silenced, the trap's own cell marked along its top edge. Under
    // the fog like the hazards; drawn only on a world that has traps, so every other draw log is unchanged.
    drawArrowTraps(ctx, w, view, spriteCells);

    drawLiveMarkers(ctx, w, view, spriteCells);

    // The fog and the player are drawn opaque over the art.
    if (skin) ctx.globalAlpha = 1;

    // Fog overlay — paint solid black over every unseen tile. Runs
    // after grid lines so the grid doesn't leak the unexplored
    // shape, and before the player render so the player always
    // shows on top. Player's own tile is always in the seen-set
    // (any movement onto it expanded visibility), so this never
    // covers the player.
    if (view.fogEnabled) {
        const seen = view.seenTiles;
        ctx.fillStyle = '#000';
        for (let y = 0; y < w.height; y++) {
            for (let x = 0; x < w.width; x++) {
                if (seen && seen.has(`${x},${y}`)) continue;
                ctx.fillRect(x * px, y * px, px, px);
            }
        }
    }

    if (view.playerPos && sprites?.player) {
        sprites.paint(ctx, sprites.player);
    } else {
        drawMazePlayer(ctx, view);
    }
}
