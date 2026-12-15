/**
 * actionNodes/loopRecord — **WHAT LED TO EACH COMPLETION** (AN-TIME-3, ⚖ the maintainer 2026-11-25: "for each completed action,
 * store the actions that were performed in the loop where that action was first completed … optionally, also … where
 * the action was most recently completed").
 *
 * Pure data, no DOM, no runtime: the runtime (`actionNodesRuntime.js`) feeds it what HAPPENED (a performance, a wait,
 * inside or outside Loop mode — never the Loops queue's plan) and saves it with the "completed before" set.
 *
 *   - **A loop's log** (`logs[<loop>]` = `{steps, total}`): its steps in order. An act step is
 *     `{node, start, end, check?, learned?}`, a wait `{wait, start, end}`, a move (AN-EXITS-1) `{exit, start, end}`
 *     (`exit` the exit node's id; clock units: the world's clock, or the pool
 *     spent in an untimed world). A node's results are NOT stored: they are the graph's, read at render; a step keeps
 *     only what varies (the check it sent, the flags it taught first). Each log keeps its first `LOOP_LOG_CAP` steps;
 *     `total` counts them all.
 *   - **A node's record** (`records[<node>]` = `{first, latest}`): each a reference `{loop, idx}` into a log, `idx` the
 *     node's FIRST completion in that loop. Its prefix is `steps[0..idx]` (design § 5 reading (a): the loop's whole
 *     prefix, waits included). `first` is set once; `latest` moves on the node's first completion in each later loop.
 *     A completion past the cap keeps its own step inline (`step`) and the prefix says how many were not kept.
 *   - **Normalised**: one log per loop, shared by every reference into it; `prune` drops the logs no reference (and not
 *     the current loop) needs. So `latest` costs nothing unless its loop differs from `first`'s. Bound: at most
 *     min(2 × nodes, loops played) logs of at most `LOOP_LOG_CAP` steps.
 */

/** The most steps a loop's log keeps. */
export const LOOP_LOG_CAP = 100;

/** An empty record state `{logs, records}` (plain objects: it is saved as JSON). */
export function emptyLoopRecords() {
    return { logs: {}, records: {} };
}

/**
 * Append a step to loop `loop`'s log. Returns its index in the loop (counting steps past the cap).
 * @param {{logs: object}} state
 * @param {number} loop
 * @param {object} step - `{node, start, end, check?, learned?}` or `{wait, start, end}`
 * @param {number} [cap]
 */
export function appendStep(state, loop, step, cap = LOOP_LOG_CAP) {
    const log = state.logs[loop] ?? (state.logs[loop] = { steps: [], total: 0 });
    const idx = log.total;
    if (log.steps.length < cap) log.steps.push(step);
    log.total += 1;
    return idx;
}

/**
 * Node `nodeId` was completed by step `idx` of loop `loop`. Sets `first` (once) and `latest` (on the first completion
 * in a loop other than the one it already names). Returns true when a reference changed.
 */
export function recordCompletion(state, nodeId, loop, idx, step = null, cap = LOOP_LOG_CAP) {
    const ref = { loop, idx };
    if (idx >= cap && step) ref.step = step;
    const rec = state.records[nodeId];
    if (!rec) {
        state.records[nodeId] = { first: ref, latest: { ...ref } };
        return true;
    }
    if (rec.latest?.loop === loop) return false;
    rec.latest = ref;
    return true;
}

/**
 * The prefix a reference names: `{loop, steps, omitted}` — the loop's steps up to and including the completing one;
 * `omitted` steps between the cap and it were not kept (the completing step is then the inline one). Null when the
 * log is gone (a v1 save, or pruned).
 */
export function prefixOf(state, ref) {
    if (!ref) return null;
    const log = state.logs[ref.loop];
    if (!log) return null;
    if (ref.idx < log.steps.length) return { loop: ref.loop, steps: log.steps.slice(0, ref.idx + 1), omitted: 0 };
    if (!ref.step) return null;
    return { loop: ref.loop, steps: [...log.steps, ref.step], omitted: ref.idx - log.steps.length };
}

