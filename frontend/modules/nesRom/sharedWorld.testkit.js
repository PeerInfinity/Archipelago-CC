/**
 * Test helper (not a test; nes-maze-rom S9): shared level worlds, entry gates, doors and latch events, as rules.json
 * made in memory. Nothing here is committed data.
 *
 *   `levelRules(rules, level)`  a committed Seedling level (seedling_playthrough_maze) as a world of its own: the level's
 *     regions (a shared world's carrier and members, or a one-room level), their AP locations, the links between them;
 *     every exit that LEAVES the level stays an exit (S20), to one small room `Elsewhere` that holds the goal (`GOAL_SPOT`)
 *     and leads back, and every item the level's rules name that no location of the level holds is an AP item with no copy
 *     in the pool (the host grants it: planner ruling 2026-12-14 Q4 (a)). Nothing is pinned from the preset's bytes: tests read the level's shape from it.
 *   `SHARED_GADGET`             this slice's own fixture (`sharedGadgetRules()`), below.
 */
import { withoutMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { makeRulesJsonScaffold } from '../shared/rulesJsonBuilder.js';

export const GOAL_ITEM = 'Goal';
export const GOAL_SPOT = 'Goal spot';
const ELSEWHERE = 'Elsewhere';

/** Every item name a rule tree names (`Has` / `Count`-like nodes carrying `item_name`). */
function ruleItems(rule, out = new Set()) {
    if (!rule || typeof rule !== 'object') return out;
    if (typeof rule.args?.item_name === 'string') out.add(rule.args.item_name);
    for (const c of rule.children ?? []) ruleItems(c, out);
    return out;
}

/** The item names a maze payload's mechanisms need: gate rules, clear sets, actions, and (S20) the events that keep a struck
 * obstacle open. Never a token: what a button holds, or a rope or a pole activates. */
export function payloadItemNames(payload) {
    const out = new Set();
    const tokens = [...Object.values(payload.buttonLib ?? {}).map((b) => b.holds), ...Object.values(payload.obstacleLib ?? {}).map((e) => e.activates)];
    for (const e of Object.values(withoutMemory(payload).obstacleLib ?? {})) { // the converter drops the maze page's marks
        if (e.clear_set_type === 'rule') ruleItems(e.clear_rule, out);
        else for (const combo of e.clear_set ?? []) for (const n of combo) out.add(n);
        if (e.struck_by) for (const n of [e.event, e.opened_by]) if (n) out.add(n);
    }
    for (const a of Object.values(payload.action_lib ?? {})) {
        if (a.item) out.add(a.item);
        if (a.rule) ruleItems(a.rule, out);
    }
    for (const n of tokens) out.delete(n);
    return out;
}

/** The largest count a payload's rules ask of each item (`Has` with `count`; 1 when it names none): `Map<name, count>`. */
export function payloadItemCounts(payload) {
    const out = new Map([...payloadItemNames(payload)].map((n) => [n, 1]));
    const walk = (rule) => {
        if (!rule || typeof rule !== 'object') return;
        const name = rule.args?.item_name;
        if (typeof name === 'string') out.set(name, Math.max(out.get(name) ?? 1, rule.args.count ?? 1));
        for (const c of rule.children ?? []) walk(c);
    };
    for (const e of Object.values(withoutMemory(payload).obstacleLib ?? {})) walk(e.clear_rule);
    for (const a of Object.values(payload.action_lib ?? {})) walk(a.rule);
    return out;
}

/** The regions of a level (sidecar keys `level` or `level__*`) in sidecar order, and its carrier (the one with a payload). */
export function levelRegions(rules, level, player = '1') {
    const sc = rules.preset_sidecars[player];
    const names = Object.keys(sc).filter((n) => n === level || n.startsWith(`${level}__`));
    const carrier = names.find((n) => sc[n].playable_payload);
    return { names, carrier };
}

/**
 * A committed level as a world of its own (see the header). The game starts, and the way back from `Elsewhere` arrives, at the
 * level's entrance; `arrival` = `{ x, y, start: a region of the level }` names another cell and its region. Returns the rules.json plus `{ level, carrier, regions,
 * granted }` (`granted` = the item names to grant before the start: those the level needs and does not hold).
 */
export function levelRules(rules, level, { arrival = null, player = '1' } = {}) {
    const { names, carrier } = levelRegions(rules, level, player);
    if (!carrier) throw new Error(`levelRules: level ${level} has no payload`);
    const sc = rules.preset_sidecars[player];
    const payload = structuredClone(sc[carrier].playable_payload);
    const members = new Set(names);
    const back = arrival?.start ?? carrier;
    const exitRegion = (e) => names.find((n) => (rules.regions[player][n]?.exits ?? []).some((x) => x.name === (e.exitName ?? e.exit_id)));
    const outward = []; // [region, exit name]
    payload.exits = (payload.exits ?? []).map((e) => {
        if (members.has(e.targetRegion)) return e;
        const name = `out ${e.x},${e.y}`;
        outward.push([exitRegion(e), name]);
        const { arrivalTile, ...kept } = e; // a cell of the room it led to
        return { ...kept, targetRegion: ELSEWHERE, exitName: name, exit_id: name };
    });

    const out = makeRulesJsonScaffold({ gameName: `Seedling ${level}`, gameDirectory: 'seedling_level', worldClassName: 'SeedlingLevel' });
    const regions = { Menu: { name: 'Menu', exits: [{ name: 'GameStart', connected_region: back }], locations: [] } };
    let id = 1;
    const held = new Set();
    for (const n of names) {
        const src = rules.regions[player][n];
        regions[n] = {
            name: n,
            exits: [...(src.exits ?? []).filter((x) => members.has(x.connected_region)).map((x) => structuredClone(x)),
                ...outward.filter(([region]) => region === n).map(([, name]) => ({ name, connected_region: ELSEWHERE }))],
            locations: [
                ...(src.locations ?? []).map((l) => (l.id === null || l.id === undefined
                    ? { name: l.name, id: null, item: { name: l.item.name, player: 1 } } // an event location: kept as one
                    : { name: l.name, id: id++, item: { name: l.item.name, player: 1 } })),
            ],
        };
        for (const l of regions[n].locations) held.add(l.item.name); // an event location's item too (its pickup gives it)
    }
    regions[ELSEWHERE] = { name: ELSEWHERE, exits: [{ name: 'back', connected_region: back }],
        locations: [{ name: GOAL_SPOT, id: id++, item: { name: GOAL_ITEM, player: 1 } }] };
    held.add(GOAL_ITEM);
    out.regions[player] = regions;
    const needed = payloadItemNames(payload);
    const granted = [...needed].filter((n) => !held.has(n) && !n.startsWith('sw_')).sort();
    const itemNames = [...new Set([...held, ...granted])].sort();
    out.items[player] = Object.fromEntries(itemNames.map((n, i) => [n, { name: n, id: 1000 + i, groups: [], advancement: true }]));
    const pool = {};
    for (const r of Object.values(regions)) for (const l of r.locations) if (l.id !== null) pool[l.item.name] = (pool[l.item.name] ?? 0) + 1;
    out.itempool_counts[player] = Object.fromEntries(itemNames.map((n) => [n, pool[n] ?? 0]));
    out.game_info[player].completion_condition = { type: 'item_check', item: GOAL_ITEM };
    const sidecars = {};
    for (const n of names) sidecars[n] = n === carrier ? { substrate: 'maze', shared_world: sc[n].shared_world, playable_payload: payload } : structuredClone(sc[n]);
    if (sidecars[carrier].shared_world === undefined) delete sidecars[carrier].shared_world;
    sidecars[ELSEWHERE] = { substrate: 'maze', playable_payload: { width: 5, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1],
        entrance: { x: 2, y: 1 }, exits: [{ exit_id: 'back', x: 1, y: 1, exitName: 'back', targetRegion: back, ...(arrival ? { arrivalTile: { x: arrival.x, y: arrival.y } } : {}) }],
        obstacles: [], items: [{ x: 3, y: 1, id: GOAL_ITEM, locationName: GOAL_SPOT }], obstacleLib: {}, itemLib: { [GOAL_ITEM]: { kind: 'item' } } } };
    out.preset_sidecars = { [player]: sidecars };
    return Object.assign(out, { level, carrier, levelRegions: names, granted });
}

