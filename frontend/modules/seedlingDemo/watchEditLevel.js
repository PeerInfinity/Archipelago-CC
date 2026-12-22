/**
 * ⛓ lab-edit-level-picker (⚖ the maintainer 2026-12-10, f9883018: *"I want to have a way to select a level from the UI, not
 * just from the URL."*) — the level box the EDIT arm shares with SOLVE/MANUAL, as pure functions.
 *
 * ⛔ IT IMPORTS NOTHING. `watchViewer.js` owns the DOM and the session; this owns the decisions, so a vitest can hold
 * them without a page:
 *  · `neighbourLevel` / `edgeSentence` — the ◀ ▶ walk over the atlas's levels, MOVED here verbatim from the boot
 *    panel's `stepLevel`, which now calls them: one walk for both arms.
 *  · `atlasBaseTag` — the base `?source=edit&level=N` opens; the launch line and the picker both build it here.
 *  · `discardPrompt` — the maintainer's confirm text, approved as worded (Q2 "Ask first").
 *  · `roomDirtyOf` — what "unsaved edits" means: changed since the open or the last room download (594d8e4c).
 *  · `pickLevel` — the order of a pick: same level → nothing; dirty → ask; open; only a SUCCESSFUL open writes the URL.
 */

/**
 * The level ◀ (dir < 0) or ▶ (dir > 0) steps to. A level NOT in the atlas (a generated room is nobody's neighbour)
 * steps to the first (▶) or the last (◀) one; past either end is `undefined`.
 * @param {number[]} atlasLevels  the atlas's levels, ascending
 * @param {number} here
 * @param {number} dir
 * @returns {number|undefined}
 */
export function neighbourLevel(atlasLevels, here, dir) {
    const at = atlasLevels.indexOf(here);
    return at === -1
        ? (dir > 0 ? atlasLevels[0] : atlasLevels[atlasLevels.length - 1])
        : atlasLevels[at + dir];
}

/** The sentence ◀ at the first level / ▶ at the last one shows (the boot panel's, unchanged). */
export function edgeSentence(atlasLevels, here, dir) {
    return `level ${here} is the ${dir > 0 ? 'last' : 'first'} `
        + `level this atlas holds (${atlasLevels.length} of them), so there is no `
        + `${dir > 0 ? 'next' : 'previous'} one`;
}

/** The base `?source=edit&level=N` opens: the COMMITTED ATLAS's room N. */
export function atlasBaseTag(setId, level) {
    return { kind: 'atlas', set_id: setId, level };
}

/** ⚖ the maintainer f9883018 Q2, exactly as approved. */
export function discardPrompt(here, wanted) {
    return `Level ${here} has unsaved edits. Discard them and open level ${wanted}?`;
}

/** ⚖ the maintainer 2026-12-21, exactly as approved: the same question at the SOURCE menu. */
export function discardForSourcePrompt(here) {
    return `Level ${here} has unsaved edits. Discard them and change the source?`;
}

/** ⚖ the maintainer 2026-12-21, exactly as approved: the same question for a level in the LOAD box. */
export function discardForLoadPrompt(here) {
    return `Level ${here} has unsaved edits. Discard them and load this level?`;
}

/** ⚖ the maintainer 2026-12-21, exactly as approved: the same question for a room of the held set. */
export function discardForRoomPrompt(here, room) {
    return `Level ${here} has unsaved edits. Discard them and open room ${room}?`;
}

/**
 * The address bar after level `level` opened: `level` set, every other key kept (`iframeId`/`hostOrigin` included).
 * The caller hands it to `history.replaceState`, so a pick adds no history entry.
 * @param {string} search  `location.search`, with or without its `?`
 * @returns {string} without the `?`
 */
export function searchWithLevel(search, level) {
    const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    q.set('level', String(level));
    return q.toString();
}

/**
 * ⚖ the maintainer 2026-12-11 (594d8e4c, "No, unless edited since"): a room DOWNLOAD (the PAYLOAD or the OEL) keeps the edits,
 * so the room is unsaved only when its edit list now differs from the list at the last download (`[]` when the room
 * was opened). Compared by VALUE, so an undo back to the downloaded list is clean again, and a redo onto it too.
 * @param {ReadonlyArray<object>} ops  the session's edit list now
 * @param {ReadonlyArray<object>} keptOps  the edit list at the last room download (or `[]` at the open)
 * @returns {boolean}
 */
export function roomDirtyOf(ops, keptOps) {
    return JSON.stringify(ops) !== JSON.stringify(keptOps);
}

/**
 * One pick of level `wanted` while level `here` is open.
 * @param {{here: number|null, wanted: number, dirty: boolean, confirm: (text: string) => boolean,
 *          open: (level: number) => boolean, writeUrl: (level: number) => void}} p
 * @returns {'same'|'kept'|'refused'|'opened'}  `kept`: the reader cancelled; `refused`: the open said no
 */
export function pickLevel({ here, wanted, dirty, confirm, open, writeUrl }) {
    if (here === wanted) return 'same';
    if (dirty && !confirm(discardPrompt(here, wanted))) return 'kept';
    if (!open(wanted)) return 'refused';
    writeUrl(wanted);
    return 'opened';
}
