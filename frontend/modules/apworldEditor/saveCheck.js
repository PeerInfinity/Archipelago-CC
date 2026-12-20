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
 * "Cannot say" is never shown (`undecided` names why, for the log).
 *
 * ⛔ No substrate named and no DOM: the panel, the worker and node rows import this file alike.
 */
import { SAVE_CHECK_JOB, REGION_GENERATION_TIMEOUT_DEFAULT_S, runRegenerateInWorker } from './regionGenerationRun.js';
import { goalReachedByRules } from '../procgenPipeline/spherePlanner.js';

/** The wording after Edit ▸ (⚖ the maintainer 2026-12-20, word for word). Another save passes its own. */
export const EDITED_ROOM_WORDING = Object.freeze({
    misfit: (region) => `⚠ The edited room does not fit the rules of "${region}".`,
    advice: 'Undo, edit the room again, or change the rules.',
});

/** What stands under a save that lost the goal (⚖ the maintainer 2026-12-20, word for word). */
export const LOST_GOAL_WARNING = '⚠ By its rules, this world can\'t be won any more.';

/** The rule warning: every name, exits first. */
export function looserRulesWarning(region, looser, wording) {
    const names = looser.map((r) => `${r.kind} "${r.name}"`).join(', ');
    return `${wording.misfit(region)} They promise more than the room allows for: ${names}. ${wording.advice}`;
}

/** The warnings an answer gives, in the order they stand. */
export function saveCheckWarnings(answer, region, wording) {
    return [
        ...(answer?.looser?.length > 0 ? [looserRulesWarning(region, answer.looser, wording)] : []),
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

/** ⛓ THE WORKER'S ANSWER: `{ok: true, looser: [{kind, name}], undecided: string|null, assumed: string|null, lostGoal: boolean}`
 * (`assumed`: the first world rule counted as open because nothing can decide it, for the log). */
export function answerSaveCheck({ before, after, player, region }, { registry }) {
    const out = { ok: true, looser: [], undecided: null, assumed: null, lostGoal: false };
    const failed = (what, e) => { out.undecided ??= `${what} threw: ${e?.message ?? e}`; };
    try {
        const substrate = after.preset_sidecars[player]?.[region]?.substrate;
        const ask = registry.get(substrate)?.regionRoundTrip?.looserRules;
        if (ask) Object.assign(out, ask({ record: after, player, region, registry }));
    } catch (e) { failed('the rule check', e); }
    try {
        out.lostGoal = goalOf(before, player) === true && goalOf(after, player) === false;
    } catch (e) { failed('the goal check', e); }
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
