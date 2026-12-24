// Is this a new game of the case, about which the page may ask "You have played this mystery before. Clear what was
// saved?" (⚖ the maintainer 2026-12-24)? The page asks; this decides whether it may, and which game the page is on.
//
//   true   nothing is checked in this game, and the page has not started in it yet (`settle`)
//   null   not known yet: the app is connecting, or the server's checks are not in the snapshot yet
//   false  anything else, and whatever cannot be found out in `UNKNOWN_LIMIT_MS`: the page is not to ask, and starts
//
// Three things that look like a new game and are none:
//   - a page reload (⚖ the same day: "no, not after a reload"): the first world loaded after it, and a room this tab
//     was in before it (its name is in sessionStorage, which is read only after a reload: a link opened again in the
//     same tab is a new start);
//   - a dropped connection: the client is then offline, and the game's own name says so (`gameKeyOf`); the page stays
//     in its room's game, and goes on in it when the connection is back;
//   - a panel closed and opened in the middle of a game nothing is checked in yet.
// And one that looks like the same game and is new: a room of the same name whose checks are gone (the same file
// hosted again). Two rooms of one name that both have no checks cannot be told apart.
//
// Pure: every dependency is handed in.

/** How long "not known yet" may last: the page shows nothing but a waiting line meanwhile. */
export const UNKNOWN_LIMIT_MS = 20000;
/** The rooms this tab's page has started in (sessionStorage, a JSON list). */
export const SETTLED_ROOMS_KEY = 'mysteryArchipelago_settledRooms';

/** Checked locations that are real ones: an event has no id, and says nothing of what the player did. */
export function realChecks(staticData, snapshot) {
  const locations = staticData?.locations;
  const of = (name) => (locations instanceof Map ? locations.get(name) : locations?.[name]);
  return (snapshot?.checkedLocations ?? []).filter((name) => of(name)?.id != null).length;
}

export class NewGameTracker {
  /**
   * @param {Object} deps
   * @param {(connection: {connected: boolean}) => string|null} deps.gameKey - the game's name (its case, and one slot of one multiworld) with
   *   this connection, null when the loaded world holds no case
   * @param {() => {connected: boolean}} deps.getConnection
   * @param {() => number} deps.countChecks - the real locations checked now
   * @param {() => boolean} [deps.worldReady] - is all that describes the loaded world there (its history too)?
   * @param {() => Promise<boolean>} [deps.checksApplied] - resolves true once the checks sent at the connect are in the snapshot
   * @param {() => number} [deps.offlineChecksComing] - the checks made with no server that the app is about to send to the
   *   room just joined: a game that gets them is not one with nothing checked, whether or not they are in the state yet
   * @param {boolean} [deps.reloaded] - did this page of the app come up by a reload?
   * @param {boolean} [deps.connectsByItself] - does the app connect by itself after it has started (`?autoConnect=true`)?
   * @param {Storage|null} [deps.session]
   * @param {() => void} [deps.onKnown] - the answer may have changed by itself
   * @param {() => void} [deps.onOtherGame] - the page that is up is on another game than the one played now
   * @param {{setTimeout: Function, clearTimeout: Function}} [deps.clock]
   */
  constructor({
    gameKey, getConnection, countChecks, worldReady = () => true, checksApplied = async () => true, offlineChecksComing = () => 0, reloaded = false,
    connectsByItself = false, session = null, onKnown = () => {}, onOtherGame = () => {}, clock = globalThis,
  }) {
    Object.assign(this, { gameKey, getConnection, countChecks, worldReady, checksApplied, offlineChecksComing, reloaded, session, onKnown, onOtherGame, clock });
    this.awaitsConnect = connectsByItself;
    /** A connection is being made: what is checked may come with it. */
    this.trying = false;
    this.worlds = 0;
    /** The games the page has started in, since their world was loaded. */
    this.settled = new Set();
    /** The last room joined, the world it was joined with, and the most checks seen in it. */
    this.room = null;
    this.roomWorld = null;
    this.roomChecks = 0;
    // The bridge may be made after the app has connected: then what the server sent is applied long ago.
    this.applied = getConnection().connected;
    this.connects = 0;
    /** The game the page was last told a known answer about; null: no page is up. */
    this.pageGame = null;
    this.timer = null;
    this.gaveUp = false;
    /** The rooms this tab was in before; they count after a reload only (`answer`). */
    this.earlierRooms = new Set(this._storedRooms());
    if (this.applied) this._enterRoom();
  }

  /**
   * Another world is loaded.
   * @returns {boolean} is that a new start? Not while the app connects: the rules then come for the room it joins, and
   *   joining a room again after a drop may load them again. The page's game stands until the room is known.
   */
  worldLoaded() {
    this.worlds += 1;
    this._stopWaiting();
    if (this.trying) return false;
    this.settled.clear();
    this.room = null;
    this.roomChecks = 0;
    // Loaded by hand while connected: no word will come of its checks. Not a game to ask about.
    if (this.getConnection().connected) this.settle();
    this.pageGame = null;
    return true;
  }

