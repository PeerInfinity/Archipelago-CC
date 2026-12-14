/**
 * ⛓ SOLVE-AHEAD UI HANDOVER (slice `seedling-solve-ahead-ui-handover`; ⚖ the maintainer 2026-12-14, Q1–Q5) — which solve
 * the Solver section shows at a crossing, and the line above its headline. One row per crossing state: ADOPTED (ended,
 * still running, never recorded), DISCARDED (a mismatch), NONE (another room's solve). The behaviour before the slice
 * ("keep the last LIVE solve shown") is what these rows refuse.
 */
import { describe, expect, it } from 'vitest';

import { createSolveHandover, handoverLine, HANDOVER_TEXTS, stateLevel } from './seedlingSolveHandover.js';

const LIVE = 1;
const AHEAD = 2;
/** A feed note: service `service`, solve `solveId`, room `level`; `ahead` tags an ahead service's note. */
const note = (service, solveId, level, seq, { final = false, ahead = false } = {}) => ({
    service, solveId, final, ...(ahead ? { ahead: true } : {}),
    snapshot: { seq, request: { level, name: `js-runtime-L${level}-exit` }, segment: { index: 0, pass: 'dashless', outcome: final ? 'solved' : 'running' } },
});
const adopted = (level, solveId, fromLevel, extra = {}) => ({ type: 'adopted', level, solveId, fromLevel, inFlight: false, ...extra });

/** The room L39 solved live and ended; the ahead solve #5 of L40 (started in L39) heard to its end. */
function crossingRig({ aheadFinal = true } = {}) {
    const h = createSolveHandover({ now: () => 0 });
    h.note(note(LIVE, 7, 39, 1));
    h.note(note(LIVE, 7, 39, 2, { final: true }));
    h.note(note(AHEAD, 5, 40, 1, { ahead: true }));
    if (aheadFinal) h.note(note(AHEAD, 5, 40, 2, { final: true, ahead: true }));
    return h;
}

