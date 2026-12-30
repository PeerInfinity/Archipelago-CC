/** The obstacle-memory mark stays in the Seedling maze preset: every way a room is copied out of it drops the mark. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { substrateRegistryEntry as MAZE } from './mazeRoomLibrary.js';
import { derivedRoomCopyOf } from './mazeDerivedCopy.js';
import { stepsToFarthestGround } from './mazeGeometry.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { rulesJsonOf } from './mazeAtlasDerivation.js';
import { emptyMazeOverlay } from './mazeSetAdapter.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';

const ROOMS = Object.entries(JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'))
    .preset_sidecars['1']).map(([region, s]) => [region, s.playable_payload]).filter(([, p]) => Object.values(p?.obstacleLib ?? {}).some((e) => e.memory));
const marked = (x, seen = new Set()) => {
    if (!x || typeof x !== 'object' || seen.has(x)) return false;
    seen.add(x);
    if (Object.hasOwn(x, 'memory')) return true;
    return [...(x instanceof Map ? x.values() : Object.values(x))].some((v) => marked(v, seen));
};
/** Run `route` over every marked room; a room the route refuses shows nothing. Returns how many came through, and which kept a mark. */
const through = (route) => {
    const out = { came: 0, kept: [] };
    for (const [region, payload] of ROOMS) {
        let made;
        try { made = route(region, structuredClone(payload)); } catch { continue; }
        out.came += 1;
        if (marked(made)) out.kept.push(region);
    }
    return out;
};
const copyOf = (region, payload) => {
    const copy = derivedRoomCopyOf(payload, { regionId: region });
    if (!copy.ok) throw new Error(copy.why);
    return copy.entry;
};
/**
 * The marked room as far as it can be placed at all: without the parts a finished world would not keep (`mazeLostParts.js`;
 * a room that holds any is refused). Its obstacles keep their marks.
 */
const placeable = (payload) => {
    const p = structuredClone(payload);
    for (const k of ['blocks', 'block_lib', 'block_sinks', 'buttons', 'buttonLib', 'traps', 'trapLib', 'pulls', 'pulsers', 'action_lib', 'entry_gates']) delete p[k];
    for (const entry of Object.values(p.obstacleLib)) delete entry.struck_from; // it names an action of `action_lib`
    p.longestShortestPath = stepsToFarthestGround(deserializeMazeWorld(structuredClone(p))); // one-way steps and pulls count in it
    return p;
};
const placeBySides = (entry, payload) => MAZE.instantiateLibraryEntryForSpecs(entry, { region_id: 'x', exitSides: [payload.exits?.[0]?.side ?? 'N'], regionParams: {} });

describe('obstacle memory: no copy of a room remembers', () => {
    it('the reader of this test sees the mark in the preset itself', () => {
        expect(ROOMS.length).toBeGreaterThan(0);
        expect(ROOMS.every(([, p]) => marked(deserializeMazeWorld(structuredClone(p))))).toBe(true);
    });
    it.each([
        ['an editable copy in the lab', copyOf, 17],
        ['a library capture', (region, p) => MAZE.captureLibraryEntry({ region_id: region, playable_payload: deserializeMazeWorld(p) }), 14],
        ['a placed copy', (region, p) => MAZE.instantiateLibraryEntry(copyOf(region, placeable(p)), { region_id: 'x' }), 17],
        ['a placed copy by sides', (region, p) => placeBySides(copyOf(region, placeable(p)), p), 17],
        ['a placed entry that holds the marked room itself', (region, p) => MAZE.instantiateLibraryEntry({ ...copyOf(region, p), payload: placeable(p) }, { region_id: 'x' }), 17],
        ['the same, by sides', (region, p) => placeBySides({ ...copyOf(region, p), payload: placeable(p) }, p), 17],
        ['an exported set', (region, p) => {
            const library = { schema_version: 1, library_id: 't', name: 't', entries: [copyOf(region, p)] };
            const { rules } = rulesJsonOf({ record: () => ({ library, overlay: { ...emptyMazeOverlay(), start: 0, links: [] } }), ops: () => [] }, {}, { compileRegionAtlas });
            if (!rules) throw new Error('refused');
            return rules;
        }, 3],
    ])('%s', (name, route, atLeast) => {
        const { came, kept } = through(route);
        console.info(`[obstacle memory] ${name}: ${came} of ${ROOMS.length} rooms came through`);
        expect(came).toBeGreaterThanOrEqual(atLeast);
        expect(kept).toEqual([]);
    });
});
