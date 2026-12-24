/**
 * WHICH PARTS A MAZE ROOM WOULD LOSE IN A FINISHED WORLD (⚖ the maintainer 2026-12-19: a room that would lose parts is refused,
 * and the message says why).
 *
 * Nothing here lists what the finished file keeps. The room is written as a placed copy of it would be, read back and
 * written again, and whatever the room holds that did not come through is lost. So a field added later refuses by itself
 * until the world serializer writes it, with a name in `PART_NAMES` or without one.
 *
 * Not a loss: what a placement drops on purpose before it starts (`placedRoomPayload`: event names, obstacle memory, `loopModeMana`), and
 * what `isLabel` names.
 */

import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { ENVELOPE_SIDECAR_FIELDS } from '../procgenCore/sidecarFields.js';
import { HAND_RULES_FIELD } from './mazeHandRule.js';
import { placedRoomPayload } from './mazeLibraryEntry.js';
import { TILE_GRID_SIDECAR_FIELDS } from './mazeSerializer.js';

/** The one switch for rooms with hand rules: false would place them, with the rules worked out from the room instead. */
const HAND_RULES_REFUSE = true;

/**
 * The notes of an exit that a placed copy must not keep. Play does read `arrivalTile` (`mazeArrival.js`): it is the tile
 * where the original exit lands in the original's TARGET, and the copy's exit leads to another region. `atlas_exit_id` is
 * the original's name in its atlas. Any other field of an exit counts.
 */
const EXIT_NOTES = Object.freeze(['arrivalTile', 'atlas_exit_id']);

/**
 * A field that says something ABOUT the room. Declared `derived`: worked out when the file is written, the level a room was
 * cut from, or (`shared_world`) which region of that level owns each cell; every reader of it asks for the current region
 * in that list, and a placed copy is never in it. `obstacleLib` is derived too, but holds what the obstacles are. The
 * fields of the engine's envelope that no room decides (fog, mana) are stamped on every room afterwards.
 */
const isLabel = (field) => (field !== 'obstacleLib' && TILE_GRID_SIDECAR_FIELDS[field]?.derived === true)
    || (field in ENVELOPE_SIDECAR_FIELDS && !(field in TILE_GRID_SIDECAR_FIELDS))
    || field === HAND_RULES_FIELD; // no part of the room; it has its own sentence (`mazePlacementLoss`)

const struckPlaced = (p) => (p.obstacles ?? []).some((o) => (p.obstacleLib?.[o.id]?.struck_by ?? []).length > 0);
const THING_NAMES = Object.freeze({ character: 'characters', object: 'objects', info: 'notes' });
/** Only the kinds the file lacks: a character that stands on another tile there is kept, and a note beside it is what is lost. */
const lostThings = (p, file) => Object.keys(THING_NAMES).filter((kind) => p.things.some((t) => t.kind === kind
    && !(file?.things ?? []).some((f) => isKept(t, f, ['x', 'y'])))).map((kind) => THING_NAMES[kind]);

/**
 * Field → the plain words a person reads for it. A library (`buttonLib`, `action_lib`) is a part only where something in
 * the room uses it, and then has that thing's name. `file`: what the finished file has of the room.
 */
const PART_NAMES = Object.freeze({
    blocks: () => ['pushable blocks'],
    block_lib: (p) => (p.blocks?.length ? ['pushable blocks'] : []),
    block_sinks: () => ['places where blocks sink'],
    buttons: () => ['buttons'],
    buttonLib: (p) => (p.buttons?.length ? ['buttons'] : []),
    traps: () => ['arrow traps'],
    trapLib: (p) => (p.traps?.length ? ['arrow traps'] : []),
    pulsers: () => ['pulsers'],
    pulls: () => ['traps that pull you in'],
    action_lib: (p) => (struckPlaced(p) ? ['breakable obstacles'] : p.blocks?.length ? ['pushable blocks'] : []),
    entry_gates: (p) => [
        ...(p.entry_gates.some((g) => g.gate !== null) ? ['one-sided locks'] : []),
        ...(p.entry_gates.some((g) => g.gate === null) ? ['one-way steps'] : []),
    ],
    tileKinds: () => ['special tiles'],
    things: lostThings,
});

const isObject = (v) => v !== null && typeof v === 'object';
const isFilled = (v) => v !== null && v !== undefined && (!isObject(v) || Object.keys(v).length > 0);
/** The identity of a record in a list: where it stands, and what tells two on one cell apart. */
const placeOf = (r) => (isObject(r) && Number.isInteger(r.x) && Number.isInteger(r.y)
    ? [r.x, r.y, r.dir ?? '', r.exit_id ?? ''].join() : null);

/** Is everything `a` says also said by `b`? `skip`: field names that don't count. */
function isKept(a, b, skip = []) {
    if (!isObject(a)) return a === b;
    if (!isObject(b)) return false;
    if (Array.isArray(a)) {
        const at = new Map(b.map?.((r) => [placeOf(r), r]) ?? []);
        return Array.isArray(b) && a.length === b.length
            && a.every((r, i) => isKept(r, placeOf(r) === null ? b[i] : at.get(placeOf(r)), skip));
    }
    return Object.keys(a).every((k) => skip.includes(k) || isKept(a[k], b[k], skip));
}

/**
 * The payload fields of `payload` that a placed copy would not have, each with its plain words (null: no name here).
 * @param {object} payload a serialized maze room (not mutated)
 * @param {{place: Function, write: Function, read: Function}} deps `place`: the deserializer a placement uses; `write`
 *   and `read`: the registry's pair, which writes the finished file and loads it
 * @returns {Map<string, string[]|null>}
 */
function lostPartsOf(payload, { place, write, read }) {
    const json = (v) => JSON.parse(JSON.stringify(v));
    const room = json(placedRoomPayload(payload));
    const written = json(write(place(structuredClone(room)), null));
    const kept = (k, file) => {
        if (k === 'obstacleLib') return isKept(room[k], { ...json(DEFAULT_OBSTACLES), ...file[k] });
        // the names of places and neighbours are the world's, given afresh to every placed room
        if (k === 'items') return isKept(room[k], file[k], ['id', 'locationName']);
        return isKept(room[k], file[k], k === 'exits' ? EXIT_NOTES : []);
    };
    const lost = (file) => new Map(Object.keys(room)
        .filter((k) => !isLabel(k) && isFilled(room[k]) && !kept(k, file))
        .map((k) => [k, PART_NAMES[k]?.(room, file) ?? null])
        .filter(([, names]) => names === null || names.length > 0));
    const first = lost(written);
    // a room that lost something may not load again; then what is missing is already known
    return first.size > 0 ? first : lost(json(write(read(written), null)));
}

/**
 * Why the room can't be placed in a world, or null: `parts` in plain words, each once (`unnamed`: fields without a name
 * here), and whether it has hand rules, which a placed copy would not use.
 * @param {(field: string) => boolean} [counts] which lost fields count; all of them by default
 * @returns {{parts: string[], unnamed: string[], handRules: boolean}|null}
 */
export function mazePlacementLoss(payload, deps, counts = () => true) {
    const room = placedRoomPayload(payload);
    const lost = [...lostPartsOf(payload, deps)].filter(([field]) => counts(field));
    const handRules = HAND_RULES_REFUSE && isFilled(room[HAND_RULES_FIELD]) && counts(HAND_RULES_FIELD);
    if (lost.length === 0 && !handRules) return null;
    return {
        parts: [...new Set(lost.flatMap(([, names]) => names ?? []))],
        unnamed: lost.filter(([, names]) => names === null).map(([field]) => field),
        handRules,
    };
}
