/**
 * seedlingDemo/fidelityL3West — **ONE DERIVATION OF THE L3 WEST ARMS** (slice rules-l3-west-shift), shared by the game
 * witness tool (the slice's cloud-report evidence) and the node rows (`fidelityL3West.test.js`), so the tape the game played
 * and the tape the rows replay are one tape.
 *
 * ⚖ the maintainer 2026-12-23: L3's west part moves one tile right and L111's door lands ON the exit back
 * (`seedlingSetPatches.L3_WEST_SHIFT`). `room: 'old'` is the CONTROL: the delivered rooms without those rows. Columns below
 * are the new room's: (0,4) the exit, (0,5) the way off it, (1,4) the ghost rock, (2,4) the one water tile, (3,4) the path.
 *
 * An arm is a list of steps, driven on the model into held keys: `[key, n]` holds one key for n ticks (`'none'`: nothing;
 * `'left+down'`: both), `['tap', key]` presses the primary for one tick with `key` held, `['to', x, y]` walks to that point
 * (px, the player's centre) or until the room is left. `solver` arms are the solver's own `reach-exit`.
 * `broken` stages the ghost rock's own clear ({3,1}); `southRock` the plain rock's ({3,0}); `deaths` counts the drownings.
 */
import { parseTape } from './tapeFormat.js';
import { buildStagedTape } from './botDriverV1.js';
import { createRunForStaging } from './tapeRunner.js';
import { solveSegment } from './solverBot.js';
import { arrivalStaging } from './fidelityArrival.js';
import { L3_WEST_SHIFT, PATCH_L3_GHOSTROCK_EAST, SEEDLING_SET_PATCHES, patchedMapDocument } from './seedlingSetPatches.js';

/** The ghost rock's saved flag and its new cell's west edge. */
export const L3_GHOSTROCK_TAG = Number(PATCH_L3_GHOSTROCK_EAST.match.attrs.tag);
export const L3_GHOSTROCK_X = PATCH_L3_GHOSTROCK_EAST.to.x;
const L3_SOUTHROCK_TAG = 0;

export const controlPatches = () => SEEDLING_SET_PATCHES.filter((p) => !L3_WEST_SHIFT.includes(p));
/** The delivered rooms with L3 and L111's door as they were: the control. */
export const withOldWest = (mapDoc) => patchedMapDocument(mapDoc, controlPatches());

const L111_BY_THE_DOOR = Object.freeze({ level: 111, x: 288, y: 176 });
const at = (x, y) => Object.freeze({ level: 3, x, y });
const EXIT = at(0, 64);
const FROM_L2 = at(64, 16);
const FROM_L4 = at(112, 48);
const FROM_L11 = at(96, 128);
/** The path beside the water tile, per room: the same place one tile over. */
const PATH = Object.freeze({ new: at(48, 64), old: at(32, 64) });
const DOORS = Object.freeze({ L2: { x: 64, y: 0 }, L4: { x: 128, y: 48 }, L11: { x: 96, y: 128 }, L111: { x: 0, y: 64 } });

/** What the player holds once the Fusion works: the bridge delivers it only with the Spear and the Sword. */
export const GHOST = Object.freeze(['hasSword', 'hasSpear', 'hasGhostSword']);
const SWIM = 'canSwim';

const THROUGH = Object.freeze({ items: [...GHOST, SWIM], breaks: true });
/** Where L111's door lands the player. */
const LANDING = Object.freeze({ new: EXIT, old: at(16, 64) });

const FROM_L111 = [['right', 7]];
const IDLE_60 = [['none', 60]];
/** Every direction on the exit tile, then down and every direction on the tile under it, never leaving and re-entering the exit. */
const ALL_WAYS = [['up', 12], ['left', 12], ['right', 20], ['right+up', 12], ['left+up', 12], ['down', 25], ['right', 20], ['left', 25],
    ['down', 20], ['right+down', 20], ['left+down', 20]];
