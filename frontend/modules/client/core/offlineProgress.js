// client/core/offlineProgress.js
//
// Offline progress at connect (sdc-offline-progress-op1; per the offline-progress design and
// The maintainer's answers, 2026-11-21).
//
// Offline, a check reaches only the state manager. At connect the client loses it twice: the
// connect flow's own rules reload, then the `Connected` reset. So a RECORD is captured at
// `RoomInfo` (before both): the loaded document's identity and the ID-bearing locations it
// had checked, in the order they were checked. When the room is that document's own (exact
// seed + slot + game, + the player's name when the document names one), they are sent without
// asking (⚖ the maintainer 2026-12-16), the goal included. They go through the ordinary
// check path (the out-of-logic gate included) in PASSES: what is in logic now, then again on
// each ReceivedItems (our own items come back), never one that is out of logic.
// A mismatched seed, another player's document and a seedless document are never sent.
// captureRecord is the one place that decides which checks enter a record.
// Nothing here persists: the record lives in this page session only.
//
// Pure functions only: messageHandler.js holds the state and does the sending.

import { deriveUpstreamGoal } from './upstreamGoal.js';

/** The originator a pushed check carries. */
export const OFFLINE_ORIGINATOR = 'OfflineProgress';

/** ID-less events a runtime collects when the player does something (stateManager/core/eventKinds.js), the goal apart. */
const OPENED_EVENT_KINDS = new Set(['game_state', 'substrate_state']);

const present = (v) => v !== undefined && v !== null && v !== '';

/** A server/rules location id that names a real location (0 and null are "none", as the send filter treats them). */
const realId = (id) => present(id) && Number(id) !== 0 && !Number.isNaN(Number(id));

/** Identity key of a record (one record per document identity). */
export function recordKey(record) {
  return `${record.seedName}|${record.slot}|${record.game}`;
}

/**
 * The record for the loaded document, or null when there is nothing to send: a seedless
 * document (it describes no room), no player, no game, or no ID-bearing location checked.
 *
 * @param {object|null} doc - the loaded rules document (getLastRawJsonData().rawJsonData)
 * @param {string|number|null} player - the loaded player (selectedPlayerInfo.playerId)
 * @param {Iterable<string>} checkedNames - the state manager's checked locations, in check order
 * @param {Set<string>} [gameReported] - names the GAME reported while offline (reportedByGame / system:)
 */
export function captureRecord(doc, player, checkedNames, gameReported = new Set()) {
  if (!doc || !present(player) || !present(doc.seed_name)) return null;
  const p = String(player);
  const game = doc.world?.[p]?.game;
  if (!game) return null;
  const ids = new Map();
  const opened = new Set();
  for (const region of Object.values(doc.regions?.[p] || {})) {
    for (const location of region?.locations || []) {
      if (location?.name) ids.set(location.name, location.id);
      if (OPENED_EVENT_KINDS.has(location?.event_kind)) opened.add(location.name);
    }
  }
  const goalLocation = deriveUpstreamGoal(doc, p).goal?.location ?? null;
  const names = [];
  for (const name of checkedNames || []) {
    if (names.includes(name)) continue;
    if (realId(ids.get(name)) || name === goalLocation) names.push(name);
  }
  if (names.length === 0) return null;
  return {
    seedName: String(doc.seed_name),
    slot: p,
    game,
    playerName: doc.player_names?.[p] ?? null,
    goalLocation,
    names,
    // What the player opened or learned (the server does not know it): the checks behind it are in logic only with it.
    opened: [...new Set(checkedNames || [])].filter((n) => opened.has(n)),
    reportedByGame: new Set(names.filter((n) => gameReported.has(n))),
    started: false, // whether its sending has started (messageHandler._startOfflineProgress)
  };
}

/** `fresh` folded into `kept` (same identity): kept names first, in order, then the new ones; whether kept's sending had started stays. */
export function mergeRecord(kept, fresh) {
  if (!kept) return fresh;
  if (!fresh) return kept;
  const names = [...kept.names];
  for (const n of fresh.names) if (!names.includes(n)) names.push(n);
  return {
    ...kept,
    playerName: kept.playerName ?? fresh.playerName,
    goalLocation: kept.goalLocation ?? fresh.goalLocation,
    names,
    opened: [...new Set([...(kept.opened ?? []), ...(fresh.opened ?? [])])],
    reportedByGame: new Set([...kept.reportedByGame, ...fresh.reportedByGame]),
  };
}

