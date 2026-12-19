/**
 * finishedGameWindow.js: the question before connecting with a finished game (⚖ the maintainer 2026-12-17; the
 * texts are approved word for word). A card over the whole app, like the Welcome card, so it is seen when the
 * Console is hidden. Not a browser confirm(): that would stop the page.
 *
 * "Don't connect" has the focus; Esc and a click outside the card choose it. Tab stays inside the card.
 */

export const ROOT_CLASS = 'finished-game-backdrop';
export const TITLE_ID = 'finished-game-title';
const TEXT_ID = 'finished-game-text';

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
  const previousFocus = doc.activeElement;
  const make = (tag, props = {}) => Object.assign(doc.createElement(tag), props);

  const root = make('div', { className: ROOT_CLASS });
  const card = make('div', { className: 'finished-game-card' });
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', TITLE_ID);
  card.setAttribute('aria-describedby', TEXT_ID);

  const text = make('div', { id: TEXT_ID });
  text.append(
    make('p', { textContent: finishedSentence(game) }),
    make('p', { textContent: TEXT.consequence })
  );
  const connect = make('button', { type: 'button', className: 'finished-game-connect', textContent: TEXT.connect });
  const stay = make('button', { type: 'button', className: 'finished-game-stay', textContent: TEXT.stay });
  const buttons = make('div', { className: 'finished-game-buttons' });
  buttons.append(connect, stay);
  card.append(make('h2', { id: TITLE_ID, textContent: TEXT.title }), text, buttons);
  root.append(card);

  let open = true;
  function close() {
    if (!open) return false;
    open = false;
    root.remove();
    if (typeof previousFocus?.focus === 'function' && doc.contains(previousFocus)) previousFocus.focus();
    return true;
  }
  const answer = (value) => {
    if (close()) onAnswer(value);
  };

  connect.addEventListener('click', () => answer(true));
  stay.addEventListener('click', () => answer(false));
  root.addEventListener('click', (event) => {
    if (event.target === root) answer(false);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      answer(false);
    } else if (event.key === 'Tab') {
      // Two buttons: Tab and Shift-Tab both go to the other one.
      event.preventDefault();
      (doc.activeElement === stay ? connect : stay).focus();
    }
  });

  doc.body.append(root);
  stay.focus();
  return { element: root, close, isOpen: () => open };
}