/** The Sword's double press, over and over, toward `dir`. */
const dashes = (dir, n) => [[dir, 2], ...Array.from({ length: n }, () => [['tap', dir], [dir, 6], ['tap', dir], [dir, 22]]).flat()];
/** One chain dash over the water, `dash-search.mjs`'s earliest keying: press, then `gap` ticks on, then every `every`. */
const chain = (dir, gap, every, n) => [['tap', dir], [dir, gap - 1], ...Array.from({ length: n }, () => [['tap', dir], [dir, every - 1]]).flat()];
/** `dash-search.mjs`'s earliest keying with two presses and no more. */
const doublePress = (dir, gap, rest) => [['tap', dir], [dir, gap - 1], ['tap', dir], [dir, rest]];

const both = (id, make) => ['new', 'old'].map((room) => ({ id: `${id}-${room}`, room, ...make(room) }));
const solve = (id, boot, door, crossing, extra = {}) => both(id, () => ({ boot, solver: DOORS[door], crossings: [[3, crossing]], ...extra }));

export const L3_WEST_ARMS = Object.freeze([
    // 1 and 7: from L111 without items, off the exit and back; standing on it; the old landing
    { id: 'back', boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['down', 14], ['up', 14]], crossings: [[111, 3], [3, 111]] },
    { id: 'stand', boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ...IDLE_60, ['none', 10]], crossings: [[111, 3]] },
    { id: 'land-idle-old', room: 'old', boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['none', 240]], crossings: [[111, 3]], drowns: true },
    { id: 'land-left-old', room: 'old', boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['left', 240]], crossings: [[111, 3]], drowns: true },
    { id: 'land-right-old', room: 'old', boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['right', 14], ['to', 40, 40], ['to', 72, 40], ['to', 72, 4]],
        crossings: [[111, 3], [3, 2]] },
    { id: 'land-wait-right-old', room: 'old', boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['none', 60], ['right', 78], ['none', 30]], crossings: [[111, 3]], drowns: true },
    // 2: the pocket is closed without the ghost sword, with and without the Swim; the Sword's dash too
    { id: 'closed', boot: EXIT, steps: ALL_WAYS, crossings: [] },
    { id: 'closed-swim', items: [SWIM], boot: EXIT, steps: ALL_WAYS, crossings: [] },
    { id: 'closed-sword', items: ['hasSword', SWIM], boot: EXIT, steps: [...dashes('right', 3), ...dashes('left', 2), ['down', 25], ...dashes('right', 3), ...dashes('left', 2),
        ...dashes('down', 2)], crossings: [] },
    // 3: rock and Swim, from the exit side and from the path side, both ways, the flag kept
    { id: 'in-and-out', items: [...GHOST, SWIM], boot: L111_BY_THE_DOOR, breaks: true, steps: [...FROM_L111, ['right', 2], ['tap', 'right'], ['none', 10],
        ['to', 56, 72], ['to', 56, 40], ['to', 72, 40], ['to', 72, 4], ['down', 12], ['to', 72, 40], ['to', 56, 40], ['to', 56, 72], ['to', 2, 72], ['right', 90]],
        crossings: [[111, 3], [3, 2], [2, 3], [3, 111], [111, 3]] },
    ...both('out-and-in', (room) => ({ items: [...GHOST, SWIM], boot: FROM_L2, breaks: true,
        steps: room === 'new'
            ? [['to', 72, 40], ['to', 56, 40], ['to', 56, 72], ['left', 2], ['tap', 'left'], ['none', 10], ['to', 2, 72], ['right', 90]]
            : [['to', 72, 40], ['to', 40, 40], ['to', 40, 72], ['left', 2], ['tap', 'left'], ['none', 10], ['to', 2, 72], ['right', 90]],
        crossings: [[3, 111], [111, 3]] })),
    // 4: the ghost sword's reach from the path, one step after another toward the water: the farthest place that breaks the rock
    ...both('reach-path', (room) => ({ items: GHOST, boot: PATH[room], breaks: true, steps: [['left', 1], ['tap', 'left'], ['none', 12]], crossings: [] })),
    { id: 'reach-exit-far', items: GHOST, boot: EXIT, breaks: true, steps: [['left', 10], ['right', 3], ['tap', 'right'], ['none', 12]], crossings: [] },
    { id: 'reach-below-exit', items: GHOST, boot: EXIT, breaks: true, steps: [['down', 22], ['right', 2], ['tap', 'right'], ['none', 12]], crossings: [] },
    // 5: the rock broken, no Swim: a walk over the one water tile drowns, the Sword's dash crosses it, in either room
    ...both('walk-west', (room) => ({ boot: PATH[room], broken: true, steps: [['left', 45]], crossings: [], drowns: true })),
    { id: 'walk-east-new', boot: at(16, 64), broken: true, steps: [['right', 45]], crossings: [], drowns: true },
    { id: 'walk-east-old', room: 'old', boot: EXIT, broken: true, steps: [['right', 45]], crossings: [], drowns: true },
    ...both('dash-west', (room) => ({ items: ['hasSword'], boot: PATH[room], broken: true,
        steps: [...chain('left', 4, 3, 6), ['left', 20]], crossings: [[3, 111]] })),
    ...both('double-west', (room) => ({ items: ['hasSword'], boot: PATH[room], broken: true,
        steps: doublePress('left', room === 'new' ? 7 : 4, 40), crossings: [[3, 111]] })),
    { id: 'dash-east-new', items: ['hasSword'], boot: at(16, 64), broken: true, steps: [...chain('right', 4, 3, 4), ['to', 56, 72], ['to', 56, 40]], crossings: [] },
    { id: 'dash-east-old', room: 'old', items: ['hasSword'], boot: EXIT, broken: true, steps: [...chain('right', 4, 3, 4), ['to', 40, 72], ['to', 40, 40]], crossings: [] },
    { id: 'double-east-new', items: ['hasSword'], boot: at(16, 64), broken: true, steps: [...doublePress('right', 7, 8), ['to', 56, 72], ['to', 56, 40]], crossings: [] },
    // 6: the rest of the room, the solver's own ways between L2's, L4's and L11's doors, and the pole beside the moved path
    ...solve('L2-L4', FROM_L2, 'L4', 4),
    ...solve('L4-L2', FROM_L4, 'L2', 2),
    ...solve('L2-L11-rock-broken', FROM_L2, 'L11', 11, { southRock: true }),
    ...solve('L2-L4-sword', FROM_L2, 'L4', 4, { items: ['hasSword'], breaksSouth: true }),
    ...solve('L2-L11-sword', FROM_L2, 'L11', 11, { items: ['hasSword'], breaksSouth: true }),
    ...solve('L11-L2-sword', FROM_L11, 'L2', 2, { items: ['hasSword'], breaksSouth: true }),
    // the crossings between the west exit and the room, the solver's own, with the rule's items: no leg of the leg list crosses the rock now
    ...solve('L2-L111', FROM_L2, 'L111', 111, THROUGH), ...solve('L4-L111', FROM_L4, 'L111', 111, THROUGH),
    ...both('L111-L2', (room) => ({ boot: LANDING[room], solver: DOORS.L2, crossings: [[3, 2]], ...THROUGH })),
    ...both('L111-L4', (room) => ({ boot: LANDING[room], solver: DOORS.L4, crossings: [[3, 4]], ...THROUGH })),
    // the flash panel's own spot for a move the app makes into the west exit (the raw map's landing): in the new room it is inside the rock
    { id: 'panel-landing', boot: at(16, 64), steps: ['right', 'left', 'down', 'up', 'right+down', 'left+up'].map((k) => [k, 20]), crossings: [] },
    { id: 'panel-landing-ghost', items: GHOST, boot: at(16, 64), steps: [['left', 2], ['tap', 'left'], ['none', 14], ['left', 30]], crossings: [[3, 111]], breaks: true },
    { id: 'pole-dash', items: ['hasSword'], boot: PATH.new, breaksSouth: true,
        steps: [...dashes('right', 2), ['to', 56, 104], ...dashes('right', 1), ['to', 104, 104]], crossings: [] },
    { id: 'path-dash', items: ['hasSword'], boot: at(48, 32), steps: [...dashes('down', 1), ['to', 56, 104], ['to', 72, 104]], crossings: [] },
    // 8: a swing from the landing, with each weapon a player can hold; only the ghost sword breaks the rock
    { id: 'swing-ghost', items: GHOST, boot: L111_BY_THE_DOOR, breaks: true, steps: [...FROM_L111, ['right', 1], ['tap', 'right'], ['none', 14], ['right', 14]], crossings: [[111, 3]] },
    { id: 'swing-spear', items: ['hasSpear'], boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['right', 1], ['tap', 'right'], ['none', 14], ['right', 14], ['left', 14]], crossings: [[111, 3]] },
    { id: 'swing-sword', items: ['hasSword'], boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['right', 1], ['tap', 'right'], ['none', 14], ['right', 14], ['left', 14]], crossings: [[111, 3]] },
    // 9: from L111 with the ghost sword and no Swim, the rock whole at the start
    { id: 'enter-walk', items: GHOST, boot: L111_BY_THE_DOOR, breaks: true, steps: [...FROM_L111, ['right', 2], ['tap', 'right'], ['none', 12], ['right', 70]], crossings: [[111, 3]], drowns: true },
    { id: 'enter-dash', items: GHOST, boot: L111_BY_THE_DOOR, breaks: true, steps: [...FROM_L111, ['right', 2], ['tap', 'right'], ['none', 30], ['to', 22, 72],
        ...chain('right', 2, 7, 3), ['to', 56, 72], ['to', 56, 40], ['to', 72, 40], ['to', 72, 4]], crossings: [[111, 3], [3, 2]] },
    { id: 'enter-walk-old', room: 'old', items: GHOST, boot: L111_BY_THE_DOOR, steps: [...FROM_L111, ['right', 14], ['to', 40, 40], ['to', 72, 40], ['to', 72, 4]], crossings: [[111, 3], [3, 2]] },
].map((a) => Object.freeze({ items: [], room: 'new', broken: false, breaks: false, breaksSouth: false, southRock: false, drowns: false, ...a })));

