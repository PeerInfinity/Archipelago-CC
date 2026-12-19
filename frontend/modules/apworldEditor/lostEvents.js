/**
 * apworldEditor/lostEvents — **WHAT A REPLACED ROOM TOOK WITH IT**: the events the old room gave, that nothing gives
 * now, and that the rules still ask for.
 *
 * ⚖ the maintainer 2026-12-16 (b4589528-706a-49eb-815f-6a492049592c): the editor warns; it never refuses. One exported
 * check, asked by the panel's one way to apply an op (`_applyOp`), so every route that replaces a room goes through
 * it. Pure: it reads two documents and changes neither.
 *
 * AN EVENT counts when only a room can give it: its location has no AP id, and `stateManager/core/eventKinds.js` says
 * that neither the state manager (on reach) nor the player (as an ordinary check) collects it.
 *
 * A ROOM GIVES an event when its substrate's own reader of AP location names (the registry's `apLocationNamesOf`) lists
 * it. ⚠ That is BY NAME, not by play: a room that kept a lock but lost the button that opens it still counts as giving
 * the lock's event. The maze's list also reads an obstacle's single `event` only where the obstacle `activates`
 * something, though its runtime would collect any; no committed room has one without
 * (`mazeRoom/mazeLocationNames.test.js`).
 *
 * The check stays SILENT where it cannot tell: the region that holds the event's location has no sidecar entry, or a
 * room whose substrate lists no names.
 *
 * The rules read are `itemReferencesInDocument`'s: exits, locations and the goal, at any depth, this player only.
 * ⚠ A document's `helpers` are not read.
 *
 * ⛓ `lostRooms` is the second check, asked at the same place: the OTHER regions the replaced room was the room of (a
 * level whose one room several regions share), which have none now.
 */

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { itemReferencesInDocument } from '../procgenCore/ruleItemNames.js';
import { sharedWorldAliasError } from '../procgenCore/sidecarFields.js';
import { autoCollectsEvent, playerChecksEvent } from '../stateManager/core/eventKinds.js';
import { AP_LOCATION_NAMES_SLOT, askCarrier, payloadBuiltBy } from './sidecarIssues.js';

/** How many events one warning lists, and how many rules per event, before it says how many more there are. */
export const LOST_EVENTS_LISTED = 3;
export const LOST_EVENT_RULES_LISTED = 3;
/** How many regions without a room one warning names, before it says how many more there are. */
export const LOST_ROOMS_LISTED = 3;

/** True when only a room can give this location's item. */
const needsARoom = (loc) => (loc?.id === null || loc?.id === undefined)
    && !autoCollectsEvent(loc) && !playerChecksEvent(loc);

const locationsOf = (doc, player) => Object.entries(doc?.regions?.[player] ?? {})
    .flatMap(([region, r]) => (r?.locations ?? []).map((loc) => ({ region, loc })));

/**
 * The AP location names one entry's room lists, or null when they cannot be read.
 * ⚠ A substrate change is two edits: the picker first relabels the entry, and the old room stays until Generate
 * replaces it. So a room is read as the substrate whose keys it has (`payloadBuiltBy`), not as its label, or the
 * warning would come on the label and be missing on the replacement.
 */
function namesOf(entry) {
    const payload = entry?.playable_payload;
    if (!payload) return null;
    const built = payloadBuiltBy(payload);
    const relabelled = built.length === 1 && built[0] !== entry.substrate;
    const reg = substrateRegistry.get(relabelled ? built[0] : entry.substrate);
    return reg ? askCarrier(reg, AP_LOCATION_NAMES_SLOT, payload).names ?? null : null;
}

/** name → the regions whose rooms list it, over one slot's sidecars. */
function giversOf(sidecars) {
    const givers = new Map();
    for (const [region, entry] of Object.entries(sidecars)) {
        for (const name of namesOf(entry) ?? []) givers.set(name, [...(givers.get(name) ?? []), region]);
    }
    return givers;
}

