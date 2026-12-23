/**
 * flashPanel/playedMapDocument — **THE ROOMS THE GAME PLAYS, AS A MAP DOCUMENT** (slice `rules-l3-app-landing`,
 * ⚖ the maintainer 2026-12-23).
 *
 * The map document a preset names (`mapDocumentPath`) is the faithful extract of the game's own rooms. The game plays
 * them only when nothing was delivered. The randomized load (`seedlingRandomizerWiring.loadSeedlingRandomizer`) decides
 * that: its answer's `set` is the level set it delivers (the vanilla arm's patched and rewritten rooms, an atlas arm's
 * retagged ones, a held custom set's own), or null when the arm only binds. So a reader that asks where a door puts the
 * player takes the answer from HERE, with that `set`: no preset, level or patch is named, and a room change that moves
 * a landing reaches every such reader by itself.
 *
 * ⛔ The reason, played: the L3 ghost rock was moved onto the raw map's landing of L111's door, and the app, reading the
 * raw map, put the player inside the rock.
 *
 * ⛔ Dependency-free but for the table itself: the panel's static closure and the lazy wiring both import it.
 */
import { returnSpawnTable } from './seedlingReturnSpawns.js';

/**
 * A record-sourced level set's rooms as a map document's `levels` (keyed by POSITION: the room id the game loads).
 * A room with no record is refused by name: resolving an `embed`/`xml` room needs the OEL parser.
 */
export function levelsOfRecordSet(set, what = 'the delivered level set') {
    return (set?.rooms ?? []).map((room, level) => {
        const record = room?.source?.record;
        if (!record || typeof record !== 'object' || !Array.isArray(record.entities)) {
            throw new Error(`${what} ${JSON.stringify(set?.set_id ?? null)}: rooms[${level}] `
                + `${JSON.stringify(room?.name ?? null)} is not record-sourced (source: `
                + `${JSON.stringify(Object.keys(room?.source ?? {}))}) — the player delivers a set's own records only`);
        }
        return { ...record, level };
    });
}

/**
 * @param {object} mapDoc  the map document the preset names
 * @param {object|null} deliveredSet  the REAL-room set the randomized load delivers; null = the game's built-in map
 * @returns {object} `mapDoc` itself with nothing delivered, else a copy whose `levels` are the delivered rooms
 */
export function playedMapDocument(mapDoc, deliveredSet) {
    return deliveredSet ? { ...mapDoc, levels: levelsOfRecordSet(deliveredSet) } : mapDoc;
}

/** The return spawns of the rooms the game plays: what `resolveArrivalSpawn` is handed for this preset. */
export const playedReturnSpawns = (mapDoc, deliveredSet) => returnSpawnTable(playedMapDocument(mapDoc, deliveredSet));
