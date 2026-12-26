/**
 * seedlingDemo/fidelityBurnLeave — ⛓ SEEDLING FIDELITY BURNLEAVE: A ROOM LEFT WHILE A `BurnableTree` BURNS.
 *
 * This file holds the witness tapes and the model's reader, shared by the probe
 * (`scripts/procgen/probe-seedling-rock-leave.mjs --topic=burn`) and `fidelityBurnLeave.test.js`. Two SHIPPED rooms: L24's
 * `burnabletree@32,128` (tag 0) and the stairs to L23, L44's `burnabletree@48,64` (tag 0) and the door to L87. In each
 * group only the wait between the fire and the walk out differs, one tick at a time, so the crossing slides over
 * `burnEnd`'s update; the `statue` shapes walk on to what L87 has at the slot written. No shipped tree is untagged: the `untagged` shapes play L24 with its tree's tag at -1.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { levelSourceFromAtlas } from './atlasSource.js';
import { buildTape } from './botDriverV1.js';
import { deliveredRooms, rockLeaveModel } from './fidelityRockLeave.js';
import { PIN_NAMES } from './tapeFormat.js';
import { mountedRecordsOf } from './wasmWalkTape.js';

export const BURNLEAVE_WITNESS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'burnleave-witness');

const L24 = Object.freeze({ level: 24, x: 64, y: 96 });
const L44 = Object.freeze({ level: 44, x: 24, y: 80 });
/** `[keys, ticks]` runs. Down to the tree, the fire, `wait` ticks, up past the torch and into the stairs. */
const leaveL24 = (wait) => [[['down'], 16], [['primary'], 1], [[], 4 + wait], [['up'], 8], [['right', 'up'], 4], [['right'], 22], [[], 6]];
/** L23's arrival back through the stairs, then onto the tree's cell from above, pressing down on it. */
const backOntoL24 = [[['left'], 30], [[], 6], [['left'], 40], [['down'], 40]];
/** The fire again, the whole burn, and down into the cell. */
const burnAgainL24 = [[['primary'], 1], [[], 60], [['down'], 20]];
/** Right to the tree, the fire, `wait` ticks, back out through the door to L87. */
const leaveL44 = (wait) => [[['right'], 8], [['primary'], 1], [[], 6 + wait], [['left'], 28], [[], 6]];
/** L87's arrival back through the door, then right, pressing on the tree. */
const backOntoL44 = [[['right'], 30], [[], 6], [['right'], 40]];
/** Right to the tree, the fire, `wait` ticks, down into the water (no Conch: the player drowns), and right onto the tree. */
const dieL44 = (wait) => [[['right'], 8], [['primary'], 1], [[], wait], [['down'], 14], [[], 40], [['right'], 40]];

/**
 * L87, from its L44 door over the water (Conch) to the talking statue `adnanchar@208,224`, pressing left on it: its body
 * stops the player at x 222.5, and without it they walk on. Then back out to L44 and in again (`statueAgain`).
 */
const toStatue = [[['left'], 37], [[], 8], [['up'], 56], [[], 8], [['left'], 132], [[], 8], [['down'], 37], [[], 8],
    [['left'], 60], [[], 8], [['left'], 40]];
const statueAgain = [[['right'], 55], [[], 8], [['right'], 51], [[], 8], [['up'], 27], [[], 8], [['right'], 136], [[], 8],
    [['down'], 56], [[], 8], [['right'], 44], [[], 8], [['left'], 7], [[], 8], [['left'], 42], [[], 8], [['up'], 56], [[], 8],
    [['left'], 128], [[], 8], [['down'], 37], [[], 8], [['left'], 61], [[], 8], [['left'], 40]];
const tree24 = 'burnabletree@32,128';
const tree44 = 'burnabletree@48,64';
/** The waits that put the crossing on `burnEnd`'s update, one group each (the game's flags say so). */
const EXACT = Object.freeze({ l24: 12, l44: 14, death: 7 });

/**
 * The shapes: `{boot, rock, runs}`; `rock` is the id of the tree the crossing leaves burning (the probe's word for it).
 * `known`: where the model leaves the game on purpose, ON and OFF (not this key's; no shipped tree is untagged).
 */
