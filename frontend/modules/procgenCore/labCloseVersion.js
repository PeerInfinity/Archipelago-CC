/**
 * procgenCore/labCloseVersion — **WHICH LIBRARY VERSION A ROOM CLOSE SAVED, AND WHAT THE APP SAYS ABOUT IT**
 * (document library B7, trimmed: ⚖ the maintainer 2026-12-02 "Just the 'Play it' button").
 *
 * Pure: no DOM, no IndexedDB. A game panel's Edit ▸ hands a room to a lab; the lab's close comes back as the
 * folded RECORD only (`labRoomEditor.js`: `onSave(record)`), and the lab's own writer files the close as a numbered
 * version a moment LATER, in its worker. So the app names "the version this close saved" by CONTENT:
 *
 *   · THE MATCH (`closeVersionOf`): a numbered version, saved because of a room close, at or after the moment the
 *     room was handed over, whose `set` member carries the edited set's content hash. Several → the EARLIEST (the
 *     first close after the hand-over). The member is content-addressed (the library recomputes the hash on every
 *     `get`), so a match plays exactly the rooms the reader closed, and nothing older than the hand-over is named.
 *   · A WON'T-PLAY DRAFT with that hash since the hand-over means the lab can never make a version of this content
 *     (an invalid set at a save point is a won't-play draft, never a version): said by name.
 *   · Anything else is `none` (not saved yet, or not saved at all); the caller looks again, then says so.
 *
 * The rows are built by the Lab sets list's own builder (`labSetList.labSetRowsOf`), so a version is described
 * here exactly as the list describes it.
 *
 * ⛔ GAME-NEUTRAL: nothing here names a substrate or a game.
 */
import { labSetRowsOf } from './labSetList.js';

/** The save point a room close files (the lab writers' `SAVE_POINT_OF_WHY.close`). */
export const CLOSE_SAVE_POINT = 'room-close';

/** When the app reads the library after a close (ms after it): one chain, about 16 s in all. */
export const CLOSE_LOOKUP_DELAYS_MS = Object.freeze([250, 500, 1000, 2000, 4000, 8000]);

const setHashOf = (row) => (row.members ?? []).find((m) => m.role === 'set')?.content_hash ?? null;

/**
 * The version a close saved, from the library's `inventory().lineages` and each lineage's `entriesOf` entries.
 * @param {Array<{lineage_id: string, label?: string|null}>} lineages
 * @param {Map<string, object[]>} entriesByLineage
 * @param {{setHash: string, since: number}} close  the edited set's content hash; when the room was handed over
 * @returns {{status: 'version', lineage_id: string, label: string, entry_id: string, seq: number, saved_at: number}
 *   | {status: 'wont-play', lineage_id: string, why: string} | {status: 'none'}}
 */
export function closeVersionOf(lineages, entriesByLineage, { setHash, since }) {
    if (typeof setHash !== 'string' || !setHash) return { status: 'none' };
    const at = Number.isFinite(since) ? since : Infinity;
    const versions = [];
    let wontPlay = null;
    for (const row of labSetRowsOf(lineages, entriesByLineage)) {
        for (const v of row.versions) {
            if (v.saved_at < at || setHashOf(v) !== setHash) continue;
            if (!v.draft && Number.isInteger(v.seq) && v.saved_because === CLOSE_SAVE_POINT) {
                versions.push({ row, v });
            } else if (v.draft && v.wontPlay && !wontPlay) {
                wontPlay = { status: 'wont-play', lineage_id: row.lineage_id, why: v.wontPlay };
            }
        }
    }
    if (versions.length) {
        versions.sort((a, b) => a.v.saved_at - b.v.saved_at || a.v.seq - b.v.seq
            || (a.v.entry_id < b.v.entry_id ? -1 : a.v.entry_id > b.v.entry_id ? 1 : 0));
        const { row, v } = versions[0];
        return { status: 'version', lineage_id: row.lineage_id, label: row.label, entry_id: v.entry_id, seq: v.seq,
            saved_at: v.saved_at };
    }
    return wontPlay ?? { status: 'none' };
}

/** Seconds the whole look-up waits, for the sentence that says it found nothing. */
export const closeLookupSeconds = (delays = CLOSE_LOOKUP_DELAYS_MS) => Math.ceil(delays.reduce((a, b) => a + b, 0) / 1000);

/**
 * The sentences (the game panel's offer line and its log). `head` is "Edit ▸ the lab closed room N of <set>".
 */
export const PLAY_IT = Object.freeze({
    head: (room, setId) => `Edit ▸ the lab closed room ${room} of ${setId}`,
    looking: (head) => `${head}. Looking for the version it saved…`,
    offer: (head, found) => `${head}: saved as version ${found.seq} of "${found.label}" —`,
    offerLog: (head, found) => `${head}: saved as version ${found.seq} of "${found.label}" — press Play it beside Edit ▸ to play it.`,
    unavailable: (head, why) => `${head}: NOT offered — the library is unavailable (${why}), so the saved version cannot be read here.`,
    wontPlay: (head, why) => `${head}: NOT offered — the lab saved this edit only as a draft that won't play: ${why}.`,
    notFound: (head, seconds) => `${head}: NOT offered — saved, but its version isn't in the library yet (looked for `
        + `${seconds} s): open Presets ▸ Lab sets to look again. If the lab's line under its set editor says "NOT saved", `
        + 'it was not saved.',
    stale: (head) => `${head}: NOT offered — another load replaced this game since Edit ▸ was pressed.`,
    loading: (found) => `Loading version ${found.seq} of "${found.label}"… (the game restarts on its rules)`,
    loaded: (name) => `Loaded ${name}.`,
    notLoaded: (why) => `NOT loaded — ${why}`,
    pressStale: 'another load replaced this game since this version was offered',
});
