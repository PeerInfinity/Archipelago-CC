/**
 * apworldEditor/saveCheck — **DOES THE ROOM A SAVE JUST WROTE STILL FIT ITS RULES, AND CAN THE WORLD STILL BE WON?**
 * (edit-room-warn; ⚖ the maintainer 2026-12-20: a save changes no rule for this and is never refused; it only warns.)
 *
 * Asked AFTER the save, in a worker beside the page (`regionRegenerateWorker.js`, its own instance), because one room can
 * take seconds. Two independent questions, so a failure of the first never hides the second:
 *   1. which rules of the region, as they stand after the save, promise more than its room allows. The substrate answers
 *      (`regionRoundTrip.looserRules`); one that declares none is not asked. The state BEFORE the save plays no part:
 *      after a first warning the person edits again, and silence would read as "fixed".
 *   2. the goal: reached by the rules of `before`, and not by the rules of `after`. The panel hands the world as it was
 *      opened (⚖ the maintainer 2026-12-20): a second edit that does not mend a lost world warns again.
 *
 * The answer is about `after` and nothing else. The caller shows it only while that is still its document.
 * A rule check that ends without a verdict (undecided, over its time, the worker failed) says so in one sentence of its
 * own (⚖ the maintainer 2026-12-20), never beside the rule warning; `undecided` names why, for the log. A goal check
 * that cannot say stays silent (`goalUndecided`, for the log).
 *
 * ⛔ No substrate named and no DOM: the panel, the worker and node rows import this file alike.
 */
import { SAVE_CHECK_JOB, REGION_GENERATION_TIMEOUT_DEFAULT_S, runRegenerateInWorker } from './regionGenerationRun.js';
import { goalReachedByRules } from '../procgenPipeline/spherePlanner.js';

/**
 * The wording after Edit ▸ (⚖ the maintainer 2026-12-20, word for word). Another save passes its own; one without
 * `notChecked` says nothing when the rules could not be checked.
 */
export const EDITED_ROOM_WORDING = Object.freeze({
    misfit: (region) => `⚠ The edited room does not fit the rules of "${region}".`,
    advice: 'Undo, edit the room again, or change the rules.',
    notChecked: (region) => `The rules of "${region}" could not be checked against the edited room.`,
});

/**
 * The wording after a Generate with a library room (⚖ the maintainer 2026-12-20: both warnings,
 * 6cbdbfed-cea5-4bb5-b710-d5fe9acc70bd; `notChecked` and the words, f9ef9142-5b96-4abd-8dde-f0704ac32ae2).
 */
export const LIBRARY_ROOM_WORDING = Object.freeze({
    misfit: (region) => `⚠ This room does not fit the rules of "${region}".`,
    advice: 'Undo, choose another room, or change the rules.',
    notChecked: (region) => `The rules of "${region}" could not be checked against this room.`,
});

/** What stands under a save that lost the goal (⚖ the maintainer 2026-12-20, word for word). */
export const LOST_GOAL_WARNING = '⚠ By its rules, this world can\'t be won any more.';

/** The rule warning: every name, exits first. */
export function looserRulesWarning(region, looser, wording) {
    const names = looser.map((r) => `${r.kind} "${r.name}"`).join(', ');
    return `${wording.misfit(region)} They promise more than the room allows for: ${names}. ${wording.advice}`;
}

/**
 * ⛓ Did the rule check end without a verdict? Undecided (or threw) in the worker, or no answer from it at all: over its
 * time, the worker failed or refused. `asksRules`: the room's substrate has a rule check, so a missing answer missed one.
 * A stopped check is no such end: it is about a document no longer on the page.
 */
export function ruleCheckUnanswered(answer, { asksRules = true } = {}) {
    if (!answer || answer.cancelled) return false;
    return answer.ok === false ? asksRules : Boolean(answer.undecided);
}

/** The lines an answer gives, in the order they stand: the rule warning, or else the sentence that they could not be checked; the goal. */
export function saveCheckWarnings(answer, region, wording, { asksRules = true } = {}) {
    const misfit = answer?.ok !== false && answer?.looser?.length > 0;
    const unchecked = !misfit && wording.notChecked && ruleCheckUnanswered(answer, { asksRules });
    return [
        ...(misfit ? [looserRulesWarning(region, answer.looser, wording)] : []),
        ...(unchecked ? [wording.notChecked(region)] : []),
        ...(answer?.lostGoal ? [LOST_GOAL_WARNING] : []),
    ];
}

/** What the goal question reads of a document. */
const rulesPart = (doc, player) => ({
    regions: doc.regions,
    start_regions: doc.start_regions,
    starting_items: doc.starting_items,
    progression_mapping: doc.progression_mapping,
    game_info: { [player]: doc.game_info?.[player] },
});

/** The job the worker is handed: the parts the two questions read, not the whole document. */
export function saveCheckJob({ before, after, player, region }) {
    const p = String(player);
    return {
        job: SAVE_CHECK_JOB,
        player: p,
        region,
        before: rulesPart(before, p),
        after: { ...rulesPart(after, p), preset_sidecars: { [p]: after.preset_sidecars?.[p] ?? {} } },
    };
}

/** One slot's goal by the rules; null ("cannot say") in a world of several players, whose items lie in each other's slots. */
const goalOf = (doc, player) => (Object.keys(doc.regions ?? {}).length > 1 ? null : goalReachedByRules(doc, { playerId: player }));

/** The substrate's rule check of a region of `doc`, or undefined when it declares none. */
export const looserRulesOf = (doc, player, region, registry) =>
    registry.get(doc.preset_sidecars?.[player]?.[region]?.substrate)?.regionRoundTrip?.looserRules;

/** ⛓ THE WORKER'S ANSWER: `{ok: true, looser: [{kind, name}], undecided: string|null, assumed: string|null,
 * goalUndecided: string|null, lostGoal: boolean}` (`undecided`: the rule check's, `goalUndecided`: the goal check's;
 * `assumed`: the first world rule counted as open because nothing can decide it; all three for the log). */
export function answerSaveCheck({ before, after, player, region }, { registry }) {
    const out = { ok: true, looser: [], undecided: null, assumed: null, goalUndecided: null, lostGoal: false };
    try {
        const ask = looserRulesOf(after, player, region, registry);
        if (ask) Object.assign(out, ask({ record: after, player, region, registry }));
    } catch (e) { out.undecided = `the rule check threw: ${e?.message ?? e}`; }
    try {
        out.lostGoal = goalOf(before, player) === true && goalOf(after, player) === false;
    } catch (e) { out.goalUndecided = `the goal check threw: ${e?.message ?? e}`; }
    return out;
}

/**
 * Start the check beside the page. `before` is the one state the goal is compared with.
 *
 * @returns {{promise: Promise<object>, cancel: Function}} the worker's answer, or `{ok: false, …}` (stopped, timed out,
 *   worker failed); after `cancel()` no answer arrives but that one.
 */
export function startSaveCheck({ before, after, player, region }, opts = {}) {
    const handle = runRegenerateInWorker(saveCheckJob({ before, after, player, region }),
        { timeoutMs: REGION_GENERATION_TIMEOUT_DEFAULT_S * 1000, ...opts });
    return { promise: handle.promise, cancel: handle.cancel };
}