/** A node's record as prefixes: `{first, latest}` (`latest` null when it is the same loop as `first`), or null. */
export function recordOf(state, nodeId) {
    const rec = state.records[nodeId];
    if (!rec) return null;
    const first = prefixOf(state, rec.first);
    const latest = rec.latest && rec.latest.loop !== rec.first?.loop ? prefixOf(state, rec.latest) : null;
    return { first, latest, firstLoop: rec.first?.loop ?? null, latestLoop: rec.latest?.loop ?? null };
}

/** Drop the logs no reference names, except the current loop's. Mutates and returns `state`. */
export function prune(state, currentLoop) {
    const keep = new Set([String(currentLoop)]);
    for (const rec of Object.values(state.records)) {
        if (rec.first) keep.add(String(rec.first.loop));
        if (rec.latest) keep.add(String(rec.latest.loop));
    }
    for (const loop of Object.keys(state.logs)) if (!keep.has(loop)) delete state.logs[loop];
    return state;
}

const isStep = (s) => s && typeof s === 'object' && Number.isFinite(s.start) && Number.isFinite(s.end)
    && (typeof s.node === 'string' || typeof s.exit === 'string' || Number.isFinite(s.wait));
const isRef = (r) => r && Number.isInteger(r.loop) && r.loop > 0 && Number.isInteger(r.idx) && r.idx >= 0;

/**
 * Read saved `{records, logs}` (a v2 save), keeping only what is well formed and names a node of this world. A v1 save
 * (no `records`) gives an empty state.
 * @param {object|null} saved
 * @param {Set<string>} nodeIds
 */
export function parseLoopRecords(saved, nodeIds) {
    const state = emptyLoopRecords();
    for (const [loop, log] of Object.entries(saved?.logs ?? {})) {
        if (!/^[1-9]\d*$/.test(loop) || !Array.isArray(log?.steps) || !log.steps.every(isStep)) continue;
        if (log.steps.some((s) => typeof s.node === 'string' && !nodeIds.has(s.node))) continue;
        state.logs[loop] = { steps: log.steps, total: Math.max(log.steps.length, Number.isInteger(log.total) ? log.total : 0) };
    }
    for (const [id, rec] of Object.entries(saved?.records ?? {})) {
        if (!nodeIds.has(id) || !isRef(rec?.first)) continue;
        state.records[id] = { first: rec.first, latest: isRef(rec.latest) ? rec.latest : { ...rec.first } };
    }
    return state;
}

/**
 * A prefix as display lines: `[{kind: 'act'|'move'|'wait'|'omitted', text, time, me?, check?}]` (a move's text is its
 * exit node's name, through `nameOf`).
 * @param {object|null} prefix - `prefixOf`
 * @param {object} fmt
 * @param {(nodeId: string) => string} fmt.nameOf
 * @param {(units: number) => string} fmt.clock   - a clock reading ("12:00"), or null in an untimed world
 * @param {(units: number) => string} fmt.amount  - an amount of the pool ("1 h", "5 mana")
 */
export function prefixLines(prefix, { nameOf, clock, amount }) {
    if (!prefix) return [];
    const time = (s) => (clock ? `${clock(s.start)}–${clock(s.end)}` : amount(s.end - s.start));
    const lines = [];
    const last = prefix.steps.length - 1;
    prefix.steps.forEach((s, i) => {
        if (i === last && prefix.omitted > 0) lines.push({ kind: 'omitted', text: `… ${prefix.omitted} earlier step${prefix.omitted === 1 ? '' : 's'} not kept`, time: '' });
        if (typeof s.node === 'string') {
            lines.push({ kind: 'act', text: nameOf(s.node), time: time(s), me: i === last, ...(s.check ? { check: true } : {}) });
        } else if (typeof s.exit === 'string') {
            lines.push({ kind: 'move', text: nameOf(s.exit), time: time(s) });
        } else {
            lines.push({ kind: 'wait', text: 'wait', time: clock ? `${time(s)} (${amount(s.wait)})` : amount(s.wait) });
        }
    });
    return lines;
}

// ── The mystery record (AN-REC-1) ────────────────────────────────────────

