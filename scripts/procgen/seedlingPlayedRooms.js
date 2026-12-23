/**
 * THE ROOMS A PRESET'S GAME PLAYS, FOR A NODE CALLER (slice `rules-l3-app-landing`). The panel learns them from its
 * randomized load; a tool or test that asks the same question runs that very load here (`loadSeedlingRandomizer`, files
 * for fetches), so "does this preset deliver changed rooms?" is decided in one place and never typed.
 *
 * ⛓ The JS runtime's load is asked: it needs no wasm manifest, so this runs in a checkout without the wasm submodule.
 * The two runtimes differ only where a wasm build's `tag` capability has a location to tag (measured 2026-12-23: no
 * committed preset has one, and both answer alike for all of them).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { mapDocumentPath } from '../../frontend/modules/flashPanel/mapDocumentPath.js';
import { playedMapDocument, playedReturnSpawns } from '../../frontend/modules/flashPanel/playedMapDocument.js';
import { loadSeedlingRandomizer } from '../../frontend/modules/flashPanel/seedlingRandomizerWiring.js';
import { atlasRoomRegions } from '../../frontend/modules/seedlingDemo/seedlingAtlasCheckTable.js';

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/**
 * `{mapDoc, set, returnSpawns}`: the rooms the game plays under `rules` (the preset's own map document, same object
 * shape), the delivered set (null = the built-in map) and the return spawns the panel hands the binding.
 * ⛔ Rules with real rooms whose load is REFUSED throw by name: the raw map would be a guess about a game that is not
 * the preset's.
 */
export async function playedRoomsOf(rules, slot = '1') {
    const raw = readJson(join(FRONTEND, mapDocumentPath(rules, slot).path));
    let set = null;
    if (atlasRoomRegions(rules, slot).length > 0) {
        const loaded = await loadSeedlingRandomizer({
            flashPanel: rules.flash_panel?.[slot] ?? null,
            transport: 'js',
            rawRules: rules,
            locations: new Map(Object.values(rules.regions?.[slot] ?? {})
                .flatMap((r) => (r.locations ?? []).map((l) => [l.name, l]))),
            playerId: slot,
            gameConfig: readJson(join(FRONTEND, 'modules/flashPanel/games/seedling.json')),
            baseUrl: pathToFileURL(`${FRONTEND}/`).href,
            fetchJson: async (url) => readJson(fileURLToPath(url)),
            importModule: (url) => import(url),
        });
        if (loaded.verdict !== 'eligible') throw new Error(`playedRoomsOf: the randomized load refuses these rules — ${loaded.why}`);
        set = loaded.set ?? null;
    }
    return { mapDoc: playedMapDocument(raw, set), set, returnSpawns: playedReturnSpawns(raw, set) };
}
