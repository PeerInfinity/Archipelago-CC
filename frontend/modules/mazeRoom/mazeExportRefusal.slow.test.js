/**
 * mazeRoom/mazeAtlasDerivation — THE EXPORT REFUSAL OVER THE WHOLE CORPUS (slow tier; lab-maze-export-refuse-gates,
 * ⚖ Robert 5c184d5c "Refuse now", 5be4aa6b "Won't-play draft", a96041c3 "Name room + feature" / "Refuse until
 * hazard-aware").
 *
 * MEASURED 2026-12-05 against base cb6f60f3f9: the 38 presets' 1,192 maze payloads (the main rules files; the six
 * multiworld `_P*` copies are not swept). The allowlist refuses 746 rooms and passes 446.
 *   · Through the REAL compile, each room as a one-room library: 444 export, byte-equal to base (measured base vs tip
 *     on every one, Phase 0 § 0); 668 refuse with the sentence (base exported them, every door FREE); 80 refuse earlier,
 *     at base already and unchanged (49 AP-separator region ids, 31 multi-component floors — all Seedling).
 *   · Saved as one-room libraries (`librarySaveOf`, 'version'): 418 that were VERSIONS at base are won't-play DRAFTS
 *     naming the room and the feature; 334 stay VERSIONS; 440 were drafts at base for another reason.
 *   · Each preset saved as ONE whole set (`generatedMazeLibrary`): 24 drafts carry the sentence — 20 were VERSIONS at
 *     base and 4 were drafts whose note named an unreachable start (`procgen_topdown` AP_10/11/12,
 *     `seedling_atlas_host`), which now name the refused room instead (⚖ a96041c3).
 * Every refused room's sentence names it.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { emptyMazeOverlay, inexpressibleFeaturesOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { librarySaveOf } from './mazeLibraryMembers.js';
import { generatedMazeLibrary } from './mazeSetMap.fixtures.js';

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

/** ⛓ The PIN — refused rooms per preset (every preset not named refuses none). */
const REFUSED_PER_PRESET = Object.freeze({
    'cloudberry_maze_mix_worldgen/AP_14089154938208861744': 2, 'concept_trial/AP_1': 1, 'meta_trial/AP_1': 1,
    'multiworld/AP_05594871498841892311': 2, 'procgen_maze/AP_1': 1, 'procgen_maze/AP_2': 4, 'procgen_maze/AP_3': 6,
    'procgen_topdown/AP_1': 6, 'procgen_topdown/AP_2': 6, 'procgen_topdown/AP_3': 6, 'procgen_topdown/AP_4': 58,
    'procgen_topdown/AP_5': 49, 'procgen_topdown/AP_6': 54, 'procgen_topdown/AP_7': 140, 'procgen_topdown/AP_8': 140,
    'procgen_topdown/AP_9': 140, 'procgen_topdown/AP_10': 4, 'procgen_topdown/AP_11': 3, 'procgen_topdown/AP_12': 2,
    'seedling_atlas_host/AP_1': 1, 'seedling_atlas_location/AP_1': 1, 'seedling_atlas_maze/AP_1': 8,
    'seedling_atlas_sphere/AP_1': 13, 'seedling_generated_host/AP_1': 1, 'seedling_generated_leaf/AP_1': 2,
    'seedling_generated_swim/AP_1': 1, 'seedling_playthrough_maze/AP_1': 84, 'seedling_sphere_room/AP_1': 2,
    'tile_kinds_demo/AP_1': 8,
});
/** Rooms carrying each refused feature (a room may carry several). */
// obstacles 732→733 (train 311, rule T on every trap): +1 = maze room level_108__r2c0, whose tongue gates cut the AP sub-region level_108__r14c8.
const ROOMS_PER_FEATURE = Object.freeze({
    obstacles: 733, shared_world: 66, entry_gates: 55, action_lib: 17, buttons: 14, buttonLib: 14, blocks: 10,
    block_sinks: 8, tileKinds: 5, traps: 5, trapLib: 5, pulls: 4, block_lib: 3,
});
/** The whole-preset saves that are won't-play drafts naming a refused room. */
const WHOLE_SET_REFUSED = Object.freeze([
    'cloudberry_maze_mix_worldgen/AP_14089154938208861744', 'concept_trial/AP_1', 'meta_trial/AP_1',
    'multiworld/AP_05594871498841892311', 'procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3',
    'procgen_topdown/AP_1', 'procgen_topdown/AP_10', 'procgen_topdown/AP_11', 'procgen_topdown/AP_12',
    'procgen_topdown/AP_2', 'procgen_topdown/AP_3', 'procgen_topdown/AP_4', 'procgen_topdown/AP_5',
    'procgen_topdown/AP_6', 'procgen_topdown/AP_7', 'procgen_topdown/AP_8', 'procgen_topdown/AP_9',
    'seedling_atlas_host/AP_1', 'seedling_atlas_location/AP_1', 'seedling_generated_host/AP_1',
    'seedling_generated_leaf/AP_1', 'seedling_generated_swim/AP_1', 'seedling_sphere_room/AP_1', 'tile_kinds_demo/AP_1',
]);

