/**
 * mazeRoom/mazeOffGridDisplay — **WHERE THE GAME DRAWS WHAT SITS OFF THE 16 px GRID** (slice tile-offgrid-display,
 * ⚖ the maintainer 2026-12-09 "Draw the 28 at true spots": *"Small, display only: draw those 28 where the game does; movement
 * and rules unchanged."*).
 *
 * A few Seedling doors, landings and pickups sit half a tile off the 16 px grid. The maze lays each on its FLOOR cell
 * (`floor(px / 16)`), and that cell is what play and the rules use; this module only says where the GAME's picture
 * of it is, so the Seedling-art view can draw it there.
 *
 * ── FROM DATA ALREADY SHIPPED ───────────────────────────────────────────────
 * Everything is read off the level records of the atlas map the Seedling skin already loads
 * (`flashPanel/atlases/seedling-map.json`, patched like the bake: `seedlingLevelBake.levelRecordFor`). Nothing is
 * added to a payload or preset, and no level number or position is written here.
 *   · a DOOR is an entity that carries `playerx` (the landing it sends the player to); its own `x, y` is where it is;
 *   · a LANDING is a door's `playerx, playery` in the level its `to` names (the Player's ctor arguments, centred +8);
 *   · an ITEM's spot is its census entity (`mazeSeedlingSprites.seedlingCensus`), already drawn there.
 *
 * ── WHAT IT TOUCHES ─────────────────────────────────────────────────────────
 * Display only, and only the Seedling-art mode. The marker mode and the Lab view stay a cell diagram whose markers point
 * at the trigger cells (⚖ design-15, 2026-12-10). It is outside the derivation engine's import closure
 * (`seedlingDerivedRuleTable.js` `--print-engine-closure`): never import it from `mazeRoomEngine.js` or the closure.
 *
 * Pure; pinned in node by `mazeOffGridDisplay.test.js`.
 */
import { patchedMapDocument } from '../seedlingDemo/seedlingSetPatches.js';

/** The game's tile, in level pixels. */
export const GAME_TILE = 16;

const mod = (v) => ((Number(v) % GAME_TILE) + GAME_TILE) % GAME_TILE;
/** True when a pixel position is not on the 16 px grid. */
export const isOffGrid = (x, y) => mod(x) !== 0 || mod(y) !== 0;
/** The floor cell `"x,y"` of a pixel position (the cell the maze lays it on). */
export const floorCell = (x, y) => `${Math.floor(Number(x) / GAME_TILE)},${Math.floor(Number(y) / GAME_TILE)}`;

const isDoor = (e) => e?.attrs?.playerx !== undefined && e?.attrs?.playery !== undefined;

/**
 * The OFF-GRID doors of one level record: `Map(floorCell → {x, y, w, h, id})`, the box in level pixels where the game
 * has the door. On-grid doors are not in it (their cell IS their spot).
 */
export function offGridDoorBoxes(record) {
    const out = new Map();
    for (const e of record?.entities ?? []) {
        if (!isDoor(e) || !isOffGrid(e.x, e.y)) continue;
        const x = Number(e.x);
        const y = Number(e.y);
        out.set(floorCell(x, y), Object.freeze({ x, y, w: GAME_TILE, h: GAME_TILE, id: `${e.type}@${e.x},${e.y}` }));
    }
    return out;
}

const landingIndexes = new WeakMap();
/**
 * Every OFF-GRID landing in the map: `Map("<level>|<floorCell>" → {x, y, from})`, `x, y` the game's landing (the
 * Player's ctor arguments) and `from` the door that sends the player there (`L<level> <type>@x,y`). Throws by name
 * when one landing tile has two different off-grid spots (it would need the source door to choose; the committed map
 * has none: `mazeOffGridDisplay.test.js` holds that).
 */
export function offGridLandings(mapDoc) {
    if (landingIndexes.has(mapDoc)) return landingIndexes.get(mapDoc);
    const out = new Map();
    for (const r of patchedMapDocument(mapDoc).levels ?? []) {
        for (const e of r.entities ?? []) {
            if (!isDoor(e)) continue;
            const { playerx, playery, to } = e.attrs;
            if (!isOffGrid(playerx, playery)) continue;
            const key = `${Number(to)}|${floorCell(playerx, playery)}`;
            const spot = Object.freeze({ x: Number(playerx), y: Number(playery), from: `L${r.level} ${e.type}@${e.x},${e.y}` });
            const had = out.get(key);
            if (had && (had.x !== spot.x || had.y !== spot.y)) {
                throw new Error(`mazeOffGridDisplay: landing tile ${key} has two spots, (${had.x},${had.y}) from ${had.from} `
                    + `and (${spot.x},${spot.y}) from ${spot.from}`);
            }
            if (!had) out.set(key, spot);
        }
    }
    landingIndexes.set(mapDoc, out);
    return out;
}

/**
 * Where the game draws the player who has just landed on `tile` of `level`: the sprite's CENTRE in level pixels
 * (`playerx + 8, playery + 8`, the +8 every maze player sprite is centred by), or null when that landing is on the
 * grid (the cell centre is already the game's spot) or no door lands there.
 */
export function landingDrawAt(mapDoc, level, tile) {
    if (!mapDoc || !Number.isInteger(level) || !tile) return null;
    const spot = offGridLandings(mapDoc).get(`${level}|${tile.x},${tile.y}`);
    return spot ? { x: spot.x + GAME_TILE / 2, y: spot.y + GAME_TILE / 2 } : null;
}

/**
 * THE LANDING DRAW, one render's decision (the panel's `_withSeedlingSprites`): `landing` is `{state, cell}`, kept by
 * the panel from the arrival (`by: 'arrival_tile'`) or null. It lasts while the player is still in THAT state object
 * and on THAT cell: a move (a new state, or the visualizer moving the player in place), Reset Player (a fresh state)
 * ends it, and an ended landing never comes back that visit. Returns `{landing, drawAt}`: the landing to keep (null
 * once ended) and the sprite's centre in level pixels (null = the cell centre, as always).
 */
export function landingPlayerDraw(landing, state, mapDoc, level) {
    const pos = state?.player_pos;
    if (!landing || landing.state !== state || !pos || pos.x !== landing.cell.x || pos.y !== landing.cell.y) {
        return { landing: null, drawAt: null };
    }
    return { landing, drawAt: landingDrawAt(mapDoc, level, landing.cell) };
}
