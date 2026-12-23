/**
 * "Append sphere" on a world loaded from its finished file (⚖ the maintainer 2026-12-22, "ask for the pack"). The file
 * names the room packs its rooms came from, not the packs themselves, and an append builds some of those rooms again. So
 * the panel asks for the packs that are not ticked BEFORE the append changes anything, and hands over the ticked ones.
 */
import { isLibrarySourceId, librarySourceId, resolveSphereLibrarySources } from './procgenPipelineEngine.js';
import { buildLibrarySpiralConfig } from './regionLibraryLoader.js';
import { sphereLibrarySubstrateIds, sphereRegionLibraries } from './presetRun.js';
import { atlasSourceGame, isAtlasSourceId } from './regionAtlasPool.js';
import { listed, openedRoomsRefusal } from './openedRooms.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { assembleLibraryRegionParams } from './sphereConfigHooks.js';

const PACK_IS_LOADED = (config, id) => config?.substrateConfig?.[id]?.libraryDoc != null;
const MAP_IS_LOADED = (config, id) => config?.substrateConfig?.[atlasSourceGame(id)]?.atlasDoc != null;

/** The packs and maps a world draws rooms from, each once, in the order its rooms name them. */
function sourcesOf(env) {
    const quotas = env.config?.substrateQuotas ?? {};
    return [...new Set([...(env.nodes ?? []).map((n) => n.substrate), ...Object.keys(quotas).filter((id) => quotas[id] > 0)])];
}

/**
 * Why a sphere can't be appended to a world with rooms of these sources: the panel has no way to load a map. Null without
 * one. `handedOver`: the short form (⚖ the maintainer 2026-12-23), for a line that has said "cannot be appended to" already.
 */
export function unloadableMapSentence(sourceIds, { handedOver = false } = {}) {
    const games = [...new Set(sourceIds.filter(isAtlasSourceId).map(atlasSourceGame))];
    if (games.length === 0) return null;
    const reason = `world has rooms cut from a real game's map (${listed(games)}), and the panel can't load that map`;
    return handedOver ? `this ${reason}.` : `This ${reason}, so a sphere can't be appended to it.`;
}

/** The packs this world needs that neither it nor `libraries` (the panel's ticked packs) holds, as library ids. */
function missingPacks(env, libraries) {
    const ticked = new Set(libraries.map((w) => librarySourceId(w.library.library_id)));
    return sourcesOf(env).filter((id) => isLibrarySourceId(id) && !PACK_IS_LOADED(env.config, id) && !ticked.has(id))
        .map((id) => id.slice(librarySourceId('').length));
}

/**
 * What to say instead of appending, or null when the append can go on. Changes nothing.
 * @param {object} env the finished world
 * @param {{library: object}[]} libraries the panel's ticked packs
 * @param {{library_id: string, name: string}[]} offered the packs the site offers: their titles
 */
export function appendStop(env, libraries, offered = []) {
    const map = unloadableMapSentence(sourcesOf(env).filter((id) => isAtlasSourceId(id) && !MAP_IS_LOADED(env.config, id)));
    if (map) return map;
    const opened = openedRoomsRefusal(env.config, 'append');
    if (opened) return opened;
    for (const id of sourcesOf(env)) {
        const needs = substrateRegistry.get(id)?.appendNeeds?.();
        if (needs) return needs;
    }
    const missing = missingPacks(env, libraries).map((id) => `"${offered.find((l) => l.library_id === id)?.name ?? id}"`);
    if (missing.length === 0) return null;
    const one = missing.length === 1;
    return `This world has rooms from the room ${one ? 'pack' : 'packs'} ${listed(missing)}. `
        + `Tick ${one ? 'that pack' : 'those packs'} under Region libraries, or load ${one ? 'its file' : 'their files'} there, `
        + 'then press Append sphere again.';
}

/**
 * Hand a loaded world the ticked packs, as a generated one has them. Only the packs its file names are drawn for new
 * rooms; the others can fill in when no room of those suits (the file doesn't say when one had). A world that holds its
 * packs already, or has none, is left alone.
 * @param {object} params the panel's parameters: the packs' own settings are read from them
 */
export function attachTickedPacks(env, libraries, params) {
    if (sourcesOf(env).every((id) => !isLibrarySourceId(id) || PACK_IS_LOADED(env.config, id))) return;
    const packs = sphereRegionLibraries(libraries);
    const { substrateQuotas, substrateConfig } = buildLibrarySpiralConfig(
        packs.map(({ library }) => ({ library, count: 1 })), { substrateConfig: env.config.substrateConfig });
    env.config = {
        ...env.config,
        substrateConfig,
        regionParams: {
            ...env.config.regionParams,
            ...assembleLibraryRegionParams({ substrateIds: sphereLibrarySubstrateIds(packs), mode: 'sphere', params }),
        },
    };
    env.librarySources = resolveSphereLibrarySources(substrateQuotas, { growthParams: { substrateConfig } });
}
