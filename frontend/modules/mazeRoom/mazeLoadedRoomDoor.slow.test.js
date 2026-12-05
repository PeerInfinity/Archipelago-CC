/**
 * mazeLoadedRoomDoor — THE WHOLE CORPUS (slow tier: every committed maze payload's door baseline).
 *
 * MEASURED 2026-12-04 at ec4603435b: 38 presets, 1,192 maze payloads in their main rules files (+6 more in the
 * multiworld `_P*` per-player copies of the same rooms). S4's door opened 1,179 of the 1,192 and refused 13 BY NAME, all
 * in `seedling_playthrough_maze` — a count taken WITHOUT the hosted lab's load check. lab-maze-refused-rooms-fix
 * (⚖ Robert 2026-12-04; ⚖ lab-14 2026-12-05 refuse-by-name) fixed the 13's round trip and added the lab's own load check
 * (`labLoadRefusal`, the real `validateRegionLibrary`): the door opens **1,066** and refuses **126** BY NAME — every
 * Seedling-derived room (116 `seedling_playthrough_maze` + 10 `seedling_atlas_maze`), whose exits ALL have no boundary
 * side, which a region library cannot declare. Every row is the door's own `roomBaseline`: the lab's load check, then
 * open → the Maze Lab's no-edit close → save → the three corrections, byte-equal to the payload or refused. And every
 * room — the 126 included (⚖ design-11) — round-trips byte-equal through `labRoundTrip`.
 *
 * ⛓ The same sweep pins the lab's capture deps (`mazeLabCapture.js`) against today's on the whole corpus
 * (⚖ lab-14 / rules-15 / design-11): `countedRequirements` is non-empty EXACTLY where the engine's extractor refuses
 * (by its sentence); the names-only extraction equals the extractor's minus its derived fields wherever the extractor
 * accepts; and the capture serializer adds `action_lib` to EXACTLY the payloads whose carried `struck_from` names an
 * action — every other room's capture is byte-identical to `serializeMazeWorld`'s.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import './mazeRoomLibrary.js'; // the registry's maze entry: the lab loader's capability check runs as in the app
import { labRoundTrip, roomBaseline } from './mazeLoadedRoomDoor.js';
import { captureSerialize, countedRequirements, namesOnlyExtraction } from './mazeLabCapture.js';
import { extractPathsAndObstacles } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));

/** ⛓ Every main rules file (`<game>/<seed>/<seed>_rules.json`) — the roster is read off the directory. */
function rulesFiles() {
    const out = [];
    for (const game of readdirSync(PRESETS).sort()) {
        const g = join(PRESETS, game);
        if (!statSync(g).isDirectory()) continue;
        for (const seed of readdirSync(g).sort()) {
            const f = join(g, seed, `${seed}_rules.json`);
            if (existsSync(f)) out.push([`${game}/${seed}`, f]);
        }
    }
    return out;
}

/** ⛔ The refusals: exactly the Seedling-derived presets' rooms, every one, by the lab's sentence. */
const REFUSED_PRESETS = Object.freeze({ 'seedling_playthrough_maze/AP_1': 116, 'seedling_atlas_maze/AP_1': 10 });
const REFUSED_SAYS = /the Maze Lab cannot open the room ".*": its region-library document is refused by `validateRegionLibrary` — .*exit_sides.*no boundary side/s;

/** ⛓ The 3 rooms whose counted requirement the extractor refuses, and the 11 payloads whose capture gains action_lib. */
const COUNTED = Object.freeze(['level_53__r2c2', 'level_71__r0c6', 'level_73__r0c4']
    .map((r) => `seedling_playthrough_maze/AP_1 ${r}`).sort());
const GAINS_ACTION_LIB = Object.freeze(['level_0__r1c6', 'level_3__r0c4', 'level_15__r1c5', 'level_16__r1c1',
    'level_30__r0c4', 'level_53__r2c2', 'level_62', 'level_63__r0c1', 'level_65__r0c2', 'level_92__r1c7',
    'level_101__r0c6'].map((r) => `seedling_playthrough_maze/AP_1 ${r}`).sort());

