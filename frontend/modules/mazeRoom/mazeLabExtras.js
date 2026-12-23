/**
 * WHAT THE MAZE LAB DRAWS OVER A ROOM'S GRID: ITS SPECIAL TILES AND ITS CHARACTERS (⚖ the maintainer 2026-12-22, items 1, 2
 * and 5), the same in the open room and in the small pictures. Objects and notes are kept but not drawn.
 */
import { MAZE_CONTENT_ROLES } from './mazeContent.js';
import { drawMazeThings } from './mazeThingOverlay.js';
import { drawMazeTileKinds } from './mazeTileKindOverlay.js';
import { isCharacter } from './mazeThings.js';
import { createTilePacks, specialTilesOf } from './mazeTilePacks.js';

/** `view`: `{tilePx, playerPos?}` and what `createLabPictures(…).art()` answers. */
export function drawRoomExtras(ctx, world, { tilePx, playerPos = null, tileArt = null, tileKinds = null, packArt = null }) {
    const view = { tilePx, playerPos, fogEnabled: false, isTileVisible: () => true, tileArt };
    return {
        kinds: drawMazeTileKinds(ctx, world, { ...view, tileKinds: tileKinds ?? {}, packArt }),
        characters: drawMazeThings(ctx, { things: (world.things ?? []).filter(isCharacter) }, view),
    };
}

/**
 * The lab's pictures. `chosen()`: `{packs, tileArt, tileKinds}` of the packs the page's address names, which win; every
 * other special tile's own pack is loaded when it is first drawn, and `redraw` is called when it is there.
 */
export function createLabPictures({ io, chosen, redraw }) {
    const packs = createTilePacks({ io, contentRoles: MAZE_CONTENT_ROLES });
    const packArt = (kind) => packs.of(kind, { stack: chosen().packs, redraw });
    /** payload → what stands for it in the cache, and what it was drawn from. */
    const keys = new WeakMap();
    return Object.freeze({
        art() {
            const { tileArt, tileKinds } = chosen();
            return { tileArt, tileKinds, packArt };
        },
        /** The small pictures' cache key: the room, or a new one each time the pictures of its special tiles change. */
        stillKey({ payload }) {
            const kinds = specialTilesOf(payload);
            if (kinds.length === 0) return payload;
            const { tileArt, tileKinds } = chosen();
            const from = [tileArt, tileKinds, ...kinds.map((k) => packArt(k.kind))];
            const was = keys.get(payload);
            if (was && was.from.length === from.length && was.from.every((v, i) => v === from[i])) return was;
            const now = { from };
            keys.set(payload, now);
            return now;
        },
    });
}
