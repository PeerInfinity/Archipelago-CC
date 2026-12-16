/**
 * Test helper (not a test; nes-maze-rom S11): the shared gadget with obstacles that remember, as a rules.json made in
 * memory. Nothing here is committed data.
 */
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
