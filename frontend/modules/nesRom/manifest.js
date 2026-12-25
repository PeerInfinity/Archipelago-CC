/**
 * nesRom/manifest — the ROM's id tables and `<rom>.apmbx.json` (mailbox spec §3).
 *
 * Ids are dense from 1 and assigned BY NAME: with no previous manifest, each
 * table's names are sorted and numbered 1..n. With a previous manifest
 * (`opts.previous`), every name it lists keeps its id, a name it lists that
 * this world no longer has stays as a tombstone (`retired: true`, its id never
 * reused), and a new name takes the next free id (spec §3 stability rules).
 *
 *   regions   = the maze rooms (`preset_sidecars` keys; Menu is not a room)
 *   locations = every AP location (`regions[].locations[]`), with its room and AP id
 *   exits     = every exit tile, `<room>/<AP exit name>` (exitTable.js says why qualified)
 *   entrances = every (room, arrival cell) an exit or the start lands on
 *   items     = every AP item, `max_count` from `itempool_counts` (1 when absent)
 *   gates     = every distinct clearance rule, named by its canonical JSON
 *
 * `data_version` = CRC-32 of the canonical JSON (sorted keys, no whitespace) of
 * the six id tables (and S8's `tokens`, on a world with buttons).
 *
 * `rom_id` (⚖ the maintainer 2026-12-08, "Hash of name + world data") = the first 4
 * bytes, read big-endian, of SHA-1 over the byte string
 *
 *     utf8(game name) ‖ 0x00 ‖ packed world data
 *
 * where "packed world data" is exactly `packWorld(...).bytes`: the 32-byte
 * `APMZ` data header, room table, item table, entrance table, gate offset
 * table, bytecode, wall maps and overlays (packWorld.js § Data layout). It
 * does NOT include the 64-byte AP header (which carries rom_id itself, so
 * there is no circularity) and it does NOT include `data_version`: the packed
 * bytes hold ids, not names, so two worlds equal in every byte but naming
 * their regions/items differently share a rom_id and differ by data_version.
 * Nothing about where the world came from (preset path, seed, file name) is
 * hashed: a world built in the app and never written gets the id its preset
 * twin gets. `buildManifest` leaves `rom_id` null; `packWorld` sets it from
 * its own bytes through `romIdFor`, the one function a ROM builder calls too.
 */
import { canonicalJson, crc32, sha1, utf8 } from './hash.js';
import { clearanceRule } from './ruleBytecode.js';
import { obstacleRule, strikes, struckButtons } from './strikeTokens.js';
import { buildExitTable } from './exitTable.js';
import { sharedWorldOwnerAt, sidedOpeners } from '../mazeRoom/mazeRoomEngine.js';
import { otherPlayersItemId } from '../procgenCore/placedMazeItems.js';
import { PLACE_PREFIX } from './rememberedPlaces.js';
import { WorldRefusal } from './worldRefusal.js';

export const SPEC_VERSION = '1.0';
export const ID_TABLES = Object.freeze(['regions', 'locations', 'exits', 'entrances', 'items', 'gates']);

/**
 * Number `names` (strings) against a previous table. Returns entries `{id, name, retired?}` sorted by id.
 */
export function assignIds(names, previous = null) {
    const want = new Set(names);
    const out = [];
    let next = 1;
    for (const p of previous ?? []) {
        out.push(want.has(p.name) ? { id: p.id, name: p.name } : { id: p.id, name: p.name, retired: true });
        next = Math.max(next, p.id + 1);
    }
    const known = new Set(out.map((e) => e.name));
    for (const name of [...want].filter((n) => !known.has(n)).sort()) out.push({ id: next++, name });
    out.sort((a, b) => a.id - b.id);
    return out;
}

function idMap(table) {
    return new Map(table.filter((e) => !e.retired).map((e) => [e.name, e.id]));
}

