/**
 * flashPanel/seedlingCompositeMap — **A SEEDLING REGION'S OWN CELL ON THE COMPOSITE MAP** (region-map step 1, D2–D3).
 *
 * ⚖ (user, 2026-09-04) *"each substrate declares whether it supports map rendering, and has a way to call the
 * renderer. I don't want to hardcode support for map rendering for specific substrates."* — so this is DECLARED as
 * `compositeMap.drawRegion` by both Seedling entries (`flashSeedlingLibrary.js`, `flashSeedlingGenLibrary.js`), the
 * way `mazeRoom/mazeCompositeMap.js` is declared by `mazeRoomLibrary.js`. The shared renderer names no substrate.
 * ⚖ (user, 2026-11-14) the visible side effect — Seedling art replacing the generic boxes on the APWorld Editor's Map
 * tab and the Procgen Pipeline's map — was agreed, with the old view kept behind a "Substrate art" switch
 * (`compositeMap.artwork: true` below; the renderer's `substrateArt` option).
 *
 * ── WHAT A CELL SHOWS ────────────────────────────────────────────────
 * The region's LEVEL, baked by the JS Seedling renderer (`seedlingDemo/seedlingLevelBake.js`: tiles, scenery, the
 * shown teleporters and the stairs at tick 0), scaled to fit the cell (`regionSize × tilePx`) with its aspect ratio
 * kept and centred, then the exit squares on top (the renderer draws the exit LINES). The level comes from ONE
 * resolver over the sidecar payload, with two sources and no preset or region name read anywhere:
 *   1. an ATLAS region — `playable_payload.level` indexes the slot's map document (`region_atlas[p].map_document`,
 *      `mapDocumentPath`; the atlases default when none is named), patched (`patchedMapDocument`);
 *   2. a GENERATED region (`flash_seedling_gen`) — `playable_payload.record` is the level, embedded.
 * ⛓ A SUB-REGION cell (`atlas_sub_region`) draws its WHOLE level with every tile OUTSIDE the sub-region dimmed
 * (`seedling-subregion-partition.json`): the cell is recognisably its level, and seven cells of one level do not
 * read as seven copies of the same room. One bake per level serves all of its sub-regions.
 *
 * ── ⚠ `drawRegion` IS SYNCHRONOUS; THE ART IS NOT ────────────────────
 * The painter draws a CACHED bake. On a miss it draws the generic box (`drawGenericRegion`, exactly the old cell),
 * queues the bake, and — when the bake lands — calls the host's `geom.requestRedraw` (the renderer passes its
 * `onCellArtReady` option through). Bakes run LAZILY (only cells that were drawn), at most `concurrency` at once,
 * each in its own macrotask; the redraw calls are COALESCED to one per host callback per animation frame. With no
 * callback nothing breaks: the cell stays generic until the host redraws for its own reasons. A bake that fails is
 * kept as failed (generic box, the reason in `stats()`), never retried in a loop.
 *
 * ⛔ **NODE-IMPORTABLE**: nothing here touches a DOM at module load (the capability-matrix generator imports both
 * declaring libraries headless); canvases come from `newCanvas`, made at bake time only.
 */
import {
    COLORS, TILE_PX, drawGenericRegion, resolveExitTilePositions,
} from '../procgenCore/compositeMapRenderer.js';
import { mapDocumentPath } from './mapDocumentPath.js';
import {
    SEEDLING_BACKGROUND, bakeLevel, levelRecordFor, levelWorldFor, loadSeedlingArt, recordWorldOf,
} from '../seedlingDemo/seedlingLevelBake.js';
import { TILE } from '../seedlingDemo/seedlingSkinRenderer.js';
import { dirOfExit } from '../seedlingDemo/seedlingDoorDirection.js';
import { seedlingExitLayoutKind, seedlingExitWord, seedlingEdgeTransitionOf as edgeTransitionOf, EDGE_ARRIVAL_TILES } from './seedlingExitKind.js';
import { SUB_REGION_PARTITION } from './seedlingSubRegions.js';
import { ROUTES_UPDATED_EVENT, solveRoutes } from './seedlingSolveRoutes.js';

/** The dim laid over a sub-region cell's tiles that belong to the rest of its level. */
export const OUTSIDE_SUB_REGION_DIM = 'rgba(0, 0, 0, 0.62)';
/** Baked pixels per level tile: enough for the cell, never more than the art's own 16. */
export const MAX_BAKE_PX = TILE;

