/**
 * mazeRoom/mazeAtlasDerivation — THE DERIVED EXPORT IS NEVER LOOSER THAN NATIVE `step()`, OVER THE CORPUS (train
 * tier; lab-maze-export-derived-rules, step 2, ⚖ the maintainer 0a1abd90; design-11 condition 4).
 *
 * Every UNIQUE committed maze payload the export now DERIVES (one-room, through the REAL compile) is held to the
 * census's exhaustive BFS over the engine's own `step` (`mazeDerivationStatus.fixture.js` `census`, every input, WAIT
 * included, AP mode): its exported rules must be the extractor's (the slow file pins that for every room) and the
 * extractor's verdict DERIVES. The hand rooms per kind are the default tier's (`mazeExportDerivedRules.test.js`).
 *
 * ⛓ The train tier, not the slow one: ~15 s locally (procgen_topdown AP_7/8/9 ≈ 5 s each), and the slow tier's new
 * files stop the train past 30 s (js-33, train 310).
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { emptyMazeOverlay, inexpressibleFeaturesOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { census } from './mazeDerivationStatus.fixture.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));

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

describe('⛓⛓ every derived committed room is never looser than native step()', () => {
    it('the corpus, swept', { timeout: 900_000 }, () => {
        const truth = { rooms: 0, verdicts: {}, nonExhaustive: 0, capped: 0 };
        const notDerives = [];
        const seen = new Set();
        let featured = 0; // unique rooms that compile and hold a feature the plain export can't say
        for (const [name, file] of rulesFiles()) {
            const rules = JSON.parse(readFileSync(file, 'utf8'));
            for (const sidecars of Object.values(rules.preset_sidecars ?? {})) {
                for (const [region, entry] of Object.entries(sidecars ?? {})) {
                    if (entry?.substrate !== 'maze' || entry.playable_payload === undefined) continue;
                    const payload = entry.playable_payload;
                    const key = JSON.stringify(payload);
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const library = { library_id: 'corpus', entries: [{ entry_id: region, substrate: 'maze', payload }] };
                    let out;
                    try {
                        out = rulesJsonOf({ record: () => ({ library, overlay: emptyMazeOverlay() }) }, {}, { compileRegionAtlas });
                    } catch { continue; } // refused — the slow file pins which, and why
                    if (inexpressibleFeaturesOf(payload).length > 0) featured += 1;
                    if (out.derivation.rooms.length === 0) continue; // a plain room: not derived, byte-equal to base
                    const c = census(deserializeMazeWorld(structuredClone(payload)));
                    truth.rooms += 1;
                    truth.verdicts[c.verdict] = (truth.verdicts[c.verdict] ?? 0) + 1;
                    if (!c.exhaustive) truth.nonExhaustive += 1;
                    if (c.truthCapped) truth.capped += 1;
                    if (c.verdict !== 'DERIVES') notDerives.push(`${name} ${region}: ${c.verdict} ${[...c.looser, ...c.stricter].slice(0, 2)}`);
                }
            }
        }
        expect(notDerives).toEqual([]);
        // ⛓ 3 rooms have a rule axis over 10 items, so the census tests its bounded design (all ≤2 / all ≥n-2)
        // ⛓ tile-k-bprime-lure (K-b′; ⚖ the maintainer 2026-12-08 "Accept, L98 refused (Recommended)"): 656 -> 655 — ALL OF L98
        //   REFUSED (split level world, as L40): at 4ff463e955 `level_98` was a plain DERIVES room; K-b′ splits it into
        //   r2c4 + r3c3, and the export refuses that level world by name (the slow file), so it leaves this corpus.
        // ⛓ nes-maze-rom S4 (2026-12-10): 655 -> 659, concept_maze's four gated rooms, each DERIVES
        // ⛓ maze-door-locks: counted from the presets, not a number. 659 -> 661: seedling_atlas_sphere/AP_1's starting_house
        //   and owls_nest_entrance got their first locks.
        expect(featured).toBeGreaterThan(0);
        expect(truth).toEqual({ rooms: featured, verdicts: { DERIVES: featured }, nonExhaustive: 3, capped: 0 });
    });
});