/**
 * `rom_id` as an unsigned 32-bit integer: the big-endian read of the first 4
 * bytes of SHA-1(utf8(game) ‖ 0x00 ‖ packedBytes). `packedBytes` is the data
 * blob `packWorld` returns (never the AP header). The game name alone is not
 * an id: every procgen maze world is called "Procgen Maze".
 */
export function romIdFor(game, packedBytes) {
    if (typeof game !== 'string' || game.length === 0) throw new Error('romIdFor: game must be a non-empty string');
    if (!(packedBytes instanceof Uint8Array) || packedBytes.length === 0) {
        throw new Error('romIdFor: packedBytes must be the packed world data (a non-empty Uint8Array)');
    }
    const name = utf8(game);
    const msg = new Uint8Array(name.length + 1 + packedBytes.length);
    msg.set(name, 0);
    msg[name.length] = 0x00;
    msg.set(packedBytes, name.length + 1);
    const h = sha1(msg);
    return ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
}

/**
 * `data_version` of a manifest: CRC-32 over the canonical JSON of the six id tables, and (S8) the `tokens` table when
 * the world has one: a world without buttons hashes exactly as before.
 */
export function dataVersionOf(manifest) {
    const tables = {};
    for (const t of ID_TABLES) tables[t] = manifest[t];
    if (manifest.tokens?.length) tables.tokens = manifest.tokens;
    return crc32(canonicalJson(tables));
}

/**
 * S8: the TOKENS of a world, by name: every `holds` of a PLACED button (the maze's `heldTokens` derives only those).
 * A token is never an AP item: it is the world's stance (a button pressed now, or latched this visit), so a name that
 * is also an item is refused (the maze would add the token to the carried item; the ROM keeps them apart). S15: so is the
 * name of an event item (`events`), which is carried like one.
 */
export function worldTokens(rooms, items, events = new Set()) {
    const out = new Set();
    for (const [room, world] of rooms) {
        for (const id of world.buttons?.values() ?? []) {
            const token = world.buttonLib?.[id]?.holds;
            if (typeof token !== 'string' || token === '') continue;
            if (Object.hasOwn(items, token)) throw new WorldRefusal(`room ${room} button ${id} holds "${token}", which is also an AP item (not packed)`);
            if (events.has(token)) throw new WorldRefusal(`room ${room} button ${id} holds "${token}", which is also an event item (not packed)`);
            out.add(token);
        }
        for (const o of sidedOpeners(world)) out.add(openedToken(o.event));
        for (const { at, token } of struckButtons(world)) { // S20
            if (Object.hasOwn(items, token) || events.has(token)) throw new WorldRefusal(`room ${room} obstacle at ${at} activates "${token}", which is also an item (not packed)`);
            out.add(token);
        }
    }
    return [...out].sort();
}

/** S11: the token a key-side lock holds once opened this visit (the maze's `openerEvents`), named after its event. */
export const openedToken = (event) => `opened: ${event}`;

/**
 * S11: the events a world's obstacles report when they open, sorted: every event of a placed obstacle and every latching
 * button's (the maze's `obstacleEventsOpened`). Each is a CHECK: a manifest location with no cell, marked
 * `opens: 'event'` (where the host sends it; the session reads only that mark, never the name's shape). S14: so is each
 * place the maze page remembers (`rememberedPlaces.js`), marked `opens: 'memory'`.
 */
export function openEvents(rooms) {
    const out = new Set(latchEvents(rooms));
    for (const world of rooms.values()) {
        for (const name of world.places ?? []) out.add(name);
        for (const id of new Set(world.obstacles?.values() ?? [])) {
            const entry = world.obstacleLib?.[id];
            if (entry?.event) out.add(entry.event); // S20: a rope's or a pole's own
            for (const ev of entry?.events ?? []) out.add(ev.name);
        }
    }
    return [...out].sort();
}

/**
 * S9: the latch EVENT names of a world (`buttonLib[id].latch.event` of a placed button), sorted.
 */
