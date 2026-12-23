/**
 * Rooms a finished file brings back without a floor to read: their substrate has no `extractPathsAndObstacles`. Their
 * places, exits and rules come from the file's own region. The settings they were made with come from the file's record
 * (`procgen_metadata[p].room_settings`), or, in a file without one, from what the rooms say and the kind's defaults.
 * No substrate is named here: what a kind has to say is on its registry entry (`roomSettingsIn`, `openedFrom`,
 * `openedRoomRefusals`, `appendNeeds`).
 */
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

export const ROOM_SETTINGS_KEY = 'room_settings';

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const jsonCopy = (v) => JSON.parse(JSON.stringify(v));
const hasFloorReader = (entry) => typeof entry?.extractPathsAndObstacles === 'function';
export const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** The kinds without a floor reader that built rooms of this tree themselves (a pack's room has the pack's id). */
function kindsWithoutFloor(nodes) {
    const ids = [...new Set((nodes ?? []).filter((n) => n.cell).map((n) => n.substrate))];
    return ids.map((id) => substrateRegistry.get(id)).filter((entry) => entry && !hasFloorReader(entry));
}

/** A room's places, exits and rules as the file's region has them; items from `canonical_placements` first. */
export function roomRulesFromFile(region_id, fileRegion, placements) {
    const prefix = `${region_id}__`;
    return {
        region_id,
        exits: (fileRegion?.exits ?? []).map((e) => ({
            id: e.name, target_region: e.connected_region ?? null, paths: [], access_rule: e.access_rule,
        })),
        locations: (fileRegion?.locations ?? []).map((l) => ({
            id: l.name.startsWith(prefix) ? l.name.slice(prefix.length) : l.name,
            item: placements?.[l.name] ?? l.item?.name ?? null,
            position: null,
            paths: [],
            access_rule: l.access_rule,
            global_name: l.name,
        })),
    };
}

/** The settings of a kind, out of the config: every one, the defaults too. */
function settingsOf(entry, config) {
    const defaults = entry.defaultProcgenParams ?? {};
    // a run without `procgenParams` prices with the entry's defaults
    const from = { ...(entry.roomSettingsIn === 'procgenParams' ? defaults : {}), ...config[entry.roomSettingsIn] };
    const keys = entry.roomSettingsIn === 'regionParams'
        ? Object.keys(entry.buildRegionParams({ params: defaults, mode: 'sphere' })) : Object.keys(defaults);
    return jsonCopy(Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]])));
}

/**
 * `{room_settings: {<kind>: {...}}}` for the metadata block of a world with rooms of a kind that has settings, else `{}`.
 * A kind whose settings an opened file didn't say stays out, for good: what the config holds for it is partly a guess.
 */
export function recordedRoomSettingsOf(nodes, config) {
    const unsaid = config.openedRooms?.unsaid ?? [];
    const kinds = kindsWithoutFloor(nodes).filter((e) => e.roomSettingsIn && !unsaid.includes(e.id));
    if (kinds.length === 0) return {};
    return { [ROOM_SETTINGS_KEY]: Object.fromEntries(kinds.map((e) => [e.id, settingsOf(e, config)])) };
}

/**
 * The config without a note about where an opened world comes from, once an edit in the steps has made it untrue:
 * - `openedRooms` goes when step 3 builds every room from the start: no room is the file's any more, and what the config
 *   holds is what the rooms are made with;
 * - `openedFromFile` goes when step 2b runs from the start: only then does the world have the random state a file lacks,
 *   and a change of kind leaves the rooms in their places.
 */
export function withoutSign(config, sign) {
    if (config?.[sign] === undefined) return config;
    const { [sign]: _, ...rest } = config;
    return rest;
}

/** The settings every room that states them agrees on. */
function agreedSettings(entry, payloads) {
    const said = payloads.map((p) => entry.procgenParamsFromPayload?.(p) ?? {});
    const out = {};
    for (const key of new Set(said.flatMap((s) => Object.keys(s)))) {
        const values = said.map((s) => s[key]).filter((v) => v !== undefined);
        if (values.every((v) => JSON.stringify(v) === JSON.stringify(values[0]))) out[key] = values[0];
    }
    return out;
}

/**
 * What a finished file gives back for its rooms without a floor: null when it has none, else
 * `{regionParams, procgenParams, openedRooms}`. `openedRooms` stays on the config: `kinds`, `unsaid` (the kinds whose
 * settings the file doesn't say), `topDown`, and `keptBlocks` (top-level blocks to write back as the file has them).
 * Calls each kind's `prepareSphereGrowth`, as a generation does, with the file's starting items for its pool.
 */
