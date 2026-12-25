/**
 * A recording waits for the key it has just taken (⚖ the maintainer 2026-12-25, 589ab95d): an item comes back from the app a moment
 * after the step onto it, and with a server later still. A step that is refused meanwhile, and that an item could open, is not
 * played yet: the replay stays on it and tries again. Nothing is paid and nothing moves while it waits.
 */
import { copyInventory, actionItems, ropeLatch } from './mazeRoomEngine.js';
import { executeMazeEntry, isExitRefused, isRefused } from './mazeQueueExecutor.js';

/** ⚖ "If nothing comes within 2 seconds, it stops with the message it shows today." */
export const ITEM_WAIT_MS = 2000;

/** `inventory` and every item this room asks for. What only the room itself gives (a held button, a cut rope) is no item. */
function withEveryItem(world, inventory) {
    const buttons = Object.values(world.buttonLib ?? {}), obstacles = Object.values(world.obstacleLib ?? {});
    const made = new Set([...buttons.map((b) => b?.holds), ...obstacles.map((o) => o?.activates)]);
    const asked = [
        ...obstacles.flatMap((o) => [...(o?.clear_set ?? []).flat(), ropeLatch(o)]),
        ...buttons.map((b) => b?.latch?.event),
        ...Object.values(world.actionLib ?? {}).flatMap(actionItems),
    ].filter((name) => name && !made.has(name));
    const out = copyInventory(inventory);
    for (const name of asked) if (!out.has(name)) { if (out instanceof Map) out.set(name, Infinity); else out.add(name); }
    return out;
}

/** Is `entry`, not refused when it was recorded, refused now, and would it go with every item in hand? A wall, a gate and a hazard stay. */
export function anItemCouldOpen(world, state, entry, { inventory, evaluateRule } = {}) {
    if (!world || !state || !entry || isRefused(entry) || isExitRefused(entry)) return false;
    const goes = (inventoryOverride, rule) => executeMazeEntry(world, state, entry,
        { inventoryOverride, clearanceOpts: rule ? { evaluateRule: rule } : undefined }).next !== null;
    return !goes(inventory, evaluateRule) && goes(withEveryItem(world, inventory), () => true);
}

/** When the replays of a panel last took an item. It stays from room to room: the key can be the last thing in one, its door the first in the next. */
export class ItemUnderWay {
    #at = null;

    /** `unheard`: taken in a run that lets nothing else in, so the time begins when that run is over (`heard`). */
    taken({ unheard = false } = {}) { this.#at = unheard ? Infinity : performance.now(); }

    heard() { if (this.#at === Infinity) this.#at = performance.now(); }

    forget() { this.#at = null; }

    /** Can it still come? */
    get pending() { return this.#at !== null && performance.now() - this.#at < ITEM_WAIT_MS; }
}
