// worldHasDungeons.js - does the loaded world have dungeons? (slice frontend-firstload-fixes)
//
// ⚖ the maintainer 2026-12-13: "the dungeons panel is only for alttp worlds". The signal is the rules' own
// `dungeons` data, not a list of game names: the exporter writes `dungeons` only for a player whose game handler
// yields dungeons (exporter.py, process_regions), which today is A Link to the Past (and worlds derived from it).
//
// Pure, so it is pinned without a browser. It reads the three shapes the data takes:
//  · the proxy's static data: `dungeons` is a Map (stateManagerProxy.js converts the worker's array);
//  · the worker's array of [name, dungeon] entries;
//  · a rules.json: `dungeons` keyed by player id → { name: dungeon }; pass `player` to read one player's.

function sizeOf(value) {
    if (value == null) return 0;
    if (value instanceof Map) return value.size;
    if (Array.isArray(value)) return value.length;
    if (typeof value === 'object') return Object.keys(value).length;
    return 0;
}

/**
 * @param {object|null|undefined} staticData - the proxy's static data, or a parsed rules.json.
 * @param {string|number|null} [player=null] - read the rules.json shape for this player id.
 * @returns {boolean} true when the world (that player's, if given) lists at least one dungeon.
 */
export function worldHasDungeons(staticData, player = null) {
    const dungeons = staticData?.dungeons;
    if (dungeons == null) return false;
    if (player != null) {
        const key = String(player);
        const perPlayer = dungeons instanceof Map ? dungeons.get(key) : dungeons[key];
        return sizeOf(perPlayer) > 0;
    }
    return sizeOf(dungeons) > 0;
}
