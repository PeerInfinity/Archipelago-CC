/**
 * ⛓ SEEDLING FIDELITY LAVATONGUE — a lava trap's tongue ride in Levels 108, 77, 78 and 80, recorded in the game (⚖ the maintainer
 * 2026-12-27). RECORDINGS ONLY: the model holds a lava trap as a hazard disc and steps no tongue.
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, played by `scripts/procgen/probe-seedling-podtrap.mjs
 * --table=lavatongue` on the delivered vanilla set with real damage. Level 108 has beam towers, so each tape declares the
 * game clock (`time`). `trap`: the centre of the trap a shape is about first.
 *
 *   ride         the Dark Suit over the first pit, from before the grab to past the release
 *   beam-order   two pulls. Second trap: the beam comes on where ONE tick of update order (tower before trap, or trap
 *                before tower) decides hit or no hit. Third trap: the beam hits the player while the tongue holds them
 *   no-suit      the same grab as `ride` without the suit
 *   crossing     from the room's door over all three pits to the other door
 *   held-keys    `ride` with up and right held from before the grab until just before the release
 *   l*-ride      one trap of Levels 77, 78 and 80 with the suit; the key is let go before the release
 *   l*-no-suit   the same tape without it
 */
import { PODTRAP_PAGE, tapeShape } from './fidelityPodTrap.js';

export const LAVATONGUE_PAGE = PODTRAP_PAGE;
export const LAVATONGUE_WITNESS_DIR = 'lavatongue-witness';
export const LAVATONGUE_CLASSES = Object.freeze(['LavaTrap', 'LavaRunner']);

const shape = (name, spec) => tapeShape(name, null, { time: 1000, ...spec }, 'lavatongue');
const wait = (n) => [[], n];
const down = (n) => [['down'], n];
const SUIT = ['darksuit'];
const ABOVE_FIRST = { level: 108, x: 128, y: 32 };
const ON_FIRST = { level: 108, x: 128, y: 80 };
const FIRST = { x: 136, y: 88 };
const SECOND = { x: 136, y: 136 };

export const LAVATONGUE_SHAPES = Object.freeze([
    shape('ride', { trap: FIRST, boot: ABOVE_FIRST, items: SUIT, runs: [wait(30), down(28), wait(25)] }),
    shape('beam-order', { trap: SECOND, boot: ON_FIRST, items: SUIT, runs: [wait(62), down(26), wait(91), down(34), wait(20)] }),
    shape('no-suit', { trap: FIRST, boot: ABOVE_FIRST, runs: [wait(30), down(28), wait(60)] }),
    shape('crossing', { trap: FIRST, boot: { level: 108, x: 16, y: 32 }, items: SUIT,
        runs: [wait(10), [['right'], 85], down(125), [['right'], 80], wait(5)] }),
    ...[['l77', { x: 104, y: 200 }, { level: 77, x: 96, y: 240 }, 'up'], ['l78', { x: 152, y: 56 }, { level: 78, x: 192, y: 48 }, 'left'],
        ['l80', { x: 40, y: 232 }, { level: 80, x: 32, y: 272 }, 'up']].flatMap(([room, trap, boot, key]) => [['ride', SUIT], ['no-suit', []]]
        .map(([end, items]) => shape(`${room}-${end}`, { trap, boot, items, runs: [wait(4), [[key], 20], wait(20)] }))),
    shape('held-keys', { trap: FIRST, boot: ABOVE_FIRST, items: SUIT,
        runs: [wait(30), down(15), [['left'], 3], [['up', 'right'], 6], wait(30)] }),
]);
export const lavaTongueShape = (name) => LAVATONGUE_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no LAVATONGUE shape ${name}`); })();
