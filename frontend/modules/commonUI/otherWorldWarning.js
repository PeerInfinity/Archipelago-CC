/**
 * "Load another player's world?": the question before a person loads rules that are not the connected slot's
 * (⚖ the maintainer 2026-12-19). It only asks. No check is blocked or changed.
 *
 * Every path by which a person loads rules calls `confirmRulesLoad` BEFORE it applies or publishes anything:
 *
 *   const answer = confirmRulesLoad(rules, playerId);
 *   if (answer !== true && !(await answer)) return; // cancelled: nothing is loaded
 *
 * Without a question the answer is `true` at once, so such a path loads exactly when it did before.
 * `otherWorldWarning.publishers.test.js` fails when a publisher of `files:jsonLoaded` neither asks nor is
 * listed there as an exception.
 *
 * No panel imports client/: the client hands its connection in (`setConnectedSlotSource`, client/index.js).
 */

/**
 * The slot the client is logged in as, or null when it is not logged in.
 * @typedef {object} ConnectedSlot
 * @property {string|null} name
 * @property {string|null} game
 * @property {string|null} seed - the room's seed, null when the server names none
 * @property {boolean} waitingForRules - logged in, but this slot's rules are not loaded yet
 * @property {{rulesData: object, playerId: string}|null} loaded - the world the page shows
 * @property {() => void} disconnect
 */

/** @type {(() => ConnectedSlot|null)|null} */
let connectedSlotSource = null;

/** Set by the client (and by the in-app row, which puts the returned one back). Returns the source before it. */
export function setConnectedSlotSource(source) {
  const before = connectedSlotSource;
  connectedSlotSource = source;
  return before;
}

const known = (value) => (value === null || value === undefined || value === '' ? null : String(value));
const differ = (a, b) => a !== null && b !== null && a !== b;

/** Which world `rulesData` is for player `playerId`. Null = the document does not say. */
function worldOf(rulesData, playerId) {
  const id = String(playerId);
  return {
    id,
    name: known(rulesData?.player_names?.[id]),
    game: known(rulesData?.world?.[id]?.game) ?? known(rulesData?.game_name),
    seed: known(rulesData?.seed_name),
  };
}

/**
 * Whether to ask, and how to say it.
 * @param {ConnectedSlot|null} slot
 * @param {object} rulesData
 * @param {string|number} playerId
 * @returns {{load: {name: string, game: string|null}, otherRoom: boolean}|null} null = no question
 */
export function otherWorldQuestion(slot, rulesData, playerId) {
  if (!slot || !rulesData) return null;
  const load = worldOf(rulesData, playerId);
  if (slot.loaded) {
    // The page shows this world already (an editor's second Apply).
    const shown = worldOf(slot.loaded.rulesData, slot.loaded.playerId);
    if (Object.keys(load).every((key) => load[key] === shown[key])) return null;
  }
  const otherGame = differ(load.game, known(slot.game));
  const otherName = differ(load.name, known(slot.name));
  const otherSeed = differ(load.seed, known(slot.seed));
  let ask = otherGame || otherName || otherSeed;
  if (slot.waitingForRules) {
    // The client itself asks for this slot's rules now, and a local document may well name its player
    // otherwise. It is surely another player's only if it holds this slot under another number.
    const heldElsewhere = Object.entries(rulesData.player_names ?? {})
      .some(([id, name]) => id !== load.id && known(name) === known(slot.name));
    ask = otherGame || (otherName && heldElsewhere);
  }
  if (!ask) return null;
  return {
    load: { name: load.name ?? `Player ${load.id}`, game: load.game },
    otherRoom: !otherGame && !otherName,
  };
}

/** The window's words (⚖ approved text). */
export function otherWorldText(slot, question) {
  const named = ({ name, game }) => (known(game) ? `${name} (${game})` : `${name}`);
  return {
    title: "Load another player's world?",
    text:
      `You're connected to the server as ${named(slot)}. ` +
      `This would load ${named(question.load)}${question.otherRoom ? ' from another room' : ''}. ` +
      `If you stay connected, checks you make there can be sent to the server as ${slot.name}'s checks, ` +
      "and that can't be undone.",
    cancel: 'Cancel',
    disconnect: 'Disconnect and load',
    load: 'Load anyway',
  };
}

