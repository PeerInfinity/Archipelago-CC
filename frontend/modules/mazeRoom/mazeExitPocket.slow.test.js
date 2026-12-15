/**
 * mazeRoom/mazeExitPocket — THE 126 SEEDLING-DERIVED ROOMS KEEP OPENING (slow tier; tile-d3-exit-pocket, lab-16's
 * condition 3).
 *
 * Every Seedling-derived maze room (`seedling_playthrough_maze` 116 + `seedling_atlas_maze` 10) is captured exactly as
 * the Maze Lab door captures it (`mazeRegionRoundTrip.open` with `LAB_CAPTURE_DEPS`, which strips `targetRegion`), and
 * its entry asked the registry's capability check. 126 / 126 carry NO exit-pocket error: their wide doors are exempt by
 * the DERIVED doorway rule. With the exemption dropped, the rooms holding a wide door refuse, named below.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import './mazeRoomLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { exitPocketsOf } from './mazeExitPocket.js';
import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';

const PRESETS = ['seedling_playthrough_maze', 'seedling_atlas_maze'];
/** ⛓ Measured at tile-d3-exit-pocket: the rooms a DROPPED exemption refuses (their wide doors). */
const WITHOUT_EXEMPTION = Object.freeze(['level_16__r1c1', 'level_84__r0c0']);

function seedlingRooms() {
    const out = [];
    for (const game of PRESETS) {
        const file = fileURLToPath(new URL(`../../presets/${game}/AP_1/AP_1_rules.json`, import.meta.url));
        const rules = JSON.parse(readFileSync(file, 'utf8'));
        for (const sidecars of Object.values(rules.preset_sidecars ?? {})) {
            for (const [region, entry] of Object.entries(sidecars ?? {})) {
                if (entry?.substrate === 'maze' && entry.playable_payload) out.push([region, entry.playable_payload]);
            }
        }
    }
    return out;
}

describe('⛓ the 126 Seedling-derived rooms, captured as the lab door captures them', () => {
    it('126 / 126 carry no exit-pocket error; dropping the derived exemption refuses exactly the wide-door rooms', { timeout: 600_000 }, () => {
        const maze = substrateRegistry.get('maze');
        const rooms = seedlingRooms();
        expect(rooms.length).toBe(126);
        const refused = [];
        const undoored = [];
        for (const [regionId, payload] of rooms) {
            const opened = mazeRegionRoundTrip.open({ regionId, payload, captureDeps: LAB_CAPTURE_DEPS },
                { captureDeps: LAB_CAPTURE_DEPS });
            const entry = opened.session.record.entries[0]; // `session.record` IS the one-entry library
            const pocketErrors = maze.validateLibraryEntry(entry).errors.filter((e) => e.startsWith('exit pocket:'));
            if (pocketErrors.length > 0) refused.push(regionId);
            const world = deserializeMazeWorld(structuredClone(entry.payload));
            if (exitPocketsOf(world, { exemptDoorways: false }).length > 0) undoored.push(regionId);
        }
        expect(refused).toEqual([]);
        expect(undoored.sort()).toEqual([...WITHOUT_EXEMPTION]);
    });

    it('⛓ the exemption is GEOMETRY, never the room\'s `level`: an editable copy (no `level`, `converted_from`) of L16 / '
        + 'L84, captured as the lab captures it, passes the validator (F2, ⚖ design-13)', { timeout: 120_000 }, () => {
        const rules = JSON.parse(readFileSync(fileURLToPath(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
        const sidecars = Object.values(rules.preset_sidecars)[0];
        for (const room of ['level_16__r1c1', 'level_84__r0c0']) {
            const payload = structuredClone(sidecars[room].playable_payload);
            expect(payload.level, room).toBeDefined();
            delete payload.level;
            payload.converted_from = room;
            const opened = mazeRegionRoundTrip.open({ regionId: room, payload, captureDeps: LAB_CAPTURE_DEPS },
                { captureDeps: LAB_CAPTURE_DEPS });
            const entry = opened.session.record.entries[0];
            expect(entry.payload.level, room).toBeUndefined();
            expect(substrateRegistry.get('maze').validateLibraryEntry(entry).errors.filter((e) => e.startsWith('exit pocket:')), room).toEqual([]);
            expect(exitPocketsOf(deserializeMazeWorld(structuredClone(entry.payload)), { exemptDoorways: false }).length, room).toBeGreaterThan(0);
        }
    });
});
