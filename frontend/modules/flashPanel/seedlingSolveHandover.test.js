/**
 * ⛓ FOLLOW THE SOLVER (slice `seedling-solver-follow-ui`; ⚖ the maintainer 2026-12-15) — which solve the Solver section
 * shows, how far ahead the solver is, and every text. Three blocks: HELD on the bot's room (the rule of slice
 * `seedling-solve-ahead-ui-handover`, ⚖ the maintainer 2026-12-14, whose rows stay), FOLLOWING, and THE COUNT.
 */
import { describe, expect, it } from 'vitest';

import { createSolveHandover, HANDOVER_AHEAD_KEEP, HANDOVER_TEXTS, solverPosition, stateLevel } from './seedlingSolveHandover.js';

const LIVE = 1;
const AHEAD = 2;
/** A feed note: service `service`, solve `solveId`, room `level`; `ahead` tags an ahead service's note. */
const note = (service, solveId, level, seq, { final = false, ahead = false } = {}) => ({
    service, solveId, final, ...(ahead ? { ahead: true } : {}),
    snapshot: { seq, request: { level, name: `js-runtime-L${level}-exit` }, segment: { index: 0, pass: 'dashless', outcome: final ? 'solved' : 'running' } },
});
const adopted = (level, solveId, fromLevel, extra = {}) => ({ type: 'adopted', level, solveId, fromLevel, inFlight: false, ...extra });

const HELD = { held: true };
/** The held view's state and line (the bot in `room`). */
const heldState = (h) => h.shown(null, HELD);
const heldLine = (h, room) => h.line({ roomLevel: room }, HELD);

/** The room L39 solved live and ended; the ahead solve #5 of L40 (started in L39) heard to its end. */
function crossingRig({ aheadFinal = true } = {}) {
    const h = createSolveHandover({ now: () => 0 });
    h.note(note(LIVE, 7, 39, 1));
    h.note(note(LIVE, 7, 39, 2, { final: true }));
    h.note(note(AHEAD, 5, 40, 1, { ahead: true }));
    if (aheadFinal) h.note(note(AHEAD, 5, 40, 2, { final: true, ahead: true }));
    return h;
}

