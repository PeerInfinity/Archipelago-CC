/**
 * `loopModeMana` (steps cost mana in Loop mode only; ⚖ the maintainer 2026-12-23, bf71e608-f61e-48cc-999f-2f3be28f16e5: "in this
 * world only") on the ways a room is written again: a room saved, copied or regenerated keeps it and never gains `manaEnabled`;
 * a copy placed in another world doesn't bring it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { longestWayToExitOrCheck } from '../mazeRoom/mazeGeometry.js';
import { placedRoomPayload } from '../mazeRoom/mazeLibraryEntry.js';
import { mazeRegionRoundTrip } from '../mazeRoom/mazeRegionRoundTrip.js';
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { applyRulesDocOp } from './rulesDocOps.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const DOC = JSON.parse(readFileSync(join(ROOT, 'frontend/presets/procgen_topdown/AP_10/AP_10_rules.json'), 'utf8'));
const ROOM = Object.keys(DOC.preset_sidecars['1']).find((r) => DOC.preset_sidecars['1'][r].substrate === 'maze'
    && DOC.regions['1'][r]?.locations?.length > 0);
/** The document, its maze room `ROOM` with the field. */
function doc() {
    const d = structuredClone(DOC);
    Object.assign(d.preset_sidecars['1'][ROOM].playable_payload, { loopModeMana: true });
    return d;
}
const maze = substrateRegistry.get('maze');
const flags = (p) => [p.loopModeMana, p.manaEnabled];
const countOf = (p) => longestWayToExitOrCheck(deserializeMazeWorld(p));

describe('a room with `loopModeMana`', () => {
    it('is regenerated with it, its steps counted with the ways to the checks', () => {
        const regen = (d) => {
            const res = applyRulesDocOp(d, { op: 'regenerate-region-sidecar', player: '1', region: ROOM, substrate: 'maze', seed: 1 });
            expect(res.ok, res.error).toBe(true);
            return res.doc.preset_sidecars['1'][ROOM].playable_payload;
        };
        const p = regen(doc());
        expect(flags(p)).toEqual([true, undefined]);
        expect(p.longestShortestPath).toBe(countOf(p));
        expect(regen(DOC)).not.toHaveProperty('loopModeMana');
    });

    it('is taken from the room library with it: the room it replaces decides, not the saved one', () => {
        const plain = DOC.preset_sidecars['1'][ROOM].playable_payload;
        for (const [d, saved, want] of [[doc(), plain, true], [DOC, { ...plain, loopModeMana: true }, undefined]]) {
            const entry = maze.captureLibraryEntry({ region_id: ROOM, playable_payload: deserializeMazeWorld(saved) },
                { entry_id: 'saved', name: 'saved' });
            const res = applyRulesDocOp(d, { op: 'regenerate-region-sidecar', player: '1', region: ROOM, substrate: 'maze',
                source: { kind: 'library', library_id: 'mine', entry_id: 'saved', entry } });
            expect(res.ok, res.error).toBe(true);
            expect(flags(res.doc.preset_sidecars['1'][ROOM].playable_payload)).toEqual([want, undefined]);
        }
    });

    it('is saved to a library with it, and placed without it', () => {
        const world = deserializeMazeWorld(doc().preset_sidecars['1'][ROOM].playable_payload);
        const entry = maze.captureLibraryEntry({ region_id: ROOM, playable_payload: world }, { entry_id: 'saved', name: 'saved' });
        expect(flags(entry.payload)).toEqual([true, undefined]);
        expect(entry.payload.longestShortestPath).toBe(countOf(entry.payload));
        expect(flags(placedRoomPayload(entry.payload))).toEqual([undefined, undefined]);
        const { loopModeMana: _gone, ...rest } = entry.payload;
        expect(placedRoomPayload(entry.payload)).toEqual(placedRoomPayload(rest));
    });

    it('goes through the lab and back with it, and with its own step count', () => {
        const payload = doc().preset_sidecars['1'][ROOM].playable_payload;
        payload.longestShortestPath = countOf(payload);
        const opened = mazeRegionRoundTrip.open({ regionId: ROOM, payload });
        const saved = mazeRegionRoundTrip.savePayload(opened.unedited, { regionId: ROOM, payload }).payload;
        expect([...flags(saved), saved.longestShortestPath]).toEqual([true, undefined, payload.longestShortestPath]);
    });
});
