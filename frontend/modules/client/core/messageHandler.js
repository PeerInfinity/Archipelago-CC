// client/core/messageHandler.js - Updated to handle data package properly

import connection from './apClient.js';
import storage from './storage.js';
import Config from './config.js';
import {
  getItemNameFromServerId,
  getLocationNameFromServerId,
  getServerLocationId,
  getItemNameForGame,
  getLocationNameForGame,
  initializeMappingsFromDataPackage,
} from '../utils/idMapping.js';
import { findPresetsForGame, findPresetsForRoom } from '../../../utils/presetResolver.js';
import {
  buildRulesFromServerData,
  describeServerDataRules,
  hasServerDataBuilder,
  versionString,
} from './serverDataRules.js';
import {
  generateInaccessibleLocationSphereLog,
  generateRegressionTestSphereLog,
  createSphereLogDownloadUrl,
  generateSphereLogFilename,
} from '../utils/debugSphereLogger.js';
import { APCALC_GAME } from '../../apcalc/apcalcRulesBuilder.js';
import { sharedClientState } from './sharedState.js';
import { getSlotRulesPending, setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';
import { connectedSignals, connectedMismatch, placementsDigest, roomChecksum, roomInfoMismatch } from './seedlessRoom.js';
import { getLastRawJsonData, stateManagerProxySingleton } from '../../stateManager/index.js';
import {
  checkLocalWorld,
  isGeneratedWorldDoc,
  omittedRulesMessage,
  overlayServerData,
  readWorldgenRules,
  UPSTREAM_RULES_ADDON_NAME,
  UPSTREAM_RULES_ADDON_SOURCE,
  WORLDGEN_RULES_KEY,
  WORLDGEN_RULES_OMITTED_KEY,
} from './localRulesOverlay.js';
import { layOutEntrances } from '../../procgenCore/entranceLayout.js';
import {
  fitsRoomLayout, otherLayoutMessage, readRoomLayout, roomLayoutRefusalMessage, RoomLayoutRefusal, shuffledByOption, shuffledThings,
} from './roomEntranceLayout.js';
import { worldIdentity, worldIdentityDifference } from './roomRulesIdentity.js';
import { applyReceivedItems, goalMet } from './goalCheck.js';
import { readRoomSpoilerData } from './spoilerData.js';
import { applyServerItemGroups, itemNameGroupsKey, readServerItemGroups } from './serverItemGroups.js';
import { needsLogicGate, logicRefusal, refusalMessage, GAME_REPORTED_FIELD, REFUSAL } from './checkGate.js';
import { deriveUpstreamGoal, markGoalEvent, completesWithGoal, reportsOwnGoal } from './upstreamGoal.js';
import {
  OFFLINE_ORIGINATOR,
  captureRecord,
  checksHoldingGoal,
  classifyRecord,
  matchesRoom,
  mergeRecord,
  pickPass,
  recordKey,
} from './offlineProgress.js';

/** "gameKey/folder, …" for a few preset candidates (the console names them). */
function describePresetFolders(presets, max = 3) {
  const names = [...new Set(presets.map((p) => `${p.gameKey}/${p.folderName}`))];
  return names.length > max ? `${names.slice(0, max).join(', ')}, …` : names.join(', ');
}

/**
 * The console line when a logged-in slot has no rules (_awaitLocalRules). A
 * game with presets only at other seeds needs this room's own preset file;
 * the APCalc Generator is named only for APCalc, the one game it makes.
 * `addonCould`: the slot's world sent no rules document and no note (it is
 * not a world_generator package), so the host's Upstream Rules Addon could
 * have sent one; the line says so (never for APCalc, which the add-on skips).
 */
export function rulesNeededMessage(game, seedName, presetsAtOtherSeeds = null, { addonCould = false } = {}) {
  const tail = "; the client is logged in, sends no checks until then, and applies the server's data when they load.";
  const addon =
    addonCould && game !== APCALC_GAME ? ` (a host can send them by installing the ${UPSTREAM_RULES_ADDON_NAME})` : '';
  if (presetsAtOtherSeeds?.length > 0) {
    // A seedless server (seed_name "") has no seed to name, and no preset can be its (sdc-waiting-screen-2 (e)).
    if (!hasSeed(seedName)) {
      return (
        `This ${game} room's server has no seed, so none of the ${game} presets here can be this room's, and the ` +
        `server did not send its rules${addon}. Load this room's rules.json (the Files panel)` +
        tail
      );
    }
    return (
      `This ${game} room needs its own preset file (seed ${seedName}), and the server did not send ` +
      `its rules${addon}. The ${game} presets here are for other seeds. Load this room's rules.json (the Files panel)` +
      tail
    );
  }
  const where = game === APCALC_GAME ? 'APCalc Generator → Load in Frontend, or the Files panel' : 'the Files panel';
  return `No rules for ${game} are loaded, and the server did not send them${addon}. Load its rules.json (${where})${tail}`;
}

/**
 * The console warning when the connect goes on without a local document
 * because the game's presets on hand are not this room's (_connectWithOverlay).
 * A seedless server (seed_name "" or missing) has no seed to match, so no
 * preset can be known to be its; the line says that rather than "other
 * seeds" (sdc-seedless-wording). The seeded line is unchanged.
 */
export function overlayPresetsElsewhereMessage(game, seedName, presetsAtOtherSeeds) {
  const folders = describePresetFolders(presetsAtOtherSeeds);
  const connecting = 'Connecting to see whether the server sends its rules…';
  if (!hasSeed(seedName)) {
    return (
      `This ${game} room's server has no seed, so no ${game} preset here can be known to be this room's: ` +
      `the ones on hand (${folders}) are for seeded rooms, and their placements are not used. ${connecting}`
    );
  }
  return (
    `This ${game} room (${roomSeedPhrase(seedName)}) has no preset here: ` +
    `the ${game} presets on hand are for other seeds ` +
    `(${folders}), and their placements are not this room's. ${connecting}`
  );
}

/** How long one check of an offline-progress pass may take before the pass goes on without it. */
export const OFFLINE_STEP_TIMEOUT_MS = 10_000;

/** A check that holds the goal back and is not confirmed after this long is sent again (checksHoldingGoal). */
export const GOAL_WAIT_MS = 30_000;

/** client:locationCheckRefused reason while a slot's rules are pending (not a checkGate REFUSAL). */
export const RULES_PENDING = 'rules_pending';

// Module name constant - avoids circular import with ../index.js
const MODULE_NAME = 'client';

// How long the connect flow waits for an auto-loaded preset's rules to load.
const PRESET_LOAD_TIMEOUT_MS = 60_000;
// How long a build from server data waits for the scouts' LocationInfo.
const SCOUT_TIMEOUT_MS = 30_000;
// How long a build waits for the server's item groups (a `Get` answer) before
// it goes on with the rules' own (see _requestServerItemGroups).
export const GROUPS_TIMEOUT_MS = 10_000;
/** The status line when a room needs a password, and after a wrong one (⚖ the maintainer 2026-12-16, fed5202d-0139-404a-99dd-c185e7f07e19). */
export const PASSWORD_NEEDED_TEXT = 'This room needs a password.';
export const PASSWORD_WRONG_TEXT = 'Wrong password.';

// Packets that change runtime state. While rules are being built from server
// data they are held, then applied against the built rules.
const HELD_DURING_BUILD = new Set(['ReceivedItems', 'RoomUpdate']);

/** RoomInfo's games without the 'Archipelago' meta-game. */
export function roomGamesOf(roomInfo) {
  const games = roomInfo?.games;
  if (!games) return [];
  return [...games].filter((g) => typeof g === 'string' && g !== 'Archipelago');
}


/**
 * The GetDataPackage packet for a room: `games` = RoomInfo's games plus
 * 'Archipelago'. Without RoomInfo games it still names 'Archipelago', never
 * an empty request (which an upstream 0.6.8+ server answers with nothing).
 */
export function dataPackageRequestFor(roomInfo) {
  const games = new Set(['Archipelago']);
  for (const g of roomInfo?.games || []) {
    if (typeof g === 'string' && g) games.add(g);
  }
  return { cmd: 'GetDataPackage', games: [...games] };
}

/** Both seeds given and equal (a missing seed is seedless: never the same). */
function isSameSeed(a, b) {
  return a !== undefined && a !== null && a !== '' && b !== undefined && b !== null && b !== '' && String(a) === String(b);
}

/** The server's read-only data storage key for a slot's client status (MultiServer `on_client_status_change`). */
export function clientStatusKey(team, slot) {
  return `_read_client_status_${team}_${slot}`;
}

const hasSeed = (seed) => seed !== undefined && seed !== null && seed !== '';

/** "seed X" for a seeded room; a seedless server's (seed_name "" or missing) says so instead of "seed ". */
export function roomSeedPhrase(seed, label = 'seed') {
  return hasSeed(seed) ? `${label} ${seed}` : 'the server has no seed';
}

/**
 * Is a RoomInfo still the room a held game check was made in? A seeded room is
 * its seed. A seedless server has no seed to tell rooms apart, so the room is
 * the server address (and the held check's game is one the room lists); the
 * slot and game are checked again at the replay (heldCheckFitsSlot). A seeded
 * and a seedless room are never the same. A regenerated seedless room behind the
 * same address, slot and game cannot be told apart from the old one.
 */
export function isHeldCheckRoom(held, roomInfo, serverAddress) {
  const roomSeed = roomInfo?.seed_name;
  if (hasSeed(held.seedName) || hasSeed(roomSeed)) return isSameSeed(held.seedName, roomSeed);
  if (!held.serverAddress || !serverAddress || String(held.serverAddress) !== String(serverAddress)) return false;
  const games = roomGamesOf(roomInfo);
  return !held.game || games.length === 0 || games.includes(held.game);
}

/**
 * At the replay: a held check goes only to the slot and game that made it, seeded or seedless
 * (the room was already matched at RoomInfo: isHeldCheckRoom). The slot is its NAME: the only
 * identity a check held before Connected has (the name the Connect carries), and what the server
 * logs in by (upstream `connect_names`: name -> (team, slot)), so within one seed a name is one slot.
 * A held check with no recorded name still fits.
 */
export function heldCheckFitsSlot(held, slotName, game) {
  if (held.slotName && slotName && held.slotName !== slotName) return false;
  return !held.game || !game || held.game === game;
}

/**
 * sdc-frame-cover-input (D): is the LOADED document positively another world than the slot's? A game check made
 * while this slot's rules are pending was made in whatever the game is playing, which is the loaded document, not
 * the slot being connected. The hold would otherwise stamp it with the connecting slot (measured live: a Text
 * Adventure pickup from Baker2's offline world, and a Bounce game's own report, both sent as the other slot's checks).
 * Refused only on positive evidence:
 *   (a) the loaded game is not the slot's game (the boot placeholder during a build, another game's preset);
 *   (b) the loaded document is THIS ROOM's (seeded: the room's seed; seedless: its player names hold the slot's name
 *       under another player) and its loaded player is another slot.
 * Everything else is held as before: the slot's own document, and a local document of the game at another seed or
 * seedless (an overlay's own world, whose player name, "Player1", need not be the slot's). Residue: such a local
 * document played as another slot's player cannot be told apart, so it is held and sent as before.
 *
 * @param {object|null} loaded the state manager's static data (game_name, seed_name, playerId, player_names)
 * @param {{game: string|null, slotName: string|null, roomSeed: string|null}} slot
 * @returns {string|null} why it is another world, or null
 */
export function loadedRulesOtherWorld(loaded, { game = null, slotName = null, roomSeed = null } = {}) {
  if (!loaded) return null;
  const loadedGame = loaded.game_name ?? null;
  if (game && loadedGame && loadedGame !== game) return `they are ${loadedGame}'s, not ${game}'s`;
  const playerId = loaded.playerId;
  const names = loaded.player_names ?? {};
  const loadedName = playerId !== undefined && playerId !== null ? (names[String(playerId)] ?? null) : null;
  if (!slotName || !loadedName || loadedName === slotName) return null;
  const thisRoomsDoc =
    hasSeed(loaded.seed_name) || hasSeed(roomSeed)
      ? isSameSeed(loaded.seed_name, roomSeed)
      : Object.entries(names).some(([id, name]) => name === slotName && id !== String(playerId));
  return thisRoomsDoc ? `they are this room's ${loadedName}'s, not ${slotName}'s` : null;
}

/**
 * The connected slot's location ids (missing_locations ∪ checked_locations) as numbers, or null when the
 * Connected carried neither list (nothing to filter by: lookups stay as they were).
 */
export function slotLocationIdSet(connected) {
  const missing = connected?.missing_locations;
  const checked = connected?.checked_locations;
  if (!Array.isArray(missing) && !Array.isArray(checked)) return null;
  return new Set([...(missing || []), ...(checked || [])].map(Number));
}

/** A check the GAME made (system:, or reportedByGame), not a player's click. */
function isGameMadeCheck(eventData, eventName) {
  return eventName === 'system:locationCheck' || eventData?.[GAME_REPORTED_FIELD] === true;
}

/** Held checks split by why they were held (pending rules first, then the login gap), each group in order. */
function heldGroups(held) {
  const groups = new Map();
  for (const h of held) {
    const key = h.atLogin === true;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(h);
  }
  return [...groups.entries()].sort(([a], [b]) => Number(a) - Number(b));
}

/** Why a held check that does not fit the connected slot is not sent (_replayHeldGameChecks). */
export function heldCheckSlotDropReason(held, slotName, game) {
  const now = `the slot is ${slotName} (${game}) now`;
  if (!hasSeed(held.seedName)) return `this server has no seed, and ${now}`;
  return held.slotName && held.slotName !== slotName ? `${now}, not ${held.slotName}` : `${now}, not ${held.game}`;
}

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('clientMessageHandler', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[clientMessageHandler] ${message}`, ...data);
  }
}

export class MessageHandler {
  constructor() {
    // Minimal state - only what's needed for server connection
    this.clientSlotName = null;
    this.clientSlot = null;
    this.clientTeam = null;
    this.clientGameName = null; // Store the game name for this client's slot
    // The game the player picked in the connect form, used when the loaded
    // rules don't fit the room (see chooseGame).
    this.chosenGame = null;
    // The last RoomInfo, and a counter that lets a slow preset load notice a
    // newer RoomInfo (a reconnect) and stand down.
    this.roomInfo = null;
    this._roomInfoSeq = 0;
    // sdc-seedless-reconnect (seedlessRoom.js): the last SEEDLESS room whose rules loaded, and a reconnect to it
    // being checked ({ record, connected, held, timer }): logged in with the loaded rules, the Connected and the
    // runtime packets held, no waiting state, until the scouts say whether the room is the same.
    this._seedlessRoom = null;
    this._seedlessVerify = null;
    // The exact-seed rules this RoomInfo connected with (a committed preset, or rules already loaded), until
    // Connected says whether the room sends another world (_roomRulesReplaceExactSeed; sdc-room-rules-first).
    this._exactSeedRules = null;
    this._awaitingGameChoice = false;
    // The room waits for a password the player types: { serverAddress, message, slotRefused }, or null
    // (_setPasswordRequest). Never the password itself: that is apClient's.
    this._passwordRequest = null;
    this._passwordSent = false; // whether the last Connect carried one
    // Finding the slot's game by asking the server, one game of the room after another
    // (_tryRoomGames): { seq, current, left, accepted, held } while that runs, else null.
    this._gameTries = null;
    // The games the server has refused for this slot since the last RoomInfo.
    this._refusedGames = new Set();
    // Sockets lost in a row while trying, with no login since (see _tryRoomGames).
    this._gameTryDrops = 0;
    // Whether the game in the last Connect came from the loaded rules, rather
    // than from the player, the room or a preset of this room (see
    // _retryAfterInvalidGame).
    this._connectGameFromLoadedRules = false;
    // A refused game has been retried, and no login has followed yet. Not
    // reset per socket: a server that refuses and hangs up would otherwise
    // get a fresh retry from every reconnect, forever.
    this._invalidGameRetried = false;
    this.players = [];
    // Connected.slot_info: slot number (as a string key) -> { name, game, type, group_members }
    this.slotInfo = {};
    // What the server says is in each of our locations, from LocationScouts:
    // server location ID -> scouted entry (see _handleLocationInfo)
    this.scoutedLocations = new Map();
    // The last DataPackage's data (all games), for building rules from it.
    this.dataPackage = null;
    // A build of rules from server data in progress (see _beginServerBuild):
    // { game, connected, held, timer }. Null when none.
    this._serverBuild = null;
    // One state update per connect (⚖ the maintainer 2026-12-16): the item list the server sends with Connected goes
    // to the state manager in the SAME call, so nothing sees the reset inventory without its items.
    // `_connectRecord` ({ items }) is open from _handleConnected's first line until it builds that call;
    // `_mergedItems` maps each packet whose items went in it to its item details (_handleReceivedItems then
    // skips its own state update and does the rest of its work as ever).
    this._connectRecord = null;
    this._mergedItems = new WeakMap();
    // Set while a finished build's "rules not loaded yet" notice waits for that update to be applied
    // (_releaseNotice). Dropped by anything that decides the notice anew.
    this._noticeHold = null;
    // Checks a GAME made (reportedByGame, or system:) while this slot's rules
    // were pending: { eventData, eventName, seedName }. Replayed through the
    // normal path once a Connected is applied (_replayHeldGameChecks); a game
    // pickup can't be made again, so they are never silently dropped.
    this._heldGameChecks = [];

    // Use the imported stateManagerProxySingleton directly
    this.stateManager = stateManagerProxySingleton;
    this.eventBus = null; // Add property for injected eventBus
    this.dispatcher = null; // Added dispatcher property

    // Whether we've already reported the goal/victory to the server this
    // connection. Guards against re-sending CLIENT_GOAL on every subsequent
    // location check or re-render. Reset on (re)connect in _handleConnected.
    this._goalReported = false;
    // Option D of the out-of-logic fix: server ids THIS client sent on this connection, and whether the slot has
    // goaled/released. A RoomUpdate echo of either is not a logic bug, so it raises no INACCESSIBLE alarm.
    this._sentLocationIds = new Set();
    this._slotReleased = false;
    // What the server has delivered on this connection: item name -> count.
    this._serverItems = new Map();
    // Counts connections (each _handleConnected), so a goal check is tied to the one it happened on.
    this._connectionSeq = 0;
    // The add-on goal (upstreamGoal.js): { goal, doc, slot, seedName } when the add-on's
    // rules loaded with a derivable goal. It is honoured only while THAT document is the
    // loaded one, for that room seed and slot (_upstreamGoalFor): a same-seed reconnect
    // keeps the loaded rules, and so keeps it; any other load replaces the document.
    this._upstreamGoal = null;
    // The server's own goal state for THIS connection's slot (sdc-multiclient-stall): data storage
    // `_read_client_status_<team>_<slot>`, asked (Get) and watched (SetNotify) at every Connected.
    // { key, team, slot, seq, seedName } while asked; `goaled` once it reads CLIENT_GOAL. A derived goal
    // location (upstreamGoal.js) is ID-less, so no RoomUpdate ever carries it: another client of the slot
    // that checked it, or this page before a reload, leaves it unchecked here. The server's answer marks it.
    this._serverGoalStatus = null;
    // Offline progress (offlineProgress.js; sdc-offline-progress-op1). Records captured at RoomInfo, by
    // document identity (recordKey), for this page session only; names the GAME reported while offline
    // (kept exempt from the gate when pushed); names pushed on this connection; the
    // ids the server has checked on it; the passes, one at a time; and the sources of the client's
    // own rules loads (any other load is the player's, and discards the records).
    this._offlineRecords = new Map();
    this._offlineGameReported = new Set();
    this._offlineInFlight = new Set();
    this._offlineCountSaid = false; // whether this connection's passes have told the player a count yet
    this._roomCheckedIds = new Set();
    // The address of this login, and what the page knew of the server when the last one ended (getKnownToServer).
    this._connectedAddress = null;
    this._knownToServer = null;
    // The ids of the connected slot's locations, as the server listed them in Connected (missing_locations ∪
    // checked_locations; sdc-multiclient-osrs); null before a Connected, or when the server sent neither list.
    // A world may name a location in its DataPackage and still create it as an ID-less event in a seed (OSRS's
    // "Quest: Dragon Slayer", which holds Victory): the server drops such an id silently (MultiServer
    // register_location_checks), so _serverLocationIdFor treats an id outside this set as none.
    this._slotLocationIds = null;
    this._offlinePassChain = Promise.resolve();
    this._offlinePassWaiting = false;
    // A step of a pass that has not finished after this long is left behind (tried again next pass): measured
    // live (MW-P3, ~1 play in 3), a gate's worker ping occasionally never settled, and one such call held the
    // whole push. Above the ping's own 5 s timeout. The cause (two id counters sharing the proxy's pendingQueries)
    // is fixed in stateManagerProxy.js; the bound stays as a guard: a step also awaits more than the ping.
    this._offlineStepTimeoutMs = OFFLINE_STEP_TIMEOUT_MS;
    this._clientRulesSources = new Set();
    // This connect's state in the state manager: { status: 'pending'|'ready'|'failed'|'closed', settled, first }.
    // Until it is 'ready' the last snapshot is the one from BEFORE the connect, where every offline check reads
    // 'checked': nothing is judged by it (_watchConnectState). Null before the first Connected.
    this._connectState = null;
    // Kept items (stateManager/core/keptItems.js): the checks named in the last full update, with their own item.
    this._keptNames = new Set();
    // The goal waits for the offline checks (checksHoldingGoal): what became of each on this connection (its `tries`),
    // whether a goal was refused for it, whether a game asked (user:goalReached, not asked twice), and the timer that asks again.
    this._offlineTries = new Map();
    this._goalHeld = false;
    this._goalAsked = false;
    this._goalTimer = null;
    this._goalProbe = null;
    this._goalWaitMs = GOAL_WAIT_MS;
    // `${seed}|${slot}` of every slot whose goal this page session reported: an ID-less goal the server never
    // echoes stays checked locally, and must not be sent again at the next connect.
    this._goalReportedRooms = new Set();
  }

  // Add method to inject eventBus
  setEventBus(busInstance) {
    log('info', '[MessageHandler] Setting EventBus instance.');
    this.eventBus = busInstance;
    // Now subscribe to connection events *after* eventBus is set
    this._subscribeToConnectionEvents();
  }

  setDispatcher(dispatcherInstance) {
    log('info', '[MessageHandler] Setting Dispatcher instance.');
    this.dispatcher = dispatcherInstance;
  }

  initialize() {
    // Reset core state
    this.clientSlot = null;
    this.clientTeam = null;
    this.players = [];

    // Defer subscriptions until eventBus is injected via setEventBus
    // eventBus.subscribe('connection:message', ...);

    log('info', 'MessageHandler module initialized');
  }

  // Separate subscription logic
  _subscribeToConnectionEvents() {
    if (!this.eventBus) {
      log('error', '[MessageHandler] Cannot subscribe: EventBus not set.');
      return;
    }
    log('info', '[MessageHandler] Subscribing to connection events...');
    this.eventBus.subscribe('connection:connecting', (data) => {
      // Another server: the question was the other one's.
      if (this._passwordRequest && this._passwordRequest.serverAddress !== data?.serverAddress) this._setPasswordRequest(null);
    });
    this.eventBus.subscribe('connection:open', () => {
      // The websocket is open but the AP handshake has not run yet. Slot and
      // team stay null until the server answers Connect — they are what
      // isHandshakeComplete()/getConnectionInfo() report, and a placeholder 0
      // made a refused connection look established.
      this.players = [];
      this.clientSlot = null;
      this.clientTeam = null;
      this._serverGoalStatus = null;
      this._slotLocationIds = null;
      this._endConnectState('closed');
      this._clearHeldGoal();
      this._resetScouts();
      // A RoomInfo follows at once on this socket, and the lookup it starts is async: a pending state is
      // carried across it instead of cleared, so the panels don't flash the loaded rules (sdc-waiting-screen-3 (d)).
      this._gameTries = null;
      this._cancelServerBuild({ carry: true });
      this._cancelRulesWait();
      this._cancelSeedlessVerify();
    });
    this.eventBus.subscribe('connection:close', (data) => {
      this._knownToServer = this.getKnownToServer();
      if (data?.requested) this._invalidGameRetried = false;
      // The tries for the slot's game end with their socket, and a lookup still running stands down:
      // neither may send into the next connection.
      this._gameTryDrops = data?.requested ? 0 : this._gameTryDrops + (this._gameTries ? 1 : 0);
      this._gameTries = null;
      this._refusedGames.clear();
      this._roomInfoSeq += 1;
      // The player ended the session: the held game checks have no room to go to.
      if (data?.requested) this._dropHeldGameChecks('the player disconnected first');
      // The session is over: stop reporting a slot, or isHandshakeComplete()
      // keeps claiming the client is logged in after a disconnect.
      this.clientSlot = null;
      this.clientTeam = null;
      this.players = [];
      this._serverGoalStatus = null;
      this._slotLocationIds = null;
      this._endConnectState('closed');
      this._clearHeldGoal();
      this._resetScouts();
      this._cancelServerBuild();
      this._cancelRulesWait();
      this._cancelSeedlessVerify();
    });
    this.eventBus.subscribe('connection:message', (commands) => {
      commands.forEach((command) => this.processMessage(command));
    });
    this.eventBus.subscribe('stateManager:rulesLoaded', (event) => this._onRulesLoadedForOfflineProgress(event));
    // The connect's update threw, or the worker is gone: its state will never come.
    this.eventBus.subscribe('stateManager:workerError', (data) => {
      if (data?.originalCommand === 'applyRuntimeState') this._endConnectState('failed');
    });
    this.eventBus.subscribe('stateManager:error', (data) => {
      if (data?.isCritical) this._endConnectState('failed');
    });
  }

  processMessage(command) {
    // Logged in: the password was right (the packet itself may be held below until the rules load).
    if (command.cmd === 'Connected') this._setPasswordRequest(null);
    if (this._holdForAcceptedGame(command)) return;
    const build = this._serverBuild;
    if (build?.connected && HELD_DURING_BUILD.has(command.cmd)) {
      build.held.push(command);
      return;
    }
    const verify = this._seedlessVerify;
    if (verify?.connected && HELD_DURING_BUILD.has(command.cmd)) {
      verify.held.push(command);
      return;
    }
    switch (command.cmd) {
      case 'RoomInfo':
        this._handleRoomInfo(command);
        break;

      case 'Connected':
        // Decided synchronously: the ReceivedItems in the same batch must
        // already see the build as started.
        if (build && !build.connected) this._beginServerBuild(command);
        else if (verify && !verify.connected) this._beginSeedlessVerify(command);
        else if (this._roomLayoutReplacesLoaded(command)) break;
        else if (this._roomRulesReplaceExactSeed(command)) break;
        else this._handleConnected(command);
        break;

      case 'ConnectionRefused':
        this._handleConnectionRefused(command);
        break;

      case 'ReceivedItems':
        this._handleReceivedItems(command);
        break;

      case 'RoomUpdate':
        this._handleRoomUpdate(command);
        break;

      case 'Print':
        this._handlePrint(command);
        break;

      case 'PrintJSON':
        this._handlePrintJSON(command);
        break;

      case 'DataPackage':
        this._handleDataPackage(command);
        break;

      case 'Bounced':
        this._handleBounced(command);
        break;

      case 'LocationInfo':
        this._handleLocationInfo(command);
        break;

      case 'Retrieved':
        this._handleRetrieved(command);
        this.eventBus?.publish(`game:raw:${command.cmd}`, command);
        break;

      case 'SetReply':
        if (this._serverGoalStatus && command.key === this._serverGoalStatus.key) {
          this._onServerClientStatus(this._serverGoalStatus, command.value);
        }
        this.eventBus?.publish(`game:raw:${command.cmd}`, command);
        break;

      default:
        // Use injected eventBus
        this.eventBus?.publish(`game:raw:${command.cmd}`, command);
        break;
    }
  }

  // Get stateManager instance (now returns the proxy directly)
  async _getStateManager() {
    if (!this.stateManager) {
      // This case should ideally not happen if constructor assigns it.
      log('error', '[MessageHandler] stateManager (proxy) not available!');
      // Fallback or re-attempt import if absolutely necessary, but direct import is preferred.
      // For now, let's assume the constructor sets it.
      // To be safe, re-assign if it's somehow null:
      // this.stateManager = stateManagerProxySingleton;
    }
    return this.stateManager;
  }

  /**
   * The game name the AP server knows the loaded slot by — what goes in the
   * Connect packet and what the data package is looked up under.
   *
   * The loaded player's `world` entry is the authority. A combined multiworld
   * rules.json has the placeholder `game_name: "Multiworld"` at the top level
   * (the per-player slices don't), and sending that as `game` gets the
   * connection refused with InvalidGame.
   *
   * @returns {string|null} The selected player's game, or null if unknown.
   */
  getClientGameName() {
    const stateManager = stateManagerProxySingleton;
    if (!stateManager) return null;

    const staticData = stateManager.getStaticData?.();
    const playerId = staticData?.playerId;
    const playerGame =
      playerId !== undefined && playerId !== null
        ? staticData?.world?.[String(playerId)]?.game
        : null;
    if (playerGame) return playerGame;

    return stateManager.getGameName?.() || null;
  }

  /**
   * The slot name to offer when the user hasn't chosen one — the loaded
   * player's name from the rules file, so a multiworld loaded as player 3
   * doesn't default to player 1's name.
   *
   * @returns {string} A slot name (never empty).
   */
  getDefaultSlotName() {
    const staticData = stateManagerProxySingleton?.getStaticData?.();
    const playerId = staticData?.playerId;
    const name =
      playerId !== undefined && playerId !== null
        ? staticData?.player_names?.[String(playerId)]
        : null;
    return name || 'Player1';
  }

  /**
   * ⛓ sdc-player1-leftovers item 2 — the LOADED slot's id as a string, for the sphere log: the snapshot's
   * `player.id` / `playerId`, else the loaded rules' `staticData.playerId`, else the slot this client connected
   * as. `'1'` only when nothing names a slot (it used to be `snapshot.player.id || '1'`).
   */
  _loadedSlotId(snapshot) {
    const named = (v) => (v === undefined || v === null || v === '' ? null : String(v));
    let staticId = null;
    try { staticId = named(stateManagerProxySingleton?.getStaticData?.()?.playerId); } catch { staticId = null; }
    return named(snapshot?.player?.id) ?? named(snapshot?.playerId) ?? staticId ?? named(this.clientSlot) ?? '1';
  }

  // Private message handlers
  _handleRoomInfo(data) {
    log('info', '[MessageHandler] Received RoomInfo:', data);

    if (!data.password) {
      this._setPasswordRequest(null);
    } else if (!connection.getPassword?.()) {
      // Nothing is sent. Asked before anything looks for rules, which may load a preset for a login that cannot
      // succeed. The next attempt starts at its own RoomInfo; a lookup of an earlier one must not go on.
      this._roomInfoSeq += 1;
      this._gameTries = null;
      this._awaitingGameChoice = false;
      this._askForPassword({ errors: ['InvalidPassword'] }, PASSWORD_NEEDED_TEXT);
      return undefined;
    }

    // Always request a fresh data package on connect. The localStorage cache
    // was removed in the archipelago.js migration (see
    // CC/docs/plans/client-archipelago-js-migration.md).
    log('info', 'Requesting data package from server...');
    this._requestDataPackage(data);

    // Use injected eventBus
    this.eventBus?.publish('game:roomInfo', data);

    // Use clientSlotName if already set (from UI prompt or programmatic connect),
    // otherwise fall back to localStorage
    if (!this.clientSlotName) {
      try {
        const storedSettings = storage.getItem('clientSettings');
        if (storedSettings) {
          const settings = JSON.parse(storedSettings);
          this.clientSlotName = settings.playerName || null;
        }
      } catch (e) {
        log('error', 'Error reading playerName from storage:', e);
      }
    }

    if (!this.clientSlotName) {
      this.clientSlotName = this.getDefaultSlotName();
    }

    // Before the connect flow touches the rules: its reload and the Connected reset both lose offline checks.
    this._captureOfflineProgress();
    this.roomInfo = data;
    this._serverGoalStatus = null;
    this._slotLocationIds = null;
    this._dropHeldGameChecks(
      'the server is another room now',
      (held) => !isHeldCheckRoom(held, data, connection.serverAddress)
    );
    this._cancelServerBuild({ carry: true });
    this._cancelRulesWait();
    this._cancelSeedlessVerify();
    this._exactSeedRules = null;
    this._gameTries = null;
    this._refusedGames.clear();
    const roomInfoSeq = ++this._roomInfoSeq;
    const roomGames = roomGamesOf(data);
    if (roomGames.length > 0) {
      log('info', `[MessageHandler] RoomInfo.games:`, roomGames);
    }
    if (this._startSeedlessVerify(data)) return undefined;
    return this._settleLookupOnFailure(this._connectForRoom(data, roomGames, roomInfoSeq), roomInfoSeq);
  }

  /**
   * A carried 'lookup' state must never outlive its lookup: when the chain started for RoomInfo `seq`
   * throws (and no newer RoomInfo owns the state), clear it, then rethrow (sdc-waiting-screen-3 (d)).
   */
  _settleLookupOnFailure(result, seq) {
    if (!result || typeof result.then !== 'function') return result;
    return result.catch((error) => {
      if (seq === this._roomInfoSeq && !this._serverBuild) this._publishSlotRulesPending();
      throw error;
    });
  }

  /** Decide which rules this room's slot uses, and connect (see _handleRoomInfo). */
  _connectForRoom(data, roomGames, roomInfoSeq) {

    // The loaded rules decide the game, as long as they are for a game this
    // room has. Rules for another game can't describe this slot (the app
    // always boots with SOME preset loaded, so "no rules" alone never
    // happens); those are treated as no usable rules. So are rules for a game
    // the room has but for another player: RoomInfo has no slot -> game map,
    // and their game would get this slot refused with InvalidGame.
    const loadedGame = this.getClientGameName();
    const otherPlayersName = this._loadedPlayerNameIfNotThisSlot();
    // Rules this client can build from server data are rebuilt for a room of
    // another seed (unless a preset matches it), not used as they are.
    const loadedSeed = stateManagerProxySingleton?.getStaticData?.()?.seed_name;
    if (
      hasServerDataBuilder(loadedGame) &&
      (roomGames.length === 0 || roomGames.includes(loadedGame)) &&
      loadedSeed && data.seed_name && String(loadedSeed) !== String(data.seed_name)
    ) {
      this._printToConsole(
        `The loaded ${loadedGame} rules are for seed ${loadedSeed}; this room is seed ${data.seed_name}.`,
        'info'
      );
      return this._connectWithoutRules(
        data, roomGames, roomInfoSeq, otherPlayersName ? null : loadedGame
      );
    }
    // Rules a generated world was built from are the room's logic at any
    // seed: the server's placements and slot_data are laid over them.
    if (loadedGame && (roomGames.length === 0 || roomGames.includes(loadedGame))) {
      const local = this._loadedGeneratedWorld(loadedGame);
      if (local && !isSameSeed(local.doc.seed_name, data.seed_name)) {
        this._connectWithOverlay(loadedGame, local, { fromLoadedRules: true });
        return;
      }
    }
    if (loadedGame && (roomGames.length === 0 || roomGames.includes(loadedGame))) {
      if (!otherPlayersName) {
        log('info', `[MessageHandler] Using game name from stateManager: ${loadedGame}`);
        this._warnOnSeedMismatch(data.seed_name);
        return this._connectWithLoadedRules(loadedGame, data.seed_name, roomInfoSeq);
      }
      this._printToConsole(
        `The loaded rules are for ${otherPlayersName}, not ${this.clientSlotName}; looking for this slot's rules…`,
        'info'
      );
    } else if (loadedGame) {
      this._printToConsole(
        `The loaded rules are for ${loadedGame}, which this room does not have (${roomGames.join(', ')}).`,
        'warning'
      );
    }
    return this._connectWithoutRules(data, roomGames, roomInfoSeq);
  }

  /**
   * Connect with the rules already loaded. When they are this room's exact seed and their
   * goal is one this client reports (_preparePresetGoal; ⚖ the maintainer 2026-11-19: any document
   * with the exact seed), a marked copy is loaded first: the loaded document is unmarked,
   * and its goal may already be auto-collected. The reload keeps the state, the goal apart
   * (carryStateIntoLoadOf): a login that is refused, or a connection that drops before
   * Connected, must not lose offline play. A document that already is the
   * goal record's (a same-seed reconnect) is kept as it is.
   */
  async _connectWithLoadedRules(game, roomSeedName, roomInfoSeq) {
    const raw = getLastRawJsonData?.();
    const doc = raw?.rawJsonData;
    const player = raw?.selectedPlayerInfo?.playerId;
    if (doc && player !== undefined && player !== null
      && isSameSeed(doc.seed_name, roomSeedName) && doc.world?.[String(player)]?.game === game) {
      this._recordExactSeedRules(doc, player, game, `The loaded ${game} rules (${raw.source ?? 'loaded rules'})`);
    }
    if (doc && player !== undefined && player !== null && this._upstreamGoal?.doc !== doc
      && isSameSeed(doc.seed_name, roomSeedName) && doc.world?.[String(player)]?.game === game) {
      this._upstreamGoal = null;
      const copy = structuredClone(doc);
      const goal = this._preparePresetGoal(copy, player, game, roomSeedName);
      if (goal) {
        const source = raw.source ?? `rules:${roomSeedName}:P${player}`;
        stateManagerProxySingleton.carryStateIntoLoadOf?.(copy);
        const loaded = await this._loadRulesDocument(copy, player, source, raw.selectedPlayerInfo ?? undefined);
        if (!loaded) stateManagerProxySingleton.cancelCarry?.();
        if (roomInfoSeq !== this._roomInfoSeq) return;
        if (loaded) {
          this._upstreamGoal = { goal, doc: copy, slot: String(player), seedName: String(roomSeedName) };
        } else {
          this._printToConsole(
            `Could not reload the ${game} rules with their goal marked; this client won't tell the server when ${game} is finished.`,
            'warning'
          );
        }
      }
    }
    this._sendConnect(game, { fromLoadedRules: true });
  }

  /**
   * The loaded player's name, when the slot being connected with is someone
   * else. Only the loaded player counts, even if the document holds several:
   * that player's game is the one the Connect packet would carry. Null when
   * there is nothing to compare: a seedless document (it describes no
   * particular room) or one with no name for the loaded player.
   *
   * @returns {string|null}
   */
  _loadedPlayerNameIfNotThisSlot() {
    const staticData = stateManagerProxySingleton?.getStaticData?.();
    const playerId = staticData?.playerId;
    if (!staticData?.seed_name || playerId === undefined || playerId === null) return null;
    const name = staticData.player_names?.[String(playerId)];
    return name && this.clientSlotName && name !== this.clientSlotName ? name : null;
  }

  /**
   * Connect when the loaded rules don't fit the room: load the preset made
   * from this room's own seed if there is exactly one, otherwise use the game
   * the player picked (or the room's only game, or `fallbackGame`), otherwise
   * try the room's games in turn (_tryRoomGames). A game whose rules can be
   * built from server data is built after login (see _beginServerBuild).
   */
  async _connectWithoutRules(roomInfo, roomGames, roomInfoSeq, fallbackGame = null) {
    const isStale = () => roomInfoSeq !== this._roomInfoSeq;
    const chosen = this.chosenGame || null;

    const preset = await this._findPresetForRoom(
      roomInfo.seed_name,
      chosen ? [chosen] : roomGames,
      chosen ? roomGames : null
    );
    if (isStale()) return;
    if (preset) {
      this._printToConsole(
        `Found preset ${preset.gameKey}/${preset.folderName} for this room; loading it before connecting…`,
        'info'
      );
      const loaded = await this._loadPresetRules(preset, { roomSeedName: roomInfo.seed_name });
      if (isStale()) return;
      if (loaded) {
        this._printToConsole(`Loaded ${preset.path} (player ${preset.playerId}).`, 'success');
        this._sendConnect(preset.game);
        return;
      }
      this._printToConsole(`Could not load ${preset.path}; choose the game instead.`, 'warning');
    }

    const game = chosen || (roomGames.length === 1 ? roomGames[0] : null) || fallbackGame;
    if (!game) return this._tryRoomGames(roomGames, roomInfoSeq);
    // The fallback is the loaded rules' game; the others are not.
    const fromLoadedRules = !chosen && roomGames.length !== 1 && game === fallbackGame;
    return this._connectAsGame(game, roomInfo, isStale, { fromLoadedRules });
  }

  /**
   * Connect as `game` with the rules that fit this room: built from the server's data, or a
   * generated world's preset, or the rules the world itself sends (see _connectWithoutRules).
   */
  async _connectAsGame(game, roomInfo, isStale, { fromLoadedRules = false } = {}) {
    if (hasServerDataBuilder(game)) {
      this._setServerBuild({ game, connected: null, held: [], timer: null });
      this._printToConsole(
        `No preset matches this room; building ${game} rules from the server's data after login…`,
        'info'
      );
      this._sendConnect(game, { fromLoadedRules });
      return;
    }
    const presetFiles = await this._readPresetFiles();
    if (isStale()) return;
    const candidates = presetFiles ? findPresetsForGame(presetFiles, game) : null;
    if (candidates?.length > 0) {
      // A generated world's preset at any seed is the room's logic too.
      const local = await this._fetchGeneratedWorld(candidates[0]);
      if (isStale()) return;
      if (local) {
        this._connectWithOverlay(game, local);
        return;
      }
    }
    // No rules for this game that fit the room: none anywhere, or only
    // presets made at other seeds (a hand-written world's preset is only its
    // own seed's room). The rules already loaded are never kept for the
    // slot: they are another game's, or another player's. A world that
    // sends its own rules (slot_data.worldgen_rules) is played with them;
    // otherwise the packets wait, logged in, until the player loads this
    // room's rules (⚖ b1, the maintainer 2026-11-06; sdc-no-preset-refusal,
    // the maintainer 2026-11-15: "Yes, fix it").
    // "Other seeds" only when none is this room's (several matching this
    // seed were named by _findPresetForRoom: the player picks one).
    const thisSeedFolder = roomInfo.seed_name ? `AP_${roomInfo.seed_name}` : null;
    const otherSeeds =
      candidates?.length > 0 && candidates.every((c) => c.folderName !== thisSeedFolder) ? candidates : null;
    this._warnLoadedRulesNotUsed(game, roomInfo.seed_name);
    this._connectWithOverlay(game, null, { presetsAtOtherSeeds: otherSeeds });
  }

  /**
   * Nothing here says which of the room's games is this slot's (RoomInfo has no slot -> game map):
   * try them in turn until the server accepts one, instead of asking the player
   * (⚖ the maintainer 2026-12-15 (848cad4b), "Find it, for every game").
   *
   * A wrong game is refused with InvalidGame alone; the socket stays open and nobody else in the room
   * sees it. Any other refusal (slot name, password) is the player's to see and ends the tries. The
   * loaded rules' game goes first when the room has it. When the server accepts one, its packets wait
   * while the rules for that game are found, as if the player had picked it (_holdForAcceptedGame).
   * When none fits, the player is asked.
   */
  _tryRoomGames(roomGames, roomInfoSeq) {
    const loadedGame = this.getClientGameName();
    const left = roomGames.filter((g) => !this._refusedGames.has(g));
    if (left.includes(loadedGame)) left.unshift(...left.splice(left.indexOf(loadedGame), 1));
    // A server that hangs up on each refusal would restart the tries on every reconnect, forever.
    if (left.length === 0 || this._gameTryDrops > 1) return this._askForGame(roomGames);
    this._gameTries = { seq: roomInfoSeq, roomGames, left, current: null, accepted: false, held: [] };
    return this._tryNextGame();
  }

  _tryNextGame() {
    const tries = this._gameTries;
    tries.current = tries.left.shift() ?? null;
    if (tries.current !== null) return this._sendConnect(tries.current, { trying: true });
    this._gameTries = null;
    // Picked while the tries ran: a game the room does not list is the player's answer to see.
    if (this.chosenGame && !this._refusedGames.has(this.chosenGame)) {
      return this._connectWithoutRules(this.roomInfo || {}, tries.roomGames, tries.seq);
    }
    return this._askForGame(tries.roomGames);
  }

  /**
   * A refusal while the room's games are tried.
   *
   * @returns {Object|null} The refusal left for the player to see, or null when the next game was tried.
   */
  _refusalWhileTrying(data) {
    const errors = data.errors || [];
    this._refusedGames.add(this._gameTries.current);
    if (errors.length === 1 && errors[0] === 'InvalidGame') {
      // A socket that is already gone ends the tries in its own close.
      if (connection.isConnected?.()) this._tryNextGame();
      return null;
    }
    this._gameTries = null;
    // The game was this client's guess, so the player is told only of the rest.
    return { ...data, errors: errors.filter((e) => e !== 'InvalidGame') };
  }

  /**
   * The server accepted a tried game: hold its packets until that game's rules are found
   * (_connectAsGame, whose _sendConnect releases them instead of logging in again).
   *
   * @returns {boolean} Whether `command` is held.
   */
  _holdForAcceptedGame(command) {
    const tries = this._gameTries;
    if (!tries?.current) return false;
    if (tries.accepted) {
      tries.held.push(command);
      return true;
    }
    if (command.cmd !== 'Connected') return false;
    tries.accepted = true;
    tries.held.push(command);
    const isStale = () => this._gameTries !== tries;
    this._connectAsGame(tries.current, this.roomInfo || {}, isStale).catch((e) => {
      log('error', `[MessageHandler] Finding the ${tries.current} rules failed:`, e);
      if (!isStale()) this._connectWithOverlay(tries.current, null);
    });
    return true;
  }

  /** Wait for the player's pick of one of `roomGames` (see chooseGame). */
  _askForGame(roomGames) {
    // Wait for the player's pick (chooseGame); the socket stays open.
    this._awaitingGameChoice = true;
    // Nothing loads until the player picks: a carried 'lookup' state ends here (sdc-waiting-screen-3 (d)).
    if (!this._serverBuild) this._publishSlotRulesPending();
    this.eventBus?.publish('client:gameChoiceNeeded', { games: roomGames });
    this._printToConsole(
      roomGames.length > 0
        ? `This room has several games (${roomGames.join(', ')}). Choose yours in the Game field to connect.`
        : 'The server did not list its games. Type your game in the Game field to connect.',
      'warning'
    );
  }

  /**
   * The game the player picked in the connect form. Used for the Connect
   * packet whenever the loaded rules don't fit the room; if a RoomInfo is
   * waiting on this choice, connects now.
   *
   * @param {string} game
   */
  chooseGame(game) {
    const trimmed = typeof game === 'string' ? game.trim() : '';
    this.chosenGame = trimmed || null;
    if (!this.chosenGame || !this._awaitingGameChoice) return;
    if (!connection.isConnected?.()) return;
    this._awaitingGameChoice = false;
    // Try the room's preset for this game first, as at RoomInfo time.
    this._connectWithoutRules(this.roomInfo || {}, roomGamesOf(this.roomInfo), ++this._roomInfoSeq);
  }

  /** @returns {boolean} Whether a RoomInfo is waiting for chooseGame(). */
  isAwaitingGameChoice() {
    return this._awaitingGameChoice;
  }

  /**
   * A server seed that differs from the loaded rules' is allowed (the rules
   * may still describe it), but the player is told. Rules without a
   * `seed_name` — or with an empty one — are seedless: no warning.
   */
  _warnOnSeedMismatch(serverSeedName) {
    const rulesSeedName = stateManagerProxySingleton?.getStaticData?.()?.seed_name;
    if (!rulesSeedName || !serverSeedName) return;
    if (String(rulesSeedName) === String(serverSeedName)) return;
    const message =
      `Warning: the server's seed (${serverSeedName}) is not the loaded rules' seed (${rulesSeedName}). ` +
      'Connecting anyway; placements and logic may not match the server.';
    log('warn', `[MessageHandler] ${message}`);
    this._printToConsole(message, 'warning');
  }

  /**
   * The one preset made from this room's seed for this slot, or null (none,
   * or several — the console says which).
   *
   * @param {string} seedName - RoomInfo.seed_name
   * @param {string[]} games - Games the slot may be playing
   * @param {string[]|null} roomGames - The room's games when `games` is
   *   narrowed to the player's pick; null when `games` IS the room's games
   */
  async _findPresetForRoom(seedName, games, roomGames = null) {
    const slotName = this.clientSlotName;
    if (!seedName || !slotName) return null;
    const presetFilesData = await this._readPresetFiles();
    if (!presetFilesData) return null;
    const matches = findPresetsForRoom(presetFilesData, {
      seedName,
      slotName,
      games: roomGames || games,
    }).filter((m) => games.length === 0 || games.includes(m.game));
    if (matches.length === 1) return matches[0];
    if (matches.length === 0) {
      this._printToConsole(`No preset matches this room (seed ${seedName}, slot ${slotName}).`, 'info');
    } else {
      this._printToConsole(
        `Several presets match this room (${matches.map((m) => m.gameKey).join(', ')}); load one in the Presets panel, or choose the game.`,
        'warning'
      );
    }
    return null;
  }

  /** preset_files.json, or null when it can't be read. */
  async _readPresetFiles() {
    if (typeof fetch !== 'function') return null;
    try {
      const response = await fetch('./presets/preset_files.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (e) {
      log('warn', `[MessageHandler] Could not read preset_files.json: ${e.message}`);
      return null;
    }
  }

  /**
   * The loaded rules document, when it is `game`'s and a generated world's
   * (localRulesOverlay.isGeneratedWorldDoc): { doc, player, source }, else null.
   */
  _loadedGeneratedWorld(game) {
    const loaded = this._loadedWorld(game);
    return loaded && isGeneratedWorldDoc(loaded.doc, loaded.player) ? loaded : null;
  }

  /** The loaded rules document when it is `game`'s, whoever made it: { doc, player, source }, else null. */
  _loadedWorld(game) {
    const raw = getLastRawJsonData?.();
    const doc = raw?.rawJsonData;
    const player = raw?.selectedPlayerInfo?.playerId;
    if (!doc || player === undefined || player === null) return null;
    if (doc.world?.[String(player)]?.game !== game) return null;
    return { doc, player: String(player), source: raw.source ?? 'loaded rules' };
  }

  /** A preset's rules document, when it is a generated world's; else null. */
  async _fetchGeneratedWorld(preset) {
    try {
      const response = await fetch(preset.path);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const doc = await response.json();
      if (!isGeneratedWorldDoc(doc, preset.playerId)) return null;
      return { doc, player: String(preset.playerId), source: preset.path };
    } catch (e) {
      log('warn', `[MessageHandler] Could not fetch ${preset.path}: ${e.message}`);
      return null;
    }
  }

  /**
   * Connect with a local generated world's rules: after login its locations
   * are scouted, and the server's placements and slot_data are laid over the
   * local document before the ONE load (_completeServerBuild).
   */
  _connectWithOverlay(game, local, { fromLoadedRules = false, presetsAtOtherSeeds = null } = {}) {
    this._setServerBuild({
      game, mode: 'overlay', local, presetsAtOtherSeeds, connected: null, held: [], timer: null,
    });
    if (local) {
      this._printToConsole(
        `Using the local ${game} rules (${local.source}) unless the server sends its own; ` +
          "the server's placements and slot data are applied after login…",
        'info'
      );
    } else if (presetsAtOtherSeeds) {
      this._printToConsole(overlayPresetsElsewhereMessage(game, this.roomInfo?.seed_name, presetsAtOtherSeeds), 'warning');
    } else {
      this._printToConsole(`No ${game} rules are loaded; connecting to see whether the server sends them…`, 'info');
    }
    this._sendConnect(game, { fromLoadedRules });
  }

  /**
   * The loaded rules are `game`'s but did not fit this slot (another
   * player's), and no preset fits either: say that they are not used, and
   * name their seed when it is another (⚖ "seed_name mismatch → warning").
   */
  _warnLoadedRulesNotUsed(game, roomSeedName) {
    if (this.getClientGameName() !== game) return;
    const loadedSeed = stateManagerProxySingleton?.getStaticData?.()?.seed_name;
    const seedPart =
      loadedSeed && roomSeedName && String(loadedSeed) !== String(roomSeedName)
        ? ` are for seed ${loadedSeed}, not this room's seed ${roomSeedName}, and`
        : '';
    const message =
      `Warning: the loaded ${game} rules${seedPart} are not this slot's, so they are not used for it.`;
    log('warn', `[MessageHandler] ${message}`);
    this._printToConsole(message, 'warning');
  }

  /**
   * Logged in, but no rules for the slot's game are at hand (the server sent
   * none and no local document was found): ask for them, and keep holding the
   * Connected and runtime-state packets (no checks are sent) until a document
   * of that game loads. A generated world's document is then overlaid as
   * usual; any other document of the game is used as it is, unless its entrances
   * lead elsewhere than this room's (then it is laid out as the room's, or refused).
   * `refusal`: the wait of a room that can't be played with the rules at hand
   * (_refuseRoomLayout); the sentence is printed and shown instead of the request.
   * (⚖ b1, the maintainer 2026-11-06: this replaced holding Connect itself.)
   */
  _awaitLocalRules(build, refusal = null) {
    this._cancelRulesWait();
    const { game } = build;
    const slotData = build.connected?.slot_data || {};
    const addonCould = slotData[WORLDGEN_RULES_KEY] === undefined && !slotData[WORLDGEN_RULES_OMITTED_KEY];
    build.refusal = refusal;
    this._printToConsole(
      refusal ?? rulesNeededMessage(game, this.roomInfo?.seed_name, build.presetsAtOtherSeeds, { addonCould }),
      refusal ? 'error' : 'warning'
    );
    this.eventBus?.publish('client:rulesNeeded', { game });
    build.waiting = true;
    this._publishSlotRulesPending();
    const unsubscribe = this.eventBus?.subscribe('stateManager:rulesLoaded', () => {
      if (this._serverBuild !== build) {
        this._cancelRulesWait();
        return;
      }
      if (this.getClientGameName() !== game) return;
      this._cancelRulesWait();
      const loaded = this._loadedWorld(game);
      const fits = loaded && fitsRoomLayout(loaded.doc, loaded.player, readRoomLayout(slotData));
      const local = this._loadedGeneratedWorld(game) ?? (fits ? null : loaded);
      build.completing = false;
      if (local) {
        build.local = local;
        this._completeServerBuild();
      } else {
        // A document of the game that is not a generated world's: used as
        // loaded, the player's choice (⚖ "seed_name mismatch → warning, but allow it").
        this._warnOnSeedMismatch(this.roomInfo?.seed_name);
        this._completeServerBuild(null, { useLoaded: true });
      }
    });
    this._rulesWait = { game, unsubscribe };
  }

  _cancelRulesWait() {
    this._rulesWait?.unsubscribe?.();
    this._rulesWait = null;
  }

  /** @returns {string|null} The game a connect is waiting for rules of. */
  getAwaitedRulesGame() {
    return this._rulesWait?.game ?? null;
  }

  /**
   * Loads a preset's rules the way the Presets panel does (files:jsonLoaded),
   * and resolves once the state manager confirms them.
   *
   * @returns {Promise<boolean>} true when stateManager:rulesLoaded arrived
   */
  async _loadPresetRules(preset, { roomSeedName = null } = {}) {
    let jsonData;
    try {
      const response = await fetch(preset.path);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      jsonData = await response.json();
    } catch (e) {
      log('warn', `[MessageHandler] Could not fetch ${preset.path}: ${e.message}`);
      return false;
    }
    this._upstreamGoal = null;
    // Taken before the goal is marked in it: the identity is the world as the preset ships it.
    const identity = isSameSeed(jsonData?.seed_name, roomSeedName) ? worldIdentity(jsonData, preset.playerId) : null;
    const goal = roomSeedName ? this._preparePresetGoal(jsonData, preset.playerId, preset.game, roomSeedName) : null;
    const loaded = await this._loadRulesDocument(jsonData, preset.playerId, preset.path);
    if (loaded && identity) {
      this._recordExactSeedRules(null, preset.playerId, preset.game, `The committed preset ${preset.path}`, identity);
    }
    if (loaded && goal) {
      this._upstreamGoal = { goal, doc: jsonData, slot: String(preset.playerId), seedName: String(roomSeedName) };
      await this._applyServerGoal();
    }
    return loaded;
  }

  /**
   * A committed preset matched to the room by its exact seed (sdc-preset-goal-report): the
   * same goal as an add-on slot's (_prepareUpstreamGoal), derived and marked in `doc` (this
   * fetch's own object) before it loads. Not for a world that reports its own goal
   * (reportsOwnGoal), nor for a document of another seed. Returns the goal or null.
   */
  _preparePresetGoal(doc, player, game, roomSeedName) {
    if (!isSameSeed(doc?.seed_name, roomSeedName)) return null;
    if (reportsOwnGoal(doc, player)) return null;
    return this._deriveAndMarkGoal(doc, player, game ?? doc?.world?.[String(player)]?.game ?? 'this game');
  }

  /**
   * Loads a rules document for one player via files:jsonLoaded and resolves
   * once the state manager confirms it (stateManager:rulesLoaded from that
   * source), or false after PRESET_LOAD_TIMEOUT_MS.
   */
  _loadRulesDocument(jsonData, playerId, sourceName, playerInfo = undefined) {
    if (!this.eventBus) return Promise.resolve(false);
    const preset = { playerId, path: sourceName };
    // The client's own load: not the player loading other rules (_onRulesLoadedForOfflineProgress).
    this._clientRulesSources.add(sourceName);
    return new Promise((resolve) => {
      let unsubscribe = null;
      const timer = setTimeout(() => {
        unsubscribe?.();
        this._clientRulesSources.delete(sourceName);
        resolve(false);
      }, PRESET_LOAD_TIMEOUT_MS);
      unsubscribe = this.eventBus.subscribe('stateManager:rulesLoaded', (event) => {
        if (event?.source && event.source !== preset.path) return;
        clearTimeout(timer);
        unsubscribe?.();
        resolve(true);
      });
      this.eventBus.publish('files:jsonLoaded', {
        jsonData,
        selectedPlayerId: preset.playerId,
        sourceName: preset.path,
        // playerId travels with every playerInfo: the stateManager's re-emit takes it as the
        // selectedPlayerInfo, and a name-only object there lost the slot (slot 2+ broke).
        ...(playerInfo ? { playerInfo: { playerId: String(preset.playerId), ...playerInfo } } : {}),
      });
    });
  }

  _printToConsole(message, type = 'info') {
    this.eventBus?.publish('ui:printToConsole', { message, type });
  }

  _sendConnect(gameName, { fromLoadedRules = false, trying = false } = {}) {
    this._awaitingGameChoice = false;
    // Every connect without a build passes here, its rules already decided (and loaded): a carried 'lookup'
    // state ends (sdc-waiting-screen-3 (d)). A build set before this keeps its own pending state.
    // So does a game only being tried: its rules are found once the server accepts it.
    if (!this._serverBuild && !trying) this._publishSlotRulesPending();
    // The player picking this very game makes a refusal their answer to see.
    this._connectGameFromLoadedRules = fromLoadedRules && gameName !== this.chosenGame;
    // Store the game name for this client
    this.clientGameName = gameName;

    // Already logged in as this game (_tryRoomGames): its held packets go on instead.
    if (this._gameTries?.accepted) {
      const { held } = this._gameTries;
      this._gameTries = null;
      for (const command of held) this.processMessage(command);
      return;
    }

    log('info', `[MessageHandler] Connecting as game: ${gameName}, player: ${this.clientSlotName}`);

    const password = (this.roomInfo?.password && connection.getPassword?.()) || null;
    this._passwordSent = password !== null;
    // Authenticate with the server
    const connectionData = {
      cmd: 'Connect',
      game: gameName,
      name: this.clientSlotName,
      uuid: this._getClientId(),
      tags: ['JSON Web Client'],
      password,
      version: Config.PROTOCOL_VERSION,
      items_handling: 0b111,
    };

    connection.send([connectionData]);
  }

  /**
   * @param {Object} data - The Connected packet
   * @param {Object} [options]
   * @param {boolean} [options.scout=true] - Scout every location afterwards.
   *   False after a build from server data, which already has the scouts;
   *   they are re-announced instead, for the panels of the new rules.
   * @param {Object|null} [options.heldItems] - The item list held with this Connected (_heldItemList). Without one,
   *   the list is the one that arrives in the same server message, if any.
   * @param {Object|null} [options.noticeHold] - This build's hold on the waiting notice (_releaseNotice).
   */
  async _handleConnected(data, { scout = true, heldItems = null, noticeHold = null } = {}) {
    log('info', '[MessageHandler] _handleConnected called with data:', data);
    // Before the first await. The packets of one server message are dispatched in one synchronous loop, so when this
    // function goes on after that await, a ReceivedItems sent with this Connected is already in the record.
    const record = { items: null };
    this._connectRecord = record;

    // Re-arm goal reporting for this connection. If the proof/game is already
    // complete (reconnecting after finishing), the downstream snapshot sync
    // will re-trigger reportGoal() so the slot still registers as goaled.
    this._goalReported = false;
    this._sentLocationIds = new Set();
    this._slotReleased = false;
    this._invalidGameRetried = false;
    this._gameTryDrops = 0;
    this._serverItems.clear();
    this._connectionSeq += 1;
    this._offlineInFlight = new Set();
    this._offlineCountSaid = false;
    this._offlineTries = new Map();
    this._clearHeldGoal();
    this._roomCheckedIds = new Set(data.checked_locations || []);
    this._connectedAddress = connection.serverAddress;

    // Get stateManager
    const stateManager = await this._getStateManager();

    // Store important connection data
    this.clientSlot = data.slot;
    this.clientTeam = data.team;
    this.players = data.players;
    this.slotInfo = data.slot_info || {};
    this.missingLocationIds = data.missing_locations || [];
    this.checkedLocationIds = data.checked_locations || [];
    this._slotLocationIds = slotLocationIdSet(data);

    // Build reverse mapping: location name -> server protocol ID
    this.serverLocationNameToId = new Map();

    // Add missing locations to reverse mapping
    if (data.missing_locations) {
      for (const serverId of data.missing_locations) {
        const locationName = getLocationNameFromServerId(serverId, stateManager);
        if (locationName && locationName !== `Location ${serverId}`) {
          this.serverLocationNameToId.set(locationName, serverId);
        }
      }
    }

    // Add checked locations to reverse mapping
    if (data.checked_locations) {
      for (const serverId of data.checked_locations) {
        const locationName = getLocationNameFromServerId(serverId, stateManager);
        if (locationName && locationName !== `Location ${serverId}`) {
          this.serverLocationNameToId.set(locationName, serverId);
        }
      }
    }

    log('info', `[MessageHandler] Built server location name->ID mapping with ${this.serverLocationNameToId.size} entries`);

    log('info', '[MessageHandler] Connection established:');
    log('info', '  - Client Slot:', this.clientSlot);
    log('info', '  - Client Team:', this.clientTeam);
    log('info', '  - Players:', this.players);
    log('info', '  - Missing Locations:', data.missing_locations?.length || 0);
    log('info', '  - Checked Locations:', data.checked_locations?.length || 0);

    // Check if there are other players already connected on the same team
    // Players with same team but different slot are other clients
    const otherPlayers = data.players.filter(p =>
      p.team === this.clientTeam && p.slot !== this.clientSlot
    );

    if (otherPlayers.length > 0) {
      log('info', `[MessageHandler] Detected ${otherPlayers.length} other player(s) already connected on same team`);

      // Publish event for each other player
      otherPlayers.forEach(player => {
        this.eventBus?.publish('game:playerJoined', {
          player: player,
          totalPlayers: data.players.length,
          alreadyConnected: true
        });
      });
    }

    // Use injected eventBus
    this.eventBus?.publish('game:connected', {
      slot: this.clientSlot,
      team: this.clientTeam,
      players: this.players,
      checkedLocations: data.checked_locations || [],
      missingLocations: data.missing_locations || [],
      slotData: data.slot_data || {},
      slotInfo: data.slot_info || [],
    });
    this._publishRoomSpoilerData(data);

    const serverCheckedLocationNames = [];
    if (data.checked_locations && data.checked_locations.length > 0) {
      for (const id of data.checked_locations) {
        const name = getLocationNameFromServerId(id, stateManager);
        if (name && name !== `Location ${id}`) {
          serverCheckedLocationNames.push(name);
        } else {
          log('warn', 
            `[MessageHandler _handleConnected] Could not map server location ID ${id} (from checked_locations) to a known name.`
          );
        }
      }
    }

    const serverUncheckedLocationNames = [];
    if (data.missing_locations && data.missing_locations.length > 0) {
      for (const id of data.missing_locations) {
        const name = getLocationNameFromServerId(id, stateManager);
        if (name && name !== `Location ${id}`) {
          serverUncheckedLocationNames.push(name);
        } else {
          log('warn', 
            `[MessageHandler _handleConnected] Could not map server location ID ${id} (from missing_locations) to a known name.`
          );
        }
      }
    }

    const itemList = heldItems ?? record.items;
    if (this._connectRecord === record) this._connectRecord = null;
    let itemDetails = null;
    if (itemList) {
      try {
        itemDetails = this._receivedItemDetails(itemList, stateManager);
      } catch (error) {
        // The list is not marked as merged, so _handleReceivedItems applies it in an update of its own.
        log('error', '[MessageHandler _handleConnected] Could not prepare the item list sent with Connected:', error);
      }
    }
    // No `rederiveIdlessLocations`: nothing was collected from the server's state before this call, and the flag
    // would read the checked locations this call replaces.
    stateManager.applyRuntimeStateData({
      serverCheckedLocationNames: serverCheckedLocationNames,
      serverUncheckedLocationNames: serverUncheckedLocationNames,
      // ID-bearing starting items arrive in ReceivedItems (location -2).
      startingItemsFromServer: true,
      ...(itemDetails ? { receivedItemsForProcessing: itemDetails } : {}),
      ...this._offlineForUpdate(),
    });
    const connectState = this._watchConnectState();
    if (itemDetails) this._mergedItems.set(itemList, itemDetails);
    // RE1 (reconnect): the Connected state is now APPLIED (queued to the state manager's worker, which runs its
    // commands in order). `game:connected` above comes BEFORE the reset, so a module that must re-apply something
    // the reset wiped (the Seedling glue's game-state events) listens here instead.
    this.eventBus?.publish('client:connectedStateApplied', { slot: this.clientSlot, team: this.clientTeam });
    this._watchServerGoalStatus(data);

    if (scout) {
      this._scoutAllLocations();
    } else if (this.scoutedLocations.size > 0) {
      this.eventBus?.publish('game:locationsScouted', { locations: this.getScoutedLocations() });
    }
    // Before the replay: a check is held again while the notice is up.
    // No answer in time ends the notice too: the panels show what there is.
    if (noticeHold) {
      await connectState.first;
      this._releaseNotice(noticeHold);
    }
    // The held checks and the offline checks are judged by THIS connect's state. A worker that is slow to apply it
    // must not hold this function up: the rest then runs when the state is there.
    const rest = connectState.settled.then(async (status) => {
      if (status !== 'ready' || this._connectState !== connectState) return;
      await this._replayHeldGameChecks();
      this._startOfflineProgress();
      this._retryHeldGoal();
    });
    if (await connectState.first) await rest;
    else rest.catch((e) => log('error', '[MessageHandler] After a late connect state:', e));
  }

  /**
   * Waits for the state manager to apply this connect's update. The worker answers in order, so its answer to a ping
   * comes after that update's snapshot; a ping that runs into its time limit says nothing and is asked again. Ends as
   * 'closed' with the connection, or 'failed' when the update threw or the worker is gone.
   */
  _watchConnectState() {
    this._endConnectState('closed');
    const state = { status: 'pending' };
    state.settled = new Promise((resolve) => { state.settle = resolve; });
    this._connectState = state;
    const ask = async () => {
      let timer = null;
      try {
        const answer = this.stateManager?.pingWorker?.('client:connectState');
        // Bounded here too: a ping that never settles must not be the last one asked.
        return await Promise.race([
          Promise.resolve(answer).then(() => true),
          new Promise((resolve) => { timer = setTimeout(() => resolve(false), this._offlineStepTimeoutMs); }),
        ]);
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    };
    const answered = () => { if (state.status === 'pending') { state.status = 'ready'; state.settle('ready'); } };
    state.first = ask().then((ok) => {
      if (ok) answered();
      else {
        (async () => {
          while (state.status === 'pending') {
            if (await ask()) answered();
            else await new Promise((resolve) => setTimeout(resolve, 50));
          }
        })();
      }
      return ok || state.status !== 'pending';
    });
    return state;
  }

  _endConnectState(status) {
    const state = this._connectState;
    if (!state || state.status === 'closed' || (status === 'failed' && state.status !== 'pending')) return;
    const waiting = state.status === 'pending';
    state.status = status;
    if (waiting) state.settle(status);
  }

  /** @returns {Promise<'ready'|'failed'|'closed'>} whether the snapshot is (or will not be) this connect's */
  _connectStateSettled() {
    const state = this._connectState;
    if (!state) return Promise.resolve('ready');
    return state.status === 'pending' ? state.settled : Promise.resolve(state.status);
  }

  /** False while this connect's state is on its way, and when its update failed: the snapshot is an older one then. */
  _isConnectStateReady() {
    return !['pending', 'failed'].includes(this._connectState?.status);
  }

  /**
   * For an update that replaces the inventory: the offline checks of this room that the server lacks, and what the
   * player opened. The state manager takes in what is in logic (stateManager/core/keptItems.js). A place where the
   * server is known to hold another player's item is left out: nothing would come back for it.
   */
  _offlineForUpdate() {
    this._keptNames = new Set();
    const record = this._offlineRecordForConnection();
    if (!record) return {};
    const { pending } = classifyRecord(record, {
      roomIds: this.serverLocationNameToId ?? new Map(),
      checkedIds: this._roomCheckedIds,
    });
    const checks = pending.filter((e) => !this._holdsAnotherPlayersItem(e.id)).map((e) => e.name);
    if (checks.length === 0) return {};
    this._keptNames = new Set(checks);
    return { offline: { checks, events: record.opened ?? [] } };
  }

  _holdsAnotherPlayersItem(locationId) {
    const player = this.scoutedLocations.get(locationId)?.player;
    return player !== undefined && player !== null && String(player) !== String(this.clientSlot);
  }

  /** Places the server confirmed: where it holds another player's item, our rules were wrong and the kept item goes. */
  _dropKeptOfOthers(locationIds) {
    if (this._keptNames.size === 0) return;
    const confirmed = new Set(locationIds);
    const gone = [...this._keptNames].filter((name) => {
      const id = this.serverLocationNameToId?.get(name);
      return confirmed.has(id) && this._holdsAnotherPlayersItem(id);
    });
    if (gone.length === 0) return;
    for (const name of gone) this._keptNames.delete(name);
    this.stateManager?.applyRuntimeStateData?.({ resetInventory: false, keptItemsGone: gone });
  }

  /** The item list to apply with a held Connected: the first held ReceivedItems, when it is the full list (index 0). */
  _heldItemList(held) {
    const first = held.find((command) => command.cmd === 'ReceivedItems');
    return first?.index === 0 ? first : null;
  }

  /**
   * End the "rules not loaded yet" notice of a finished build, once the state manager has applied the connect's
   * update (_watchConnectState). A disconnect or a new room ends or replaces the notice at once (_cancelServerBuild,
   * _setServerBuild), which drops the hold.
   */
  _releaseNotice(hold) {
    if (this._noticeHold !== hold) return;
    this._noticeHold = null;
    this._publishSlotRulesPending();
  }

  /**
   * The game checks held while this slot's rules were pending, sent now
   * through the normal path (handleUserLocationCheckForClient: the server's
   * id, or the local ID-less check). Runs after every applied Connected; a
   * check is held again if rules are somehow pending once more.
   */
  async _replayHeldGameChecks() {
    if (this._heldGameChecks.length === 0 || this._serverBuild || this._seedlessVerify) return;
    const slotName = this._connectedSlotName();
    const game = this.clientGameName;
    const misfits = this._heldGameChecks.filter((held) => !heldCheckFitsSlot(held, slotName, game));
    // One warning per reason (a seedless and a seeded check, or checks of two other slots, say so apart).
    const reasons = new Map();
    for (const held of misfits) {
      const why = heldCheckSlotDropReason(held, slotName, game);
      if (!reasons.has(why)) reasons.set(why, new Set());
      reasons.get(why).add(held);
    }
    for (const [why, set] of reasons) this._dropHeldGameChecks(why, (held) => set.has(held));
    if (this._heldGameChecks.length === 0) return;
    const held = this._heldGameChecks;
    this._heldGameChecks = [];
    for (const [atLogin, group] of heldGroups(held)) {
      this._printToConsole(
        `Sending ${group.length} check(s) ${atLogin ? 'made while the client was logging in to this room' : "the game made while this room's rules were loading"}: ` +
          `${group.map((h) => `"${h.eventData.locationName}"`).join(', ')}.`,
        'info'
      );
    }
    for (const { eventData, eventName } of held) {
      await handleUserLocationCheckForClient(eventData, eventName);
    }
  }

  /** The logged-in slot's name: the server's (slot_info) when known, else the name the Connect carried. */
  _connectedSlotName() {
    return this.slotInfo?.[String(this.clientSlot)]?.name ?? this.clientSlotName;
  }

  /** Drop held game checks (those `which` selects), saying so: they were made but are never sent. */
  _dropHeldGameChecks(why, which = () => true) {
    const dropped = this._heldGameChecks.filter(which);
    if (dropped.length === 0) return;
    this._heldGameChecks = this._heldGameChecks.filter((h) => !which(h));
    for (const [atLogin, group] of heldGroups(dropped)) {
      const message =
        `Not sent: ${group.length} check(s) ${atLogin ? 'made while the client was logging in to this room' : "the game made while this room's rules were pending"} ` +
        `(${group.map((h) => `"${h.eventData.locationName}"`).join(', ')}); ${why}.`;
      log('warn', `[MessageHandler] ${message}`);
      this._printToConsole(message, 'warning');
    }
  }

  /** Whether the server has logged this slot in on this socket (a Connected applied, or a build's / verify's in hand). */
  _isLoggedIn() {
    return this.clientSlot !== null && this.clientSlot !== undefined;
  }

  /**
   * What this page knows the server has: the checks it confirmed or this client sent, and whether a goal this client
   * can report is still to be reported. While logged in, of this connection; afterwards, of the last one. In memory
   * only. Before a connect it answers "is there anything new to send?" without a server (finishedGame.js).
   *
   * @returns {{address: string, seedName: string, player: string, names: Set<string>, goalOpen: boolean}|null}
   */
  getKnownToServer() {
    if (!this._isLoggedIn() || !this._connectedAddress) return this._knownToServer;
    const seedName = String(this.roomInfo?.seed_name ?? '');
    const names = new Set();
    for (const [name, id] of this.serverLocationNameToId ?? []) {
      if (this._roomCheckedIds.has(id) || this._sentLocationIds.has(id)) names.add(name);
    }
    const goal = this._upstreamGoal?.goal.location;
    return {
      address: this._connectedAddress,
      seedName,
      player: String(this.clientSlot),
      names,
      goalOpen: goal !== undefined && this._upstreamGoalFor(goal) !== null && !this._goalReported
        && !this._goalReportedRooms.has(`${seedName}|${this.clientSlot}`),
    };
  }

  // ---- Offline progress (offlineProgress.js; ⚖ the maintainer 2026-11-21; sent without asking, 2026-12-16) ----

  /**
   * At RoomInfo, before the connect flow reloads anything: the loaded document's checked
   * ID-bearing locations (and its goal) become a record, merged into a kept one of the same
   * identity. The state manager still holds the offline state here; after Connected it holds
   * only the server's, so a record is never taken anywhere else.
   */
  _captureOfflineProgress() {
    const raw = getLastRawJsonData?.();
    const checked = stateManagerProxySingleton?.getLatestStateSnapshot?.()?.checkedLocations;
    const fresh = captureRecord(raw?.rawJsonData, raw?.selectedPlayerInfo?.playerId, checked, this._offlineGameReported);
    this._offlineGameReported = new Set();
    if (!fresh) return;
    const key = recordKey(fresh);
    this._offlineRecords.set(key, mergeRecord(this._offlineRecords.get(key), fresh));
  }

  /** The record of this connection's room and slot, if any (exact identity: matchesRoom). */
  _offlineRecordForConnection() {
    if (this.clientSlot === null || this.clientSlot === undefined) return null;
    const room = { seedName: this.roomInfo?.seed_name ?? null, slot: this.clientSlot, slotInfo: this.slotInfo };
    for (const record of this._offlineRecords.values()) if (matchesRoom(record, room)) return record;
    return null;
  }

  /**
   * How many checks made offline a pass would send to this room now (in logic, or reported by the game), whether or not
   * the sending has begun. Reads only. For a module that asks whether this room's game has anything checked.
   */
  offlineChecksToSend() {
    const record = this._serverBuild ? null : this._offlineRecordForConnection();
    if (!record) return 0;
    const { pending } = classifyRecord(record, { roomIds: this.serverLocationNameToId ?? new Map(), checkedIds: this._roomCheckedIds });
    const reachability = stateManagerProxySingleton.getLatestStateSnapshot?.()?.locationReachability ?? {};
    return pickPass(pending, { reachability }).length;
  }

  /** This connection's record once its sending has started (_startOfflineProgress): its passes run on item deliveries. */
  _activeOfflineRecord() {
    const record = this._offlineRecordForConnection();
    return record?.started ? record : null;
  }

  /** Sorts a record against this connection, and drops what will never be sent (already on the server, unknown here). */
  _classifyOfflineRecord(record) {
    const goalReportable =
      record.goalLocation !== null &&
      this._upstreamGoalFor(record.goalLocation) !== null &&
      !this._goalReportedRooms.has(`${record.seedName}|${record.slot}`);
    const out = classifyRecord(record, {
      roomIds: this.serverLocationNameToId ?? new Map(),
      checkedIds: this._roomCheckedIds,
      goalReportable,
    });
    if (out.unknown.length > 0) {
      const message =
        `Not sent: ${out.unknown.length} offline check(s) this room has no location for ` +
        `(${out.unknown.map((n) => `"${n}"`).join(', ')}).`;
      log('warn', `[MessageHandler] ${message}`);
      this._printToConsole(message, 'warning');
    }
    const keep = new Set(out.pending.map((e) => e.name));
    record.names = record.names.filter((n) => keep.has(n));
    if (record.names.length === 0) this._offlineRecords.delete(recordKey(record));
    return out;
  }

  /**
   * After every applied Connected (a build's too): the record of this exact room and slot is sent,
   * without asking (⚖ the maintainer 2026-12-16), the goal included. A record whose sending already
   * started on an earlier connection of this page session (a reconnect mid-push) goes on.
   *
   * The pass is queued, not awaited: after a build or a seedless verify, the held ReceivedItems is
   * applied only once _handleConnected ends, and a long push must not keep it waiting.
   */
  _startOfflineProgress() {
    if (this._serverBuild) return;
    const record = this._offlineRecordForConnection();
    if (!record) return;
    const { pending } = this._classifyOfflineRecord(record);
    if (pending.length === 0) return;
    if (record.started) {
      this._printToConsole(`Sending the rest of your offline checks (${pending.length}).`, 'info');
    }
    record.started = true;
    this._queueOfflinePass();
  }

  /**
   * One pass at a time, and at most one waiting: every ReceivedItems and RoomUpdate asks for a pass,
   * and a push of 100 checks brings ~200 of them. Measured live (MW-P3): queued one each, the no-op
   * passes and their worker round trips held the real sends back for minutes. A pass that starts
   * later sees every item that arrived before it, so one waiting pass serves them all.
   */
  _queueOfflinePass() {
    if (this._offlinePassWaiting) return this._offlinePassChain;
    this._offlinePassWaiting = true;
    this._offlinePassChain = this._offlinePassChain
      .then(() => {
        this._offlinePassWaiting = false;
        return this._offlineProgressPass();
      })
      .catch((e) => {
        this._offlinePassWaiting = false;
        log('error', '[MessageHandler] Offline progress pass failed:', e);
      });
    return this._offlinePassChain;
  }

  /**
   * One pass: every pending check that is in logic now (or that the game reported) goes
   * through the ordinary check path, called directly as _replayHeldGameChecks does (the
   * dispatcher would hand it to Loop mode's queue). The gate there still decides; a check
   * that is out of logic is never sent, and stays for the next pass.
   *
   * A pass belongs to the connection it started on. Once that is gone it stops, its check in hand
   * included (`stillWanted`, asked again after the gate): the next connection's own pass sends what is
   * left. Measured before this: the old pass went on over the new connection, so a check went out twice
   * and a check that was in logic was called out of logic.
   */
  async _offlineProgressPass() {
    if (!connection.isConnected() || this._serverBuild) return;
    // Not yet this connect's state: its arrival starts a pass itself (_handleConnected).
    if (!this._isConnectStateReady()) return;
    const record = this._activeOfflineRecord();
    if (!record) return;
    const seq = this._connectionSeq;
    const inFlight = this._offlineInFlight;
    const sentIds = this._sentLocationIds;
    const tries = this._offlineTries;
    const sameConnection = () => seq === this._connectionSeq && connection.isConnected() && this._isLoggedIn();
    const { pending } = this._classifyOfflineRecord(record);
    if (pending.length === 0) {
      this._printToConsole('All your offline checks are on the server.', 'success');
      return;
    }
    let pingTimer = null;
    try {
      // Bounded like a step (see _offlineStepTimeoutMs): a ping that never settles must not hold the passes.
      await Promise.race([
        stateManagerProxySingleton.pingWorker?.('client:offlineProgress'),
        new Promise((resolve) => {
          pingTimer = setTimeout(resolve, this._offlineStepTimeoutMs);
        }),
      ]);
    } catch {
      // keep the last snapshot; the gate asks again per check
    }
    clearTimeout(pingTimer);
    if (!sameConnection()) return; // the next connection's own pass sends what is left
    const reachability = stateManagerProxySingleton.getLatestStateSnapshot?.()?.locationReachability ?? {};
    let batch = pickPass(pending, { reachability, inFlight });
    // The goal waits until the server has the other checks (checksHoldingGoal); their confirmation starts a pass.
    const goalWaits = pending.some((e) => e.goal) && this._checksHoldingGoal(pending).length > 0;
    if (goalWaits) {
      batch = batch.filter((e) => !e.goal);
      this._armGoalTimer();
    }
    let sent = 0;
    const push = async (entry) => {
      inFlight.add(entry.name);
      const tried = tries.get(entry.name) ?? { at: Date.now() };
      tried.refused = false;
      tries.set(entry.name, tried);
      const eventData = { locationName: entry.name, originator: OFFLINE_ORIGINATOR };
      if (entry.reportedByGame) eventData[GAME_REPORTED_FIELD] = true;
      let timer = null;
      const outcome = await Promise.race([
        handleUserLocationCheckForClient(eventData, 'user:locationCheck', { stillWanted: sameConnection }).then(() => 'done'),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve('stuck'), this._offlineStepTimeoutMs);
        }),
      ]);
      clearTimeout(timer);
      if (outcome === 'stuck') {
        log('warn', `[MessageHandler] Offline progress: the check of "${entry.name}" did not finish within ` +
          `${this._offlineStepTimeoutMs} ms; going on, and trying it again on the next pass.`);
      }
      const went = entry.goal ? this._goalStatus(entry.name) === 'checked' : sentIds.has(entry.id);
      if (went) sent += 1;
      else {
        inFlight.delete(entry.name); // refused after all: tried again next pass
        tried.refused = outcome === 'done';
      }
    };
    // One at a time, the goal last (pickPass). Measured live (MW-P3, 83 in logic): sent all at once, 27 of
    // the gate's calls never settled; one at a time with the passes coalesced, all went.
    for (const entry of batch) {
      if (!sameConnection() || this._activeOfflineRecord() !== record) break;
      await push(entry);
    }
    // The goal is ID-less: the server never confirms it, so it leaves the record once it is reported.
    if (this._goalReported && record.goalLocation !== null) {
      record.names = record.names.filter((n) => n !== record.goalLocation);
      if (record.names.length === 0) this._offlineRecords.delete(recordKey(record));
    }
    // A goal that waits for confirmations is not out of logic.
    // Cut off by the connection: what is left was not judged, so nothing is said about its logic.
    const waiting = sameConnection() ? pending.filter((e) => !inFlight.has(e.name) && !(goalWaits && e.goal)).length : 0;
    if (batch.length === 0 && waiting > 0 && !this._offlineCountSaid) {
      // Once per connect: later passes that send nothing stay silent.
      this._offlineCountSaid = true;
      this._printToConsole(
        `None of your ${waiting} offline check(s) is in logic yet; kept, and sent once the items you receive put them in logic (until the page is reloaded).`,
        'info'
      );
    }
    if (sent > 0) {
      this._offlineCountSaid = true;
      this._printToConsole(
        `Sent ${sent} offline check(s).` +
          (waiting > 0
            ? ` Still out of logic: ${waiting}; kept, and sent once the items you receive put them in logic (until the page is reloaded).`
            : ''),
        'info'
      );
    }
  }

  /** A rules load the client did not start is the player's: the records describe state they no longer see. */
  _onRulesLoadedForOfflineProgress(event) {
    const source = event?.source;
    if (source !== undefined && this._clientRulesSources.has(source)) {
      this._clientRulesSources.delete(source);
      return;
    }
    this._offlineGameReported = new Set();
    this._clearHeldGoal();
    if (this._offlineRecords.size === 0) return;
    this._offlineRecords.clear();
    this._printToConsole('Discarded your offline checks: other rules were loaded.', 'info');
  }

  /**
   * The room's spoiler data for our slot (slot_data.spoiler_data, from the
   * Spoiler Export Hook), expanded into a sphere log for sphereState, which
   * uses it only while no file's log is loaded. With spoiler_data_omitted, one
   * console line says why; with neither key, nothing is said.
   */
  _publishRoomSpoilerData(connected) {
    let result;
    try {
      result = readRoomSpoilerData(connected.slot_data, {
        dataPackage: this.dataPackage,
        slotInfo: connected.slot_info,
        slot: connected.slot,
        seedName: this.roomInfo?.seed_name ?? null,
      });
    } catch (e) {
      log('error', '[MessageHandler] Could not read the room\'s spoiler data:', e);
      result = { message: `Not using this room's spoiler data: it could not be read (${e.message}).`, type: 'warning' };
    }
    if (!result) return;
    if (result.message) {
      this._printToConsole(result.message, result.type);
      return;
    }
    this.eventBus?.publish('client:roomSpoilerData', result.log);
  }

  /**
   * Logged in to a slot whose rules are built from server data. The Connected
   * packet and the runtime-state packets after it are held; the slot's
   * locations are scouted, and the LocationInfo answer completes the build
   * (_completeServerBuild): one loadRules, then the held packets.
   */
  _beginServerBuild(data) {
    const build = this._serverBuild;
    build.connected = data;
    this.clientSlot = data.slot;
    this.clientTeam = data.team;
    this.players = data.players || [];
    this.slotInfo = data.slot_info || {};
    this.missingLocationIds = data.missing_locations || [];
    this.checkedLocationIds = data.checked_locations || [];
    this._slotLocationIds = slotLocationIdSet(data);
    // Logged in, but game:connected waits for the rules: the Console's status line says so (sdc-waiting-screen-2 (b)).
    this.eventBus?.publish('client:slotLoggedIn', { slot: this.clientSlot, team: this.clientTeam, game: build.game ?? null });
    let message;
    if (build.mode !== 'overlay') {
      message = `Logged in; building ${build.game} rules from the server's data…`;
    } else if (build.local || data.slot_data?.[WORLDGEN_RULES_KEY] !== undefined) {
      message = `Logged in; applying the server's placements to the ${build.game} rules…`;
    } else {
      message = `Logged in; the server sent no ${build.game} rules, and none for this room are loaded.`;
    }
    this._printToConsole(message, 'info');
    this._requestServerItemGroups(build, data);
    if (this.missingLocationIds.length + this.checkedLocationIds.length === 0) {
      // Nothing to scout: no LocationInfo will come.
      this.scoutedLocations = new Map();
      this._completeServerBuild();
      return;
    }
    this._scoutAllLocations();
    build.timer = setTimeout(() => {
      if (this._serverBuild !== build) return;
      this._completeServerBuild(new Error(`no LocationInfo within ${SCOUT_TIMEOUT_MS / 1000} s`));
    }, SCOUT_TIMEOUT_MS);
  }

  /**
   * Build the rules from slot_data + scouts, load them once, then apply the
   * held Connected and runtime-state packets against them. On failure the
   * client stays connected: the error is printed and the held packets are
   * applied against whatever rules are loaded.
   */
  async _completeServerBuild(failure = null, { useLoaded = false } = {}) {
    const build = this._serverBuild;
    if (!build?.connected || build.completing) return;
    if (!failure && !useLoaded && build.groups?.pending) {
      // The scouts are in; the build goes on when the groups answer (or time out).
      build.groups.readyBesidesGroups = true;
      return;
    }
    build.completing = true;
    clearTimeout(build.timer);
    build.timer = null;
    clearTimeout(build.groups?.timer);
    const data = build.connected;
    let error = failure;
    let loadedDoc = useLoaded ? getLastRawJsonData?.()?.rawJsonData ?? null : null;
    if (!error && !useLoaded) {
      try {
        const rules =
          build.mode === 'overlay' ? this._overlayRulesForSlot(build, data) : this._buildRulesForSlot(build.game, data);
        if (rules === null) {
          // Overlay mode with no document at all: wait, logged in, for the player's (b1).
          this._awaitLocalRules(build);
          return;
        }
        this._applyServerItemGroups(build, data, rules);
        this._upstreamGoal = null;
        const addonGoal = this._prepareUpstreamGoal(build, data, rules);
        const playerName = this.slotInfo?.[String(data.slot)]?.name ?? this.clientSlotName;
        const sourceName = `server:${this.roomInfo?.seed_name ?? 'seedless'}:P${data.slot}`;
        const loaded = await this._loadRulesDocument(rules, data.slot, sourceName, { playerName });
        if (this._serverBuild !== build) return; // a reconnect superseded this build
        if (!loaded) throw new Error(`the rules did not load within ${PRESET_LOAD_TIMEOUT_MS / 1000} s`);
        loadedDoc = rules;
        if (addonGoal) {
          this._upstreamGoal = {
            goal: addonGoal, doc: rules, slot: String(data.slot), seedName: this.roomInfo?.seed_name ?? null,
          };
          await this._applyServerGoal();
        }
        if (build.mode === 'overlay') {
          this._printToConsole(
            `Loaded ${build.overlaySource === 'server' ? 'the server-sent' : 'the local'} ${build.game} rules ` +
              (build.overlaySource === 'server' && build.overlayFrom === UPSTREAM_RULES_ADDON_SOURCE
                ? `(from the host's ${UPSTREAM_RULES_ADDON_NAME}) `
                : '') +
              "with the server's placements " +
              `(${this.getScoutedLocations().length} locations, ${roomSeedPhrase(this.roomInfo?.seed_name, 'room seed')}).`,
            'success'
          );
        } else {
          const summary = describeServerDataRules(build.game, data.slot_data, rules);
          this._printToConsole(`Built ${build.game} rules${summary ? ` ${summary}` : ''} and loaded them.`, 'success');
        }
      } catch (e) {
        if (this._serverBuild !== build) return;
        if (build.mode === 'overlay' && build.overlaySource === 'server' && !build.skipServer) {
          // The server's document did not load (an old shape the stateManager refuses, …): fall back
          // to the local document, or wait for one.
          this._printToConsole(
            `The rules the server sent did not load (${e.message}); ` +
              (build.local ? `using the local ${build.game} rules instead.` : 'waiting for local rules.'),
            'warning'
          );
          build.skipServer = true;
          build.overlaySource = null;
          build.completing = false;
          return this._completeServerBuild();
        }
        error = e;
      }
    }
    if (this._serverBuild !== build) return;
    const layout = build.mode === 'overlay' ? readRoomLayout(data.slot_data) : null;
    if (error && (layout || error instanceof RoomLayoutRefusal)) {
      // Never "staying connected with the rules already loaded": their entrances may lead elsewhere.
      log('error', '[MessageHandler] This room\'s entrances:', error);
      this._awaitLocalRules(build, layout
        ? roomLayoutRefusalMessage(build.game, layout.option, error.message)
        : `This ${build.game} room can't be played with these rules: ${error.message}. Load this room's rules.json (the Files panel).`);
      return;
    }
    if (error) {
      log('error', `[MessageHandler] Building ${build.game} rules from server data failed:`, error);
      this._printToConsole(
        build.mode === 'overlay'
          ? `Could not use the ${build.overlaySource === 'server' ? 'server-sent' : 'local'} ${build.game} rules ` +
              `for this room (${error.message}). ` +
              'Staying connected with the rules already loaded.'
          : `Could not build ${build.game} rules from the server's data (${error.message}). ` +
              'Staying connected with the rules already loaded.',
        'error'
      );
    }
    // The build is over, but its notice stays until the connect's update is applied (_releaseNotice).
    const noticeHold = {};
    this._serverBuild = null;
    this._noticeHold = noticeHold;
    // A seedless room's rules loaded: recorded, so a reconnect to the same room keeps them (sdc-seedless-reconnect).
    try {
      this._seedlessRoom = error ? null : this._recordSeedlessRoom(build, data, loadedDoc);
      if (this.dataPackage) initializeMappingsFromDataPackage(this.dataPackage, build.game);
      await this._handleConnected(data, { scout: false, heldItems: this._heldItemList(build.held), noticeHold });
    } finally {
      this._releaseNotice(noticeHold); // a throw on the way must not leave the notice up
    }
    for (const command of build.held) this.processMessage(command);
  }

  /** The record of a seedless room whose rules just loaded (seedlessRoom.js), or null for a seeded room. */
  _recordSeedlessRoom(build, connected, doc) {
    if (hasSeed(this.roomInfo?.seed_name) || !doc) return null;
    return {
      serverAddress: connection.serverAddress ?? null,
      slotName: this.clientSlotName ?? null,
      game: build.game,
      checksum: roomChecksum(this.roomInfo, build.game),
      ...connectedSignals(connected),
      placements: placementsDigest(this.getScoutedLocations()),
      mode: build.mode === 'overlay' ? 'overlay' : 'builder',
      local: build.local ?? null,
      doc,
    };
  }

  /**
   * A RoomInfo of the recorded seedless room (the same address, slot name and game, the same checksum, its rules
   * still loaded): log in with the loaded rules and check the room at Connected / LocationInfo instead of
   * rebuilding. No waiting state is set; an in-flight walk, bot leg or loops action keeps going.
   * @returns {boolean} Whether this RoomInfo is being verified (else today's path, and the record is dropped).
   */
  _startSeedlessVerify(roomInfo) {
    const record = this._seedlessRoom;
    if (!record) return false;
    const why = roomInfoMismatch(record, {
      roomInfo,
      serverAddress: connection.serverAddress ?? null,
      slotName: this.clientSlotName,
      chosenGame: this.chosenGame,
      loadedDoc: getLastRawJsonData?.()?.rawJsonData ?? null,
    });
    if (why) {
      log('info', `[MessageHandler] Not the recorded seedless room (${why}); connecting as for a new room.`);
      this._seedlessRoom = null;
      return false;
    }
    this._seedlessVerify = { record, connected: null, held: [], timer: null };
    this._printToConsole(`Reconnecting to this server's ${record.game} room with the rules already loaded…`, 'info');
    this._sendConnect(record.game, { fromLoadedRules: true });
    return true;
  }

  /** Logged in to the recorded seedless room: hold the Connected, compare it, then scout (or rebuild). */
  _beginSeedlessVerify(data) {
    const verify = this._seedlessVerify;
    verify.connected = data;
    this.clientSlot = data.slot;
    this.clientTeam = data.team;
    this.players = data.players || [];
    this.slotInfo = data.slot_info || {};
    this.missingLocationIds = data.missing_locations || [];
    this.checkedLocationIds = data.checked_locations || [];
    this._slotLocationIds = slotLocationIdSet(data);
    const changed = connectedMismatch(verify.record, data);
    if (changed) {
      this._seedlessVerifyFailed(changed);
      return;
    }
    if (this.missingLocationIds.length + this.checkedLocationIds.length === 0) {
      this.scoutedLocations = new Map();
      this._finishSeedlessVerify();
      return;
    }
    this._scoutAllLocations();
    verify.timer = setTimeout(() => {
      if (this._seedlessVerify !== verify) return;
      this._seedlessVerifyFailed(`no LocationInfo within ${SCOUT_TIMEOUT_MS / 1000} s`);
    }, SCOUT_TIMEOUT_MS);
  }

  /** The scouts are in: the same placements → apply the held packets to the loaded rules; else rebuild. */
  async _finishSeedlessVerify() {
    const verify = this._seedlessVerify;
    if (!verify?.connected) return;
    if (placementsDigest(this.getScoutedLocations()) !== verify.record.placements) {
      this._seedlessVerifyFailed('the item placements differ');
      return;
    }
    clearTimeout(verify.timer);
    this._seedlessVerify = null;
    this._printToConsole(`The same ${verify.record.game} room as before; the loaded rules are kept.`, 'info');
    await this._handleConnected(verify.connected, { scout: false, heldItems: this._heldItemList(verify.held) });
    for (const command of verify.held) this.processMessage(command);
  }

  /** The recorded room changed: the build today's path makes (overlay or builder), with the Connected in hand. */
  _seedlessVerifyFailed(why) {
    const verify = this._seedlessVerify;
    clearTimeout(verify.timer);
    this._seedlessVerify = null;
    this._seedlessRoom = null;
    const { record } = verify;
    this._printToConsole(`This server's room changed since the rules loaded (${why}); loading its ${record.game} rules again…`, 'info');
    const build =
      record.mode === 'overlay'
        ? { game: record.game, mode: 'overlay', local: record.local, presetsAtOtherSeeds: null, connected: null, held: [], timer: null }
        : { game: record.game, connected: null, held: [], timer: null };
    this._setServerBuild(build);
    build.held.push(...verify.held);
    this._beginServerBuild(verify.connected);
  }

  _cancelSeedlessVerify() {
    if (!this._seedlessVerify) return;
    clearTimeout(this._seedlessVerify.timer);
    this._seedlessVerify = null;
  }

  /** The rules.json for our slot, from its slot_data, the scouts and the DataPackage. */
  _buildRulesForSlot(game, connected) {
    const tables = this.dataPackage?.games?.[game];
    if (!tables) throw new Error(`the server's DataPackage has no ${game}`);
    const names = {};
    for (const [slot, info] of Object.entries(connected.slot_info || {})) {
      if (info?.name) names[slot] = info.name;
    }
    return buildRulesFromServerData(game, connected.slot_data, this.getScoutedLocations(), {
      slot: connected.slot,
      names,
      seedName: this.roomInfo?.seed_name ?? null,
      itemNameToId: tables.item_name_to_id || {},
      locationNameToId: tables.location_name_to_id || {},
      archipelagoVersion: versionString(this.roomInfo?.version),
    });
  }

  /** What checkLocalWorld checks a document against: the slot's game, locations and the DataPackage's ids; null with no tables. */
  _roomForWorldCheck(game, connected) {
    const tables = this.dataPackage?.games?.[game];
    if (!tables) return null;
    return {
      slotGame: connected.slot_info?.[String(connected.slot)]?.game ?? game,
      locationIds: [...(connected.missing_locations || []), ...(connected.checked_locations || [])],
      itemNameToId: tables.item_name_to_id || {},
      locationNameToId: tables.location_name_to_id || {},
    };
  }

  /**
   * The rules this RoomInfo connected with were matched to the room by its exact seed (a committed preset, or
   * rules already loaded). Kept until Connected, where _roomRulesReplaceExactSeed compares them with the room's.
   */
  _recordExactSeedRules(doc, player, game, label, identity = null) {
    this._exactSeedRules = {
      identity: identity ?? worldIdentity(doc, player),
      game,
      label,
      seedName: this.roomInfo?.seed_name ?? null,
    };
  }

  /**
   * ⚖ the maintainer, 2026-12-08: "the room data should take precedence over the preset, if the room has the rules"
   * (supersedes 2026-11-06 (c) "exact preset first"). At Connected, when the rules connected with were matched
   * to the room by its exact seed and the room sends its own world (slot_data.worldgen_rules, readable and
   * passing the ID check) that is NOT the same world (roomRulesIdentity.js), one console warning names the
   * stale rules and the room's document is loaded instead: an overlay build from this Connected, as any room
   * without a preset (the Connected and the runtime packets held until it loads). The same world, no
   * worldgen_rules, worldgen_rules_omitted, or a document that is refused: false, and today's path goes on.
   *
   * @returns {boolean} whether the room's document replaces them (the build has begun)
   */
  _roomRulesReplaceExactSeed(connected) {
    const exact = this._exactSeedRules;
    this._exactSeedRules = null;
    if (!exact || !isSameSeed(exact.seedName, this.roomInfo?.seed_name)) return false;
    const sent = connected?.slot_data?.[WORLDGEN_RULES_KEY];
    if (sent === undefined) return false;
    const server = readWorldgenRules(sent);
    if (server.refusal) {
      log('info', `[MessageHandler] Keeping the exact-seed rules: the server's are refused (${server.refusal}).`);
      return false;
    }
    const game = connected.slot_info?.[String(connected.slot)]?.game ?? exact.game;
    const room = this._roomForWorldCheck(game, connected);
    if (!room) {
      log('info', `[MessageHandler] Keeping the exact-seed rules: the DataPackage has no ${game} to check the server's by.`);
      return false;
    }
    const check = checkLocalWorld(server.doc, server.player, room);
    if (!check.ok) {
      log('info', `[MessageHandler] Keeping the exact-seed rules: the server's don't match this room (${check.problems.join('; ')}).`);
      return false;
    }
    const why = worldIdentityDifference(exact.identity, worldIdentity(server.doc, server.player));
    if (!why) return false;
    this._printToConsole(`${exact.label} is not this room's world (${why}); using the rules the server sent.`, 'warning');
    this._setServerBuild({
      game, mode: 'overlay', local: null, presetsAtOtherSeeds: null, connected: null, held: [], timer: null,
    });
    this._beginServerBuild(connected);
    return true;
  }

  /**
   * ⛓ rules-er-layout-to-client: the room's entrances are shuffled and the loaded rules' don't lead where the room's
   * do (or the other way round): those rules are not kept. An overlay build begins from this Connected: the room's own
   * document, else the loaded one laid out as the room's, else a refusal by name.
   *
   * @returns {boolean} whether the build has begun
   */
  _roomLayoutReplacesLoaded(connected) {
    const game = connected.slot_info?.[String(connected.slot)]?.game ?? this.clientGameName;
    const local = this._loadedWorld(game);
    const layout = readRoomLayout(connected.slot_data);
    if (local ? fitsRoomLayout(local.doc, local.player, layout) : !layout) return false;
    this._exactSeedRules = null;
    const things = shuffledThings(layout?.option ?? shuffledByOption(local?.doc, local?.player));
    this._printToConsole(`The ${things} of the loaded ${game} rules don't lead where this room's do, so those rules are not used as they are.`, 'warning');
    this._setServerBuild({ game, mode: 'overlay', local, presetsAtOtherSeeds: null, connected: null, held: [], timer: null });
    this._beginServerBuild(connected);
    return true;
  }

  /** A local document for a room: laid out as the room's entrances are, or refused (RoomLayoutRefusal). */
  _localForRoomLayout({ doc, player }, layout) {
    if (fitsRoomLayout(doc, player, layout)) return doc;
    if (!layout) throw new RoomLayoutRefusal(otherLayoutMessage(shuffledByOption(doc, player)));
    try {
      const laidOut = layOutEntrances(doc, player, layout);
      const options = laidOut.world?.[player]?.options;
      if (options && layout.option in options) options[layout.option] = true;
      return laidOut;
    } catch (e) {
      throw new RoomLayoutRefusal(`the local ${doc.game_name} rules can't be changed to match (${e.message})`);
    }
  }

  /**
   * The room's rules for an overlay build: the document the server sent
   * (slot_data.worldgen_rules), else the local generated world's, each
   * checked against the room first; the server's placements and slot_data are
   * then laid over it. null when there is no document at all (the caller
   * waits for one). A local document that fails the check throws, naming what
   * differs. (⚖ order, the maintainer 2026-11-06: server doc → local doc → wait. An
   * exact-seed preset or loaded document reaches here only when the room's own
   * world differs from it: _roomRulesReplaceExactSeed, ⚖ the maintainer 2026-12-08.)
   */
  _overlayRulesForSlot(build, connected) {
    const room = this._roomForWorldCheck(build.game, connected);
    if (!room) throw new Error(`the server's DataPackage has no ${build.game}`);
    const slotData = connected.slot_data || {};
    const layout = readRoomLayout(slotData);
    if (layout?.refusal) throw new RoomLayoutRefusal(layout.refusal);
    let chosen = null;
    if (slotData[WORLDGEN_RULES_KEY] !== undefined && !build.skipServer) {
      const server = readWorldgenRules(slotData[WORLDGEN_RULES_KEY]);
      if (server.refusal) {
        this._printToConsole(`Not using the rules the server sent: ${server.refusal}.`, 'warning');
      } else {
        const check = checkLocalWorld(server.doc, server.player, room);
        if (check.ok && layout && !fitsRoomLayout(server.doc, server.player, layout)) {
          check.ok = false;
          check.problems.push(`their ${shuffledThings(layout.option)} don't lead where the room says`);
        }
        if (check.ok) {
          chosen = { doc: server.doc, player: server.player, source: 'server', from: server.source };
        } else {
          // The ID check is a safety net: a package's own document matches by construction.
          this._printToConsole(
            `Not using the rules the server sent: they don't match this room (${check.problems.join('; ')}).`,
            'warning'
          );
        }
      }
    } else if (slotData[WORLDGEN_RULES_OMITTED_KEY]) {
      this._printToConsole(omittedRulesMessage(slotData[WORLDGEN_RULES_OMITTED_KEY]) + (layout
        ? ` It did send where the ${shuffledThings(layout.option)} lead, so any ${build.game} rules.json can be used here.` : ''), 'info');
    }
    if (!chosen && build.local) {
      const { doc, player } = build.local;
      const check = checkLocalWorld(doc, player, room);
      if (!check.ok) throw new Error(`the file doesn't match this room: ${check.problems.join('; ')}`);
      chosen = { doc: this._localForRoomLayout({ doc, player }, layout), player, source: 'local' };
    }
    if (!chosen) return null;
    build.overlaySource = chosen.source;
    build.overlayFrom = chosen.from ?? null;
    if (chosen.source === 'server' && build.local) {
      log('info', `[MessageHandler] Using the server-sent ${build.game} rules over ${build.local.source}`);
    }
    const names = {};
    for (const [slot, info] of Object.entries(connected.slot_info || {})) {
      if (info?.name) names[slot] = info.name;
    }
    return overlayServerData(chosen.doc, chosen.player, {
      slot: connected.slot,
      names,
      seedName: this.roomInfo?.seed_name ?? null,
      slotData,
      scouts: this.getScoutedLocations(),
    });
  }

  /**
   * Ask the server for the slot's game's item groups (data storage
   * `_read_item_name_groups_<game>`), to arrive with the scouts before the one
   * loadRules. The build does not wait past GROUPS_TIMEOUT_MS: an old server, or
   * one that never answers, leaves the rules' own groups (one console line).
   */
  _requestServerItemGroups(build, connected) {
    const game = connected.slot_info?.[String(connected.slot)]?.game ?? build.game;
    const key = itemNameGroupsKey(game);
    build.groups = { key, game, pending: true, value: null, readyBesidesGroups: false, timer: null };
    try {
      connection.send([{ cmd: 'Get', keys: [key] }]);
    } catch (e) {
      log('warn', `[MessageHandler] Could not ask for ${key}: ${e.message}`);
      this._settleServerItemGroups(build, null, `asking for them failed (${e.message})`);
      return;
    }
    build.groups.timer = setTimeout(() => {
      if (this._serverBuild !== build) return;
      this._settleServerItemGroups(build, null, `no answer within ${GROUPS_TIMEOUT_MS / 1000} s`);
    }, GROUPS_TIMEOUT_MS);
  }

  /** A Retrieved packet: the answer to _requestServerItemGroups, when it names our key. */
  _handleRetrieved(data) {
    if (this._goalProbe && data?.goal_wait === this._goalProbe.id) {
      for (const t of this._goalProbe.tries) t.answered = true;
      this._goalProbe = null;
    }
    const status = this._serverGoalStatus;
    if (status && Object.prototype.hasOwnProperty.call(data?.keys || {}, status.key)) {
      this._onServerClientStatus(status, data.keys[status.key]);
    }
    const groups = this._serverBuild?.groups;
    if (!groups?.pending || !Object.prototype.hasOwnProperty.call(data?.keys || {}, groups.key)) return;
    const raw = data.keys[groups.key];
    const value = readServerItemGroups(raw);
    let why = null;
    if (!value) why = raw === null || raw === undefined ? 'the server has no such key' : 'the answer was not a group table';
    this._settleServerItemGroups(this._serverBuild, value, why);
  }

  _settleServerItemGroups(build, value, why = null) {
    const groups = build?.groups;
    if (!groups?.pending) return;
    groups.pending = false;
    clearTimeout(groups.timer);
    groups.timer = null;
    groups.value = value;
    if (!value) {
      const message = `The server did not send ${groups.game}'s item groups (${why}); using the rules' own.`;
      log('warn', `[MessageHandler] ${message}`);
      this._printToConsole(message, 'info');
    }
    if (groups.readyBesidesGroups && this._serverBuild === build) this._completeServerBuild();
  }

  /**
   * The server's item groups into the rules about to load (in place): the
   * server is the record when it answered. A disagreement with the file's (or
   * the builder's) groups is one console line.
   */
  _applyServerItemGroups(build, connected, rules) {
    const groups = build.groups;
    if (!groups?.value) return;
    const ownItemNames = Object.keys(this.dataPackage?.games?.[groups.game]?.item_name_to_id || {});
    const { differences } = applyServerItemGroups(rules, connected.slot, groups.value, {
      ownItemNames: ownItemNames.length > 0 ? ownItemNames : undefined,
    });
    if (differences.length === 0) {
      log('info', `[MessageHandler] The server's ${groups.game} item groups match the rules' (${groups.value.size}).`);
      return;
    }
    const message =
      `The server's ${groups.game} item groups differ from the rules' (${differences.join('; ')}); ` +
      "using the server's.";
    log('warn', `[MessageHandler] ${message}`);
    this._printToConsole(message, 'warning');
  }

  /**
   * End the build in progress. `carry`: a lookup for this slot's rules follows at once (a socket opening, a
   * RoomInfo, the InvalidGame retry), so a pending state is not cleared but becomes 'lookup' ("the client is
   * looking for them") until the lookup ends: a new build replaces it, and _sendConnect, the game choice,
   * a disconnect or a failed lookup clear it (sdc-waiting-screen-3 (d)). Without `carry` (a disconnect) the
   * state is cleared, a carried one included.
   */
  _cancelServerBuild({ carry = false } = {}) {
    const build = this._serverBuild;
    this._noticeHold = null;
    if (build) {
      clearTimeout(build.timer);
      clearTimeout(build.groups?.timer);
      this._serverBuild = null;
    }
    if (carry && getSlotRulesPending()) {
      setSlotRulesPending({ game: null, kind: 'lookup' });
      this.eventBus?.publish('client:slotRulesPending', { ...getSlotRulesPending() });
    } else {
      this._publishSlotRulesPending();
    }
  }

  /**
   * Every change of `_serverBuild` goes through here, so the panels' waiting state follows it
   * (commonUI/rulesPendingNotice.js, sdc-waiting-screen): set while this slot's rules are pending, cleared with it.
   */
  _setServerBuild(build) {
    this._serverBuild = build;
    this._noticeHold = null;
    this._publishSlotRulesPending();
  }

  /** Publish the pending state (builder / overlay / wait), or its clear when it was set. */
  _publishSlotRulesPending() {
    const build = this._serverBuild;
    if (build) {
      const kind = build.waiting ? (build.refusal ? 'refused' : 'wait') : build.mode === 'overlay' ? 'overlay' : 'builder';
      setSlotRulesPending({ game: build.game ?? null, kind, why: build.refusal });
      this.eventBus?.publish('client:slotRulesPending', { ...getSlotRulesPending() });
    } else if (getSlotRulesPending()) {
      setSlotRulesPending(null);
      this.eventBus?.publish('client:slotRulesPendingCleared', {});
    }
  }

  _resetScouts() {
    this.slotInfo = {};
    this.scoutedLocations = new Map();
  }

  /**
   * Ask the server what is in every one of our locations, checked or not.
   * create_as_hint 0 scouts silently: no hints are created or announced.
   * The answer arrives as one LocationInfo packet.
   */
  _scoutAllLocations() {
    this.scoutedLocations = new Map();
    const ids = [...new Set([...this.missingLocationIds, ...this.checkedLocationIds])].sort((a, b) => a - b);
    if (ids.length === 0) return;
    log('info', `[MessageHandler] Scouting ${ids.length} locations`);
    connection.send([{ cmd: 'LocationScouts', locations: ids, create_as_hint: 0 }]);
  }

  /**
   * Record the scouted contents of our locations. Each NetworkItem names the
   * item ID, our location ID, the slot that receives the item and its flags.
   * The item ID belongs to the RECEIVING slot's game, so it is named from that
   * game's DataPackage, not ours.
   */
  _handleLocationInfo(data) {
    const networkItems = Array.isArray(data.locations) ? data.locations : [];
    const ownGame = this.slotInfo?.[String(this.clientSlot)]?.game ?? this.clientGameName;
    const scouted = [];
    for (const networkItem of networkItems) {
      const receiver = this.slotInfo?.[String(networkItem.player)];
      const flags = networkItem.flags ?? 0;
      const entry = {
        locationId: networkItem.location,
        locationName:
          getLocationNameForGame(ownGame, networkItem.location) ??
          getLocationNameFromServerId(networkItem.location, this.stateManager),
        itemId: networkItem.item,
        itemName: getItemNameForGame(receiver?.game, networkItem.item),
        player: networkItem.player,
        playerName: receiver?.name ?? null,
        game: receiver?.game ?? null,
        flags,
        progression: (flags & 0b001) !== 0,
        useful: (flags & 0b010) !== 0,
        trap: (flags & 0b100) !== 0,
      };
      if (entry.itemName === null) {
        log('warn', `[MessageHandler] Scouted item ${networkItem.item} for slot ${networkItem.player} has no name in the DataPackage`);
      }
      this.scoutedLocations.set(entry.locationId, entry);
      scouted.push(entry);
    }
    log('info', `[MessageHandler] Scouted ${scouted.length} locations`);
    this.eventBus?.publish('game:locationsScouted', { locations: scouted });
    if (this._serverBuild?.connected) this._completeServerBuild();
    else if (this._seedlessVerify?.connected) this._finishSeedlessVerify();
  }

  /** Every scouted entry received on this connection (empty before LocationInfo arrives). */
  getScoutedLocations() {
    return [...this.scoutedLocations.values()];
  }

  _handleConnectionRefused(data) {
    if (this._gameTries) {
      data = this._refusalWhileTrying(data);
      if (!data) return;
    }
    // A refused reconnect to a recorded seedless room: it is not that room any more.
    if (this._seedlessVerify) {
      this._cancelSeedlessVerify();
      this._seedlessRoom = null;
    }
    // The handshake failed: nothing is connected, so drop the half-built
    // session state before anyone reads it back as an established connection.
    this.clientSlot = null;
    this.clientTeam = null;
    this.players = [];

    if (this._retryAfterInvalidGame(data)) return;
    this._invalidGameRetried = false;

    const errors = data.errors || [];
    if (errors.includes('InvalidPassword')) {
      // The server does not say whether the password was wrong or missing; only this client knows if it sent one.
      this._askForPassword(data, this._passwordSent ? PASSWORD_WRONG_TEXT : PASSWORD_NEEDED_TEXT);
      return;
    }
    this._setPasswordRequest(null);
    this._publishRefusal(data, `Connection refused: ${errors.join(', ') || 'unknown reason'}`);
  }

  /** The room waits for the player to type its password; `message` says why. This attempt is over. */
  _askForPassword(data, message) {
    this._setPasswordRequest({
      serverAddress: connection.serverAddress ?? null, message, slotRefused: data.errors.includes('InvalidSlot'),
    });
    this._publishRefusal(data, message);
  }

  _setPasswordRequest(request) {
    if (!request && !this._passwordRequest) return;
    this._passwordRequest = request;
    this.eventBus?.publish('client:passwordRequest', { request });
  }

  /** @returns {{serverAddress: string|null, message: string, slotRefused: boolean}|null} The room waiting for a password. */
  getPasswordRequest() {
    return this._passwordRequest;
  }

  /** The login failed for good: the connection ends (apClient), and the status line and the console say why. */
  _publishRefusal(data, message) {
    // A build for this login will not finish: its "rules not loaded yet" notice ends with it.
    this._cancelServerBuild();
    // Use injected eventBus
    this.eventBus?.publish('network:connectionRefused', { ...data, message });
    log('error', '[MessageHandler]', message);
    // Publish event instead of directly printing
    this.eventBus?.publish('ui:printToConsole', {
      message: message,
      type: 'error',
    });
  }

  /**
   * The server refused the loaded rules' game for this slot: those rules are
   * another slot's, even though nothing before Connect could tell (a boot
   * preset's player is called Player1, and so is a slot of every other room).
   * Take the no-usable-rules path on the same socket, which a refusal leaves
   * open as long as network:connectionRefused isn't published. Once per
   * attempt, and never for a game the player picked.
   *
   * @returns {boolean} Whether the refusal was taken over by a retry.
   */
  _retryAfterInvalidGame(data) {
    const errors = data.errors || [];
    if (errors.length !== 1 || errors[0] !== 'InvalidGame') return false;
    if (!this._connectGameFromLoadedRules || this._invalidGameRetried) return false;
    if (!connection.isConnected?.()) return false;
    this._invalidGameRetried = true;
    this._connectGameFromLoadedRules = false;
    this._refusedGames.add(this.clientGameName);
    this._cancelServerBuild({ carry: true });
    this._printToConsole(
      `The server says ${this.clientSlotName} does not play ${this.clientGameName}, so the loaded rules are another slot's; looking for this slot's rules…`,
      'info'
    );
    const seq = ++this._roomInfoSeq;
    this._settleLookupOnFailure(
      this._connectWithoutRules(this.roomInfo || {}, roomGamesOf(this.roomInfo), seq), seq
    )?.catch?.((e) => log('error', "[MessageHandler] Looking for this slot's rules failed:", e));
    return true;
  }

  /**
   * The item details the state manager takes ({ itemName, locationNameToMark, senderSlot }), one per item of a
   * ReceivedItems packet whose name is known.
   */
  _receivedItemDetails(data, stateManager) {
    const details = [];
    // Process each item from the server to collect details
    for (const item of data.items) {
      let itemName = 'unknown'; // Default for logging in case of issues
      try {
        itemName = getItemNameFromServerId(item.item, stateManager);
        if (!itemName) {
          log('warn',
            `[MessageHandler _handleReceivedItems] Could not find matching item name for server ID: ${item.item}`
          );
          continue; // Skip this item if name not found
        }

        const locationNameToMark =
          item.location !== null && typeof item.location !== 'undefined'
            ? getLocationNameFromServerId(item.location, stateManager)
            : null;

        if (
          item.location !== null &&
          typeof item.location !== 'undefined' &&
          !locationNameToMark
        ) {
          this._logDebug(
            `[MessageHandler _handleReceivedItems] Could not map server location ID ${item.location} to a name for item ${itemName}. Item will be added without marking this specific location.`
          );
        }

        details.push({
          itemName,
          locationNameToMark,
          senderSlot: item.player ?? null,
          // Found by this slot, at a real place: -1, -2 and 0 are !getitem, /send and the starting items.
          fromOwnLocation: Number(item.location) > 0 && item.player !== undefined && String(item.player) === String(this.clientSlot),
        });
        this._logDebug(
          `[MessageHandler _handleReceivedItems] Collected for batch: Item ${itemName}, Location to mark: ${
            locationNameToMark || 'None'
          }`
        );
      } catch (error) {
        // Catch errors from processing a single item (e.g., getting itemName or locationName)
        log('error',
          `[MessageHandler _handleReceivedItems] Error preparing item ID ${item.item} (current item name context: ${itemName}):`,
          error
        );
      }
    }
    return details;
  }

  /**
   * Process received items from server
   * @param {Object} data - The ReceivedItems packet from server
   */
  async _handleReceivedItems(data) {
    // The full list sent with a Connected: for that Connected's own state update (_handleConnected). Before the first
    // await, which would let _handleConnected go on without it.
    if (data.index === 0 && this._connectRecord && !this._connectRecord.items) this._connectRecord.items = data;
    // Get stateManager
    const stateManager = await this._getStateManager();
    if (!stateManager) {
      log('error',
        '[MessageHandler _handleReceivedItems] Failed to process received items: stateManager not available'
      );
      return;
    }

    this._logDebug(
      `[MessageHandler _handleReceivedItems] Processing ${data.items.length} items from server (index: ${data.index})`
    );

    // Its items are in the state manager already: they went in with the Connected.
    const merged = this._mergedItems.get(data) ?? null;
    const processedItemDetails = merged ? [...merged] : []; // { itemName, locationNameToMark, senderSlot }

    try {
      if (!merged) processedItemDetails.push(...this._receivedItemDetails(data, stateManager));

      // ReceivedItems is the authoritative message for item additions.
      // index 0 is a resync from the start (Connect, /sync): it REPLACES the
      // inventory. The reset keeps the checked locations, re-adds the ID-less
      // starting items from the loaded rules and re-derives the events.
      if (merged) {
        this._logDebug('[MessageHandler _handleReceivedItems] Items applied with the Connected; no second update.');
      } else if (data.index === 0) {
        this._logDebug(
          `[MessageHandler _handleReceivedItems] Full inventory sync (index=0): replacing the inventory with ${processedItemDetails.length} items.`
        );
        stateManager.applyRuntimeStateData({
          resetInventory: true,
          startingItemsFromServer: true,
          rederiveIdlessLocations: true,
          receivedItemsForProcessing: processedItemDetails,
          ...this._offlineForUpdate(),
        });
      } else if (processedItemDetails.length > 0 && this._keptNames.size > 0) {
        // Some items may be held already (kept): the state manager compares them with these by their place.
        stateManager.applyRuntimeStateData({ resetInventory: false, receivedItemsForProcessing: processedItemDetails });
      } else if (processedItemDetails.length > 0) {
        this._logDebug(
          `[MessageHandler _handleReceivedItems] Incremental items (index=${data.index}): Adding ${processedItemDetails.length} items to inventory.`
        );
        await stateManager.beginBatchUpdate(true); // deferRegionComputation = true

        // Add all items to inventory
        for (const itemDetail of processedItemDetails) {
          if (itemDetail && itemDetail.itemName) {
            await stateManager.addItemToInventory(itemDetail.itemName, 1);
            this._logDebug(
              `[MessageHandler _handleReceivedItems] Added item: ${itemDetail.itemName}`
            );
          }
        }
        // Commit updates (this will trigger computations and snapshot in StateManager if changes occurred)
        await stateManager.commitBatchUpdate();
      }
    } catch (batchError) {
      // Catch errors related to beginBatchUpdate, commitBatchUpdate, or the applyRuntimeStateData call itself
      log('error',
        '[MessageHandler _handleReceivedItems] Error during batch processing of received items:',
        batchError
      );
    }

    // A merged list adds to the counts _handleConnected cleared: an item that came in while a held list waited stays.
    applyReceivedItems(this._serverItems, merged ? null : data.index, processedItemDetails.map((d) => d.itemName));
    this._reportGoalIfMet();
    this._retryHeldGoal();
    // Items can put kept offline checks in logic (our own come back from the push): another pass.
    if (this._activeOfflineRecord()) this._queueOfflinePass();

    // Publish notification
    this.eventBus?.publish('game:itemsReceived', {
      index: data.index, // Original index from server packet
      count: data.items.length, // Original count from server packet
      processedCount: processedItemDetails.length, // Actual count of items prepared for StateManager
      // Additive (P7a): what arrived and who sent it — the slot that found it and that slot's name in
      // this room (null when the room did not say). The substrate status strip logs "Received X from <player>".
      items: processedItemDetails.map((d) => ({
        itemName: d.itemName,
        senderSlot: d.senderSlot,
        senderName: d.senderSlot !== null ? (this.slotInfo?.[String(d.senderSlot)]?.name ?? null) : null,
      })),
    });
  }

  /**
   * An add-on slot's goal (upstreamGoal.js), before its rules load: derive the one goal
   * location and mark it `event_kind: 'goal'` (never auto-collected) in `rules`, the
   * client's own overlay copy. Only for rules the server sent from the host's Upstream
   * Rules Add-on; anything else returns null and is left as it is.
   */
  _prepareUpstreamGoal(build, connected, rules) {
    if (build.mode !== 'overlay' || build.overlaySource !== 'server') return null;
    if (build.overlayFrom !== UPSTREAM_RULES_ADDON_SOURCE) return null;
    return this._deriveAndMarkGoal(rules, connected.slot, build.game);
  }

  /** Derive `slot`'s goal in `doc` and mark it `event_kind: 'goal'`; else one console line saying why not. */
  _deriveAndMarkGoal(doc, slot, game) {
    const p = String(slot);
    const derived = deriveUpstreamGoal(doc, p);
    if (derived.goal && markGoalEvent(doc, p, derived.goal)) {
      log('info', `[MessageHandler] Goal reported by this client for slot ${p}: "${derived.goal.location}" (${derived.goal.item}).`);
      return derived.goal;
    }
    const why = derived.reason ?? 'its goal location was not found';
    this._printToConsole(
      `This client won't tell the server when ${game} is finished (${why}). Its own game client reports the goal.`,
      'info'
    );
    return null;
  }

  /**
   * The add-on goal record when `locationName` is its goal location AND its document is
   * still the loaded one, for this room's seed and this slot; else null.
   */
  _upstreamGoalFor(locationName) {
    const record = this._upstreamGoal;
    if (!record || record.goal.location !== locationName) return null;
    if (getLastRawJsonData?.()?.rawJsonData !== record.doc) return null;
    if (String(this.clientSlot) !== record.slot) return null;
    if (!record.seedName || !isSameSeed(record.seedName, this.roomInfo?.seed_name)) return null;
    return record;
  }

  /**
   * Ask the server for this connection's own slot's client status, and watch it (sdc-multiclient-stall). The
   * answer is the server's: only CLIENT_GOAL for this team and slot, on this connection, marks a derived goal.
   */
  _watchServerGoalStatus(connected) {
    const team = connected?.team;
    const slot = connected?.slot;
    if (!Number.isInteger(team) || !Number.isInteger(slot)) return;
    const key = clientStatusKey(team, slot);
    this._serverGoalStatus = {
      key, team, slot, seq: this._connectionSeq, seedName: this.roomInfo?.seed_name ?? null, goaled: false,
    };
    try {
      connection.send([{ cmd: 'Get', keys: [key] }, { cmd: 'SetNotify', keys: [key] }]);
    } catch (e) {
      log('warn', `[MessageHandler] Could not ask for ${key}: ${e.message}`);
    }
  }

  /** A Retrieved / SetReply value for the watched status key. */
  async _onServerClientStatus(status, value) {
    if (this._serverGoalStatus !== status || status.seq !== this._connectionSeq) return;
    if (value !== Config.CLIENT_STATUS.CLIENT_GOAL || status.goaled) return;
    status.goaled = true;
    // The server already holds the goal: nothing re-reports it, and what it releases next is not a logic bug.
    this._goalReported = true;
    this._slotReleased = true;
    await this._applyServerGoal();
  }

  /**
   * When the server says THIS connection's slot has goaled and this connection holds a derived goal for it,
   * mark the goal location checked LOCALLY, with its item (the server never delivers an ID-less item), the way
   * a server-confirmed check is applied (stateManager.checkLocation, forced). Nothing is sent.
   * @returns {Promise<boolean>} whether it was marked now
   */
  async _applyServerGoal() {
    const status = this._serverGoalStatus;
    if (!status?.goaled || status.seq !== this._connectionSeq) return false;
    if (String(this.clientSlot) !== String(status.slot) || String(this.clientTeam) !== String(status.team)) return false;
    if (!isSameSeed(status.seedName, this.roomInfo?.seed_name)) return false;
    const record = this._upstreamGoal;
    if (!record || this._upstreamGoalFor(record.goal.location) !== record) return false;
    if (record.slot !== String(status.slot)) return false;
    const name = record.goal.location;
    if (this._goalStatus(name) === 'checked') return false;
    const stateManager = await this._getStateManager();
    if (!stateManager?.checkLocation) return false;
    try {
      await stateManager.checkLocation(name, true, true);
    } catch (e) {
      log('warn', `[MessageHandler] Could not mark the goal the server reports: ${e.message}`);
      return false;
    }
    log('info', `[MessageHandler] The server says this slot has goaled: "${name}" marked checked locally.`);
    this._printToConsole(`The server reports this slot's goal as done: "${name}" is checked.`, 'info');
    return true;
  }

  _goalStatus(name) {
    return stateManagerProxySingleton.getLatestStateSnapshot?.()?.locationReachability?.[name] ?? null;
  }

  /**
   * After a local check of an ID-less location went up to the state manager: when it is
   * the add-on goal, it was NOT checked before (`before`), and the state manager now
   * records it checked, note that THIS connection checked it, and report if complete.
   * Whoever sent the check (design-upstream-goal-report; ⚖ the maintainer 2026-11-17).
   */
  async _noteUpstreamGoalCheck(locationName, before) {
    const record = this._upstreamGoalFor(locationName);
    if (!record || before === 'checked') return;
    if (!(await this._waitForLocalCheck(locationName))) return;
    if (this._upstreamGoalFor(locationName) !== record || !connection.isConnected()) return;
    record.checkedOnConnection = this._connectionSeq;
    if (!this._reportUpstreamGoalIfMet()) {
      this._printToConsole(
        this._goalHeld
          ? `"${locationName}" is checked. The goal is sent once the server has your offline checks.`
          : `"${locationName}" is checked. The goal is sent once the items the server has sent you complete it.`,
        'info'
      );
    }
  }

  /**
   * Reports the add-on goal when this connection checked the goal location and the
   * server-delivered items complete the goal with it (and not without it). Also run on
   * every ReceivedItems, so items that arrive after the check still finish the game.
   * @returns {boolean} whether the goal was sent now
   */
  _reportUpstreamGoalIfMet() {
    const record = this._upstreamGoal;
    if (!record || record.checkedOnConnection !== this._connectionSeq) return false;
    if (this._upstreamGoalFor(record.goal.location) !== record) return false;
    if (this._goalStatus(record.goal.location) !== 'checked') return false;
    if (!completesWithGoal(record.goal, this._serverItems, record.slot)) return false;
    if (!this.reportGoal({ asked: false })) return false;
    const slotName = this.slotInfo?.[record.slot]?.name ?? this.clientSlotName ?? `slot ${record.slot}`;
    this._printToConsole(
      `Goal sent: you finished at "${record.goal.location}". The server now marks ${slotName} as done.`,
      'success'
    );
    return true;
  }

  /** Whether the state manager records `name` as checked, within a short wait (its own guard ran). */
  async _waitForLocalCheck(name, { tries = 20, intervalMs = 100 } = {}) {
    for (let i = 0; i < tries; i += 1) {
      try {
        await stateManagerProxySingleton.pingWorker?.('client:upstreamGoal');
      } catch {
        // keep the last snapshot
      }
      if (this._goalStatus(name) === 'checked') return true;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    return false;
  }

  /** Reports the goal once the server's items satisfy the slot's completion condition (see goalCheck.js). */
  _reportGoalIfMet() {
    const game = this.slotInfo?.[String(this.clientSlot)]?.game ?? this.clientGameName;
    if (goalMet(getLastRawJsonData?.()?.rawJsonData, this.clientSlot, game, this._serverItems)) this.reportGoal({ asked: false });
    else this._reportUpstreamGoalIfMet();
  }

  _logDebug(message, ...args) {
    // Basic debug logger, can be expanded (e.g., check a debug flag)
    // For now, ensuring it exists if called.
    if (console.debug) {
      console.debug(message, ...args);
    } else {
      // log('info', message, ...args); // Fallback if console.debug is not available
    }
  }

  async _handleRoomUpdate(data) {
    log('info', '[MessageHandler] RoomUpdate received');

    // Get stateManager
    const stateManager = await this._getStateManager();

    // Process location updates directly to stateManager
    if (stateManager && data.checked_locations) {
      for (const id of data.checked_locations) this._roomCheckedIds.add(id);
      await this._syncLocationsFromServer(data.checked_locations);
      this._dropKeptOfOthers(data.checked_locations);
      this._retryHeldGoal();
      if (this._activeOfflineRecord()) this._queueOfflinePass();
    }

    // Process player updates if present - detect new players joining
    if (data.players) {
      const previousPlayers = this.players;
      this.players = data.players;

      // Detect if a new player has joined
      // RoomUpdate sends all players, so we check if the count increased
      if (previousPlayers.length > 0 && data.players.length > previousPlayers.length) {
        // Find the new player(s)
        const previousSlots = new Set(previousPlayers.map(p => `${p.team}-${p.slot}`));
        const newPlayers = data.players.filter(p => !previousSlots.has(`${p.team}-${p.slot}`));

        if (newPlayers.length > 0) {
          log('info', `[MessageHandler] Detected ${newPlayers.length} new player(s) joining via RoomUpdate`);

          // Publish event for each new player
          newPlayers.forEach(player => {
            // Only publish if it's not this client (don't notify about ourselves)
            if (player.slot !== this.clientSlot || player.team !== this.clientTeam) {
              log('info', `[MessageHandler] Publishing game:playerJoined for player: team=${player.team}, slot=${player.slot}`);
              this.eventBus?.publish('game:playerJoined', {
                player: player,
                totalPlayers: data.players.length
              });
            }
          });
        }
      }
    }

    // Publish the event for UI updates
    this.eventBus?.publish('game:roomUpdate', data);
  }

  _handlePrint(data) {
    // Use injected eventBus
    this.eventBus?.publish('ui:printToConsole', {
      message: data.text,
      type: 'server-message',
    });
  }

  async _handlePrintJSON(data) {
    // PrintJSON is purely for displaying messages to the player
    // Location updates are handled by RoomUpdate, items by ReceivedItems

    // Our slot goaled or released (by any client, or the host): the locations the server checks next are a release,
    // not a logic mismatch (option D).
    if ((data.type === 'Goal' || data.type === 'Release') && this._isOwnSlot(data.slot, data.team)) {
      this._slotReleased = true;
    }

    // Check if this is a chat message (type === 'Chat')
    if (data.type === 'Chat') {
      log('info', '[MessageHandler] Received chat message:', data);

      // Publish a specific event for chat messages
      this.eventBus?.publish('game:chatMessage', {
        message: data.message,  // The actual chat message text
        slot: data.slot,         // Slot of the player who sent it
        team: data.team,         // Team of the player who sent it
        data: data.data,         // Formatted message parts
        raw: data,               // Full raw data for advanced use
      });
    }

    // Handle PrintJSON messages that contain console text (Join, Tutorial, ItemSend, etc.)
    if (this.eventBus && data.data && Array.isArray(data.data)) {
      // PrintJSON data is an array of structured text objects with type information
      // Forward the raw structured data for proper formatting
      this.eventBus.publish('ui:printFormattedToConsole', {
        messageParts: data.data,
        type: 'server-message',
      });
    }
  }

  _handleBounced(data) {
    log('info', '[MessageHandler _handleBounced] Received bounced message:', data);

    // Publish bounced data for application use
    if (this.eventBus && data.data) {
      this.eventBus.publish('game:bouncedMessage', {
        data: data.data,
        games: data.games,
        slots: data.slots,
        tags: data.tags,
        raw: data,
      });
    }
  }

  _handleDataPackage(data) {
    log('info', 'Received data package from server');
    this.dataPackage = data.data;

    // Initialize in-memory mappings, passing the client's game name to avoid
    // ID collisions in multiworld. The cache is not persisted — it is rebuilt
    // from the server on every connection.
    const initSuccess = initializeMappingsFromDataPackage(data.data, this.clientGameName);
    if (initSuccess) {
      log('info', 'Successfully initialized mappings from new data package');
    } else {
      log('warn', 'Failed to initialize mappings from new data package');
    }

    this.eventBus?.publish('game:dataPackageReceived', data.data);
  }

  /**
   * Sync locations from server to stateManager
   * Detects and logs when the server reports a location as checked that the frontend
   * logic says should be inaccessible, but force-checks it anyway to maintain sync.
   * @param {number[]} serverLocationIds - Array of server location IDs
   */
  async _syncLocationsFromServer(serverLocationIds) {
    // Get stateManager
    const stateManager = await this._getStateManager();
    if (!stateManager) {
      log('error', 'Failed to sync locations: stateManager not available');
      return;
    }

    log(
      'info',
      `Syncing ${serverLocationIds.length} checked locations from server to stateManager`
    );

    if (serverLocationIds && serverLocationIds.length > 0) {
      let locationsMarked = 0;

      let syncErrors = 0;

      // Track locations we've already synced in this call to handle cumulative RoomUpdates
      // (the server sends ALL checked locations each time, not just new ones)
      if (!this._syncedLocationIds) {
        this._syncedLocationIds = new Set();
      }

      for (const id of serverLocationIds) {
        // Skip locations we've already synced in a previous RoomUpdate
        if (this._syncedLocationIds.has(id)) {
          continue;
        }

        try {
          let name = getLocationNameFromServerId(id, stateManager);
          if (name && name !== `Location ${id}`) {
            // Verify the name exists in the stateManager's static data
            // The DataPackage may use different names than the rules JSON
            // (a world may prefix or rename a location in one of the two)
            const sd = stateManager.getStaticData ? stateManager.getStaticData() : null;
            if (sd && sd.locations && sd.locations instanceof Map && !sd.locations.has(name)) {
              // Name from DataPackage doesn't match rules JSON - try to find by ID
              let foundByIdName = null;
              for (const [locName, locData] of sd.locations) {
                if (locData.id === id) {
                  foundByIdName = locName;
                  break;
                }
              }
              if (foundByIdName) {
                name = foundByIdName;
              }
            }
            // Get current snapshot to check accessibility BEFORE attempting the check
            const snapshotBefore = stateManager.getSnapshot();
            const locationReachability = snapshotBefore?.locationReachability || {};

            // Check if this location is already checked (skip if so)
            if (locationReachability[name] === 'checked') {
              // Already checked, track and skip
              this._syncedLocationIds.add(id);
              continue;
            }

            // Check if location is accessible according to frontend logic
            const isAccessible = locationReachability[name] === 'reachable';

            if (!isAccessible && this._echoNeedsNoAlarm(id)) {
              // Option D: our own send (a game-reported pickup the game physically allowed) or a release after the
              // goal. Force-check to stay in sync, as below, but this is not a logic bug: no alarm.
              await stateManager.checkLocation(name, false, true); // forceCheck = true
              locationsMarked++;
              this._syncedLocationIds.add(id);
              log('info', `[MessageHandler _syncLocationsFromServer] "${name}" (${id}) is out of logic but was `
                + `${this._sentLocationIds.has(id) ? 'sent by this client' : 'released after the goal'}; force-checked, no alarm.`);
            } else if (!isAccessible) {
              // Location is inaccessible according to frontend logic, but server says it was checked
              // Capture state before force-checking
              const stateBefore = {
                inventory: { ...(snapshotBefore?.inventory || {}) },
                accessibleLocations: Object.entries(locationReachability)
                  .filter(([, status]) => status === 'reachable')
                  .map(([locName]) => locName),
                accessibleRegions: Object.entries(snapshotBefore?.regionReachability || {})
                  .filter(([, status]) => status === 'reachable')
                  .map(([regName]) => regName)
              };

              // Force-check the location to maintain server sync
              await stateManager.checkLocation(name, false, true); // forceCheck = true
              locationsMarked++;
              this._syncedLocationIds.add(id);

              // Get state after the force-check
              const snapshotAfter = stateManager.getSnapshot();
              const locationReachabilityAfter = snapshotAfter?.locationReachability || {};
              const stateAfter = {
                inventory: { ...(snapshotAfter?.inventory || {}) },
                accessibleLocations: Object.entries(locationReachabilityAfter)
                  .filter(([, status]) => status === 'reachable')
                  .map(([locName]) => locName),
                accessibleRegions: Object.entries(snapshotAfter?.regionReachability || {})
                  .filter(([, status]) => status === 'reachable')
                  .map(([regName]) => regName)
              };

              // Generate sphere logs for debugging
              const playerId = this._loadedSlotId(snapshotBefore);
              const sphereLogOptions = {
                locationName: name,
                playerId,
                stateBefore,
                stateAfter
              };

              // 1. Diagnostic log: Shows actual state (with the bug)
              const diagnosticLogContent = generateInaccessibleLocationSphereLog(sphereLogOptions);
              const diagnosticDownloadUrl = createSphereLogDownloadUrl(diagnosticLogContent);
              const diagnosticFileName = generateSphereLogFilename(name, 'diagnostic');

              // 2. Regression test log: Shows expected state (location should be accessible)
              const regressionLogContent = generateRegressionTestSphereLog(sphereLogOptions);
              const regressionDownloadUrl = createSphereLogDownloadUrl(regressionLogContent);
              const regressionFileName = generateSphereLogFilename(name, 'regression');

              // Log detailed error message
              const errorMessage = `[INACCESSIBLE LOCATION DETECTED]
Location: ${name}
Server ID: ${id}
The server says this location was checked, but frontend logic says it should be inaccessible.
Location was force-checked to maintain server sync.`;

              log('error', errorMessage);
              log('error', `Download diagnostic sphere log: ${diagnosticDownloadUrl}`);
              log('error', `Download regression test sphere log: ${regressionDownloadUrl}`);

              // Publish to console UI with both download links
              this.eventBus?.publish('ui:printToConsole', {
                message: errorMessage,
                type: 'error',
                downloads: [
                  { url: diagnosticDownloadUrl, fileName: diagnosticFileName, label: 'Diagnostic Log (actual state)' },
                  { url: regressionDownloadUrl, fileName: regressionFileName, label: 'Regression Test (expected state)' }
                ]
              });

            } else {
              // Normal case - location is accessible, check it normally
              await stateManager.checkLocation(name, false);
              locationsMarked++;
              this._syncedLocationIds.add(id);
            }
          } else {
            log(
              'warn',
              `[MessageHandler _syncLocationsFromServer] Could not map server location ID ${id} to a known name.`
            );
          }
        } catch (syncError) {
          syncErrors++;
          // Only log first 3 sync errors to avoid spam
          if (syncErrors <= 3) {
            log(
              'warn',
              `[MessageHandler _syncLocationsFromServer] Error syncing location ID ${id}: ${syncError.message || syncError}`
            );
          }
          // Continue processing remaining locations instead of aborting the batch
        }
      }

      if (syncErrors > 0) {
        log(
          'warn',
          `[MessageHandler _syncLocationsFromServer] ${syncErrors} location(s) failed to sync (continued processing remaining).`
        );
      }

      if (locationsMarked > 0) {
        log(
          'info',
          `Location sync complete: Marked ${locationsMarked} locations as checked via RoomUpdate.`
        );
      }
    }
  }

  // Helper methods
  _getClientId() {
    let clientId = storage.getItem('clientId');
    if (!clientId) {
      clientId = (Math.random() * 10000000000000000).toString();
      storage.setItem('clientId', clientId);
    }
    return clientId;
  }

  /**
   * Ask the server for the DataPackage of this room's games.
   *
   * `games` is required in practice: since upstream 0.6.8 (#5981) MultiServer
   * answers only the games named there, so a bare GetDataPackage gets
   * `{"games":{}}`. Older servers (and our fork's) answer everything when
   * `games` is absent and filter when it is present, so naming the games works
   * on both. 'Archipelago' (the meta-game: ids -1/-2, "Cheat Console",
   * "Server") is always included, as the old bare request returned it.
   * There is no cache: every connect fetches fresh.
   */
  _requestDataPackage(roomInfo) {
    if (connection.isConnected()) {
      connection.send([dataPackageRequestFor(roomInfo)]);
    }
  }

  // Public API methods
  getPlayers() {
    return [...this.players];
  }

  getClientSlot() {
    return this.clientSlot;
  }

  getClientTeam() {
    return this.clientTeam;
  }

  // Access methods that now properly use stateManager
  async getMissingLocations() {
    const stateManager = await this._getStateManager();
    if (!stateManager || !stateManager.missing_locations) {
      return [];
    }

    // Convert stateManager location IDs to server IDs where possible
    const missingIds = [];
    for (const locationId of stateManager.missing_locations) {
      // For missingLocations, the IDs should already be server IDs
      // since they come from the server
      missingIds.push(locationId);
    }

    return missingIds;
  }

  async getCheckedLocations() {
    const stateManager = await this._getStateManager();
    if (!stateManager || !stateManager.checkedLocations) {
      return [];
    }

    // Convert stateManager's checked location names to server IDs
    const checkedIds = [];
    for (const locName of stateManager.checkedLocations) {
      // Find the location in stateManager's locations array
      const location = stateManager.locations.find(
        (loc) => loc.name === locName
      );
      if (location && location.id !== undefined) {
        checkedIds.push(location.id);
      }
    }

    return checkedIds;
  }

  sendLocationChecks(locationIds) {
    if (!connection.isConnected()) {
      return false;
    }

    return connection.send([
      {
        cmd: 'LocationChecks',
        locations: locationIds,
      },
    ]);
  }

  sendMessage(message) {
    if (!connection.isConnected()) {
      return false;
    }

    return connection.send([
      {
        cmd: 'Say',
        text: message,
      },
    ]);
  }

  sendBounce(data, options = {}) {
    if (!connection.isConnected()) {
      return false;
    }

    const bouncePacket = {
      cmd: 'Bounce',
      data: data,
    };

    // Add optional targeting
    if (options.games && options.games.length > 0) {
      bouncePacket.games = options.games;
    }
    if (options.slots && options.slots.length > 0) {
      bouncePacket.slots = options.slots;
    }
    if (options.tags && options.tags.length > 0) {
      bouncePacket.tags = options.tags;
    }

    return connection.send([bouncePacket]);
  }

  sendStatusUpdate(status) {
    if (!connection.isConnected()) {
      return false;
    }

    return connection.send([
      {
        cmd: 'StatusUpdate',
        status: status,
      },
    ]);
  }

  /**
   * Report that the local player has reached their goal (victory).
   *
   * Sends a single CLIENT_GOAL status update to the server. Idempotent per
   * connection: a `_goalReported` guard prevents re-sending on every
   * subsequent location check or re-render. The guard is reset on (re)connect
   * so a previously-finished game re-reports its goal after reconnecting.
   *
   * Refused, and asked again later, while offline checks are on their way to the server (checksHoldingGoal).
   *
   * @param {{asked?: boolean}} [options] - asked: a game asked for it (user:goalReached). It may not ask again, so the
   *   request is remembered; the client's own callers work theirs out anew.
   * @returns {boolean} Whether the goal status was sent on this call.
   */
  reportGoal({ asked = true } = {}) {
    if (this._goalReported) return false;
    if (!connection.isConnected()) return false;
    if (this._goalMustWait()) {
      this._goalHeld = true;
      if (asked) this._goalAsked = true;
      this._armGoalTimer();
      return false;
    }
    this._clearHeldGoal();

    this._goalReported = true;
    this._goalReportedRooms.add(`${this.roomInfo?.seed_name ?? ''}|${this.clientSlot}`);
    // The server may release/collect the slot's remaining locations now; their echo is not a logic bug.
    this._slotReleased = true;
    log('info', '[MessageHandler] Reporting goal completion to server (CLIENT_GOAL).');
    return this.sendStatusUpdate(Config.CLIENT_STATUS.CLIENT_GOAL);
  }

  _checksHoldingGoal(pending) {
    return checksHoldingGoal(pending, {
      reachability: stateManagerProxySingleton.getLatestStateSnapshot?.()?.locationReachability ?? {},
      tries: this._offlineTries,
      now: Date.now(),
      limitMs: this._goalWaitMs,
    });
  }

  _goalMustWait() {
    if (this._connectState?.status === 'failed') return false; // no offline check is sent on this connection
    const record = this._offlineRecordForConnection();
    if (!record) return false;
    const { pending } = classifyRecord(record, {
      roomIds: this.serverLocationNameToId ?? new Map(),
      checkedIds: this._roomCheckedIds,
    });
    // Before this connect's state is there, the snapshot cannot say which of them are in logic.
    if (!this._isConnectStateReady()) return pending.length > 0;
    return this._checksHoldingGoal(pending).length > 0;
  }

  /** Asks again for a goal that had to wait. Called whenever something may have ended the wait, and by the timer. */
  _retryHeldGoal() {
    if (!this._goalHeld || this._goalReported) return;
    this._reportGoalIfMet();
    if (!this._goalReported && this._goalAsked) this.reportGoal();
  }

  _armGoalTimer() {
    if (this._goalTimer !== null) return;
    this._goalTimer = setTimeout(() => {
      this._goalTimer = null;
      this._sendHoldingChecksAgain();
      this._retryHeldGoal();
      // A pass sends a check that never went out, and a goal among the offline checks; it arms the timer again.
      if (this._activeOfflineRecord()) this._queueOfflinePass();
    }, this._goalWaitMs);
  }

  /**
   * The checks that hold the goal and are unconfirmed for long: sent once more (the server ignores a second one), and
   * the server is asked something after them. It handles a connection's packets in order, so its answer proves that
   * the connection is alive and that it has seen the checks.
   */
  _sendHoldingChecksAgain() {
    const record = this._offlineRecordForConnection();
    if (!record || !connection.isConnected()) return;
    const now = Date.now();
    const { pending } = classifyRecord(record, {
      roomIds: this.serverLocationNameToId ?? new Map(),
      checkedIds: this._roomCheckedIds,
    });
    const again = this._checksHoldingGoal(pending).filter((e) => {
      const t = this._offlineTries.get(e.name);
      return t && !t.answered && now - t.at >= this._goalWaitMs;
    });
    if (again.length === 0) return;
    const ids = again.filter((e) => this._sentLocationIds.has(e.id)).map((e) => e.id);
    if (ids.length > 0) this._internalSendLocationChecks(ids);
    const tries = again.map((e) => this._offlineTries.get(e.name));
    for (const t of tries) t.againAt ??= now;
    this._goalProbe = { id: `goal-wait-${this._connectionSeq}-${now}`, tries };
    // A Get without keys changes nothing, and the server returns its extra fields with the answer.
    connection.send([{ cmd: 'Get', keys: [], goal_wait: this._goalProbe.id }]);
  }

  _clearHeldGoal() {
    this._goalHeld = false;
    this._goalAsked = false;
    if (this._goalTimer !== null) clearTimeout(this._goalTimer);
    this._goalTimer = null;
    this._goalProbe = null;
  }

  async serverSync() {
    if (!connection.isConnected()) {
      return false;
    }

    // The server answers with ReceivedItems index 0, which replaces the
    // inventory (_handleReceivedItems); nothing is cleared here.

    // Clear inventory UI before sync
    this.eventBus?.publish('inventory:clear', {});

    return connection.send([{ cmd: 'Sync' }]);
  }

  /**
   * Synchronous version of getItemName for use in console rendering
   * @param {number|string} itemId - Server item ID
   * @returns {string} - Item name or a string with the ID if not found
   */
  getItemNameSync(itemId) {
    if (itemId === null || itemId === undefined) return 'Unknown';

    // Try to get from cache - this avoids async calls
    const itemName = getItemNameFromServerId(itemId, null);
    return itemName;
  }

  /**
   * Synchronous version of getLocationName for use in console rendering
   * @param {number|string} locationId - Server location ID
   * @returns {string} - Location name or a string with the ID if not found
   */
  getLocationNameSync(locationId) {
    if (locationId === null || locationId === undefined) return 'Unknown';

    // Try to get from cache - this avoids async calls
    const locationName = getLocationNameFromServerId(locationId, null);
    return locationName;
  }

  /**
   * Get location name from server location ID - Async version that tries stateManager
   * @param {number|string} locationId - Server location ID
   * @returns {Promise<string>} - Location name or a string with the ID if not found
   */
  async getLocationName(locationId) {
    if (locationId === null || locationId === undefined) return 'Unknown';

    const stateManager = await this._getStateManager();
    if (!stateManager) {
      return this.getLocationNameSync(locationId);
    }

    const locationName = getLocationNameFromServerId(locationId, stateManager);
    return locationName;
  }

  /**
   * Get item name from server item ID - Async version that tries stateManager
   * @param {number|string} itemId - Server item ID
   * @returns {Promise<string>} - Item name or a string with the ID if not found
   */
  async getItemName(itemId) {
    if (itemId === null || itemId === undefined) return 'Unknown';

    const stateManager = await this._getStateManager();
    if (!stateManager) {
      return this.getItemNameSync(itemId);
    }

    const itemName = getItemNameFromServerId(itemId, stateManager);
    return itemName;
  }

  /**
   * Check a location by sending to server and/or updating stateManager
   * Updated to prevent item duplication
   * @param {string|Object} location - Location name or object to check
   * @returns {Promise<boolean>} - Whether successful
   */
  async checkLocation(location) {
    // This method seems to be an old way of checking locations,
    // new logic uses user:locationCheck event and handleUserLocationCheckForClient.
    // It might need to be refactored or removed if fully superseded.
    log('warn', 
      '[MessageHandler] checkLocation method called directly. This might be outdated.'
    );
    
    try {
      let serverId = null;
      const locationName = typeof location === 'string' ? location : location.name;
      
      // First try to get server ID from our server-based mapping (preferred)
      if (this.serverLocationNameToId && this.serverLocationNameToId.has(locationName)) {
        serverId = this.serverLocationNameToId.get(locationName);
        log('info', `[MessageHandler checkLocation] Found server protocol ID ${serverId} for location: ${locationName} (via server mapping)`);
      } else {
        // Fallback to static data mapping (may not work with server)
        serverId = await getServerLocationId(location, this.stateManager);
        log('warn', `[MessageHandler checkLocation] Using static data ID ${serverId} for location: ${locationName} (server mapping not available)`);
      }
      
      if (serverId !== null) {
        // Use the more robust internal method instead of the simple sendLocationChecks
        this._internalSendLocationChecks([serverId]);
        return true;
      } else {
        log('warn', `[MessageHandler checkLocation] Could not find any server ID for location: ${locationName}`);
        return false;
      }
    } catch (error) {
      log('error', `[MessageHandler checkLocation] Error processing location check: ${error.message}`);
      return false;
    }
  }

  // Method used by the exported handler
  _getDispatcher() {
    // This method is a bit of a workaround to ensure the exported function
    // can access the dispatcher instance stored on the singleton.
    // Alternatively, client/index.js could pass the dispatcher to the handler.
    return this.dispatcher;
  }

  /** Whether a PrintJSON's slot/team is this client's slot. */
  _isOwnSlot(slot, team) {
    if (this.clientSlot === null || this.clientSlot === undefined || slot !== this.clientSlot) return false;
    return team === undefined || team === null || this.clientTeam === null || this.clientTeam === undefined
      || team === this.clientTeam;
  }

  /**
   * The server's ID for a location name, or null when it has none (an event, or a location only this client
   * knows): the room's DataPackage first, else the loaded rules; and, once Connected, only an id the server
   * listed for this slot (_slotLocationIds). A rules ID of null reads as 0 through
   * getServerLocationId, so 0 is "none" too, as the send filter has always treated it.
   */
  async _serverLocationIdFor(locationName) {
    let id = null;
    if (this.serverLocationNameToId?.has?.(locationName)) {
      id = this.serverLocationNameToId.get(locationName);
    } else {
      id = await getServerLocationId(locationName, stateManagerProxySingleton);
    }
    if (id === null || id === undefined || id === 0 || Number.isNaN(Number(id))) return null;
    // An id the server did not list for this slot is not a location there (see _slotLocationIds): an event.
    if (this._slotLocationIds && !this._slotLocationIds.has(Number(id))) return null;
    return id;
  }

  /**
   * Splits location names into the server IDs to send and the ID-less names (events) the server cannot take.
   * @param {string[]} locationNames
   * @returns {Promise<{ids: number[], idless: string[]}>}
   */
  async splitLocationChecks(locationNames) {
    const ids = [];
    const idless = [];
    for (const name of locationNames || []) {
      const id = await this._serverLocationIdFor(name);
      if (id === null) idless.push(name);
      else ids.push(id);
    }
    return { ids, idless };
  }

  /** Option D: a server-checked id that logic calls unreachable is still no logic bug when we sent it, or after the goal. */
  _echoNeedsNoAlarm(id) {
    return this._sentLocationIds.has(id) || this._slotReleased;
  }

  /** The connected path's refusal: the same outcome as the state manager's offline `not_accessible`, plus a message. */
  _refuseCheck(locationName, reason, eventData) {
    log('info', `[MessageHandler] Refused location check "${locationName}" (${reason}); nothing sent.`,
      { originator: eventData?.originator });
    this.eventBus?.publish('client:locationCheckRefused', {
      locationName,
      reason,
      originator: eventData?.originator ?? null,
    });
    this._printToConsole(refusalMessage(locationName, reason), 'warning');
  }

  /**
   * The slot a game check made while pending would be held for: its game, its name and the room's seed. For a
   * build / overlay / wait, the build's game. For a carried 'lookup' (no build yet), the game the player chose, else
   * the loaded game if the room lists it, else null. The name: the server's once logged in, else the one the
   * Connect carries.
   */
  _pendingSlot() {
    const loadedGame = stateManagerProxySingleton?.getStaticData?.()?.game_name ?? null;
    const build = this._serverBuild;
    let game = build?.game ?? null;
    if (!build) {
      const games = roomGamesOf(this.roomInfo);
      game = this.chosenGame || (loadedGame && games.includes(loadedGame) ? loadedGame : null);
    }
    const slotName =
      (this.clientSlot !== null && this.clientSlot !== undefined ? this._connectedSlotName() : this.clientSlotName) ?? null;
    return { game, slotName, roomSeed: this.roomInfo?.seed_name ?? null };
  }

  /** Why a game check made now was made in another world than the pending slot's (loadedRulesOtherWorld), or null. */
  _gameCheckOtherWorld() {
    const loaded = stateManagerProxySingleton?.getStaticData?.() ?? null;
    const slot = this._pendingSlot();
    if (!slot.game && !this._serverBuild) {
      // A lookup with no game known: the loaded game must be one the room lists.
      const games = roomGamesOf(this.roomInfo);
      if (games.length > 0 && loaded?.game_name && !games.includes(loaded.game_name)) {
        return `they are ${loaded.game_name}'s, a game this room does not have`;
      }
    }
    return loadedRulesOtherWorld(loaded, slot);
  }

  /** A game's check made in another world while this slot's rules are pending: refused, nothing sent (D). */
  _refuseGameCheckOtherWorld(eventData, why) {
    const locationName = eventData.locationName;
    log('info', `[MessageHandler] Not holding the game's check "${locationName}" (${why}); nothing sent.`,
      { originator: eventData?.originator });
    this.eventBus?.publish('client:locationCheckRefused', {
      locationName,
      reason: RULES_PENDING,
      originator: eventData?.originator ?? null,
    });
    this._printToConsole(
      `Not held: "${locationName}" was made in the loaded rules, which are not this slot's (${why}); ` +
        'nothing was sent.',
      'warning'
    );
  }

  /** A game's check while this slot's rules are pending: held for _replayHeldGameChecks. */
  _holdGameCheck(eventData, eventName, { atLogin = false } = {}) {
    this._heldGameChecks.push({
      eventData,
      eventName,
      // Held because the slot was not logged in yet (sdc-seeded-gap-hold), not because its rules were pending:
      // a game's check or a player's click.
      atLogin,
      seedName: this.roomInfo?.seed_name ?? null,
      // A seedless server's room is these (isHeldCheckRoom); the slot and game are checked at the replay
      // for every room (heldCheckFitsSlot). The server's name for the slot once logged in, else the typed one.
      serverAddress: connection.serverAddress ?? null,
      slotName: (this.clientSlot !== null && this.clientSlot !== undefined ? this._connectedSlotName() : this.clientSlotName) ??
        null,
      // A carried lookup has no build: the slot's game as _pendingSlot knows it (the chosen one, or the loaded one the
      // room lists).
      game: this._serverBuild?.game ?? (this._serverBuild ? null : this._pendingSlot().game) ?? this.clientGameName ?? null,
    });
    if (atLogin) {
      const what = isGameMadeCheck(eventData, eventName) ? 'made by the game' : 'your click';
      log('info', `[MessageHandler] Holding "${eventData.locationName}" (${what}) until the slot is logged in.`);
      this._printToConsole(
        `Holding "${eventData.locationName}" (${what}) until the client is logged in to this room; it is sent then.`,
        'info'
      );
      return;
    }
    log('info', `[MessageHandler] Holding the game's check "${eventData.locationName}" until the rules load.`);
    this._printToConsole(
      this._seedlessVerify && !this._serverBuild
        ? `Holding "${eventData.locationName}" (made by the game) until the reconnect to this room is checked; it is sent then.`
        : `Holding "${eventData.locationName}" (made by the game) until this room's ${this._serverBuild?.game ?? ''} ` +
            'rules load; it is sent then.',
      'info'
    );
  }

  /** A check while this slot's rules are pending: refused, with a console line naming what is awaited. */
  _refuseCheckWhileRulesPending(eventData) {
    const locationName = eventData.locationName;
    const game = this._serverBuild?.game ?? 'this slot';
    const reason = RULES_PENDING;
    log('info', `[MessageHandler] Refused location check "${locationName}" (${reason}); nothing sent.`,
      { originator: eventData?.originator });
    this.eventBus?.publish('client:locationCheckRefused', {
      locationName,
      reason,
      originator: eventData?.originator ?? null,
    });
    this._printToConsole(
      this._seedlessVerify && !this._serverBuild
        ? `Not checked: "${locationName}". The client is reconnecting to this room; nothing was sent.`
        : this.getAwaitedRulesGame()
        ? `Not checked: "${locationName}". This room's ${game} rules are not loaded, so the loaded rules' ` +
            'locations are not this slot\'s; nothing was sent.'
        : `Not checked: "${locationName}". The ${game} rules for this room are still loading; nothing was sent.`,
      'warning'
    );
  }

  // Actual method to send location checks, used by the exported handler
  _internalSendLocationChecks(locationIds) {
    log('info', '[MessageHandler] _internalSendLocationChecks called with IDs:', locationIds);
    log('info', '[MessageHandler] Current clientSlot:', this.clientSlot);

    if (!connection.isConnected()) {
      log('warn',
        '[MessageHandler] Not connected, cannot send location checks.'
      );
      // Use injected eventBus
      this.eventBus?.publish('error:client', {
        type: 'ConnectionError',
        message: 'Not connected to server.',
      });
      return;
    }

    if (locationIds.length === 0) return;

    // Filter out invalid location IDs (ID 0 means not recognized by server)
    const validLocationIds = locationIds.filter(id => {
      if (id === 0 || id === null || id === undefined) {
        log('warn', `[MessageHandler] Skipping invalid location ID: ${id} (not recognized by server)`);
        return false;
      }
      return true;
    });

    if (validLocationIds.length === 0) {
      log('warn', '[MessageHandler] No valid location IDs to send after filtering');
      return;
    }

    // Use clientSlot from this instance
    const slot = this.clientSlot;
    if (slot === undefined || slot === null) {
      log('error',
        '[MessageHandler] Client slot not defined, cannot send location checks. Current value:',
        slot
      );
      return;
    }

    // Check if the location IDs are in the missing locations list
    validLocationIds.forEach(locationId => {
      const isMissing = this.missingLocationIds?.includes(locationId);
      const isChecked = this.checkedLocationIds?.includes(locationId);
      log('info', `[MessageHandler] Location ${locationId} - Missing: ${isMissing}, Already Checked: ${isChecked}`);
    });

    log('info', '[MessageHandler] Sending LocationChecks command with slot:', slot);
    for (const id of validLocationIds) this._sentLocationIds.add(id);
    connection.send([
      {
        cmd: 'LocationChecks',
        locations: validLocationIds,
      },
    ]);
    log('info',
      `[MessageHandler] Sent location check for IDs: ${validLocationIds.join(', ')}`
    );

    // Update shared state for UI feedback (optional)
    sharedClientState.checksSent += validLocationIds.length;
    // Use injected eventBus
    this.eventBus?.publish('client:checksSentUpdated', {
      count: sharedClientState.checksSent,
    });
  }
}

