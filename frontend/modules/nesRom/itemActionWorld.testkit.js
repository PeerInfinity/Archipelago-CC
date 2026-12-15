/**
 * Test helper (not a test; nes-maze-rom S7): a maze room as a ONE-ROOM rules.json the converter reads, so a maze
 * fixture (`mazeItemActions.fixtures.js` pictures, rocks only) or one committed sidecar can be built into a ROM in a
 * test. Nothing here is committed data: the rules.json is made in memory, from the maze's own serializer and the
 * shared rules.json scaffold, every run.
 *
 *   region `Menu` → GameStart → the room (the start, at the room's entrance);
 *   every item tile → an AP location `<item> @ x,y` holding that item (vanilla placement);
 *   every exit tile → an AP location `Goal @ x,y` holding `Victory`, the completion item (a one-room world has nowhere
 *     to exit to); the room's own exits are dropped;
 *   the room's `action_lib` (the maze serializer does not write it) is carried as the world holds it;
 *   obstacle library entries no cell uses are dropped (the feature check reads every library entry, used or not).
 */
import { serializeMazeWorld } from '../mazeRoom/mazeSerializer.js';
import { makeRulesJsonScaffold } from '../shared/rulesJsonBuilder.js';
import { setItem, setObstacle } from '../mazeRoom/mazeRoomEngine.js';
import { itemActionPicture, ROCK_CORRIDOR, SWORD } from '../mazeRoom/mazeItemActions.fixtures.js';

export const GOAL_ITEM = 'Victory';

/** One room's payload (an already-serialized sidecar payload, or a maze world to serialize) → a rules.json. */
export function oneRoomRules(source, { game = 'Strike Fixture', room = 'room', isPayload = false } = {}) {
    const payload = isPayload ? structuredClone(source) : serializeMazeWorld(source);
    if (!isPayload && source.actionLib) payload.action_lib = structuredClone(source.actionLib);
    const used = new Set((payload.obstacles ?? []).map((o) => o.id));
    if (payload.obstacleLib) {
        payload.obstacleLib = Object.fromEntries(Object.entries(payload.obstacleLib).filter(([id]) => used.has(id)));
    }
    const items = [];
    for (const it of payload.items ?? []) items.push({ ...it, locationName: `${it.id} @ ${it.x},${it.y}` });
    for (const e of payload.exits ?? []) items.push({ x: e.x, y: e.y, id: GOAL_ITEM, locationName: `Goal @ ${e.x},${e.y}` });
    payload.items = items;
    payload.exits = [];
    payload.itemLib = { ...(payload.itemLib ?? {}), [GOAL_ITEM]: { kind: 'item' } };

    const rules = makeRulesJsonScaffold({ gameName: game, gameDirectory: 'strike_fixture', worldClassName: 'StrikeFixture' });
    let id = 1;
    rules.regions['1'] = {
        Menu: { name: 'Menu', exits: [{ name: 'GameStart', connected_region: room }], locations: [] },
        [room]: {
            name: room,
            exits: [],
            locations: items.map((it) => ({ name: it.locationName, id: id++, item: { name: it.id, player: 1 } })),
        },
    };
    const itemNames = [...new Set(items.map((it) => it.id))].sort();
    rules.items['1'] = Object.fromEntries(itemNames.map((n, i) => [n, { name: n, id: 1000 + i, groups: [], advancement: true }]));
    rules.itempool_counts['1'] = Object.fromEntries(itemNames.map((n) => [n, items.filter((it) => it.id === n).length]));
    rules.game_info['1'].completion_condition = { type: 'item_check', item: GOAL_ITEM };
    rules.preset_sidecars = { '1': { [room]: { substrate: 'maze', playable_payload: payload } } };
    return rules;
}

// ── the strike fixtures (rocks only) ─────────────────────────────────────────────────────────────────────────────

export { ROCK_CORRIDOR };

const ITEM_SPEAR = 'Ghost Spear';
const ITEM_FIRE = 'Fire';
const ITEM_FUSION = 'Ghost Sword Fusion';

/**
 * Seedling's own action_lib shape (seedling_playthrough_maze level_3's: the sword's swing, the spear's two-cell thrust,
 * Fire's eight neighbours, the ghost sword's And of three items), written out here so the fixture does not read a
 * preset. The footprints are the playthrough's at the tile-centre stance.
 */
