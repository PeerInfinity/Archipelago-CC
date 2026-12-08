/**
 * actionNodes/fixtures/travelUnits — **THE WAY BETWEEN TWO REGIONS, FROM THE WORLD DATA** (AN-REGIONS-2), for the pins
 * and the in-app record row: restated apart from the model so a check of the record does not read the code it checks.
 *
 * The game's rule (engine/loop.js `moveTo`; docs/case-format.md § Regions): 0 in the same region or in a world without
 * travel; else the pair's own cost where `between` gives one (either order); else the default `cost`.
 *
 * Pure: no registry, no DOM, no I/O (the browser row imports it too).
 * @param {{start: string, cost: number, between?: {a: string, b: string, cost: number}[]}|undefined} travel
 * @param {string|undefined} from - the region the loop stands in
 * @param {string|undefined} to - the region of the act (undefined: a node with no region)
 */
export function travelUnits(travel, from, to) {
    if (!travel || to === undefined || to === from) return 0;
    const pair = (travel.between ?? []).find((b) => (b.a === from && b.b === to) || (b.b === from && b.a === to));
    return pair ? pair.cost : travel.cost;
}
