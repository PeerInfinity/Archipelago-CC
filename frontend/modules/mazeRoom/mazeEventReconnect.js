/**
 * OBSTACLE EVENTS after a RECONNECT: the server's `Connected` answer resets the state manager to what the server
 * knows, and an event has no server id, so every collected one is gone. The real-game panel puts its own back
 * (`flashPanel/seedlingRegionGlue.js`, RE1); this does the same for the maze's.
 *
 * - On `client:connectedStateApplied`, published right after that reset is handed to the state manager's worker;
 *   `game:connected` comes before it, and a check made then would be wiped.
 * - What is put back is what the state manager HAD checked: its latest snapshot, which still shows the state before
 *   the reset (the worker has not answered yet), and only the game-state events of maze regions.
 * - Only for a second connect in a row to the same room and slot, with no rules load in between. A room is its server
 *   address AND its seed; one with no seed cannot be told from another, so it never counts as the same. A first
 *   connect therefore carries nothing in from offline play.
 */

export const EVENT_RECONNECT_SUBSCRIPTIONS = Object.freeze([
    'connection:open',
    'game:roomInfo',
    'client:connectedStateApplied',
    'stateManager:rawJsonDataLoaded',
    'stateManager:rulesLoaded',
]);

/** The game-state events of the MAZE regions of one player's rules. */
export function mazeGameStateEvents(rules, playerId) {
    const player = String(playerId);
    const sidecars = rules?.preset_sidecars?.[player] ?? {};
    const names = [];
    for (const [region, entry] of Object.entries(rules?.regions?.[player] ?? {})) {
        if (sidecars[region]?.substrate !== 'maze') continue;
        for (const location of entry?.locations ?? []) {
            if (location?.event_kind === 'game_state') names.push(location.name);
        }
    }
    return names;
}

/**
 * @param {object} deps
 * @param {(event: string, handler: Function) => (Function|void)} deps.subscribe
 * @param {() => object|null} deps.getSnapshot - the state manager's latest snapshot
 * @param {() => string[]} deps.getEvents - the loaded slot's maze events (`mazeGameStateEvents`)
 * @param {(name: string) => Promise<*>} deps.collect - one forced local event check
 * @returns {() => void} unsubscribe
 */
export function startEventReconnect({ subscribe, getSnapshot, getEvents, collect }) {
    let address = null;
    let seed = null;
    let lastRoom = null;
    const forget = () => { lastRoom = null; };
    const handlers = {
        'connection:open': (data) => { address = data?.serverAddress ?? null; seed = null; },
        'game:roomInfo': (data) => { seed = data?.seed_name || null; },
        'stateManager:rawJsonDataLoaded': forget,
        'stateManager:rulesLoaded': forget,
        'client:connectedStateApplied': ({ slot, team } = {}) => {
            const room = address && seed ? JSON.stringify([address, seed, team ?? null, slot ?? null]) : null;
            const same = room !== null && room === lastRoom;
            lastRoom = room;
            if (!same) return;
            const checked = new Set(getSnapshot()?.checkedLocations ?? []);
            for (const name of getEvents()) {
                if (!checked.has(name)) continue;
                Promise.resolve(collect(name)).catch((error) => {
                    console.warn(`[mazeRoom] could not put back the event "${name}" after the reconnect`, error);
                });
            }
        },
    };
    const unsubscribes = EVENT_RECONNECT_SUBSCRIPTIONS.map((event) => subscribe(event, handlers[event]));
    return () => { for (const off of unsubscribes) off?.(); };
}
