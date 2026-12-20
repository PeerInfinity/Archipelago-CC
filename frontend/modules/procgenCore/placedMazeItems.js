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
 *   is returned as it is, the same object.
 *
 * ANOTHER PLAYER'S ITEM may have the name of one of this player's own items, so its name is never the cell's id: the
 * id is `otherPlayersItemId(name)`, which no rule, gate or item table names, and the room's `itemLib` gets a row for
 * it that keeps the real `name`. Every such row has the same colour and symbol: one picture for all of them.
 *
 * Only a room of the maze substrate, and only a cell with a `locationName` whose location holds an item, is written.
 * ⛔ PURE, no imports: the app, the NES converter and the CLIs read it.
 */

const MAZE_SUBSTRATE = 'maze';
const OTHER_PREFIX = 'other player: ';

/** The shared picture: white and "?" (a letter would read as an item whose name starts with it). */
export const OTHER_PLAYERS_ITEM_LOOK = Object.freeze({ color: '#ffffff', symbol: '?' });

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