/* ══════════════════════════════════════════════════════════════════════
 * D2 — THE LEVEL A REGION SHOWS (pure)
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓ **THE ONE RESOLVER, PURE.** Which level a Seedling region's payload shows, before anything is loaded:
 *   · `{kind: 'record', record, levelIndex}` — a generated room's embedded record;
 *   · `{kind: 'atlas', levelIndex, mapPath, atlasRef, atlasRegion, subRegion}` — an atlas level, `mapPath` the
 *     slot's map document (`source = {rules, playerId}`; no source → the atlases default);
 *   · null — a payload naming neither (the cell stays generic).
 * ⛔ Reads the PAYLOAD only: never a preset name, never a region name.
 */
export function seedlingLevelSourceOf(payload, source = null) {
    if (!payload || typeof payload !== 'object') return null;
    const rec = payload.record;
    if (rec && typeof rec === 'object' && Number.isInteger(rec.width) && Number.isInteger(rec.height)) {
        return { kind: 'record', record: rec, levelIndex: Number.isInteger(payload.level) ? payload.level : 0 };
    }
    if (!Number.isInteger(payload.level)) return null;
    const { path } = source?.rules ? mapDocumentPath(source.rules, source.playerId ?? null) : mapDocumentPath(null);
    return {
        kind: 'atlas',
        levelIndex: payload.level,
        mapPath: path,
        atlasRef: typeof payload.atlas_ref === 'string' ? payload.atlas_ref : null,
        atlasRegion: typeof payload.atlas_region === 'string' ? payload.atlas_region : null,
        subRegion: typeof payload.atlas_sub_region === 'string' ? payload.atlas_sub_region : null,
    };
}

/**
 * `{record, levelIndex, mapDoc?}` for a source, once its map document is in hand (an atlas source needs `mapDoc`;
 * a record source does not). Throws by name for an atlas level the map lacks.
 */
export function resolveSeedlingLevel(levelSource, mapDoc = null) {
    if (!levelSource) return null;
    if (levelSource.kind === 'record') return { record: levelSource.record, levelIndex: levelSource.levelIndex };
    if (!mapDoc) throw new Error('seedlingCompositeMap: an atlas level needs its map document');
    const { record, size } = levelRecordFor(mapDoc, levelSource.levelIndex);
    if (!record) {
        throw new Error(`seedlingCompositeMap: the map document has no level ${levelSource.levelIndex} (it has ${size})`);
    }
    return { record, levelIndex: levelSource.levelIndex, mapDoc };
}

/**
 * ⛓ The tiles of a sub-region, as a predicate `(x, y) → boolean` in LEVEL tiles, or null when the partition has no
 * row for it (the cell then draws its whole level undimmed). Keyed by the payload's atlas id, atlas region and
 * sub-region — data, not names of presets.
 */
export function subRegionTiles(levelSource, partition = SUB_REGION_PARTITION) {
    if (levelSource?.kind !== 'atlas' || !levelSource.subRegion) return null;
    const region = partition?.atlases?.[levelSource.atlasRef]?.regions?.[levelSource.atlasRegion];
    const idx = region?.sub_regions?.indexOf(levelSource.subRegion) ?? -1;
    if (idx < 0 || !Array.isArray(region.rows)) return null;
    const ch = partition.alphabet[idx];
    const [ox, oy] = region.origin ?? [0, 0];
    return (x, y) => region.rows[y - oy]?.[x - ox] === ch;
}

/* ══════════════════════════════════════════════════════════════════════
 * HOOKS FOR STEPS 2–3 (pure)
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ `compositeMap.displayRegionOf(regionName, sidecar)` — the LEVEL a region belongs to, the key a whole-level view
 * groups by: an atlas payload's `atlas_region` (`level_7__r0c3` → `level_7`, read off the payload, not the name), a
 * generated room's own region name. `sidecar` is the region's sidecar entry or its payload.
 * ⚠ The key is a DISPLAY key: a level split into sub-regions has no `level_N` region in the rules.
 */
export function seedlingDisplayRegionOf(regionName, sidecar) {
    const payload = sidecar?.playable_payload ?? sidecar;
    if (typeof payload?.atlas_region === 'string' && payload.atlas_region !== '') return payload.atlas_region;
    return regionName;
}

/**
 * ⛓ `compositeMap.locationTiles(region, ctx)` → `[{location, x, y, kind}]` in LEVEL tiles. `region` =
 * `{region_id, playable_payload}`; `ctx = {rules, playerId, atlases}` (`atlases`: the atlas documents the declaring
 * library knows, by `atlas_id`). Three sources, in order, for each location the rules list in that region:
 *   · an EVENT carrying `obstacle: {x, y}` (pixels) in THIS region's level → `kind: 'event'` (an obstacle whose
 *     `level` is another level is a remote effect and has no tile here);
 *   · an ITEM whose name the payload's atlas lists with `tile: [x, y]` → `kind: 'item'`;
 *   · a GENERATED room's own `locations[].cell` (`{tx, ty}`) → `kind: 'item'` (no rules needed).
 * A rules location none of them places is left out; `unplacedSeedlingLocations` names them.
 */
