/**
 * The maze's OBSTACLE EVENTS: which AP events a step just opened, and the one place they are collected.
 *
 * An obstacle of a Seedling-derived maze can carry an event (`event_kind: 'game_state'`): the AP location that says
 * "this obstacle is open for good". The state manager never collects those on reach (`stateManager/core/eventKinds.js`);
 * the runtime that sees the obstacle open does, as the real-game panel does on the game's saved flag.
 *
 * - `obstacleEventsOpened` is pure: (world, state before a step, state after) -> event names.
 * - `createObstacleEventCollector` is the collecting half: a name in, one forced LOCAL event check out, never a
 *   server check. The maze panel uses it; another view of the same world can use the same one.
 *
 * An event that is a PICK-UP on a cell (a talk, a far-off button) is not reported here: the panel checks it as an
 * ordinary, unforced location check, because standing on the cell does not prove the event's rule was met.
 */

import { latchCells, sidedOpeners } from './mazeRoomEngine.js';

const added = (before, after) => (after ?? []).filter((k) => !(before ?? []).includes(k));

/**
 * The events the step `before -> after` opened, in no promised order, each once.
 *
 * - a cell newly in `broken` (struck rock, rope, pole): that obstacle's events;
 * - a key newly in `latched`: the latching button's, or the key-side lock's, event;
 * - a MOVE onto an obstacle that is not struck open (it can only be entered when it is open): its events.
 *
 * A name marked `local` is a placed library room's own (`mazeLibraryEntry.withoutEventNames`): no event, never reported.
 * An obstacle that another obstacle's event opens (`opened_by`) reports nothing of its own. Standing still on a cell,
 * or arriving on it, is not a move and reports nothing.
 *
 * @param {object} world
 * @param {object|null} before - engine state before the step
 * @param {object|null} after - engine state after an ACCEPTED step
 * @param {(name: string) => boolean} [isHeld] - events already held are left out
 * @returns {string[]}
 */
export function obstacleEventsOpened(world, before, after, isHeld = () => false) {
    if (!world?.obstacles || !before || !after) return [];
    const names = new Set();
    const entryAt = (key) => world.obstacleLib?.[world.obstacles.get(key)] ?? null;
    const addEntry = (entry) => {
        if (entry?.event) names.add(entry.event);
        for (const ev of entry?.events ?? []) if (!ev.local) names.add(ev.name);
    };
    for (const key of added(before.broken, after.broken)) addEntry(entryAt(key));
    const latched = added(before.latched, after.latched);
    if (latched.length > 0) {
        for (const cell of latchCells(world)) {
            if (latched.includes(cell.key) && cell.entry.latch.event) names.add(cell.entry.latch.event);
        }
        for (const opener of sidedOpeners(world)) {
            if (latched.includes(opener.key) && !entryAt(opener.key)?.events?.some((v) => v.local && v.name === opener.event)) names.add(opener.event);
        }
    }
    const from = before.player_pos;
    const to = after.player_pos;
    if (from && to && (from.x !== to.x || from.y !== to.y)) {
        const entry = entryAt(`${to.x},${to.y}`);
        if (entry && !entry.struck_by) for (const ev of entry.events ?? []) if (!ev.local) names.add(ev.name);
    }
    return [...names].filter((name) => !isHeld(name));
}

/**
 * The cell to walk to for the event `name`: its obstacle's own (a struck one is struck on the way onto it), or its
 * latching button's; null when this world holds neither. A PICK-UP's cell is its location's (`world.itemLocationNames`).
 *
 * @returns {{x: number, y: number}|null}
 */
export function cellOfObstacleEvent(world, name) {
    const at = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };
    for (const [key, id] of world?.obstacles ?? []) {
        const entry = world.obstacleLib?.[id];
        if (entry?.opened_by && !entry.struck_by) continue; // something elsewhere opens it: walking to it opens nothing
        if (entry?.event === name || entry?.events?.some((ev) => !ev.local && ev.name === name)) return at(key);
    }
    const button = world ? latchCells(world).find((cell) => cell.entry.latch.event === name) : null;
    return button ? at(button.key) : null;
}

/** What the messages call the obstacle of the event location `location` (static data's entry): `rope@32,16`; else its name. */
export function obstacleWords(name, location = null) {
    const o = location?.obstacle;
    return o?.class ? `${o.class}@${o.x},${o.y}` : name;
}

/** True when a state-manager snapshot already has the event (checked, or its item held). */
export function snapshotHoldsEvent(snapshot, name) {
    const checked = snapshot?.checkedLocations;
    if (checked instanceof Set ? checked.has(name) : Array.isArray(checked) && checked.includes(name)) return true;
    return (snapshot?.inventory?.[name] ?? 0) > 0;
}

/**
 * The collector. A name already held, or already on its way, is not sent again; once the check settles the name may
 * be sent again, so an event the state manager lost (a reset) can be collected by opening the obstacle once more.
 *
 * @param {object} deps
 * @param {(name: string, addItems: boolean, force: boolean) => Promise<*>} deps.checkLocation - the state manager's
 * @param {() => object|null} deps.getSnapshot - its latest snapshot
 * @param {(name: string) => void} [deps.onCollected] - called when a check settled and the event is held
 */
export function createObstacleEventCollector({ checkLocation, getSnapshot, onCollected = null }) {
    const inFlight = new Set();
    const isHeld = (name) => inFlight.has(name) || snapshotHoldsEvent(getSnapshot?.() ?? null, name);
    const send = async (name) => {
        inFlight.add(name);
        try {
            // Forced: the obstacle really opened, which is the truth here, not the logic's reach. Sent in this same
            // tick, so a region move the step also makes comes after it.
            const result = await checkLocation(name, true, true);
            if (result?.success === false && result.reason !== 'already_checked') {
                console.warn(`[mazeRoom] the state manager refused the event "${name}": ${result.reason}`);
                return;
            }
            onCollected?.(name);
        } catch (error) {
            console.warn(`[mazeRoom] could not collect the event "${name}"`, error);
        } finally {
            inFlight.delete(name);
        }
    };
    return {
        isHeld,
        /** Collect each name not held yet; returns the names sent. */
        collect(names) {
            const sent = names.filter((name) => !isHeld(name));
            for (const name of sent) send(name);
            return sent;
        },
    };
}
