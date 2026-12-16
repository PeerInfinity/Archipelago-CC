/**
 * flashPanel/seedlingSolveHandover — **WHICH SOLVE THE SOLVER SECTION SHOWS, HOW FAR AHEAD THE SOLVER IS, AND THE TEXTS
 * THAT SAY SO** (slice `seedling-solver-follow-ui`; ⚖ the maintainer 2026-12-15: "always show the solver progress for the
 * level that it's currently working on solving", and "show how many levels the solver is currently ahead of the
 * playback bot"). It replaces the rule of slice `seedling-solve-ahead-ui-handover` (⚖ the maintainer 2026-12-14), which
 * stays as the HELD view.
 *
 * DOM-free, so node's rows pin it whole. `createSolveHandover()` hears every feed note (`note`), the solve-ahead chain's
 * events (`aheadEvent`) and, on every read, the FACTS of the moment (`facts`, all optional; null = not known):
 *   `{chain: {goals, entries, state, stopReason} | null, liveBusy, liveSolveId, aheadBusy, aheadSolveId, roomLevel}`.
 * It answers two selections:
 *  - **following** (the default): the solve running now, in any room; two at once = the bot's room wins; nothing running
 *    = the last solve that ended. A cancelled solve (its service is no longer busy, and no final note came) is neither.
 *  - **held** (the button "Show the bot's level"): the solve of the bot's room: the live services' newest, or the ahead
 *    solve the room adopted.
 *
 * The count ("3 levels ahead") is read off the chain's own `goals` / `entries`: `solverPosition(facts)`.
 *
 * ⛔ Display only: no solve, request or plan reads anything here. ⛔ Every text is in `HANDOVER_TEXTS`, ONE place.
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
    /** An ahead solve nobody listened to when it started, still running. */
    unrecordedSolving: (from) => `Solving ahead (started while the bot was in level ${lvl(from)}). Its progress was not recorded, so its result shows when it ends.`,
    /** The same, ended (`ticks` from the chain's event; null = not known). */
    unrecordedSolved: (from, ticks) => (Number.isFinite(ticks)
        ? `Solved ahead while the bot was in level ${lvl(from)}: a ${ticks}-tick route (${(ticks / TICKS_PER_SECOND).toFixed(1)} s of play). Its progress was not recorded.`
        : `Solved ahead while the bot was in level ${lvl(from)}. Its progress was not recorded.`),
    /** ⚖ Q2 — the ahead plan was discarded at the crossing (`fields`: the differing request paths, raw). */
    discarded: (level, fields) => `The plan solved ahead for level ${lvl(level)} did not match the game (differs at: ${(fields ?? []).join(', ')}), so it is being solved again here.`,
    /** ⚖ Q3 — the shown solve is another room's. */
    otherRoom: (shown, room) => `This is level ${lvl(shown)}'s solve. Level ${lvl(room)} has no solve yet.`,
    // ── ⚖ the maintainer 2026-12-15 ("Approve as written") — the first line: how far ahead the solver is
    ahead: (n, room) => `${n} level${n === 1 ? '' : 's'} ahead of the bot (bot in level ${lvl(room)}).`,
    solvingNow: (level) => `Solving level ${lvl(level)} now.`,
    solvingBotRoom: (room) => `Solving the bot's level (${lvl(room)}) now. The bot is waiting.`,
    allPlanned: 'Every level up to the next check has a plan.',
    /** ⚖ the maintainer 2026-12-15 — the same, on a route that does not end at a check. */
    wholeRoute: 'The whole route has a plan.',
    nextCheckHere: (room) => `The next check is in the bot's level (${lvl(room)}), so there is nothing to solve ahead.`,
    stoppedNoTime: (level) => `Solving ahead stopped at level ${lvl(level)}: no plan was found in time.`,
    stopped: (level) => `Solving ahead stopped at level ${lvl(level)}.`,
    noRoute: 'The bot has no route, so nothing is being solved ahead.',
    // ── the line under it, the map's caption, the line under the game, the button
    lastSolve: (level) => `Last solve: level ${lvl(level)}. Nothing is being solved now.`,
    mapCaption: (level, room) => `Level ${lvl(level)} as it first loads (the bot is in level ${lvl(room)}).`,
    shortAhead: (n) => `${n} ahead`,
    buttonHold: "Show the bot's level",
    buttonFollow: 'Follow the solver',
});

/** How many ended ahead solves are kept: the held view shows one when the bot reaches its room, a whole route later. */
export const HANDOVER_AHEAD_KEEP = 64;

