#!/usr/bin/env node
/**
 * Write a one-room Seedling preset, built headless from its state in
 * `procgenPipeline/presetDefs.js` (`--state=`, default `spiral`):
 *
 *   spiral → `seedling_spiral_room`: the shuffled-spiral world with ONE real
 *            Seedling room as the start region (seedling-in-the-pipeline T2),
 *            from `SEEDLING_SPIRAL_ROOM_STATE`;
 *   sphere → `seedling_sphere_room`: the sphere-growth world with ONE real
 *            Seedling room as a LEAF behind a maze gate (T3), from
 *            `SEEDLING_SPHERE_ROOM_STATE`;
 *   generated → `seedling_generated_room`: the shuffled spiral with TWO
 *            GENERATED Seedling rooms (`flash_seedling_gen`) and two maze rooms,
 *            the start room holding an AP item (seedling generated G2), from
 *            `SEEDLING_GENERATED_ROOM_STATE`;
 *   generated-leaf → `seedling_generated_leaf`: the sphere-growth world with ONE
 *            GENERATED Seedling room as a LEAF behind a maze gate, holding the
 *            victory item (seedling generated G3), from
 *            `SEEDLING_GENERATED_LEAF_STATE`;
 *   generated-host → `seedling_generated_host`: the sphere-growth world whose
 *            START is a GENERATED Seedling room HOSTING a maze child behind
 *            `Has(key_blue)` — the host enforces the door's gate (seedling
 *            generated G4), from `SEEDLING_GENERATED_HOST_STATE`;
 *   generated-swim → `seedling_generated_swim`: the sphere-growth world whose
 *            maze START holds `Progressive Swim` and whose GENERATED `post-swim`
 *            room behind `Has(Progressive Swim)` holds victory past its
 *            `watergate` (seedling swim T1), from `SEEDLING_GENERATED_SWIM_STATE`;
 *   generated-chestdoor → `seedling_generated_chestdoor`: `generated` with the
 *            `chestdoor` element — each generated room's chest is an AP location
 *            (seedling gen chestdoor), from `SEEDLING_GENERATED_CHESTDOOR_STATE`;
 *   atlas-host → `seedling_atlas_host`: the sphere-growth world (maze START)
 *            whose REAL two-door room `overworld_start__r8c0` HOSTS a maze child
 *            behind `Has(key_red)`, its back door gated `Has(key_blue)` — the host
 *            enforces both off the state manager's static data (seedling generated
 *            G6), from `SEEDLING_ATLAS_HOST_STATE`;
 *   atlas-location → `seedling_atlas_location`: the sphere-growth world whose
 *            START is the REAL `starting_house` with `key_blue` in its chest, the
 *            room's one door leading to a maze child behind `Has(key_blue)` — the
 *            chest is an atlas-named location the ATLAS arm binds where it stands
 *            (seedling generated G7), from `SEEDLING_ATLAS_LOCATION_STATE`;
 *   concept-trial → `concept_trial`: the sphere-growth world (text-adventure
 *            START, then two mazes) that names the concepts sword, guardian, swim
 *            and water — the text adventure's sword gate narrated as a guardian,
 *            the maze's swim gate painted as water (concept library T4), from
 *            `CONCEPT_TRIAL_STATE`. Not a Seedling world: the recipe writes no
 *            `flash_panel` block of its own (a Seedling preset's comes from its
 *            substrates' compile), so it takes any state unchanged.
 *   meta-trial → `meta_trial`: `concept-trial`'s world with the content set
 *            `meta` selected (`content: ['meta']`, content sets R3): the same
 *            logic, presented by the theme pack `frontend/packs/meta/`, from
 *            `META_TRIAL_STATE`.
 *   concept-maze → `concept_maze`: the MAZE-ONLY concept world (maze START, five
 *            mazes) that names sword, guardian, swim and water — both concept
 *            gates in the maze, guardian and water, plus two coloured keys; every
 *            region a maze room, so it converts to an NES ROM (nes-maze-rom S4),
 *            from `CONCEPT_MAZE_STATE`.
 *   tile-kinds-demo → `tile_kinds_demo`: the TOP-DOWN world over the committed
 *            Adventure seed-1 preset (the row's `topDownSource`, with its sphere
 *            log: what a plain page load has loaded), every region a 16×12 maze
 *            room, the packs `furniture` and (GEN-5) `ledges` named under
 *            "what exists" and the maze biome mix scattered 2 : classic 1
 *            (content sets GEN-2), from
 *            `TILE_KINDS_DEMO_STATE`.
 *
 * ONE recipe, thirteen states: the same assembly, the same bytes rule, the same
 * `--check`.
 *
 * The preset is a FUNCTION of that committed state, never a hand edit: this
 * script builds it through `presetRun.js` — the assembly the Procgen Pipeline
 * panel's Generate calls (`buildRunFromState` → `runPresetHeadless`) — with the
 * panel's whole registry loaded (`REGISTRY_LIBRARIES`), and writes the rules.json
 * the way the sibling JS-pipeline presets are written (`JSON.stringify(…, null, 2)`,
 * `dump-sphere-growth.js --rules-out`). `--check` rebuilds and compares bytes
 * (the `make-seedling-starter-atlas.mjs --check` precedent), so a change to the
 * engine, the maze generator or the flash_seedling content source that moves
 * this world goes red here rather than leaving a stale preset behind.
 *
 * Registration is separate and done once per preset
 * (`scripts/utils/register-preset.py --game-id <game id> <file>`); each is a dev
 * preset, listed in `scripts/release/preserved-dev-presets.txt`, not in
 * `preset_files.live.json`. The box gates that PLAY them are
 * `check-seedling-spiral-room-play.mjs`, `check-seedling-sphere-room-play.mjs`,
 * `check-seedling-generated-room-play.mjs`, `check-seedling-generated-leaf-play.mjs`,
 * `check-seedling-generated-host-play.mjs`, `check-seedling-generated-swim-play.mjs`,
 * the in-app row `seedling-wasm-generated-chestdoor-chest` (for `generated-chestdoor`),
 * `check-seedling-atlas-host-play.mjs`, `check-seedling-atlas-location-play.mjs`,
 * `check-concept-trial-play.mjs`, the in-app row `meta-trial-plays` (for `meta-trial`), `check-concept-maze-play.mjs`
 * (for `concept-maze`) and the in-app row `playback-bot-tile-kinds-demo` (for `tile-kinds-demo`).
 *
 * Usage:
 *   node scripts/procgen/make-seedling-spiral-room-preset.mjs [--state=spiral|sphere|generated|generated-leaf|generated-host|generated-swim|generated-chestdoor|atlas-host|atlas-location|concept-trial|meta-trial|concept-maze|tile-kinds-demo] [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { argvHelp } from './argvHelp.js';

argvHelp(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
/** Each preset this recipe writes: the presetDefs export it is a function of, and where it goes. */
export const PRESETS = Object.freeze({
    spiral: Object.freeze({ stateExport: 'SEEDLING_SPIRAL_ROOM_STATE', gameId: 'seedling_spiral_room' }),
    sphere: Object.freeze({ stateExport: 'SEEDLING_SPHERE_ROOM_STATE', gameId: 'seedling_sphere_room' }),
    generated: Object.freeze({ stateExport: 'SEEDLING_GENERATED_ROOM_STATE', gameId: 'seedling_generated_room' }),
    'generated-leaf': Object.freeze({ stateExport: 'SEEDLING_GENERATED_LEAF_STATE', gameId: 'seedling_generated_leaf' }),
    'generated-host': Object.freeze({ stateExport: 'SEEDLING_GENERATED_HOST_STATE', gameId: 'seedling_generated_host' }),
    'generated-swim': Object.freeze({ stateExport: 'SEEDLING_GENERATED_SWIM_STATE', gameId: 'seedling_generated_swim' }),
    'generated-chestdoor': Object.freeze({ stateExport: 'SEEDLING_GENERATED_CHESTDOOR_STATE',
        gameId: 'seedling_generated_chestdoor' }),
    'atlas-host': Object.freeze({ stateExport: 'SEEDLING_ATLAS_HOST_STATE', gameId: 'seedling_atlas_host' }),
    'atlas-location': Object.freeze({ stateExport: 'SEEDLING_ATLAS_LOCATION_STATE',
        gameId: 'seedling_atlas_location' }),
    'concept-trial': Object.freeze({ stateExport: 'CONCEPT_TRIAL_STATE', gameId: 'concept_trial' }),
    'meta-trial': Object.freeze({ stateExport: 'META_TRIAL_STATE', gameId: 'meta_trial' }),
    'concept-maze': Object.freeze({ stateExport: 'CONCEPT_MAZE_STATE', gameId: 'concept_maze' }),
    // ⛓ GEN-2 — a top-down state realises a SOURCE: the committed preset it was recorded over (its sphere log beside it).
    'tile-kinds-demo': Object.freeze({
        stateExport: 'TILE_KINDS_DEMO_STATE', gameId: 'tile_kinds_demo',
        topDownSource: 'frontend/presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json',
    }),
});
const imp = (rel) => import(pathToFileURL(path.join(repoRoot, rel)));

