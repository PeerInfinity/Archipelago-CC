/**
 * tutorialWalk.js — playing a whole tutorial the way its in-app walk row does,
 * and THE RATCHET that grades the result against the tutorial's record.
 *
 * ⚖ The user, 2026-10-10: every tutorial is written now, finished feature or
 * not; an in-progress one records the first step that does not work yet
 * (`firstFailingStep`, tutorialShape.js). Its walk row then:
 *   - FAILS when an EARLIER step fails — a regression;
 *   - FAILS when the recorded step now works — move the record on (or mark
 *     the tutorial ready), so it cannot quietly go stale;
 *   - passes when the walk ends exactly at the recorded step.
 *
 * An OUTSIDE step (a terminal command) that has no `standIn` ends the walk
 * as a STOP, not a failure (⚖ design check A2, 2026-10-10): the test cannot
 * run a terminal. It is recorded in `firstFailingStep` the same way, and the
 * verdict names it as a stop.
 *
 * A BY-HAND step (`byHand`) is walked by its `standIn` too; it always has one.
 *
 * A TERMINAL tutorial (⚖ the user, 2026-10-14) records no step: its walk must
 * stop exactly at `terminalStep` — the first outside step with no stand-in.
 * Ending earlier is a regression; completing means every outside step gained a
 * stand-in, so it can be ready (the user's call).
 *
 * Pure: the walk is handed the functions that perform a step, so the loop and
 * the verdict are unit-tested in node; the in-app row hands it the panel's.
 */
import { panelSteps, terminalStep } from './tutorialShape.js';

/**
 * Walk every step the panel walks, in order.
 *   perform(entry)  performs an in-app step (throws when it cannot)
 *   standIn(entry)  runs an outside or by-hand step's stand-in
 *   waitDone(entry) resolves true once the step's `done` holds (true at once
 *                   for a step with no `done`)
 * `steps`: the steps to walk, as the panel holds them (in a tutorial's own mode it leaves some out).
 * → { end: 'complete' } | { end: 'failed' | 'stopped', index, stepId, why }
 */
export async function walkTutorial(tutorial, { perform, standIn, waitDone, onStep }, steps = panelSteps(tutorial)) {
    for (const entry of steps) {
        const { step, index } = entry;
        onStep?.(entry);
        const at = (end, why) => ({ end, index, stepId: step.id, why });
        if (step.outside && !step.standIn) return at('stopped', 'an outside step with no stand-in');
        try {
            if (step.outside || step.byHand) await standIn(entry);
            else await perform(entry);
        } catch (e) {
            return at('failed', e?.message ?? String(e));
        }
        let done = false;
        try { done = await waitDone(entry); } catch (e) { return at('failed', `done check threw: ${e?.message ?? e}`); }
        if (!done) return at('failed', 'its done check never held');
    }
    return { end: 'complete' };
}

function describe(outcome, n) {
    if (outcome.end === 'complete') return 'every step works';
    const verb = outcome.end === 'stopped' ? 'stops' : 'fails';
    return `${verb} at step ${outcome.index + 1} of ${n} (${outcome.stepId}): ${outcome.why}`;
}

/**
 * Grade a walk against the tutorial's record → { ok, message }.
 * `ready` must complete. `terminal` must stop exactly at `terminalStep`.
 * `in-progress` must end exactly at `firstFailingStep` (null = it must
 * complete). `steps`: the steps that were walked.
 */
export function ratchetVerdict(tutorial, outcome, steps = panelSteps(tutorial)) {
    const now = describe(outcome, steps.length);
    if (tutorial.status === 'ready') {
        return outcome.end === 'complete'
            ? { ok: true, message: `ready: ${now}` }
            : { ok: false, message: `ready, but it ${now}` };
    }
    if (tutorial.status === 'terminal') {
        const stop = terminalStep(tutorial, steps);
        if (outcome.end === 'stopped' && outcome.index === stop?.index) {
            return { ok: true, message: `needs a terminal: ${now}` };
        }
        if (outcome.end === 'complete') {
            return { ok: false, message: `needs a terminal, but ${now}: it can be ready (ask the user)` };
        }
        return { ok: false, message: `REGRESSION: it ${now}; a terminal tutorial stops at step ${stop.index + 1} (${stop.step.id})` };
    }
    const recorded = tutorial.firstFailingStep;
    const recordedIndex = recorded === null ? steps.length : steps.findIndex(({ step }) => step.id === recorded);
    const reached = outcome.end === 'complete' ? steps.length : outcome.index;
    if (reached === recordedIndex) {
        return { ok: true, message: `in progress, as recorded: ${now}` };
    }
    if (reached < recordedIndex) {
        const was = recorded === null ? 'every step worked' : `the record says step ${recordedIndex + 1} (${recorded})`;
        return { ok: false, message: `REGRESSION: it ${now}; ${was}` };
    }
    const next = outcome.end === 'complete' ? 'null (or mark it ready)' : `'${outcome.stepId}'`;
    return {
        ok: false,
        message: `the record is STALE: step ${recordedIndex + 1} (${recorded}) works now, and it ${now}. `
            + `Set firstFailingStep to ${next}.`,
    };
}
