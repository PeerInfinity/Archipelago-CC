/**
 * seedlingDemo/solverSecondTry — ⛓ SEEDLING HAMMER-PHASE: THE SECOND TRY WITHOUT A NEW SWITCH.
 *
 * A switch that makes a walk or a fight end elsewhere can make a later walk refuse. So a request refused with one of the
 * switches below ON is solved once more with it OFF, and what solves OFF still solves. Two refusals answer with the first.
 * Both loops read this one list: `jsRuntimeSolver.solveAnytime` (the page) and `twoPassSolve` (the producers).
 *
 * A row: `open()` (the switch is ON and no caller owns its try), `withTry(on, fn)` (run the synchronous `fn` as the owned
 * try), `counts` (`{retried, solved}`, read by nothing that decides) and `mark` (`[key, value]` on a second try's answer).
 * ⚠ With both rows open a request refused every time is solved four times.
 */
import { CORNER_SMOOTH_COUNTS, cornerRetryOpen, withCornerTry } from './botDriverV2.js';
import { L40_COMBAT_RETRY_COUNTS, l40CombatRetryOpen, withL40CombatTry } from './solverBot.js';

export const SECOND_TRIES = Object.freeze([
    { open: cornerRetryOpen, withTry: withCornerTry, counts: CORNER_SMOOTH_COUNTS, mark: ['corners', 'square'] },
    { open: l40CombatRetryOpen, withTry: withL40CombatTry, counts: L40_COMBAT_RETRY_COUNTS, mark: ['combatRules', 'off'] },
]);

/** The rows open now, in order. */
export const openSecondTries = () => SECOND_TRIES.filter((t) => t.open());
