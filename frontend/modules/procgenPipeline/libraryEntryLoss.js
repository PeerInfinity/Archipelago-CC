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

/**
 * @param {object} entry the library entry
 * @param {{parts: string[], unnamed: string[], handRules: boolean}} loss
 * @param {{where: string, handRules: string}} place one of `LOSS_PLACES`
 */
export function libraryEntryLossSentence(entry, { parts, unnamed, handRules }, place) {
    const parted = [...parts, ...unnamed.map((f) => `a part this version has no name for ("${f}")`)];
    const why = parted.length > 0 ? `it would lose ${parts.length > 0 ? 'its ' : ''}${listOf(parted)}` : handRules && place.handRules;
    return `"${entry.name ?? entry.entry_id}" can't be used ${place.where}: ${why}.`;
}

/** How many rooms the stop text names one by one. */
const NAMED_ROOMS = 3;

const counted = (n, one, many) => (n > 0 ? [`${n} ${n === 1 ? one : many}`] : []);

/**
 * Why growth stops when no room of the ticked packs can fill a place.
 * @param {string[]} packNames every pack tried
 * @param {string} regionId
 * @param {string[]} rooms one sentence per room passed over, the one to name first in front
 * @param {{places: number, ways: number}|null} [need] what the plan asks of the room; null when every room was passed
 *   over for what it would lose, which no other place would change
 */
export function noRoomSuitsSentence(packNames, regionId, rooms, need = null) {
    const more = rooms.length - NAMED_ROOMS;
    const needs = need ? [...counted(need.places, 'item place', 'item places'), ...counted(need.ways, 'way on', 'ways on')] : [];
    return [
        `No room in ${listOf(packNames.map((n) => `"${n}"`), 'or')} suits ${regionId}.`,
        ...(needs.length > 0 ? [`It needs ${listOf(needs)}.`] : []),
        ...rooms.slice(0, NAMED_ROOMS),
        ...(more > 0 ? [more === 1 ? "1 more room can't be used for a similar reason." : `${more} more rooms can't be used for similar reasons.`] : []),
        'Try another seed, add generated rooms, or tick another pack.',
    ].join(' ');
}
