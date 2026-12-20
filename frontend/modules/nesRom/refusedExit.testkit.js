/**
 * Test helper (not a test; nes-maze-rom S12): a step onto an exit that changes everything a step can change, as a
 * rules.json made in memory on the maze panel's own crossing-gate world (mazeRoom/crossGateWorld.testkit.js).
 *
 * The exit B -> Out stands at (5, 4), on the border: from (4, 4) the step east crosses A -> B and takes the exit; from
 * (6, 4) the step west only takes it. On its cell: a chest (an opening, told to the collector), the item location, and a
 * block that the step pushes on (east to (6, 4), or west to (4, 4)), onto a latching button (an opening too).
 * The world has an item action, so the player has a facing.
 */
import { twoRoomRules } from './blockWorld.testkit.js';
import { worstOpeningRules } from './openedWorld.testkit.js';
import { CHEST_EVENT, ITEM_LOCATION, KEY, LANE, LATCH_EVENT, crossGateRules } from '../mazeRoom/crossGateWorld.testkit.js';

export { CHEST_EVENT, ITEM_LOCATION, KEY, LATCH_EVENT };
export const EXIT_CELL = Object.freeze({ x: 5, y: LANE.exit });
export const EXIT_NAMES = Object.freeze([CHEST_EVENT, LATCH_EVENT, ITEM_LOCATION]);
/** The moves (N E S W = 0..3) from the start to the cell west of the exit, and to the cell east of it (a crossing on the way). */
export const TO_WEST_SIDE = Object.freeze([2, 2, 2, 1, 1, 1]);
export const TO_EAST_SIDE = Object.freeze([2, 1, 1, 1, 1, 1, 2, 2]);
export const EAST = 1, WEST = 3;
/** Both ways onto the exit: the walk beside it, the step, the button's cell, and whether the step crosses too. */
export const WAYS = Object.freeze([
    { name: 'a plain exit', walk: TO_EAST_SIDE, step: WEST, from: { x: 6, y: LANE.exit }, crosses: false },
    { name: 'a crossing and an exit in one step', walk: TO_WEST_SIDE, step: EAST, from: { x: 4, y: LANE.exit }, crosses: true },
]);

/** `sink`: the block is pushed into a sink instead, and the button stays off the way, on its own row. */
export function refusedExitRules(way, { sink = false } = {}) {
    const rules = crossGateRules();
    const p = rules.preset_sidecars['1'].A.playable_payload;
    // row 2's chest and row 1's block go: the way to the east side runs along row 2 and must open nothing
    p.obstacles = [...p.obstacles.filter((o) => o.id !== 'chest'), { ...EXIT_CELL, id: 'chest' }];
    p.items = p.items.map((i) => ({ ...i, ...EXIT_CELL }));
    const onto = { x: way.crosses ? 6 : 4, y: LANE.exit };
    if (sink) p.block_sinks = [onto]; else p.buttons = p.buttons.map((b) => ({ ...b, ...onto }));
    p.blocks = [{ ...EXIT_CELL }];
    return rules;
}

/**
 * The frame budget's worst exit: the fullest opening room (openedWorld.testkit.js), whose first step scrolls, pushes a
 * block, opens a chest and a lock, and here lands on a location and an exit too.
 */
export function worstExitRules({ vertical }) {
    const rules = worstOpeningRules({ vertical, locks: 1 }), two = twoRoomRules();
    const r = rules.regions['1'], p = rules.preset_sidecars['1'].room.playable_payload;
    const at = vertical ? { x: p.entrance.x, y: p.entrance.y + 1 } : { x: p.entrance.x + 1, y: p.entrance.y };
    p.exits = [{ exit_id: 'to_hall', ...at, exitName: 'to_hall', targetRegion: 'hall' }];
    p.items.push({ ...at, id: 'Small Key', locationName: 'On the exit' });
    r.room.exits = [{ name: 'to_hall', connected_region: 'hall' }];
    r.room.locations.push({ name: 'On the exit', id: 900, item: { name: 'Small Key', player: 1 } });
    r.hall = two.regions['1'].hall;
    rules.preset_sidecars['1'].hall = two.preset_sidecars['1'].hall;
    return rules;
}