export function openRoomsOfFile(rulesJson, playerId, nodes, regionIdOf) {
    const kinds = kindsWithoutFloor(nodes);
    if (kinds.length === 0) return null;
    const meta = rulesJson.procgen_metadata[playerId];
    const sidecars = rulesJson.preset_sidecars?.[playerId] ?? {};
    const startingPool = {};
    for (const item of rulesJson.starting_items?.[playerId] ?? []) startingPool[item] = (startingPool[item] ?? 0) + 1;
    const regionParams = {};
    let procgenParams = null;
    const unsaid = [];
    const keptBlocks = {};
    for (const entry of kinds) {
        const recorded = meta[ROOM_SETTINGS_KEY]?.[entry.id];
        const payloads = nodes.filter((n) => n.cell && n.substrate === entry.id)
            .map((n) => sidecars[regionIdOf(n)]?.playable_payload);
        const blockKeys = Object.keys(entry.rulesJsonBlocks?.() ?? {});
        const blocks = Object.fromEntries(blockKeys.map((k) => [k, rulesJson[k]?.[playerId]]));
        const opened = entry.openedFrom?.({ blocks }) ?? {};
        if (opened.keepBlocks) {
            keptBlocks[entry.id] = Object.fromEntries(Object.entries(blocks).filter(([, v]) => v !== undefined));
        }
        const params = { ...entry.defaultProcgenParams, ...agreedSettings(entry, payloads), ...opened.params };
        Object.assign(regionParams, entry.roomSettingsIn === 'regionParams' && isObject(recorded)
            ? jsonCopy(recorded) : entry.buildRegionParams?.({ params, mode: 'sphere' }));
        if (entry.roomSettingsIn === 'procgenParams' && isObject(recorded)) procgenParams = { ...procgenParams, ...recorded };
        if (entry.roomSettingsIn && !isObject(recorded)) unsaid.push(entry.id);
        const prep = entry.prepareSphereGrowth?.({
            itemPool: { ...startingPool }, quotas: { [entry.id]: 1 }, startSubstrate: null,
            seed: rulesJson.generation_seed ?? 1, params, substrateId: entry.id,
        });
        Object.assign(regionParams, prep?.regionParams);
    }
    return {
        regionParams,
        procgenParams,
        openedRooms: {
            kinds: kinds.map((e) => e.id),
            ...(unsaid.length ? { unsaid } : {}),
            ...(meta.driver === 'sphere-growth' ? {} : { topDown: true }),
            ...(Object.keys(keptBlocks).length ? { keptBlocks } : {}),
        },
    };
}

/**
 * The node with what a Re-roll reads and an opened file's tree doesn't have, from its room: the region's name (its seed)
 * and the items to place again. A copy, so the lists of the panel stay as they were.
 */
export function nodeWithItsRoom(node, region) {
    if (node.items) return node;
    const items = region.extracted_rules.locations.filter((l) => l.item).map((l, i) => ({ id: `loc_${i}`, item: l.item }));
    return { ...node, region_id: region.region_id, items };
}

/**
 * ⚖ the maintainer 2026-12-23: what to say when a file that doesn't tell its rooms' settings is loaded, or null. Settings
 * that only price a loop-mode world matter only there. Not for a top-down world: a sphere can't be appended to one.
 */
export function unsaidSettingsSentence(config) {
    if (config?.openedRooms?.topDown) return null;
    const kinds = (config?.openedRooms?.unsaid ?? []).map((id) => substrateRegistry.get(id))
        .filter((e) => e && (e.roomSettingsIn !== 'procgenParams' || config.enableLoopMode));
    if (kinds.length === 0) return null;
    return `This file doesn't say all the settings its ${listed(kinds.map((e) => e.label))} rooms were made with. `
        + 'When Append builds rooms again, it uses the default for what is missing.';
}

/**
 * What these kinds' rooms don't let an opened world do (`openedRoomRefusals[action]` of their registry entries), or null:
 * `append` a sphere, `reRoll` such a room, drop the last sphere to build it again (`previousSphere`); `handOver` is `append` as the APWorld editor's line ends.
 */
export function roomsRefusal(kinds, action) {
    for (const id of kinds) {
        const refusal = substrateRegistry.get(id)?.openedRoomRefusals?.[action];
        if (refusal) return refusal;
    }
    return null;
}

/** `roomsRefusal` for a world the panel has: null in one that wasn't opened from its finished file. */
export function openedRoomsRefusal(config, action, kinds = config?.openedRooms?.kinds) {
    return config?.openedRooms ? roomsRefusal(kinds, action) : null;
}

/**
 * Why a room's kind can't be changed in step 3, or null. That builds every room again, and a finished file doesn't hold
 * what the old places need (⚖ the maintainer 2026-12-23: one rule for every opened world).
 */
export function changeKindRefusal(config) {
    return config?.openedFromFile ? 'This world was opened from its finished file, so a room\'s kind can\'t be changed here. '
        + 'An envelope saved when the world was made still allows it.' : null;
}