export function seedlingLocationTiles(region, { rules = null, playerId = null, atlases = null } = {}) {
    const payload = region?.playable_payload ?? null;
    const out = [];
    const seen = new Set();
    const push = (location, x, y, kind) => {
        if (seen.has(location) || !Number.isFinite(x) || !Number.isFinite(y)) return;
        seen.add(location);
        out.push({ location, x, y, kind });
    };
    for (const l of payload?.locations ?? []) {
        const c = l?.cell;
        if (typeof l?.name === 'string' && c) push(l.name, c.tx, c.ty, 'item');
    }
    const atlasTiles = atlasLocationTiles(atlases?.[payload?.atlas_ref]);
    for (const l of rulesLocationsOf(rules, playerId, region?.region_id)) {
        if (l?.obstacle && Number.isFinite(l.obstacle.x) && Number.isFinite(l.obstacle.y)) {
            // ⛔ an obstacle in ANOTHER level (a remote effect — the event is listed on the side that triggers it) has
            //   no tile in this region's level: left out, and named by `unplacedSeedlingLocations`.
            const sameLevel = !Number.isInteger(l.obstacle.level) || l.obstacle.level === payload?.level;
            if (sameLevel) push(l.name, Math.floor(l.obstacle.x / TILE), Math.floor(l.obstacle.y / TILE), 'event');
            continue;
        }
        const t = atlasTiles.get(l?.name);
        if (t) push(l.name, t[0], t[1], 'item');
    }
    return out;
}

/** The rules locations of `regionName` that `seedlingLocationTiles` could not place (its residue, by name). */
export function unplacedSeedlingLocations(region, ctx = {}) {
    const placed = new Set(seedlingLocationTiles(region, ctx).map((t) => t.location));
    return rulesLocationsOf(ctx.rules, ctx.playerId, region?.region_id)
        .map((l) => l?.name).filter((n) => typeof n === 'string' && !placed.has(n));
}

/**
 * ⛓ `seedlingExitLayoutKind` (the stairs / pit kind off the exit id) and `seedlingEdgeTransitionOf` (is a `join` a
 * walk-off edge, from the door tile and the arrival `target_spawn`) live in `seedlingExitKind.js` (maze-arrival-spawns),
 * imports-free so the maze's Region Map hooks call the SAME rule for the Seedling levels they play. Re-exported here
 * unchanged; `seedlingEdgeTransitionOf` keeps its Seedling default `ts = TILE` (pixels).
 */
export { seedlingExitLayoutKind, EDGE_ARRIVAL_TILES };
export function seedlingEdgeTransitionOf(exit, srcPx, tgtPx, ts = TILE) {
    return edgeTransitionOf(exit, srcPx, tgtPx, ts);
}

/**
 * A display region's level size in PIXELS, `{w, h}`, or null: a generated room's embedded record (`width`/`height`
 * in tiles), else the payload's atlas region `bounds` (tiles) from `atlases[atlas_ref]`. An atlas the caller does
 * not hold (a CUSTOM set's derived atlas, unless handed in) gives null, and its links then carry no direction.
 */
function seedlingLevelPixelSize(payload, atlases) {
    const ts = Number.isFinite(payload?.tile_size) ? payload.tile_size : TILE;
    const rec = payload?.record;
    if (rec && Number.isInteger(rec.width) && Number.isInteger(rec.height)) return { w: rec.width * ts, h: rec.height * ts };
    const atlas = atlases?.[payload?.atlas_ref];
    const region = atlas?.regions?.find?.((r) => r.region_id === payload?.atlas_region);
    const b = region?.bounds;
    return b && b.w > 0 && b.h > 0 ? { w: b.w * ts, h: b.h * ts } : null;
}

/**
 * ⛓⛓ `compositeMap.layoutGraph(ctx)` — region-map step 3a's SEEDLING ADAPTER (`procgenCore/regionLayoutResolve.js`
 * finds it through the registry). `ctx = {sidecars, displayRegionOf, atlases?}` → `{nodes, links}`:
 *   · nodes = the DISPLAY regions (`level_N__rRcC` folds onto `level_N` by its payload), in sidecar order;
 *   · links = every sidecar exit with a `targetRegion` in the sidecars, display-folded (a link inside one level is
 *     dropped), `kind` by `seedlingExitLayoutKind` — a `join` that `seedlingEdgeTransitionOf` says is NOT an edge
 *     transition becomes `warp` (no `dir`; one it cannot judge stays `join`) — and — for a `join` — `dir` by `dirOfExit` (`seedlingDemo/seedlingDoorDirection.js`, re-exported by `seedlingSetMap`) (the E3
 *     door rule: the door's side of its level, else the arrival's side of the target, reversed). The door is the
 *     exit's first `exit_tiles` cell (level tiles → pixels), the arrival its `target_spawn` (pixels). Stairs and pits
 *     carry no `dir` (they are vertical), and an interior door gets `null` from `dirOfExit` itself.
 * ⛔ Pure, and reads the PAYLOADS only — never a preset or region name.
 */
