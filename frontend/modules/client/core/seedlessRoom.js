/**
 * sdc-seedless-reconnect: is a SEEDLESS server still the room whose rules are loaded?
 *
 * A seeded room is its seed. A seedless server (RoomInfo.seed_name "") has none, so after a seedless room's rules
 * load the client keeps a record of what the server said about that room, and a reconnect is checked against it
 * (messageHandler: _startSeedlessVerify / _finishSeedlessVerify). What the record holds, and why each part:
 *
 * - serverAddress, slotName, game: the held-check identity (isHeldCheckRoom). Any change → today's path.
 * - checksum: RoomInfo.datapackage_checksums[game]; another world version → today's path, decided at RoomInfo.
 * - slotGame, slotData, locations: Connected's slot_info game, slot_data and missing ∪ checked (other options).
 * - placements: the scouted (location, item, player, flags) of every location. Measured live on upstream 0.6.9:
 *   two multidatas of one generated world with the same options send the SAME checksum, slot_data and location
 *   set; only the placements tell them apart. Every part is stable across a server restart of one multidata.
 *
 * In memory only: a page reload starts with no record, so its first connect is today's.
 */

/** JSON with object keys sorted, so equal values give equal text. */
export function stableJson(value) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableJson(v)).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
}

/** A 53-bit string hash (cyrb53) of the stable JSON: compact, and the same for equal values. */
export function digestOf(value) {
  const text = stableJson(value);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** The Connected-time signals of a room for its slot. */
export function connectedSignals(connected) {
  const slot = String(connected?.slot);
  return {
    slotGame: connected?.slot_info?.[slot]?.game ?? null,
    slotData: digestOf(connected?.slot_data ?? {}),
    locations: digestOf(
      [...new Set([...(connected?.missing_locations || []), ...(connected?.checked_locations || [])])].sort((a, b) => a - b)
    ),
  };
}

/** The scouted placements (messageHandler's scout entries), as one digest. */
export function placementsDigest(scouts) {
  return digestOf(
    (scouts || [])
      .map((s) => [s.locationId, s.itemId, s.player, s.flags ?? 0])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  );
}

/** RoomInfo's DataPackage checksum for `game`, or null. */
export function roomChecksum(roomInfo, game) {
  const value = roomInfo?.datapackage_checksums?.[game];
  return typeof value === 'string' && value ? value : null;
}

/**
 * At a RoomInfo: why this room cannot be the recorded one, or null when it may be (verify it at Connected).
 * `loadedDoc` is the rules document loaded now; it must still be the one the record was made with.
 */
export function roomInfoMismatch(record, { roomInfo, serverAddress, slotName, chosenGame, loadedDoc }) {
  const seed = roomInfo?.seed_name;
  if (seed !== undefined && seed !== null && seed !== '') return 'the server has a seed now';
  if (!serverAddress || String(serverAddress) !== String(record.serverAddress)) return 'another server address';
  if (!slotName || slotName !== record.slotName) return 'another slot name';
  if (chosenGame && chosenGame !== record.game) return 'another game was chosen';
  const games = (roomInfo?.games || []).filter((g) => typeof g === 'string' && g && g !== 'Archipelago');
  if (games.length > 0 && !games.includes(record.game)) return `the room no longer lists ${record.game}`;
  const checksum = roomChecksum(roomInfo, record.game);
  if (checksum && record.checksum && checksum !== record.checksum) return `${record.game}'s DataPackage checksum differs`;
  if (!loadedDoc || loadedDoc !== record.doc) return 'other rules are loaded now';
  return null;
}

/** At Connected: what differs from the record (slot game, slot_data, location set), or null. */
export function connectedMismatch(record, connected) {
  const now = connectedSignals(connected);
  if (now.slotGame !== record.slotGame) return `the slot plays ${now.slotGame ?? 'no known game'} now`;
  if (now.slotData !== record.slotData) return 'the slot data differs';
  if (now.locations !== record.locations) return "the slot's locations differ";
  return null;
}
