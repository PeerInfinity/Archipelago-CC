/**
 * tutorialRecordedWaits.js — the walk rows that need not sit out their RECORDED step's whole done-wait.
 *
 * ⚖ the maintainer, 2026-12-03 (test audit a3, "Yes, all of them"): an in-progress tutorial's walk passes only when it
 * fails at its recorded `firstFailingStep` (tutorialWalk.js). For the steps named here the walk can do nothing
 * that makes `done` hold (a by-hand step, or an action whose dialog the test page never answers), so every green
 * run waited out the step's full `doneTimeoutMs` (60 s, or the 15 s default) for an answer that never comes.
 * The walk now waits `RECORDED_STEP_WAIT_MS` there instead.
 *
 * "A step that becomes walkable is noticed" is kept three ways:
 *   1. `done` is still polled at that step (every 250 ms for RECORDED_STEP_WAIT_MS): a fix that makes it hold
 *      turns the row STALE (red) exactly as before. Each of these steps' `done` is a DOM read after a click or a
 *      key, which holds within one poll once the step works.
 *   2. An entry applies ONLY while it names the tutorial's current `firstFailingStep`. Move the record on and the
 *      entry stops matching, so every step gets its full wait back; `staleRecordedWaits` (pinned by
 *      tutorialRecordedWaits.test.js) fails then, until the entry is removed or moved too.
 *   3. A `failed` state still ends the wait at once, as before.
 * The loss, as the maintainer's Q2 put it: a fix whose `done` needs longer than RECORDED_STEP_WAIT_MS would read "in
 * progress, as recorded" until whoever lands it moves the record.
 *
 * ⛔ No other tutorial is listed: the whole-game walk's 180 s bot-plays wait (audit a1) was not approved.
 */
export const RECORDED_STEP_WAIT_MS = 3000;

/** tutorial id → the recorded step whose wait is cut. */
export const SHORT_RECORDED_WAITS = Object.freeze({
    'apcalc-demo': 'reach-target',
    'start-workbench': 'external-module',
    'start-saving-your-setup': 'clear-mode',
    'dev-region-marking-tool': 'mark-region',
});

/** How long the walk waits for `step`'s done in `tutorial`, given the step's own wait `fullMs`. */
export function recordedStepWaitMs(tutorial, step, fullMs) {
    const short = SHORT_RECORDED_WAITS[tutorial.id] === step.id
        && tutorial.status === 'in-progress' && tutorial.firstFailingStep === step.id;
    return short ? Math.min(RECORDED_STEP_WAIT_MS, fullMs) : fullMs;
}

/** Entries that no longer name their tutorial's recorded step (or name no tutorial) → [{ id, step, why }]. */
export function staleRecordedWaits(tutorials) {
    const byId = new Map(tutorials.map((t) => [t.id, t]));
    return Object.entries(SHORT_RECORDED_WAITS).flatMap(([id, step]) => {
        const t = byId.get(id);
        if (!t) return [{ id, step, why: 'no such tutorial' }];
        if (t.status !== 'in-progress' || t.firstFailingStep !== step) {
            return [{ id, step, why: `the record is ${t.status} / ${JSON.stringify(t.firstFailingStep)}` }];
        }
        return [];
    });
}
