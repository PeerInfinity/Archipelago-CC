/**
 * What the walks of the Loops queue will cost, for Loops to show beforehand (`loopSupport.stepPrices`; ⚖ the maintainer 2026-12-26,
 * "Price every walk by its steps"). Loops brings a level visit and asks for its plan; the walks are `mazeWalkForecast.js`'s, the
 * prices `mazeStepCharge.js`'s. Nothing is charged, moved or told, and no room is loaded.
 */
import { exitKeyOf } from '../loops/blockIdentity.js';
import { arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { withLockPlaces } from './mazeLockPlace.js';
import { mazeObstacleMemory, rememberedCells, rememberedNames } from './mazeObstacleMemory.js';
import { roomCostsMana, stepBase, stepPrice } from './mazeStepCharge.js';
import { exitsByTheRules } from './mazeLevelLegs.js';
import { checkBehindMove, cheapestSavedExit, exitsTo, namedExit } from './mazeWalkGoals.js';
import { forecastVisit } from './mazeWalkForecast.js';

/** The rules over `snapshot`, as the panel asks them (`mazeRoomUI._currentRuleEvaluator`); its chests' names are the forecast's. */
function rulesOver(snapshot, world) {
    const staticData = stateManager.getStaticData();
    return withLockPlaces(evaluateRule, (context) => createSnapshotInterface(snapshot, staticData, context),
        (name) => staticData.locations?.get?.(name) ?? null, () => world);
}

/** Where the visit begins, as procgenPlayer tells the room; the queue may know an exit by its longer name. */
export function arrivalOf(warehouse, door) {
    if (!door) return null;
    const exits = warehouse.get(door.sourceRegion)?.world?.exits, short = exitKeyOf(door.sourceRegion, door.exitName);
    return arrivedFromFor(warehouse, { sourceRegion: door.sourceRegion, exitName: !exits?.has(door.exitName) && exits?.has(short) ? short : door.exitName });
}

/**
 * A visit's plan, not made yet: `{world, key, entryKeys, plan}`, or null while nothing is known of the player's items.
 *
 * `key` and `entryKeys` (one per entry): where they are equal, so are the walks, and what an entry's walk is depends only on `key` and
 * on the entries before it. They name all that a walk is planned with: the way in, what is held, the events, the places of this level
 * that are open or checked, the entries with the exits they name, else those that saved queues prefer, and for a move into another part of the level the check that
 * follows there, which its walk leads towards.
 * `plan()`: `forecastVisit`'s generator.
 *
 * @param {object} visit
 * @param {Map<string, {world: object}>} visit.warehouse
 * @param {string} visit.region   the region it begins in
 * @param {{sourceRegion: string, exitName: string}|null} visit.door   the exit that led in; null at the start of a loop
 * @param {object[]} visit.entries   its entries of the Loops queue, in order
 * @param {Set<string>} visit.checked   the checked locations
 * @param {object[]} visit.savedQueues   those of its block
 * @param {string} visit.arrivalKey      what they are saved under for this way in
 */
export function visitPlan({ warehouse, region, door, entries, checked, savedQueues, arrivalKey }) {
    const world = warehouse.get(region)?.world, snapshot = stateManager.getSnapshot();
    if (!world || !snapshot || !stateManager.getStaticData()) return null;
    const arrivedFrom = arrivalOf(warehouse, door);
    const inventory = new Map(Object.entries(snapshot.inventory ?? {}).filter(([, count]) => count > 0));
    const done = [...world.itemLocationNames?.values() ?? []].filter((name) => checked.has(name));
    const preferredExit = (exits) => cheapestSavedExit(exits, savedQueues, arrivalKey);
    const preferred = (e) => {
        const exits = e.type === 'regionMove' ? exitsTo(world, e.destinationRegion) : [], named = exits.length > 0 ? namedExit(world, e) : null;
        if (named !== null) return named?.exit_id ?? ['?', e.exitUsed];
        return exits.length > 1 ? preferredExit(exits)?.exit_id ?? null : null;
    };
    const towards = (e, next) => (e.type === 'regionMove' && world.sharedWorld?.regions.includes(e.destinationRegion)
        ? checkBehindMove(next, e.destinationRegion, checked) : null);
    const { has } = mazeObstacleMemory;
    return {
        world,
        key: JSON.stringify([region, arrivedFrom, done, rememberedCells(world, region, has), [...rememberedNames(world, region, has)],
            [...inventory], snapshot.events ?? null, snapshot.flags ?? null]),
        entryKeys: entries.map((e, i) => JSON.stringify([e.type, e.sourceRegion, e.locationName ?? e.destinationRegion ?? null, preferred(e), towards(e, entries[i + 1])])),
        plan: () => forecastVisit({ world, region, arrivedFrom, entries, inventory, evaluateRule: rulesOver(snapshot, world), checked: done,
            remembers: has, preferredExit, exitsOf: (part) => exitsByTheRules(stateManager.getStaticData().regions, part) }),
    };
}

/** The registry's `loopSupport.stepPrices`. */
export const mazeStepPrices = Object.freeze({
    charges: roomCostsMana,
    visitPlan,
    /** A step (`mazeStepCharge.stepPrice`): `cost`, and `base`, what it would be without XP. */
    priceOf: (step) => ({ base: stepBase(step), cost: stepPrice(step) }),
});
