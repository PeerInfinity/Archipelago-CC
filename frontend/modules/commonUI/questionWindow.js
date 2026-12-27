/**
 * questionWindow.js: a question of the app's own, a card over the whole app, like the Welcome card, so it is seen whichever panel
 * asked. Not a browser confirm(): that would stop the page. Its style is `client/ui/finishedGameWindow.css`, which the client loads.
 *
 * The button that changes nothing (`no`) has the focus; Esc and a click outside the card choose it. Tab stays inside the card, and no
 * key pressed in it reaches a panel.
 */
export const ROOT_CLASS = 'finished-game-backdrop';
const [TITLE_ID, TEXT_ID] = ['finished-game-title', 'finished-game-text'];

/**
 * @param {object} opts
 * @param {Document} opts.doc
 * @param {string|null} [opts.title]
 * @param {string[]} opts.text - its paragraphs
 * @param {{label: string, className?: string}} opts.yes
 * @param {{label: string, className?: string}} opts.no
 * @param {(yes: boolean) => void} opts.onAnswer - called once, never after close()
 * @returns {{element: HTMLElement, close: () => boolean, isOpen: () => boolean}} close(): away without an answer
 */
export function openQuestionWindow({ doc, title = null, text, yes, no, onAnswer }) {
  const previousFocus = doc.activeElement;
  const make = (tag, props = {}) => Object.assign(doc.createElement(tag), props);

  const root = make('div', { className: ROOT_CLASS, tabIndex: -1 }); // a click on the words leaves the keys in the window
  const card = make('div', { className: 'finished-game-card' });
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', title ? TITLE_ID : TEXT_ID);
  if (title) card.setAttribute('aria-describedby', TEXT_ID);

  const body = make('div', { id: TEXT_ID });
  body.append(...text.map((textContent) => make('p', { textContent })));
  const button = ({ label, className = '' }) => make('button', { type: 'button', className, textContent: label });
  const [accept, stay] = [button(yes), button(no)];
  const buttons = make('div', { className: 'finished-game-buttons' });
  buttons.append(accept, stay);
  if (title) card.append(make('h2', { id: TITLE_ID, textContent: title }));
  card.append(body, buttons);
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

  accept.addEventListener('click', () => answer(true));
  stay.addEventListener('click', () => answer(false));
  root.addEventListener('click', (event) => {
    if (event.target === root) answer(false);
  });
  root.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      answer(false);
    } else if (event.key === 'Tab') {
      // Two buttons: Tab and Shift-Tab both go to the other one.
      event.preventDefault();
      (doc.activeElement === stay ? accept : stay).focus();
    }
  });

  doc.body.append(root);
  stay.focus();
  return { element: root, close, isOpen: () => open };
}