// Create and export a singleton instance
const messageHandlerSingleton = new MessageHandler();
export default messageHandlerSingleton;

// Handler for user: + system:locationCheck. eventName is forwarded
// when the handler propagates so the user:/system: distinction
// stays consistent through the dispatcher chain.
// stillWanted: the offline-progress pass's own question, asked after the gate's waits: false
// (its connection is gone) drops the check here; that pass's successor sends it.
export async function handleUserLocationCheckForClient(
  eventData,
  eventName = 'user:locationCheck',
  { stillWanted = () => true } = {}
) {
  log('info',
    `[MessageHandler] handleUserLocationCheckForClient received ${eventName}:`,
    eventData ? JSON.parse(JSON.stringify(eventData)) : 'undefined'
  );
  
  // Access the dispatcher from the messageHandlerSingleton, which should have been set during client module initialization
  const dispatcher = messageHandlerSingleton._getDispatcher(); // Use the internal getter for now
  log('info', '[MessageHandler] Dispatcher available:', !!dispatcher);
  log('info', '[MessageHandler] Connection status:', connection.isConnected());

  if (connection.isConnected()) {
    log('info', 
      '[ClientModule/MessageHandler] Handling user:locationCheck while connected.',
      eventData
    );
    // A carried 'lookup' (sdc-waiting-screen-3 (d)) is pending too, though no build exists yet: a check then took the
    // path below with no slot and was lost ("Client slot not defined"); it is held or refused like any other
    // (sdc-frame-cover-input).
    // A reconnect to a recorded seedless room being verified (no flag, no build) is held the same way: the slot is
    // not logged in yet, and the check would be lost (sdc-seedless-reconnect).
    if (
      eventData.locationName &&
      (messageHandlerSingleton._serverBuild || getSlotRulesPending() || messageHandlerSingleton._seedlessVerify)
    ) {
      // This slot's rules are not loaded yet (a build, an overlay, or the wait
      // for the room's preset). A check the GAME made is held and sent once
      // they load (it can't be made again). A click on the loaded rules'
      // locations is refused: those rules are another game's or another
      // player's. Nothing is sent now, and nothing is applied locally
      // (sdc-no-preset-refusal).
      if (eventName === 'system:locationCheck' || eventData[GAME_REPORTED_FIELD] === true) {
        // …unless it was made in another world than this slot's: never held, never sent (sdc-frame-cover-input D).
        const otherWorld = messageHandlerSingleton._gameCheckOtherWorld();
        if (otherWorld) messageHandlerSingleton._refuseGameCheckOtherWorld(eventData, otherWorld);
        else messageHandlerSingleton._holdGameCheck(eventData, eventName);
      } else {
        messageHandlerSingleton._refuseCheckWhileRulesPending(eventData);
      }
      return;
    }
    // sdc-seeded-gap-hold: the socket is open but the server has not logged this slot in yet (RoomInfo → Connected,
    // on a reconnect or a first connect). A check there had no slot and was LOST ("Client slot not defined" in
    // _internalSendLocationChecks; measured live, seeded, s1 + s2). The rules here are the ones the client chose to
    // connect with (anything else is pending, above), so the game's check AND the player's click are held with the
    // same record and sent once after Connected, the click through the logic gate then (⚖ the maintainer 2026-12-03:
    // "Hold and send it", "Yes, cover both").
    if (eventData.locationName && !messageHandlerSingleton._isLoggedIn()) {
      const otherWorld = messageHandlerSingleton._gameCheckOtherWorld();
      if (otherWorld) messageHandlerSingleton._refuseGameCheckOtherWorld(eventData, otherWorld);
      else messageHandlerSingleton._holdGameCheck(eventData, eventName, { atLogin: true });
      return;
    }
    if (eventData.locationName) {
      // The logic gate (checkGate.js): a check the game did not report is refused when the state manager says the
      // location is unreachable, the same as offline. Nothing is sent and the event is not passed on.
      if (needsLogicGate(eventName, eventData)) {
        let reason = null;
        if (!messageHandlerSingleton._isConnectStateReady()) {
          // Judged by THIS connect's state, never by the one before it. Connection gone meanwhile: the check is
          // handled again from the start, as one made offline (or held for the next login).
          const status = await messageHandlerSingleton._connectStateSettled();
          if (status === 'closed' && !stillWanted()) return;
          if (status === 'closed') return handleUserLocationCheckForClient(eventData, eventName);
          if (status === 'failed') reason = REFUSAL.REACHABILITY_UNKNOWN;
        }
        reason = reason ?? (await logicRefusal(eventData.locationName, stateManagerProxySingleton));
        if (reason) {
          messageHandlerSingleton._refuseCheck(eventData.locationName, reason, eventData);
          return;
        }
      }
      const serverId = await messageHandlerSingleton._serverLocationIdFor(eventData.locationName);
      log('info', '[MessageHandler] Server ID result:', serverId);
      if (!stillWanted()) return;
      if (serverId !== null) {
        messageHandlerSingleton._internalSendLocationChecks([serverId]);
      } else {
        // No server ID: an event (or a local-only location). The server has nothing to check, so the check
        // is applied LOCALLY, exactly as offline: passed up to the state manager, whose own logic guard
        // judges it (sdc-connected-events). The server never echoes it, so nothing collects it twice.
        log('info', `[MessageHandler] "${eventData.locationName}" has no server ID; checking it locally.`);
        if (dispatcher) {
          // The add-on goal (upstreamGoal.js) is one of these: note whether it was checked before.
          const isGoal = messageHandlerSingleton._upstreamGoalFor(eventData.locationName) !== null;
          const before = isGoal ? messageHandlerSingleton._goalStatus(eventData.locationName) : null;
          dispatcher.publishToNextModule(MODULE_NAME, eventName, eventData, { direction: 'up' });
          if (isGoal) await messageHandlerSingleton._noteUpstreamGoalCheck(eventData.locationName, before);
        } else {
          log('error', '[ClientModule/MessageHandler] Dispatcher not available for a local (ID-less) check.');
        }
      }
    } else {
      log('info', 
        '[ClientModule/MessageHandler] user:locationCheck received with no specific locationName. Propagating for local handling.'
      );
      if (dispatcher) {
        // Assuming 'client' is the correct module name string for itself
        dispatcher.publishToNextModule(
          MODULE_NAME,
          eventName,
          eventData,
          { direction: 'up' }
        );
      } else {
        log('error', 
          '[ClientModule/MessageHandler] Dispatcher not available for propagation when no locationName specified.'
        );
      }
    }
    // Event considered handled (or attempted by client module).
  } else {
    // Not connected, propagate up for potential local handling (e.g., by StateManager).
    log('info', 
      '[ClientModule/MessageHandler] Not connected. Propagating user:locationCheck up.'
    );
    // A pickup the game reported offline stays exempt from the gate when it is pushed at connect.
    if (eventData?.locationName && (eventName === 'system:locationCheck' || eventData[GAME_REPORTED_FIELD] === true)) {
      messageHandlerSingleton._offlineGameReported.add(eventData.locationName);
    }
    if (dispatcher) {
      dispatcher.publishToNextModule(
        MODULE_NAME,
        eventName,
        eventData,
        { direction: 'up' }
      );
    } else {
      log('error', 
        '[ClientModule/MessageHandler] Dispatcher not available for propagation when not connected.'
      );
    }
  }
}