/**
 * ⛓ GEN-2 — a top-down row's source: `{ topDownSource, sphereLog }` read from the committed preset it names (the
 * `_sphere_log.jsonl` beside it, the log a page load of that preset reads), or `{}` for a row with none.
 */
export function topDownContextOf(preset) {
    if (!preset.topDownSource) return {};
    const rules = path.join(repoRoot, preset.topDownSource);
    const log = rules.replace(/_rules\.json$/, '_sphere_log.jsonl');
    return {
        topDownSource: JSON.parse(fs.readFileSync(rules, 'utf8')),
        sphereLog: fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)),
    };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

async function main() {
    const choice = process.argv.find((a) => a.startsWith('--state='))?.slice('--state='.length) ?? 'spiral';
    const preset = PRESETS[choice];
    if (!preset) {
        console.error(`ERROR: --state=${choice} names no preset of this recipe — choose one of `
            + `${Object.keys(PRESETS).join(', ')}`);
        process.exit(2);
    }
    const OUT_FILE = path.join(repoRoot, `frontend/presets/${preset.gameId}/AP_1/AP_1_rules.json`);
    const { REGISTRY_LIBRARIES } = await import('./reference/registry.mjs');
    for (const rel of REGISTRY_LIBRARIES) {
        // eslint-disable-next-line no-await-in-loop
        await imp(rel);
    }
    const { [preset.stateExport]: state } = await imp('frontend/modules/procgenPipeline/presetDefs.js');
    const { prepareRunFromState, runPresetHeadless } = await imp('frontend/modules/procgenPipeline/presetRun.js');
    const { nodePackIo } = await imp('frontend/modules/contentPacks/nodePackIo.js');

    // ⛓ CONTENT SETS C3 — the world's content set loads first (an empty stack reads nothing).
    const { rulesJson, ms } = await runPresetHeadless(
        await prepareRunFromState(structuredClone(state), { io: nodePackIo(), ...topDownContextOf(preset) }));
    const text = JSON.stringify(rulesJson, null, 2);
    const rel = path.relative(repoRoot, OUT_FILE);
    const sidecars = Object.entries(rulesJson.preset_sidecars?.['1'] ?? {});
    const summary = `${sidecars.length} regions (${sidecars.map(([r, s]) => `${r}:${s.substrate}`).join(', ')}), `
        + `start ${rulesJson.regions['1'].Menu.exits[0].connected_region}, built in ${ms} ms`;

    if (process.argv.includes('--check')) {
        const committed = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : null;
        if (committed !== text) {
            console.error(`ERROR: ${rel} differs from a fresh build of ${preset.stateExport}`
                + `${committed === null ? ' (the file is missing)' : ''} — ${summary}`);
            process.exit(1);
        }
        console.log(`OK: ${rel} matches a fresh build — ${summary}`);
    } else {
        fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
        fs.writeFileSync(OUT_FILE, text);
        console.log(`wrote ${rel} — ${summary}`);
    }
}