describe('⛓ HELD on the bot\'s room — the model', () => {
    it('an AHEAD note is never shown by itself: the live solve stays shown until the room adopts', () => {
        const h = crossingRig();
        expect(heldState(h).solveId).toBe(7);
        expect(stateLevel(heldState(h))).toBe(39);
        expect(heldLine(h, 39)).toBe('');
    });

    it('ADOPTED, ended: the ahead solve is shown (not the previous room\'s), with "Solved ahead while the bot was in level 39."', () => {
        const h = crossingRig();
        h.aheadEvent(adopted(40, 5, 39));
        expect(stateLevel(heldState(h))).toBe(40);
        expect(heldState(h).final).toBe(true);
        expect(heldLine(h, 40)).toBe('Solved ahead while the bot was in level 39.');
        // a late note of L39's live solve (a later seq of the same solve) does not take the panel back
        h.note(note(LIVE, 7, 39, 3, { final: true }));
        expect(stateLevel(heldState(h))).toBe(40);
    });

    it('ADOPTED, still running: its later notes move the panel, "…The bot waits for this solve.", then "Solved ahead…" at its end', () => {
        const h = crossingRig({ aheadFinal: false });
        h.aheadEvent(adopted(40, 5, 39, { inFlight: true }));
        expect(stateLevel(heldState(h))).toBe(40);
        expect(heldLine(h, 40)).toBe('Solving ahead (started while the bot was in level 39). The bot waits for this solve.');
        expect(h.note(note(AHEAD, 5, 40, 2, { ahead: true }))?.seq).toBe(2);
        const end = h.note(note(AHEAD, 5, 40, 3, { final: true, ahead: true }));
        expect(end.final).toBe(true);
        expect(heldLine(h, 40)).toBe('Solved ahead while the bot was in level 39.');
    });

    it('ADOPTED, never recorded (nobody listened when it started): the empty state, the fallback line, then its ticks at `ready`', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 39, 1, { final: true }));
        h.aheadEvent(adopted(40, 9, 39, { inFlight: true }));
        expect(heldState(h).snapshot).toBe(null);
        expect(heldLine(h, 40)).toBe(HANDOVER_TEXTS.unrecordedSolving(39));
        h.aheadEvent({ type: 'ready', level: 40, solveId: 9, fromLevel: 39, ticks: 508 });
        expect(heldState(h).snapshot).toBe(null);
        expect(heldLine(h, 40))
            .toBe('Solved ahead while the bot was in level 39: a 508-tick route (16.9 s of play). Its progress was not recorded.');
        // adopted already ended: the ticks come with the adoption itself
        const g = createSolveHandover({ now: () => 0 });
        g.aheadEvent(adopted(40, 9, 39, { ticks: 120 }));
        expect(heldLine(g, 40)).toBe(HANDOVER_TEXTS.unrecordedSolved(39, 120));
    });

    it('ADOPTED IN FLIGHT before its FIRST note: asked while listening → "Solving ahead…", not "not recorded"; unasked → not recorded', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 3, 1, { final: true }));
        h.aheadEvent({ type: 'solving', index: 1, level: 2, solveId: 1, fromLevel: 3 }, { listening: true });
        h.aheadEvent(adopted(2, 1, 3, { inFlight: true }));
        expect(h.info.follow.recorded).toBe(false);
        expect(heldLine(h, 2)).toBe('Solving ahead (started while the bot was in level 3). The bot waits for this solve.');
        // its first note arrives: shown, recorded
        h.note(note(AHEAD, 1, 2, 1, { ahead: true }));
        expect(h.info.follow.recorded).toBe(true);
        expect(stateLevel(heldState(h))).toBe(2);
        // a solve that started while the view was NOT listening: the fallback
        const g = createSolveHandover({ now: () => 0 });
        g.aheadEvent({ type: 'solving', index: 1, level: 2, solveId: 1, fromLevel: 3 }, { listening: false });
        g.aheadEvent(adopted(2, 1, 3, { inFlight: true }));
        expect(heldLine(g, 2)).toBe(HANDOVER_TEXTS.unrecordedSolving(3));
        // asked, but it ended with no note at all (it cannot, by the tap: the final is posted before the result): its ticks
        g.reset();
        g.aheadEvent({ type: 'solving', index: 1, level: 2, solveId: 1, fromLevel: 3 }, { listening: true });
        g.aheadEvent(adopted(2, 1, 3, { ticks: 90 }));
        expect(heldLine(g, 2)).toBe(HANDOVER_TEXTS.unrecordedSolved(3, 90));
    });

    it('an adoption names its solve EXACTLY: an ahead state of another solve, or of the same id on another level, is not taken', () => {
        const h = crossingRig();
        h.aheadEvent(adopted(41, 5, 39));   // solve #5 is L40's: not L41's
        expect(heldState(h).snapshot).toBe(null);
        expect(h.info.follow.recorded).toBe(false);
        h.aheadEvent(adopted(40, 6, 39));   // no solve #6 heard
        expect(h.info.follow.recorded).toBe(false);
    });

    it('a CONTINUATION solve (request.level = the boot room, an earlier one): its room is what it searched, so it is followed', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 3, 1, { final: true }));
        // the ahead solve of room 2, asked as a continuation of the session that booted in room 3
        const cont = note(AHEAD, 1, 3, 1, { ahead: true });
        cont.snapshot.tiles = { level: 2, cols: 1, rows: 1 };
        h.note(cont);
        h.aheadEvent(adopted(2, 1, 3, { inFlight: true }));
        expect(h.info.follow.recorded).toBe(true);
        expect(stateLevel(heldState(h))).toBe(2);
        expect(heldLine(h, 2)).toBe('Solving ahead (started while the bot was in level 3). The bot waits for this solve.');
    });

    it('a NEW live solve ends the follow (a held retry or a refusal after the adoption): the in-room solve is shown', () => {
        const h = crossingRig({ aheadFinal: false });
        h.aheadEvent(adopted(40, 5, 39, { inFlight: true }));
        const next = h.note(note(LIVE, 8, 40, 1));
        expect(next.solveId).toBe(8);
        expect(h.info.follow).toBe(null);
        expect(heldLine(h, 40)).toBe('');
        // and the followed ahead solve's later notes no longer move the panel
        h.note(note(AHEAD, 5, 40, 2, { ahead: true }));
        expect(heldState(h)).toBe(next);
    });

    it('DISCARDED: the line names the level and the raw fields, stays while the in-room solve runs, and goes when it ends', () => {
        const h = crossingRig();
        h.aheadEvent({ type: 'mismatch', level: 40, solveId: 5, fromLevel: 39, fields: ['live.digest', 'perTick.length'] });
        const line = 'The plan solved ahead for level 40 did not match the game (differs at: live.digest, perTick.length), so it is being solved again here.';
        expect(heldLine(h, 40)).toBe(line);   // before the in-room solve's first note
        h.note(note(LIVE, 8, 40, 1));
        expect(heldLine(h, 40)).toBe(line);
        h.note(note(LIVE, 8, 40, 2, { final: true }));
        expect(heldLine(h, 40)).toBe('');
        // the next live solve drops it altogether
        h.note(note(LIVE, 9, 41, 1));
        expect(h.info.discard).toBe(null);
    });

    it('NONE: a solve of another room says so ("This is level 39\'s solve. Level 40 has no solve yet."); its own room, nothing', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 39, 1, { final: true }));
        expect(heldLine(h, 40)).toBe('This is level 39\'s solve. Level 40 has no solve yet.');
        expect(heldLine(h, 39)).toBe('');
        expect(heldLine(h, null)).toBe('');   // room not known
        expect(heldLine(createSolveHandover(), 40)).toBe('');   // nothing solved yet
    });

    it('the ahead store is bounded, and `reset` forgets everything', () => {
        const h = createSolveHandover({ now: () => 0 });
        for (let i = 1; i <= HANDOVER_AHEAD_KEEP + 1; i += 1) h.note(note(AHEAD, i, 100 + i, 1, { final: true, ahead: true }));
        h.aheadEvent(adopted(101, 1, 100));
        expect(h.info.follow.recorded).toBe(false);   // the oldest fell out
        h.aheadEvent(adopted(101 + HANDOVER_AHEAD_KEEP, HANDOVER_AHEAD_KEEP + 1, 139));
        expect(h.info.follow.recorded).toBe(true);
        h.reset();
        expect(h.info).toEqual({ follow: null, discard: null });
        expect(heldState(h).snapshot).toBe(null);
    });
});

