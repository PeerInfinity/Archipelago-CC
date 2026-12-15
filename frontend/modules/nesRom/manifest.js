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
 * `rom_id` (⚖ Robert 2026-12-08, "Hash of name + world data") = the first 4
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
import { buildExitTable } from './exitTable.js';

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
 * is also an item is refused (the maze would add the token to the carried item; the ROM keeps them apart).
 */
export function worldTokens(rooms, items) {
    const out = new Set();
    for (const [room, world] of rooms) {
        for (const id of world.buttons?.values() ?? []) {
            const token = world.buttonLib?.[id]?.holds;
            if (typeof token !== 'string' || token === '') continue;
            if (Object.hasOwn(items, token)) throw new Error(`nesRom manifest: room ${room} button ${id} holds "${token}", which is also an AP item (not packed)`);
            out.add(token);
        }
    }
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
            const rule = clearanceRule(world.obstacleLib?.[obstacleId], `room ${room} obstacle ${obstacleId}`);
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

    const regionTable = assignIds([...rooms.keys()], prev?.regions);
    const regionIds = idMap(regionTable);

    // locations: AP's list, each found on exactly one room cell
    const cells = new Map();
    for (const [room, world] of rooms) {
        for (const [pk, locName] of world.itemLocationNames ?? []) {
            if (cells.has(locName)) throw new Error(`nesRom manifest: location ${locName} sits on two cells`);
            const [x, y] = pk.split(',').map(Number);
            cells.set(locName, { room, x, y, item: world.items.get(pk) });
        }
    }
    const apLocations = new Map();
    for (const [region, r] of Object.entries(regions)) {
        for (const l of r.locations ?? []) {
            const cell = cells.get(l.name);
            if (!cell) throw new Error(`nesRom manifest: AP location ${l.name} (region ${region}) has no cell in any room`);
            if (cell.room !== region) throw new Error(`nesRom manifest: location ${l.name} is in region ${region} but on a cell of ${cell.room}`);
            apLocations.set(l.name, { region, ap_id: l.id, item: l.item?.name ?? null, player: l.item?.player });
        }
    }
    for (const name of cells.keys()) {
        if (!apLocations.has(name)) throw new Error(`nesRom manifest: cell location ${name} is not an AP location`);
    }
    const locationTable = assignIds([...apLocations.keys()], prev?.locations);

    const itemTable = assignIds(Object.keys(items), prev?.items);
    const itemIds = idMap(itemTable);

    const exitTable = buildExitTable(rooms, regions);
    const exitTableNames = assignIds(exitTable.exits.map((e) => e.name), prev?.exits);
    const entranceTable = assignIds(exitTable.entrances.map((e) => e.name), prev?.entrances);
    const entranceIds = idMap(entranceTable);

    const gatesByRoom = obstacleGates(rooms);
    const ruleByKey = new Map();
    for (const list of gatesByRoom.values()) for (const g of list) ruleByKey.set(g.key, g.rule);
    const prevGates = prev?.gates?.map((g) => ({ id: g.id, name: canonicalJson(g.rule) }));
    const gateTable = assignIds([...ruleByKey.keys()], prevGates);
    const prevGateRule = new Map((prev?.gates ?? []).map((g) => [g.id, g.rule]));

    const completion = input.completion;
    let goalItem = 0;
    if (completion?.type === 'item_check') {
        goalItem = itemIds.get(completion.item) ?? 0;
        if (!goalItem) throw new Error(`nesRom manifest: goal item ${completion.item} is not an AP item`);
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
        locations: locationTable.map((e) => (e.retired ? e : {
            ...e,
            region: regionIds.get(apLocations.get(e.name).region),
            ap_id: apLocations.get(e.name).ap_id,
        })),
        exits: exitTableNames.map((e) => (e.retired ? e : {
            ...e,
            region: regionIds.get(exitByName.get(e.name).region),
            vanilla_entrance: entranceIds.get(exitByName.get(e.name).entrance),
        })),
        entrances: entranceTable.map((e) => (e.retired ? e : { ...e, region: regionIds.get(entranceByName.get(e.name).region) })),
        items: itemTable.map((e) => (e.retired ? e : {
            ...e,
            max_count: Number.isInteger(itempoolCounts[e.name]) && itempoolCounts[e.name] > 0 ? itempoolCounts[e.name] : 1,
        })),
        gates: gateTable.map((e) => (e.retired ? { id: e.id, rule: prevGateRule.get(e.id), retired: true }
            : { id: e.id, rule: ruleByKey.get(e.name) })),
        persist: [],
    };
    // S8: the tokens (ids 1..n; in the bytecode item_count + id), only on a world that places a button
    const tokenTable = assignIds(worldTokens(rooms, items), prev?.tokens);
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
    // the vanilla item of each location: the AP item when it is this player's own
    const locationCells = new Map();
    for (const [name, cell] of cells) {
        const ap = apLocations.get(name);
        const own = ap.player === undefined || String(ap.player) === input.player;
        if (own && ap.item !== cell.item) {
            throw new Error(`nesRom manifest: location ${name} holds ${ap.item} in AP but ${cell.item} on its cell`);
        }
        const vanilla = own ? itemIds.get(cell.item) : 0;
        if (own && !vanilla) throw new Error(`nesRom manifest: location ${name}'s item ${cell.item} is not an AP item`);
        locationCells.set(name, { ...cell, id: ids.locations.get(name), vanillaItem: vanilla });
    }
    return { manifest, ids, exitTable, gatesByRoom, locationCells };
}

/** The manifest as `<rom>.apmbx.json` text (canonical: stable bytes). */
export function manifestJson(manifest) {
    return canonicalJson(manifest);
}
