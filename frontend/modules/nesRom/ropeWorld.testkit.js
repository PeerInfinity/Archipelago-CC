/**
 * Test helper (not a test; nes-maze-rom S20): rooms with ROPES, LIGHT POLES and a door an event of another place opens, each
 * a rules.json made in memory on the block pictures (blockWorld.testkit.js). Nothing here is committed data, and nothing
 * here reads a file: the in-app row plays one of these rooms in the browser.
 *   T  a rope (one obstacle over all its cells, struck on any of them)      I  a light pole (struck from its stances)
 *   J  a second rope with the same token                                     H  the door another place's event opens
 */
import { blockPayload, SPEAR, twoRoomRules } from './blockWorld.testkit.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { addTraps, line } from './trapWorld.testkit.js';

export const ROPE_EVENT = 'F flag: rope cut', POLE_EVENT = 'F flag: pole lit', ELSEWHERE_EVENT = 'G flag: opened elsewhere';
export const ROPE_COLOUR = '#b08a4a', POLE_COLOUR = '#d8c84a', DOOR_COLOUR = '#b06eb8';

const rope = (id, cells, more = {}) => ({ id, name: id, kind: 'rope', clear_set: [['sw_rope']], struck_by: ['spear'], activates: 'sw_rope', at: `${cells[0].x},${cells[0].y}`, color: ROPE_COLOUR, ...more });
const pole = (at, stances, more = {}) => ({ id: 'pole', name: 'pole', kind: 'pole', clear_set: [['lit']], struck_by: ['spear'], struck_from: { spear: stances }, activates: 'lit', at: `${at.x},${at.y}`, color: POLE_COLOUR, ...more });

const eventLocation = (name) => ({ name, id: null, event_kind: 'game_state', item: { name, player: 1 } });

/** A picture → a one-room rules.json. `mutate(p, at)`: edits the payload; `at(letter)` = the letter's cells. */
export function ropeRules(rows, name, mutate = () => {}) {
    const p = blockPayload(rows.map((r) => r.replace(/[TIJH]/g, '.')));
    const at = (c) => rows.flatMap((r, y) => [...r].flatMap((ch, x) => (ch === c ? [{ x, y }] : [])));
    const lay = (id, cells, entry) => { p.obstacles.push(...cells.map((c) => ({ ...c, id }))); p.obstacleLib[id] = entry; };
    if (at('T').length) lay('rope', at('T'), rope('rope', at('T'), { event: ROPE_EVENT }));
    if (at('J').length) lay('rope_2', at('J'), rope('rope_2', at('J')));
    if (at('H').length) lay('door_event', at('H'), { id: 'door_event', name: 'door_event', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: ELSEWHERE_EVENT } }, opened_by: ELSEWHERE_EVENT, color: DOOR_COLOUR });
    mutate(p, at, lay);
    const rules = oneRoomRules(p, { isPayload: true, game: `Strike Fixture ${name}`, room: 'room' });
    const lib = Object.values(rules.preset_sidecars['1'].room.playable_payload.obstacleLib);
    for (const e of lib) if (e.event) rules.regions['1'].room.locations.push(eventLocation(e.event));
    // an event of another room of the game: AP lists its item, this room only asks for it
    if (lib.some((e) => e.opened_by && !e.struck_by)) rules.items['1'][ELSEWHERE_EVENT] = { name: ELSEWHERE_EVENT, id: null, groups: [], event: true, advancement: true };
    return rules;
}

/** A rope over three cells of the only way to the goal. */
export const ROPE_ROOM = Object.freeze(['#########', '#PS.TTTX#', '#..######', '#########']);
/** The game starts IN a lane. A thrust east cuts the rope and moves a block; one south only moves a block. */
export const LANE_ROOM = Object.freeze(['#########', '#PTK....#', '#K......#', '#.......#', '#S....X.#', '#########']);
/** The pole stands in the way; the door D2 asks for its token. */
export const POLE_ROOM = Object.freeze(['#########', '#PS.I..D#', '#...#..X#', '#########']);
/** Two ropes hold one token, which a door asks for too. */
export const TWO_ROPES = Object.freeze(['#########', '#PS.T..J#', '#..D....#', '#..#...X#', '#########']);
/** The door is the only way. */
export const DOOR_ROOM = Object.freeze(['#########', '#P..H..X#', '#########']);
const STANCES = ['3,1,E', '2,1,E', '5,1,W'];

/** Every fixture, by name → a rules.json. */
export function ropeFixtureRules() {
    const asks = (token) => (p) => { p.obstacleLib.door.clear_set = [[token]]; };
    const lane = (fires) => (p) => { addTraps(p, [line(1, 1, 1, 3), line(5, 1, 5, 4)], { active: 'sw_rope', fires }); };
    return {
        rope: ropeRules(ROPE_ROOM, 'rope'),
        rope_silences: ropeRules(LANE_ROOM, 'rope_silences', lane('unless_active')),
        rope_arms: ropeRules(LANE_ROOM, 'rope_arms', lane('while_active')),
        pole: ropeRules(POLE_ROOM.map((r) => r.replace('D', '.')), 'pole', (p, at, lay) => lay('pole', at('I'), pole(at('I')[0], STANCES, { event: POLE_EVENT }))),
        pole_door: ropeRules(POLE_ROOM, 'pole_door', (p, at, lay) => { asks('lit')(p); lay('pole', at('I'), pole(at('I')[0], STANCES, { event: POLE_EVENT })); }),
        pole_elsewhere: ropeRules(POLE_ROOM, 'pole_elsewhere', (p, at, lay) => { asks('lit')(p); lay('pole', at('I'), pole(at('I')[0], STANCES, { opened_by: ELSEWHERE_EVENT })); }),
        two_ropes: ropeRules(TWO_ROPES, 'two_ropes', asks('sw_rope')),
        door: ropeRules(DOOR_ROOM, 'door'),
    };
}

/** A rope across the only way from the spear to the exit; the hall behind it leads back to the start. */
export function ropeAndHall() {
    const rows = ['#########', '#PS.T.>X#', '#########'];
    const rules = twoRoomRules(rows.map((r) => r.replace('T', '.')), 'rope_and_hall');
    const p = rules.preset_sidecars['1'].room.playable_payload, cell = { x: 4, y: 1 };
    p.obstacles.push({ ...cell, id: 'rope' });
    p.obstacleLib.rope = rope('rope', [cell], { event: ROPE_EVENT });
    rules.regions['1'].room.locations.push(eventLocation(ROPE_EVENT));
    return rules;
}
export { SPEAR };
