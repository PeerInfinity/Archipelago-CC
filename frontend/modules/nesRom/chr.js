/**
 * nesRom/chr — the world's LOOKS as NES art: metatiles, CHR tiles and palettes (slice S3c).
 *
 * ⚖ Q6 (the maintainer 2026-12-08, uuid 1697a82c…, "Art key, else colour + letter"): a look whose art key the
 * world's content stack draws from a PNG frame becomes that frame (16×16, quantised to the NES palette);
 * every other look is a square in the row's colour carrying the first letter of its symbol, from
 * `SeedlingFont.png`. ⚖ Q7: no pixel here is drawn by hand: each one comes from a frame, from the font, or
 * from a flat colour fill. Nothing in `concepts.js`, `MAZE_ART_KEYS` or the maze's art table changes; this
 * module only READS them (`COLORS`, `MAZE_ART_KEYS`, the item and obstacle rows the presentation pass baked).
 *
 * Pure and deterministic: no fs, no DOM, no node:*. The caller decodes the font sheet and any art frames
 * (`scripts/nesrom/nesArt.mjs` in node) and passes them as `{ width, height, rgba }`.
 *
 * ── The steps ──────────────────────────────────────────────────────────────
 *   1. `lookRecipes(input, built, frames)`: which looks the packed world needs and where each comes from.
 *      Fixed looks: floor, wall, exit, entrance (background) and player (sprite). Then one per gate overlay
 *      (the obstacle's row: a concept gate, a coloured door; a plain logic gate has none, except on an exit or a
 *      location cell: the blocked fill, S4b), one per AP item
 *      and one per location (the item its cell shows). Items, locations and the player are SPRITES; the rest
 *      are background. Equal recipes share one look.
 *   2. `renderLook`: 16×16 pixels as NES colour indices (`TRANSPARENT` where a frame is see-through).
 *   3. `flatColourMap` / `quantise`: the nearest NES master colour by CIE76 (below).
 *   4. `allocatePalettes`: greedy background and sprite sub-palettes around one shared backdrop colour.
 *      S23: one set of them for the whole world when it holds every look, else as few ART SETS as hold each room's looks
 *      and the pause menu's (`artSets`). A room that does not fit by itself is REFUSED with the numbers; no colour is ever dropped.
 *   5. `writeChr`: 2bpp tiles, deduplicated (tile 0 is always the blank tile), and the metatile table:
 *      four tile indices (TL, TR, BL, BR) and a sub-palette per look, one table a set, the tiles shared.
 *
 * ── The NES palette ────────────────────────────────────────────────────────
 * `NES_MASTER_RGB` is the 64-entry NTSC table the emulator renders with (jsnes 3.1.0,
 * `src/ppu/palette-table.js` `loadNTSCPalette`, Apache-2.0, stored there as 0xBBGGRR and written here as
 * 0xRRGGBB); `chr.test.js` holds the two equal, so a different emulator table is a red test, not a drift.
 * The quantiser picks from `NES_CANDIDATES`, 52 colours: the ten blacks collapse to 0x0F (0x0D is the
 * "blacker than black" level that upsets some TVs), and 0x20 is left out (on hardware it is 0x30's white).
 * S7: the greys 0x2D and 0x3D are left out too. The engine's palette upload (neslib, normal brightness) writes them
 * to the PPU as 0x10 and 0x20 (measured: romTallRoom.test.js runs every candidate through the ROM's upload), so
 * a look quantised to them showed another colour (S7's rock, #7a6a55 → 0x2D, drawn as 0x10).
 * Distance = CIE76: the squared Euclidean distance in CIELAB (sRGB, D65 white). Ties go to the lower NES
 * index, so the answer does not depend on the candidates' order.
 *
 * ⚠ NEAREST, KEEPING DISTINCT ROW COLOURS DISTINCT (`flatColourMap`). The maze's flat colours are muted
 * (#2a2a2a floor, #b84040 red door) and the NES palette is not: by plain nearest, the floor lands on the
 * wall's black, and in other distances three of AP_3's six door colours land on one brown. A look that
 * stops telling a red door from a yellow one has lost what the colour was for. So the flat colours of the
 * looks (each row colour) are quantised TOGETHER: repeatedly, of every pair (colour not
 * yet placed, NES colour not yet taken) the closest one is fixed (ties: the colour's hex, then the NES
 * index). Each colour gets the nearest NES colour no other row colour already holds; equal source colours
 * stay one colour. Plain nearest, with no such care: an art frame's pixels (a picture's shades may merge)
 * and the colour `getItemRenderHints` HASHES for an item that has no row (it carries no meaning; the
 * letter is what tells such items apart, as in the maze). More distinct row colours than the 54
 * candidates is refused by number.
 */
