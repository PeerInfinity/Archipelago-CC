/**
 * discovery/nameGate — **THE NAMES A WORLD KEEPS BACK**: one hook a world's own module fills, asked by everything that
 * discovers or prints a name. ⚖ the maintainer 2026-12-24 (11bdc014, abd9e41e).
 *
 * Discovery alone says what the player has come across. A world may add a second condition: a region, a location or an
 * exit stays undiscovered, whoever asks, until the world says it may show. `DiscoveryState` asks here before it adds
 * anything, so every way in (a reveal, the cascade at rules load, a move, a click, a tick box) passes one gate; it
 * remembers what it refused, and `refreshReveals` (discovery/index.js) asks again when the world lets something go.
 *
 * The TEXTS (`toldItemText`, `toldQueueEntry`, …) hold names back only while discovery mode is on (`gate.isOn`): with it
 * off the player has chosen to see everything, and nothing changes.
 *
 * The gate knows no substrate. With none set (every world but one that sets it) nothing is held and every text is
 * returned as it came.
 *
 * Pure: no registry, no DOM, no I/O.
 */

/** What stands for a held name. */
export const HELD_NAME = '???';

let _gate = null;

/**
 * @param {null | {
 *   isOn: () => boolean,
 *   holdsRegion: (region: string) => boolean,
 *   holdsLocation: (location: string) => boolean,
 *   holdsExit: (region: string, exit: string) => boolean,
 *   itemText: (item: string) => string,
 *   earnedExits: () => Array<{region: string, exits: string[]}>,
 * }} gate - `itemText`: the player's OWN item as a text may name it now; `earnedExits`: the exits play has opened so
 *   far, revealed again after discovery starts afresh
 */
export function setNameGate(gate) { _gate = gate ?? null; }

export const isRegionHeld = (region) => _gate?.holdsRegion(region) === true;
export const isLocationHeld = (location) => _gate?.holdsLocation(location) === true;
export const isExitHeld = (region, exit) => _gate?.holdsExit(region, exit) === true;

const tells = () => _gate !== null && _gate.isOn();

/** One of the player's own items as a text may name it now. */
export const toldItemText = (item) => (tells() && typeof item === 'string' ? _gate.itemText(item) : item);

/** An item lying at a location, as a text may name it: another player's item is never masked. */
export const toldPlacedItemText = (item, itemPlayer, ownPlayer, text = item) => {
    if (itemPlayer != null && ownPlayer != null && String(itemPlayer) !== String(ownPlayer)) return text;
    const told = toldItemText(item);
    return told === item ? text : told;
};

/** The exits play has opened, `[{region, exits}]`; empty with no gate. */
export const earnedExits = () => _gate?.earnedExits() ?? [];

const heldPlace = (name) => typeof name === 'string' && tells() && (isRegionHeld(name) || isLocationHeld(name));

/** A region or location as a text may name it now. */
export const toldPlaceName = (name, text = name) => (heldPlace(name) ? HELD_NAME : text);

/** An exit as a text may name it now. */
export const toldExitName = (region, exit) => (isExitHeldNow(region, exit) ? HELD_NAME : exit);
export const isExitHeldNow = (region, exit) => tells() && isExitHeld(region, exit);

/**
 * A queue entry as a text may name it: the same entry, or a copy whose held names read `???`. For DISPLAY only: the
 * queue keeps the entry itself.
 */
export function toldQueueEntry(entry) {
    if (!entry || !tells()) return entry;
    const place = heldPlace(entry.sourceRegion);
    const to = heldPlace(entry.destinationRegion);
    const check = heldPlace(entry.locationName);
    if (!place && !to && !check) return entry;
    const out = { ...entry };
    if (place) {
        out.sourceRegion = HELD_NAME;
        if (entry.params && entry.actionName === 'act') out.params = { ...entry.params, label: HELD_NAME };
    }
    if (to) out.destinationRegion = HELD_NAME;
    if ((place || to) && entry.exitUsed) out.exitUsed = HELD_NAME;
    if (check) out.locationName = HELD_NAME;
    return out;
}