export const BURNLEAVE_TAPES = Object.freeze({
    'l24-early': { boot: L24, rock: tree24, runs: [...leaveL24(0), ...backOntoL24, ...burnAgainL24] },
    'l24-last-before': { boot: L24, rock: tree24, runs: [...leaveL24(EXACT.l24 - 1), ...backOntoL24] },
    'l24-same-update': { boot: L24, rock: tree24, runs: [...leaveL24(EXACT.l24), ...backOntoL24, ...burnAgainL24] },
    'l24-first-after': { boot: L24, rock: tree24, runs: [...leaveL24(EXACT.l24 + 1), ...backOntoL24] },
    'l24-late': { boot: L24, rock: tree24, runs: [...leaveL24(EXACT.l24 + 20), ...backOntoL24] },
    'l44-early': { boot: L44, rock: tree44, runs: [...leaveL44(0), ...backOntoL44] },
    'l44-last-before': { boot: L44, rock: tree44, runs: [...leaveL44(EXACT.l44 - 1), ...backOntoL44] },
    'l44-same-update': { boot: L44, rock: tree44, runs: [...leaveL44(EXACT.l44), ...backOntoL44] },
    'l44-first-after': { boot: L44, rock: tree44, runs: [...leaveL44(EXACT.l44 + 1), ...backOntoL44] },
    'statue-gone': { boot: L44, rock: tree44, items: ['fire', 'conch'], runs: [...leaveL44(EXACT.l44), ...toStatue, ...statueAgain] },
    'statue-whole': { boot: L44, rock: tree44, items: ['fire', 'conch'], runs: [...leaveL44(EXACT.l44 - 1), ...toStatue] },
    'death-early': { boot: L44, rock: tree44, noDamage: false, runs: dieL44(0) },
    'death-last-before': { boot: L44, rock: tree44, noDamage: false, runs: dieL44(EXACT.death - 1) },
    'death-same-update': { boot: L44, rock: tree44, noDamage: false, runs: dieL44(EXACT.death) },
    'death-first-after': { boot: L44, rock: tree44, noDamage: false, runs: dieL44(EXACT.death + 1) },
    'untagged-early': { boot: L24, rock: tree24, untagged: true, runs: [...leaveL24(0), ...backOntoL24] },
    'untagged-same-update': { boot: L24, rock: tree24, untagged: true, runs: [...leaveL24(EXACT.l24), ...backOntoL24] },
    'untagged-late': { boot: L24, rock: tree24, untagged: true,
        known: 'the game rebuilds an untagged tree after a finished burn; the model keeps it gone', runs: [...leaveL24(EXACT.l24 + 20), ...backOntoL24] },
});

let untaggedMemo = null;
/** The delivered set with the tag of L24's tree at -1 (the constructor's default), and its level source. */
export function untaggedRooms() {
    if (untaggedMemo) return untaggedMemo;
    const set = structuredClone(deliveredRooms().set);
    const trees = set.rooms.find((r) => r.id === 24).source.record.entities.filter((e) => e.type === 'burnabletree');
    if (trees.length !== 1) throw new Error(`untaggedRooms: L24 holds ${trees.length} burnable trees, not one`);
    trees[0].attrs.tag = '-1';
    untaggedMemo = { set, source: levelSourceFromAtlas(mountedRecordsOf(set)) };
    return untaggedMemo;
}

/** The rooms a shape plays in when they are not the game's own, or null. */
export const burnLeaveRooms = (spec) => (spec.untagged ? untaggedRooms() : null);

/** The model's play of a shape: `rockLeaveModel`'s stream and flags, and the burns it books. */
export function burnLeaveModel(tape, spec) {
    return rockLeaveModel(tape, { source: burnLeaveRooms(spec)?.source });
}

export function burnLeaveTape(name, spec = BURNLEAVE_TAPES[name]) {
    if (!spec) throw new Error(`burnLeaveTape: unknown shape ${name}; known: ${Object.keys(BURNLEAVE_TAPES).join(', ')}`);
    const perTick = spec.runs.flatMap(([keys, n]) => Array.from({ length: n }, () => new Set(keys)));
    const noDamage = spec.noDamage ?? true;
    const grants = [{ level: spec.boot.level, items: spec.items ?? ['fire'] }];
    const folded = buildTape(perTick, spec.boot, name, { noclip: false, noDamage, noHazards: [], grants });
    return {
        tape_version: 8, game: 'seedling', name, description: `fidelity BURNLEAVE ${name}: probe-seedling-rock-leave.mjs --topic=burn`,
        boot: { ...spec.boot }, noclip: false, noDamage, noHazards: [], grants, persistence: [], equips: [],
        pins: [...PIN_NAMES], save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { seed: 1, split: false },
        seam: {}, tick_count: perTick.length, inputs: folded.inputs,
    };
}