import { blockLook, COLORS } from '../mazeRoom/mazeRoomRender.js';
import { MAZE_ART_KEYS } from '../mazeRoom/mazeTileArt.js';
import { isConceptGate } from '../mazeRoom/mazeConcepts.js';
import { hasItemActions, TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';
import { getItemRenderHints } from '../shared/procgen/library.js';
import { isOtherPlayersItemId, OTHER_PLAYERS_ITEM_LOOK, OTHER_PLAYERS_ITEM_MARK } from '../procgenCore/placedMazeItems.js';
import { BG_PALETTE_BYTES, CHR_TILE_BYTES, METATILE_ENTRY_BYTES, PALETTE_BYTES } from './dataFormat.js';
import { ROOM_LIMIT } from './features.js';

export class NesArtError extends Error {
    constructor(message, details = null) {
        super(message);
        this.name = 'NesArtError';
        this.details = details;
    }
}

/** jsnes 3.1.0's NTSC table as 0xRRGGBB, NES index 0x00..0x3F. */
export const NES_MASTER_RGB = Object.freeze([
    0x525252, 0x0000B4, 0x0000A0, 0x3D00B1, 0x690074, 0x5B0000, 0x5F0000, 0x401800,
    0x102F00, 0x084A08, 0x006700, 0x004212, 0x00286D, 0x000000, 0x000000, 0x000000,
    0xE7D5C4, 0x0040FF, 0x220EDC, 0x6B47FF, 0x9F00D7, 0xD70A68, 0xBC1900, 0xB15400,
    0x5B6A00, 0x038C00, 0x00AB00, 0x00882C, 0x0072A4, 0x000000, 0x000000, 0x000000,
    0xF8F8F8, 0x3CABFF, 0x8179FF, 0xC55BFF, 0xF248FF, 0xFF49DF, 0xFF6D47, 0xF7B400,
    0xFFE000, 0x75E300, 0x2BF403, 0x2EB878, 0x18E2E5, 0x787878, 0x000000, 0x000000,
    0xFFFFFF, 0xBEF2FF, 0xB8B8F8, 0xD8B8F8, 0xFFB6FF, 0xFFC3FF, 0xFFD1C7, 0xFFDA9A,
    0xF8ED88, 0xDDFF83, 0xB8F8B8, 0xACF8F5, 0xB0FFFF, 0xF8D8F8, 0x000000, 0x000000,
]);

const BLACKS = new Set([0x0D, 0x0E, 0x0F, 0x1D, 0x1E, 0x1F, 0x2E, 0x2F, 0x3E, 0x3F]);
/** The quantiser's 54 colours (see the header), ascending NES index. */
export const NES_CANDIDATES = Object.freeze(
    Array.from({ length: 64 }, (_, i) => i).filter((i) => i === 0x0F || (!BLACKS.has(i) && i !== 0x20 && i !== 0x2D && i !== 0x3D)),
);

/** A pixel with no colour (a see-through frame pixel). Background: the backdrop shows; sprite: index 0. */
export const TRANSPARENT = -1;
export const LOOK_PX = 16;
export const MAX_SUB_PALETTES = 4;
export const SUB_PALETTE_COLOURS = 3;
export const MAX_TILES = 256;
/** The JS painters' own defaults for a row that names no colour (mazeRoomRender / mazeConcepts / library). */
export const DEFAULT_DOOR_COLOUR = '#b84040';
export const DEFAULT_CONCEPT_GATE_COLOUR = '#b06eb8';

/** The fixed looks, and the thing in `MAZE_ART_KEYS` (and colour in `COLORS`) each one reads. */
export const FIXED_LOOKS = Object.freeze([
    Object.freeze({ name: 'floor', thing: 'floor', layer: 'bg' }),
    Object.freeze({ name: 'wall', thing: 'wall', layer: 'bg' }),
    Object.freeze({ name: 'exit', thing: 'exit', layer: 'bg' }),
    Object.freeze({ name: 'entrance', thing: 'entrance', layer: 'bg' }),
    Object.freeze({ name: 'player', thing: 'player', layer: 'sprite' }),
]);

// ── colours ──────────────────────────────────────────────────────────────

/** '#rgb', '#rrggbb' or 'hsl(h, s%, l%)' → [r, g, b]. Anything else is refused by name. */
export function parseCssColour(text, where = 'colour') {
    const s = String(text).trim().toLowerCase();
    let m = /^#([0-9a-f]{3})$/.exec(s);
    if (m) return [...m[1]].map((c) => parseInt(c + c, 16));
    m = /^#([0-9a-f]{6})$/.exec(s);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = /^hsl\(\s*(-?[\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/.exec(s);
    if (m) {
        const h = ((Number(m[1]) % 360) + 360) % 360, sat = Number(m[2]) / 100, l = Number(m[3]) / 100;
        const k = (n) => (n + h / 30) % 12;
        const a = sat * Math.min(l, 1 - l);
        const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
        return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
    }
    throw new NesArtError(`nesRom chr: ${where} "${text}" is not a colour this converter reads (#rgb, #rrggbb, hsl())`);
}

export function rgbOfNes(index) {
    const v = NES_MASTER_RGB[index];
    return [(v >> 16) & 0xFF, (v >> 8) & 0xFF, v & 0xFF];
}

const srgbLinear = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const labF = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
/** [r, g, b] (0..255, sRGB) → CIELAB [L, a, b] (D65). */
export function lab([r, g, b]) {
    const R = srgbLinear(r), G = srgbLinear(g), B = srgbLinear(b);
    const x = labF((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047);
    const y = labF(0.2126729 * R + 0.7151522 * G + 0.0721750 * B);
    const z = labF((0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** The CIE76 distance, squared (header). */
export function cie76(a, b) {
    const p = lab(a), q = lab(b);
    return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
}

const quantCache = new Map();
/** The nearest NES colour (an index from `NES_CANDIDATES`) to an [r, g, b]: plain nearest, for art pixels. */
export function quantise(rgb) {
    const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
    const hit = quantCache.get(key);
    if (hit !== undefined) return hit;
    let best = -1, bestD = Infinity;
    for (const i of NES_CANDIDATES) {
        const d = cie76(rgb, rgbOfNes(i));
        if (d < bestD) { best = i; bestD = d; }
    }
    quantCache.set(key, best);
    return best;
}

const hexRgb = ([r, g, b]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/**
 * The looks' flat colours, quantised together (header: nearest, keeping distinct colours distinct).
 * @param colours CSS colour strings (any spelling; equal RGBs are one colour)
 * @returns Map<'#rrggbb', NES index>
 */
export function flatColourMap(colours) {
    const rgbs = new Map();
    for (const c of colours) { const rgb = parseCssColour(c); rgbs.set(hexRgb(rgb), rgb); }
    if (rgbs.size > NES_CANDIDATES.length) {
        throw new NesArtError(`nesRom chr: the looks name ${rgbs.size} distinct flat colours; the NES has ${NES_CANDIDATES.length} to give`);
    }
    const pairs = [];
    for (const [hex, rgb] of rgbs) for (const i of NES_CANDIDATES) pairs.push([cie76(rgb, rgbOfNes(i)), hex, i]);
    pairs.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) || a[2] - b[2]);
    const out = new Map();
    const taken = new Set();
    for (const [, hex, i] of pairs) {
        if (out.has(hex) || taken.has(i)) continue;
        out.set(hex, i);
        taken.add(i);
        if (out.size === rgbs.size) break;
    }
    return out;
}
const flatOf = (map, css, where) => {
    const v = map.get(hexRgb(parseCssColour(css, where)));
    if (v === undefined) throw new NesArtError(`nesRom chr: ${where}: colour ${css} was not quantised with the others`);
    return v;
};

// ── step 1: the recipes ──────────────────────────────────────────────────

const firstLetter = (symbol) => (typeof symbol === 'string' && symbol.length > 0 ? symbol[0] : null);

/** `hashed`: the colour is `getItemRenderHints`' hash of an item with no row (it means nothing; plain nearest). */
function colourRecipe(layer, colour, letter, what, hashed = false) {
    return { layer, source: 'colour', colour, letter, artKey: null, what, hashed };
}
function artRecipe(layer, artKey, frame, what) {
    return { layer, source: 'art', colour: null, letter: null, artKey, frame, what };
}
const recipeKey = (r) => JSON.stringify([r.layer, r.source, r.colour, r.letter, r.artKey, !!r.hashed, r.tick ?? null, r.shape ?? null, r.base ?? null, !!r.trap, r.discs ?? 0]);

/**
 * An item's look: its concept's art frame, else its row's colour + the first letter of its label. Another player's
 * item: the one picture the maze views draw for all of them (S13).
 */
function itemRecipe(itemId, itemLib, frames, what) {
    if (isOtherPlayersItemId(itemId)) {
        return { layer: 'sprite', source: 'mark', colour: OTHER_PLAYERS_ITEM_LOOK.color, letter: null, artKey: null, what };
    }
    const concept = itemLib?.[itemId]?.concept;
    const art = typeof concept === 'string' ? frames?.item?.get(concept) : null;
    if (art) return artRecipe('sprite', art.key, art.frame, what);
    const hints = getItemRenderHints(itemId, itemLib);
    const hasRow = !!itemLib?.[itemId];
    return colourRecipe('sprite', hints.color, firstLetter(hints.label), what, !hasRow);
}

/**
 * The look of a CLOSED plain logic gate that sits on an exit or a location cell (slice S4b). Both are flat fills in a
 * `COLORS` state signal, no letter, no art key (⚖ Q6: a flat fill; the maze draws neither from art either).
 * - On an exit (⚖ the maintainer ad072db1 Q-A): mazeRoomRender drawWorld fills such an exit with `COLORS.exitBlocked` while
 *   the gate is closed and draws the exit once it is cleared (the `isExit && exitVisible && isLogicGate && gateClosed`
 *   branch).
 * - On a location cell (⚖ the maintainer a319ab15, "Red letter, fold into S4b"): drawWorld draws a 2 px
 *   `COLORS.locationBlocked` border there. The NES does NOT draw an outline (a drawn shape); the cell is a flat fill in
 *   that colour UNDER the location's sprite, so it shows through the sprite's cut-out letter (a red letter), and as the
 *   whole cell once the location's sprite is hidden (checked) while the gate is still closed.
 * Being a gate look, the engine draws it only while the gate is closed and the cell beneath (exit, entrance or floor)
 * once it opens, redrawn in the next vblank (engine 0.4.0 `cell_look` / `redraw_gates`). Today the two colours are
 * the same hex, so the two uses share one look id.
 */
export const EXIT_BLOCKED_THING = 'exitBlocked';
export const LOCATION_BLOCKED_THING = 'locationBlocked';
export function exitBlockedRecipe(what) {
    return colourRecipe('bg', COLORS[EXIT_BLOCKED_THING], null, what);
}
export function locationBlockedRecipe(what) {
    return colourRecipe('bg', COLORS[LOCATION_BLOCKED_THING], null, what);
}

/**
 * A gate's look. A plain logic gate has none (the maze paints no tile for one; mazeRoomRender §5), unless it is on an
 * exit (`on === 'exit'`) or a location cell (`on === 'location'`): then the blocked fills above. S20 (⚖ the maintainer
 * 2026-12-21): a rule gate that names the event opening it (`opened_by`) is a door, and has the shut exit's look.
 */
function gateRecipe(def, frames, what, on = null) {
    if (isConceptGate(def)) {
        const art = frames?.gate?.get(def.concept);
        if (art) return artRecipe('bg', art.key, art.frame, what);
        return colourRecipe('bg', def.color ?? DEFAULT_CONCEPT_GATE_COLOUR, firstLetter(def.symbol), what);
    }
    if (def?.clear_set_type === 'rule') {
        if (on === 'exit') return exitBlockedRecipe(what);
        if (on === 'location') return locationBlockedRecipe(what);
        if (def.opened_by && !def.struck_by) return exitBlockedRecipe(what); // S20: a door an event of another place opens
        return null;
    }
    return colourRecipe('bg', def?.color ?? DEFAULT_DOOR_COLOUR, firstLetter(def?.symbol), what);
}

/**
 * Every look the packed world needs.
 * @param input  `worldInput.readMazeRules`
 * @param built  `manifest.buildManifest` (ids, gatesByRoom, locationCells)
 * @param frames `{ thing: Map<thing,{key,frame}>, gate: Map<concept,{key,frame}>, item: Map<concept,{key,frame}> }` or null
 * @returns {{ looks: [recipe & {id, uses: string[]}], laneLook: Map<"room|x,y", id> (S15), fixed: {floor, wall, exit, entrance, player}: id,
 *             gateLook: Map<"room|x,y|obstacleId", id>, itemLook: Uint8Array (by item id), locationLook: Uint8Array (by location id) }}
 */
export function lookRecipes(input, built, frames = null) {
    const looks = [];
    const byKey = new Map();
    const add = (recipe, use) => {
        const k = recipeKey(recipe);
        let look = byKey.get(k);
        if (!look) {
            look = { ...recipe, id: looks.length + 1, uses: [] };
            looks.push(look);
            byKey.set(k, look);
        }
        look.uses.push(use);
        return look.id;
    };
    const fixed = {};
    for (const f of FIXED_LOOKS) {
        const art = frames?.thing?.get(f.thing);
        const row = MAZE_ART_KEYS[f.thing];
        if (!row) throw new NesArtError(`nesRom chr: MAZE_ART_KEYS has no "${f.thing}"`);
        const colour = COLORS[row.colors[0]];
        fixed[f.name] = add(art ? artRecipe(f.layer, art.key, art.frame, f.name)
            : colourRecipe(f.layer, colour, null, f.name), f.name);
    }

    // ⛓ S7 (⚖ the maintainer 2026-12-14 4f7f35ae Q-C, "Square tick like JS maze"): on a world with item actions the
    // player has a look per facing, the player look with the JS painter's facing tick (`facingTickPixels`)
    const facingLook = [0, 0, 0, 0];
    if ([...input.rooms.values()].some((w) => hasItemActions(w))) {
        const base = looks[fixed.player - 1];
        FACING_TICK_DIRS.forEach((d, f) => {
            const { id: _id, uses: _uses, ...recipe } = base;
            facingLook[f] = add({ ...recipe, tick: d, what: `player facing ${d}` }, `player facing ${d}`);
        });
    }

    // ⛓ S7 the pause menu's own looks in an item-action world (⚖ the maintainer 2026-12-14 c99a6f27): Wait = a grey
    // square with the font's "W" (Q-K); the selection marker = the font's ">" (bdd7c58b), in the player's colour, in
    // the right half of its 16 px cell (the cell is the 2-tile gap left of an entry). Sprite looks: the menu draws
    // with the sprite palettes.
    let waitLook = 0, markerLook = 0;
    if (facingLook[0]) {
        waitLook = add(colourRecipe('sprite', WAIT_ICON_COLOUR, 'W', 'menu Wait'), 'menu Wait');
        markerLook = add({ layer: 'sprite', source: 'glyph', colour: COLORS.player, letter: '>', artKey: null, what: 'menu marker' }, 'menu marker');
    }

    // the exit and location cells, from the tables packWorld writes the EXIT / LOCATION overlays from (so the engine
    // sees the same cells); an exit wins, as in drawWorld (its location border is skipped on an exit)
    // S9: a shared world's exits and locations are keyed by their AP region; its gates by the carrier (the world's name)
    const carrierOf = (r) => input.carrier?.get(r) ?? r;
    const exitCells = new Set((built.exitTable?.exits ?? []).map((e) => `${carrierOf(e.region)}|${e.x},${e.y}`));
    const locationCells = new Set([...(built.locationCells?.values() ?? [])].map((c) => `${carrierOf(c.room)}|${c.x},${c.y}`));
    const gateLook = new Map();
    for (const [room, list] of built.gatesByRoom) {
        const world = input.rooms.get(room);
        for (const g of list) {
            const at = `${room}|${g.x},${g.y}`;
            const on = exitCells.has(at) ? 'exit' : locationCells.has(at) ? 'location' : null;
            const r = gateRecipe(world.obstacleLib?.[g.obstacleId], frames, `gate ${g.obstacleId}`, on);
            gateLook.set(`${room}|${g.x},${g.y}|${g.obstacleId}`, r ? add(r, `${room} (${g.x},${g.y}) ${g.obstacleId}`) : 0);
        }
    }

    // an item's row: the first room (manifest order) whose library has it, else the shared library
    const roomOrder = built.manifest.regions.filter((r) => !r.retired).map((r) => r.name);
    const libOf = (itemId) => {
        for (const room of roomOrder) {
            const lib = input.rooms.get(carrierOf(room))?.itemLib;
            if (lib && Object.prototype.hasOwnProperty.call(lib, itemId)) return lib;
        }
        return undefined;
    };
    const itemLook = new Uint8Array(built.manifest.items.length + 1);
    for (const it of built.manifest.items) {
        if (it.retired || it.event) continue; // S9: a latch event is never drawn (never a menu entry: planner ruling Q2)
        itemLook[it.id] = add(itemRecipe(it.name, libOf(it.name), frames, `item ${it.name}`), `item ${it.name}`);
    }
    const locationLook = new Uint8Array(built.manifest.locations.length + 1);
    for (const [name, cell] of built.locationCells) {
        if (!cell.item) continue;
        const lib = input.rooms.get(carrierOf(cell.room))?.itemLib;
        locationLook[cell.id] = add(itemRecipe(cell.item, lib, frames, `item ${cell.item}`), `location ${name}`);
    }
    // ⛓ S8 (⚖ the maintainer 2026-12-14 31a25dc5 Q-S8-2 "As described"): a world with blocks / buttons gets their looks,
    // the maze painter's own shapes (`liveMarkerPixels`) over the floor colour; 0 = the world has none of that kind.
    const blockLooks = { walk: 0, struck: 0, up: 0, down: 0 };
    const rooms = [...input.rooms.values()];
    const shape = (name, colour, what) => add({ layer: 'bg', source: 'shape', shape: name, colour, letter: null, artKey: null, what }, what);
    for (const w of rooms) {
        for (const kind of w.blocks?.values() ?? []) {
            const look = w.blockLib ? blockLook(w, kind) : 'walk';
            if (look === 'walk' && !blockLooks.walk) blockLooks.walk = shape('block', COLORS.block, 'block');
            if (look !== 'walk' && !blockLooks.struck) blockLooks.struck = shape('block', COLORS.blockStruck, 'struck block');
        }
        if (w.buttons?.size && !blockLooks.up) {
            blockLooks.up = shape('button', COLORS.button, 'button up');
            blockLooks.down = shape('buttonDown', COLORS.button, 'button down');
        }
    }
    // ⛓ S15: the floor cells of the arrow traps' lanes: the look beneath (an exit, the entrance, else floor) with the
    // lane's dots, and the trap's bar on a trap's own cell. A wall cell of a lane has none: it stays wall.
    const laneLook = new Map();
    for (const [room, w] of input.rooms) {
        if (!w.traps?.length) continue;
        const traps = new Set(w.traps.map((t) => `${t.x},${t.y}`));
        for (const key of w.trapLanes.keys()) {
            const [x, y] = key.split(',').map(Number);
            if (w.tiles[y * w.width + x] === TILE_WALL) continue;
            const base = exitCells.has(`${room}|${key}`) ? 'exit' : w.entrance.x === x && w.entrance.y === y ? 'entrance' : 'floor';
            const trap = traps.has(key);
            laneLook.set(`${room}|${key}`, add({ layer: 'bg', source: 'lane', base, trap, colour: COLORS.laneArmed, letter: null, artKey: null,
                what: `lane on ${base}${trap ? ' with the trap' : ''}` }, `${room} lane (${key})`));
        }
    }
    // ⛓ S17: the cells a room's pulls reach, dotted (more dots where discs overlap), and the trap's mouth on its own cell.
    // A trap or a disc cell is never an exit (`checkPulls`, features.js), and never a wall.
    const pullLook = new Map();
    for (const [room, w] of input.rooms) {
        if (!w.pulls?.length) continue;
        const traps = new Set(w.pulls.map((p) => `${p.x},${p.y}`));
        const reach = new Map([...traps].map((key) => [key, 0])); // cell → how many discs hold it, a trap's own cell apart
        for (const p of w.pulls) for (const key of p.disc) if (key !== `${p.x},${p.y}`) reach.set(key, (reach.get(key) ?? 0) + 1);
        for (const [key, discs] of reach) {
            const [x, y] = key.split(',').map(Number);
            if (w.tiles[y * w.width + x] === TILE_WALL) continue;
            const trap = traps.has(key);
            const base = w.entrance.x === x && w.entrance.y === y ? 'entrance' : 'floor';
            pullLook.set(`${room}|${key}`, add({ layer: 'bg', source: 'pull', base, trap, discs, colour: COLORS.pullLive, letter: null, artKey: null,
                what: `${discs} pull${discs === 1 ? '' : 's'} on ${base}${trap ? ' with a trap' : ''}` }, `${room} pull (${key})`));
        }
    }
    return { looks, fixed, facingLook, waitLook, markerLook, gateLook, itemLook, locationLook, blockLooks, laneLook, pullLook };
}

/**
 * ⛓ THE ARROW TRAPS' LANES (S15, ⚖ the maintainer 2026-12-20 2817a95a "All as recommended."): red dots while armed, dark
 * dots while silent, a bar in the buttons' yellow on the trap's cell. The maze page tints a lane's cells at
 * `LANE_ALPHA` (`mazeRoomRender.drawArrowTraps`); four colours a cell leave no room for a blend, so the same share of the
 * pixels is dotted instead, in a 4 x 4 ordered (Bayer) pattern. The bar is the painter's own: `TRAP_BAR.inset` px free at
 * each side, a fifth of the cell tall.
 * The dots are ONE colour of the sub-palette (`LANE_COLOUR`, no NES colour): `lanePalettes` writes it as the dark or the
 * red, and the engine turns a whole lane by swapping the two, in one picture, without redrawing a cell.
 */
export const LANE_COLOUR = 64;
export const LANE_ALPHA = 0.3;
export const TRAP_BAR = Object.freeze({ inset: 2, height: Math.floor(LOOK_PX / 5) });
/**
 * The armed dots' red: the one in the pictures the maintainer approved (2817a95a). Not derived: the NES colour nearest to
 * the page's `laneArmed` (#d04040) is 0x26, a light salmon that reads as pink in single dots on the grey floor.
 */
export const LANE_ARMED_NES = 0x16;
const BAYER_4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
/** The pixels of a cell whose place in the 4 x 4 ordered pattern is under `share`, `[x, y]`. */
function dotPixels(share, px = LOOK_PX) {
    const out = [];
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) if ((BAYER_4[y % 4][x % 4] + 0.5) / 16 < share) out.push([x, y]);
    return out;
}
/** The pixels of a cell that a lane dots. */
export const laneDotPixels = (px = LOOK_PX) => dotPixels(LANE_ALPHA, px);

/**
 * ⛓ THE PULLS (S17, ⚖ the maintainer 2026-12-20 a8132c46 "Dots + mouth", "Dark dots"): the lanes' dots on every cell of a
 * trap's disc, orange (the page's `pullLive`) while the trap can pull and dark, as a silent lane, while it cannot. The page
 * tints a disc at `PULL_ALPHA`, once for each disc a cell lies in, so a cell of n discs has 1 - (1 - PULL_ALPHA)^n of its
 * pixels dotted. The trap's own cell has the page's disc of radius `PULL_MOUTH.radius` and its mouth, in cells. PULL_COLOUR
 * stands for the dots in a look's pixels, as LANE_COLOUR does: a room has pulls or lanes, never both (`checkPulls`).
 */
export const PULL_COLOUR = 65;
export const PULL_ALPHA = 0.25;
export const PULL_MOUTH = Object.freeze({ radius: 0.32, x: 0.3, y: 0.45, width: 0.4, height: 0.1 });
/** The pixels of a cell in `discs` discs that are dotted. */
export const pullDotPixels = (discs, px = LOOK_PX) => dotPixels(1 - (1 - PULL_ALPHA) ** discs, px);

/** `palettes.bytes` with the lanes silent and the pulls inert, and the background half with them armed and live (null: neither). */
function lanePalettes(bytes) {
    if (!bytes.includes(LANE_COLOUR) && !bytes.includes(PULL_COLOUR)) return { bytes, armed: null };
    const as = (lane, pull) => bytes.map((c) => (c === LANE_COLOUR ? lane : c === PULL_COLOUR ? pull : c));
    const dark = quantise([0, 0, 0]);
    return { bytes: as(dark, dark), armed: as(LANE_ARMED_NES, quantise(parseCssColour(COLORS.pullLive, 'pull dots'))).slice(0, BG_PALETTE_BYTES) };
}

/**
 * ⛓ THE BLOCK AND BUTTON SHAPES (S8, ⚖ the maintainer 2026-12-14 31a25dc5 Q-S8-2 "As described"): the maze painter's own
 * (`mazeRoomRender.drawLiveMarkers`) at the look's 16 px, over `COLORS.floor`, every pixel whose centre lies inside:
 *   block       the square inset 0.15, side 0.7, filled in its colour (`block` or `blockStruck`), then stroked with
 *               `lineWidth` 2 in `COLORS.blockEdge`;
 *   button      a ring of radius 0.28 stroked with `lineWidth` 2 in `COLORS.button` (up);
 *   buttonDown  the same disc filled, then stroked (down: pressed now, or latched this visit).
 * A sunk block is no look: the cell keeps its own. No pixel is placed by hand; `chr.test.js` holds these constants
 * equal to the painter's (it records drawLiveMarkers' calls).
 */
export const LIVE_MARKER = Object.freeze({ blockInset: 0.15, blockSide: 0.7, buttonRadius: 0.28, lineWidth: 2 });
export function liveMarkerPixels(shape, px = LOOK_PX) {
    const out = { fill: [], edge: [] };
    const lw = LIVE_MARKER.lineWidth / 2;
    for (let y = 0; y < px; y++) {
        for (let x = 0; x < px; x++) {
            const cx = x + 0.5, cy = y + 0.5;
            if (shape === 'block') {
                const a = px * LIVE_MARKER.blockInset, b = a + px * LIVE_MARKER.blockSide;
                const inOuter = cx >= a - lw && cx <= b + lw && cy >= a - lw && cy <= b + lw;
                const inInner = cx > a + lw && cx < b - lw && cy > a + lw && cy < b - lw;
                if (inOuter && !inInner) out.edge.push([x, y]);
                else if (cx >= a && cx < b && cy >= a && cy < b) out.fill.push([x, y]);
            } else {
                const r = Math.hypot(cx - px / 2, cy - px / 2), R = px * LIVE_MARKER.buttonRadius;
                if (Math.abs(r - R) <= lw) out.edge.push([x, y]);
                else if (shape === 'buttonDown' && r < R) out.fill.push([x, y]);
            }
        }
    }
    return out;
}

/** The Wait entry's square (⚖ the maintainer 2026-12-14 c99a6f27 Q-K: "a grey square"): mid grey. */
export const WAIT_ICON_COLOUR = '#808080';

/**
 * ⛓ THE FACING TICK (S7, ⚖ the maintainer 2026-12-14 4f7f35ae Q-C "Square tick like JS maze"): the maze painter's own
 * tick (`mazeRoomRender.drawMazePlayer`: a square of side 0.16 tile, centred 0.38 tile from the cell's centre on the
 * facing side, in `COLORS.wall`) at the look's 16 px: every pixel whose centre lies inside that square. No pixel is
 * placed by hand; `chr.test.js` holds these constants equal to the painter's (it records drawMazePlayer's fillRect).
 */
export const FACING_TICK = Object.freeze({ offset: 0.38, size: 0.16 });
export const FACING_TICK_DIRS = Object.freeze(['N', 'E', 'S', 'W']);
const TICK_DELTA = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
export function facingTickPixels(dir, px = LOOK_PX) {
    const [dx, dy] = TICK_DELTA[dir];
    const cx = px / 2 + dx * px * FACING_TICK.offset, cy = px / 2 + dy * px * FACING_TICK.offset;
    const h = (px * FACING_TICK.size) / 2;
    const out = [];
    for (let y = 0; y < px; y++) {
        for (let x = 0; x < px; x++) {
            if (x + 0.5 >= cx - h && x + 0.5 < cx + h && y + 0.5 >= cy - h && y + 0.5 < cy + h) out.push([x, y]);
        }
    }
    return out;
}

// ── step 2: pixels ───────────────────────────────────────────────────────

/** The font sheet's glyph for `ch` (cell grid from `make-seedling-font.mjs`: 4×8 cells, 16 columns, from ' '). */
export const FONT_CELL = Object.freeze({ w: 4, h: 8, cols: 16, first: 32, last: 126 });
/** Where a letter sits in a look: its font cell scaled ×2 (8×16), the 3-column ink centred (x 5..10). */
export const LETTER_SCALE = 2;
export const LETTER_X = 5;
export const LETTER_Y = 0;

export function glyphInk(font, ch, where = 'letter') {
    const code = ch.codePointAt(0);
    if (code < FONT_CELL.first || code > FONT_CELL.last) {
        throw new NesArtError(`nesRom chr: ${where} "${ch}" is not in SeedlingFont.png (printable ASCII only)`);
    }
    const i = code - FONT_CELL.first;
    const cx = (i % FONT_CELL.cols) * FONT_CELL.w, cy = Math.floor(i / FONT_CELL.cols) * FONT_CELL.h;
    if (!font || cx + FONT_CELL.w > font.width || cy + FONT_CELL.h > font.height) {
        throw new NesArtError(`nesRom chr: the font sheet (${font?.width}×${font?.height}) has no cell for "${ch}"`);
    }
    const ink = [];
    for (let y = 0; y < FONT_CELL.h; y++) {
        const row = [];
        for (let x = 0; x < FONT_CELL.w; x++) row.push(font.rgba[((cy + y) * font.width + cx + x) * 4 + 3] >= 128);
        ink.push(row);
    }
    return ink;
}

/** A look's 16×16 pixels as NES colour indices (or TRANSPARENT), row-major. */
export function renderLook(recipe, font, flat, tickColour = null, basePixels = null) {
    if (recipe.source === 'pull') {
        // over the pixels of the look beneath: the dots, or the trap (the painter's disc, then its mouth)
        const px = Int16Array.from(basePixels);
        for (const [x, y] of pullDotPixels(recipe.discs)) px[y * LOOK_PX + x] = PULL_COLOUR;
        if (recipe.trap) {
            const body = flatOf(flat, COLORS.pullTrap, recipe.what), mouth = flatOf(flat, COLORS.pullMouth, recipe.what), M = PULL_MOUTH;
            for (let y = 0; y < LOOK_PX; y++) {
                for (let x = 0; x < LOOK_PX; x++) {
                    const u = (x + 0.5) / LOOK_PX, v = (y + 0.5) / LOOK_PX;
                    if (Math.hypot(u - 0.5, v - 0.5) <= M.radius) px[y * LOOK_PX + x] = body;
                    if (u >= M.x && u < M.x + M.width && v >= M.y && v < M.y + M.height) px[y * LOOK_PX + x] = mouth;
                }
            }
        }
        return px;
    }
    if (recipe.source === 'lane') {
        // over the pixels of the look beneath: the dots, then the trap's bar
        const px = Int16Array.from(basePixels);
        for (const [x, y] of laneDotPixels()) px[y * LOOK_PX + x] = LANE_COLOUR;
        if (recipe.trap) {
            const c = flatOf(flat, COLORS.button, recipe.what);
            for (let y = 0; y < TRAP_BAR.height; y++) for (let x = TRAP_BAR.inset; x < LOOK_PX - TRAP_BAR.inset; x++) px[y * LOOK_PX + x] = c;
        }
        return px;
    }
    const px = renderLookBase(recipe, font, flat);
    if (recipe.tick) {
        // the painter's tick is COLORS.wall: here the wall look's own NES colour (the backdrop), so art walls agree too
        if (tickColour === null) throw new NesArtError(`nesRom chr: ${recipe.what}: no wall colour for the facing tick`);
        for (const [x, y] of facingTickPixels(recipe.tick)) px[y * LOOK_PX + x] = tickColour;
    }
    return px;
}

function renderLookBase(recipe, font, flat) {
    const px = new Int16Array(LOOK_PX * LOOK_PX);
    if (recipe.source === 'shape') {
        px.fill(flatOf(flat, COLORS.floor, recipe.what));
        const c = flatOf(flat, recipe.colour, recipe.what);
        const edge = recipe.shape === 'block' ? flatOf(flat, COLORS.blockEdge, recipe.what) : c;
        const { fill, edge: ring } = liveMarkerPixels(recipe.shape);
        for (const [x, y] of fill) px[y * LOOK_PX + x] = c;
        for (const [x, y] of ring) px[y * LOOK_PX + x] = edge;
        return px;
    }
    if (recipe.source === 'mark') {
        const c = flatOf(flat, recipe.colour, recipe.what);
        return px.fill(TRANSPARENT).map((v, i) => (OTHER_PLAYERS_ITEM_MARK[Math.floor(i / LOOK_PX)][i % LOOK_PX] === '#' ? c : v));
    }
    if (recipe.source === 'glyph') {
        // a font glyph alone (the menu marker): its ink in the colour, at LETTER_SCALE, right-aligned, the rest clear
        px.fill(TRANSPARENT);
        const c = flatOf(flat, recipe.colour, recipe.what);
        const ink = glyphInk(font, recipe.letter, recipe.what);
        const x0 = LOOK_PX - FONT_CELL.w * LETTER_SCALE, y0 = (LOOK_PX - FONT_CELL.h * LETTER_SCALE) >> 1;
        for (let gy = 0; gy < FONT_CELL.h; gy++) for (let gx = 0; gx < FONT_CELL.w; gx++) {
            if (!ink[gy][gx]) continue;
            for (let dy = 0; dy < LETTER_SCALE; dy++) for (let dx = 0; dx < LETTER_SCALE; dx++) px[(y0 + gy * LETTER_SCALE + dy) * LOOK_PX + x0 + gx * LETTER_SCALE + dx] = c;
        }
        return px;
    }
    if (recipe.source === 'art') {
        const { width, height, rgba } = recipe.frame;
        for (let y = 0; y < LOOK_PX; y++) {
            for (let x = 0; x < LOOK_PX; x++) {
                const sx = Math.floor(((x + 0.5) * width) / LOOK_PX), sy = Math.floor(((y + 0.5) * height) / LOOK_PX);
                const o = (sy * width + sx) * 4;
                px[y * LOOK_PX + x] = rgba[o + 3] < 128 ? TRANSPARENT : quantise([rgba[o], rgba[o + 1], rgba[o + 2]]);
            }
        }
        return px;
    }
    px.fill(recipe.hashed ? quantise(parseCssColour(recipe.colour, recipe.what)) : flatOf(flat, recipe.colour, recipe.what));
    if (recipe.letter) {
        const ink = glyphInk(font, recipe.letter, recipe.what);
        // the letter is CUT OUT of the square (colour 0 of the metatile): on the background that is the
        // backdrop, the wall's black, as the maze's black label; on a sprite it shows what lies under it
        const inkColour = TRANSPARENT;
        for (let gy = 0; gy < FONT_CELL.h; gy++) {
            for (let gx = 0; gx < FONT_CELL.w; gx++) {
                if (!ink[gy][gx]) continue;
                for (let dy = 0; dy < LETTER_SCALE; dy++) {
                    for (let dx = 0; dx < LETTER_SCALE; dx++) {
                        const x = LETTER_X + gx * LETTER_SCALE + dx, y = LETTER_Y + gy * LETTER_SCALE + dy;
                        if (x < LOOK_PX && y < LOOK_PX) px[y * LOOK_PX + x] = inkColour;
                    }
                }
            }
        }
    }
    return px;
}

// ── step 4: palettes ─────────────────────────────────────────────────────

const lookName = (l) => `#${l.id} ${l.what}`;
const hexNes = (i) => `0x${i.toString(16).padStart(2, '0')}`;

/** The most frequent colour of `pixels` (ties: lower index), ignoring TRANSPARENT; null when none. */
function dominant(pixels) {
    const n = new Map();
    for (const c of pixels) if (c !== TRANSPARENT) n.set(c, (n.get(c) ?? 0) + 1);
    let best = null, bestN = -1;
    for (const [c, k] of [...n].sort((a, b) => a[0] - b[0])) if (k > bestN) { best = c; bestN = k; }
    return best;
}

/**
 * Greedy first-fit-decreasing over colour sets: looks with more colours first (ties: look id); each goes to
 * the open sub-palette that already holds most of its colours and still has room, else opens a new one.
 * Returns `{ palettes: number[][], of: Map<lookId, sub> }` or throws a NesArtError quoting the numbers.
 */
function packSets(layer, entries) {
    const order = [...entries].sort((a, b) => b.set.length - a.set.length || a.look.id - b.look.id);
    const palettes = [];
    const of = new Map();
    const misfits = [];
    for (const e of order) {
        let best = -1, bestOverlap = -1;
        palettes.forEach((p, i) => {
            const union = new Set([...p, ...e.set]);
            if (union.size > SUB_PALETTE_COLOURS) return;
            const overlap = e.set.filter((c) => p.includes(c)).length;
            if (overlap > bestOverlap) { best = i; bestOverlap = overlap; }
        });
        if (best < 0 && palettes.length < MAX_SUB_PALETTES && e.set.length <= SUB_PALETTE_COLOURS) { palettes.push([]); best = palettes.length - 1; }
        if (best < 0) { misfits.push(e); continue; }
        for (const c of e.set) if (!palettes[best].includes(c)) palettes[best].push(c);
        of.set(e.look.id, best);
    }
    const distinct = new Set(entries.flatMap((e) => e.set));
    if (misfits.length) {
        const slots = MAX_SUB_PALETTES * SUB_PALETTE_COLOURS;
        const lines = misfits.map((e) => `${lookName(e.look)} {${e.set.map(hexNes).join(', ')}}`);
        throw new NesArtError(
            `nesRom chr: the ${layer} looks do not fit the NES palettes: ${entries.length} looks need `
            + `${distinct.size} distinct colours (${layer === 'sprite' ? 'colour 0 of a sprite is see-through' : 'besides the backdrop'}); ${MAX_SUB_PALETTES} sub-palettes × `
            + `${SUB_PALETTE_COLOURS} = ${slots} slots, and every look's colours must share one sub-palette. `
            + `Did not fit (${misfits.length}): ${lines.join('; ')}`,
            { layer, looks: entries.length, colours: distinct.size, slots, misfits: misfits.map((e) => ({ look: e.look.id, what: e.look.what, colours: e.set })) },
        );
    }
    for (const p of palettes) p.sort((a, b) => a - b);
    return { palettes, of };
}

/**
 * @param looks [{id, layer, what, pixels}]
 * @returns {{ backdrop, bg: number[][], sprite: number[][], subOf: Map<lookId, 0..3>, bytes: Uint8Array(32) }}
 * The backdrop is the wall look's most frequent colour (`fixed.wall`): the screen outside the room is the
 * backdrop, so the room sits in its own wall colour, and a flat wall costs no slot.
 */
export function allocatePalettes(looks, wallLookId) {
    const wall = looks.find((l) => l.id === wallLookId);
    const backdrop = dominant(wall?.pixels ?? []);
    if (backdrop === null) throw new NesArtError('nesRom chr: the wall look has no opaque pixel to give the backdrop');
    const setOf = (l, dropBackdrop) => [...new Set([...l.pixels].filter((c) => c !== TRANSPARENT && !(dropBackdrop && c === backdrop)))]
        .sort((a, b) => a - b);
    const bg = packSets('background', looks.filter((l) => l.layer === 'bg').map((look) => ({ look, set: setOf(look, true) })));
    // a sprite's colour 0 is see-through, so every colour it shows takes a slot, the backdrop's included
    const sp = packSets('sprite', looks.filter((l) => l.layer === 'sprite').map((look) => ({ look, set: setOf(look, false) })));
    const subOf = new Map([...bg.of, ...sp.of]);
    const bytes = new Uint8Array(PALETTE_BYTES);
    const fill = (palettes, at) => {
        for (let s = 0; s < MAX_SUB_PALETTES; s++) {
            bytes[at + s * 4] = backdrop;
            for (let k = 0; k < SUB_PALETTE_COLOURS; k++) bytes[at + s * 4 + 1 + k] = palettes[s]?.[k] ?? backdrop;
        }
    };
    fill(bg.palettes, 0);
    fill(sp.palettes, 16);
    return { backdrop, bg: bg.palettes, sprite: sp.palettes, subOf, bytes };
}

// ── step 5: CHR + metatiles ──────────────────────────────────────────────

/** The 2bpp NES tile (16 bytes: plane 0 rows then plane 1 rows; bit 7 = leftmost) of an 8×8 block of 0..3. */
export function tileBytes(idx8x8) {
    const out = new Uint8Array(CHR_TILE_BYTES);
    for (let y = 0; y < 8; y++) {
        let lo = 0, hi = 0;
        for (let x = 0; x < 8; x++) {
            const v = idx8x8[y * 8 + x];
            lo |= (v & 1) << (7 - x);
            hi |= ((v >> 1) & 1) << (7 - x);
        }
        out[y] = lo;
        out[8 + y] = hi;
    }
    return out;
}

const newTiles = () => { const blank = new Uint8Array(CHR_TILE_BYTES); return { tiles: [blank], tileIndex: new Map([[blank.join(','), 0]]) }; };

/**
 * @returns {{ chr: Uint8Array (tiles × 16), tileCount, metatiles: Uint8Array (looks × 5) }}
 * Tile 0 is the blank tile (every pixel colour 0); the engine fills the screen with it.
 */
export function writeChr(looks, pal, { tiles, tileIndex } = newTiles()) {
    const metatiles = new Uint8Array(looks.length * METATILE_ENTRY_BYTES);
    looks.forEach((look, i) => {
        if (!pal.subOf.has(look.id)) return; // v8: not in this art set: never drawn with it
        const sub = pal.subOf.get(look.id);
        const palette = look.layer === 'bg' ? pal.bg[sub] ?? [] : pal.sprite[sub] ?? [];
        const idxOf = (c) => {
            if (c === TRANSPARENT) return 0;
            if (look.layer === 'bg' && c === pal.backdrop) return 0;
            const k = palette.indexOf(c);
            if (k < 0) throw new NesArtError(`nesRom chr: ${lookName(look)}: colour ${hexNes(c)} is not in its sub-palette ${sub}`);
            return k + 1;
        };
        [[0, 0], [8, 0], [0, 8], [8, 8]].forEach(([ox, oy], q) => {
            const block = new Uint8Array(64);
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) block[y * 8 + x] = idxOf(look.pixels[(oy + y) * LOOK_PX + ox + x]);
            const bytes = tileBytes(block);
            const k = bytes.join(',');
            let t = tileIndex.get(k);
            if (t === undefined) {
                t = tiles.length;
                if (t >= MAX_TILES) throw new NesArtError(`nesRom chr: the looks need more than ${MAX_TILES} distinct 8×8 tiles (one pattern table)`);
                tiles.push(bytes);
                tileIndex.set(k, t);
            }
            metatiles[i * METATILE_ENTRY_BYTES + q] = t;
        });
        metatiles[i * METATILE_ENTRY_BYTES + 4] = sub;
    });
    const chr = new Uint8Array(tiles.length * CHR_TILE_BYTES);
    tiles.forEach((t, i) => chr.set(t, i * CHR_TILE_BYTES));
    return { chr, tileCount: tiles.length, metatiles };
}

// ── the sprite budget ────────────────────────────────────────────────────

/** NES hardware: 64 sprites, 8 on one scanline. A look is 2×2 sprites, so 2 per line and 4 in all. */
export const MAX_SPRITES = 64;
export const MAX_SPRITES_PER_LINE = 8;

/**
 * The engine draws the player and every unchecked location of the room as sprites. Refuses, with the
 * numbers, a room where some cell row holds more locations than fit on a line beside the player
 * ((8 − 2) / 2 = 3), or more than fit in OAM beside the player ((64 − 4) / 4 = 15).
 * @param cells `Map<room, [{x, y}]>`: the cells of the room's located looks
 */
export function checkSpriteBudget(cells) {
    const perLine = (MAX_SPRITES_PER_LINE - 2) / 2, perRoom = (MAX_SPRITES - 4) / 4;
    const bad = [];
    for (const [room, list] of cells) {
        if (list.length > perRoom) bad.push(`${room}: ${list.length} location sprites (at most ${perRoom} beside the player: ${MAX_SPRITES} sprites, 4 per look)`);
        const rows = new Map();
        for (const c of list) rows.set(c.y, (rows.get(c.y) ?? 0) + 1);
        for (const [y, n] of [...rows].sort((a, b) => a[0] - b[0])) {
            if (n > perLine) bad.push(`${room} row ${y}: ${n} location sprites on one line (at most ${perLine} beside the player: ${MAX_SPRITES_PER_LINE} per scanline, 2 per look)`);
        }
    }
    if (bad.length) throw new NesArtError(`nesRom chr: the NES cannot show every location sprite: ${bad.join('; ')}`, { bad });
}

// ── the room height limit (S3d) and the pause menu (S6) ────────────────

/**
 * The tallest room the NES plays, in cells (features.js `ROOM_LIMIT`, S10; it refuses a bigger room as `room_size`
 * first). One screen until S10 (14, ⚖ the maintainer 2026-12-14 181d7db6 Q3), 11 until S7.
 */
export const ROOM_MAX_HEIGHT = ROOM_LIMIT.side;

/** Refuses, by name, a room taller than ROOM_MAX_HEIGHT. @param rooms `Map<room, {height}>` */
export function checkRoomHeight(rooms) {
    const bad = [...rooms].filter(([, w]) => w.height > ROOM_MAX_HEIGHT).map(([name, w]) => `${name}: ${w.height} cells tall`);
    if (bad.length) throw new NesArtError(`nesRom chr: a room is too tall for the NES (at most ${ROOM_MAX_HEIGHT} cells tall): ${bad.join('; ')}`, { bad });
}

/**
 * Engine 0.6.0's pause menu (engine.layout.json `menu`: rows × per_row slots) shows one look per held item id. A
 * world with more item ids that have a look than the menu has slots is refused by name (the menu would drop
 * kinds). romMenu.test.js holds MENU_SLOTS equal to the release's layout.
 */
export const MENU_SLOTS = 6 * 7;
export const MENU_ROWS = 6;
export const MENU_PER_ROW = 7;

/**
 * @param itemLook `Uint8Array` by item id (lookRecipes) @param names `Map<id, name>` or null
 * @param actionCount S7: the world's item actions (0 = none). With actions the menu is grouped (⚖ the maintainer
 *   2026-12-14 bdd7c58b, c99a6f27): ceil(actions / 7) rows of actions, a row for Wait, then the other held items
 *   from a fresh row. Checked as if every item with a look could be among the others (an action that is not usable
 *   in a room shows its item there); no menu scrolling (Q-I): a world that does not fit is refused by name.
 */
export function checkMenuCapacity(itemLook, names = null, actionCount = 0) {
    const ids = [];
    for (let id = 1; id < itemLook.length; id++) if (itemLook[id]) ids.push(id);
    if (actionCount > 0) {
        const rows = Math.ceil(actionCount / MENU_PER_ROW) + 1 + Math.ceil(ids.length / MENU_PER_ROW);
        if (rows > MENU_ROWS) {
            throw new NesArtError(`nesRom chr: the pause menu cannot show this world's actions and items: ${actionCount} actions `
                + `(${Math.ceil(actionCount / MENU_PER_ROW)} rows) + Wait (1 row) + ${ids.length} items with a look `
                + `(${Math.ceil(ids.length / MENU_PER_ROW)} rows) = ${rows} rows, the menu has ${MENU_ROWS}`, { rows, menuRows: MENU_ROWS });
        }
        return;
    }
    if (ids.length > MENU_SLOTS) {
        const over = ids.slice(MENU_SLOTS).map((id) => names?.get(id) ?? `item ${id}`);
        throw new NesArtError(`nesRom chr: the pause menu cannot show every item kind: ${ids.length} items have a look, `
            + `the menu has ${MENU_SLOTS} slots. Would not show (${over.length}): ${over.join(', ')}`, { items: ids.length, slots: MENU_SLOTS });
    }
}

// ── all together ─────────────────────────────────────────────────────────

/**
 * v8, THE ART SETS: the looks each room can show, and those of the pause menu, packed first-fit (most looks first) into as
 * few sets of 4 + 4 sub-palettes as hold them. The engine takes a room's set when it draws it, and the menu's when it opens.
 * @returns {{ sets: [{ ids: Set<lookId>, palettes }], setOf: Map<room, index>, menuSet: number }}
 */
export function artSets(r, input, built) {
    const carrierOf = (n) => input.carrier?.get(n) ?? n;
    const every = [...Object.values(r.fixed), ...r.facingLook];
    const need = new Map([...input.rooms.keys()].map((n) => [n, new Set(every)]));
    for (const m of [r.gateLook, r.laneLook, r.pullLook]) for (const [k, id] of m) need.get(k.slice(0, k.indexOf('|'))).add(id);
    for (const [n, w] of input.rooms) {
        for (const kind of w.blocks?.values() ?? []) need.get(n).add((w.blockLib ? blockLook(w, kind) : 'walk') === 'walk' ? r.blockLooks.walk : r.blockLooks.struck);
        if (w.buttons?.size) for (const k of ['up', 'down']) need.get(n).add(r.blockLooks[k]);
    }
    for (const c of built.locationCells.values()) need.get(carrierOf(c.room)).add(r.locationLook[c.id]);
    const MENU = Symbol('menu');
    need.set(MENU, new Set([r.fixed.wall, ...r.itemLook, r.waitLook, r.markerLook]));
    for (const ids of need.values()) ids.delete(0);
    const palettesOf = (ids) => allocatePalettes(r.looks.filter((l) => ids.has(l.id)), r.fixed.wall);
    try { // one set for everything, as before v8, whenever it holds
        const ids = new Set(r.looks.map((l) => l.id));
        return { sets: [{ ids, palettes: palettesOf(ids) }], setOf: new Map([...input.rooms.keys()].map((n) => [n, 0])), menuSet: 0 };
    } catch (e) { if (!(e instanceof NesArtError)) throw e; }
    const sets = [], setOf = new Map();
    for (const [who, ids] of [...need].sort((a, b) => b[1].size - a[1].size)) {
        const at = sets.findIndex((s) => {
            const all = new Set([...s.ids, ...ids]);
            if (all.size === s.ids.size) return true;
            try { s.palettes = palettesOf(all); } catch (e) { if (e instanceof NesArtError) return false; throw e; }
            s.ids = all;
            return true;
        });
        if (at < 0) {
            try { sets.push({ ids, palettes: palettesOf(ids) }); } catch (e) { // one room alone does not fit: say which
                if (!(e instanceof NesArtError)) throw e;
                const where = who === MENU ? 'the pause menu' : `room ${who}`;
                throw new NesArtError(e.message.replace('nesRom chr: ', `${where}: `), { ...e.details, room: who === MENU ? null : who });
            }
        }
        setOf.set(who, at < 0 ? sets.length - 1 : at);
    }
    const menuSet = setOf.get(MENU);
    setOf.delete(MENU);
    return { sets, setOf, menuSet };
}

/**
 * The art of a read world: `{ looks, fixed, gateLook, itemLook, locationLook, palettes, chr, tileCount, metatiles, report }`.
 * `sources` = `{ font: {width, height, rgba}, frames }` (`scripts/nesrom/nesArt.mjs`).
 */
export function buildArt(input, built, sources) {
    if (!sources?.font?.rgba) throw new NesArtError('nesRom chr: no font: pass sources.font, SeedlingFont.png decoded ({width, height, rgba})');
    const r = lookRecipes(input, built, sources.frames ?? null);
    const located = new Map();
    for (const cell of built.locationCells.values()) {
        if (!r.locationLook[cell.id]) continue;
        if (!located.has(cell.room)) located.set(cell.room, []);
        located.get(cell.room).push({ x: cell.x, y: cell.y });
    }
    checkSpriteBudget(located);
    checkRoomHeight(input.rooms);
    const actionCount = new Set([...input.rooms.values()].flatMap((w) => (hasItemActions(w) ? Object.keys(w.actionLib) : []))).size;
    checkMenuCapacity(r.itemLook, new Map(built.manifest.items.map((it) => [it.id, it.name])), actionCount);
    if (r.looks.length > 255) throw new NesArtError(`nesRom chr: ${r.looks.length} looks, over 255 (a look id is one byte)`);
    const shapeColours = r.looks.some((l) => l.source === 'shape') ? [COLORS.floor, COLORS.blockEdge] : [];
    const flat = flatColourMap([...r.looks.filter((l) => (l.source === 'colour' || l.source === 'glyph' || l.source === 'shape' || l.source === 'mark') && !l.hashed).map((l) => l.colour), ...shapeColours,
        ...(r.looks.some((l) => l.trap && l.source === 'lane') ? [COLORS.button] : []),
        ...(r.looks.some((l) => l.trap && l.source === 'pull') ? [COLORS.pullTrap, COLORS.pullMouth] : [])]);
    for (const look of r.looks) {
        if (!look.tick) look.pixels = renderLook(look, sources.font, flat, null, look.base ? r.looks[r.fixed[look.base] - 1].pixels : null);
    }
    const wallColour = dominant(r.looks[r.fixed.wall - 1].pixels);
    for (const look of r.looks) if (look.tick) look.pixels = renderLook(look, sources.font, flat, wallColour);
    const { sets, setOf, menuSet } = artSets(r, input, built);
    const shared = newTiles();
    let chr, tileCount;
    for (const s of sets) {
        Object.assign(s.palettes, lanePalettes(s.palettes.bytes)); // S15
        ({ chr, tileCount, metatiles: s.metatiles } = writeChr(r.looks, s.palettes, shared));
    }
    const { palettes, metatiles } = sets[0];
    const report = r.looks.map((l) => ({
        id: l.id, what: l.what, layer: l.layer, source: l.source,
        ...(l.source === 'art' ? { art_key: l.artKey } : { colour: l.colour, letter: l.letter, ...(l.hashed ? { hashed: true } : {}) }),
        nes_colours: [...new Set(l.pixels)].filter((c) => c !== TRANSPARENT).sort((a, b) => a - b),
        sub_palette: (sets.find((s) => s.ids.has(l.id)) ?? sets[0]).palettes.subOf.get(l.id) ?? 0, uses: l.uses.length,
    }));
    return { ...r, flat, sets, setOf, menuSet, palettes, chr, tileCount, metatiles, report };
}
