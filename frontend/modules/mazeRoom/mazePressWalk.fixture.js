/**
 * ⛓ lab-maze-pull-edits — the test rooms and the seeded walk of the lab's own presses (`mazePressRefusal.test.js`): the two
 * palettes' brushes, the feature / strike / mechanism / hazard tools' own `opAt`, and the rectangle tools, each building an op from the
 * room on screen, as the page does.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
    floodOps, group, rectClearOps, rectCopy, rectFillOps, rectMoveOps, rectPasteOps,
} from '../procgenCore/editCore.js';
import { createRng } from '../shared/rng.js';
import { derivedRoomCopyOf } from './mazeDerivedCopy.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { FEATURE_TOOLS, createLabFeatureTool } from './mazeLabFeatureTools.js';
import { HAZARD_TOOLS } from './mazeLabHazardTools.js';
import { MECHANISM_TOOLS } from './mazeLabMechanismTools.js';
import { HAZARD_PATHS, MOVING_HAZARD_TOOL } from './mazeLabMovingHazardTool.js';
import { STRIKE_TOOLS } from './mazeLabStrikeTools.js';
import { getTile, TILE_WALL } from './mazeRoomEngine.js';

export const clone = (o) => JSON.parse(JSON.stringify(o));
const cell = ([x, y]) => ({ x, y });

/** A hand-made room: `rows` (the status fixture's legend), its exits on the east edge. */
export function handRoom(rows, extra = {}) {
    const sc = room(rows, {}, extra);
    for (const e of sc.exits) Object.assign(e, { side: 'E', exitName: null, targetRegion: null, targetExitId: null, isTeleporter: false });
    return sc;
}
/** The fields of a room with these pulls: `[x, y, [cells it pulls from], {yields?…}]` each. */
export const pullsOf = (...list) => ({
    pulls: list.map(([x, y, from, more = {}]) => ({ x, y, from: from.map(cell), gate: 'pull_gate', ...more })),
    obstacleLib: { pull_gate: { id: 'pull_gate', kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Dark Suit' } } } },
});
/** A button, so an arrow trap has a signal to listen to. */
export const buttonAt = (x, y) => ({ buttons: [{ x, y, id: 'button_1' }], buttonLib: { button_1: { kind: 'button', holds: 'button_1_held' } } });

/** Every maze room of a committed preset, `[region id, payload]`. */
export function presetRooms(game = 'seedling_playthrough_maze', preset = 'AP_1') {
    const file = fileURLToPath(new URL(`../../presets/${game}/${preset}/${preset}_rules.json`, import.meta.url));
    return Object.values(JSON.parse(readFileSync(file, 'utf8')).preset_sidecars)
        .flatMap((side) => Object.entries(side)).filter(([, s]) => s.playable_payload?.tiles).map(([id, s]) => [id, s.playable_payload]);
}
/** The lab's editable copy of a preset room (its payload), by the copy press's own function. */
export function editableCopy(regionId, payload) {
    const made = derivedRoomCopyOf(payload, { regionId });
    if (!made.ok) throw new Error(`no editable copy of ${regionId}: ${made.why}`);
    return made.entry.payload;
}

const TOOLS = [...FEATURE_TOOLS, ...STRIKE_TOOLS, ...MECHANISM_TOOLS, ...HAZARD_TOOLS, MOVING_HAZARD_TOOL].map((t) => t.kind);
const CELL_BRUSHES = [
    ['floor', (w, x, y) => ({ op: 'setTile', x, y, tile: 'floor' })],
    ['wall', (w, x, y) => ({ op: 'setTile', x, y, tile: 'wall' })],
    ['other tile', (w, x, y) => ({ op: 'setTile', x, y, tile: getTile(w, x, y) === TILE_WALL ? 'floor' : 'wall' })],
    ['entrance', (w, x, y) => ({ op: 'setEntrance', x, y })],
    ['item', (w, x, y) => ({ op: 'setItem', x, y, id: 'key_green' })],
    ['obstacle', (w, x, y) => ({ op: 'setObstacle', x, y, id: 'door_green' })],
    ['block', (w, x, y) => ({ op: 'setBlock', x, y })],
    ['flag', (w, x, y) => ({ op: 'setFlag', x, y, index: null })],
    ['erase', (w, x, y) => ({ op: 'clearEntity', x, y, thingsFirst: true })],
];

/**
 * ⛓ `steps` presses (and some undos) on `session`, the same ones for the same seed and answers. Each goes to
 * `onPress(kind, op, result, recordBefore)`. The rectangle builders throw on an impossible rectangle (nothing to clear, a
 * move onto itself): the page says so and presses nothing, and so does this. `near` (the room's pulls) draws most presses
 * close to a trap; `cheap` leaves out what makes a CLOSE search every block position.
 */
export function walkPresses(session, adapter, { seed, steps, declared = null, near = null, cheap = false, onPress }) {
    const brushes = cheap ? CELL_BRUSHES.filter(([k]) => k !== 'block') : CELL_BRUSHES;
    const tools = cheap ? ['exit', 'gate', 'mechTrap'] : TOOLS;
    const rng = createRng(seed);
    const rnd = () => rng.next();
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const tool = createLabFeatureTool();
    const at = (w) => {
        // ⛓ half the presses near a trap, or a large room never meets one
        const p = near?.length && rnd() < 0.6 ? pick(near) : null;
        const c = p ? [p.x + Math.floor(rnd() * 7) - 3, p.y + Math.floor(rnd() * 7) - 3] : [Math.floor(rnd() * w.width), Math.floor(rnd() * w.height)];
        return [Math.min(w.width - 1, Math.max(0, c[0])), Math.min(w.height - 1, Math.max(0, c[1]))];
    };
    const rect = (w) => {
        const [x, y] = at(w);
        return { x, y, w: Math.min(w.width - x, 1 + Math.floor(rnd() * 3)), h: Math.min(w.height - y, 1 + Math.floor(rnd() * 3)) };
    };
    const tile = () => ({ tile: pick(['floor', 'wall']) });
    const groups = [
        ['stroke', (w) => { const [, brush] = pick(brushes); return group('stroke', Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => brush(w, ...at(w)))); }],
        ['fill', (w) => rectFillOps(adapter, w, rect(w), tile())],
        ['flood', (w) => floodOps(adapter, w, ...at(w), tile())],
        ['clear', (w) => rectClearOps(adapter, w, rect(w))],
        ['paste', (w) => rectPasteOps(adapter, w, rectCopy(adapter, w, rect(w)), ...at(w))],
        ['move', (w) => { const r = rect(w); return rectMoveOps(adapter, w, rectCopy(adapter, w, r), r, ...at(w)); }],
    ];
    for (let i = 0; i < steps; i += 1) {
        const w = session.record();
        const roll = rnd();
        let kind; let op;
        try {
            if (roll < 0.4) { let build; [kind, build] = pick(brushes); op = build(w, ...at(w)); }
            else if (roll < 0.7) {
                if (rnd() < 0.7 || tool.armed === null) tool.arm(pick(tools));
                tool.mechanism.item = 'Shield'; tool.hazard.item = 'Dark Suit'; tool.strike.strike ??= { action: null, item: 'Sword' };
                tool.dir = pick(['N', 'E', 'S', 'W']);
                if (tool.movingHazard.armed) Object.assign(tool.movingHazard, { path: pick(HAZARD_PATHS).value, dir: tool.dir });
                kind = tool.armed; op = tool.opAt(w, ...at(w));
            } else if (roll < 0.75 && declared) { const [x, y] = at(w); kind = 'tile kind'; op = { op: 'setTileKind', x, y, kind: pick(Object.keys(declared)) }; }
            else if (roll < 0.8) { kind = 'undo'; session.undo(); continue; }
            else { let build; [kind, build] = pick(groups); op = build(w); }
        } catch (e) {
            if (e.name !== 'EditCoreError') throw e;
            continue;
        }
        if (!op || op.refused) continue;
        onPress(kind, op, session.apply(op), w, i);
    }
}
