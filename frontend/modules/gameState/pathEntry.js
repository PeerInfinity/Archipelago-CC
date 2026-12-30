/**
 * gameState/pathEntry — a queue entry is never changed in place: whoever shows the path may have frozen it
 * (`regionViewState.js`). It is replaced, and `originalOf` tells which entry the new one stands for.
 */
const originals = new WeakMap();

/** The entry as it was first put into the path. */
export const originalOf = (entry) => originals.get(entry) ?? entry;

const stepIds = new WeakMap();
let lastStepId = 0;

/**
 * The id of the step this entry stands for: given once, and kept through every edit. It stands beside the entry and is no field of
 * it, so a copy made by `{...entry}` (`getActionQueue`) is another step: ask with the path's own entry.
 */
export function stepIdOf(entry) {
    const first = originalOf(entry);
    if (!stepIds.has(first)) stepIds.set(first, ++lastStepId);
    return stepIds.get(first);
}

/** The entries as steps of one path: an entry that is in the list twice is two steps, the second one a copy. */
export function asSteps(entries) {
    const seen = new Set();
    return entries.map((entry) => {
        const first = originalOf(entry);
        if (seen.has(first)) return { ...entry };
        seen.add(first);
        return entry;
    });
}

/** A copy with `patch` on it (a field set to undefined is taken off), standing for the same entry. */
export function patchedEntry(entry, patch) {
    const copy = { ...entry, ...patch };
    for (const [key, value] of Object.entries(patch)) if (value === undefined) delete copy[key];
    originals.set(copy, originalOf(entry));
    return copy;
}
