// Mystery Archipelago bridge logic.
//
// The mystery clue game's page (repository mystery-clue-game, loaded in an iframe with
// `?iframeId=mystery`) deals only in its own ids: question ids (`q.door`) and paper ids
// (`watch_book`). The Archipelago names stay here. The map between them is the loaded world's
// `world[player].slot_data.mystery`:
//
//   { story, version, goal, locations: { <location name>: <question id> },
//                             items:     { <item name>:     <paper id> } }
//
// Five messages on the event bus (the iframe adapter relays them both ways):
//
//   page -> host  mystery:questionSolved { story, questionId }
//   page -> host  mystery:requestState   { story, version?, settled? }
//   page -> host  mystery:clearSaved     { story }
//   host -> page  mystery:state          { story, version, game, connected, papers, solved, newGame, history, lock?, inOffice?, loop? }
//   host -> page  mystery:refused        { reason, story, version }
//
// A GENERATED world may hold the case as one region of several (the `mystery` substrate,
// mysterySubstrateLibrary.js). The map is then that region's payload (`ap_locations`, `papers`),
// and the state carries two more fields: `lock`, the world's rule for what is locked while the
// player is not in the case's region (`actions`, `new-reading`, `everything`), and `inOffice`,
// whether the player is in it now AND may play it by hand: in loop mode that is only while the
// Loops queue is parked for live play on the region (the strict action gate would refuse a check
// at any other time, and the page must not offer what will not happen). Both are absent for a world whose case is its slot's (one
// region, always "in the office"). A question solved away from the region is not checked.
//
// `loop` is the day the page is played on (an int, 1 on the first): present in EVERY state of a world
// whose slot is played in numbered loops (an ActionNodes world: its runtime's `loopNumber`), and absent
// for any other. The page marks what it first met on an earlier day.
//
// `record` is every loop played, `[{loop, actions: [{visit, at}]}]` (each visit the looper made, by its visits.json
// id, and the whole unit of the day it began at; ascending, the present loop last, an empty one as `actions: []`):
// present only for a world whose case has a typed present (the ActionNodes runtime's `mysteryRecord()`, null for any
// other world), whole every time like the rest. Every loop is kept, none pruned (⚖ the maintainer 2026-12-03: "For now, let's
// just keep every loop"). The page draws the looper's visits on its timeline from it.
//
// `newGame` and `history` are for the page's question "You have played this mystery before in this browser. Clear what was
// saved?": may it ask (newGame.js: true, false, or null while the server's checks are not known), and did this app hold
// something of an earlier game when it loaded this one (the ActionNodes runtime's saved loops). The page asks when it
// may and either side has something; then it says `settled`, asked or not, and `newGame` is false from there on.
// `mystery:clearSaved` ("Clear it", and "Start over..." at any time): the page has cleared its save, and the app clears
// its own: a new loop starts, numbered 1, with nothing kept of the earlier ones. Checks and papers are not touched.
//
// `mystery:state` always carries the WHOLE set of papers held and questions checked, so the page
// replaces what it has and never adds; a reload or a reconnect is then safe. It is sent when the
// page asks and whenever its content changes.
//
// `game` names one slot of one generated multiworld (`<seed name>:<team>:<slot>` when connected,
// `offline:<seed name>:<player>` otherwise), so the page can keep one save per game. It names a
// GENERATION, not a hosted room: the same file hosted twice gives the same string.
//
// This class touches no global: everything it reads comes through `deps`, so it runs under vitest.

import { NewGameTracker, realChecks } from './newGame.js';

export const MYSTERY_EVENTS = Object.freeze({
  QUESTION_SOLVED: 'mystery:questionSolved',
  REQUEST_STATE: 'mystery:requestState',
  CLEAR_SAVED: 'mystery:clearSaved',
  STATE: 'mystery:state',
  REFUSED: 'mystery:refused',
});

