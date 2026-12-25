/**
 * seedlingDemo/fidelityRockLeave — ⛓ SEEDLING FIDELITY ROCKLEAVE: A ROOM LEFT DURING A `BreakableRock`'s BREAK
 * ANIMATION (`CONTACT_FIDELITY.rockLeftMidBreak`; the measured facts stand at the key).
 *
 * This file holds the witness tapes and the readers of the game's rows and of the model's, shared by the probe
 * (`scripts/procgen/probe-seedling-rock-leave.mjs`) and `fidelityRockLeave.test.js`. Every room is a SHIPPED one:
 * L16's `breakablerock@96,64` (tag 3) touches the stairs to L17, and L92's `breakablerock@256,112` (tag -1) is one
 * diagonal step from the L87 door. In each group only the wait between the swing and the walk out differs, one tick
 * at a time, so the crossing slides over `endAnim`'s update. The death is a committed tape's: L40's spinner kills the
 * player one update before two rocks' `endAnim`.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SeedlingCheckBinding } from '../flashPanel/seedlingCheckBinding.js';
import { buildPlacementTable, placementKey, rewriteRecordSet } from './apPlacementRewriter.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { buildTape } from './botDriverV1.js';
import { playthroughPlacement } from './fidelityL25ApItem.js';
import { vanillaRecordSet } from './levelSetExporter.js';
import { atlasLevelSource } from './levelSource.js';
import { R7_GOAL_LEDGER } from './r7Acceptance.js';
import { PIN_NAMES, parseTape } from './tapeFormat.js';
import { createTapeStepper } from './tapeRunner.js';
import { mountedRecordsOf } from './wasmWalkTape.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const ROCKLEAVE_WITNESS_DIR = join(FIXTURES, 'rockleave-witness');

const L16 = Object.freeze({ level: 16, x: 104, y: 48 });
const L92 = Object.freeze({ level: 92, x: 268, y: 132 });
/** `[keys, ticks]` runs. Down onto the rock, the swing, `wait` ticks, then into the stairs. */
const leaveL16 = (wait) => [[['down'], 20], [['primary'], 1], [[], wait], [['right', 'down'], 3], [[], 3]];
/** L17's arrival back through the stairs, then onto the rock's cell from above, pressing down on it. */
const backOntoRock = [[['left'], 7], [[], 10], [['left'], 14], [['down'], 30]];
/** The swing again, the animation's wait, and down into the cell. */
const breakAgain = [[['primary'], 1], [[], 20], [['down'], 30]];
/** Up out of the cell and back into the stairs, and L17 again. */
const leaveAgain = [[['up'], 16], [['right'], 16], [['down'], 5], [[], 3]];
const leaveL92 = (wait) => [[[], 2], [['left'], 1], [['primary'], 1], [[], wait], [['down', 'right'], 14], [[], 10]];

const L3 = Object.freeze({ level: 3, x: 96, y: 128 });
/** The wait between the swing and the walk back that puts the crossing on `endAnim`'s update. */
const LEAVE_L3_EXACT = 6;
const leaveL3 = (wait) => [[['right'], 12], [[], 3], [['up', 'left'], 1], [['up', 'left', 'primary'], 1], [[], wait],
    [['left'], 20], [[], 5], [['down'], 40]];