// New handler for user:itemCheck event
export async function handleUserItemCheckForClient(
  eventData,
  propagationOptions
) {
  log('info', 
    '[MessageHandler] handleUserItemCheckForClient received event:',
    eventData ? JSON.parse(JSON.stringify(eventData)) : 'undefined',
    'Propagation:',
    propagationOptions ? JSON.parse(JSON.stringify(propagationOptions)) : 'undefined'
  );
  
  // Access the dispatcher from the messageHandlerSingleton
  const dispatcher = messageHandlerSingleton._getDispatcher();
  log('info', '[MessageHandler] Dispatcher available:', !!dispatcher);
  log('info', '[MessageHandler] Connection status:', connection.isConnected());

  if (connection.isConnected()) {
    log('info', 
      '[ClientModule/MessageHandler] Handling user:itemCheck while connected.',
      eventData
    );
    if (eventData.itemName) {
      log('info', '[MessageHandler] Sending !getitem command for item:', eventData.itemName);
      
      // Send !getitem command to server
      const command = `!getitem ${eventData.itemName}`;
      const success = messageHandlerSingleton.sendMessage(command);
      
      if (success) {
        log('info', '[MessageHandler] Successfully sent !getitem command:', command);
      } else {
        log('warn', '[MessageHandler] Failed to send !getitem command:', command);
      }
    } else {
      log('info', 
        '[ClientModule/MessageHandler] user:itemCheck received with no specific itemName. Propagating for local handling.'
      );
      if (dispatcher) {
        dispatcher.publishToNextModule(
          MODULE_NAME,
          'user:itemCheck',
          eventData,
          { direction: 'up' }
        );
      } else {
        log('error', 
          '[ClientModule/MessageHandler] Dispatcher not available for propagation when no itemName specified.'
        );
      }
    }
    // Event considered handled (or attempted by client module).
  } else {
    // Not connected, propagate up for potential local handling (e.g., by StateManager).
    log('info', 
      '[ClientModule/MessageHandler] Not connected. Propagating user:itemCheck up.'
    );
    if (dispatcher) {
      dispatcher.publishToNextModule(
        MODULE_NAME,
        'user:itemCheck',
        eventData,
        { direction: 'up' }
      );
    } else {
      log('error', 
        '[ClientModule/MessageHandler] Dispatcher not available for propagation when not connected.'
      );
    }
  }
}