// ── this slice's own fixture ─────────────────────────────────────────────────────────────────────────────────────────

export const SWIM = 'Progressive Swim';
export const EVENT = 'F flag: latch pressed';

/**
 * SHARED_GADGET: three regions of one world (A, B, C) and a plain room (Out).
 *   #  wall   .  floor   P  entrance (A)   L  latch (holds sw_L; its event EVENT)   D  door (kind door, [[sw_L]])
 *   B  walk block   s  Swim (a location in A)   $  the chest (a location in C, the goal)   X  exit C → Out
 *   v  an entry gate: moving S needs Swim (gate 'water'); moving N there is no entry
 *   ^  an entry gate: moving E there is no entry (null)
 * Owners (OWNERS): A the left column and the top row's left, B the right column, C the bottom row (and X); '.' no news.
 * Links: A↔B named, B↔C named, A↔C NONE (a crossing whose exitName is null, as L58/L73/L84/L102). The exit X is owned by
 * C and entered from B: one step crosses B → C and lands on the exit.
 */
export const SHARED_GADGET = Object.freeze([
    '#########',
    '#P.L..D.#',
    '#s#.#.#.#',
    '#.B.^...#',
    '#.#v#.#X#',
    '#$......#',
    '#########',
]);
export const SHARED_OWNERS = Object.freeze([
    '.........',
    '.AAA...B.',
    '.A.....B.',
    '.A.....B.',
    '.A.....C.',
    '.CCCCCCC.',
    '.........',
]);
export const OUT_ROOM = Object.freeze([
    '#####',
    '#X.k#',
    '#####',
]);

