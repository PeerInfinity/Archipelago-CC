/**
 * lab-small-things (⚖ the maintainer 2026-12-24) — HOW THE MAZE LAB'S LISTS SHOW AN ITEM, A DOOR OR A LOCK: its name, then its id in
 * brackets, "Red Key (key_red)". The id alone when there is no name, or the name is the id.
 *
 * ⛓ The name is the one the room's own item or obstacle library holds. ⛔ LABELS ONLY: a list's value stays the id, and the lab's
 * sentences, REPORT and the rules say the id, which is why it is shown here.
 */
export function nameWithId(lib, id) {
    const name = Object.hasOwn(lib ?? {}, id) ? lib[id]?.name : null;
    return typeof name === 'string' && name.trim() !== '' && name !== id ? `${name} (${id})` : id;
}

/** Items as a select's choices. */
export const itemChoicesOf = (world, items) => items.map((id) => ({ value: id, label: nameWithId(world?.itemLib, id) }));
