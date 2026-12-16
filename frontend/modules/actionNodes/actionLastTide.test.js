/**
 * AN-REGIONS-2: The Last Tide, the third committed TYPED mystery world (`mystery.present: true`) and the first with
 * regions (⚖ the maintainer 2026-12-07 "Also host Last Tide" and "Two steps (Recommended)"; its names OK'd "Yes, use them
 * (Recommended)"). The pins are `fixtures/typedWorldPins.js`, as The Noon Bell's and The Closing Film's: the graph held
 * to the case's export at the pinned game field by field (its regions and travel too), the compile byte-identical, the
 * other committed worlds untyped, and the runtime's record of two loops, each act at its start unit, with the moves of
 * the cheapest path to its region made first (AN-EXITS-1: each move an act of its own, recorded `{move, at}`). This
 * file gives the world's two inputs, and pins what AN-EXITS-1 added to the preset: an exit node per direction, and no
 * Archipelago location for any of them.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeTypedWorld } from './fixtures/typedWorldPins.js';
import { exitIdOf } from './actionGraph.js';

describeTypedWorld({
    graphPath: 'frontend/modules/actionNodes/graphs/last-tide.json',
    // The one hand reading: the export's first time, and the hour it says.
    firstTimeRead: { id: 't.noon', label: 'Thursday, noon', start: '12:00' },
    // The first act on the quay (where the loop starts), the second in the upper town: a move made between them.
    firstLoop: ['keybook', 'ask_secretary'],
});

describe('AN-EXITS-1: The Last Tide\'s exit nodes are regions, never locations', () => {
    const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    const rules = JSON.parse(readFileSync(join(REPO, 'frontend/presets/action_nodes_last_tide/AP_1/AP_1_rules.json'), 'utf8'));
    const graph = JSON.parse(readFileSync(join(REPO, 'frontend/modules/actionNodes/graphs/last-tide.json'), 'utf8'));
    const regions = rules.regions['1'];
    const exitIds = graph.travel.exits.map((x) => exitIdOf(x.from, x.to));
    it('one exit node per direction (six), each a region with no location', () => {
        expect(exitIds).toEqual(['go_quay_town', 'go_town_quay', 'go_quay_yard', 'go_yard_quay', 'go_town_yard', 'go_yard_town']);
        for (const id of exitIds) expect(regions[id]?.locations, id).toEqual([]);
    });
    it('⛔ the location count is unchanged by exits: 13, as at the base', () => {
        const locations = Object.values(regions).flatMap((r) => r.locations.map((l) => l.name));
        expect(locations.length).toBe(13); // measured at the base (c177518ed8): 13, the same names
        expect(new Set(locations).size).toBe(13);
    });
});
