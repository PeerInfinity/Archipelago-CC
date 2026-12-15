/**
 * procgenCore/editHalf — **THE EDIT-HALF CONTRACT: WHAT A SUBSTRATE DECLARES SO AN EDITOR CAN AUTHOR A FEATURE**
 * (content sets C0; ⚖ the user 2026-12-05, R4 "Maze edit half + labels").
 *
 * A substrate's `conceptRealisations` (`concepts.js`) say how it realises a concept for the PLANNER. Its
 * `featureRealisations` say how its EDITOR authors one: one EDIT HALF per feature concept
 * (`featureConcepts.FEATURE_CONCEPTS`, read through `allConcepts()`):
 *
 *   `fields`      the payload records the feature lives in — `[{field | lib, keys, match?}]`. `field` names a
 *                 top-level payload list (`pulls`, `traps`, `exits`); `lib` names a library object keyed by id
 *                 (`obstacleLib`, `buttonLib`); `keys` are the record keys the feature owns there; `match(entry)`,
 *                 when a container holds several features' records, picks this feature's.
 *   `primitive`   the ENGINE primitive the feature configures — `{tile, exports, runtime?, none?}`: `tile` a key of
 *                 the engine's tile library, `exports` the engine exports that load/check/run it, `runtime` (optional)
 *                 `{module, exports}` naming a PLAY-time module outside the engine that applies it (the maze's moving
 *                 hazards: `hazardRuntime`). All resolved against the INJECTED engine and runtimes, so every name a
 *                 later slice wires to exists. With no tile, no export and no runtime, `none` must say why.
 *   `linkRole`    `presser` | `responder` | `both` | null — its role in the editor's link wires (`both`: a rope or a
 *                 light pole holds the signal it activates, and its own record is opened by that same signal).
 *   `claimsCells` true when its records name cells (an editor's free-cell list must not hand them out).
 *   `tool`, `ops`, `draw`, `format`   the editor's palette tool, edit ops, drawing and room-format rules. Each is
 *                 either declared or EMPTY (`null`, or `[]` for `ops`) with `pending[slot]` naming the slice that
 *                 fills it — an empty slot with no owner is refused. A DECLARED `tool`, `draw` or `format` is
 *                 `{modules: {<module>: [<export>, …]}, …}`: the modules and exports that implement it, each
 *                 resolved against the INJECTED `slotModules` (so the name a slot gives is code that exists); other
 *                 keys are the slot's own (the maze's `format.schemaField`) and the substrate's test checks them.
 *                 (`ops`, a list, keeps its own shape.)
 *   `derivation`  the key of the feature's row in the substrate's derivation-status table.
 *
 * ⛔ SUBSTRATE-AGNOSTIC: the engine, the concept table and the derivation keys are passed in. This module imports
 * only `concepts.js` (for the error class) and is OUTSIDE the engine closure; nothing in the closure imports it.
 */

import { ConceptContractError } from './concepts.js';

export class EditHalfContractError extends ConceptContractError {
    constructor(message) {
        super(message);
        this.name = 'EditHalfContractError';
    }
}

const fail = (message) => { throw new EditHalfContractError(message); };
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmptyString = (v) => typeof v === 'string' && v.length > 0;

/** ⛓ The link roles a feature may play. */
export const LINK_ROLES = Object.freeze(['presser', 'responder', 'both']);

/** ⛓ The editor slots, and the empty value each takes while a later slice owns it. */
export const EDIT_SLOTS = Object.freeze({ tool: null, ops: Object.freeze([]), draw: null, format: null });

/** ⛓ The slots whose declared value names its implementing code: `{modules: {<module>: [<export>, …]}}`. */
export const MODULE_SLOTS = Object.freeze(['tool', 'draw', 'format']);

/** ⛓ A slice id a `pending` slot may name (`F1`…, `P3`…). */
const SLICE_ID = /^[A-Z]\d+$/;

const isEmptySlot = (slot, v) => (slot === 'ops' ? Array.isArray(v) && v.length === 0 : v === null);

/** ⛓ A claim's container: `{kind: 'field'|'lib', name}`. */
export const containerOf = (claim) => (claim.field !== undefined
    ? { kind: 'field', name: claim.field } : { kind: 'lib', name: claim.lib });

/** ⛓ A declared module slot: `{modules: {<module>: [<export>, …]}}`, every name resolved in `slotModules`. */
function assertSlotModules(where, value, slotModules) {
    const mods = value?.modules;
    if (!isPlainObject(value) || !isPlainObject(mods) || !Object.keys(mods).length) {
        fail(`editHalf: ${where} is declared but names no \`modules\` — a declared slot is {modules: {<module>: [<export>, …]}}.`);
    }
    for (const [mod, names] of Object.entries(mods)) {
        if (!Array.isArray(names) || !names.length || !names.every(nonEmptyString)) {
            fail(`editHalf: ${where} names the module "${mod}" with no list of export names.`);
        }
        const ns = slotModules?.[mod];
        if (!ns) fail(`editHalf: ${where} names the module "${mod}", which was not supplied.`);
        for (const name of names) {
            if (ns[name] === undefined) fail(`editHalf: ${where} names "${name}" of the module "${mod}", which it does not export.`);
        }
    }
}

