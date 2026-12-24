/**
 * A small source world for the top-down pipeline with a room entered two ways (`waysBack.js`):
 *
 *   Menu → Yard;  Yard → Shed, free;  Yard → Cellar by the gate, Red Key;  Shed → Cellar by the hatch, Blue Key.
 *
 * The layout reaches the Cellar from the Yard, so the Cellar's back-exit leads to the Yard and asks for the Red Key; whoever
 * came by the hatch need not hold it (it lies in the Shed). No exit of the source leads back.
 */
import { openWaysFor } from '../procgenCore/openWays.js';
import { createRng } from '../shared/rng.js';
import { buildRulesJson, finalizeTopDown, layoutTopDown, realiseTopDownGen, sourceLocationsOf } from './procgenPipelineEngine.js';

export const RED = { rule: 'Has', args: { item_name: 'Red Key' } };
export const BLUE = { rule: 'Has', args: { item_name: 'Blue Key' } };
const FREE = { rule: 'True_' };

/** @param {{hatch?: object, gate?: object}} [rules] the two entrances' rules */
export function twoWaysIn({ hatch = BLUE, gate = RED } = {}) {
    const exit = (name, connected_region, access_rule) => ({ name, connected_region, access_rule });
    const place = (name, item, access_rule = FREE) => ({ name, item: { name: item, player: 1 }, access_rule });
    const names = ['Blue Key', 'Lamp', 'Red Key', 'Crown'];
    return {
        schema_version: 3,
        game_name: 'Two ways in',
        start_regions: { 1: { default: ['Menu'], available: [] } },
        exporter: { 1: { assume_bidirectional_exits: true } },
        items: { 1: Object.fromEntries(names.map((name, i) => [name, { name, id: i + 1, groups: [], advancement: true }])) },
        game_info: { 1: { completion_condition: { type: 'item_check', item: 'Crown' } } },
        regions: {
            1: {
                Menu: { name: 'Menu', exits: [exit('start', 'Yard', FREE)], locations: [] },
                Yard: { name: 'Yard', exits: [exit('gate', 'Cellar', gate), exit('path', 'Shed', FREE)], locations: [place('Yard chest', 'Blue Key')] },
                Shed: { name: 'Shed', exits: [exit('hatch', 'Cellar', hatch)], locations: [place('Shed chest', 'Red Key')] },
                Cellar: { name: 'Cellar', exits: [], locations: [place('Cellar chest', 'Lamp'), place('Cellar shrine', 'Crown', RED)] },
            },
        },
    };
}

/** ① and ② of the top-down pipeline over `source`: a layout ready for `finalizeTopDown`. */
export function builtLayout(source, opts = {}) {
    const all = { gridDims: { width: 5, height: 5 }, regionSizeBase: { width: 6, height: 6 }, seed: 1, ...opts };
    const layout = layoutTopDown(source, all, createRng(all.seed));
    const gen = realiseTopDownGen(layout, all);
    while (!gen.next().done);
    return layout;
}

/** The log a play of `twoWaysIn` leaves: with it the world is one that can be loaded again. */
export const PLAYED = [
    { type: 'state_update', sphere_index: '0.1', player_data: { 1: { new_inventory_details: { base_items: {} }, new_accessible_regions: ['Menu', 'Yard', 'Shed'], sphere_locations: ['Yard chest', 'Shed chest'] } } },
    { type: 'state_update', sphere_index: '1.1', player_data: { 1: { new_inventory_details: { base_items: { 'Blue Key': 1, 'Red Key': 1 } }, new_accessible_regions: ['Cellar'], sphere_locations: ['Cellar chest', 'Cellar shrine'] } } },
];

/** The compiled world of a finalized layout. */
export function compiled(source, layout, done, opts = {}) {
    return buildRulesJson(done.grid, {
        startCell: done.startCell,
        seed: 1,
        menuRegion: done.menuRegion,
        sourceItems: source.items[1],
        sourceLocations: sourceLocationsOf(source, '1'),
        source,
        assumeBidirectional: true,
        openWaysFor,
        ...(done.sphereTree ? { procgenMetadata: { driver: 'top-down-sphere', sphere_tree: done.sphereTree, sphere_plan: done.spherePlan } } : {}),
        ...opts,
    });
}

/** All of it at once. */
export function topDownWorld(source, layoutOpts = {}, compileOpts = {}) {
    const layout = builtLayout(source, layoutOpts);
    return compiled(source, layout, finalizeTopDown(layout), compileOpts);
}
