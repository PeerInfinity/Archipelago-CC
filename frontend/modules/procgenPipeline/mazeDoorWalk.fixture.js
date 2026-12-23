/**
 * Does a finished maze-only world keep its logic's word at the doors? `playMazeWorld` asks whether the goal can be taken;
 * this one asks, for the item sets a player can hold, three things of every room they can come into:
 *   early   an exit crossed while its rule in the world's file is false;
 *   broken  a location the rules call open that can't be walked to from the start;
 *   shutIn  an arrival (or the cell Reset Player uses) from which such a location can't be reached any more.
 * Rooms are walked with the maze's own `step` and joined as the player's warehouse joins them. A set's items stay as they
 * are during a walk: nothing is picked up on the way.
 */
import { buildWarehouse, arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { mazeSpawn } from '../mazeRoom/mazeArrival.js';
import {
    createState, step, getExitAt, mazeVisitedKey, worldInputs,
} from '../mazeRoom/mazeRoomEngine.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import '../mazeRoom/mazeRoomLibrary.js';

const P = '1';
const passes = (x, held) => evaluateRuleAgainstInventory(x?.access_rule ?? { rule: 'True_' }, held);
const reach = (from, next) => {
    const seen = new Set([from]);
    for (const k of seen) for (const n of next(k)) seen.add(n);
    return seen;
};

/**
 * @param {object} rulesJson
 * @param {{maxSets?: number}} [opts] the item sets are tried smallest first, up to this many
 * @returns {{early: string[], broken: string[], shutIn: string[], sets: number, refused: number}} `refused`: the doors with
 *   a false rule that a player stood beside and could not enter, the proof that shut doors were tried
 */
export function checkMazeDoors(rulesJson, { maxSets = 40 } = {}) {
    const regions = rulesJson.regions[P];
    const warehouse = buildWarehouse(rulesJson, P, substrateRegistry);
    const itemOf = new Map(Object.values(regions).flatMap((r) => (r.locations ?? []).map((l) => [l.name, l.item?.name ?? null])));
    const menu = rulesJson.start_regions?.[P]?.default?.[0] ?? 'Menu';
    const start = warehouse.has(menu) ? menu : regions[menu].exits[0].connected_region;
    const ruleOf = (region, exit) => regions[region].exits.find((e) => e.name === exit.exitName);
    const out = { early: new Set(), broken: new Set(), shutIn: new Set(), refused: new Set() };

    /** One room entered at a cell with these items: the locations stood on and the exits crossed. */
    const visit = (name, cell, held) => {
        const world = { ...warehouse.get(name).world, entrance: cell };
        const s0 = { ...createState(world), inventory: new Set(held.keys()) };
        const locations = new Set();
        const exits = new Set();
        const seen = new Set([mazeVisitedKey(s0)]);
        const walk = [s0];
        for (const s of walk) {
            const { x, y } = s.player_pos;
            const here = world.itemLocationNames?.get(`${x},${y}`);
            if (here) locations.add(here);
            const exit = s === s0 ? null : getExitAt(world, x, y);
            if (exit?.targetRegion) { exits.add(exit); continue; }
            for (const input of worldInputs(world)) {
                const next = step(world, s, input, held);
                if (!next) continue;
                // the cell come in by can be a door: stepped onto again, it is crossed
                const k = `${mazeVisitedKey(next)}${getExitAt(world, next.player_pos.x, next.player_pos.y) ? '!' : ''}`;
                if (seen.has(k)) continue;
                seen.add(k);
                walk.push(next);
            }
            for (const e of world.exits.values()) {
                if (Math.abs(e.x - x) + Math.abs(e.y - y) === 1 && !passes(ruleOf(name, e), held)) out.refused.add(`${name} (${e.x},${e.y})`);
            }
        }
        return { locations, exits };
    };

    const check = (got) => {
        const held = new Map();
        for (const l of got) if (itemOf.get(l)) held.set(itemOf.get(l), (held.get(itemOf.get(l)) ?? 0) + 1);
        const open = [...reach(menu, (r) => (regions[r]?.exits ?? []).filter((e) => passes(e, held)).map((e) => e.connected_region))]
            .flatMap((r) => (regions[r]?.locations ?? []).filter((l) => passes(l, held)).map((l) => l.name))
            .filter((l) => !got.has(l));
        const arrivals = new Map();
        const arrive = (name, { x, y }) => {
            const k = `${name} (${x},${y})`;
            if (!arrivals.has(k)) arrivals.set(k, { name, cell: { x, y }, next: null, locations: null });
            return k;
        };
        const first = arrive(start, warehouse.get(start).world.entrance);
        for (const here of arrivals.values()) {
            const { locations, exits } = visit(here.name, here.cell, held);
            here.locations = locations;
            here.next = [...exits].map((e) => {
                if (!passes(ruleOf(here.name, e), held)) out.early.add(`${here.name} (${e.x},${e.y}) -> ${e.targetRegion}`);
                const to = warehouse.get(e.targetRegion).world;
                const from = arrivedFromFor(warehouse, { sourceRegion: here.name, targetRegion: e.targetRegion, exitName: e.exitName });
                return arrive(e.targetRegion, mazeSpawn(to, from, e.targetRegion).spawnAt ?? to.entrance);
            });
            arrive(here.name, warehouse.get(here.name).world.entrance); // Reset Player
        }
        const walkable = (k) => new Set([...reach(k, (a) => arrivals.get(a).next)].flatMap((a) => [...arrivals.get(a).locations]));
        const fromStart = walkable(first);
        const promised = open.filter((l) => fromStart.has(l));
        for (const l of open) if (!fromStart.has(l)) out.broken.add(l);
        for (const k of arrivals.keys()) {
            const all = walkable(k);
            if (promised.some((l) => !all.has(l))) out.shutIn.add(k);
        }
        return promised;
    };

    const sets = new Map([['', new Set()]]);
    let tried = 0;
    for (const got of sets.values()) {
        if (tried === maxSets) break;
        tried += 1;
        for (const l of check(got)) {
            const more = new Set(got).add(l);
            const k = [...more].sort().join('|');
            if (!sets.has(k)) sets.set(k, more);
        }
    }
    return {
        early: [...out.early], broken: [...out.broken], shutIn: [...out.shutIn], sets: tried, refused: out.refused.size,
    };
}
