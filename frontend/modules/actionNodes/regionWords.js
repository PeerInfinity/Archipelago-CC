/**
 * actionNodes/regionWords — **EVERY PLAYER-VISIBLE WORD OF REGIONS AND MOVES** (AN-REGIONS-1, AN-EXITS-1), in one place.
 *
 * ⚖ the maintainer 2026-12-11 (AN-EXITS-1): moving is an act of its own, an exit node per direction ("Go to" by default, or
 * the data's own `label`); an action elsewhere asks before it goes there (the route dialog: "{Region} is not where
 * you are.", a line per move, the action, "Total: …", Accept / Cancel; no way: "There is no open way to {region}
 * yet." OK). A region's own name (`regions[id].name`, a mystery export's region `label`) is the world's, used
 * verbatim. A ruling changes the words here and nowhere else.
 *
 * Pure: no registry, no DOM, no I/O.
 */

/** The Resources panel's line: "You are at the quay." */
export function whereYouAreText(regionName) {
    return `You are at ${regionName}.`;
}

/** An exit's label when the data gives none: "Go to the boatyard". */
export function goToText(regionName) {
    return `Go to ${regionName}`;
}

/** The first letter of a sentence capitalised ("the boatyard" → "The boatyard"). */
const sentence = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

/** The route dialog's first line, and the refusal of an act elsewhere: "The boatyard is not where you are." */
export function notWhereYouAreText(regionName) {
    return `${sentence(regionName)} is not where you are.`;
}

/** The route dialog's line for no way there: "There is no open way to the boatyard yet." */
export function noOpenWayText(regionName) {
    return `There is no open way to ${regionName} yet.`;
}

/** A route dialog line: "Go to the boatyard: 1 h" (a move or the action, then its amount). */
export function routeLineText(what, amountText) {
    return `${what}: ${amountText}`;
}

/** The action's amount on its route line when it waits first: "waits 1 h (opens 17:00), then 30 min". */
export function routeWaitText(waitText, opensText, amountText) {
    return `waits ${waitText} (opens ${opensText}), then ${amountText}`;
}

/** The route dialog's last line: "Total: 1 h 30 min". */
export function routeTotalText(amountText) {
    return `Total: ${amountText}`;
}

/** The route dialog's buttons. */
export const ROUTE_ACCEPT = 'Accept';
export const ROUTE_CANCEL = 'Cancel';
export const ROUTE_OK = 'OK';

/** A world without regions is refused (⚖ the maintainer 2026-12-29). What the player then reads: the window's lines, and the panel's text. */
export const OLD_WORLD_LINES = Object.freeze([
    "This Action Nodes world can't be played.",
    'It was made with an older version of the app, in which actions had no regions. Make the world again to play it.',
]);
