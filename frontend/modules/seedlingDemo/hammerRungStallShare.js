/**
 * hammerRungStallShare — ⛓⛓⛓ SEEDLING HAMMER-PHASE L40 CHEST BACKSTOP RACE: THE RUNG's STALL SEARCH SHARES ITS STALL
 * PREFIX (`HAMMER_RUNG_STALL_SHARE`, ON by default since the speed-pit flip).
 *
 * ⚖ The user approved the slice on 2026-12-04 (*"L40 chest backstop race"*): half the ALL+ whole-game walks stop at
 * 18/48 because the L40 chest's retry (seed 1, entry 19, request 19:2) does not finish inside the page's 300 s
 * backstop. The solve is deterministic and hitless; it is a wall-clock race, not a refusal.
 *
 * MEASURED (`CC/docs/cloud-reports/seedling-hammer-l40-chest-speed.md` §3, a CPU profile of that request in node):
 * 69% of the solve's wall is `hammerPhaseRung`'s STALL SEARCH — for each walk offset `at` (the cornered preview's
 * `corner − 1` down to 0) and each hold `ticks` (1 … `maxTicks`), one `previewPressApproach` walk from `at`, every tick
 * of which runs `stepToward`'s survival tree. None of those previewed states is metered (`PREVIEW_METER` counts the
 * walk's previews only), so this wall never shows in the work units the budget reads.
 *
 * ⛔ THE REDUNDANCY, BY CONSTRUCTION. For one `at`, the walk with a hold of `ticks` and the walk with `ticks + 1` drive
 * the SAME first `ticks` stall ticks: the hold point is the state at `at`, and each stall tick is a pure function of
 * (the offset, the state) — the same view, the same `stepToward(view, hold, ∅)`, the same `landsClearOfHammers`, the
 * same in-reach test. The search re-walks that prefix `maxTicks` times.
 *
 * ON: for each `at` the stall is walked ONCE, `maxTicks` ticks deep (`walkStall`, recording the state at the start of
 * every offset). Then:
 *   - a hold of `ticks` walks only its tail: from offset `at + ticks`, from the recorded state there — the tick where
 *     the original walk stops stalling, so the remainder is the original walk's remainder, step for step;
 *   - if the shared stall ENDED at offset `at + j` (reach, lapse, unknown, corner), every hold longer than `j` ends
 *     there too (that offset is inside its stall): the answer for `ticks > j` is the shared walk's. A corner there
 *     corners every longer hold, so the rest of that `at` is skipped — counted in `tried` exactly as if walked.
 *   - ⛓ THE TAILS CONVERGE: MEASURED on the witness, 20,754 of 21,010 tail walks reach, at some offset `o`, a player
 *     state an EARLIER tail of the same ask held at the same `o` — and every earlier tail cornered (the search returns
 *     at the first that does not). From `(o, state)` the walk's tick is a pure function of the two (the same view, the
 *     same strike, the same in-reach test, the stall over), so the later walk corners at the same offset `c` the earlier
 *     one did, provided its own horizon reaches `c`. ⇒ each cornered tail's states are remembered, per ask, as
 *     `(o, state) → c`, and a tail that meets one (`c` inside its horizon) answers that corner without walking on. The
 *     state's key is exact or absent (`exactStateKey`): `-0`, NaN, ±∞ and `undefined` are told apart, top-level
 *     symbol keys (the damage state rides one) are included, and a value that is not a plain object, array, Map or Set
 *     gives NO key — never a hit, only a walk. Two states written with their fields in a different order are two keys:
 *     a miss, never a false hit.
 * The first hold that does not corner is returned, `{at, ticks}` and `end` as the original loop returns them, in the
 * same order; `tried` is the original's count. Nothing is cached across rung asks or across runs.
 *
 * ⛔ Byte-inert by construction: the same states, the same ends, the same order — only fewer re-walks. Rows hold it:
 * the witness request's plan is byte-identical ON vs OFF, and the acceptance batch's md5 ON equals OFF's.
 *
 * ⛓ THE THREAD: read inside `hammerPhaseRung` (solverBot, the press kill's approach), i.e. the page's SOLVE WORKER and
 * node; no main-thread mapper reads it, so the worker's env channel
 * (`?seedlingSolverEnv=SEEDLING_HAMMER_RUNG_STALL_SHARE=0` opts the page's worker out) is the whole page wiring.
 * `withHammerRungStallShare(enabled, fn)` for a row. OFF nothing here is read.
 *
 * ⚖ No single-game constant: the search reads the rung's own bounds and the caller's walk.
 */