/** The extractor's output without its derived fields: what the capture reads. */
const namesOf = (x) => JSON.stringify({
    region_id: x.region_id,
    entrance: x.entrance,
    exits: x.exits.map(({ id, position, target_region }) => ({ id, position, target_region })),
    locations: x.locations.map(({ id, position, item }) => ({ id, position, item })),
});

describe('⛓⛓ every committed maze payload: the door opens it byte-equal, or refuses it by name', () => {
    it('the corpus, swept', { timeout: 900_000 }, () => {
        const opened = [];
        const refused = {};
        const presets = new Set();
        const counted = [];
        const extractorRefuses = [];
        const namesDiffer = [];
        const gainsActionLib = [];
        const captureMoves = [];
        const roundTripMoves = [];
        for (const [name, file] of rulesFiles()) {
            const rules = JSON.parse(readFileSync(file, 'utf8'));
            for (const [player, sidecars] of Object.entries(rules.preset_sidecars ?? {})) {
                for (const [region, entry] of Object.entries(sidecars ?? {})) {
                    if (entry?.substrate !== 'maze' || entry.playable_payload === undefined) continue;
                    presets.add(name);
                    const key = player === '1' ? `${name} ${region}` : `${name} p${player} ${region}`;
                    const world = deserializeMazeWorldWithKinds(entry.playable_payload);
                    if (countedRequirements(world).length > 0) counted.push(key);
                    let extracted = null;
                    try {
                        extracted = extractPathsAndObstacles(world, { regionId: region });
                    } catch (e) {
                        extractorRefuses.push(key);
                        expect(e.message, key).toMatch(/needs \d+× '.*' — the block-world search holds a SET inventory/);
                    }
                    if (extracted) {
                        if (namesOf(extracted) !== namesOf(namesOnlyExtraction(world, { regionId: region }))) namesDiffer.push(key);
                        const today = serializeMazeWorld(world, extracted);
                        const lab = captureSerialize(world, extracted);
                        if (Object.hasOwn(lab, 'action_lib') && !Object.hasOwn(today, 'action_lib')) gainsActionLib.push(key);
                        const { action_lib: _a, ...rest } = lab;
                        if (JSON.stringify(rest) !== JSON.stringify(today)) captureMoves.push(key);
                    } else if (Object.hasOwn(captureSerialize(world, namesOnlyExtraction(world, { regionId: region })), 'action_lib')) {
                        gainsActionLib.push(key);
                    }
                    if (JSON.stringify(labRoundTrip(region, entry.playable_payload)) !== JSON.stringify(entry.playable_payload)) {
                        roundTripMoves.push(key);
                    }
                    const r = roomBaseline(region, entry.playable_payload);
                    if (r.ok) opened.push(key);
                    else refused[key] = r.why;
                }
            }
        }
        // ⛔ non-vacuity: the sweep really read the corpus
        expect(presets.size).toBe(38);
        expect(opened.length + Object.keys(refused).length).toBe(1192);
        const refusedBy = {};
        for (const [key, why] of Object.entries(refused)) {
            const preset = key.split(' ')[0];
            refusedBy[preset] = (refusedBy[preset] ?? 0) + 1;
            expect(why, key).toMatch(REFUSED_SAYS);
            expect(why, key).toContain(`"${key.split(' ').pop()}"`);
        }
        expect(refusedBy).toEqual(REFUSED_PRESETS);
        expect(opened.length).toBe(1066);
        // ⛓ the round trip is byte-faithful on EVERY room, the 126 the lab cannot load included (⚖ design-11)
        expect(roundTripMoves).toEqual([]);
        // ⛓ the capture deps, pinned on the corpus
        expect(counted.sort()).toEqual(COUNTED);
        expect(extractorRefuses.sort()).toEqual(COUNTED);
        expect(namesDiffer).toEqual([]);
        expect(gainsActionLib.sort()).toEqual(GAINS_ACTION_LIB);
        expect(captureMoves).toEqual([]);
    });
});