function picture(rows) {
    const at = (...chs) => {
        const out = [];
        for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[0].length; x++) if (chs.includes(rows[y][x])) out.push({ x, y });
        return out;
    };
    return { at, width: rows[0].length, height: rows.length, tiles: rows.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))) };
}

/**
 * The SHARED_GADGET world as a rules.json. `latchEvent` false drops the latch's event (a per-visit latch). The
 * regions: Menu → A; A, B, C share the gadget (carrier A); Out is a room of its own (an exit back to C).
 */
export function sharedGadgetRules({ latchEvent = true } = {}) {
    const g = picture(SHARED_GADGET);
    const o = picture(OUT_ROOM);
    const regions = ['A', 'B', 'C'];
    const links = { 'A>B': 'A -> B', 'B>A': 'B -> A', 'B>C': 'B -> C', 'C>B': 'C -> B' };
    const payload = {
        width: g.width, height: g.height, tiles: g.tiles, entrance: g.at('P')[0],
        exits: g.at('X').map((c) => ({ exit_id: 'C -> Out', exitName: 'C -> Out', targetRegion: 'Out', ...c })),
        obstacles: [...g.at('D').map((c) => ({ ...c, id: 'lock' })), ...g.at('v').map((c) => ({ ...c, id: 'water' }))],
        obstacleLib: {
            lock: { id: 'lock', name: 'lock', kind: 'door', clear_set: [['sw_L']], color: '#3a7' },
            water: { id: 'water', name: 'water', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SWIM } }, color: '#36c' },
        },
        items: [
            ...g.at('s').map((c) => ({ ...c, id: SWIM, locationName: 'Swim spot' })),
            ...g.at('$').map((c) => ({ ...c, id: GOAL_ITEM, locationName: 'Chest' })),
        ],
        itemLib: { [SWIM]: { kind: 'item' }, [GOAL_ITEM]: { kind: 'item' } },
        blocks: g.at('B'),
        buttons: g.at('L').map((c) => ({ ...c, id: 'latch' })),
        buttonLib: { latch: { kind: 'button', holds: 'sw_L', latch: latchEvent ? { event: EVENT } : {} } },
        entry_gates: [
            ...g.at('v').flatMap((c) => [{ ...c, dir: 'S', gate: 'water' }, { ...c, dir: 'N', gate: null }]),
            ...g.at('^').map((c) => ({ ...c, dir: 'E', gate: null })),
        ],
        shared_world: {
            key: 'gadget', regions, rows: SHARED_OWNERS.map((r) => r),
            entrances: { A: g.at('P')[0], B: { x: 7, y: 2 }, C: { x: 4, y: 5 } }, links,
        },
    };
    const out = makeRulesJsonScaffold({ gameName: 'Shared Gadget', gameDirectory: 'shared_gadget', worldClassName: 'SharedGadget' });
    const loc = (name, item) => ({ name, item: { name: item, player: 1 } });
    const R = {
        Menu: { name: 'Menu', exits: [{ name: 'GameStart', connected_region: 'A' }], locations: [] },
        A: { name: 'A', exits: [{ name: 'A -> B', connected_region: 'B' }], locations: [loc('Swim spot', SWIM)] },
        B: { name: 'B', exits: [{ name: 'B -> A', connected_region: 'A' }, { name: 'B -> C', connected_region: 'C' }], locations: [] },
        C: { name: 'C', exits: [{ name: 'C -> B', connected_region: 'B' }, { name: 'C -> Out', connected_region: 'Out' }], locations: [loc('Chest', GOAL_ITEM)] },
        Out: { name: 'Out', exits: [{ name: 'Out -> C', connected_region: 'C' }], locations: [loc('Key spot', 'Key')] },
    };
    let id = 1;
    for (const r of Object.values(R)) for (const l of r.locations) l.id = id++;
    out.regions['1'] = R;
    const names = [SWIM, GOAL_ITEM, 'Key'];
    out.items['1'] = Object.fromEntries(names.map((n, i) => [n, { name: n, id: 2000 + i, groups: [], advancement: true }]));
    out.itempool_counts['1'] = Object.fromEntries(names.map((n) => [n, 1]));
    out.game_info['1'].completion_condition = { type: 'item_check', item: GOAL_ITEM };
    const outPayload = {
        width: o.width, height: o.height, tiles: o.tiles, entrance: { x: 2, y: 1 },
        exits: o.at('X').map((c) => ({ exit_id: 'Out -> C', exitName: 'Out -> C', targetRegion: 'C', ...c })),
        items: o.at('k').map((c) => ({ ...c, id: 'Key', locationName: 'Key spot' })),
        itemLib: { Key: { kind: 'item' } },
    };
    out.preset_sidecars = {
        1: {
            A: { substrate: 'maze', shared_world: 'gadget', playable_payload: payload },
            B: { substrate: 'maze', shared_world: 'gadget' },
            C: { substrate: 'maze', shared_world: 'gadget' },
            Out: { substrate: 'maze', playable_payload: outPayload },
        },
    };
    return out;
}
