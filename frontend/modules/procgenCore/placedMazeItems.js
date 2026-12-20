/**
 * procgenCore/placedMazeItems — a maze cell shows the item that is REALLY there.
 *
 * A maze payload's `playable_payload.items[].id` is the item its room was generated with. A shuffled world places
 * another one at that location (`regions[p][r].locations[].item`), maybe another player's. This is the one place that
 * writes the placed item into the cells (⚖ the maintainer 2026-12-20, "All as recommended."): the cell shows the placed
 * item, in the JS view and in the NES view.
 *
 *   rulesWithPlacedMazeItems(rules, player) → the document to PLAY from. Pure: the document handed in is never
 *   changed (an editor or an export that holds it keeps the rooms' own items), and a document with nothing to change
 *   is returned as it is, the same object. Readers that PLAY or DRAW the loaded world go through here
 *   (`placedMazeItems.readers.test.js` holds the list); readers that edit or export keep the document.
 *
 * ANOTHER PLAYER'S ITEM may have the name of one of this player's own items, so its name is never the cell's id: the
 * id is `otherPlayersItemId(name)`, which no rule, gate or item table names, and the room's `itemLib` gets a row for
 * it that keeps the real `name`. The views draw one picture for all of them (`OTHER_PLAYERS_ITEM_MARK`); Seedling art
 * draws its own Archipelago logo there.
 *
 * Only a room of the maze substrate, and only a cell with a `locationName` whose location holds an item, is written.
 * ⛔ PURE, no imports: the app, the NES converter and the CLIs read it.
 */

const MAZE_SUBSTRATE = 'maze';
const OTHER_PREFIX = 'other player: ';

/** The colour of the shared picture, and the symbol where only text fits. */
export const OTHER_PLAYERS_ITEM_LOOK = Object.freeze({ color: '#ffffff', symbol: '?' });

/**
 * The shared picture: the Archipelago logo's shape in one colour (⚖ the maintainer 2026-12-20, picture B). 16×16, a NES
 * cell: the opaque pixels of `frontend/packs/archipelago/art/sheets/ArchipelagoLogo.png`, held to it by a test.
 */
export const OTHER_PLAYERS_ITEM_MARK = Object.freeze([
    '......####......',
    '.....######.....',
    '......####......',
    '.####..##..####.',
    '.#####.##.#####.',
    '######.#########',
    '##...#....#...##',
    '..###......###..',
    '.#####....#####.',
    '######....######',
    '#####.####.#####',
    '.###.######.###.',
    '.###.######.###.',
    '.....######.....',
    '.....######.....',
    '......####......',
]);

/** Draw the shared picture over the cell at (x0, y0), `px` wide. Edges on whole pixels, so no seam between the rows. */
export function drawOtherPlayersItem(ctx, x0, y0, px) {
    const at = (i) => Math.round((i * px) / OTHER_PLAYERS_ITEM_MARK.length);
    ctx.fillStyle = OTHER_PLAYERS_ITEM_LOOK.color;
    OTHER_PLAYERS_ITEM_MARK.forEach((row, y) => {
        for (const run of row.matchAll(/#+/g)) {
            ctx.fillRect(x0 + at(run.index), y0 + at(y), at(run.index + run[0].length) - at(run.index), at(y + 1) - at(y));
        }
    });
}

/** The cell id of another player's item `name`. (An own item with such a name would show the shared picture: not handled.) */
export const otherPlayersItemId = (name) => `${OTHER_PREFIX}${name}`;
export const isOtherPlayersItemId = (id) => typeof id === 'string' && id.startsWith(OTHER_PREFIX);
/** The item's real name, whichever kind of cell id `id` is (logs, records). */
export const placedItemName = (id) => (isOtherPlayersItemId(id) ? id.slice(OTHER_PREFIX.length) : id);

/** location name → `{ id, name, own }` of the item placed there, for one slot. */
function placedItems(rules, p) {
    const out = new Map();
    for (const region of Object.values(rules?.regions?.[p] ?? {})) {
        for (const location of region?.locations ?? []) {
            const item = location?.item;
            if (!location?.name || !item?.name) continue;
            const own = item.player === undefined || item.player === null || String(item.player) === p;
            out.set(location.name, { id: own ? item.name : otherPlayersItemId(item.name), name: item.name, own });
        }
    }
    return out;
}

function placedPayload(payload, placed) {
    if (!Array.isArray(payload?.items)) return payload;
    let rows = null;
    let changed = false;
    const items = payload.items.map((cell) => {
        const at = cell?.locationName ? placed.get(cell.locationName) : undefined;
        if (!at) return cell;
        if (!at.own) (rows ??= {})[at.id] = { id: at.id, kind: 'item', name: at.name, ...OTHER_PLAYERS_ITEM_LOOK };
        if (cell.id === at.id) return cell;
        changed = true;
        return { ...cell, id: at.id };
    });
    if (!changed) return payload;
    return { ...payload, items, ...(rows ? { itemLib: { ...(payload.itemLib ?? {}), ...rows } } : {}) };
}

/** One maze room's `payload` with the items `rules` place in it: a room edited in the Maze Lab, on its way back to play. */
export function placedMazePayload(rules, player, payload) {
    return placedPayload(payload, placedItems(rules, String(player)));
}

/**
 * The level as its DOCUMENT has it, for a recording's level digest: `world` (a room in play) with the room's own items
 * back in the cells `rules` names for `region` (an alias of a shared level has its carrier's). The items are not part of which level a walk was made on, so
 * a recording made before the cells showed the placed items still fits. Returns `world` itself when nothing changes.
 */
export function worldWithOwnItems(world, rules, player, region) {
    const sidecars = rules?.preset_sidecars?.[String(player)] ?? {};
    const entry = sidecars[region];
    const payload = entry?.playable_payload ?? (entry?.shared_world === undefined ? undefined
        : Object.values(sidecars).find((e) => e?.shared_world === entry.shared_world && e.playable_payload)?.playable_payload);
    const own = new Map();
    for (const cell of Array.isArray(payload?.items) ? payload.items : []) {
        if (cell?.locationName && cell.id !== undefined) own.set(cell.locationName, cell.id);
    }
    let changed = false;
    const items = new Map([...(world?.items ?? [])].map(([key, id]) => {
        const name = world.itemLocationNames?.get(key);
        if (!own.has(name) || own.get(name) === id) return [key, id];
        changed = true;
        return [key, own.get(name)];
    }));
    if (!changed) return world;
    const shown = new Set(items.values());
    const itemLib = Object.fromEntries(Object.entries(world.itemLib ?? {}).filter(([id]) => !isOtherPlayersItemId(id) || shown.has(id)));
    return { ...world, items, itemLib };
}

/**
 * @param {object} rules   a rules.json document
 * @param {string|number} player
 * @returns {object} `rules` itself when no maze cell changes, else a copy that shares everything but those cells
 */
export function rulesWithPlacedMazeItems(rules, player) {
    const p = String(player);
    const sidecars = rules?.preset_sidecars?.[p];
    if (!sidecars || typeof sidecars !== 'object') return rules;
    let placed = null;
    let out = null;
    for (const [region, entry] of Object.entries(sidecars)) {
        if (entry?.substrate !== MAZE_SUBSTRATE || !Array.isArray(entry.playable_payload?.items)) continue;
        placed ??= placedItems(rules, p);
        const payload = placedPayload(entry.playable_payload, placed);
        if (payload !== entry.playable_payload) (out ??= { ...sidecars })[region] = { ...entry, playable_payload: payload };
    }
    return out ? { ...rules, preset_sidecars: { ...rules.preset_sidecars, [p]: out } } : rules;
}