export function seedlingLayoutGraph({ sidecars = {}, displayRegionOf = seedlingDisplayRegionOf, atlases = null } = {}) {
    const displayOf = (name) => displayRegionOf(name, sidecars[name]);
    const nodes = [];
    const seen = new Set();
    const size = new Map();
    for (const [name, sc] of Object.entries(sidecars)) {
        const d = displayOf(name);
        if (!seen.has(d)) {
            seen.add(d);
            nodes.push(d);
        }
        if (!size.has(d)) size.set(d, seedlingLevelPixelSize(sc?.playable_payload, atlases));
    }
    const links = [];
    for (const [name, sc] of Object.entries(sidecars)) {
        const payload = sc?.playable_payload;
        const ts = Number.isFinite(payload?.tile_size) ? payload.tile_size : TILE;
        for (const e of payload?.exits ?? []) {
            const to = e?.targetRegion;
            if (typeof to !== 'string' || !sidecars[to]) continue;
            const from = displayOf(name);
            const target = displayOf(to);
            if (from === target) continue;
            let kind = seedlingExitLayoutKind(e.exit_id);
            // ⛓ (A) a `join` that is not an edge transition is a `warp` (drawn, never joins); unknown stays `join`
            if (kind === 'join' && seedlingEdgeTransitionOf(e, size.get(from), size.get(target), ts) === false) kind = 'warp';
            let dir = null;
            const tile = Array.isArray(e.exit_tiles) ? e.exit_tiles[0] : null;
            if (kind === 'join' && Array.isArray(tile)) {
                const door = {
                    x: tile[0] * ts, y: tile[1] * ts,
                    playerx: e.target_spawn?.x, playery: e.target_spawn?.y,
                };
                dir = dirOfExit(door, size.get(from), size.get(target), ts).dir;
            }
            links.push({ from, to: target, kind, dir });
        }
    }
    return { nodes, links };
}

/**
 * ⛓ region-map step 3b — `compositeMap.regionExtent(region, ctx)` → `{w, h}` in LEVEL TILES, or null: how big the
 * region's whole level is, so the Region Map can size its cells by level (⚖ user 2026-11-15, "sized by level" the
 * default). A generated room's embedded `record` (`width`/`height`), else the payload's atlas region `bounds` from
 * `ctx.atlases[atlas_ref]` — the same sizes `seedlingLayoutGraph` reads for door directions. A custom set's derived
 * atlas answers only when the caller hands it in; null then, and the panel falls back to its uniform size.
 * ⛔ Pure, additive, reads the PAYLOAD only.
 */
export function seedlingRegionExtent(region, { atlases = null } = {}) {
    const payload = region?.playable_payload ?? null;
    const px = seedlingLevelPixelSize(payload, atlases);
    if (!px) return null;
    const ts = Number.isFinite(payload?.tile_size) ? payload.tile_size : TILE;
    return { w: Math.round(px.w / ts), h: Math.round(px.h / ts) };
}

/**
 * ⛓ region-map step 3b — `compositeMap.remoteLocationTiles(region, ctx)` → `[{location, displayRegion, x, y, kind}]`:
 * the region's events whose object is in ANOTHER level (`obstacle.level` ≠ the payload's level — the residue
 * `seedlingLocationTiles` leaves out and `unplacedSeedlingLocations` names), placed in the display region of the
 * first sidecar whose payload shows that level, in that payload's tiles (its `tile_size`, as `seedlingRegionExtent`).
 * `ctx = {rules, playerId, sidecars, displayRegionOf}`. An event whose
 * level no sidecar shows is left out (the panel lists it as "not on map").
 * ⛔ Pure, additive, reads the PAYLOADS and the rules' `obstacle` only.
 */
