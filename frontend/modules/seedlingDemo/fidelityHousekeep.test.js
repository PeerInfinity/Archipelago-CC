/**
 * seedling-fidelity-housekeep D1 — A SOLVER CAN'T-DO THAT ARRIVES AS A PLAIN THROW LEAVES `solveSegment` AS A
 * `SolverRefusal`, BY NAME (`solverBot.REFUSAL_BY_NAME`).
 *
 * The three measured sites (model only, the committed atlas):
 *   - `levelRun`'s press on a FROZEN tick (`code: 'FROZEN_TICK_PRESS'`): sweep leg 631, L74 booted on the L73 door's
 *     button — the arrival drops `fallrock@288,144` and the walk's sword press lands in the freeze;
 *   - `botDriverV2.findExit`'s teleporter on a PIT tile: survey step 113, L43's door to L37 at (144,64);
 *   - `botDriverV2.runHold`'s presser no responder answers: ROCKMOVE's leg 311 with L29's fallrock removed and its
 *     button kept.
 * Each one: the class (`SolverRefusal`), the obstacle kind, the original on `cause` (class and code), the words kept,
 * and the RK class `progressKind` gives it — on the refusal AND on the cause (a progress frame the throw unwinds
 * through reads the cause), never `error` or `other`. A NESTED `solveSegment` does not convert (only the outermost
 * does: a frozen-tick press throws mid-`advance`, so no rung may catch it as a refusal and go on).
 */
import { describe, expect, it } from 'vitest';
import { loadAtlas } from './levelSource.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { arrivalStaging } from './fidelityArrival.js';
import { SEEDLING_SET_PATCHES, patchedMapDocument } from './seedlingSetPatches.js';
import { REFUSAL_BY_NAME, SolverRefusal, solveSegment } from './solverBot.js';
import { BotDriverV2Error } from './botDriverV2.js';
import { progressKind } from './solveProgress.js';
import { withContactFidelity } from './contactFidelity.js';

// ⛓ wave-19 harvest: the rules arc's rock removal (main 879bec39a5) delivers L74 and L29 WITHOUT their fallrock and
// button, so the delivered set no longer reaches the frozen press or the orphan presser. These rows stage the set as it
// stood before those four rows (every other patch kept); the orphan row then removes L29's rock alone, as ROCKMOVE's
// remove arm did.
const ROCK_ROWS = new Set(['l74-fallrock-removed', 'l74-button-removed', 'l29-fallrock-removed', 'l29-button-removed']);
const ATLAS = patchedMapDocument(loadAtlas(), SEEDLING_SET_PATCHES.filter((p) => !ROCK_ROWS.has(p.id)));
const withoutEntity = (doc, level, type, x, y) => ({ ...doc,
    levels: doc.levels.map((r) => (r.level !== level ? r
        : { ...r, entities: r.entities.filter((e) => !(e.type === type && e.x === x && e.y === y)) })) });

const solve = (doc, level, boot, goal, extra = {}) => {
    const run = createRunForStaging(arrivalStaging({ level, ...boot }, { items: ['hasSword'] }), levelSourceFromAtlas(doc));
    return solveSegment({ run, goals: [goal], name: `housekeep-L${level}`, boot: { level, ...boot }, ...extra });
};
const thrown = (f) => { try { f(); } catch (e) { return e; } throw new Error('expected a throw'); };

// ⛓ `arrivalButtonArm` OFF: the arrival's rock freezes the tick AFTER the first, so the press at t0 meets it. ON, the first
// tick itself is the frozen one and the same goal is refused at the button instead (its own row below).
const L74_BUTTON_LATE = { arrivalButtonArm: false };
const FROZEN = () => solve(ATLAS, 74, { x: 288, y: 128 }, { kind: 'reach-exit', exit: { x: 288, y: 144 } });
const PIT = () => solve(ATLAS, 43, { x: 176, y: 448 }, { kind: 'reach-exit', exit: { x: 144, y: 64 } });
const ORPHAN = () => solve(withoutEntity(ATLAS, 29, 'fallrock', 112, 112), 29, { x: 16, y: 224 },
    { kind: 'reach-exit', exit: { x: 112, y: 32 } });

