/**
 * What `instantiateLibraryEntryForSpecs` says each exit of a placed bounce level needs (library-room-rules1): the need of
 * the portal that stands there now, under a sphere plan (which picks the portals) and without one (the APWorld editor).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { LIBRARY_SLOT_FILLER_ITEM } from '../procgenPipeline/procgenPipelineEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import './bounceDemoLibrary.js';

const PACK = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../region-libraries/demo-bounce-pack.json'), 'utf8'));
const place = (entry, ctx) => substrateRegistry.get('bounce').instantiateLibraryEntryForSpecs(entry, {
    region_id: 'r', regionSize: { width: 8, height: 6 }, locationSpecs: [], fillerItem: LIBRARY_SLOT_FILLER_ITEM, regionParams: {}, ...ctx });
const SIDES = ['N', 'E', 'S', 'W'];
const PAIRS = SIDES.flatMap((a) => SIDES.filter((b) => b !== a).map((b) => [a, b]));

/** Every item a level of the pack asks for, held from the start. */
const ALL = new Map(PACK.entries.flatMap((e) => Object.values(e.carried_rules.obstacleDefs))
    .flatMap((d) => (d.clear_set ?? []).flat()).map((i) => [i, 9]));
const planOf = ([a, b]) => ({ exitSides: [a, b], entranceSide: a, entryGate: [...ALL.keys()],
    slot: { held: ALL, sure: ALL, world: ALL, onward: () => ALL }, exitPlans: [{ side: b, held: ALL, gate: [] }] });
/** The captured side of the portal that `out` puts on each side, read off the placed level. */
const portalSides = (entry, out) => Object.fromEntries(Object.entries(out.payload.params.sidePortals)
    .map(([side, id]) => [side, Object.keys(entry.payload.sidePortals).find((s) => entry.payload.sidePortals[s] === id)]));

describe.each([['under a sphere plan', planOf], ['without a plan', (sides) => ({ exitSides: sides })]])('%s', (_, ctxOf) => {
    it('each exit has the need the file states for its portal', () => {
        let moved = 0;
        const captured = (entry) => Object.keys(entry.payload.sidePortals);
        for (const entry of PACK.entries) {
            for (const sides of PAIRS) {
                const out = place(entry, ctxOf(sides));
                const from = portalSides(entry, out);
                expect(out.exitPaths).toEqual(Object.fromEntries(sides.map((s) => [s, entry.carried_rules.exitPaths[from[s]]])));
                if (sides.some((s, i) => from[s] !== captured(entry)[i])) moved += 1;
            }
        }
        // the plan chooses among the portals; without one they are taken in the file's order
        if (ctxOf === planOf) expect(moved).toBeGreaterThan(0); else expect(moved).toBe(0);
    });
});

describe('a file that states a need as a rule', () => {
    const entry = structuredClone(PACK.entries[0]);
    const [first] = Object.keys(entry.payload.sidePortals);
    const rule = { rule: 'Has', args: { item_name: 'Key' } };
    delete entry.carried_rules.exitPaths[first];
    entry.carried_rules.exitRules = { [first]: rule };
    entry.carried_rules.locations[0] = { ...entry.carried_rules.locations[0], paths: undefined, access_rule: rule };

    it('hands the rule on without a plan; under a plan the engine writes its own there', () => {
        const free = place(entry, { exitSides: ['S', 'N'] });
        expect(free.exitRules).toEqual({ S: rule });
        expect(free.locations[0].access_rule).toEqual(rule);
        const planned = place(entry, planOf(['S', 'N']));
        expect(planned).not.toHaveProperty('exitRules');
        expect(planned.locations.some((l) => 'access_rule' in l)).toBe(false);
    });
});
