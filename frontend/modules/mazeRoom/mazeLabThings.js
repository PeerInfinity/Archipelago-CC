/**
 * THE CHARACTERS, OBJECTS AND NOTES OF A ROOM THAT IS OPEN IN THE MAZE LAB (⚖ the maintainer 2026-12-20 and 2026-12-22).
 *
 * They stand on plain floor and are no part of the grid, so no tool refuses their tile. When an edit takes it, the thing
 * moves to a free tile in the same edit, and UNDO, which replays the edits, puts it back. With no free tile left a
 * character goes, and the lab says so. An object or a note is not drawn, so nobody would see it go: it stays in the
 * room's data where it was, under what was built, until an edit frees a tile.
 */
import { setSink } from './mazeHazardFeatures.js';
import { TILE_FLOOR, getTile, sinksBlock } from './mazeRoomEngine.js';
import { isCharacter, seatThings } from './mazeThings.js';
import { occupiedWorldCells } from './mazeTileKinds.js';

/** The new sentences (⚖ the maintainer 2026-12-22, item 1). */
export const THING_TEXTS = Object.freeze({
    removed: (name) => `The character "${name ?? 'something'}" was removed: no free tile is left for it.`,
    erased: (name, x, y) => `Erased character "${name ?? 'something'}" at (${x},${y}).`,
});

/** The free floor cells of a live room, in row order: `mazeThings.freeFloorCells`' rule, asked of the world. */
export function freeWorldCells(world) {
    const { things: _things, ...rest } = world;
    const taken = occupiedWorldCells(rest);
    const out = [];
    for (let y = 0; y < world.height; y++) {
        for (let x = 0; x < world.width; x++) {
            const key = `${x},${y}`;
            if (getTile(world, x, y) === TILE_FLOOR && !taken.has(key) && !world.tileKinds?.has(key)) out.push({ x, y });
        }
    }
    return out;
}

/** Is this the eraser's own op? A paste and CLEAR empty a tile with the same op, and leave a character where it is. */
const erases = (op) => (op?.ops ? op.ops.some(erases) : op?.op === 'clearEntity' && op.thingsFirst === true);

/**
 * One edit of `world` (the edit's own copy). `edit` sees the room without its things, so none is in its way; afterwards
 * each stands on a free tile. The eraser takes a character first, together with whatever else is on its tile; a place where
 * blocks sink is left for the next press, as under any other thing.
 */
export function applyBesideThings(world, op, edit) {
    const { things } = world;
    if (!things?.length) return edit(world);
    delete world.things;
    const erased = erases(op) ? things.find((t) => isCharacter(t) && t.x === op.x && t.y === op.y) : undefined;
    const sunk = erased !== undefined && sinksBlock(world, op.x, op.y);
    const res = edit(world);
    if (!res.ok) return res;
    if (sunk) setSink(world, op.x, op.y, true);
    const staying = things.filter((t) => t !== erased);
    const seated = seatThings(freeWorldCells(world), staying, null);
    const kept = staying.map((t, i) => seated[i] ?? (isCharacter(t) ? null : t)).filter(Boolean);
    if (kept.length) world.things = kept;
    if (!erased) return res;
    const said = THING_TEXTS.erased(erased.name, op.x, op.y);
    return { ...res, description: !sunk && res.description.startsWith('Erased ') ? `${said} ${res.description}` : said };
}

/** What an edit says beside its own sentence: the characters that went because no tile was free, or null. */
export function removedCharactersText(before, after, op) {
    if (!before.things?.length || erases(op)) return null;
    const who = ({ x: _x, y: _y, ...rest }) => JSON.stringify(rest);
    const left = (after.things ?? []).map(who);
    const gone = before.things.filter((t) => {
        const at = left.indexOf(who(t));
        if (at >= 0) left.splice(at, 1);
        return at < 0;
    });
    return gone.length ? gone.map((t) => THING_TEXTS.removed(t.name)).join(' ') : null;
}

/** Do two rooms hold the same things in the same places? */
export const sameThings = (a, b) => JSON.stringify(a.things ?? []) === JSON.stringify(b.things ?? []);
