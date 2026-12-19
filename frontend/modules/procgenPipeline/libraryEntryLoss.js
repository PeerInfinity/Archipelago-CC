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

const listOf = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);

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

/**
 * Why growth stops when no room of a pack can fill a place and some were passed over for what they would lose.
 * @param {string} packName
 * @param {string} regionId
 * @param {string[]} lossSentences one `libraryEntryLossSentence` per room passed over, at least one
 */
export function noRoomSuitsSentence(packName, regionId, lossSentences) {
    const more = lossSentences.length - NAMED_ROOMS;
    return [
        `No room in "${packName}" suits ${regionId}.`,
        ...lossSentences.slice(0, NAMED_ROOMS),
        ...(more > 0 ? [more === 1 ? "1 more room can't be used for a similar reason." : `${more} more rooms can't be used for similar reasons.`] : []),
        'Try another seed, add generated rooms, or tick another pack.',
    ].join(' ');
}
