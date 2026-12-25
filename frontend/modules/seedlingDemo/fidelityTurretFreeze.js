/**
 * ⛓ SEEDLING FIDELITY TURRETFREEZE — a turret touching the player on a tick that a pickup or a dialogue freezes the
 * room (⚖ the maintainer 2026-12-25: "Yes, repair it now"; `contactFidelity.js`'s `turretSuitRetaliation`).
 *
 * The staged shapes, shared by the probe (`scripts/procgen/probe-seedling-suitrecord.mjs --only=<name>`) and
 * `fidelityTurretFreeze.test.js`, in `fidelitySuitRecord.js`'s shape format. No room the game ships holds a pickup or a
 * texted NPC beside a turret, so a shape ADDS entities (`stage`) to the vanilla level set, which gets its own `set_id`.
 */
import { levelSourceFromAtlas } from './atlasSource.js';
import { SUIT_SHAPES, spansOf } from './fidelitySuitRecord.js';
import { stampLevelSetIdentity } from './levelSetValidator.js';
import { parseTape } from './tapeFormat.js';
import { mountedRecordsOf } from './wasmWalkTape.js';

const KEY = 'turretSuitRetaliation';
export const FREEZE_WITNESS_DIR = 'turretfreeze-witness';

const tapeOf = ({ level, x, y, ticks, keysAt }) => (suit, name) => parseTape({
    tape_version: 8, rng: { seed: 0, split: false }, game: 'seedling', name, boot: { level, x, y }, noclip: false,
    noDamage: false, noHazards: [], grants: suit ? [{ level, items: ['darksuit'] }] : [], persistence: [], equips: [],
    pins: ['sound', 'dead_frames'], save: { totem_parts: [], keys: [], seal_parts: [] }, seam: { hits_max: 9 },
    tick_count: ticks, inputs: spansOf(ticks, keysAt),
});
/** `make` without the suit under `name`, and with it under `<name>-suit`. */
const pair = (name, body, stage, make) => [false, true].map((suit) => {
    const full = suit ? `${name}-suit` : name;
    return { name: full, key: KEY, body, suit, stage, witness: FREEZE_WITNESS_DIR, tape: () => make(suit, `turretfreeze-${full}`) };
});

/** The walk down into `turret@128,192`; the staged pickup's box is met on the tick the turret's is. */
const L29 = { level: 29, x: 128, y: 168 };
const L29_BODY = { cls: 'Turret', id: 'turret@128,192', at: { x: 136, y: 200 }, watch: ['TurretSpit'] };
const MEET_Y = 188;
/** X, pressed and released again and again: it pages a dialogue, and starts a placed NPC's. */
const paging = (from, to, every) => (t) => t >= from && t < to && (t - from) % every === 0;

export const FREEZE_SHAPES = Object.freeze([
    ...pair('pickup-texted', L29_BODY, { level: 29, add: [{ type: 'feather', x: 128, y: MEET_Y, attrs: { tag: '5' } }] },
        tapeOf({ ...L29, ticks: 60, keysAt: (t) => (paging(16, 56, 4)(t) ? ['primary'] : t > 0 && t < 14 ? ['down'] : []) })),
    ...pair('dialogue', { cls: 'Turret', id: 'turret@56,120', at: { x: 64, y: 128 }, watch: ['TurretSpit'] },
        { level: 88, add: [{ type: 'turret', x: 56, y: 120 }] },
        tapeOf({ level: 88, x: 56, y: 112, ticks: 50, keysAt: (t) => (paging(1, 40, 8)(t) ? ['primary'] : []) })),
    ...pair('pickup-textless', L29_BODY, { level: 29, add: [{ type: 'bosskey', x: 128, y: MEET_Y, attrs: { keyType: '1' } }] },
        tapeOf({ ...L29, ticks: 40, keysAt: (t) => (t > 0 && t < 14 ? ['down'] : []) })),
]);

/** A shape by name, from this table or `fidelitySuitRecord.js`'s. */
export const recordShape = (name) => [...FREEZE_SHAPES, ...SUIT_SHAPES].find((s) => s.name === name)
    ?? (() => { throw new Error(`no staged or SUITRECORD shape ${name}`); })();

/** The level set a shape is played on: `vanilla` itself, or a copy with the shape's entities added and its own identity. */
export function stagedSet(vanilla, shape) {
    if (!shape.stage) return vanilla;
    const set = structuredClone(vanilla);
    const record = set.rooms.find((r) => r.id === shape.stage.level).source.record;
    record.entities = [...record.entities, ...structuredClone(shape.stage.add)];
    return stampLevelSetIdentity(set, 'seedling-staged');
}
/** The model's rooms for a staged set. */
export const stagedSource = (vanilla, shape) => levelSourceFromAtlas(mountedRecordsOf(stagedSet(vanilla, shape)));