/**
 * ⛓⛓ **ONE EDIT HALF, CHECKED.**
 *
 * @param {string} conceptId
 * @param {object} half
 * @param {{concepts: object, engine: {tileLib: object, exports: object, runtimes?: object}, derivationKeys: Iterable<string>,
 *          slotModules?: Record<string, object>}} ctx `slotModules`: module name → namespace, for declared slots
 */
export function assertEditHalfOne(conceptId, half, { concepts, engine, derivationKeys, slotModules }) {
    const who = `the edit half of "${conceptId}"`;
    if (!concepts || !Object.prototype.hasOwnProperty.call(concepts, conceptId)) {
        fail(`editHalf: ${who} names a concept no table holds.`);
    }
    if (!isPlainObject(half)) fail(`editHalf: ${who} is not an object.`);
    /* fields */
    if (!Array.isArray(half.fields) || !half.fields.length) fail(`editHalf: ${who} declares no \`fields\` — where does it live?`);
    half.fields.forEach((c, i) => {
        const where = `${who}, field claim ${i}`;
        if (!isPlainObject(c)) fail(`editHalf: ${where} is not an object.`);
        const hasField = c.field !== undefined;
        const hasLib = c.lib !== undefined;
        if (hasField === hasLib) fail(`editHalf: ${where} must name exactly one of \`field\` or \`lib\`.`);
        if (!nonEmptyString(hasField ? c.field : c.lib)) fail(`editHalf: ${where} names an empty container.`);
        if (!Array.isArray(c.keys) || !c.keys.length || !c.keys.every(nonEmptyString)) {
            fail(`editHalf: ${where} must declare a non-empty list of record \`keys\`.`);
        }
        if (new Set(c.keys).size !== c.keys.length) fail(`editHalf: ${where} names a key twice.`);
        if (c.match !== undefined && typeof c.match !== 'function') fail(`editHalf: ${where}'s \`match\` is not a function of the record.`);
    });
    /* primitive (design-11's condition 4: every name resolves) */
    const p = half.primitive;
    if (!isPlainObject(p)) fail(`editHalf: ${who} declares no \`primitive\` — name the engine primitive it configures.`);
    if (!Array.isArray(p.exports) || !p.exports.every(nonEmptyString)) fail(`editHalf: ${who}'s \`primitive.exports\` is not a list of export names.`);
    if (p.tile === null && !p.exports.length && p.runtime === undefined) {
        if (!nonEmptyString(p.none)) fail(`editHalf: ${who} names no primitive and gives no \`primitive.none\` reason.`);
    } else if (p.tile !== null && !nonEmptyString(p.tile)) {
        fail(`editHalf: ${who}'s \`primitive.tile\` is neither null nor a tile-library key.`);
    }
    const tileLib = engine?.tileLib ?? {};
    const exportsNs = engine?.exports ?? {};
    if (p.tile !== null && !Object.prototype.hasOwnProperty.call(tileLib, p.tile)) {
        fail(`editHalf: ${who} names the tile primitive "${p.tile}", which the engine's tile library does not hold `
            + `(it holds [${Object.keys(tileLib).join(', ')}]).`);
    }
    for (const name of p.exports) {
        if (exportsNs[name] === undefined) fail(`editHalf: ${who} names the engine export "${name}", which the engine does not export.`);
    }
    if (p.runtime !== undefined) {
        const rt = p.runtime;
        if (!isPlainObject(rt) || !nonEmptyString(rt.module) || !Array.isArray(rt.exports) || !rt.exports.length || !rt.exports.every(nonEmptyString)) {
            fail(`editHalf: ${who}'s \`primitive.runtime\` must be {module, exports: [names]}.`);
        }
        const ns = engine?.runtimes?.[rt.module];
        if (!ns) fail(`editHalf: ${who} names the runtime module "${rt.module}", which was not supplied.`);
        for (const name of rt.exports) {
            if (ns[name] === undefined) fail(`editHalf: ${who} names "${name}" of the runtime "${rt.module}", which it does not export.`);
        }
    }
    /* link role, cells */
    if (half.linkRole !== null && !LINK_ROLES.includes(half.linkRole)) {
        fail(`editHalf: ${who} declares link role ${JSON.stringify(half.linkRole)}; a role is one of [${LINK_ROLES.join(', ')}] or null.`);
    }
    if (typeof half.claimsCells !== 'boolean') fail(`editHalf: ${who}'s \`claimsCells\` is not a boolean.`);
    /* editor slots */
    const pending = half.pending ?? {};
    if (!isPlainObject(pending)) fail(`editHalf: ${who}'s \`pending\` is not an object keyed by slot.`);
    for (const slot of Object.keys(EDIT_SLOTS)) {
        if (!Object.prototype.hasOwnProperty.call(half, slot)) fail(`editHalf: ${who} does not declare its \`${slot}\` slot (declare it, or leave it empty with a pending slice).`);
        const empty = isEmptySlot(slot, half[slot]);
        if (empty && !(nonEmptyString(pending[slot]) && SLICE_ID.test(pending[slot]))) {
            fail(`editHalf: ${who}'s \`${slot}\` is empty and \`pending.${slot}\` names no slice — an empty slot needs an owner.`);
        }
        if (!empty && pending[slot] !== undefined) fail(`editHalf: ${who}'s \`${slot}\` is declared AND pending — say one.`);
        if (!empty && MODULE_SLOTS.includes(slot)) assertSlotModules(`${who}'s \`${slot}\``, half[slot], slotModules);
    }
    for (const slot of Object.keys(pending)) {
        if (!Object.prototype.hasOwnProperty.call(EDIT_SLOTS, slot)) fail(`editHalf: ${who}'s \`pending\` names "${slot}", which is not an editor slot.`);
    }
    /* derivation */
    const keys = new Set(derivationKeys ?? []);
    if (!keys.has(half.derivation)) {
        fail(`editHalf: ${who} names the derivation row ${JSON.stringify(half.derivation)}, which the derivation-status table does not hold.`);
    }
}

