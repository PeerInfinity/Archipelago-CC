/**
 * nesRom/worldInput — read a rules.json (one player) into what the converter
 * needs: the rooms, each deserialized by the maze's OWN `deserializeMazeWorld`
 * (never a second reader), and the AP tables beside them.
 *
 * ⛓ SHARED LEVEL WORLD (S9, engine 0.9.0): a Seedling level is one maze world that several AP regions share. Its
 * payload rides on ONE region's sidecar (the CARRIER), whose `shared_world` names every member and owns each cell; the
 * other members carry only `shared_world: <key>`. `rooms` holds each WORLD once, under its carrier's name (so every
 * per-world pass, the manifest's cells and gates, the art, the item actions and the blocks, sees it once); `carrier`
 * maps every region (members included, a plain room to itself) to the name its world is under; `regionOrder` is every
 * region in sidecar order (the manifest's region ids). A member whose key names no carrier, or a carrier whose
 * `shared_world.regions` leaves out a member, is refused by name.
 *
 * ⛓ OBSTACLE MEMORY: the maze page's `memory` marks become named places here (`rememberedPlaces.js`), for every later pass.
 *
 * ⛓ "THAT ROOM IS IN LOGIC": a lock's `CanReachRegion` is written out as an item rule here (`reachedRegions.js`), for every later pass.
 *
 * ⛓ SHUFFLED ITEMS (S13): each cell holds the item AP placed there (`procgenCore/placedMazeItems.js`, the function the
 * app's play side uses), so every later pass, the JS reference included, sees the placed item.
 */
import { rulesWithPlacedMazeItems } from '../procgenCore/placedMazeItems.js';
import { writeOutReachedRegions } from './reachedRegions.js';
import { readRoomWithPlaces } from './rememberedPlaces.js';
import { WorldRefusal } from './worldRefusal.js';

/**
 * @returns {{ game, player, sidecars: {room: sidecar}, rooms: Map<carrier, world>, carrier: Map<region, carrier>,
 *   regionOrder: string[], outside: Map<region, sidecar>, regions, items, itempoolCounts, completion }}
 */
export function readMazeRules(document, player = '1') {
    const p = String(player);
    const rules = rulesWithPlacedMazeItems(document, p);
    const sidecars = rules?.preset_sidecars?.[p];
    if (!sidecars || typeof sidecars !== 'object') throw new WorldRefusal(`rules carry no preset_sidecars for player ${p}`);
    const rooms = new Map();
    const carrier = new Map();
    const byKey = new Map(); // shared_world key → carrier name
    const members = [];
    const outside = new Map(); // region → its sidecar, a room of another kind: the app plays it in its own panel
    for (const [name, sidecar] of Object.entries(sidecars)) {
        if (sidecar?.substrate !== 'maze') { outside.set(name, sidecar); continue; }
        if (sidecar?.playable_payload === undefined && typeof sidecar?.shared_world === 'string') { members.push([name, sidecar.shared_world]); continue; }
        const world = readRoomWithPlaces(sidecar.playable_payload, name);
        rooms.set(name, world);
        carrier.set(name, name);
        if (world.sharedWorld) {
            if (!world.sharedWorld.regions.includes(name)) throw new WorldRefusal(`room ${name} carries shared world "${world.sharedWorld.key}" but is not one of its regions`);
            if (byKey.has(world.sharedWorld.key)) throw new WorldRefusal(`shared world "${world.sharedWorld.key}" is carried by ${byKey.get(world.sharedWorld.key)} and ${name}`);
            byKey.set(world.sharedWorld.key, name);
        }
    }
    for (const [name, key] of members) {
        const c = byKey.get(key);
        if (c === undefined) throw new WorldRefusal(`region ${name} names shared world "${key}", which no sidecar carries`);
        if (!rooms.get(c).sharedWorld.regions.includes(name)) throw new WorldRefusal(`region ${name} names shared world "${key}", whose regions leave it out`);
        carrier.set(name, c);
    }
    for (const c of byKey.values()) {
        for (const r of rooms.get(c).sharedWorld.regions) {
            if (carrier.get(r) !== c) throw new WorldRefusal(`shared world "${rooms.get(c).sharedWorld.key}" names region ${r}, which has no sidecar naming it`);
        }
    }
    writeOutReachedRegions(rooms, rules, p);
    return {
        game: rules.game_name,
        player: p,
        sidecars,
        rooms,
        carrier,
        regionOrder: Object.keys(sidecars).filter((n) => !outside.has(n)),
        outside,
        regions: rules.regions?.[p] ?? {},
        items: ownItems(rules, p),
        itempoolCounts: rules.itempool_counts?.[p] ?? {},
        completion: rules.game_info?.[p]?.completion_condition ?? null,
    };
}

/**
 * The slot's item table without the rows a connected room's document has only because another player's item is placed
 * here (`client/core/localRulesOverlay.js` adds them): a name placed for another player and in no count of this slot's
 * pool. The player can never hold one, so it gets no id and no pause menu place, and the file of the same room, which
 * has no such row, makes the same ROM. An item of this player that lies only in another player's world is in the counts,
 * and stays. A document without counts cannot tell the two apart: there every row stays.
 */
function ownItems(rules, p) {
    const items = rules.items?.[p] ?? {};
    const counts = rules.itempool_counts?.[p];
    if (!counts) return items;
    const others = new Set();
    const own = new Set(rules.starting_items?.[p] ?? []);
    for (const region of Object.values(rules.regions?.[p] ?? {})) {
        for (const { item } of region.locations ?? []) {
            if (item?.name) (item.player === undefined || String(item.player) === p ? own : others).add(item.name);
        }
    }
    return Object.fromEntries(Object.entries(items).filter(([name]) => counts[name] !== undefined || own.has(name) || !others.has(name)));
}

/** The maze world a region plays in (its carrier's; a plain room's own). */
export function worldOf(input, region) {
    return input.rooms.get(input.carrier?.get(region) ?? region);
}

/** The AP region that owns cell (x, y) of a shared world, or null ('.', or not shared). */
export { sharedWorldOwnerAt } from '../mazeRoom/mazeRoomEngine.js';
