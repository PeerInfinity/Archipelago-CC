/**
 * The sentence for a library room that can't be used because a placed copy would lose something (⚖ the maintainer
 * 2026-12-19). What is lost is the substrate's answer (registry field `libraryEntryLoss`); the words are here, once, for
 * every way a room is placed.
 */

/** Where the sentence is read: a grown world, or the APWorld Editor's picker. */
export const LOSS_PLACES = Object.freeze({
    world: Object.freeze({ where: 'in a generated world', handRules: "its hand rules wouldn't be used there" }),
    editor: Object.freeze({ where: 'here', handRules: "its hand rules wouldn't be used" }),
});

const listOf = (words, last = 'and') => (words.length > 1 ? `${words.slice(0, -1).join(', ')} ${last} ${words.at(-1)}` : words[0]);

/** The part after the colon. */
function lossReason({ parts, unnamed, handRules }, place) {
    const parted = [...parts, ...unnamed.map((f) => `a part this version has no name for ("${f}")`)];
    return parted.length > 0 ? `it would lose ${parts.length > 0 ? 'its ' : ''}${listOf(parted)}` : handRules && place.handRules;
}

/**
 * @param {object} entry the library entry
 * @param {{parts: string[], unnamed: string[], handRules: boolean}} loss
 * @param {{where: string, handRules: string}} place one of `LOSS_PLACES`
 */
export function libraryEntryLossSentence(entry, loss, place) {
    return `"${entry.name ?? entry.entry_id}" can't be used ${place.where}: ${lossReason(loss, place)}.`;
}

/** The same, for a room the maze lab was asked to close: the sentence before it names the room. */
export const closedRoomLossSentence = (loss) => `It can't be used ${LOSS_PLACES.world.where}: ${lossReason(loss, LOSS_PLACES.world)}.`;

/**
 * What "Save to library" left out of a room, or '' (⚖ the maintainer 2026-12-22). `parts`: the substrate's answer (registry
 * field `librarySaveLeavesOut`).
 */
export const leftOutSentence = (parts) => (parts.length > 0
    ? `Its ${listOf(parts)} are left out: a room with them can't be used ${LOSS_PLACES.world.where}.` : '');

/** How many rooms the stop text names one by one. */
const NAMED_ROOMS = 3;

const counted = (n, one, many) => (n > 0 ? [`${n} ${n === 1 ? one : many}`] : []);

/** The first rooms' sentences, then how many more there are. */
function namedRooms(rooms) {
    const more = rooms.length - NAMED_ROOMS;
    return [
        ...rooms.slice(0, NAMED_ROOMS),
        ...(more > 0 ? [more === 1 ? "1 more room can't be used for a similar reason." : `${more} more rooms can't be used for similar reasons.`] : []),
    ];
}

/** Why rooms of a world can't go into a file: they hold parts it would lose. `losses`: `[{region_id, loss}]`, not empty. */
export const regionLossSentence = (losses) => namedRooms(
    losses.map(({ region_id, loss }) => libraryEntryLossSentence({ entry_id: region_id }, loss, LOSS_PLACES.world))).join(' ');

/**
 * Why growth stops when no room of the ticked packs can fill a place.
 * @param {string[]} packNames every pack tried
 * @param {string} regionId
 * @param {string[]} rooms one sentence per room passed over, the one to name first in front
 * @param {{places: number, ways: number}|null} [need] what the plan asks of the room; null when every room was passed
 *   over for what it would lose, which no other place would change
 */
export function noRoomSuitsSentence(packNames, regionId, rooms, need = null) {
    const needs = need ? [...counted(need.places, 'item place', 'item places'), ...counted(need.ways, 'way on', 'ways on')] : [];
    return [
        `No room in ${listOf(packNames.map((n) => `"${n}"`), 'or')} suits ${regionId}.`,
        ...(needs.length > 0 ? [`It needs ${listOf(needs)}.`] : []),
        ...namedRooms(rooms),
        'Try another seed, add generated rooms, or tick another pack.',
    ].join(' ');
}
