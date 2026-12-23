/**
 * THE PICTURES OF THE RUGS, PILLARS AND OTHER SPECIAL TILES A ROOM BROUGHT ALONG (⚖ the maintainer 2026-12-22).
 *
 * A room taken from a room pack may hold tiles of a content pack its new world never chose. Their pictures come from
 * here, one pack at a time, and only for those tiles: a tile kind the world's own packs declare is drawn from them, every
 * other tile as before, and a pack that isn't installed costs its own tiles alone. For drawing only: nothing here lets a
 * tile be placed, and the generator never reads it.
 */
import { PACK_ID_PATTERN } from '../contentPacks/contentPacks.js';
import { loadMazeTileArt } from './mazeTileArt.js';
import { tileKindsList } from './mazeSerializer.js';

/** The pack a tile kind belongs to (`furniture:terrain/rug` → `furniture`), or null. */
export function packOfTileKind(kind) {
    const at = typeof kind === 'string' ? kind.indexOf(':') : -1;
    return at > 0 && PACK_ID_PATTERN.test(kind.slice(0, at)) ? kind.slice(0, at) : null;
}

/** The special tiles of a room, open (a Map) or as its payload (a list): `[{x, y, kind, …}]`. */
export const specialTilesOf = (room) => (Array.isArray(room?.tileKinds) ? room.tileKinds : tileKindsList(room) ?? []);

/** The packs of the special tiles in `rooms` (worlds or their payloads), sorted, once each. */
export function tilePacksOfRooms(rooms) {
    const kinds = rooms.flatMap(specialTilesOf).map((t) => packOfTileKind(t.kind));
    return [...new Set(kinds.filter((id) => id !== null))].sort();
}

/**
 * One view's loads. `io()`: `{base, readJson, decode, rasterise?}`, or null in a host that cannot load.
 * `of(kind, {packs, stack, redraw})` is `{tileArt, tileKinds}` of the kind's pack, null when it has none to give (`packs`
 * leaves it out, or it did not load), or undefined while it loads; then `redraw` is called once, however the load ends.
 * `packs` null: any. `stack`: the packs the view draws from anyway, whose pictures win, as in any stack.
 */
export function createTilePacks({ io, contentRoles }) {
    const loads = new Map();

    async function load(pack, stack) {
        const from = (ids) => loadMazeTileArt(ids, { contentRoles, ...io() });
        const above = stack.filter((id) => id !== pack);
        if (above.length === 0) return from([pack]);
        return from([pack, ...above]).catch(() => from([pack]));
    }

    return Object.freeze({
        of(kind, { packs = null, stack = [], redraw = null } = {}) {
            const pack = packOfTileKind(kind);
            if (pack === null || (packs && !packs.includes(pack)) || !io()) return null;
            const key = [pack, ...stack].join(',');
            let entry = loads.get(key);
            if (!entry) {
                entry = { art: undefined, waiters: new Set() };
                loads.set(key, entry);
                const land = (art) => {
                    entry.art = art;
                    const waiters = [...entry.waiters];
                    entry.waiters.clear();
                    for (const again of waiters) again();
                };
                load(pack, stack).then(({ tileArt, tileKinds }) => land({ tileArt, tileKinds }), (err) => {
                    console.warn(`[mazeTilePacks] the pack "${pack}" did not load, so its tiles are drawn as boxes: ${err.message}`);
                    land(null);
                });
            }
            if (entry.art === undefined && redraw) entry.waiters.add(redraw);
            return entry.art;
        },
        /** Forget every load (tests: another `io`). */
        clear: () => loads.clear(),
    });
}