/**
 * ⛓⛓ **A SUBSTRATE'S WHOLE EDIT HALF, CHECKED** — each half alone, then across halves: no (container, key) claimed
 * UNCONDITIONALLY (no `match`) by two features — two owners of one record field is the drift this contract exists to
 * end.
 *
 * @param {Record<string, object>} halves `featureRealisations`
 * @param {{concepts: object, engine: {tileLib: object, exports: object}, derivationKeys: Iterable<string>, slotModules?: object}} ctx
 * @returns {Record<string, object>} the halves, for chaining
 */
export function assertEditHalf(halves, ctx) {
    if (!isPlainObject(halves)) fail('editHalf: `featureRealisations` is not an object keyed by concept id.');
    for (const [cid, half] of Object.entries(halves)) assertEditHalfOne(cid, half, ctx);
    const owner = new Map();
    for (const [cid, half] of Object.entries(halves)) {
        for (const c of half.fields) {
            if (c.match) continue;
            const { kind, name } = containerOf(c);
            for (const k of c.keys) {
                const id = `${kind}:${name}.${k}`;
                if (owner.has(id) && owner.get(id) !== cid) {
                    fail(`editHalf: "${owner.get(id)}" and "${cid}" both claim ${kind} \`${name}\` key \`${k}\` with no \`match\` — one owner per record field.`);
                }
                owner.set(id, cid);
            }
        }
    }
    return halves;
}

/** ⛓ The records of one container in a payload: a list's elements, or a library's values. */
export function recordsOf(payload, { kind, name }) {
    const v = payload?.[name];
    if (kind === 'field') return Array.isArray(v) ? v : [];
    return isPlainObject(v) ? Object.values(v) : [];
}

/**
 * ⛓⛓ **WHICH FEATURES A PAYLOAD CARRIES** — read off the edit halves' own `fields`/`match`, never a second list:
 * a feature is present when some record of one of its claimed containers matches it. Returned in the halves' order.
 *
 * @param {Record<string, object>} halves
 * @param {object} payload a serialized room
 * @returns {string[]} feature concept ids
 */
export function featuresInPayload(halves, payload) {
    return Object.entries(halves).filter(([, half]) => half.fields.some((c) => recordsOf(payload, containerOf(c))
        .some((r) => isPlainObject(r) && (!c.match || c.match(r))))).map(([cid]) => cid);
}

/**
 * ⛓ **WHICH FEATURES ONE RECORD BELONGS TO** — the halves claiming `container` (`{kind, name}`, or a claim) whose
 * `match` (if any) accepts `record`. More than one is possible (a rule gate that is also a one-sided lock).
 */
export function featuresOfRecord(halves, container, record) {
    const { kind, name } = container.kind ? container : containerOf(container);
    return Object.entries(halves).filter(([, half]) => half.fields.some((c) => {
        const k = containerOf(c);
        return k.kind === kind && k.name === name && (!c.match || c.match(record));
    })).map(([cid]) => cid);
}
