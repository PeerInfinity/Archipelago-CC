/**
 * recordedLevelSet — which level set a game recording may name (seedling fidelity L110 landing).
 *
 * A witness names the delivered set it was recorded on, all 116 rooms under one id, and its test asks for today's id. A new
 * row of `seedlingSetPatches` moves that id for every recording, whichever rooms it visits. So the test asks for the id a
 * recording is VALID under: today's, or that of an earlier state of the table (rows are only ever appended) when
 *   · the set REBUILT on that state has exactly the id the recording names (no list of old ids is kept anywhere);
 *   · nothing of the set outside its rooms differs from today's;
 *   · no room in the recording's own trace, pass-throughs included, differs in anything from today's.
 * Every other answer is today's id, which the test's compare then refuses; so is a trace that names no level for a row.
 *
 * ⚠ This judges the recording's LABEL. What holds the rooms to the game is the other half of each witness test: the model
 * replays the tape on TODAY's rooms and is compared with the recorded rows tick by tick.
 */
import { SEEDLING_SET_PATCHES } from './seedlingSetPatches.js';

/**
 * The levels of a trace, or null when it has no row or a row without one. A row is `{level, …}` or the probes' drained
 * `[t, level, x, y, …]`.
 */
export function levelsOfTrace(trace) {
    if (!Array.isArray(trace) || trace.length === 0) return null;
    const levels = new Set(trace.map((row) => (Array.isArray(row) ? row[1] : row?.level)));
    return [...levels].every((l) => Number.isInteger(l)) ? levels : null;
}

/**
 * All of a set but its rooms and what only restates them: its id and content hash, the patches' names, and the id and hash of
 * the set it was derived from.
 */
function outsideTheRooms(set) {
    const { rooms: _rooms, set_id: _id, provenance, ...rest } = set;
    const { patches: _patches, content_hash: _hash, derived_from: from, ...origin } = provenance ?? {};
    const { set_id: _fromId, content_hash: _fromHash, ...source } = from ?? {};
    return JSON.stringify({ ...rest, origin, source });
}

/** The rooms of two sets that differ, by level. */
export function roomsApart(a, b) {
    const text = (set) => new Map(set.rooms.map((r) => [r.id, JSON.stringify(r)]));
    const [x, y] = [text(a), text(b)];
    return new Set([...new Set([...x.keys(), ...y.keys()])].filter((id) => x.get(id) !== y.get(id)));
}

/**
 * `build(patches)` -> the set a witness is played on (a staged shape stages it). Returns a function from a recording's
 * named id and its per-tick trace to the id its test should expect.
 */
export function recordedSetIds(build) {
    const sets = new Map(); // rows kept -> the set built on them
    const at = (n) => {
        if (!sets.has(n)) sets.set(n, build(SEEDLING_SET_PATCHES.slice(0, n)));
        return sets.get(n);
    };
    return (recordedId, trace) => {
        const now = at(SEEDLING_SET_PATCHES.length);
        if (recordedId === now.set_id) return now.set_id;
        for (let n = SEEDLING_SET_PATCHES.length - 1; n >= 0; n -= 1) {
            if (at(n).set_id !== recordedId) continue;
            const levels = levelsOfTrace(trace);
            if (!levels || outsideTheRooms(at(n)) !== outsideTheRooms(now)) return now.set_id;
            const apart = roomsApart(at(n), now);
            return [...levels].some((l) => apart.has(l)) ? now.set_id : recordedId;
        }
        return now.set_id;
    };
}