/** The shapes: `{boot, rock, runs}`; `rock` is the id whose break the crossing cuts. */
export const ROCKLEAVE_TAPES = Object.freeze({
    'l16-early': { boot: L16, rock: 'breakablerock@96,64',
        runs: [...leaveL16(0), ...backOntoRock, ...breakAgain, ...leaveAgain, ...backOntoRock] },
    'l16-last-before': { boot: L16, rock: 'breakablerock@96,64', runs: [...leaveL16(4), ...backOntoRock, ...breakAgain] },
    'l16-same-update': { boot: L16, rock: 'breakablerock@96,64', runs: [...leaveL16(5), ...backOntoRock, ...breakAgain] },
    'l16-first-after': { boot: L16, rock: 'breakablerock@96,64', runs: [...leaveL16(6), ...backOntoRock] },
    'l16-late': { boot: L16, rock: 'breakablerock@96,64', runs: [...leaveL16(20), ...backOntoRock] },
    'l92-early': { boot: L92, rock: 'breakablerock@256,112', runs: leaveL92(0) },
    'l92-last-before': { boot: L92, rock: 'breakablerock@256,112', runs: leaveL92(4) },
    'l92-same-update': { boot: L92, rock: 'breakablerock@256,112', runs: leaveL92(5) },
    'l92-first-after': { boot: L92, rock: 'breakablerock@256,112', runs: leaveL92(6) },
    // The DELIVERED rooms (`delivered: true`: the playthrough preset's set, what players load), where the slot of the room
    // entered is an apitem's: `endAnim`'s write counts that room's CHECK from the door, and the item is not built.
    // From L74's arrival in L73 (north of the rock): a swing down at the rock and a sword dash back up through the door.
    'l73-same-update': { boot: Object.freeze({ level: 73, x: 64, y: 16 }), rock: 'breakablerock@64,48', delivered: true,
        runs: [[['down'], 2], [[], 4], [['down'], 1], [['down', 'primary'], 1], [['up'], 1], [['up', 'primary'], 1], [['up'], 14],
            [[], 10]] },
    // The same, then back down into L73, where the rock is whole, and a break that finishes: the next clear of any slot.
    'l73-next-clear': { boot: Object.freeze({ level: 73, x: 64, y: 16 }), rock: 'breakablerock@64,48', delivered: true,
        runs: [[['down'], 2], [[], 4], [['down'], 1], [['down', 'primary'], 1], [['up'], 1], [['up', 'primary'], 1], [['up'], 14],
            [[], 10], [['down'], 20], [[], 10], [['down'], 6], [['down', 'primary'], 1], [[], 30]] },
    // From L11's arrival in L3 (south of the rock): a step right off the door, the swing, back through it, and in L11 down
    // through the place of the chest (`APChest`, solid). `-late`: the break finishes first, and the chest stops that walk.
    'l3-same-update': { boot: L3, rock: 'breakablerock@96,112', delivered: true, runs: leaveL3(LEAVE_L3_EXACT) },
    'l3-late': { boot: L3, rock: 'breakablerock@96,112', delivered: true, runs: leaveL3(20) },
    // `alsoCleared`: L40's three wandlocks, opened by the button at (272,208) before the rocks are hit; the game's table
    // holds their flags and `earnedClears` does not list them, on either arm (not this key's).
    'l40-death': { rock: 'breakablerock@176,128', fixture: 'bomb-witness/rebootshake-l42-part0-damage.json',
        alsoCleared: ['40:4', '40:5', '40:6'] },
});

/** The shape's tape (v8, seed 1, sword granted, `noDamage`: no body's contact moves the walk). */
export function rockLeaveTape(name) {
    const spec = ROCKLEAVE_TAPES[name];
    if (!spec) throw new Error(`rockLeaveTape: unknown shape ${name}; known: ${Object.keys(ROCKLEAVE_TAPES).join(', ')}`);
    if (spec.fixture) return JSON.parse(readFileSync(join(FIXTURES, spec.fixture), 'utf8')).tape;
    const perTick = spec.runs.flatMap(([keys, n]) => Array.from({ length: n }, () => new Set(keys)));
    const grants = [{ level: spec.boot.level, items: ['sword'] }];
    const folded = buildTape(perTick, spec.boot, name, { noclip: false, noDamage: true, noHazards: [], grants });
    return {
        tape_version: 8, game: 'seedling', name, description: `fidelity ROCKLEAVE ${name}: probe-seedling-rock-leave.mjs`,
        boot: { ...spec.boot }, noclip: false, noDamage: true, noHazards: [], grants, persistence: [], equips: [],
        pins: [...PIN_NAMES], save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { seed: 1, split: false },
        seam: {}, tick_count: perTick.length, inputs: folded.inputs,
    };
}

