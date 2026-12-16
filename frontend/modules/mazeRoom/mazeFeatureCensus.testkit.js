/**
 * mazeRoom/mazeFeatureCensus.testkit — **THE SEEDLING-DERIVED MAZE ROOMS, READ FROM THE COMMITTED PRESETS** (content
 * sets C0). Every `playable_payload` with an integer `level` in the two presets that carry them
 * (`seedling_playthrough_maze`, `seedling_atlas_maze`): 126 at C0 (`mazeSeedlingLink.test.js` measures the same set
 * by shape). Read at test time, never a literal list, so the edit-half census pin moves with the producers.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const SEEDLING_MAZE_PRESETS = Object.freeze(['seedling_playthrough_maze', 'seedling_atlas_maze']);

let cache = null;
/** @returns {object[]} the payloads, preset by preset, seed folder by seed folder, region by region */
export function seedlingDerivedRooms() {
    if (cache) return cache;
    cache = SEEDLING_MAZE_PRESETS.flatMap((p) => readdirSync(join(FRONTEND, 'presets', p)).sort().flatMap((d) => {
        let rules;
        try { rules = JSON.parse(readFileSync(join(FRONTEND, 'presets', p, d, `${d}_rules.json`), 'utf8')); } catch { return []; }
        return Object.values(rules.preset_sidecars ?? {}).flatMap((m) => Object.values(m ?? {}))
            .map((s) => s?.playable_payload).filter((pp) => pp && Number.isInteger(pp.level));
    }));
    return cache;
}
