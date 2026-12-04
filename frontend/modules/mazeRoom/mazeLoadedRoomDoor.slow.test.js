/**
 * mazeLoadedRoomDoor — THE WHOLE CORPUS (slow tier: every committed maze payload's door baseline).
 *
 * MEASURED 2026-12-04 at ec4603435b: 38 presets, 1,192 maze payloads in their main rules files (+6 more in the
 * multiworld `_P*` per-player copies of the same rooms). The door opens 1,179 of the 1,192 and refuses 13 BY NAME, all in
 * `seedling_playthrough_maze`. Every row is the door's own `roomBaseline`: open → the Maze Lab's no-edit close → save
 * → the three corrections, byte-equal to the payload or refused.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { roomBaseline } from './mazeLoadedRoomDoor.js';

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

/** ⛔ The 13 refusals, by name, and a word of each sentence. */
const REFUSED = Object.freeze({
    'seedling_playthrough_maze/AP_1 level_53__r2c2': 'Progressive Shield',
    'seedling_playthrough_maze/AP_1 level_71__r0c6': 'Progressive Shield',
    'seedling_playthrough_maze/AP_1 level_73__r0c4': 'Progressive Shield',
    'seedling_playthrough_maze/AP_1 level_0__r1c6': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_3__r0c4': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_15__r1c5': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_16__r1c1': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_30__r0c4': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_62': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_63__r0c1': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_65__r0c2': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_92__r1c7': 'struck_from',
    'seedling_playthrough_maze/AP_1 level_101__r0c6': 'struck_from',
});

describe('⛓⛓ every committed maze payload: the door opens it byte-equal, or refuses it by name', () => {
    it('the corpus, swept', { timeout: 600_000 }, () => {
        const opened = [];
        const refused = {};
        const presets = new Set();
        for (const [name, file] of rulesFiles()) {
            const rules = JSON.parse(readFileSync(file, 'utf8'));
            for (const [player, sidecars] of Object.entries(rules.preset_sidecars ?? {})) {
                for (const [region, entry] of Object.entries(sidecars ?? {})) {
                    if (entry?.substrate !== 'maze' || entry.playable_payload === undefined) continue;
                    presets.add(name);
                    const key = player === '1' ? `${name} ${region}` : `${name} p${player} ${region}`;
                    const r = roomBaseline(region, entry.playable_payload);
                    if (r.ok) opened.push(key);
                    else refused[key] = r.why;
                }
            }
        }
        // ⛔ non-vacuity: the sweep really read the corpus
        expect(presets.size).toBe(38);
        expect(opened.length + Object.keys(refused).length).toBe(1192);
        expect(Object.keys(refused).sort()).toEqual(Object.keys(REFUSED).sort());
        for (const [key, word] of Object.entries(REFUSED)) {
            expect(refused[key], key).toContain(key.split(' ').pop());
            expect(refused[key], key).toContain(word);
        }
        expect(opened.length).toBe(1179);
    });
});
