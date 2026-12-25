/**
 * gameState/pathEntry — a queue entry is never changed in place: whoever shows the path may have frozen it
 * (`regionViewState.js`). It is replaced, and `originalOf` tells which entry the new one stands for.
 */
const originals = new WeakMap();

/** The entry as it was first put into the path. */
export const originalOf = (entry) => originals.get(entry) ?? entry;

/** A copy with `patch` on it (a field set to undefined is taken off), standing for the same entry. */
export function patchedEntry(entry, patch) {
    const copy = { ...entry, ...patch };
    for (const [key, value] of Object.entries(patch)) if (value === undefined) delete copy[key];
    originals.set(copy, originalOf(entry));
    return copy;
}