/**
 * A state's ROOM, or null: the chain's own word for an ahead solve (`state.room`), else the level its search covers (`tiles.level`), else its plan's arrival level
 * (`best.route.level`), else the request's level. ⛔ Not the request's level first: that is the session's BOOT level
 * (`solveProgressTap.js` `requestIdentity`), which for a continuation (the JS page with no host re-boot) is an earlier
 * room — measured on the in-app adopt row, where it made a followed ahead solve read as never recorded.
 */
export function stateLevel(state) {
    const snap = state?.snapshot;
    for (const l of [state?.room, snap?.tiles?.level, snap?.best?.route?.level, state?.request?.level, snap?.request?.level]) {
        if (Number.isInteger(l)) return l;
    }
    return null;
}

/**
 * Is this state a solve still running? `busy` false = its service has nothing in flight, and another `id` = the service
 * went on to another solve: it was cancelled (a cancelled solve sends no final note).
 */
const running = (state, busy, id) => !!state?.snapshot && !state.final && busy !== false
    && (!Number.isInteger(id) || state.solveId === id);

/**
 * ⛓ THE COUNT — where the solver stands on the bot's route, off the chain's `goals` / `entries` (`solveAheadCore`):
 * `{count, room, text, short}`, or null with no chain (the Flash version, a page without workers: no line).
 *
 * `count` = the finished plans (`ready` entries) IN A ROW after the bot's room. The bot's room is the last entry it
 * consumed, else the route's first goal; a bot that has crossed and not asked yet stands one entry further on, so the
 * number drops once at a crossing and never comes back up. An entry being solved, or refused, ends the row. Logical
 * links never become goals; a level visited twice is two entries and counts twice.
 *
 * `botSolving`: an ahead solve the bot's room has taken and waits for. `botPlanned`: the bot's room has a plan (a route
 * of one room has no entry that says so).
 */
export function solverPosition(facts, { botSolving = false, botPlanned = false } = {}) {
    const chain = facts?.chain ?? null;
    if (!chain) return null;
    const T = HANDOVER_TEXTS;
    const goals = chain.goals ?? [];
    const entries = chain.entries ?? [];
    const at = new Map(entries.map((e) => [e.index, e]));
    let base = 0;
    for (const e of entries) if (e.status === 'consumed') base = Math.max(base, e.index);
    const known = Number.isInteger(facts.roomLevel) ? facts.roomLevel : null;
    if (known !== null && goals[base]?.level !== known && goals[base + 1]?.level === known) base += 1;
    const room = known ?? goals[base]?.level ?? null;
    let count = 0;
    while (at.get(base + 1 + count)?.status === 'ready') count += 1;
    const short = goals.length ? T.shortAhead(count) : '';
    const out = (text) => ({ count, room, text, short });
    if (facts.liveBusy === true || botSolving) return out(T.solvingBotRoom(room));
    if (goals.length === 0) return out(T.noRoute);
    const head = T.ahead(count, room);
    const last = goals.at(-1)?.kind === 'location';
    if (last && goals.length - base <= 1) return out(T.nextCheckHere(room));
    if (chain.state === 'stopped') {
        // the chain names the level it stopped at in its reason (its entries leave with the rooms the bot passes)
        const why = String(chain.stopReason ?? '');
        const level = Number(/level (\d+)/.exec(why)?.[1] ?? NaN);
        return out(`${head} ${(/anytime deadline/.test(why) ? T.stoppedNoTime : T.stopped)(level)}`);
    }
    const solving = entries.find((e) => e.status === 'solving');
    if (solving) return out(`${head} ${T.solvingNow(solving.level)}`);
    if (chain.state !== 'done') return out(head);   // a route in hand, nothing being solved yet
    if (last) return out(`${head} ${T.allPlanned}`);
    return out(botPlanned || at.has(base) ? `${head} ${T.wholeRoute}` : head);
}