/** Every reason a request is refused, by name. A test asserts the name, never a sentence. */
export const MYSTERY_REFUSALS = Object.freeze({
  NO_MYSTERY_WORLD: 'no-mystery-world',
  OTHER_STORY: 'other-story',
  OTHER_VERSION: 'other-version',
});

export const SOURCE_MODULE = 'mysteryArchipelago';

/** The events after which the answer of `getLivePlay` may have changed (index.js declares the intents). */
export const LIVE_PLAY_EVENTS = Object.freeze([
  'gameState:loopModeChanged', 'loopState:manualEntered', 'loopState:manualResumed', 'loopState:pauseStateChanged',
  'loopState:queuePausedUntilReset', 'loopState:loopReset', 'loopState:queueCompleted', 'loopState:newActionStarted',
  'loopState:processingStopped',
]);

/** The events after which the answer of `getLoopNumber` may have changed (index.js declares the intents). */
export const LOOP_NUMBER_EVENTS = Object.freeze(['actionNodes:stateChanged']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * A short, stable name for the loaded world's placement: a hash of its game name, its seed name and every
 * location with the item placed there (sorted, so the order the data arrives in does not matter). The offline
 * game is named by it, so each world has a page save of its own: committed and generated worlds share seed
 * names (empty, or seed 1's), so the seed name alone put every one of them in one save. '' when the static data
 * carries no placement. Cached per static-data object.
 */
const worldFingerprints = new WeakMap();
export function worldFingerprintOf(staticData) {
  if (!isObject(staticData)) return '';
  if (worldFingerprints.has(staticData)) return worldFingerprints.get(staticData);
  const items = staticData.locationItems;
  const entries = items instanceof Map ? [...items.entries()] : isObject(items) ? Object.entries(items) : [];
  let fingerprint = '';
  if (entries.length > 0) {
    const lines = entries.map(([location, item]) => `${location}\u0001${item?.name ?? ''}\u0001${item?.player ?? ''}`).sort();
    const text = [String(staticData.game_name ?? ''), String(staticData.seed_name ?? ''), ...lines].join('\u0002');
    fingerprint = fnv1a(text, 0x811c9dc5) + fnv1a(text, 0x01000193);
  }
  worldFingerprints.set(staticData, fingerprint);
  return fingerprint;
}

/** 32-bit FNV-1a of a string's UTF-16 code units, as 8 hex digits, from the given offset basis. */
function fnv1a(text, basis) {
  let h = basis >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * The mystery block of the loaded world, with its two inverse maps, or null when the loaded world
 * is not a mystery case.
 * @param {Object|null} staticData - the state manager's static data (the rules document)
 */
export function mysteryBlockOf(staticData) {
  if (!isObject(staticData) || !isObject(staticData.world)) return null;
  const player = String(staticData.playerId ?? Object.keys(staticData.world)[0] ?? '1');
  const block = staticData.world[player]?.slot_data?.mystery;
  if (!isObject(block) || typeof block.story !== 'string' || !isObject(block.locations) || !isObject(block.items)) {
    return null;
  }
  const locationOfQuestion = new Map();
  for (const [locationName, questionId] of Object.entries(block.locations)) locationOfQuestion.set(questionId, locationName);
  return {
    player,
    story: block.story,
    version: block.version ?? null,
    case: typeof block.case === 'string' && block.case ? block.case : null,
    seedName: staticData.seed_name != null ? String(staticData.seed_name) : '',
    worldKey: worldFingerprintOf(staticData),
    questionOfLocation: block.locations,
    paperOfItem: block.items,
    locationOfQuestion,
    regionId: null,
    lock: null,
  };
}

/**
 * The same block, read off ONE region of a generated world: the `mystery` substrate's payload
 * (`{story, version?, case, lock, ap_locations: {<question id>: <location name>}, papers: {<item
 * name>: <paper id>}}`). Null when the payload is no case.
 * @param {string} regionId
 * @param {Object} payload - the region's deserialised world
 * @param {Object|null} staticData - for the player and the seed name
 */
export function mysteryBlockOfRegion(regionId, payload, staticData) {
  if (!isObject(payload) || typeof payload.story !== 'string' || !isObject(payload.ap_locations) || !isObject(payload.papers)) {
    return null;
  }
  const questionOfLocation = {};
  for (const [questionId, locationName] of Object.entries(payload.ap_locations)) questionOfLocation[locationName] = questionId;
  return {
    player: String(staticData?.playerId ?? Object.keys(staticData?.world ?? {})[0] ?? '1'),
    story: payload.story,
    version: payload.version ?? null,
    case: typeof payload.case === 'string' && payload.case ? payload.case : null,
    seedName: staticData?.seed_name != null ? String(staticData.seed_name) : '',
    worldKey: worldFingerprintOf(staticData),
    questionOfLocation,
    paperOfItem: payload.papers,
    locationOfQuestion: new Map(Object.entries(payload.ap_locations)),
    regionId,
    lock: typeof payload.lock === 'string' ? payload.lock : null,
  };
}

/**
 * The `mystery` regions of the runtime player's warehouse (`procgenPlayer`'s `WorldWarehouse`:
 * `keys()` and `get(regionId) → {substrate, world}`), as `currentMysteryBlock` wants them. `[]`
 * for no warehouse (a world that is not generated).
 */
export function caseRegionsOfWarehouse(warehouse, substrateId) {
  if (!warehouse || typeof warehouse.keys !== 'function' || typeof warehouse.get !== 'function') return [];
  const out = [];
  for (const regionId of warehouse.keys()) {
    const entry = warehouse.get(regionId);
    if (entry?.substrate === substrateId && entry.world) out.push({ regionId, payload: entry.world });
  }
  return out;
}

/**
 * The case the page is to be answered about. A generated world's case regions win over the
 * slot's block; among several the one of the asked `story`, else the one the player is in, else
 * the first. Null when the world holds no case.
 * @param {{staticData: Object|null, caseRegions?: Array<{regionId: string, payload: Object}>, activeRegionId?: string|null, story?: string}} world
 */
export function currentMysteryBlock({ staticData, caseRegions = [], activeRegionId = null, story } = {}) {
  const blocks = (caseRegions ?? [])
    .map((r) => mysteryBlockOfRegion(r.regionId, r.payload, staticData))
    .filter(Boolean);
  if (blocks.length === 0) return mysteryBlockOf(staticData);
  return blocks.find((b) => story !== undefined && b.story === story)
    ?? blocks.find((b) => b.regionId === activeRegionId)
    ?? blocks[0];
}

/**
 * The `game` string: one slot of one generated multiworld. Connected, the server's seed name names the room.
 * Offline, the world's own fingerprint (`worldFingerprintOf`) is added, so two worlds with one seed name keep
 * two page saves: `offline:<seed name>:<fingerprint>:<player>` (the old `offline:<seed name>:<player>` only
 * for a world whose static data carries no placement).
 */
export function gameKeyOf(block, connection) {
  if (connection?.connected) return `${block.seedName}:${connection.team ?? 0}:${connection.slot ?? block.player}`;
  return block.worldKey ? `offline:${block.seedName}:${block.worldKey}:${block.player}` : `offline:${block.seedName}:${block.player}`;
}

/**
 * Is the player in the case's region and able to play it by hand? `livePlay` is the Loops module's
 * word (`{loopMode, region}`: loop mode on, and the region the queue is parked on for live play, or
 * null) and the Playback Bot's (`botRegion`: the region whose question it is having the page solve);
 * with loop mode off, or no Loops module, being in the region is enough.
 */
export function inOfficeNow(block, activeRegionId, livePlay = null) {
  if (!block.regionId || activeRegionId !== block.regionId) return false;
  // The bot is having the page solve a question of this region: the page plays it, whatever the park.
  if (livePlay?.botRegion === block.regionId) return true;
  return !livePlay?.loopMode || livePlay.region === block.regionId;
}

/**
 * The whole `mystery:state` payload for a block, a state snapshot and the connection.
 * Both lists are sorted, so two equal states are equal as JSON.
 */
export function mysteryStateOf(block, snapshot, connection, activeRegionId = null, livePlay = null, loop = null, record = null,
  { newGame = false, history = false } = {}) {
  const inventory = isObject(snapshot?.inventory) ? snapshot.inventory : {};
  const papers = [];
  for (const [itemName, paperId] of Object.entries(block.paperOfItem)) {
    if (Number(inventory[itemName]) > 0) papers.push(paperId);
  }
  const checked = new Set(Array.isArray(snapshot?.checkedLocations) ? snapshot.checkedLocations : []);
  const solved = [];
  for (const [locationName, questionId] of Object.entries(block.questionOfLocation)) {
    if (checked.has(locationName)) solved.push(questionId);
  }
  return {
    story: block.story,
    version: block.version,
    game: gameKeyOf(block, connection),
    connected: !!connection?.connected,
    papers: papers.sort(),
    solved: solved.sort(),
    newGame,
    history,
    // Only for a case that is a region of a generated world.
    ...(block.lock ? { lock: block.lock } : {}),
    ...(block.regionId ? { inOffice: inOfficeNow(block, activeRegionId, livePlay) } : {}),
    // Only for a world played in numbered loops (`getLoopNumber`): the day, an int of at least 1.
    ...(Number.isInteger(loop) && loop >= 1 ? { loop } : {}),
    // Only for a world whose case has a typed present (`getLoopRecord`): every loop played, whole.
    ...(Array.isArray(record) ? { record } : {}),
  };
}

/**
 * How long a question's check sent to the server is taken as on its way (`_onItsWay`). A round trip is far shorter;
 * after it the check counts as lost, and the page's next resend goes out again.
 */
export const CHECK_ON_ITS_WAY_MS = 5000;

export class MysteryArchipelagoLogic {
  /**
   * @param {Object} deps
   * @param {{subscribe: Function, publish: Function}} deps.eventBus
   * @param {{publish: Function}} deps.dispatcher
   * @param {() => Object|null} deps.getStaticData
   * @param {() => Object|null} deps.getSnapshot
   * @param {() => {connected: boolean, slot: number|null, team: number|null}} deps.getConnection - asked
   *   every time, never remembered: this module may be enabled after the app has connected, and a
   *   connect event it was not there for must not leave it saying "offline".
   * @param {() => Array<{regionId: string, payload: Object}>} [deps.getCaseRegions] - the loaded world's
   *   `mystery` regions (none for a world that is not generated)
   * @param {() => string|null} [deps.getActiveRegionId] - the region the player is in
   * @param {() => {loopMode: boolean, region: string|null}|null} [deps.getLivePlay] - loop mode, and the
   *   region the Loops queue is parked on for live play (see `inOfficeNow`)
   * @param {() => number|null} [deps.getLoopNumber] - the loop the loaded world is on (1 the first),
   *   or null for a world not played in numbered loops; sent as `loop`
   * @param {() => Array<{loop: number, actions: Array<{visit: string, at: number}>}>|null} [deps.getLoopRecord] - every
   *   loop played, for a world whose case has a typed present, else null; sent as `record`
   * @param {() => boolean} [deps.getHistory] - did the app hold something of an earlier game when it loaded this one?
   * @param {() => void} [deps.clearHistory] - clear that, and start a new loop
   * @param {() => void} [deps.onPageStarted] - the page has started: it can be driven
   * @param {() => void} [deps.onFrameAnew] - the page that is up is on another game: `frameNumber` has changed
   * @param {Object} [deps.newGameDeps] - `worldReady`, `checksApplied`, `reloaded`, `connectsByItself`, `session`, `clock` of newGame.js
   * @param {() => boolean} [deps.isBotAnswer] - is the page solving a request of the Playback Bot's? Its checks then
   *   carry `fromBot`: the bot made them, not the player
   * @param {(level: string, message: string, ...data: any[]) => void} [deps.log]
   * @param {() => number} [deps.now] - the clock, in milliseconds
   */
  constructor({
    eventBus, dispatcher, getStaticData, getSnapshot, getConnection,
    getCaseRegions = () => [], getActiveRegionId = () => null, getLivePlay = () => null, getLoopNumber = () => null,
    getLoopRecord = () => null, isBotAnswer = () => false, getHistory = () => false, clearHistory = () => {}, onPageStarted = () => {},
    onFrameAnew = () => {}, newGameDeps = {}, log = () => {}, now = () => Date.now(),
  }) {
    this._eventBus = eventBus;
    this._dispatcher = dispatcher;
    this._getStaticData = getStaticData;
    this._getSnapshot = getSnapshot;
    this._log = log;
    this._getConnection = getConnection;
    this._getCaseRegions = getCaseRegions;
    this._getActiveRegionId = getActiveRegionId;
    this._getLivePlay = getLivePlay;
    this._getLoopNumber = getLoopNumber;
    this._getLoopRecord = getLoopRecord;
    this._isBotAnswer = isBotAnswer;
    // The story the page last asked about: with several cases in one world, the one it is answered about.
    this._pageStory = undefined;
    // The page has asked at least once; until then nothing is sent (no page, nobody to tell).
    this._pageAsked = false;
    this._lastSent = null;
    this._now = now;
    // Checks sent while connected and not yet in the state: location name -> when.
    this._onItsWay = new Map();
    this._getHistory = getHistory;
    this._clearHistory = clearHistory;
    this._onPageStarted = onPageStarted;
    /** Has the page started in its game? Until then (its question open) it takes no request. */
    this._pageStarted = false;
    /** Counts the times the page must be framed anew though its address may be the same. The panel reads it. */
    this.frameNumber = 0;
    this._newGame = new NewGameTracker({
      ...newGameDeps,
      gameKey: (connection) => {
        const block = this._block();
        return block ? `${block.story} ${gameKeyOf(block, { ...this._getConnection(), connected: connection.connected })}` : null;
      },
      getConnection: () => this._getConnection() ?? { connected: false },
      countChecks: () => realChecks(this._getStaticData(), this._getSnapshot()),
      onKnown: () => this.sendStateIfChanged(),
      onOtherGame: () => { this.pageGone(); this.frameNumber += 1; onFrameAnew(); },
    });
  }

  initialize() {
    this.dispose(); // a second initialize replaces the subscriptions, never adds to them
    this._unsubscribes = [];
    const sub = (event, handler) => {
      const off = this._eventBus.subscribe(event, handler);
      if (typeof off === 'function') this._unsubscribes.push(off);
    };
    sub(MYSTERY_EVENTS.QUESTION_SOLVED, (data) => this.handleQuestionSolved(data));
    sub(MYSTERY_EVENTS.REQUEST_STATE, (data) => this.handleRequestState(data));
    sub(MYSTERY_EVENTS.CLEAR_SAVED, (data) => this.handleClearSaved(data));
    // Which game this is, before the state is sent on the same events (below).
    for (const event of ['connection:connecting', 'connection:open']) sub(event, () => this._newGame.connecting());
    sub('connection:close', () => this._newGame.disconnected());
    sub('connection:error', () => { if (!this._getConnection()?.connected) this._newGame.disconnected(); });
    sub('client:connectedStateApplied', () => this._newGame.connectedStateApplied());
    sub('stateManager:rulesLoaded', () => { if (this._newGame.worldLoaded()) this.frameNumber += 1; });
    sub('stateManager:snapshotUpdated', () => this._newGame.checksChanged());
    // The connection events only say WHEN to look; what is so is asked of the client each time.
    // A check on its way belongs to its connection and its world: after either changes, a resend must go out.
    for (const event of ['game:connected', 'connection:close', 'stateManager:rulesLoaded']) sub(event, () => this._onItsWay.clear());
    sub('game:connected', () => this.sendStateIfChanged());
    // After the client has applied the server's checked locations and items.
    sub('client:connectedStateApplied', () => this.sendStateIfChanged());
    sub('connection:close', () => this.sendStateIfChanged());
    sub('game:itemsReceived', () => this.sendStateIfChanged());
    sub('stateManager:rulesLoaded', () => this.sendStateIfChanged());
    // At boot it comes after `rulesLoaded`, and only then is a world's own history loaded.
    sub('stateManager:rawJsonDataLoaded', () => this.sendStateIfChanged());
    sub('stateManager:snapshotUpdated', () => this.sendStateIfChanged());
    // The player moved: `inOffice` may have changed.
    sub('procgen:activeSubstrateChanged', () => this.sendStateIfChanged());
    // Loop mode, or the queue's park, changed: so may `inOffice`.
    for (const event of LIVE_PLAY_EVENTS) sub(event, () => this.sendStateIfChanged());
    // The loop runtime changed (a new loop, or an act): so may `loop` and `record`.
    for (const event of LOOP_NUMBER_EVENTS) sub(event, () => this.sendStateIfChanged());
  }

  /**
   * Drop every subscription `initialize` made. The module calls it before building a new bridge:
   * re-enabling a module runs its `initialize` again (app/initialization), and a bridge left
   * subscribed would answer every page request a second time.
   */
  dispose() {
    for (const off of this._unsubscribes ?? []) off();
    this._unsubscribes = [];
  }

  /** Has the page asked for a state since it was framed? Then a page is there to be driven. */
  pageHasAsked() {
    return this._pageAsked;
  }

  /** Has the page started, so that it takes a request? Not while it asks the player about what was saved. */
  pageHasStarted() {
    return this._pageAsked && this._pageStarted;
  }

  /**
   * The panel dropped its page (a new address, nothing framed, or the panel closed): nobody is there until a
   * page asks again, and the next state goes out whole. Without it a request could reach a page still loading,
   * before its first state, and the page answers it from the lock it starts with.
   */
  pageGone() {
    this._pageAsked = false;
    this._pageStarted = false;
    this._newGame.pageGone();
    this._lastSent = null;
  }

  /** The case to answer about, for the story the page asked (or last asked). */
  _block(story = this._pageStory) {
    return currentMysteryBlock({
      staticData: this._getStaticData(),
      caseRegions: this._getCaseRegions(),
      activeRegionId: this._getActiveRegionId(),
      story,
    });
  }

  _state(block) {
    return mysteryStateOf(block, this._getSnapshot(), this._getConnection(), this._getActiveRegionId(), this._getLivePlay(),
      this._getLoopNumber(), this._getLoopRecord(), { newGame: this._newGame.answer(), history: this._getHistory() === true });
  }

  /** Why the page's `{story, version}` is refused, or null. A missing `version` is not checked. */
  refusalFor(block, request) {
    if (!block) return MYSTERY_REFUSALS.NO_MYSTERY_WORLD;
    if (request?.story !== undefined && request.story !== block.story) return MYSTERY_REFUSALS.OTHER_STORY;
    if (request?.version != null && block.version != null && request.version !== block.version) {
      return MYSTERY_REFUSALS.OTHER_VERSION;
    }
    return null;
  }

  _refuse(reason, block) {
    this._lastSent = null;
    this._started();
    this._eventBus.publish(MYSTERY_EVENTS.REFUSED, {
      reason,
      story: block?.story ?? null,
      version: block?.version ?? null,
    });
    this._log('warn', `refused the page: ${reason}`);
  }

  /** The page is past its question (or was refused, and has none): what waited for it goes on. */
  _started() {
    if (this._pageStarted || !this._pageAsked) return;
    this._pageStarted = true;
    this._onPageStarted();
  }

  /** The player cleared the page's save of this game: the app's own goes too, and the page hears the state after it. */
  handleClearSaved(data) {
    const block = this._block(typeof data?.story === 'string' ? data.story : undefined);
    const reason = this.refusalFor(block, { story: data?.story });
    if (reason) return this._refuse(reason, block);
    this._clearHistory();
    this._send(this._state(block));
  }

  handleRequestState(request) {
    this._pageAsked = true;
    if (typeof request?.story === 'string') this._pageStory = request.story;
    const block = this._block();
    const reason = this.refusalFor(block, request);
    if (reason) return this._refuse(reason, block);
    // A page that asks without `settled` has just been loaded: it may ask the player.
    if (request?.settled === true) this._newGame.settle();
    else {
      this._pageStarted = false;
      this._newGame.pageGone();
    }
    this._send(this._state(block));
  }

  /** Send the state when the page has asked and the state differs from the last one sent. */
  sendStateIfChanged() {
    if (!this._pageAsked || this._newGame.pageElsewhere()) return;
    const block = this._block();
    if (!block) return;
    const state = this._state(block);
    if (JSON.stringify(state) === this._lastSent) return;
    this._send(state);
  }

  _send(state) {
    this._lastSent = JSON.stringify(state);
    this._newGame.told(state.newGame);
    this._eventBus.publish(MYSTERY_EVENTS.STATE, state);
    if (state.newGame === false) this._started();
  }

  handleQuestionSolved(data) {
    const block = this._block(typeof data?.story === 'string' ? data.story : undefined);
    const reason = this.refusalFor(block, { story: data?.story });
    if (reason) return this._refuse(reason, block);
    const locationName = block.locationOfQuestion.get(data?.questionId);
    // SILENT on purpose: no check and no state in reply (the page re-sends a solved question on each
    // state that lacks it, so a reply here would make the two answer each other without end). This is
    // also how an ActionNodes world's questions are dropped while its `locations` map is empty
    // (⚑ PENDING, actionGraphCompiler.js `MYSTERY_QUESTION_LOCATIONS_PENDING`): the data decides, not the game.
    if (!locationName) {
      this._log('warn', `no location for question "${data?.questionId}"`);
      return;
    }
    // A case that is a region is answered only in it, under every lock. The page sends the
    // question again while the state lacks it, so it is checked once the player is back.
    if (block.regionId && !inOfficeNow(block, this._getActiveRegionId(), this._getLivePlay())) {
      this._log('warn', `question "${data?.questionId}" solved while region "${block.regionId}" is not played by hand: not checked`);
      return;
    }
    // The page sends a solved question again when `mystery:state` lacks it, and that is how a check lost on the
    // way is recovered. What IS already checked is read from the state.
    const checked = this._getSnapshot()?.checkedLocations;
    if (Array.isArray(checked) && checked.includes(locationName)) return;
    // Connected, a check is in the state only once the server answers; any other change before that (a visit, a
    // paper) sends the page a state without it. Its resend then is not a lost check: one packet per check.
    if (this._getConnection()?.connected) {
      const sentAt = this._onItsWay.get(locationName);
      if (sentAt !== undefined && this._now() - sentAt < CHECK_ON_ITS_WAY_MS) return;
      this._onItsWay.set(locationName, this._now());
    }
    this._dispatcher.publish('user:locationCheck', {
      locationName,
      sourceModule: SOURCE_MODULE,
      reportedByGame: true, // the page solved the question: never logic-gated (client/core/checkGate.js)
      ...(this._isBotAnswer() ? { fromBot: true } : {}),
    }, 'bottom');
  }
}