/** ⚖ ON by default since the speed-pit flip (the maintainer 2026-12-16, slice `seedling-hammer-flip-speed-pit`); `SEEDLING_HAMMER_RUNG_STALL_SHARE=0` opts a node process out (the page's worker has no `process`, so it is ON there unless the env channel says `=0`). */
export const HAMMER_RUNG_STALL_SHARE = {
    enabled: globalThis.process?.env?.SEEDLING_HAMMER_RUNG_STALL_SHARE !== '0',
};
export const HAMMER_RUNG_STALL_SHARE_DEFAULT = true;

/**
 * The instrument (ON only): `asks` stall searches run, `stalls` shared stall walks (one per `at`), `tails` tail walks,
 * `skipped` holds answered by the shared stall's end without a walk, `known` tails answered by a remembered corner,
 * `unkeyed` states that had no exact key. Nothing reads it but rows and probes.
 */
export const HAMMER_RUNG_STALL_SHARE_COUNTS = { asks: 0, stalls: 0, tails: 0, skipped: 0, known: 0, unkeyed: 0 };

export function resetHammerRungStallShareCounts() {
    Object.assign(HAMMER_RUNG_STALL_SHARE_COUNTS, { asks: 0, stalls: 0, tails: 0, skipped: 0, known: 0, unkeyed: 0 });
}

const PLAIN = new Set([Object.prototype, Array.prototype, null]);
/** A symbol key's identity (two symbols with one description are two keys). */
const SYMBOL_IDS = new Map();

/** One value, exactly, or `null` when it cannot be keyed exactly (a class instance, a function, a nested symbol key). */
function exactValueKey(v, depth = 0) {
    if (v === undefined) return 'u';
    if (v === null) return 'n';
    switch (typeof v) {
    case 'number': return Object.is(v, -0) ? '#-0' : `#${String(v)}`;
    case 'string': return JSON.stringify(v);
    case 'boolean': return v ? 't' : 'f';
    case 'object': break;
    default: return null;
    }
    if (depth > 8) return null;
    if (v instanceof Map || v instanceof Set) {
        const parts = [];
        for (const e of (v instanceof Map ? v.entries() : v.values())) {
            const k = exactValueKey(e, depth + 1);
            if (k === null) return null;
            parts.push(k);
        }
        return `${v instanceof Map ? 'M' : 'S'}[${parts.join(',')}]`;
    }
    const proto = Object.getPrototypeOf(v);
    if (!PLAIN.has(proto)) return null;
    if (Object.getOwnPropertySymbols(v).length) return null;
    if (proto === Array.prototype) {
        const parts = [];
        for (let i = 0; i < v.length; i += 1) {
            const k = exactValueKey(v[i], depth + 1);
            if (k === null) return null;
            parts.push(k);
        }
        return `[${parts.join(',')}]`;
    }
    if (Object.getOwnPropertyNames(v).length !== Object.keys(v).length) return null;
    const parts = [];
    for (const name of Object.keys(v)) {
        const k = exactValueKey(v[name], depth + 1);
        if (k === null) return null;
        parts.push(`${JSON.stringify(name)}:${k}`);
    }
    return `{${parts.join(',')}}`;
}

/**
 * A player state's exact key, or `null`: its own string keys (in order) and its top-level symbol keys (by identity, in order), each value exact (`exactValueKey`); a non-enumerable own property gives no key. Two states with one key are one state field for field.
 */
