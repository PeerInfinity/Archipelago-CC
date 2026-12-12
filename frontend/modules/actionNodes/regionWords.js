/**
 * actionNodes/regionWords — **EVERY PLAYER-VISIBLE WORD OF REGIONS AND TRAVEL** (AN-REGIONS-1), in one place.
 *
 * The wording follows the mystery game's own box (`ui/world.js`: "You are at the quay.", "1 h to get to the
 * boatyard"). ⚑ Proposed to the maintainer through mpa-3 (Phase 0 §6); a ruling changes the words here and nowhere else.
 * A region's own name (`regions[id].name`, a mystery export's region `label`) is the world's, used verbatim.
 *
 * Pure: no registry, no DOM, no I/O.
 */

/** The card line beside the price, when the way there costs something: "+2 h to get to the boatyard". */
export function travelCardText(amountText, regionName) {
    return `+${amountText} to get to ${regionName}`;
}

/** The part of the card's click line before any wait: "2 h to get to the boatyard". */
export function travelClickText(amountText, regionName) {
    return `${amountText} to get to ${regionName}`;
}

/** The Resources panel's line: "You are at the quay." */
export function whereYouAreText(regionName) {
    return `You are at ${regionName}.`;
}

/** The start gate's refusal of a queued act whose stated way is no longer the way (`travel-changed`). */
export function travelChangedText(nodeName, liveText, statedText) {
    return `the way to ${nodeName} now takes ${liveText} (queued with ${statedText}): queue it again`;
}
