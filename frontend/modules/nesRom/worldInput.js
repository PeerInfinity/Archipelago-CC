/**
 * nesRom/worldInput — read a rules.json (one player) into what the converter
 * needs: the rooms, each deserialized by the maze's OWN `deserializeMazeWorld`
 * (never a second reader), and the AP tables beside them.
 */
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';

/**
 * @returns {{ game, player, sidecars: {room: sidecar}, rooms: Map<room, world>, regions, items, itempoolCounts, completion }}
 */
export function readMazeRules(rules, player = '1') {
    const p = String(player);
    const sidecars = rules?.preset_sidecars?.[p];
    if (!sidecars || typeof sidecars !== 'object') throw new Error(`nesRom: rules carry no preset_sidecars for player ${p}`);
    const rooms = new Map();
    for (const [name, sidecar] of Object.entries(sidecars)) {
        rooms.set(name, deserializeMazeWorld(sidecar.playable_payload));
    }
    return {
        game: rules.game_name,
        player: p,
        sidecars,
        rooms,
        regions: rules.regions?.[p] ?? {},
        items: rules.items?.[p] ?? {},
        itempoolCounts: rules.itempool_counts?.[p] ?? {},
        completion: rules.game_info?.[p]?.completion_condition ?? null,
    };
}