export function exactStateKey(st) {
    if (st === null || typeof st !== 'object' || Object.getPrototypeOf(st) !== Object.prototype) return null;
    if (Object.getOwnPropertyNames(st).length !== Object.keys(st).length) return null;
    const parts = [];
    for (const name of Object.keys(st)) {
        const k = exactValueKey(st[name], 1);
        if (k === null) return null;
        parts.push(`${JSON.stringify(name)}:${k}`);
    }
    for (const sym of Object.getOwnPropertySymbols(st)) {
        if (!Object.prototype.propertyIsEnumerable.call(st, sym)) return null;
        const k = exactValueKey(st[sym], 1);
        if (k === null) return null;
        if (!SYMBOL_IDS.has(sym)) SYMBOL_IDS.set(sym, SYMBOL_IDS.size);
        parts.push(`@${SYMBOL_IDS.get(sym)}:${k}`);
    }
    return `{${parts.join(',')}}`;
}

/** Run `fn` with `HAMMER_RUNG_STALL_SHARE` set to `enabled`, restoring the previous value (also on a throw). */
export function withHammerRungStallShare(enabled, fn) {
    const was = HAMMER_RUNG_STALL_SHARE.enabled;
    HAMMER_RUNG_STALL_SHARE.enabled = enabled === true;
    try { return fn(); } finally { HAMMER_RUNG_STALL_SHARE.enabled = was; }
}

/**
 * The rung's stall search, sharing the stall prefix. `walk({stall, limit, from, st0, trail})` is the caller's
 * preview walk (`previewPressApproach` with the rung's fixed arguments); `start(at)` the cornered preview's state at
 * offset `at`; `rung` = `{step, maxTicks, horizon}`. Returns what `hammerPhaseRung`'s own loop returns.
 */
export function stallShareSearch({ walk, start, corner, rung }) {
    const { step, maxTicks, horizon } = rung;
    HAMMER_RUNG_STALL_SHARE_COUNTS.asks += 1;
    let tried = 0;
    // (o, state) → the offset the tail that held it cornered at (every tail remembered here cornered)
    const cornered = new Map();
    const keyAt = (o, st) => {
        const k = exactStateKey(st);
        if (k === null) HAMMER_RUNG_STALL_SHARE_COUNTS.unkeyed += 1;
        return k === null ? null : `${o}|${k}`;
    };
    for (let at = corner - 1; at >= 0; at -= step) {
        // the longest hold's stall, once: `held[o]` = the state at the start of offset `o`
        const held = [];
        const stall = walk({ stall: { at, ticks: maxTicks }, limit: at + maxTicks, from: at, st0: start(at), trail: held });
        HAMMER_RUNG_STALL_SHARE_COUNTS.stalls += 1;
        // the stall ended at offset `at + cut` ⇒ every hold longer than `cut` ends there, with that answer
        const cut = stall.end === 'horizon' ? Infinity : stall.at - at;
        for (let ticks = 1; ticks <= maxTicks; ticks += 1) {
            tried += 1;
            if (ticks > cut) {
                HAMMER_RUNG_STALL_SHARE_COUNTS.skipped += 1;
                if (stall.end === 'corner') {
                    // every longer hold corners at the same offset: counted as walked, not walked
                    HAMMER_RUNG_STALL_SHARE_COUNTS.skipped += maxTicks - ticks;
                    tried += maxTicks - ticks;
                    break;
                }
                return { fired: true, corner, stall: { at, ticks }, end: stall.end, tried };
            }
            const limit = at + ticks + horizon;
            const keys = [];
            let met = false;
            const known = (o, st) => {
                const k = keyAt(o, st);
                keys[o] = k;
                const c = k === null ? undefined : cornered.get(k);
                if (c === undefined || c >= limit) return null;
                met = true;
                return c;
            };
            const out = walk({ stall: { at, ticks }, limit, from: at + ticks, st0: held[at + ticks], trail: null, known });
            HAMMER_RUNG_STALL_SHARE_COUNTS.tails += 1;
            if (met) HAMMER_RUNG_STALL_SHARE_COUNTS.known += 1;
            if (out.end === 'corner') {
                // every state this tail held leads to the same corner (the met one's, when it met one)
                for (let o = at + ticks; o < keys.length; o += 1) {
                    const k = keys[o];
                    if (k !== undefined && k !== null && !cornered.has(k)) cornered.set(k, out.at);
                }
                continue;
            }
            return { fired: true, corner, stall: { at, ticks }, end: out.end, tried };
        }
    }
    return { fired: true, corner, stall: null, tried };
}