export function createSolveHandover({ now = () => Date.now() } = {}) {
    const EMPTY = emptyProgress();
    let live = emptyProgress();
    /** ahead service tag -> its latest state (each service's notes ordered against its own) */
    let aheadLatest = new Map();
    /** `${tag}:${solveId}` -> that ahead solve's latest state (insertion order = age) */
    let aheadBySolve = new Map();
    /** the last ahead state a note moved */
    let aheadNow = null;
    /** the last solve that ENDED, of any room: `{state, unrecorded: {from, ticks} | null}` */
    let last = { state: EMPTY, unrecorded: null };
    /** HELD — the bot's room's solve (the rule of 2026-12-14) */
    let roomShown = EMPTY;
    /** the followed (adopted) ahead solve: `{tag, solveId, level, fromLevel, recorded, asked, settled, ticks}` */
    let follow = null;
    /** the discarded ahead plan: `{level, fields, solve: {service, solveId} | null}` (null until the in-room solve starts) */
    let discard = null;
    /**
     * Ahead solves that started while this view was ALREADY listening to the ahead services (`aheadEvent(e, {listening})`
     * on their `solving`): their progress was asked, so a follow with no note yet is waiting for its first one, not
     * unrecorded. Bounded like the store.
     */
    let asked = new Set();
    /** ahead solve id -> the level the chain solves it for (its request may name an earlier room: `stateLevel`) */
    let rooms = new Map();
    /** ahead solve id -> the bot's room when it started, for one whose progress nobody asked for (T4) */
    let unheard = new Map();
    const bound = (m) => { while (m.size > HANDOVER_AHEAD_KEEP) m.delete(m.keys().next().value); };

    const keep = (tag, state) => {
        const key = `${tag}:${state.solveId}`;
        aheadBySolve.delete(key);
        aheadBySolve.set(key, state);
        bound(aheadBySolve);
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
    /** The room waits for a running ahead solve (adopted in flight). */
    const waits = (facts) => !!follow && !follow.settled && facts?.aheadBusy !== false
        && (!Number.isInteger(facts?.aheadSolveId) || facts.aheadSolveId === follow.solveId);

    /**
     * The room the bot was in when the ahead solve running now started, if that solve's progress is NOT being recorded
     * (the view was not listening at its start: a Flash Panel opened partway), else null. With its `solving` event
     * missed, that room is the route's first one when the solve is first seen here.
     */
    function unheardFrom(facts) {
        const id = facts?.aheadSolveId;
        if (facts?.aheadBusy !== true || !Number.isInteger(id) || asked.has(id)) return null;
        if (aheadNow?.solveId === id) return null;
        if (!unheard.has(id)) { unheard.set(id, facts.chain?.goals?.[0]?.level ?? null); bound(unheard); }
        return unheard.get(id);
    }

    /** FOLLOWING — the state to show. */
    function pick(facts) {
        if (running(live, facts?.liveBusy, facts?.liveSolveId)) return live;
        if (waits(facts) && !follow.recorded) return EMPTY;
        if (unheardFrom(facts) !== null) return EMPTY;
        if (running(aheadNow, facts?.aheadBusy, facts?.aheadSolveId)) return aheadNow;
        return last.state;
    }

    /** The discard line while it holds (until the in-room solve that follows has ended), else ''. */
    function discardLine() {
        if (!discard) return '';
        const mine = discard.solve && live.service === discard.solve.service && live.solveId === discard.solve.solveId;
        return !discard.solve || (mine && !live.final) ? HANDOVER_TEXTS.discarded(discard.level, discard.fields) : '';
    }

    /** FOLLOWING — the line under the first one. */
    function followingLine(shown, facts) {
        const d = discardLine();
        if (d) return d;
        if (waits(facts)) {
            return follow.recorded || follow.asked ? HANDOVER_TEXTS.solvingAhead(follow.fromLevel)
                : HANDOVER_TEXTS.unrecordedSolving(follow.fromLevel);
        }
        const from = facts?.liveBusy === true ? null : unheardFrom(facts);
        if (from !== null) return HANDOVER_TEXTS.unrecordedSolving(from);
        if (shown !== last.state) return '';
        if (last.unrecorded) return HANDOVER_TEXTS.unrecordedSolved(last.unrecorded.from, last.unrecorded.ticks);
        // `solving`: the chain starts its next solve within a poll of the last one's end (or is done): not "nothing"
        if (facts?.liveBusy === true || facts?.aheadBusy === true || facts?.chain?.state === 'solving') return '';
        const l = stateLevel(shown);
        const room = facts?.roomLevel;
        return shown.final && l !== null && Number.isInteger(room) && l !== room ? HANDOVER_TEXTS.lastSolve(l) : '';
    }

    return {
        /** What the rows read (copies). */
        get info() {
            return { follow: follow ? { ...follow } : null, discard: discard ? { ...discard, fields: [...discard.fields] } : null };
        },
        reset() {
            live = emptyProgress(); aheadLatest = new Map(); aheadBySolve = new Map(); aheadNow = null;
            last = { state: EMPTY, unrecorded: null }; roomShown = EMPTY;
            follow = null; discard = null; asked = new Set(); rooms = new Map(); unheard = new Map();
        },

        /** The state to show now: `held` = the bot's room's solve, else the solver's. */
        shown(facts = null, { held = false } = {}) { return held ? roomShown : pick(facts); },
        /** The line under the first one ('' = none). */
        line(facts = null, { held = false } = {}) {
            return held ? handoverLine(this.info, roomShown, facts?.roomLevel ?? null) : followingLine(pick(facts), facts);
        },
        /** The first line and the count (`solverPosition`), or null with no chain. */
        position(facts = null) {
            const s = roomShown;
            const solved = s.final && (s.snapshot?.best?.ok === true || s.snapshot?.segment?.outcome === 'solved');
            const botPlanned = solved && Number.isInteger(facts?.roomLevel) && stateLevel(s) === facts.roomLevel;
            return solverPosition(facts, { botSolving: waits(facts), botPlanned });
        },

        /** A feed note. Returns its solve's new state (any service's), or null when it changed nothing. */
        note(n) {
            if (n?.ahead === true) {
                const prev = aheadLatest.get(n.service) ?? emptyProgress();
                const next = applyProgress(prev, n, now());
                if (next === prev) return null;
                if (rooms.has(next.solveId)) next.room = rooms.get(next.solveId);
                aheadLatest.set(n.service, next);
                aheadNow = next;
                keep(n.service, next);
                if (next.final) last = { state: next, unrecorded: null };
                if (follow && follow.solveId === next.solveId && (follow.tag === null || follow.tag === n.service)
                    && (stateLevel(next) === null || !Number.isInteger(follow.level) || stateLevel(next) === follow.level)) {
                    follow.tag = n.service;
                    follow.recorded = true;
                    if (next.final) follow.settled = true;
                    roomShown = next;
                }
                return next;
            }
            const prev = live;
            const next = applyProgress(live, n, now());
            if (next === prev) return null;
            const newSolve = next.service !== prev.service || next.solveId !== prev.solveId;
            live = next;
            if (next.final) last = { state: next, unrecorded: null };
            // the bot's room took an ahead solve: a late note of the live solve before it is not that room's
            if (follow && !newSolve) return next;
            if (newSolve) {
                follow = null;
                if (discard && discard.solve === null) discard.solve = { service: next.service, solveId: next.solveId };
                else if (discard && (discard.solve.service !== next.service || discard.solve.solveId !== next.solveId)) discard = null;
            }
            roomShown = next;
            return next;
        },

        /** A chain event (`seedlingSolve:ahead`). */
        aheadEvent(e, { listening = false } = {}) {
            const type = e?.type;
            if (type === 'solving' && Number.isInteger(e.solveId)) {
                rooms.delete(e.solveId);
                if (Number.isInteger(e.level)) { rooms.set(e.solveId, e.level); bound(rooms); }
                asked.delete(e.solveId);
                unheard.delete(e.solveId);
                if (listening) { asked.add(e.solveId); bound(asked); }
                else if (Number.isInteger(e.fromLevel)) { unheard.set(e.solveId, e.fromLevel); bound(unheard); }
                return;
            }
            if ((type === 'adopted' || type === 'reasked') && Number.isInteger(e.solveId)) {
                const hit = recordedFor(e.solveId, e.level);
                follow = { tag: hit ? hit.tag : null, solveId: e.solveId, level: Number.isInteger(e.level) ? e.level : null,
                    fromLevel: Number.isInteger(e.fromLevel) ? e.fromLevel : null, recorded: hit !== null,
                    asked: hit !== null || asked.has(e.solveId),
                    settled: e.inFlight === false, ticks: Number.isFinite(e.ticks) ? e.ticks : null };
                discard = null;
                roomShown = hit ? hit.state : EMPTY;
                if (!hit && follow.settled) last = { state: EMPTY, unrecorded: { from: follow.fromLevel, ticks: follow.ticks } };
                return;
            }
            if (type === 'ready' && follow && e.solveId === follow.solveId) {
                follow.settled = true;
                if (Number.isFinite(e.ticks)) follow.ticks = e.ticks;
                if (!follow.recorded) last = { state: EMPTY, unrecorded: { from: follow.fromLevel, ticks: follow.ticks } };
                return;
            }
            if (type === 'ready' && Number.isInteger(e.solveId) && Number.isInteger(e.fromLevel) && !recordedFor(e.solveId, e.level)) {
                last = { state: EMPTY, unrecorded: { from: e.fromLevel, ticks: Number.isFinite(e.ticks) ? e.ticks : null } };
                return;
            }
            // the chain was cancelled (another route, stop, reset, a new world): a solve the room waited for went with it
            if (type === 'cancelled' && follow && !follow.settled) { follow = null; roomShown = live; return; }
            if (type === 'mismatch') {
                discard = { level: Number.isInteger(e.level) ? e.level : null, fields: Array.isArray(e.fields) ? [...e.fields] : [], solve: null };
                follow = null;
                roomShown = live;
            }
        },
    };
}

/**
 * HELD — the line above the headline for `info` (`createSolveHandover().info`), the state shown and the room the bot is
 * in (null = not known: no other-room line). '' = no line.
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
