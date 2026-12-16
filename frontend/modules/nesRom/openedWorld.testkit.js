/**
 * Test helper (not a test; nes-maze-rom S11): the shared gadget with obstacles that remember, as a rules.json made in
 * memory. Nothing here is committed data.
 */
import { blockPayload, KEY as BLOCK_KEY } from './blockWorld.testkit.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { worstRoom } from './scroll.testkit.js';
import { EVENT, sharedGadgetRules } from './sharedWorld.testkit.js';

export const KEY = 'Key';
export const LOCK_EVENT = 'F flag: lock opened';
export const CHEST_EVENT = 'F flag: chest opened';
export const has = (item_name) => ({ rule: 'Has', args: { item_name } });

/**
 * The gadget with two obstacles that remember: at (6,1) (in the top row, on the way to B) a lock that opens from its
 * west side with the Key (its east side costs the event), and at `chestAt` a chest anybody can step onto.
 */
export function rememberRules({ chestAt = { x: 3, y: 5 }, mutate = null } = {}) {
    const rules = sharedGadgetRules();
    const p = rules.preset_sidecars['1'].A.playable_payload;
    p.obstacles = p.obstacles.filter((o) => o.id !== 'lock');
    p.obstacles.push({ x: 6, y: 1, id: 'keylock' }, { ...chestAt, id: 'chest' });
    delete p.obstacleLib.lock;
    p.obstacleLib.keylock = { id: 'keylock', name: 'keylock', clear_set_type: 'rule', clear_rule: has(KEY), events: [{ name: LOCK_EVENT, probe: 'W' }] };
    p.obstacleLib.chest = { id: 'chest', name: 'chest', clear_set_type: 'rule', clear_rule: { rule: 'True_' }, events: [{ name: CHEST_EVENT }] };
    p.obstacleLib.opened = { id: 'opened', name: 'opened', clear_set_type: 'rule', clear_rule: has(LOCK_EVENT) };
    p.entry_gates.push({ x: 6, y: 1, dir: 'W', gate: 'opened' });
    for (const [region, name] of [['A', EVENT], ['B', LOCK_EVENT], ['C', CHEST_EVENT]]) {
        rules.regions['1'][region].locations.push({ name, id: null, event_kind: 'game_state', item: { name, player: 1 } });
    }
    mutate?.(p, rules);
    return rules;
}

/**
 * S10's worst room (`worstRoom`: 30 × 30, 200 gates, 16 blocks, the first step pushes a block and scrolls) where that
 * step also opens `locks` key-side locks beside the cells it leaves and enters, a latch with an event and a chest.
 */
export function worstOpeningRules({ vertical = false, locks = 1 } = {}) {
    const { rows } = worstRoom(vertical);
    const payload = blockPayload(rows, { latch: { event: 'ev latch' } });
    const [dx, dy] = vertical ? [0, 1] : [1, 0];
    const [sx, sy] = vertical ? [1, 0] : [0, 1];
    const c = payload.entrance;
    const events = ['ev latch'];
    const gates = {};
    const taken = (x, y) => [...payload.obstacles, ...payload.blocks].some((o) => o.x === x && o.y === y);
    payload.entry_gates ??= [];
    for (const [k, q] of [[1, 1], [0, 1], [0, -1], [1, -1], [2, 1], [2, -1]].slice(0, locks)) {
        const x = c.x + dx * k + sx * q, y = c.y + dy * k + sy * q;
        if (taken(x, y)) continue;
        const name = `ev lock ${k} ${q}`;
        const probe = vertical ? (q > 0 ? 'W' : 'E') : (q > 0 ? 'N' : 'S');
        events.push(name);
        payload.obstacles.push({ x, y, id: name });
        payload.obstacleLib[name] = { id: name, name, clear_set_type: 'rule', clear_rule: has(BLOCK_KEY), events: [{ name, probe }] };
        gates[`${name} open`] = { id: `${name} open`, name: `${name} open`, clear_set_type: 'rule', clear_rule: has(name) };
        payload.entry_gates.push({ x, y, dir: probe, gate: `${name} open` });
    }
    const chest = 'ev chest';
    events.push(chest);
    payload.obstacles.push({ x: c.x + dx, y: c.y + dy, id: chest });
    payload.obstacleLib[chest] = { id: chest, name: chest, clear_set_type: 'rule', clear_rule: { rule: 'True_' }, events: [{ name: chest }] };
    const rules = oneRoomRules(payload, { isPayload: true, game: 'Worst Opening', room: 'room' });
    Object.assign(rules.preset_sidecars['1'].room.playable_payload.obstacleLib, gates); // oneRoomRules keeps the placed ones only
    for (const name of events) rules.regions['1'].room.locations.push({ name, id: null, event_kind: 'game_state', item: { name, player: 1 } });
    return rules;
}

/** The gadget with a block on the cell where A crosses into B: the crossing pushes it on, into a sink when `sink`. */
export function pushCrossRules({ sink }) {
    const rules = sharedGadgetRules();
    const p = rules.preset_sidecars['1'].A.playable_payload;
    p.obstacles = p.obstacles.filter((o) => o.id !== 'lock');
    delete p.obstacleLib.lock;
    p.shared_world.rows = p.shared_world.rows.map((r, y) => (y === 1 ? '.AAAABBB.' : r));
    p.blocks = [...p.blocks, { x: 5, y: 1 }];
    if (sink) p.block_sinks = [{ x: 6, y: 1 }];
    return rules;
}
