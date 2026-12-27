/**
 * finishedGameWindow.js: the question before connecting with a finished game (⚖ the maintainer 2026-12-17; the
 * texts are approved word for word). The window is commonUI/questionWindow.js; "Don't connect" has the focus.
 */
import { openQuestionWindow } from '../../commonUI/questionWindow.js';

export { ROOT_CLASS } from '../../commonUI/questionWindow.js';
export const TITLE_ID = 'finished-game-title';

export const TEXT = Object.freeze({
  title: 'Connect with a finished game?',
  consequence:
    "If you connect to its room, all offline checks are sent, and the goal too if the app can report it. This can't be undone.",
  connect: 'Connect anyway',
  stay: "Don't connect",
  consoleAsking: "Not connected: your game on this page is finished. Choose Connect anyway or Don't connect.",
  consoleStayed: 'Not connected. Your game on this page is unchanged.',
});

/** @param {{goal: boolean, allChecks: boolean, playerName: string}} game - from pageGame (core/finishedGame.js) */
export function finishedSentence({ goal, allChecks, playerName }) {
  const reasons = [];
  if (goal) reasons.push('the goal is marked as reached');
  if (allChecks) reasons.push('every check is done');
  return `On this page, ${playerName}'s game is finished: ${reasons.join(' and ')}.`;
}

/**
 * @param {object} opts
 * @param {Document} opts.doc
 * @param {{goal: boolean, allChecks: boolean, playerName: string}} opts.game
 * @param {(connect: boolean) => void} opts.onAnswer - called once, never after close()
 * @returns {{element: HTMLElement, close: () => void, isOpen: () => boolean}} close(): away without an answer
 */
export function openFinishedGameWindow({ doc, game, onAnswer }) {
  return openQuestionWindow({
    doc,
    title: TEXT.title,
    text: [finishedSentence(game), TEXT.consequence],
    yes: { label: TEXT.connect, className: 'finished-game-connect' },
    no: { label: TEXT.stay, className: 'finished-game-stay' },
    onAnswer,
  });
}