export function latchEvents(rooms) {
    const out = new Set();
    for (const world of rooms.values()) {
        for (const id of world.buttons?.values() ?? []) {
            const ev = world.buttonLib?.[id]?.latch?.event;
            if (typeof ev === 'string' && ev !== '') out.add(ev);
        }
    }
    return [...out].sort();
}

/** S20: the events of other places that keep a struck obstacle open (its `opened_by`), sorted. */
function latchesFromElsewhere(rooms) {
    const out = new Set();
    for (const world of rooms.values()) for (const { entry } of strikes(world)) if (!entry.event && entry.opened_by) out.add(entry.opened_by);
    return [...out].sort();
}

export const hex32 = (n) => `0x${(n >>> 0).toString(16).padStart(8, '0')}`;

/**
 * The gate rule of every obstacle cell, per room: `Map<room, [{x, y, obstacleId, rule, key}]>`.
 */
export function obstacleGates(rooms) {
    const out = new Map();
    for (const [room, world] of rooms) {
        const list = [];
        for (const [pk, obstacleId] of world.obstacles) {
            const [x, y] = pk.split(',').map(Number);
            const rule = obstacleRule(world, obstacleId, `room ${room} obstacle ${obstacleId}`);
            list.push({ x, y, obstacleId, rule, key: canonicalJson(rule) });
        }
        out.set(room, list);
    }
    return out;
}

/**
 * Build the manifest of a read world (`worldInput.readMazeRules`).
 * @returns {{ manifest, ids: {regions, locations, exits, entrances, items, gates}: Map<name, id>, exitTable, gatesByRoom, locationCells }}
 */
