/**
 * flashPanel/seedlingSolveHandover — ⛓ SOLVE-AHEAD UI HANDOVER (slice `seedling-solve-ahead-ui-handover`; ⚖ the
 * maintainer 2026-12-14: "If we're starting to solve a region ahead of the current region, and playback reaches the
 * region we're solving ahead, then the UI should show the results of that solve process, if possible."; Q1–Q5 all as
 * recommended): **WHICH SOLVE THE SOLVER SECTION SHOWS, AND THE ONE LINE ABOVE ITS HEADLINE**.
 *
 * Before this, the section listened to the LIVE solve services only, so a room whose plan came from solve-ahead
 * (`solveAheadCore` `adopted`: no live solve starts) kept showing the PREVIOUS room's solve: measured 21 of 23
 * adoptions in one whole-game run; with an ahead solve still in flight the room is held and only the timer moved.
 *
 * DOM-free, so node's rows pin it whole. `createSolveHandover()` takes:
 *  - `note(n)` — every feed note (`{service, solveId, snapshot, final, ahead?}`). An AHEAD note (its service carries
 *    `isAhead`) is kept per ahead solve, never shown by itself; a LIVE note is ordered by the live state's own
 *    `applyProgress`. Returns the state to show now, or null when what is shown did not change.
 *  - `aheadEvent(e)` — the chain's events (`seedlingSolve:ahead`, carrying `solveId` and `fromLevel`):
 *      · `solving` → whether the view was already listening when that ahead solve started (`{listening}`): its
 *        progress was asked, so until its first note it reads as being solved, not as never recorded.
 *      · `adopted` / `reasked` → FOLLOW that ahead solve: its recorded state is shown (and its later notes, while it
 *        runs); with none recorded (nobody listened when it started), the empty state, with the fallback line.
 *      · `ready` for the followed solve → its route length, for the fallback line.
 *      · `mismatch` → the DISCARD line, kept until the in-room solve that follows has ended.
 *    Returns the state to show (possibly the same object: the line changed), or null when nothing changed.
 *  - a new LIVE solve ends any follow: the in-room solve is what the room waits for now (a held retry, a refusal).
 *
 * `handoverLine(info, shown, roomLevel)` — the line above the headline, '' for none. Precedence: the discard line,
 * then the ahead line, then the other-room line (Q3: the shown solve is not the room the bot is in).
 *
 * ⛔ Every text the line can carry is in `HANDOVER_TEXTS`, ONE place (the two "not recorded" texts await the
 * maintainer's answer: a changed answer is a one-line edit there).
 */
import { applyProgress, emptyProgress } from './seedlingSolveProgress.js';

/** The game's tick rate (`seedlingSolveWatch.GAME_TICKS_PER_SECOND`; not imported: that module imports the view). */
const TICKS_PER_SECOND = 30;
const lvl = (n) => (Number.isInteger(n) ? String(n) : '?');

/** ⛔ THE TEXTS — every line this module writes. */
export const HANDOVER_TEXTS = Object.freeze({
    /** ⚖ Q1 — an adopted ahead solve, ended. */
    solvedAhead: (from) => `Solved ahead while the bot was in level ${lvl(from)}.`,
    /** ⚖ Q1 — an adopted ahead solve, still running (the room waits for it). */
    solvingAhead: (from) => `Solving ahead (started while the bot was in level ${lvl(from)}). The bot waits for this solve.`,
    /** ⏳ PENDING the maintainer's answer — an adopted ahead solve nobody listened to, still running. */
    unrecordedSolving: (from) => `Solving ahead (started while the bot was in level ${lvl(from)}). Its progress was not recorded, so its result shows when it ends.`,
    /** ⏳ PENDING the maintainer's answer — the same, ended (`ticks` from the chain's event; null = not known). */
    unrecordedSolved: (from, ticks) => (Number.isFinite(ticks)
        ? `Solved ahead while the bot was in level ${lvl(from)}: a ${ticks}-tick route (${(ticks / TICKS_PER_SECOND).toFixed(1)} s of play). Its progress was not recorded.`
        : `Solved ahead while the bot was in level ${lvl(from)}. Its progress was not recorded.`),
    /** ⚖ Q2 — the ahead plan was discarded at the crossing (`fields`: the differing request paths, raw). */
    discarded: (level, fields) => `The plan solved ahead for level ${lvl(level)} did not match the game (differs at: ${(fields ?? []).join(', ')}), so it is being solved again here.`,
    /** ⚖ Q3 — the shown solve is another room's. */
    otherRoom: (shown, room) => `This is level ${lvl(shown)}'s solve. Level ${lvl(room)} has no solve yet.`,
});

/** How many ended ahead solves are kept (an adoption names one solved a few rooms back at most). */
export const HANDOVER_AHEAD_KEEP = 16;

/**
 * A state's ROOM, or null: the level its search covers (`tiles.level`), else its plan's arrival level
 * (`best.route.level`), else the request's level. ⛔ Not the request's level first: that is the session's BOOT level
 * (`solveProgressTap.js` `requestIdentity`), which for a continuation (the JS page with no host re-boot) is an earlier
 * room — measured on the in-app adopt row, where it made a followed ahead solve read as never recorded.
 */
export function stateLevel(state) {
    const snap = state?.snapshot;
    for (const l of [snap?.tiles?.level, snap?.best?.route?.level, state?.request?.level, snap?.request?.level]) {
        if (Number.isInteger(l)) return l;
    }
    return null;
}