describe('⛓ FOLLOWING the solver — which solve is shown, and the line under the first one', () => {
    const solving = (level, solveId, fromLevel) => ({ type: 'solving', index: 1, level, solveId, fromLevel });
    /** The bot in L39 (its solve ended), the ahead solve #5 of L46 running. */
    function aheadRig() {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 39, 1, { final: true }));
        h.aheadEvent(solving(46, 5, 39), { listening: true });
        h.note(note(AHEAD, 5, 46, 1, { ahead: true }));
        return h;
    }
    const F = (o = {}) => ({ liveBusy: false, aheadBusy: false, roomLevel: 39, ...o });

    it('an ahead solve is shown WHILE IT RUNS, with no line; the held view keeps the bot\'s room', () => {
        const h = aheadRig();
        expect(stateLevel(h.shown(F({ aheadBusy: true })))).toBe(46);
        expect(h.line(F({ aheadBusy: true }))).toBe('');
        expect(stateLevel(h.shown(F({ aheadBusy: true }), HELD))).toBe(39);
        expect(h.line(F({ aheadBusy: true }), HELD)).toBe('');
    });

    it('nothing running: the last solve stays, labelled with its level; the bot\'s own room needs no label', () => {
        const h = aheadRig();
        h.note(note(AHEAD, 5, 46, 2, { final: true, ahead: true }));
        expect(stateLevel(h.shown(F()))).toBe(46);
        expect(h.line(F())).toBe('Last solve: level 46. Nothing is being solved now.');
        expect(h.line(F({ roomLevel: 46 }))).toBe('');
        // the next ahead solve has started and has no note yet: something IS being solved
        expect(h.line(F({ aheadBusy: true }))).toBe('');
    });

    it('two at once: the bot\'s room wins, whichever note came last', () => {
        const h = aheadRig();
        h.note(note(LIVE, 8, 39, 1));
        const both = F({ liveBusy: true, aheadBusy: true });
        expect(h.shown(both).solveId).toBe(8);
        h.note(note(AHEAD, 5, 46, 2, { ahead: true }));
        expect(h.shown(both).solveId).toBe(8);
        h.note(note(LIVE, 8, 39, 2, { final: true }));
        expect(h.shown(F({ aheadBusy: true })).solveId).toBe(5);
    });

    it('a CANCELLED solve (no final note, its service no longer busy) is not shown as running: the last ended one is', () => {
        const h = aheadRig();
        expect(h.shown(F()).solveId).toBe(7);
        h.note(note(LIVE, 8, 40, 1));
        expect(h.shown(F()).solveId).toBe(7);
    });

    it('an ahead solve CANCELLED and followed by another: the cancelled one is not shown while the new one has no note yet', () => {
        const h = aheadRig();
        const f = F({ aheadBusy: true, aheadSolveId: 6 });
        h.aheadEvent(solving(50, 6, 39), { listening: true });
        expect(h.shown(f).solveId).toBe(7);
        expect(h.line(f)).toBe('');
        h.note(note(AHEAD, 6, 50, 1, { ahead: true }));
        expect(stateLevel(h.shown(f))).toBe(50);
        h.note(note(LIVE, 8, 39, 1));   // and the same for the live service
        expect(h.shown(F({ liveBusy: true, liveSolveId: 9, aheadBusy: false })).solveId).toBe(7);
    });

    it('between two ahead solves (the chain still solving) the line never says "Nothing is being solved now."', () => {
        const h = aheadRig();
        h.note(note(AHEAD, 5, 46, 2, { final: true, ahead: true }));
        const at = (state) => h.line(F({ chain: { goals: [], entries: [], state } }));
        expect(at('solving')).toBe('');
        expect(at('done')).toBe('Last solve: level 46. Nothing is being solved now.');
        expect(at('stopped')).toBe('Last solve: level 46. Nothing is being solved now.');
    });

    it('adopting an ENDED ahead plan changes nothing shown, and "Solved ahead while…" is not written', () => {
        const h = aheadRig();
        h.note(note(AHEAD, 5, 46, 2, { final: true, ahead: true }));
        h.aheadEvent(solving(47, 6, 39), { listening: true });
        h.note(note(AHEAD, 6, 47, 1, { ahead: true }));
        h.aheadEvent(adopted(46, 5, 39));
        const f = F({ aheadBusy: true, roomLevel: 46 });
        expect(stateLevel(h.shown(f))).toBe(47);
        expect(h.line(f)).toBe('');
        expect(h.line(f, HELD)).toBe('Solved ahead while the bot was in level 39.');   // T1: held only
    });

    it('the bot waits for a running ahead solve: the approved waiting line, recorded or before its first note', () => {
        const h = aheadRig();
        h.aheadEvent(adopted(46, 5, 39, { inFlight: true }));
        const f = F({ aheadBusy: true, roomLevel: 46 });
        expect(h.line(f)).toBe('Solving ahead (started while the bot was in level 39). The bot waits for this solve.');
        expect(h.position({ ...f, chain: { goals: [], entries: [], state: 'solving' } }).text)
            .toBe('Solving the bot\'s level (46) now. The bot is waiting.');
        const g = createSolveHandover({ now: () => 0 });
        g.note(note(LIVE, 7, 39, 1, { final: true }));
        g.aheadEvent(solving(46, 5, 39), { listening: true });
        g.aheadEvent(adopted(46, 5, 39, { inFlight: true }));
        expect(g.shown(f).snapshot).toBe(null);
        expect(g.line(f)).toBe(HANDOVER_TEXTS.solvingAhead(39));
    });

    it('a ROUTE REPLACED while the bot waited: the new chain\'s ahead solve is not the one the room waits for', () => {
        const h = aheadRig();
        h.aheadEvent(adopted(46, 5, 39, { inFlight: true }));
        const f = F({ aheadBusy: true, aheadSolveId: 6, roomLevel: 46 });
        h.aheadEvent(solving(50, 6, 46), { listening: true });
        expect(h.line(f)).toBe('');   // even before the cancel is heard
        h.aheadEvent({ type: 'cancelled', why: 'the route changed' });
        h.note(note(AHEAD, 6, 50, 1, { ahead: true }));
        expect(stateLevel(h.shown(f))).toBe(50);
        expect(h.line(f)).toBe('');
        expect(h.line(f, HELD)).toBe('This is level 39\'s solve. Level 46 has no solve yet.');   // T2: held only
    });

    it('a discarded plan: the line stays until the in-room solve ends', () => {
        const h = aheadRig();
        h.note(note(AHEAD, 5, 46, 2, { final: true, ahead: true }));
        h.aheadEvent({ type: 'mismatch', level: 46, solveId: 5, fromLevel: 39, fields: ['live.digest'] });
        const f = F({ liveBusy: true, roomLevel: 46 });
        expect(h.line(f)).toBe(HANDOVER_TEXTS.discarded(46, ['live.digest']));
        h.note(note(LIVE, 8, 46, 1));
        expect(h.shown(f).solveId).toBe(8);
        expect(h.line(f)).toBe(HANDOVER_TEXTS.discarded(46, ['live.digest']));
        h.note(note(LIVE, 8, 46, 2, { final: true }));
        expect(h.line(F({ roomLevel: 46 }))).toBe('');
    });

    it('T4 — an ahead solve nobody asked progress of (the panel opened partway), before the bot reaches it: both "not recorded" forms', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 39, 1, { final: true }));
        const f = F({ aheadBusy: true, aheadSolveId: 5, chain: { goals: [{ level: 39 }, { level: 46 }], entries: [], state: 'solving' } });
        expect(h.shown(f).snapshot).toBe(null);
        expect(h.line(f)).toBe('Solving ahead (started while the bot was in level 39). Its progress was not recorded, so its result shows when it ends.');
        h.aheadEvent({ type: 'ready', level: 46, solveId: 5, fromLevel: 39, ticks: 508 });
        expect(h.line(F())).toBe('Solved ahead while the bot was in level 39: a 508-tick route (16.9 s of play). Its progress was not recorded.');
        // one whose progress WAS asked is waiting for its first note: no such line
        const g = createSolveHandover({ now: () => 0 });
        g.aheadEvent(solving(46, 5, 39), { listening: true });
        expect(g.line(f)).toBe('');
    });

    it('an ahead solve\'s room is the CHAIN\'s word, not its request\'s boot level', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.aheadEvent(solving(46, 5, 39), { listening: true });
        h.note(note(AHEAD, 5, 39, 1, { ahead: true }));
        expect(stateLevel(h.shown(F({ aheadBusy: true })))).toBe(46);
    });
});