/** True when nobody can say whether `region`'s room gives its locations. A shared level's member has no room of its
 *  own: the level's room, another entry, answers for it. */
function cannotTell(sidecars, region) {
    const entry = sidecars[region];
    if (!entry) return true;
    const member = !entry.playable_payload && typeof entry.shared_world === 'string';
    return !member && namesOf(entry) === null;
}

const placeOf = (ref) => {
    if (ref.completion) return { kind: 'goal' };
    return ref.exitName !== undefined ? { kind: 'exit', name: ref.exitName } : { kind: 'location', name: ref.locationName };
};

/**
 * The events a room of `before` gave, that nothing in `after` gives, and that `after`'s rules still ask for.
 *
 * @param {object} before the document before an edit
 * @param {object} after the document after it
 * @param {string} player the slot
 * @returns {Array<{event: string, regions: string[], rules: Array<{kind: 'exit'|'location'|'goal', name?: string}>}>}
 *   in the order the rules ask for them; `regions` are the regions whose old rooms gave it
 */
export function lostEvents(before, after, player) {
    const p = String(player);
    const was = locationsOf(before, p).filter(({ loc }) => needsARoom(loc) && loc.item?.name);
    if (was.length === 0) return [];
    const sidecars = after?.preset_sidecars?.[p] ?? {};
    const oldGivers = giversOf(before?.preset_sidecars?.[p] ?? {});
    const newGivers = giversOf(sidecars);
    const gone = was.filter(({ loc }) => oldGivers.has(loc.name) && !newGivers.has(loc.name));
    if (gone.length === 0) return [];

    const start = new Set(after?.starting_items?.[p] ?? []);
    const stillGiven = new Set(locationsOf(after, p)
        .filter(({ region, loc }) => !needsARoom(loc) || newGivers.has(loc.name) || cannotTell(sidecars, region))
        .map(({ loc }) => loc.item?.name));
    const lost = new Map();
    for (const { loc } of gone) {
        const event = loc.item.name;
        // a region that was deleted has no new room: that is no replacement
        const regions = oldGivers.get(loc.name).filter((r) => after?.regions?.[p]?.[r]);
        if (!start.has(event) && !stillGiven.has(event) && regions.length > 0) lost.set(event, regions);
    }
    const asked = new Map();
    for (const ref of itemReferencesInDocument(after, p)) {
        if (!lost.has(ref.name)) continue;
        if (!asked.has(ref.name)) asked.set(ref.name, new Map());
        const rule = placeOf(ref);
        asked.get(ref.name).set(JSON.stringify(rule), rule);
    }
    return [...asked].map(([event, rules]) => ({ event, regions: lost.get(event), rules: [...rules.values()] }));
}

const sayRule = (rule) => (rule.kind === 'goal' ? 'the goal' : `${rule.kind} "${rule.name}"`);
const sayRules = (rules) => {
    const more = rules.length - LOST_EVENT_RULES_LISTED;
    return rules.slice(0, LOST_EVENT_RULES_LISTED).map(sayRule).join(', ') + (more > 0 ? `, and ${more} more` : '');
};

/**
 * The warning, or null when nothing was lost. Every word of it is in this function and the two above.
 * ⚖ the maintainer 2026-12-16 (14503ae4-fbc1-460f-8a2b-9755d26cc179): "This text, the version for several events, and
 * this place. The replacement still goes through."; one event with several rules: f0db5ddb-20ef-45f7-acc9-5d88c5d7a2d3.
 *
 * @param {ReturnType<typeof lostEvents>} lost
 * @returns {string|null}
 */