describe('housekeep D1: a named throw leaves solveSegment as a SolverRefusal', () => {
    it('declares the four kinds and the two codes', () => {
        expect(REFUSAL_BY_NAME.kinds).toEqual(['unmodelled-frozen-press', 'unmodelled-pit-teleporter', 'orphan-presser',
            'unmodelled-ghost-swing']);
        expect(REFUSAL_BY_NAME.codes).toEqual({ FROZEN_TICK_PRESS: 'unmodelled-frozen-press',
            GHOST_SWING_NO_SWORD: 'unmodelled-ghost-swing' });
    });

    // ⛓ hammer GHOST-STRIKE-GATE hand-over (parked by ⚖ the user 2026-11-12): a hand-staged Ghost-Sword-only run (no AP
    // route delivers one) used to crash on levelRun's ghostsword press; it now leaves the solve as a NAMED refusal.
    it('a Ghost-Sword-only run (L6 from the L7 door, hand-staged): the ghostsword press at t0 is a named refusal', () => {
        const e = thrown(() => {
            const run = createRunForStaging(arrivalStaging({ level: 6, x: 16, y: 32 }, { items: ['hasGhostSword'] }),
                levelSourceFromAtlas(ATLAS));
            return solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { x: 32, y: 0 } }], name: 'housekeep-ghost-L6',
                boot: { level: 6, x: 16, y: 32 }, dashMode: 'all' });
        });
        expect(e instanceof SolverRefusal).toBe(true);
        expect(e.obstacle).toEqual({ kind: 'unmodelled-ghost-swing', code: 'GHOST_SWING_NO_SWORD' });
        expect(e.cause.code).toBe('GHOST_SWING_NO_SWORD');
        expect(e.message).toMatch(/^levelRun: the ghostsword press at tick 0 in level 6: the run holds the GHOST SWORD and not the sword/);
        expect(progressKind(e)).toBe('unmodelled');
    });

    it('sweep leg 631 (L74 on the L73 door\'s button), arrivalButtonArm OFF: the frozen-tick press', () => {
        const e = withContactFidelity(L74_BUTTON_LATE, () => thrown(FROZEN));
        expect(e.name).toBe('SolverRefusal');
        expect(e instanceof SolverRefusal).toBe(true);
        expect(e.obstacle).toEqual({ kind: 'unmodelled-frozen-press', code: 'FROZEN_TICK_PRESS' });
        expect(e.cause.name).toBe('Error');
        expect(e.cause.code).toBe('FROZEN_TICK_PRESS');
        expect(e.byName).toEqual({ name: 'Error', code: 'FROZEN_TICK_PRESS' });
        expect(e.message).toMatch(/^levelRun: a sword press at tick 0 would fire its rect on a FROZEN tick \(a button-dropped fallrock\)/);
        expect(e.message).toBe(e.cause.message);
        expect(progressKind(e)).toBe('unmodelled');
        expect(progressKind(e.cause)).toBe('unmodelled');
    });

    it('the same leg, arrivalButtonArm ON: no press meets a frozen tick, and the refusal names the button', () => {
        const e = withContactFidelity({ arrivalButtonArm: true }, () => thrown(FROZEN));
        expect(e instanceof SolverRefusal).toBe(true);
        expect(e.obstacle).toMatchObject({ kind: 'proximity-hazard', id: 'button@288,128', tag: 'button' });
        expect(e.message).not.toMatch(/FROZEN tick/);
    });

    // ⛓ PITPORT's flip (⚖ user "Harvest + flip, re-pin", 2026-10-23): ON a LIVE door on its pit is an exit (the game takes
    // the door) — this named refusal is the OFF arm's.
    it('survey step 113 (L43\'s door to L37): the teleporter on a pit tile (pitTeleporterCrossing OFF)', () => {
        const e = withContactFidelity({ pitTeleporterCrossing: false }, () => thrown(PIT));
        expect(e.name).toBe('SolverRefusal');
        expect(e instanceof SolverRefusal).toBe(true);
        expect(e.obstacle).toEqual({ kind: 'unmodelled-pit-teleporter', id: 'teleporter@144,64', tile: [9, 4] });
        expect(e.cause instanceof BotDriverV2Error).toBe(true);
        expect(e.message).toMatch(/^the teleporter at \(144,64\) in level 43 stands ON a PIT tile \(9,4\)/);
        expect(progressKind(e)).toBe('unmodelled');
        expect(progressKind(e.cause)).toBe('unmodelled');
    });

    it('ROCKMOVE leg 311 (L29, the rock removed, its button kept): the orphan presser', () => {
        const e = thrown(ORPHAN);
        expect(e.name).toBe('SolverRefusal');
        expect(e instanceof SolverRefusal).toBe(true);
        expect(e.obstacle).toEqual({ kind: 'orphan-presser', id: 'button@112,128' });
        expect(e.cause instanceof BotDriverV2Error).toBe(true);
        expect(e.message).toMatch(/hold: button@112,128 presses group t=0, which NO responder in level 29 answers/);
        expect(e.message).toMatch(/the hold resolves to NOTHING in this level \(housekeep D1\)\.$/);
        expect(progressKind(e)).toBe('does-not-apply');
        expect(progressKind(e.cause)).toBe('does-not-apply');
    });

    it('under the progress hook: the segment ends refused, its last why the refusal, no node tallies error', () => {
        let peek = null;
        const e = withContactFidelity(L74_BUTTON_LATE, () => thrown(() => solve(ATLAS, 74, { x: 288, y: 128 },
            { kind: 'reach-exit', exit: { x: 288, y: 144 } }, { onProgress: (site, p) => { peek = p; } })));
        expect(e.name).toBe('SolverRefusal');
        expect(e instanceof SolverRefusal).toBe(true);
        const snap = typeof peek === 'function' ? peek() : peek;
        expect(snap.segment.outcome).toBe('refused');
        expect(snap.lastWhy.kind).toBe('unmodelled');
        expect(snap.lastWhy.name).toBe('SolverRefusal');
        const kinds = {};
        const walk = (n) => {
            for (const [k, c] of Object.entries(n.rejectionKinds ?? {})) kinds[k] = (kinds[k] ?? 0) + c;
            for (const ch of n.children ?? []) walk(ch);
        };
        walk(snap.tree);
        expect(kinds.error ?? 0).toBe(0);
        expect(kinds.other ?? 0).toBe(0);
        expect(kinds.unmodelled ?? 0).toBeGreaterThan(0);
    });

    it('a NESTED solveSegment does not convert: only the outermost one does', () => {
        let inner = null;
        const e = thrown(() => solve(ATLAS, 74, { x: 288, y: 128 }, { kind: 'reach-exit', exit: { x: 288, y: 144 } },
            // `walk` is emitted inside the outer segment's loop (`segment` is emitted before it is entered)
            // ⛓ PITPORT's flip: the inner refusal is the pit door's OFF arm
            { onProgress: (site) => { if (site === 'walk' && inner === null) inner = withContactFidelity({ pitTeleporterCrossing: false }, () => thrown(PIT)); } }));
        expect(inner?.name).toBe('BotDriverV2Error');
        expect(inner.obstacle?.kind).toBe('unmodelled-pit-teleporter');
        expect(e.name).toBe('SolverRefusal');
    });
});