  /** The client has begun to connect. */
  connecting() {
    this.awaitsConnect = false;
    this.applied = false;
    this.trying = true;
    this._stopWaiting();
  }

  /** The connection ended, or none came: the checks are what the app has. */
  disconnected() {
    this.connects += 1;
    this.awaitsConnect = false;
    this.applied = false;
    this.trying = false;
    this._nowKnown();
  }

  /** The server's checks were handed to the state manager: they count once it has taken them. */
  async connectedStateApplied() {
    const connect = ++this.connects;
    this.awaitsConnect = false;
    const there = await Promise.resolve(this.checksApplied()).catch(() => false);
    if (connect !== this.connects || !this.getConnection().connected) return;
    this.trying = false;
    this.applied = true;
    this._enterRoom();
    if (!there || this.offlineChecksComing() > 0) this.settle();
    this._nowKnown();
  }

  /** The snapshot changed: the checks made in a room are remembered, to know the room by them. */
  checksChanged() {
    if (this.applied && this.getConnection().connected) this.roomChecks = Math.max(this.roomChecks, this.countChecks());
  }

  /** The game played now: during a drop, the room's. */
  game() {
    const connection = this.getConnection();
    if (connection.connected) return this.gameKey(connection);
    return this._dropped() ? this.room : this.gameKey({ connected: false });
  }

  /** @returns {boolean|null} see the file's head */
  answer() {
    const game = this.game();
    if (this.settled.has(game)) return false;
    const known = this._known();
    if (!known && !this.gaveUp) {
      this._startWaiting();
      return null;
    }
    const { connected } = this.getConnection();
    const no = !known // given up
      || this._dropped()
      || this.countChecks() > 0
      || (this.reloaded && (connected ? this.earlierRooms.has(game) : this.worlds <= 1));
    if (no) this.settle();
    return !no;
  }

  /**
   * The page was told `answer`. It keeps the save of the game its first state named, and that is the `offline:` one
   * for a page that comes up during a drop.
   */
  told(answer) {
    if (answer !== null && this.pageGame === null) this.pageGame = this.gameKey(this.getConnection());
  }

  /**
   * Is the page that is up on another game than the one played now? It is framed anew once that one is known; a state
   * sent to it before would have it send what was solved in its own game into this one.
   */
  pageElsewhere() {
    if (this.pageGame === null || this.pageGame === this.game()) return false;
    // During a drop the app plays on with no server, and so does a page that came up in it.
    if (this.pageGame === this.gameKey(this.getConnection())) return false;
    if (!this._known() && !this.gaveUp) this._startWaiting();
    return true;
  }

  /** The page has started in the game played now. */
  settle() {
    const game = this.game();
    if (game === null) return;
    this.settled.add(game);
    if (this.getConnection().connected) this._storeRoom(game);
  }

  /** No page is up any more, or it has loaded itself again. */
  pageGone() { this.pageGame = null; }

  /** Offline since a room was joined with the world that is still loaded. */
  _dropped() {
    return !this.getConnection().connected && this.room !== null && this.roomWorld === this.gameKey({ connected: false });
  }

  _known() {
    if (!this.worldReady() || this.awaitsConnect) return false;
    if (this.getConnection().connected) return this.applied;
    // While a dropped connection is being made again, the page's game is known.
    return this._dropped() || !this.trying;
  }

  /** In a room, its checks known. A room of the same name that has lost its checks is another one. */
  _enterRoom() {
    const game = this.gameKey(this.getConnection());
    const checks = this.countChecks();
    if (game !== null && game === this.room && this.roomChecks > 0 && checks === 0) {
      this.settled.delete(game);
      this.earlierRooms.delete(game);
      if (this.pageGame === game) this.pageGame = `${game} (before)`;
    }
    this.room = game;
    this.roomWorld = this.gameKey({ connected: false });
    this.roomChecks = checks;
  }

  _nowKnown() {
    this._stopWaiting();
    this._frameAnew();
    this.onKnown();
  }

  _frameAnew() {
    if (!this.pageElsewhere()) return;
    this.pageGame = null;
    this.onOtherGame();
  }

  _startWaiting() {
    if (this.timer !== null || this.gaveUp) return;
    this.timer = this.clock.setTimeout(() => {
      this.timer = null;
      if (this._known()) return;
      this.gaveUp = true;
      this._frameAnew();
      this.onKnown();
    }, UNKNOWN_LIMIT_MS);
  }

  _stopWaiting() {
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = null;
    this.gaveUp = false;
  }

  _storedRooms() {
    try {
      const list = JSON.parse(this.session?.getItem(SETTLED_ROOMS_KEY) ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch { return []; }
  }

  _storeRoom(game) {
    try {
      const list = this._storedRooms();
      if (!list.includes(game)) this.session?.setItem(SETTLED_ROOMS_KEY, JSON.stringify([...list, game]));
    } catch { /* no storage: a reload asks again */ }
  }
}