const SAYS = /cannot be exported: it carries .* LOOSER than the room/s;

/** A one-room region library holding `payload`, with the library fields a save validates. */
const oneRoomLibrary = (region, payload) => ({
    schema_version: 1, library_id: 'corpus', name: 'corpus', description: 'corpus', provenance: { generator: 'corpus' },
    entries: [{
        entry_id: region.replace(/[^A-Za-z0-9_]/g, '_'), name: region, substrate: 'maze',
        region_size: { width: payload.width, height: payload.height },
        exit_sides: [...new Set((payload.exits ?? []).map((x) => x.side).filter(Boolean))],
        payload, carried_rules: null, location_slots: (payload.items ?? []).length,
    }],
});

describe('⛓⛓ every committed maze payload: it exports as before, or the export refuses it BY NAME', () => {
    it('the corpus, swept', { timeout: 600_000 }, () => {
        const presets = new Set();
        let rooms = 0;
        const refusedPer = {};
        const perFeature = {};
        const compiled = { ok: 0, refused: 0, other: 0 };
        const saved = { version: 0, refusedDraft: 0, otherDraft: 0 };
        const wholeRefused = [];
        for (const [name, file] of rulesFiles()) {
            const rules = JSON.parse(readFileSync(file, 'utf8'));
            let any = false;
            for (const sidecars of Object.values(rules.preset_sidecars ?? {})) {
                for (const [region, entry] of Object.entries(sidecars ?? {})) {
                    if (entry?.substrate !== 'maze' || entry.playable_payload === undefined) continue;
                    any = true;
                    rooms += 1;
                    presets.add(name);
                    const payload = entry.playable_payload;
                    const why = inexpressibleFeaturesOf(payload);
                    if (why.length > 0) {
                        refusedPer[name] = (refusedPer[name] ?? 0) + 1;
                        for (const f of why) perFeature[f.feature] = (perFeature[f.feature] ?? 0) + 1;
                    }
                    const library = { library_id: 'corpus', entries: [{ entry_id: region, substrate: 'maze', payload }] };
                    try {
                        rulesJsonOf({ record: () => ({ library, overlay: emptyMazeOverlay() }) }, {}, { compileRegionAtlas });
                        compiled.ok += 1;
                        expect(why, `${name} ${region} compiled though the predicate refuses it`).toEqual([]);
                    } catch (e) {
                        if (SAYS.test(e.message)) {
                            compiled.refused += 1;
                            expect(e.message, `${name} ${region}`).toContain(`the room "${region}"`);
                        } else {
                            compiled.other += 1;
                        }
                    }
                    const save = librarySaveOf({ library: oneRoomLibrary(region, payload), overlay: emptyMazeOverlay() }, 'version');
                    if (!save.draft) saved.version += 1;
                    else if (SAYS.test(save.wontPlay)) saved.refusedDraft += 1;
                    else saved.otherDraft += 1;
                }
            }
            if (!any) continue;
            // ⛓ `seedling_playthrough_maze` cannot become one library at all (its 3 counted-Shield rooms refuse capture,
            //   `mazeLabCapture.js`) — that is the capture's refusal, not the export's, and the same at base.
            let whole = null;
            try {
                const gen = generatedMazeLibrary(rules);
                whole = librarySaveOf({ library: gen.library, overlay: gen.overlay }, 'version');
            } catch { /* not a draft naming a refused room */ }
            if (whole?.draft && SAYS.test(whole.wontPlay)) wholeRefused.push(name);
        }
        // ⛔ non-vacuity: the sweep really read the corpus
        expect(presets.size).toBe(38);
        expect(rooms).toBe(1192);
        // ⛓ the predicate
        expect(refusedPer).toEqual(REFUSED_PER_PRESET);
        expect(Object.values(refusedPer).reduce((a, b) => a + b, 0)).toBe(746);
        expect(perFeature).toEqual(ROOMS_PER_FEATURE);
        // ⛓ the REAL compile: 444 export (byte-equal to base, Phase 0), 668 refuse by name, 80 refused earlier as at base
        expect(compiled).toEqual({ ok: 444, refused: 668, other: 80 });
        // ⛓ ⚖ 5be4aa6b: one-room saves — 418 won't-play drafts naming the room, 334 versions, 440 drafts as at base
        expect(saved).toEqual({ version: 334, refusedDraft: 418, otherDraft: 440 });
        // ⛓ ⚖ a96041c3: the whole-preset saves whose draft names a refused room (20 base versions + 4 base drafts)
        expect(wholeRefused.sort()).toEqual([...WHOLE_SET_REFUSED].sort());
    });
});