/**
 * Whether the record is this connection's own: the room's seed, the connected slot, that
 * slot's game, and (when both name one) the same player name. Anything else is never sent.
 *
 * @param {object} record
 * @param {{seedName: string|null, slot: number|string, slotInfo: object}} room
 */
export function matchesRoom(record, { seedName, slot, slotInfo }) {
  if (!record || !present(seedName) || !present(record.seedName)) return false;
  if (String(seedName) !== record.seedName) return false;
  if (!present(slot) || String(slot) !== record.slot) return false;
  const info = slotInfo?.[String(slot)];
  if (!info?.game || info.game !== record.game) return false;
  if (record.playerName && info.name && info.name !== record.playerName) return false;
  return true;
}

/**
 * Sorts the record's names against the room.
 *
 * @param {object} record
 * @param {object} room
 * @param {Map<string, number>} room.roomIds - Connected's name -> server id (missing + checked)
 * @param {Set<number>} room.checkedIds - ids the server has checked (Connected + RoomUpdates)
 * @param {boolean} room.goalReportable - the record's goal location is this connection's goal-kind one
 * @returns {{pending: Array<{name: string, id: number|null, reportedByGame: boolean, goal: boolean}>,
 *   done: string[], unknown: string[], idless: string[]}}
 *   pending: still to send, in check order; done: already on the server; unknown: this room has no
 *   such location (the server would ignore it); idless: a goal the client does not report here.
 */
export function classifyRecord(record, { roomIds, checkedIds, goalReportable = false }) {
  const out = { pending: [], done: [], unknown: [], idless: [] };
  for (const name of record?.names || []) {
    const reportedByGame = record.reportedByGame?.has(name) === true;
    if (roomIds?.has(name)) {
      const id = roomIds.get(name);
      if (checkedIds?.has(id)) out.done.push(name);
      else out.pending.push({ name, id, reportedByGame, goal: false });
    } else if (name === record.goalLocation) {
      if (goalReportable) out.pending.push({ name, id: null, reportedByGame, goal: true });
      else out.idless.push(name);
    } else {
      out.unknown.push(name);
    }
  }
  return out;
}

/**
 * One pass: the pending checks to send now, in check order with the goal last. A check is
 * sent when the game reported it (exempt from the gate, as while connected) or the state
 * manager says it is reachable; never one already sent on this connection.
 *
 * @param {Array} pending - classifyRecord().pending
 * @param {{reachability: object, inFlight: Set<string>}} state
 */
export function pickPass(pending, { reachability, inFlight }) {
  const ready = (e) =>
    !inFlight?.has(e.name) &&
    (e.reportedByGame || reachability?.[e.name] === 'reachable' || reachability?.[e.name] === 'checked');
  const picked = (pending || []).filter(ready);
  return [...picked.filter((e) => !e.goal), ...picked.filter((e) => e.goal)];
}

/**
 * The pending checks that hold the goal back. ⚖ the maintainer 2026-12-16: the goal is sent only after the server has
 * confirmed the other offline checks that are in logic; sent earlier, a connection that drops in between leaves a
 * finished game with checks missing.
 *
 * A check holds the goal while it is in logic and not confirmed (a confirmed one is not pending). It stops
 * - when it is out of logic, or the gate refused it; or
 * - as the one exception, when it was sent again and the server has answered a question asked AFTER that
 *   (`answered`), and `limitMs` later it is still not confirmed: the connection is alive and the server does not take
 *   this check. Without that answer it goes on holding: the connection may be dead, and its end ends the wait.
 *
 * @param {Array} pending - classifyRecord().pending
 * @param {{reachability: object, tries: Map<string, {at: number, refused?: boolean, againAt?: number,
 *   answered?: boolean}>, now: number, limitMs: number}} state
 */
export function checksHoldingGoal(pending, { reachability, tries, now, limitMs }) {
  return (pending || []).filter((e) => {
    if (e.goal) return false;
    const t = tries?.get(e.name);
    if (t?.refused) return false;
    if (t) return !(t.answered && now - t.againAt >= limitMs);
    return e.reportedByGame || reachability?.[e.name] === 'reachable' || reachability?.[e.name] === 'checked';
  });
}
