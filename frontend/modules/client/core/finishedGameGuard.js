// client/core/finishedGameGuard.js
//
// Asks before the app contacts a server with a finished game on the page (⚖ the maintainer 2026-12-17; what counts as
// finished, and as new, is finishedGame.js; the window is ui/finishedGameWindow.js).
//
// apClient asks `mayConnect` before every connect: the Connect button, the `connect` command, a link that connects
// by itself, and its own reconnect after a drop. While the question is open nothing new is contacted. A connection to
// another server goes on until "Connect anyway" ("Don't connect" changes nothing).
//
// "Connect anyway" holds until a login succeeds (a wrong address or a refused login does not ask again), unless
// checks were added to the page since. After the login everything is judged afresh.

import { hasSomethingNew, pageGame } from './finishedGame.js';

export class FinishedGameGuard {
  /**
   * @param {object} deps
   * @param {() => {rawJsonData: object, selectedPlayerInfo?: {playerId: string|number}}|null} deps.getLoaded
   * @param {() => object|null} deps.getSnapshot
   * @param {() => object|null} deps.getKnown - what the page remembers of its connection (messageHandler.getKnownToServer)
   * @param {(game: object, onAnswer: (connect: boolean) => void) => {close: () => void}} deps.openWindow
   * @param {(which: 'asking'|'stayed') => void} deps.say - a Console line
   */
  constructor({ getLoaded, getSnapshot, getKnown, openWindow, say }) {
    Object.assign(this, { getLoaded, getSnapshot, getKnown, openWindow, say });
    this._question = null; // { doc, window, connect }
    this._agreed = null; // { seedName, player, names } of the "Connect anyway"
  }

  _page() {
    const loaded = this.getLoaded();
    const doc = loaded?.rawJsonData ?? null;
    const player = loaded?.selectedPlayerInfo?.playerId ?? null;
    const snapshot = this.getSnapshot();
    return { doc, player, snapshot, game: pageGame(doc, player, snapshot) };
  }

  /**
   * @param {string} address - the server about to be contacted
   * @param {() => void} connect - connects for real; called after "Connect anyway"
   * @param {{automatic?: boolean}} [options] - automatic: the app's own reconnect. It leaves an open question (about
   *   another server) as it is.
   * @returns {boolean} false: do not connect now, the player is being asked
   */
  mayConnect(address, connect, { automatic = false } = {}) {
    const { doc, player, snapshot, game } = this._page();
    if (!game.finished || !hasSomethingNew(doc, player, snapshot, address, this.getKnown())
      || this._agreedTo(doc, player, snapshot)) {
      if (!automatic) this._closeQuestion();
      return true;
    }
    if (this._question) {
      // One window only: it now answers for the newest request.
      if (!automatic) this._question.connect = connect;
      return false;
    }
    const question = { doc, connect, window: null };
    this._question = question;
    question.window = this.openWindow(game, (yes) => this._answered(question, yes));
    this.say('asking');
    return false;
  }

  _answered(question, yes) {
    if (this._question !== question) return;
    this._question = null;
    if (!yes) {
      this.say('stayed');
      return;
    }
    const { doc, player, snapshot } = this._page();
    this._agreed = {
      seedName: doc?.seed_name, player: String(player), names: new Set(snapshot?.checkedLocations || []),
    };
    question.connect();
  }

  /** The connect flow may load the same rules again before the login, so the document object itself is not compared. */
  _agreedTo(doc, player, snapshot) {
    const agreed = this._agreed;
    if (!agreed || agreed.seedName !== doc.seed_name || agreed.player !== String(player)) return false;
    return [...(snapshot?.checkedLocations || [])].every((name) => agreed.names.has(name));
  }

  /** A login succeeded: the answer was for getting here. */
  onLogin() {
    this._agreed = null;
  }

  /** The page changed: a question about another game, or one no longer finished, goes away without connecting. */
  onPageChanged() {
    if (!this._question) return;
    const { doc, game } = this._page();
    if (doc !== this._question.doc || !game.finished) this._closeQuestion();
  }

  _closeQuestion() {
    const question = this._question;
    this._question = null;
    question?.window?.close();
  }
}