export const SEEDLING_LIKE_ACTION_LIB = Object.freeze({
    sword: { item: SWORD, primitive: 'strike', condition: 'strikes', key: 'z',
        footprint: { N: [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0]], E: [[0, -1], [1, -1], [1, 0], [0, 1], [1, 1]],
            S: [[-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]], W: [[-1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] } },
    spear: { item: ITEM_SPEAR, primitive: 'strike', condition: 'strikes', key: 'x',
        footprint: { N: [[0, -2], [0, -1]], E: [[1, 0], [2, 0]], S: [[0, 1], [0, 2]], W: [[-2, 0], [-1, 0]] } },
    fire: { item: ITEM_FIRE, primitive: 'strike', condition: 'strikes', key: 'c',
        footprint: Object.fromEntries(['N', 'E', 'S', 'W'].map((d) => [d,
            [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]])) },
    ghostsword: { rule: { rule: 'And', children: [ITEM_FUSION, ITEM_SPEAR, SWORD].map((n) => ({ rule: 'Has', args: { item_name: n } })) },
        primitive: 'strike', condition: 'strikes', key: 'v' },
});

/** Every item the SEEDLING_LIKE actions need (the lattice the exhaustive tests walk). */
export const STRIKE_ITEMS = Object.freeze([SWORD, ITEM_SPEAR, ITEM_FIRE, ITEM_FUSION]);

/**
 * The footprint fixture: r = a rock every weapon breaks through its cell; s = the same with Fire named in
 * `struck_from` (Fire breaks it only from its stances, `at` its own cell; seedling level_3's rock_6_7 shape);
 * f = a rock only Fire breaks, from stances only; g = a ghost rock (the And-rule action). The items lie on the floor
 * (vanilla pickups): S sword, p spear, F fire, u the fusion. X = the goal.
 */
export const FOOTPRINT_ROCKS = Object.freeze([
    '#########',
    '#P.S.p..#',
    '#..r.s..#',
    '#.F.....#',
    '#..f.g.u#',
    '#..#..rX#',
    '#########',
]);

export function footprintWorld(rows = FOOTPRINT_ROCKS) {
    const w = itemActionPicture(rows, { actionLib: SEEDLING_LIKE_ACTION_LIB });
    const at = (ch) => { const out = []; rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === ch) out.push({ x, y }); })); return out; };
    const all = ['sword', 'spear', 'fire'];
    w.obstacleLib = { ...w.obstacleLib, rock: { kind: 'rock', clear_set: [], struck_by: all, color: '#7a6a55' } };
    for (const { x, y } of at('s')) {
        const id = `rock_${x}_${y}`;
        w.obstacleLib[id] = { kind: 'rock', clear_set: [], struck_by: all, at: `${x},${y}`, color: '#7a6a55',
            struck_from: { fire: [`${x - 1},${y},E`, `${x},${y - 1},S`, `${x + 1},${y + 1},W`, `${x - 1},${y - 1},N`] } };
        setObstacle(w, x, y, id);
    }
    for (const { x, y } of at('f')) {
        const id = `rock_fire_${x}_${y}`;
        w.obstacleLib[id] = { kind: 'rock', clear_set: [], struck_by: ['fire'], at: `${x},${y}`, color: '#7a6a55',
            struck_from: { fire: [`${x},${y - 1},S`, `${x - 1},${y},E`, `${x - 1},${y},S`] } };
        setObstacle(w, x, y, id);
    }
    w.obstacleLib.rock_ghost = { kind: 'rock', clear_set: [], struck_by: ['ghostsword'], color: '#8a7a95' };
    for (const { x, y } of at('g')) setObstacle(w, x, y, 'rock_ghost');
    for (const [ch, item] of [['p', ITEM_SPEAR], ['F', ITEM_FIRE], ['u', ITEM_FUSION]]) {
        for (const { x, y } of at(ch)) setItem(w, x, y, item);
    }
    w.itemLib = { ...w.itemLib, [ITEM_SPEAR]: { kind: 'item' }, [ITEM_FIRE]: { kind: 'item' }, [ITEM_FUSION]: { kind: 'item' } };
    return w;
}

/** The fixtures every S7 strike test runs, by name → a rules.json (one room). */
export function strikeFixtureRules() {
    return {
        rock_corridor: oneRoomRules(itemActionPicture(ROCK_CORRIDOR), { game: 'Strike Fixture rock_corridor' }),
        footprint_rocks: oneRoomRules(footprintWorld(), { game: 'Strike Fixture footprint_rocks' }),
    };
}