export const OTHER_WORLD_CHOICE = Object.freeze({ CANCEL: 'cancel', DISCONNECT: 'disconnect', LOAD: 'load' });
export const OTHER_WORLD_OVERLAY_CLASS = 'other-world-warning-overlay';

/** Cancels the question that is open, if one is. */
let cancelOpenQuestion = null;

/** Shows the window; resolves with the choice. Escape and a click outside are Cancel. */
function showWindow(words) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = OTHER_WORLD_OVERLAY_CLASS;
    Object.assign(overlay.style, {
      position: 'fixed', inset: '0', background: 'rgba(0, 0, 0, 0.6)', display: 'flex',
      alignItems: 'center', justifyContent: 'center', zIndex: '100000',
    });
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', words.title);
    Object.assign(dialog.style, {
      background: '#2d2d30', color: '#cccccc', border: '1px solid #3c9dd0', borderRadius: '6px', padding: '20px',
      maxWidth: '520px', width: 'calc(100% - 40px)', maxHeight: 'calc(100% - 40px)', overflowY: 'auto',
      boxSizing: 'border-box', fontSize: '13px',
    });
    const title = document.createElement('h3');
    title.textContent = words.title;
    Object.assign(title.style, { margin: '0 0 8px 0', color: '#ffffff', fontSize: '15px' });
    const text = document.createElement('p');
    text.textContent = words.text;
    Object.assign(text.style, { margin: '0 0 14px 0', lineHeight: '1.4' });
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'flex-end' });

    // The keys belong to this window while it is open. After a dropped connection the client may put its own
    // question ("Connect with a finished game?") under it; that one gets the focus when this one is answered.
    let focusAfter = document.activeElement;
    const onFocusIn = (event) => {
      if (overlay.contains(event.target)) return;
      focusAfter = event.target;
      buttons[0].focus();
    };
    const finish = (choice) => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn);
      overlay.remove();
      cancelOpenQuestion = null;
      focusAfter?.focus?.();
      resolve(choice);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      finish(OTHER_WORLD_CHOICE.CANCEL);
    };
    const buttons = Object.values(OTHER_WORLD_CHOICE).map((choice) => {
      const button = document.createElement('button');
      button.textContent = words[choice];
      button.setAttribute('data-choice', choice);
      Object.assign(button.style, {
        padding: '6px 14px', background: '#3c3c3c', color: '#e6e6e6', border: '1px solid #555',
        borderRadius: '4px', cursor: 'pointer',
      });
      button.addEventListener('click', () => finish(choice));
      return button;
    });
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(OTHER_WORLD_CHOICE.CANCEL);
    });
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn);
    row.append(...buttons);
    dialog.append(title, text, row);
    overlay.append(dialog);
    document.body.append(overlay);
    buttons[0].focus();
    cancelOpenQuestion = () => finish(OTHER_WORLD_CHOICE.CANCEL);
  });
}

/**
 * Ask, if this load is not the connected slot's world.
 * @param {object} rulesData - the rules about to be loaded
 * @param {string|number} playerId - the player they would open as
 * @returns {true|Promise<boolean>} `true` = no question, load now; else whether to load
 */
export function confirmRulesLoad(rulesData, playerId) {
  const slot = connectedSlotSource?.() ?? null;
  const question = otherWorldQuestion(slot, rulesData, playerId);
  // A later load replaces an open question: that load is cancelled. Never two windows.
  cancelOpenQuestion?.();
  if (!question) return true;
  return showWindow(otherWorldText(slot, question)).then((choice) => {
    // ⛓ If the connection dropped meanwhile, this also stops its automatic reconnect.
    if (choice === OTHER_WORLD_CHOICE.DISCONNECT) slot.disconnect();
    return choice !== OTHER_WORLD_CHOICE.CANCEL;
  });
}