export function describeLostEvents(lost) {
    if (lost.length === 0) return null;
    const places = new Map(lost.flatMap((l) => l.rules).map((rule) => [JSON.stringify(rule), rule]));
    const one = places.size === 1;
    const end = [...places.values()].every((rule) => rule.kind === 'exit')
        ? `${one ? 'That way' : 'Those ways'} may stay shut in play.`
        : `${one ? 'That' : 'Those'} may stay out of reach in play.`;
    if (lost.length === 1) {
        const [{ event, rules }] = lost;
        const asks = rules.length === 1 ? 'A rule still asks for it' : `${rules.length} rules still ask for it`;
        return `⚠ The old room gave the event "${event}", and nothing gives it now. ${asks}: ${sayRules(rules)}. ${end}`;
    }
    const more = lost.length - LOST_EVENTS_LISTED;
    const list = lost.slice(0, LOST_EVENTS_LISTED).map(({ event, rules }) => `"${event}": ${sayRules(rules)}.`).join(' ');
    return `⚠ The old room gave ${lost.length} events that nothing gives now, and rules still ask for them. ${list}`
        + `${more > 0 ? ` And ${more} more.` : ''} ${end}`;
}

/** One slot's entries without their substrate label: the picker's relabel replaces no room (`namesOf` has the trap). */
const unlabelled = (doc, p) => Object.fromEntries(Object.entries(doc?.preset_sidecars?.[p] ?? {})
    .filter(([, entry]) => entry && typeof entry === 'object')
    .map(([region, entry]) => [region, { ...entry, substrate: null }]));

/**
 * The regions that had their room from another region's entry in `before`, and have no room in `after`, by the region
 * whose room it was. `sharedWorldAliasError`, the issue list's own reader, says which entries borrow a room and whether
 * one is there; a region that already had none before is no news.
 *
 * Silent where no room was REPLACED: a deleted region (the borrower or the one that had the room), a borrower whose own
 * entry alone changed.
 * ⚠ It asks what the issue list asks: does a room's payload name the shared world. The player asks the ENTRY
 * (`buildWarehouse`), so a hand edit that takes the world out of the payload and leaves the entry's key warns here,
 * though the player would put the borrowers in the new room.
 *
 * @param {object} before the document before an edit
 * @param {object} after the document after it
 * @param {string} player the slot
 * @returns {Array<{room: string, regions: string[]}>} one per replaced room, both in the old document's order
 */
export function lostRooms(before, after, player) {
    const p = String(player);
    if (before?.preset_sidecars?.[p] === after?.preset_sidecars?.[p]) return [];
    const old = unlabelled(before, p);
    const now = unlabelled(after, p);
    const roomless = Object.keys(old).filter((region) => sharedWorldAliasError(now, old[region])
        && after?.regions?.[p]?.[region] && !now[region]?.playable_payload
        && sharedWorldAliasError(now, now[region]) !== '');
    const byRoom = new Map();
    for (const region of roomless) {
        const room = Object.keys(old).find((r) => sharedWorldAliasError({ [r]: old[r] }, old[region]) === '');
        if (room === undefined) continue; // it had none before either
        if (after.regions[p][room]) byRoom.set(room, [...(byRoom.get(room) ?? []), region]);
    }
    return [...byRoom].map(([room, regions]) => ({ room, regions }));
}

/**
 * The warning about one replaced room.
 * ⚖ the maintainer 2026-12-16 (c486f3d3-7625-49cc-818b-982b3ade4ffd): "It appears in the same place as the first warning
 * and goes away the same way. When both apply, this one comes first, because it's the bigger loss. The replacement still
 * goes through."
 *
 * @param {{regions: string[]}} lost one row of `lostRooms`
 * @returns {string}
 */
export function describeLostRoom({ regions }) {
    if (regions.length === 1) return `⚠ The old room was also the room of region "${regions[0]}", which has no room now.`;
    const more = regions.length - LOST_ROOMS_LISTED;
    return `⚠ The old room was also the room of ${regions.length} other regions, which have no room now: `
        + `${regions.slice(0, LOST_ROOMS_LISTED).map((r) => `"${r}"`).join(', ')}${more > 0 ? `, and ${more} more` : ''}.`;
}
