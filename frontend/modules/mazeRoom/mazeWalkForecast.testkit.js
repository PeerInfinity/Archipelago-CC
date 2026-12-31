/**
 * For the rows of `mazeWalkForecast`: visits and whole queues in the committed Seedling playthrough maze, planned beforehand, and played
 * by the real panel in Bot blocks of the Loops queue (`loopModeRig.testkit.js`).
 */
import { expect, vi } from 'vitest';
import { makeRig, withMana } from '../nesMaze/loopModeRig.testkit.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { allItems, regionOf, staticDataOf } from './botInMaze.testkit.js';
import { exitsByTheRules } from './mazeLevelLegs.js';
import { withLockPlaces } from './mazeLockPlace.js';
import { substrateRegistryEntry as mazeEntry } from './mazeRoomLibrary.js';
import { stepPrice } from './mazeStepCharge.js';
import { forecastVisit } from './mazeWalkForecast.js';
import { isShutIn, namedExit } from './mazeWalkGoals.js';
import { regions, rules } from './playthroughMaze.testkit.js';

export const RULES = withMana(rules);
substrateRegistry.clear();
substrateRegistry.register(mazeEntry);
export const WAREHOUSE = buildWarehouse(RULES, '1', substrateRegistry);
/** The rooms of `rules`, a changed copy of RULES. */
export const roomsOf = (rules) => buildWarehouse(rules, '1', new Map([[mazeEntry.id, mazeEntry]]));
export const HELD = allItems(), STATIC = staticDataOf(RULES);

export const worldOf = (region) => WAREHOUSE.get(region).world;
/** The move by the first exit there that is not shut in; `anyExit`: it names none. */
export const move = (from, to) => {
    const at = (e) => namedExit(worldOf(from), { sourceRegion: from, destinationRegion: to, exitUsed: e.name });
    const exit = regions[from].exits.find((e) => e.connected_region === to && !(at(e) && isShutIn(worldOf(from), at(e))));
    return { type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: exit.name };
};
export const anyExit = (from, to) => ({ ...move(from, to), exitUsed: null });
export const check = (locationName) => ({ type: 'locationCheck', sourceRegion: regionOf(locationName), locationName });
/** A visit that begins where `door` (null: the start of a loop) leads; the rules over all items. */
export const visit = (door, region, entries, more = {}) => {
    const inventory = new Map(Object.entries(more.held ?? HELD));
    const snap = { inventory: Object.fromEntries(inventory), checkedLocations: [], flags: [], events: [] };
    // as the panel makes it
    const holds = withLockPlaces(evaluateRule, (context) => createSnapshotInterface(snap, STATIC, context), (name) => STATIC.locations.get(name) ?? null, () => worldOf(region));
    return { world: worldOf(region), region, arrivedFrom: door && arrivedFromFor(WAREHOUSE, door), entries, inventory, evaluateRule: holds, exitsOf: (part) => exitsByTheRules(STATIC.regions, part), ...more };
};
/** The forecast to its end; `stops`: after a search, `within`: in one. */
export const run = (v) => { const g = forecastVisit(v); let r = g.next(), stops = 0, within = 0; while (!r.done) { if (r.value === true) within += 1; else stops += 1; r = g.next(); } return Object.assign(r.value, { stops, within }); };
/** The steps of every entry of a queue, visit by visit; each level begins behind the exit the walk before it took, the first in `start`. */
export function plan(entries, start = entries[0].sourceRegion) {
    const visits = [];
    for (const e of entries) {
        if (visits.length > 0 && worldOf(e.sourceRegion) === worldOf(visits.at(-1)[0].sourceRegion)) visits.at(-1).push(e);
        else visits.push([e]);
    }
    let door = null;
    return visits.flatMap((own) => {
        const { rows, exit } = run(visit(door, door?.targetRegion ?? start, own)), last = own.at(-1);
        if (last.type === 'regionMove') door = { sourceRegion: last.sourceRegion, targetRegion: last.destinationRegion, exitName: exit?.exitName ?? last.exitUsed };
        return rows.map((steps) => ({ steps, world: worldOf(own[0].sourceRegion) }));
    });
}
/** A queue as Loops keeps it: no moves between two parts of one level. */
export const outer = (entries) => entries.filter((e) => e.type !== 'regionMove' || worldOf(e.sourceRegion) !== worldOf(e.destinationRegion));
export const route = (...stops) => stops.slice(1).map((to, i) => (regions[to] ? move(stops[i], to) : check(to)));

/** Not a price: the entry the forecast has no walk for. */
export const NOT_PLANNED = 'NOT PLANNED';

/**
 * What the queue pays with every block in Bot mode, step by step, and what the forecast's steps cost by `stepPrice`. `done`: it got to its
 * end; else it stood still for 10 s.
 */
export async function playedAndPlanned(entries, start = entries[0].sourceRegion) {
    const R = await makeRig(RULES, { start, held: HELD });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    await R.enter(start);
    vi.spyOn(R.gs, 'getRegionXP').mockReturnValue({ level: 0, xp: 0, xpForNextLevel: Infinity }); // the XP earned on the way isn't foreseen
    const last = entries.at(-1), done = () => (last.type === 'locationCheck' ? R.snap.checkedLocations.includes(last.locationName) : R.gs.getCurrentRegion() === last.destinationRegion);
    const paidFor = new Set(), planned = [];
    for (const { steps, world } of plan(entries, start)) {
        if (!steps) planned.push(NOT_PLANNED);
        for (const { region, location } of steps ?? []) {
            const open = location && !paidFor.has(location) ? location : null;
            if (open) paidFor.add(open);
            planned.push(`PAY ${stepPrice({ world, region, check: open })} xp ${region}`);
        }
    }
    R.queue(entries.map((e) => (e.type === 'regionMove' ? [e.sourceRegion, e.destinationRegion, e.exitUsed] : { check: e.locationName, in: e.sourceRegion })), 'bot');
    for (let still = 0, seen = 0; still < 10000 && !done(); still = R.log.length === seen ? still + 100 : 0) { seen = R.log.length; await R.run(100); }
    expect(R.errors).toEqual([]);
    return { played: R.log.filter((l) => l.startsWith('PAY')), planned, done: done(), at: R.gs.getCurrentRegion() };
}

/** The shortest way of regions from the start to the goal's, and the goal. */
export const START = regions.Menu.exits[0].connected_region;
export function routeTo(goal) {
    const from = new Map([[START, null]]), end = regionOf(goal);
    for (const r of from.keys()) for (const e of regions[r].exits) if (e.connected_region !== 'Menu' && !from.has(e.connected_region)) from.set(e.connected_region, r);
    if (!from.has(end)) return null;
    const way = [];
    for (let r = end; r; r = from.get(r)) way.unshift(r);
    return route(...way, goal);
}
