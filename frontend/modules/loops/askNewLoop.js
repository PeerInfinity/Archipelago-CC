/**
 * The question before a click of the player that takes out or changes a move already made, or edits a block the queue has
 * been through (⚖ the maintainer 2026-12-28, 9b317dbc), which starts a new loop at once
 * (⚖ the maintainer 2026-12-27, fc4584eb, 01009465: a window of the app's own, not the browser's). `loopState.askNewLoop` asks it,
 * before anything is changed.
 */
import { openQuestionWindow } from '../commonUI/questionWindow.js';

export const NEW_LOOP_YES = 'Start a new loop';
export const NEW_LOOP_NO = 'Cancel';
/** The first sentence when no move that was made changes. */
export const ALREADY_THROUGH = 'The queue has already been through this block, so a new loop starts now.';

/** `open(text, onAnswer)` → `{close}`. Replaced in tests. Without a page there is nobody to ask. */
export const dialogs = {
  open: (text, onAnswer) => {
    if (!globalThis.document?.body) { onAnswer(true); return { close() {} }; }
    return openQuestionWindow({ doc: globalThis.document, text: [text], yes: { label: NEW_LOOP_YES }, no: { label: NEW_LOOP_NO }, onAnswer });
  },
};

/** While the Playback Bot plays loop after loop. */
export const BOT_PLANS_ANEW = 'The Playback Bot is running: it then plans the queue anew, and your change is usually lost.';

/** `first`: its first sentence, for a click that takes no such move out. `leavesBy`: the exit that the block is left by then. `recording`: a recording of this room is under way. `bot`: the Playback Bot runs. */
export const newLoopQuestion = ({ changes = false, first = null, leavesBy = null, recording = false, bot = false } = {}) => [
  first ?? `This ${changes ? 'changes' : 'removes'} a move that brought you here, so a new loop starts now.`,
  ...(leavesBy ? [`This block will then be left by ${leavesBy}.`] : []),
  ...(bot ? [BOT_PLANS_ANEW] : []),
  'What you are doing in this room ends.',
  ...(recording ? ['The recording of this room is not saved.'] : []),
  'Go on?'].join(' ');