describe('⛓ UI HANDOVER — the model', () => {
    it('an AHEAD note is never shown by itself: the live solve stays shown until the room adopts', () => {
        const h = crossingRig();
        expect(h.shown.solveId).toBe(7);
        expect(stateLevel(h.shown)).toBe(39);
        expect(handoverLine(h.info, h.shown, 39)).toBe('');
    });

    it('ADOPTED, ended: the ahead solve is shown (not the previous room\'s), with "Solved ahead while the bot was in level 39."', () => {
        const h = crossingRig();
        const shown = h.aheadEvent(adopted(40, 5, 39));
        expect(shown).toBe(h.shown);
        expect(stateLevel(h.shown)).toBe(40);
        expect(h.shown.final).toBe(true);
        expect(handoverLine(h.info, h.shown, 40)).toBe('Solved ahead while the bot was in level 39.');
        // a late note of L39's live solve (a later seq of the same solve) does not take the panel back
        expect(h.note(note(LIVE, 7, 39, 3, { final: true }))).toBe(null);
        expect(stateLevel(h.shown)).toBe(40);
    });

    it('ADOPTED, still running: its later notes move the panel, "…The bot waits for this solve.", then "Solved ahead…" at its end', () => {
        const h = crossingRig({ aheadFinal: false });
        h.aheadEvent(adopted(40, 5, 39, { inFlight: true }));
        expect(stateLevel(h.shown)).toBe(40);
        expect(handoverLine(h.info, h.shown, 40)).toBe('Solving ahead (started while the bot was in level 39). The bot waits for this solve.');
        expect(h.note(note(AHEAD, 5, 40, 2, { ahead: true }))?.seq).toBe(2);
        const end = h.note(note(AHEAD, 5, 40, 3, { final: true, ahead: true }));
        expect(end.final).toBe(true);
        expect(handoverLine(h.info, h.shown, 40)).toBe('Solved ahead while the bot was in level 39.');
    });

    it('ADOPTED, never recorded (nobody listened when it started): the empty state, the fallback line, then its ticks at `ready`', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 39, 1, { final: true }));
        h.aheadEvent(adopted(40, 9, 39, { inFlight: true }));
        expect(h.shown.snapshot).toBe(null);
        expect(handoverLine(h.info, h.shown, 40)).toBe(HANDOVER_TEXTS.unrecordedSolving(39));
        expect(h.aheadEvent({ type: 'ready', level: 40, solveId: 9, fromLevel: 39, ticks: 508 })).toBe(h.shown);
        expect(handoverLine(h.info, h.shown, 40))
            .toBe('Solved ahead while the bot was in level 39: a 508-tick route (16.9 s of play). Its progress was not recorded.');
        // adopted already ended: the ticks come with the adoption itself
        const g = createSolveHandover({ now: () => 0 });
        g.aheadEvent(adopted(40, 9, 39, { ticks: 120 }));
        expect(handoverLine(g.info, g.shown, 40)).toBe(HANDOVER_TEXTS.unrecordedSolved(39, 120));
    });

    it('ADOPTED IN FLIGHT before its FIRST note: asked while listening → "Solving ahead…", not "not recorded"; unasked → not recorded', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 3, 1, { final: true }));
        expect(h.aheadEvent({ type: 'solving', index: 1, level: 2, solveId: 1, fromLevel: 3 }, { listening: true })).toBe(null);
        h.aheadEvent(adopted(2, 1, 3, { inFlight: true }));
        expect(h.info.follow.recorded).toBe(false);
        expect(handoverLine(h.info, h.shown, 2)).toBe('Solving ahead (started while the bot was in level 3). The bot waits for this solve.');
        // its first note arrives: shown, recorded
        h.note(note(AHEAD, 1, 2, 1, { ahead: true }));
        expect(h.info.follow.recorded).toBe(true);
        expect(stateLevel(h.shown)).toBe(2);
        // a solve that started while the view was NOT listening: the fallback
        const g = createSolveHandover({ now: () => 0 });
        g.aheadEvent({ type: 'solving', index: 1, level: 2, solveId: 1, fromLevel: 3 }, { listening: false });
        g.aheadEvent(adopted(2, 1, 3, { inFlight: true }));
        expect(handoverLine(g.info, g.shown, 2)).toBe(HANDOVER_TEXTS.unrecordedSolving(3));
        // asked, but it ended with no note at all (it cannot, by the tap: the final is posted before the result): its ticks
        g.reset();
        g.aheadEvent({ type: 'solving', index: 1, level: 2, solveId: 1, fromLevel: 3 }, { listening: true });
        g.aheadEvent(adopted(2, 1, 3, { ticks: 90 }));
        expect(handoverLine(g.info, g.shown, 2)).toBe(HANDOVER_TEXTS.unrecordedSolved(3, 90));
    });

    it('an adoption names its solve EXACTLY: an ahead state of another solve, or of the same id on another level, is not taken', () => {
        const h = crossingRig();
        h.aheadEvent(adopted(41, 5, 39));   // solve #5 is L40's: not L41's
        expect(h.shown.snapshot).toBe(null);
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
        expect(stateLevel(h.shown)).toBe(2);
        expect(handoverLine(h.info, h.shown, 2)).toBe('Solving ahead (started while the bot was in level 3). The bot waits for this solve.');
    });

    it('a NEW live solve ends the follow (a held retry or a refusal after the adoption): the in-room solve is shown', () => {
        const h = crossingRig({ aheadFinal: false });
        h.aheadEvent(adopted(40, 5, 39, { inFlight: true }));
        const next = h.note(note(LIVE, 8, 40, 1));
        expect(next.solveId).toBe(8);
        expect(h.info.follow).toBe(null);
        expect(handoverLine(h.info, h.shown, 40)).toBe('');
        // and the followed ahead solve's later notes no longer move the panel
        expect(h.note(note(AHEAD, 5, 40, 2, { ahead: true }))).toBe(null);
    });

    it('DISCARDED: the line names the level and the raw fields, stays while the in-room solve runs, and goes when it ends', () => {
        const h = crossingRig();
        h.aheadEvent({ type: 'mismatch', level: 40, solveId: 5, fromLevel: 39, fields: ['live.digest', 'perTick.length'] });
        const line = 'The plan solved ahead for level 40 did not match the game (differs at: live.digest, perTick.length), so it is being solved again here.';
        expect(handoverLine(h.info, h.shown, 40)).toBe(line);   // before the in-room solve's first note
        h.note(note(LIVE, 8, 40, 1));
        expect(handoverLine(h.info, h.shown, 40)).toBe(line);
        h.note(note(LIVE, 8, 40, 2, { final: true }));
        expect(handoverLine(h.info, h.shown, 40)).toBe('');
        // the next live solve drops it altogether
        h.note(note(LIVE, 9, 41, 1));
        expect(h.info.discard).toBe(null);
    });

    it('NONE: a solve of another room says so ("This is level 39\'s solve. Level 40 has no solve yet."); its own room, nothing', () => {
        const h = createSolveHandover({ now: () => 0 });
        h.note(note(LIVE, 7, 39, 1, { final: true }));
        expect(handoverLine(h.info, h.shown, 40)).toBe('This is level 39\'s solve. Level 40 has no solve yet.');
        expect(handoverLine(h.info, h.shown, 39)).toBe('');
        expect(handoverLine(h.info, h.shown, null)).toBe('');   // room not known
        expect(handoverLine(h.info, createSolveHandover().shown, 40)).toBe('');   // nothing solved yet
    });

    it('the ahead store is bounded, and `reset` forgets everything', () => {
        const h = createSolveHandover({ now: () => 0 });
        for (let i = 1; i <= 40; i += 1) h.note(note(AHEAD, i, 100 + i, 1, { final: true, ahead: true }));
        h.aheadEvent(adopted(101, 1, 100));
        expect(h.info.follow.recorded).toBe(false);   // the oldest fell out
        h.aheadEvent(adopted(140, 40, 139));
        expect(h.info.follow.recorded).toBe(true);
        h.reset();
        expect(h.info).toEqual({ follow: null, discard: null });
        expect(h.shown.snapshot).toBe(null);
    });

    it('every text is in HANDOVER_TEXTS (one place): the module writes no other sentence', () => {
        expect(Object.keys(HANDOVER_TEXTS).sort()).toEqual(['discarded', 'otherRoom', 'solvedAhead', 'solvingAhead', 'unrecordedSolved', 'unrecordedSolving']);
        expect(Object.isFrozen(HANDOVER_TEXTS)).toBe(true);
    });
});