/**
 * ⚖ the maintainer 2026-12-03 (Q2): **EVERY LOOP IS KEPT** for a world whose case has a typed present (`mystery.present`):
 * the visits of each loop played, as `{<loop>: [[visit, at], …]}` (a visit is a node id, which is the case's visit id;
 * `at` the step's `start`, the unit of the day it began at). Separate from the step logs above, which keep their prune
 * and cap: nothing here is pruned. The agreed later pruning, if the list's growth becomes a problem, is the design's
 * option B (keep the first loop of each visit and of each (visit, unit), plus the present one); it is NOT built.
 * Size, measured for a noon-bell-sized day (4 visits a loop): 58–67 bytes a loop, ~0.67 MB for 10,000 loops.
 */

/** Note visit `nodeId`, begun at `start`, in loop `loop`. Mutates and returns `visits`. */
export function appendMysteryVisit(visits, loop, nodeId, start) {
    (visits[loop] ??= []).push([nodeId, start]);
    return visits;
}

/**
 * AN-EXITS-1: note a MOVE to region `region` (its id, the case's), begun at `start`, in loop `loop`, after `k` visits
 * of that loop: `{<loop>: [[region, at, k], …]}`, kept apart from the visits (a move is never a visit and gives no
 * paper) and merged into the record in act order (`mysteryRecordOf`). Mutates and returns `moves`.
 */
export function appendMysteryMove(moves, loop, region, start, k) {
    (moves[loop] ??= []).push([region, start, k]);
    return moves;
}

/**
 * Read a saved visit list (`mysteryVisits` of a v2 save), keeping only well-formed pairs naming a node of this world.
 * @param {object|null} saved
 * @param {Set<string>} nodeIds
 */
export function parseMysteryVisits(saved, nodeIds) {
    const visits = {};
    for (const [loop, pairs] of Object.entries(saved ?? {})) {
        if (!/^[1-9]\d*$/.test(loop) || !Array.isArray(pairs)) continue;
        const kept = pairs.filter((p) => Array.isArray(p) && p.length === 2 && nodeIds.has(p[0]) && Number.isFinite(p[1]));
        if (kept.length) visits[loop] = kept;
    }
    return visits;
}

/**
 * Read a saved move list (`mysteryMoves`, AN-EXITS-1), keeping only well-formed triples naming a region of this world.
 * @param {object|null} saved
 * @param {Set<string>} regionIds
 */
export function parseMysteryMoves(saved, regionIds) {
    const moves = {};
    for (const [loop, rows] of Object.entries(saved ?? {})) {
        if (!/^[1-9]\d*$/.test(loop) || !Array.isArray(rows)) continue;
        const kept = rows.filter((m) => Array.isArray(m) && m.length === 3 && regionIds.has(m[0]) && Number.isFinite(m[1])
            && Number.isInteger(m[2]) && m[2] >= 0);
        if (kept.length) moves[loop] = kept;
    }
    return moves;
}

/**
 * The record a typed mystery page takes (`mystery:state.record`): `[{loop, actions: [{visit, at} | {move, at}]}]`, one
 * entry for EVERY loop from 1 to `currentLoop` in ascending order, the present loop included; a loop with no act is
 * sent as `actions: []`. AN-EXITS-1: a loop's moves (`moves`, each after `k` of its visits) go in act order: before
 * visit `k`, in the order they were made. An `at` that is not a whole unit of the day (`0 ≤ at < day`) is dropped:
 * the page cannot date it. Pure: fresh objects every call.
 * @param {object} visits - `{<loop>: [[visit, at], …]}`
 * @param {number} currentLoop
 * @param {{day: number, moves?: object}} opts - the day's length in units; the moves, `{<loop>: [[region, at, k], …]}`
 */
export function mysteryRecordOf(visits, currentLoop, { day, moves = {} }) {
    const dated = (at) => Number.isInteger(at) && at >= 0 && at < day;
    const record = [];
    for (let loop = 1; loop <= currentLoop; loop++) {
        const vs = visits?.[loop] ?? [];
        const ms = moves?.[loop] ?? [];
        const actions = [];
        const movesBefore = (k) => {
            for (const [move, at, kk] of ms) if (kk === k && dated(at)) actions.push({ move, at });
        };
        vs.forEach(([visit, at], k) => {
            movesBefore(k);
            if (dated(at)) actions.push({ visit, at });
        });
        for (const [move, at, kk] of ms) if (kk >= vs.length && dated(at)) actions.push({ move, at });
        record.push({ loop, actions });
    }
    return record;
}