export function seedlingRemoteLocationTiles(region, {
    rules = null, playerId = null, sidecars = null, displayRegionOf = seedlingDisplayRegionOf,
} = {}) {
    const payload = region?.playable_payload ?? null;
    const out = [];
    let byLevel = null;
    for (const l of rulesLocationsOf(rules, playerId, region?.region_id)) {
        const o = l?.obstacle;
        if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isInteger(o.level)) continue;
        if (o.level === payload?.level) continue;
        if (!byLevel) {
            byLevel = new Map();
            for (const [name, sc] of Object.entries(sidecars ?? {})) {
                const p = sc?.playable_payload;
                const lv = p?.level;
                if (Number.isInteger(lv) && !byLevel.has(lv)) {
                    byLevel.set(lv, { displayRegion: displayRegionOf(name, sc), ts: Number.isFinite(p.tile_size) ? p.tile_size : TILE });
                }
            }
        }
        const host = byLevel.get(o.level);
        if (host?.displayRegion == null) continue;
        // ⛓ the obstacle's pixels are the HOST level's, so its tile size divides them (as `seedlingRegionExtent`
        //   honours `tile_size`); every committed payload says 16 = TILE.
        out.push({ location: l.name, displayRegion: host.displayRegion, x: Math.floor(o.x / host.ts), y: Math.floor(o.y / host.ts), kind: 'event' });
    }
    return out;
}

function rulesLocationsOf(rules, playerId, regionName) {
    if (!rules || regionName == null) return [];
    const regions = rules.regions?.[String(playerId)] ?? null;
    return regions?.[regionName]?.locations ?? [];
}

/**
 * The registry's `loopSupport.exitMark`: `{word, tile}` of the exit that `move` names in the live room `world`, or null (`loops/exitNames.js`).
 * `atlases`: as for `seedlingLayoutGraph`; without the level's size nobody can tell its edge from a door, and there is no name.
 */
export function seedlingExitMark(world, { exitUsed, sourceRegion, destinationRegion }, roomOf, atlases) {
    const names = [exitUsed, exitUsed?.startsWith(`${sourceRegion}__`) ? exitUsed.slice(sourceRegion.length + 2) : null];
    const exit = [...world?.exits?.values?.() ?? []].find((e) => e.targetRegion === destinationRegion && (names.includes(e.exitName) || names.includes(e.exit_id)));
    const [x, y] = exit?.exit_tiles?.[0] ?? [];
    if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
    const own = seedlingExitWord(exit.exit_id), into = roomOf(destinationRegion);
    // to another part of the same level: neither the level's edge nor a door
    if (!own && into && seedlingDisplayRegionOf(destinationRegion, into) === seedlingDisplayRegionOf(sourceRegion, world)) return null;
    const size = (room) => seedlingLevelPixelSize(room, atlases), ts = Number.isFinite(world.tile_size) ? world.tile_size : TILE;
    const edge = seedlingEdgeTransitionOf(exit, size(world), size(into), ts);
    const word = own ?? (edge === null ? null : edge ? 'edge' : 'door');
    return word ? { word, tile: { x, y } } : null;
}

const atlasTileCache = new WeakMap();
function atlasLocationTiles(atlas) {
    if (!atlas) return new Map();
    if (!atlasTileCache.has(atlas)) {
        const m = new Map();
        for (const r of atlas.regions ?? []) {
            for (const l of r.locations ?? []) if (Array.isArray(l.tile)) m.set(l.name, l.tile);
        }
        atlasTileCache.set(atlas, m);
    }
    return atlasTileCache.get(atlas);
}

/* ══════════════════════════════════════════════════════════════════════
 * D3 — THE PAINTER (sync draw over an async bake cache)
 * ══════════════════════════════════════════════════════════════════════ */

const defaultNewCanvas = (w, h) => (typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(w, h)
    : globalThis.document.createElement('canvas'));
