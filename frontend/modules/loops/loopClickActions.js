/**
 * ⛓ "IN LOOP MODE" — the row the Loops module puts into the "On click" strips (PANEL-CLICKS-2; ⚖ the maintainer 2026-12-20,
 * 6cbdbfed). It replaced the Loops panel's one setting for every panel's clicks: each panel now keeps its own choice, beside
 * its other click settings, and it is shown only while Loop mode is on.
 *
 * A choice other than "Same as above" takes the place of the row above it (check / go through / the bot) for that click:
 * the click's event carries `loopQueue` (`regionView/clickActions.js` `sendClickToLoopsQueue`), and `loopEvents.js` puts it
 * into the queue. Only location and exit clicks have it; a map's click on a region keeps its own route setting.
 */
import { BUILT_IN_IDS, PANEL_ACTION_IDS, sendClickToLoopsQueue } from '../regionView/clickActions.js';

export const QUEUE_CHOICES = Object.freeze(['append', 'rebuild']);
export const REBUILD_QUESTION = '"Rebuild" clears your Loops queue at every click, starts a new loop and puts a path to the clicked place there. Use it?';

/** The two rows. `isLoopModeActive()` is asked each time. */
export function makeLoopClickActions(isLoopModeActive) {
  const row = (id, target, replaces) => Object.freeze({
    id,
    owner: 'loops',
    label: 'In Loop mode',
    target,
    kind: 'choice',
    order: 1000, // the last row of its list
    choices: QUEUE_CHOICES,
    offLabel: 'Same as above',
    choiceLabels: { append: 'Add it to the Loops queue', rebuild: 'Rebuild the Loops queue up to it' },
    summary: (v) => ({ append: 'add to the Loops queue', rebuild: 'rebuild the Loops queue' })[v] ?? null,
    confirmChoice: (v) => (v === 'rebuild' ? REBUILD_QUESTION : null),
    shown: () => isLoopModeActive() === true,
    replaces,
    run: sendClickToLoopsQueue,
    // A game that queues its own action for a check says why it could not (a dialog has said it already).
    refusalText: (r) => (r?.ok === false && !r.dialog ? r.text ?? null : null),
  });
  return Object.freeze([
    row(PANEL_ACTION_IDS.queueLocation, 'location', BUILT_IN_IDS.check),
    row(PANEL_ACTION_IDS.queueExit, 'exit', BUILT_IN_IDS.takeExit),
  ]);
}
