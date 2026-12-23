/**
 * mazeRoom/mazeTileKindOverlay — **THE PLACED TILE KINDS, DRAWN BESIDE `drawWorld`** (⛓ CONTENT SETS TILE-3;
 * `mazeTileKinds.js` holds the field). The `mazeThingOverlay` pattern: a sibling pass, so a world with no placed kind
 * draws nothing here and every view's op log is unchanged. Both views call it: the Maze Room panel right after
 * `drawWorld`, the composite map's maze cell after its markers. ⛔ No DOM.
 */
import { drawMazeTile, mazeTileKind } from './mazeTileArt.js';
import { tileKindsList } from './mazeSerializer.js';
import { kindTurningOf } from './mazeTileKinds.js';

/**
 * ⛓ THE PAINTER — every placed kind of `world`, through TILE-1's chain with TILE-2's lookup:
 * `drawMazeTile(ctx, view.tileArt, kind, …, mazeTileKind(kind, { tileKinds }))`, `tileKinds` the stack's declared
 * kinds (`view.tileKinds`, else `view.tileArt.tileKinds`). A sibling of `drawWorld` (the `mazeThingOverlay` pattern),
 * so a world with no placed kind draws NOTHING here and every view's op log is unchanged. Skipped like a thing: under
 * the fog until seen, and on the player's cell. `view`: `{ tilePx, playerPos, fogEnabled, isTileVisible, tileArt,
 * tileKinds, offX?, offY?, packArt? }`; `packArt(kind)`: what a kind the stack doesn't declare is drawn from
 * (`mazeTilePacks.js`). Returns `[{ x, y, kind, as }]`, `as` the chain's step.
 * ⛓ LEDGE-1 — a one-way kind's art is turned by the cell's baked turn (`placedTurn`): one change for the panel, the lab
 * and the Region Map (`mazeCompositeMap`). Turn 0 adds no op.
 */
export function drawMazeTileKinds(ctx, world, view) {
    const list = tileKindsList(world);
    if (!list) return [];
    const px = view.tilePx;
    const declared = view.tileKinds ?? view.tileArt?.tileKinds ?? null;
    const out = [];
    for (const { x, y, kind, dirs } of list) {
        if (view.fogEnabled && !view.isTileVisible(x, y)) continue;
        if (view.playerPos && view.playerPos.x === x && view.playerPos.y === y) continue;
        const own = view.packArt && !Object.hasOwn(declared ?? {}, kind) ? view.packArt(kind) : null;
        if (own === undefined) continue; // its pack is still loading: no box that the load would replace
        const kinds = own?.tileKinds ?? declared;
        const as = drawMazeTile(ctx, (own ? own.tileArt : view.tileArt) ?? null, kind, (view.offX ?? 0) + x * px, (view.offY ?? 0) + y * px, px,
            { ...mazeTileKind(kind, { tileKinds: kinds }), turn: placedTurn(kinds, kind, dirs) });
        out.push({ x, y, kind, as });
    }
    return out;
}

/**
 * ⛓ LEDGE-1 — the quarter turns (0–3) the cell's baked `dirs` is from its kind's declared `dirs`: the ANGLE of the
 * allowed turning that equals it (`kindTurningOf`), never its index among the turnings. A kind with no `rotate`, a
 * baked set that is no allowed turning (drift, reported by `placedTileKindDrift`), or no declaration: 0.
 */
export function placedTurn(declared, kind, dirs) {
    if (!dirs || !declared || !Object.prototype.hasOwnProperty.call(declared, kind)) return 0;
    return kindTurningOf(declared[kind], dirs)?.turn ?? 0;
}