/** Drive the model through the arm's steps; the held keys per tick. */
function drive(steps, staging, levelSource) {
    const run = createRunForStaging(staging, levelSource);
    const perTick = [];
    const tick = (keys) => { run.advance(keys); perTick.push(keys); };
    const held = (k) => (k === 'none' ? [] : k.split('+'));
    for (const [what, a, b] of steps) {
        if (what === 'tap') tick(new Set([...held(a), 'primary']));
        else if (what === 'to') {
            const { level } = run;
            for (let i = 0; i < 400 && run.level === level; i += 1) {
                const [dx, dy] = [a - run.state.x, b - run.state.y];
                const keys = new Set([...(Math.abs(dx) > 1.5 ? [dx > 0 ? 'right' : 'left'] : []), ...(Math.abs(dy) > 1.5 ? [dy > 0 ? 'down' : 'up'] : [])]);
                if (keys.size === 0) break;
                tick(keys);
            }
        } else for (let i = 0; i < a; i += 1) tick(new Set(held(what)));
    }
    return perTick;
}

/** The arm's tape, driven on `levelSource`'s rooms (the arm's own `room`). */
export function l3WestTape(arm, levelSource) {
    const staging = { ...arrivalStaging(arm.boot, { items: arm.items }),
        persistence: [...(arm.broken ? [L3_GHOSTROCK_TAG] : []), ...(arm.southRock ? [L3_SOUTHROCK_TAG] : [])].map((tag) => ({ level: 3, tag, note: 'staged' })) };
    const name = `l3west-${arm.id}`;
    if (arm.solver) {
        const run = createRunForStaging(staging, levelSource);
        const out = solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { ...arm.solver } }], name, boot: { ...arm.boot } });
        return parseTape(buildStagedTape({ staging, perTick: out.perTick, name }));
    }
    return parseTape(buildStagedTape({ staging, perTick: drive(arm.steps, staging, levelSource), name }));
}