export function buildManifest(input, opts = {}) {
    const prev = opts.previous ?? null;
    const { rooms, regions, items, itempoolCounts } = input;

    // S9: every region (a shared world's members included), in sidecar order
    const carrierOf = (r) => input.carrier?.get(r) ?? r;
    const regionTable = assignIds(input.regionOrder ?? [...rooms.keys()], prev?.regions);
    const regionIds = idMap(regionTable);

    // locations: AP's list, each found on exactly one room cell
    const cells = new Map();
    for (const [room, world] of rooms) {
        for (const [pk, locName] of world.itemLocationNames ?? []) {
            if (cells.has(locName)) throw new WorldRefusal(`location ${locName} sits on two cells`);
            const [x, y] = pk.split(',').map(Number);
            cells.set(locName, { room, x, y, item: world.items.get(pk) });
        }
    }
    const openers = openEvents(rooms);
    const openerSet = new Set(openers.filter((n) => !cells.has(n)));
    const places = new Set([...rooms.values()].flatMap((world) => [...(world.places ?? [])]));
    for (const n of [...cells.keys(), ...Object.keys(items), ...Object.values(regions).flatMap((r) => (r.locations ?? []).map((l) => l.name))]) {
        if (places.has(n)) throw new WorldRefusal(`"${n}" is an AP name and the name of a remembered place`);
    }
    const openerRoom = new Map(); // the world (its carrier) an opener check belongs to when AP names no region for it
    for (const [room, world] of rooms) for (const n of openEvents(new Map([[room, world]]))) if (!openerRoom.has(n)) openerRoom.set(n, room);
    const apLocations = new Map();
    for (const [region, r] of Object.entries(regions)) {
        for (const l of r.locations ?? []) {
            const cell = cells.get(l.name);
            // S9: an AP EVENT location (id null) on NO cell (a latch's event) is not a ROM location: the AP state carries its
            // event item, which the host sends through the ring (manifest `event`). One ON a cell is an event pickup, a
            // location with no AP id as before (topdown's "Chalice Home").
            if (openerSet.has(l.name)) { openerRoom.set(l.name, region); continue; } // S11: a check with no cell (below)
            if (!cell && (l.id === null || l.id === undefined)) continue;
            if (!cell && !rooms.has(carrierOf(region))) continue; // a check in a room of another kind is not the ROM's
            if (!cell) throw new WorldRefusal(`AP location ${l.name} (region ${region}) has no cell in any room`);
            if (carrierOf(region) !== cell.room) throw new WorldRefusal(`location ${l.name} is in region ${region} but on a cell of ${cell.room}`);
            // S9: in a shared world the cell's owner (when it names one) is the location's region
            const owner = sharedWorldOwnerAt(rooms.get(cell.room), cell.x, cell.y);
            if (owner !== null && owner !== region) throw new WorldRefusal(`location ${l.name} is in region ${region} but on a cell ${owner} owns`);
            cell.region = region;
            apLocations.set(l.name, { region, ap_id: l.id, item: l.item?.name ?? null, player: l.item?.player });
        }
    }
    for (const name of cells.keys()) {
        if (!apLocations.has(name)) throw new WorldRefusal(`cell location ${name} is not an AP location`);
    }
    const locationTable = assignIds([...apLocations.keys(), ...openerSet], prev?.locations);

    // S9: the latch EVENTS (a press carried from an earlier visit, ⚖ the maintainer 2026-12-14 31a25dc5; planner ruling
    // Q2 (a)) are local items after the AP items: the AP snapshot carries the event by name, as it carries an item, and
    // the host sends it through the ring. Never an AP item, a location, a loc bit or a menu entry (manifest `event`).
    // S11: every opener event is one, also when AP lists it among its items: its item is never drawn or listed.
    // S20: so is the event of ANOTHER place that keeps a pole struck (`opened_by`), when AP does not list it and no room here
    // reports it: striking the pole reports nothing.
    const events = [...new Set([...openers.filter((n) => !cells.has(n)), ...latchesFromElsewhere(rooms).filter((n) => !Object.hasOwn(items, n))])];
    const itemTable = assignIds([...new Set([...Object.keys(items), ...events])], prev?.items);
    const eventSet = new Set(events);
    const itemIds = idMap(itemTable);

    const exitTable = buildExitTable(rooms, regions, input.carrier, input.outside);
    const exitTableNames = assignIds(exitTable.exits.map((e) => e.name), prev?.exits);
    const entranceTable = assignIds(exitTable.entrances.map((e) => e.name), prev?.entrances);
    const entranceIds = idMap(entranceTable);

    const gatesByRoom = obstacleGates(rooms);
    const ruleByKey = new Map();
    for (const list of gatesByRoom.values()) for (const g of list) ruleByKey.set(g.key, g.rule);
    // S9: an entry gate's clearance is a gate too (an obstacle that may be placed on no cell)
    for (const [room, world] of rooms) {
        for (const gate of world.entryGates?.values() ?? []) {
            if (gate === null) continue;
            const rule = clearanceRule(world.obstacleLib?.[gate], `room ${room} entry gate ${gate}`);
            const key = canonicalJson(rule);
            if (!ruleByKey.has(key)) ruleByKey.set(key, rule);
        }
    }
    // S22: of two locks on one cell, the key-side one's own rule is a gate of no cell (asked where the player stands)
    for (const world of rooms.values()) {
        for (const { rule } of sidedOpeners(world)) if (rule && !ruleByKey.has(canonicalJson(rule))) ruleByKey.set(canonicalJson(rule), rule);
    }
    // S17: a pull's clearance is a gate of no cell (its trap asks it)
    for (const [room, world] of rooms) {
        for (const p of world.pulls ?? []) {
            const rule = clearanceRule(world.obstacleLib[p.gate], `room ${room} pull ${p.gate}`);
            const key = canonicalJson(rule);
            if (!ruleByKey.has(key)) ruleByKey.set(key, rule);
        }
    }
    const prevGates = prev?.gates?.map((g) => ({ id: g.id, name: canonicalJson(g.rule) }));
    const gateTable = assignIds([...ruleByKey.keys()], prevGates);
    const prevGateRule = new Map((prev?.gates ?? []).map((g) => [g.id, g.rule]));

    const completion = input.completion;
    let goalItem = 0;
    if (completion?.type === 'item_check') {
        goalItem = itemIds.get(completion.item) ?? 0;
        if (!goalItem) throw new WorldRefusal(`goal item ${completion.item} is not an AP item`);
    }

    const exitByName = new Map(exitTable.exits.map((e) => [e.name, e]));
    const entranceByName = new Map(exitTable.entrances.map((e) => [e.name, e]));
    const manifest = {
        spec: SPEC_VERSION,
        game: input.game,
        rom_id: null, // set by packWorld from the packed bytes (romIdFor)
        data_version: null,
        start_entrance: entranceIds.get(exitTable.start),
        goal: completion?.type === 'item_check' ? { kind: 'item', item: goalItem } : { kind: completion?.type ?? 'none' },
        regions: regionTable,
        locations: locationTable.map((e) => (e.retired ? e : openerSet.has(e.name) ? {
            ...e, region: regionIds.get(openerRoom.get(e.name)), ap_id: null,
            ...(places.has(e.name) ? { opens: 'memory', place: e.name.slice(PLACE_PREFIX.length) } : { opens: 'event' }),
        } : {
            ...e,
            region: regionIds.get(apLocations.get(e.name).region),
            ap_id: apLocations.get(e.name).ap_id,
        })),
        exits: exitTableNames.map((e) => (e.retired ? e : {
            ...e,
            region: regionIds.get(exitByName.get(e.name).region),
            vanilla_entrance: exitByName.get(e.name).outside ? 0 : entranceIds.get(exitByName.get(e.name).entrance),
        })),
        entrances: entranceTable.map((e) => (e.retired ? e : { ...e, region: regionIds.get(entranceByName.get(e.name).region) })),
        items: itemTable.map((e) => (e.retired ? e : {
            ...e,
            max_count: Number.isInteger(itempoolCounts[e.name]) && itempoolCounts[e.name] > 0 ? itempoolCounts[e.name] : 1,
            ...(eventSet.has(e.name) ? { event: true } : {}),
        })),
        gates: gateTable.map((e) => (e.retired ? { id: e.id, rule: prevGateRule.get(e.id), retired: true }
            : { id: e.id, rule: ruleByKey.get(e.name) })),
        persist: [],
    };
    // S8: the tokens (ids 1..n; in the bytecode item_count + id), only on a world that places a button
    const tokenTable = assignIds(worldTokens(rooms, items, eventSet), prev?.tokens);
    if (tokenTable.length) manifest.tokens = tokenTable;
    manifest.data_version = hex32(dataVersionOf(manifest));

    const ids = {
        regions: regionIds,
        locations: idMap(locationTable),
        exits: idMap(exitTableNames),
        entrances: entranceIds,
        items: itemIds,
        gates: idMap(gateTable),
        tokens: idMap(tokenTable),
    };
    // what each location grants with no host: the AP item when it is this player's own, nothing for another player's.
    // The cell already holds the placed item (`worldInput`); a cell that holds anything else is refused.
    const locationCells = new Map();
    for (const [name, cell] of cells) {
        const ap = apLocations.get(name);
        const own = ap.player === undefined || String(ap.player) === input.player;
        if (cell.item !== (own ? ap.item : otherPlayersItemId(ap.item))) {
            throw new WorldRefusal(`location ${name} holds ${ap.item} in AP but ${cell.item} on its cell`);
        }
        const vanilla = own ? itemIds.get(ap.item) : 0;
        if (own && !vanilla) throw new WorldRefusal(`location ${name}'s item ${ap.item} is not an AP item`);
        locationCells.set(name, { ...cell, room: cell.region ?? cell.room, id: ids.locations.get(name), vanillaItem: vanilla });
    }
    return { manifest, ids, exitTable, gatesByRoom, locationCells };
}

/** The manifest as `<rom>.apmbx.json` text (canonical: stable bytes). */
export function manifestJson(manifest) {
    return canonicalJson(manifest);
}