export function createSolveHandover({ now = () => Date.now() } = {}) {
    let live = emptyProgress();
    /** ahead service tag -> its latest state (each service's notes ordered against its own) */
    let aheadLatest = new Map();
    /** `${tag}:${solveId}` -> that ahead solve's latest state (insertion order = age) */
    let aheadBySolve = new Map();
    let shown = emptyProgress();
    /** the followed ahead solve: `{tag, solveId, level, fromLevel, recorded, settled, ticks}` */
    let follow = null;
    /** the discarded ahead plan: `{level, fields, solve: {service, solveId} | null}` (null until the in-room solve starts) */
    let discard = null;
    /**
     * Ahead solves that started while this view was ALREADY listening to the ahead services (`aheadEvent(e, {listening})`
     * on their `solving`): their progress was asked, so a follow with no note yet is waiting for its first one, not
     * unrecorded. Bounded like the store.
     */
    let asked = new Set();

    const keep = (tag, state) => {
        const key = `${tag}:${state.solveId}`;
        aheadBySolve.delete(key);
        aheadBySolve.set(key, state);
        while (aheadBySolve.size > HANDOVER_AHEAD_KEEP) aheadBySolve.delete(aheadBySolve.keys().next().value);
    };
    const recordedFor = (solveId, level) => {
        let hit = null;
        for (const [key, st] of aheadBySolve) {
            if (st.solveId !== solveId) continue;
            const l = stateLevel(st);
            if (l !== null && Number.isInteger(level) && l !== level) continue;
            hit = { tag: Number(key.slice(0, key.indexOf(':'))), state: st };
        }
        return hit;
    };

    return {
        get shown() { return shown; },
        /** What the line reads (copies). */
        get info() {
            return { follow: follow ? { ...follow } : null, discard: discard ? { ...discard, fields: [...discard.fields] } : null };
        },
        reset() {
            live = emptyProgress(); aheadLatest = new Map(); aheadBySolve = new Map(); shown = emptyProgress();
            follow = null; discard = null; asked = new Set();
        },

        note(n) {
            if (n?.ahead === true) {
                const prev = aheadLatest.get(n.service) ?? emptyProgress();
                const next = applyProgress(prev, n, now());
                if (next === prev) return null;
                aheadLatest.set(n.service, next);
                keep(n.service, next);
                if (follow && follow.solveId === next.solveId && (follow.tag === null || follow.tag === n.service)
                    && (stateLevel(next) === null || !Number.isInteger(follow.level) || stateLevel(next) === follow.level)) {
                    follow.tag = n.service;
                    follow.recorded = true;
                    shown = next;
                    return next;
                }
                return null;
            }
            const prev = live;
            const next = applyProgress(live, n, now());
            if (next === prev) return null;
            const newSolve = next.service !== prev.service || next.solveId !== prev.solveId;
            live = next;
            // following an ahead solve: a late note of the solve before it is not what the room waits for
            if (follow && !newSolve) return null;
            if (newSolve) {
                follow = null;
                if (discard && discard.solve === null) discard.solve = { service: next.service, solveId: next.solveId };
                else if (discard && (discard.solve.service !== next.service || discard.solve.solveId !== next.solveId)) discard = null;
            }
            shown = next;
            return next;
        },

        aheadEvent(e, { listening = false } = {}) {
            const type = e?.type;
            if (type === 'solving' && Number.isInteger(e.solveId)) {
                if (listening) {
                    asked.add(e.solveId);
                    while (asked.size > HANDOVER_AHEAD_KEEP) asked.delete(asked.values().next().value);
                } else asked.delete(e.solveId);
                return null;
            }
            if ((type === 'adopted' || type === 'reasked') && Number.isInteger(e.solveId)) {
                const hit = recordedFor(e.solveId, e.level);
                follow = { tag: hit ? hit.tag : null, solveId: e.solveId, level: Number.isInteger(e.level) ? e.level : null,
                    fromLevel: Number.isInteger(e.fromLevel) ? e.fromLevel : null, recorded: hit !== null,
                    asked: hit !== null || asked.has(e.solveId),
                    settled: e.inFlight === false, ticks: Number.isFinite(e.ticks) ? e.ticks : null };
                discard = null;
                shown = hit ? hit.state : emptyProgress();
                return shown;
            }
            if (type === 'ready' && follow && e.solveId === follow.solveId) {
                follow.settled = true;
                if (Number.isFinite(e.ticks)) follow.ticks = e.ticks;
                return shown;
            }
            if (type === 'mismatch') {
                discard = { level: Number.isInteger(e.level) ? e.level : null, fields: Array.isArray(e.fields) ? [...e.fields] : [], solve: null };
                follow = null;
                shown = live;
                return shown;
            }
            return null;
        },
    };
}

/**
 * The line above the headline for `info` (`createSolveHandover().info`), the state shown and the room the bot is in
 * (null = not known: no other-room line). '' = no line.
 */
export function handoverLine(info, shown, roomLevel) {
    const d = info?.discard;
    if (d) {
        const bound = d.solve && shown && shown.service === d.solve.service && shown.solveId === d.solve.solveId;
        if (!d.solve || (bound && !shown.final)) return HANDOVER_TEXTS.discarded(d.level, d.fields);
    }
    const f = info?.follow;
    if (f) {
        if (f.recorded) return shown?.final ? HANDOVER_TEXTS.solvedAhead(f.fromLevel) : HANDOVER_TEXTS.solvingAhead(f.fromLevel);
        // its progress was asked, its first note not here yet: it IS being recorded
        if (f.asked && !f.settled) return HANDOVER_TEXTS.solvingAhead(f.fromLevel);
        return f.settled ? HANDOVER_TEXTS.unrecordedSolved(f.fromLevel, f.ticks) : HANDOVER_TEXTS.unrecordedSolving(f.fromLevel);
    }
    const s = stateLevel(shown);
    if (shown?.snapshot && s !== null && Number.isInteger(roomLevel) && s !== roomLevel) return HANDOVER_TEXTS.otherRoom(s, roomLevel);
    return '';
}