describe('⛓ THE COUNT — how far ahead of the bot the solver is', () => {
    const goal = (level, kind = 'exit') => ({ level, kind });
    const ROUTE = [goal(39), goal(40), goal(41), goal(42), goal(46), goal(47, 'location')];
    /** `statuses[i]` = entry i's status ('live' = the live head, which the chain holds as `ready`). */
    const facts = (statuses, { chain = {}, ...o } = {}, goals = ROUTE) => ({ roomLevel: 39, liveBusy: false, ...o,
        chain: { goals, state: 'solving', stopReason: null, ...chain,
            entries: statuses.map((s, index) => ({ index, level: goals[index].level, live: s === 'live', status: s === 'live' ? 'ready' : s })) } });
    const text = (...a) => solverPosition(facts(...a)).text;

    it('every state\'s text, as approved', () => {
        expect(text(['live', 'ready', 'ready', 'ready', 'solving'])).toBe('3 levels ahead of the bot (bot in level 39). Solving level 46 now.');
        expect(text(['live', 'solving'])).toBe('0 levels ahead of the bot (bot in level 39). Solving level 40 now.');
        expect(text(['live', 'ready', 'solving'])).toBe('1 level ahead of the bot (bot in level 39). Solving level 41 now.');
        expect(text([], { liveBusy: true, chain: { state: 'waiting-live' } })).toBe('Solving the bot\'s level (39) now. The bot is waiting.');
        expect(text(['live', 'ready', 'ready', 'ready', 'ready', 'ready'], { chain: { state: 'done' } }))
            .toBe('5 levels ahead of the bot (bot in level 39). Every level up to the next check has a plan.');
        expect(text([], { chain: { state: 'done' } }, [goal(39, 'location')]))
            .toBe('The next check is in the bot\'s level (39), so there is nothing to solve ahead.');
        expect(text([], { chain: { state: null } }, [])).toBe('The bot has no route, so nothing is being solved ahead.');
        // the bot reached the last room of a route whose chain had stopped: the check is here
        expect(text(['ready'], { chain: { state: 'stopped', stopReason: 'hop 1 (level 39): no page snapshot' } }, [goal(39, 'location')]))
            .toBe('The next check is in the bot\'s level (39), so there is nothing to solve ahead.');
        // T3 — a route in hand, nothing being solved yet
        expect(text([], { chain: { state: 'waiting-live' } })).toBe('0 levels ahead of the bot (bot in level 39).');
    });

    it('a route that does NOT end at a check: "The whole route has a plan.", only once every room on it has one', () => {
        const door = [goal(39), goal(40), goal(41)];
        expect(text(['live', 'ready', 'ready'], { chain: { state: 'done' } }, door))
            .toBe('2 levels ahead of the bot (bot in level 39). The whole route has a plan.');
        expect(text(['live', 'ready', 'solving'], {}, door)).toBe('1 level ahead of the bot (bot in level 39). Solving level 41 now.');
        expect(text([], { chain: { state: 'waiting-live' } }, door)).toBe('0 levels ahead of the bot (bot in level 39).');
        // it ends in the bot's own room: that room's own plan is what counts
        const h = createSolveHandover({ now: () => 0 });
        const own = facts([], { chain: { state: 'done' } }, [goal(39)]);
        expect(h.position(own).text).toBe('0 levels ahead of the bot (bot in level 39).');
        h.note(note(LIVE, 7, 39, 1, { final: true }));
        expect(h.position(own).text).toBe('0 levels ahead of the bot (bot in level 39). The whole route has a plan.');
    });

    it('a stopped chain: finished plans still count; out of time says so, any other reason does not', () => {
        const stop = (stopReason) => text(['live', 'ready', 'ready', 'refused'], { chain: { state: 'stopped', stopReason } });
        expect(stop('the ahead solve of level 42 (hop 3) refused: solverBot(js-runtime-L42-exit): the caller\'s anytime deadline (`shouldStop`) was reached'))
            .toBe('2 levels ahead of the bot (bot in level 39). Solving ahead stopped at level 42: no plan was found in time.');
        expect(stop('hop 3 (level 42): no page snapshot')).toBe('2 levels ahead of the bot (bot in level 39). Solving ahead stopped at level 42.');
    });

    it('the bot\'s room solved LIVE (no consumed entry) and the bot\'s room ADOPTED count the same way', () => {
        expect(solverPosition(facts(['live', 'ready', 'ready', 'solving'])).count).toBe(2);
        expect(solverPosition(facts(['consumed', 'ready', 'ready', 'solving'])).count).toBe(2);
    });

    it('ACROSS A CROSSING the number drops once and never comes back up, in every order of the three updates', () => {
        const shrunk = ROUTE.slice(1);
        const seen = [
            facts(['live', 'ready', 'ready', 'ready', 'solving']),
            facts(['live', 'ready', 'ready', 'ready', 'solving'], { roomLevel: 40 }),   // crossed, not asked yet
            facts(['live', 'consumed', 'ready', 'ready', 'solving'], { roomLevel: 40 }), // adopted, the route not shrunk
            facts(['consumed', 'ready', 'ready', 'solving'], { roomLevel: 40 }, shrunk), // the route shrunk
        ].map((f) => solverPosition(f).count);
        expect(seen).toEqual([3, 2, 2, 2]);
        // the room not known: the consumed entry alone says where the bot is
        expect(solverPosition(facts(['live', 'consumed', 'ready', 'ready', 'solving'], { roomLevel: null }))).toMatchObject({ count: 2, room: 40 });
        // the route shrinks first; the page still reports the old room
        expect(solverPosition(facts(['ready', 'ready', 'ready', 'solving'], { roomLevel: 39 }, shrunk)).count).toBe(2);
    });

    it('a level visited twice counts twice; an unfinished entry ends the row; a discard leaves 0', () => {
        const twice = [goal(39), goal(40), goal(39), goal(40), goal(41, 'location')];
        expect(solverPosition(facts(['live', 'ready', 'ready', 'ready', 'solving'], {}, twice)).count).toBe(3);
        expect(solverPosition(facts(['live', 'ready', 'solving', 'ready'])).count).toBe(1);
        expect(solverPosition(facts([], { roomLevel: 40, chain: { state: 'waiting-live' } }, ROUTE.slice(1))).count).toBe(0);
    });

    it('no chain: no line at all; no route: no short form under the game', () => {
        expect(solverPosition({ chain: null })).toBe(null);
        expect(solverPosition(null)).toBe(null);
        expect(solverPosition(facts(['live', 'ready', 'solving'])).short).toBe('1 ahead');
        expect(solverPosition(facts([], {}, [])).short).toBe('');
    });

    it('the stop reason this reads is the solver\'s and the chain\'s own wording', async () => {
        const { readFileSync } = await import('node:fs');
        const read = (f) => readFileSync(new URL(`../seedlingDemo/${f}`, import.meta.url), 'utf8');
        expect(read('solverBot.js')).toContain('anytime deadline (\\`shouldStop\\`) was reached');
        const core = read('solveAheadCore.js');
        for (const w of ['`the live solve of level ${', '`the ahead solve of level ${', '`hop ${next} (level ${']) expect(core).toContain(w);
    });
});

describe('⛓ THE TEXTS', () => {
    it('every text is in HANDOVER_TEXTS (one place), as approved', () => {
        expect(Object.isFrozen(HANDOVER_TEXTS)).toBe(true);
        expect(Object.keys(HANDOVER_TEXTS).sort()).toEqual(['ahead', 'allPlanned', 'buttonFollow', 'buttonHold', 'discarded', 'lastSolve',
            'mapCaption', 'nextCheckHere', 'noRoute', 'otherRoom', 'shortAhead', 'solvedAhead', 'solvingAhead', 'solvingBotRoom', 'solvingNow',
            'stopped', 'stoppedNoTime', 'unrecordedSolved', 'unrecordedSolving', 'wholeRoute']);
        expect(HANDOVER_TEXTS.mapCaption(46, 39)).toBe('Level 46 as it first loads (the bot is in level 39).');
        expect([HANDOVER_TEXTS.buttonHold, HANDOVER_TEXTS.buttonFollow]).toEqual(['Show the bot\'s level', 'Follow the solver']);
    });
});