const sizedCanvas = (newCanvas) => (w, h) => {
    const c = newCanvas(w, h);
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    return c;
};
const defaultFetchJson = async (path) => {
    const r = await globalThis.fetch(path, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`);
    return r.json();
};
const defaultSchedule = (fn) => setTimeout(fn, 0);
const defaultFrame = (fn) => (typeof globalThis.requestAnimationFrame === 'function'
    ? globalThis.requestAnimationFrame(fn)
    : setTimeout(fn, 16));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** A stable key for an embedded record: its content (two loads of one document deserialize two objects). */
const recordKeys = new WeakMap();
function recordKeyOf(record) {
    if (!recordKeys.has(record)) recordKeys.set(record, `record:${JSON.stringify(record)}`);
    return recordKeys.get(record);
}
const sourceKeyOf = (src) => (src.kind === 'record' ? recordKeyOf(src.record) : `atlas:${src.mapPath}#${src.levelIndex}`);

/**
 * The letterbox a bake of `picW × picH` gets inside a `cellW × cellH` cell: scaled to fit, rounded, centred (floored).
 * `drawRegion` places the art with it and `levelFrameOf` places the solver's route with it — ONE transform.
 */
export function letterboxOf(picW, picH, cellW, cellH) {
    const scale = Math.min(cellW / picW, cellH / picH);
    const w = Math.round(picW * scale);
    const h = Math.round(picH * scale);
    return { x: Math.floor((cellW - w) / 2), y: Math.floor((cellH - h) / 2), w, h };
}

/* ── ⛓ SOLVER ROUTES: the drawing (the Seedling panel's watcher view's look, at cell size) ───────────── */

/** The watcher view's colours (`seedlingSolveWatchView.js`: ROUTE / OTHER_ROUTE / DASH / GOAL), and a dark edge. */
export const ROUTE_STYLE = Object.freeze({
    route: '#ffffff', other: 'rgba(255,255,255,0.4)', dash: '#f5c518', goal: '#ffffff', edge: '#0a0a0a',
    /** a final route under a live one on the same room: faint */
    under: 'rgba(255,255,255,0.45)',
    /** ⛓ SOLVE AHEAD — a room the bot has not reached yet, solved ahead from a predicted arrival: dotted, cyan */
    ahead: '#7fdbff',
});

/** A tile's centre in the frame (`levelFrameOf`). */
export function routeTileCentre(frame, [c, r]) {
    return { x: frame.x + (c + 0.5) * frame.tileW, y: frame.y + (r + 0.5) * frame.tileH };
}

/**
 * Draw `{live, final}` (`seedlingSolveRoutes` routes) on a level placed at `frame`. A live route is the solve in flight
 * (white DASHES); a final one a solid white line; with both, the final drawn faint under the live. Then a gold ◆ at each
 * dash press and the goal ✕ (of the route on top). `screenPx` = screen px per frame px (widths keep ≥ 1 screen px).
 */
export function drawRouteOnLevel(ctx, frame, { live = null, final = null, ahead = null }, screenPx = 1) {
    const tile = Math.min(frame.tileW, frame.tileH);
    const unit = 1 / Math.max(screenPx, 1e-6); // one screen px, in frame px
    const inside = (t) => Array.isArray(t) && t[0] >= 0 && t[1] >= 0 && t[0] < frame.cols && t[1] < frame.rows;
    const line = (cells, colour, width, dash) => {
        const pts = cells.filter(inside);
        if (pts.length < 2) return;
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.setLineDash?.(dash);
        ctx.beginPath();
        pts.forEach((t, i) => {
            const p = routeTileCentre(frame, t);
            if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.setLineDash?.([]);
    };
    const width = Math.max(1.5 * unit, tile / 4);
    // ⛓ SOLVE AHEAD — an ahead route is drawn only where the room has no live or final route of its own
    const aheadOnly = !live && !final && ahead !== null;
    const top = live ?? final ?? ahead;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const o of top.others ?? []) line(o.cells, ROUTE_STYLE.other, Math.max(unit, tile / 8), [2 * unit, 2 * unit]);
    if (live && final) line(final.cells, ROUTE_STYLE.under, Math.max(unit, tile / 6), []);
    line(top.cells, aheadOnly ? ROUTE_STYLE.ahead : ROUTE_STYLE.route, width,
        live ? [Math.max(4 * unit, tile), Math.max(3 * unit, tile * 0.75)] : aheadOnly ? [Math.max(unit, tile / 4), Math.max(2 * unit, tile / 2)] : []);
    const h = Math.max(2 * unit, tile * 0.4);
    ctx.fillStyle = ROUTE_STYLE.dash;
    ctx.strokeStyle = ROUTE_STYLE.edge;
    ctx.lineWidth = unit;
    for (const d of top.dashes ?? []) {
        if (!inside(d)) continue;
        const { x, y } = routeTileCentre(frame, d);
        ctx.beginPath();
        ctx.moveTo(x, y - h);
        ctx.lineTo(x + h, y);
        ctx.lineTo(x, y + h);
        ctx.lineTo(x - h, y);
        ctx.closePath?.();
        ctx.fill();
        ctx.stroke();
    }
    if (inside(top.goal)) {
        const [c, r] = top.goal;
        const x0 = frame.x + c * frame.tileW;
        const y0 = frame.y + r * frame.tileH;
        ctx.strokeStyle = ROUTE_STYLE.goal;
        ctx.lineWidth = Math.max(unit, tile / 6);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + frame.tileW, y0 + frame.tileH);
        ctx.moveTo(x0 + frame.tileW, y0);
        ctx.lineTo(x0, y0 + frame.tileH);
        ctx.stroke();
    }
    ctx.restore();
}

/**
 * Make a painter with its own cache. The registry declares the DEFAULT instance (`drawSeedlingCompositeRegion`);
 * a test makes its own with node seams (`loadArt`, `loadMapDocument`, `newCanvas`, `schedule`, `frame`).
 */
export function createSeedlingCompositePainter({
    loadArt = () => loadSeedlingArt(),
    loadMapDocument = defaultFetchJson,
    newCanvas = defaultNewCanvas,
    schedule = defaultSchedule,
    frame = defaultFrame,
    concurrency = 2,
} = {}) {
    const make = sizedCanvas(newCanvas);
    /** jobKey → {status: 'queued'|'baking'|'ready'|'failed', canvas?, error?, waiters:Set, src, cellW, cellH} */
    const bakes = new Map();
    /** `${jobKey}|${sub}` → the dimmed copy of a level bake */
    const masked = new Map();
    const mapDocs = new Map();
    const queue = [];
    let active = 0;
    const redraws = new Set();
    let frameArmed = false;
    const counters = { requested: 0, baked: 0, failed: 0, redraws: 0, firstRequestAt: null, lastBakeAt: null, lastRedrawAt: null };

    const mapDocFor = (path) => {
        if (!mapDocs.has(path)) mapDocs.set(path, Promise.resolve().then(() => loadMapDocument(path)));
        return mapDocs.get(path);
    };

    function flushRedraws() {
        frameArmed = false;
        const calls = [...redraws];
        redraws.clear();
        for (const fn of calls) {
            counters.redraws += 1;
            counters.lastRedrawAt = now();
            try { fn(); } catch (e) { console.warn('seedlingCompositeMap: a host redraw threw', e); }
        }
    }
    function askRedraw(waiters) {
        for (const fn of waiters) redraws.add(fn);
        waiters.clear();
        if (redraws.size && !frameArmed) { frameArmed = true; frame(flushRedraws); }
    }

    function pump() {
        while (active < concurrency && queue.length) {
            const job = queue.shift();
            active += 1;
            schedule(() => runJob(job).finally(() => { active -= 1; pump(); }));
        }
    }

    async function runJob(job) {
        job.status = 'baking';
        try {
            const [{ art, images }, mapDoc] = await Promise.all([
                loadArt(), job.src.kind === 'atlas' ? mapDocFor(job.src.mapPath) : null,
            ]);
            const { record, levelIndex } = resolveSeedlingLevel(job.src, mapDoc);
            const world = job.src.kind === 'atlas' ? levelWorldFor(mapDoc, levelIndex).world : recordWorldOf(record);
            const fit = Math.min(job.cellW / record.width, job.cellH / record.height);
            const cellPx = Math.max(1, Math.min(MAX_BAKE_PX, Math.ceil(fit)));
            const { canvas } = bakeLevel({ newCanvas: make, record, world, level: levelIndex, art, images, cellPx });
            Object.assign(job, { status: 'ready', canvas, record, cellPx });
            counters.baked += 1;
        } catch (error) {
            Object.assign(job, { status: 'failed', error: String(error?.message ?? error) });
            counters.failed += 1;
        }
        counters.lastBakeAt = now();
        askRedraw(job.waiters);
    }

    function maskedCanvas(jobKey, job, levelSource) {
        const inside = subRegionTiles(levelSource);
        if (!inside) return job.canvas;
        const key = `${jobKey}|${levelSource.subRegion}`;
        if (!masked.has(key)) {
            const { canvas: base, record, cellPx } = job;
            const c = make(base.width, base.height);
            const g = c.getContext('2d');
            g.drawImage(base, 0, 0);
            g.fillStyle = OUTSIDE_SUB_REGION_DIM;
            for (let y = 0; y < record.height; y++) {
                for (let x = 0; x < record.width; x++) if (!inside(x, y)) g.fillRect(x * cellPx, y * cellPx, cellPx, cellPx);
            }
            masked.set(key, c);
        }
        return masked.get(key);
    }

    /** `compositeMap.drawRegion(ctx, region, geom)`. */
    function drawRegion(ctx, region, geom) {
        const { offX, offY, regionSize, tilePx = TILE_PX, colors = COLORS, source = null, requestRedraw = null } = geom;
        const cellW = regionSize.width * tilePx;
        const cellH = regionSize.height * tilePx;
        let src = null;
        try { src = seedlingLevelSourceOf(region?.playable_payload, source); } catch { src = null; }
        if (!src) { drawGenericRegion(ctx, region, geom); return; }
        const jobKey = `${sourceKeyOf(src)}@${cellW}x${cellH}`;
        let job = bakes.get(jobKey);
        if (!job) {
            job = { status: 'queued', waiters: new Set(), src, cellW, cellH };
            bakes.set(jobKey, job);
            counters.requested += 1;
            if (counters.firstRequestAt == null) counters.firstRequestAt = now();
            queue.push(job);
            pump();
        }
        if (job.status !== 'ready') {
            if (job.status !== 'failed' && typeof requestRedraw === 'function') job.waiters.add(requestRedraw);
            drawGenericRegion(ctx, region, geom);
            return;
        }
        const pic = maskedCanvas(jobKey, job, src);
        const box = letterboxOf(pic.width, pic.height, cellW, cellH);
        ctx.save();
        ctx.fillStyle = SEEDLING_BACKGROUND;
        ctx.fillRect(offX, offY, cellW, cellH);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(pic, offX + box.x, offY + box.y, box.w, box.h);
        ctx.restore();
        ctx.fillStyle = colors.exit;
        for (const { x, y } of resolveExitTilePositions(region?.exits ?? region?.playable_payload?.exits ?? [], regionSize)) {
            ctx.fillRect(offX + x * tilePx, offY + y * tilePx, tilePx, tilePx);
        }
    }

    /**
     * ⛓ SOLVER ROUTES (slice `region-tiles-solver-path`) — where `region`'s level lies inside the cell `geom` draws:
     * `{level, x, y, tileW, tileH, cols, rows}` in geom px (`x`/`y` the level's top-left, `offX`/`offY` included;
     * `tileW`/`tileH` one level tile), through the SAME letterbox `drawRegion` places the bake with — or null while the
     * bake is not ready (the art then is the generic box, and nothing is drawn over it).
     */
    function levelFrameOf(region, geom) {
        const { offX = 0, offY = 0, regionSize, tilePx = TILE_PX, source = null } = geom ?? {};
        if (!regionSize) return null;
        const cellW = regionSize.width * tilePx;
        const cellH = regionSize.height * tilePx;
        let src = null;
        try { src = seedlingLevelSourceOf(region?.playable_payload, source); } catch { src = null; }
        if (!src) return null;
        const job = bakes.get(`${sourceKeyOf(src)}@${cellW}x${cellH}`);
        if (!job || job.status !== 'ready' || !job.record) return null;
        const box = letterboxOf(job.canvas.width, job.canvas.height, cellW, cellH);
        const cols = job.record.width;
        const rows = job.record.height;
        return { level: src.levelIndex, x: offX + box.x, y: offY + box.y, tileW: box.w / cols, tileH: box.h / rows, cols, rows };
    }

    /**
     * ⛓ SOLVER ROUTES — `compositeMap.drawRoute(ctx, region, geom)`: the solver's route for `region`'s level
     * (`seedlingSolveRoutes.js`), over the art `drawRegion` drew, in the same coordinates. Returns what it drew
     * (`'final' | 'live' | 'ahead' | null`). `geom.routes` is the store (default: the page's), `geom.screenPx` the screen px per
     * geom px (line widths keep a visible minimum).
     */
    function drawRoute(ctx, region, geom) {
        const store = geom?.routes ?? solveRoutes.store;
        const frame = levelFrameOf(region, geom);
        if (!frame || !store) return null;
        const live = store.liveFor(frame.level);
        const final = store.finalFor(frame.level);
        // ⛓ SOLVE AHEAD — the ahead chain's route for a room the bot has not reached (the store's additive field)
        const ahead = !live && !final ? (store.aheadFor?.(frame.level) ?? null) : null;
        if (!live && !final && !ahead) return null;
        drawRouteOnLevel(ctx, frame, { live, final, ahead }, geom?.screenPx ?? 1);
        return live ? 'live' : final ? 'final' : 'ahead';
    }

    /** What the cache did: counts, the failures by reason, and the first-request → last-bake/redraw times (ms). */
    function stats() {
        const failures = [...bakes.entries()].filter(([, j]) => j.status === 'failed').map(([k, j]) => ({ key: k, error: j.error }));
        const pending = [...bakes.values()].filter((j) => j.status === 'queued' || j.status === 'baking').length;
        return { ...counters, pending, failures };
    }

    return { drawRegion, drawRoute, levelFrameOf, stats };
}

/** The registry's instance — one cache per page, shared by every map that draws a Seedling cell. */
const defaultPainter = createSeedlingCompositePainter();
export const drawSeedlingCompositeRegion = (ctx, region, geom) => defaultPainter.drawRegion(ctx, region, geom);
/** ⛓ SOLVER ROUTES — the registry's `compositeMap.drawRoute` (the default instance: its bakes are the art's). */
export const drawSeedlingSolverRoute = (ctx, region, geom) => defaultPainter.drawRoute(ctx, region, geom);
/**
 * ⛓ SOLVER ROUTES — the registry's `compositeMap.solverRoutes`: how a map panel asks for the routes and hears them change,
 * without importing the Seedling panel. `want(owner)` → the release (the store is fed only while someone wants it);
 * `event` is published `{level, final}` on each change (a new world or runtime: `level` null).
 */
export const SEEDLING_SOLVER_ROUTES = Object.freeze({
    want: (owner) => solveRoutes.want(owner),
    event: ROUTES_UPDATED_EVENT,
    tap: solveRoutes,
});
/** The default painter's cache counters (the screenshot probe reads them for the map-open → last-redraw time). */
export const seedlingCompositeMapStats = () => defaultPainter.stats();
