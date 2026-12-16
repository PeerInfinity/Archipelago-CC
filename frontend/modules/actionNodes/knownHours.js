/**
 * actionNodes/knownHours — **THE CASE DECIDES WHEN A NODE'S HOURS SHOW** (slice AN-HOURS-1). Display only.
 *
 * ⚖ the maintainer 2026-12-06: *"I would like to set up a way for the case data to decide if and when to show the hours for
 * each node."* Ruled: show a window's hours once the paper that states them is held ("When its paper is held"); before
 * that, a node outside its window is refused as "not now", with no reason, and the click does not wait for it ("Say
 * 'not now', no wait"); an `after` reason is hidden the same way ("Hide 'after' reasons too"). Label grouping was
 * withdrawn ("Decide later"): visits that share a label stay separate nodes.
 *
 * The data is the case export's (the mystery game's `docs/case-format.md` § visits.json, `delivery.box: "learnt"`):
 * `window.told_in` and `after_told_in`, each a paper id or null (the main story: known from the start). The compiler
 * carries them, mapped to the boons that give those papers, into `action_nodes[p].mystery.box` (`boxOf` in
 * mysteryCaseLogic.js, `actionNodesBlockOf`):
 *
 *     "box": { "kind": "learnt", "told": { "<node id>": { "window": "<boon id>" | null, "after": "<boon id>" | null } } }
 *
 * A key is there only when the export has the field; absent or null = shown, as today. A world with no `box` (every
 * world but a learnt case's) shows everything exactly as before.
 *
 * ⛔ NOT LOGIC. `actionModel.whyNot`, the compiled rules, the bot's plans and the planner's plans never read this. It
 * changes only what a player is told and the click's auto-wait: with the window hidden an early node is refused, not
 * waited for. A wait queued by other means (the Loops API, `wait` entry) still lets the act start in its window.
 * Once the paper is held the node behaves exactly as it did before this slice, auto-wait included.
 *
 * Pure: no registry, no DOM, no I/O.
 */

/** The one new player-visible text (the maintainer's "not now"), and its refusal code. */
export const NOT_NOW = Object.freeze({ code: 'not-now', text: 'not now' });

/** Nothing hidden: the answer for every node of a world without a learnt box. */
export const SHOWN = Object.freeze({ window: false, after: false });

/**
 * The told table of a block, by node id, with each boon id resolved to its ITEM name (the inventory's key):
 * `Map(nodeId → {window?: itemName|null, after?: itemName|null})`, or null when the block has no learnt box.
 * @param {object} block - `action_nodes[p]`
 */
export function toldOfBlock(block) {
    const box = block?.mystery?.box;
    if (!box || box.kind !== 'learnt' || !box.told || typeof box.told !== 'object') return null;
    const itemOfBoon = new Map(Object.entries(block.boosts ?? {}).map(([item, b]) => [b?.boon_id ?? item, item]));
    const item = (boon) => (boon === null ? null : (itemOfBoon.get(boon) ?? boon));
    const out = new Map();
    for (const [nodeId, t] of Object.entries(box.told)) {
        const row = {};
        if (t && Object.hasOwn(t, 'window')) row.window = item(t.window);
        if (t && Object.hasOwn(t, 'after')) row.after = item(t.after);
        out.set(nodeId, Object.freeze(row));
    }
    return out;
}

/**
 * What is hidden of node `nodeId` now: `{window, after}`, each true while its paper is told in a paper not held, or
 * always when it is told nowhere (`false`, AN-EFFECTS-1: a need for an effect the case never says).
 * @param {Map|null} told - `toldOfBlock(…)`
 * @param {string} nodeId
 * @param {(item: string) => boolean} isHeld - the paper's item is held (the inventory)
 */
export function hiddenOf(told, nodeId, isHeld) {
    const t = told?.get(nodeId);
    if (!t) return SHOWN;
    // AN-EFFECTS-1: `false` = told nowhere (a need for an effect with no `after_told_in`): never said.
    const hidden = (item) => item === false || (typeof item === 'string' && !isHeld(item));
    return { window: hidden(t.window), after: hidden(t.after) };
}

/**
 * A refusal as a player is told it. `why` is `actionModel.whyNot`'s answer (or null); `wait` the wait the node would
 * take first. Window hidden: too late, or early (a wait the click would add) → "not now". `after` hidden: not reached
 * → "not now". Otherwise `why` unchanged.
 * @param {{code: string, text: string}|null} why
 * @param {{window: boolean, after: boolean}} hidden
 * @param {number} [wait=0]
 */
export function maskWhy(why, hidden, wait = 0) {
    if (hidden?.after && why?.code === 'not-reached') return NOT_NOW;
    if (hidden?.window && (why?.code === 'too-late' || (wait > 0 && (why === null || why.code === 'mana')))) return NOT_NOW;
    return why;
}