let deliveredMemo = null;
/** The playthrough preset's delivered set, its level source, and its placement table with the binding's key function. */
export function deliveredRooms() {
    if (deliveredMemo) return deliveredMemo;
    const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
    const map = read('../flashPanel/atlases/seedling-map.json');
    const placed = playthroughPlacement(read('../../presets/seedling_playthrough/AP_1/AP_1_rules.json'));
    const { table } = buildPlacementTable({ locationItemOf: (n) => placed.get(n) ?? null, ledger: R7_GOAL_LEDGER,
        rooms: map.levels, selfPlayer: 1, bossReport: true });
    const { set } = rewriteRecordSet(vanillaRecordSet(read('./fixtures/seedling-vanilla-set.json'), map).set, table);
    deliveredMemo = { set, table, placementKey, source: levelSourceFromAtlas(mountedRecordsOf(set)) };
    return deliveredMemo;
}

/**
 * The location checks the host makes of the game's reports, through the app's own `SeedlingCheckBinding` over the
 * delivered set's placement table. `reports` = `[tick, level, pendingCheck]`; `flags` = the game's cleared table over
 * time. As the glue does (`seedlingRegionGlue`), a live clear of any slot makes it re-read the table (`reconcile`):
 * `pendingCheck` is one slot, so a later write in the same frame hides the first. */
export function checksOf(reports, flags = []) {
    const { table, placementKey: key } = deliveredRooms();
    const binding = new SeedlingCheckBinding({ table, placementKey: key, selfPlayer: 1 });
    return reports.flatMap(([t, level, value]) => {
        const clears = binding.liveClears;
        const live = binding.onStateReport('pendingCheck', value) ?? [];
        const cleared = flags.filter((f) => f.t <= t).at(-1)?.cleared ?? [];
        const again = binding.liveClears === clears ? [] : binding.onReconcile(cleared.map((c) => {
            const [l, tag] = c.split(':').map(Number);
            return { level: l, tag };
        }));
        return [...live, ...again].filter((e) => e.type === 'locationCheck')
            .map((e) => ({ t, playerLevel: level, location: e.location, at: e.at ?? 'live' }));
    });
}

const flagKeys = (rows) => rows.map((c) => `${c.level}:${c.tag}`).sort();

/**
 * The model's play of a tape (`source`: other rooms): `stream` = `[t, level, x, y]` per observation, `cleared` = the tape's staged
 * flags and the run's own at the end. */
export function rockLeaveModel(tapeJson, { alsoCleared = [], delivered = false, source = delivered ? deliveredRooms().source : atlasLevelSource() } = {}) {
    const tape = parseTape(JSON.stringify(tapeJson));
    let run = null;
    const st = createTapeStepper(tape, { levelSource: source, onTick: (t, s, h, rn) => { run = rn; } });
    const stream = [];
    for (let r = st.next(); !r.done; r = st.next()) {
        const o = r.value.observation;
        stream.push([o.t, o.level, o.x, o.y]);
    }
    const staged = (tapeJson.persistence ?? []).filter((c) => c.at === undefined);
    return { stream, cleared: [...new Set([...flagKeys([...staged, ...run.earnedClears]), ...alsoCleared])].sort(), transitions: run.transitions.map((x) => ({ ...x })),
        rocks: run.rocksBroken.map(({ level, id, hitTick, goneAt }) => ({ level, id, hitTick, goneAt })),
        burns: run.treeBurns.map(({ level, id, t, goneAt }) => ({ level, id, t, goneAt })) };
}

/** The first `[t, level, x, y]` on which two streams differ, or null; a length difference is one. */
export function firstStreamDiff(game, model) {
    const n = Math.max(game.length, model.length);
    for (let i = 0; i < n; i += 1) {
        if (JSON.stringify(game[i]) !== JSON.stringify(model[i])) return { game: game[i] ?? null, model: model[i] ?? null };
    }
    return null;
}
