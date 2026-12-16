/**
 * packStructure — **WHAT EXISTS: TASKS, STATS, RESOURCES, BOONS AND PLACES, AS
 * IDS AND LINKS** (⛓ CONTENT SETS PL-1; the shared task shape, Z.1/Z.2, ⚖ the
 * user 2026-11-15: "I agree with all of your recommendations.").
 *
 * The `structure` layer of a content pack. One entry per thing that EXISTS in a
 * game's content, keyed `<pack>:<kind>/<slug>`; an entry holds no number, no
 * name and no native id — the numbers are the `numbers` layer
 * (`packNumbers.js`), the words the `concepts`/`text` layers (a pack concept
 * PRESENTS a structure entry), and what only one game needs its `bindings`
 * layer (`packBindings.js`).
 *
 *   kind      task | stat | resource | boon | place | terrain | hazard
 *   pass      (terrain, ⛓ PASS-1) the tile kind's passability, one of `TERRAIN_PASSES`; REQUIRED
 *   needs     (terrain, ⛓ PASS-2) with `pass: "needs"` only, and then REQUIRED: the bare id of the mechanic concept
 *             whose item lets the player in (`swim`); whether the concept table knows it is the maze's question
 *   dirs      (terrain, ⛓ PASS-3) with `pass: "one-way"` only, and then REQUIRED: the MOVE directions that may enter
 *             the cell, a non-empty list of distinct `TERRAIN_DIRS`, not all four (that is `walkable`)
 *   rotate    (terrain, ⛓ LEDGE-1) with `pass: "one-way"` only, optional: which turns of `dirs` the generator may
 *             place, one of `TERRAIN_ROTATES` — `quarter` (turns 0–3, each a quarter turn clockwise: S→W→N→E) or `half`
 *             (turns 0 and 2). The whole set turns together. Absent: `dirs` only (turn 0). A rotate that yields no
 *             other set (`["N","S"]` with `half`) is refused. `dirs` stays REQUIRED: it is the base the turns start from
 *   shape     (hazard, ⛓ HAZ-1) how a moving hazard travels its cells, one of `HAZARD_SHAPES` (`hazardPathGen`'s): `linear`
 *             (there and back) or `loop` (round); REQUIRED
 *   lengths   (hazard, ⛓ HAZ-1) the cell counts the generator may give it, a non-empty list of distinct lengths that
 *             shape takes (`HAZARD_LENGTHS`); REQUIRED. Its cycle follows from shape and length (`computeCycleLength`)
 *   generate  (terrain, ⛓ GEN-1; hazard, ⛓ HAZ-1) the generator may place it
 *   owner,max (stat, C1) the task or place that owns it; `max: true` = a maximum exists
 *   modifies  (stat, resource, boon, C4) [{ entry: <task id> | "*", part, lasts: loop | always }];
 *             part ∈ time | limit | results.<id> | requires.<id>
 *   place     (task, C5) a place id, or absent
 *   time      (task) the resource id that is the clock
 *   requires  (task, C6) a list of SETS: any one set, all of its members; a member is
 *             { stat } or { resource, consume? }
 *   results   (task, C3) [{ stat } | { resource, sign } | { boon } | { opens }], each with
 *             when ∈ each (default) | last | every_nth
 *   limit     (task, C2) true | { grows_with: <stat id> } | absent
 *   after     (task, S10) a list of sets of task ids
 *   tags      (task) free strings
 *   results   (boon; ⛓ PL-2, a Z.2 addition ⚖ planner) what the boon gives when received:
 *             [{ stat } | { resource, sign }], no `when`; the amounts are numbers `results.<id>`
 *
 * ⛔ REFUSAL BY NAME: a `ContentPackError` naming the pack, the key and the
 * field. Nothing is half-loaded. A key's namespace is its pack's id, so packs
 * added together ("what exists" names one or more) cannot collide.
 *
 * ⛔ LOGIC. This layer is never read by the words setting
 * (`worldContent.CONTENT_LAYERS` is `concepts` and `text`).
 *
 * Pure and DOM-free: it takes a LOADED stack (`loadPackStack`'s result).
 */
import { ContentPackError } from '../contentPacks/contentPackError.js';
import {
    DEFAULT_TERRAIN_PASS, NEEDS_PASS, ONE_WAY_PASS, STRUCTURE_ID_PATTERN, STRUCTURE_KINDS, TERRAIN_DIRS, TERRAIN_PASSES,
    presentsStructure,
} from '../packConcepts/packConcepts.js';

export { DEFAULT_TERRAIN_PASS, NEEDS_PASS, ONE_WAY_PASS, STRUCTURE_KINDS, STRUCTURE_ID_PATTERN, TERRAIN_DIRS, TERRAIN_PASSES };

/** The fields each kind of entry may carry (`src` names its provenance source, Z.7). */
export const STRUCTURE_FIELDS = Object.freeze({
    place: Object.freeze(['kind', 'src']),
    stat: Object.freeze(['kind', 'src', 'owner', 'max', 'modifies']),
    resource: Object.freeze(['kind', 'src', 'modifies']),
    boon: Object.freeze(['kind', 'src', 'modifies', 'results']),
    task: Object.freeze(['kind', 'src', 'place', 'time', 'requires', 'results', 'limit', 'after', 'tags']),
    // ⛓ PASS-1: a tile kind's declared passability; ⛓ PASS-2 `needs`; ⛓ PASS-3 `dirs`.
    // ⛓ GEN-1: `generate` — the generator may place this kind (⚖ the maintainer 2026-11-22, Q3: a pack opts each kind in).
    // ⛓ LEDGE-1: `rotate` — which turns of `dirs` the generator may place (⚖ the maintainer 2026-12-01, Q1: a per-spot pick).
    terrain: Object.freeze(['kind', 'src', 'pass', 'needs', 'dirs', 'rotate', 'generate']),
    // ⛓ HAZ-1: a moving hazard (⚖ the maintainer 2026-12-05, Q1): its shape, the lengths it may take, and `generate`.
    hazard: Object.freeze(['kind', 'src', 'shape', 'lengths', 'generate']),
});

/**
 * ⛓⛓ HAZ-1 — **THE LENGTHS EACH HAZARD SHAPE TAKES**: `hazardPathGen`'s `LINEAR_LENGTHS` / `LOOP_LENGTHS` under its
 * `HAZARD_SHAPE_*` names (the generator places these and no others; its cycle per length is `computeCycleLength`'s).
 * The keys are the shapes a hazard entry may declare. ⛔ Written here, not imported: `hazardPathGen` imports the
 * maze engine's `gridTiles.js`, and this layer stays outside the engine closure for every reader that imports it
 * (`mazeTileArt.test.js` pins that). `packStructure.test.js` holds the two equal.
 */
export const HAZARD_LENGTHS = Object.freeze({
    linear: Object.freeze([2, 3, 5]),
    loop: Object.freeze([4, 8]),
});
/** ⛓ HAZ-1 — the shapes a hazard entry may declare. */
export const HAZARD_SHAPES = Object.freeze(Object.keys(HAZARD_LENGTHS));

/**
 * ⛓⛓ LEDGE-1 — **THE TURNS OF A ONE-WAY KIND'S `dirs`** (⚖ the maintainer 2026-12-01, Q1; ⚖ planner: `rotate` over the base
 * `dirs`). `quarter` allows the quarter turns 0–3, `half` the turns 0 and 2; each is CLOCKWISE (S→W→N→E: a ledge entered
 * moving S, turned once, is entered moving W), and the whole set turns together.
 */
export const TERRAIN_ROTATES = Object.freeze(['quarter', 'half']);
const TURNS_OF = Object.freeze({ quarter: Object.freeze([0, 1, 2, 3]), half: Object.freeze([0, 2]) });
const CLOCKWISE = Object.freeze({ N: 'E', E: 'S', S: 'W', W: 'N' });

/** `dirs` turned `k` quarter turns clockwise, in the engine's order (`TERRAIN_DIRS`). */
export function turnDirs(dirs, k) {
    let out = [...dirs];
    for (let i = 0; i < (((k % 4) + 4) % 4); i++) out = out.map((d) => CLOCKWISE[d]);
    return TERRAIN_DIRS.filter((d) => out.includes(d));
}

/**
 * The DISTINCT sets `rotate` allows from `dirs`, in turn order, each `{ dirs, turn }` (`turn` the quarter-turn count,
 * 0–3: the ANGLE the art turns by, never the index in this list — `half` on `[S]` gives `[S]` turn 0, `[N]` turn 2).
 * A set a smaller turn already gave is dropped (`[N,S]` turned twice is itself). Absent `rotate`: turn 0 alone.
 */
export function dirsTurnings(dirs, rotate) {
    const seen = new Set();
    const out = [];
    for (const turn of TURNS_OF[rotate] ?? [0]) {
        const d = turnDirs(dirs, turn);
        if (seen.has(d.join())) continue;
        seen.add(d.join());
        out.push(Object.freeze({ dirs: d, turn }));
    }
    return out;
}

/** C3: when a result applies. `each` is the default. */
export const RESULT_WHEN = Object.freeze(['each', 'last', 'every_nth']);
/** C4: how long a `modifies` lasts. */
export const MODIFIES_LASTS = Object.freeze(['loop', 'always']);
/** C4: the parts a `modifies` may change (closed list); `results.` and `requires.` take an entry id. */
export const MODIFIES_PARTS = Object.freeze(['time', 'limit', 'results.<id>', 'requires.<id>']);
/** The four forms of a result: exactly one of these fields, plus `when` (and `sign` with `resource`). */
export const RESULT_FORMS = Object.freeze(['stat', 'resource', 'boon', 'opens']);
/**
 * ⛓ PL-2 (a Z.2 addition, ⚖ planner 2026-11-16): the forms a BOON's `results` take — what holding it gives. Z.2's
 * boon had no field for "which stat or resource it boosts", which ActionNodes' design puts in what exists.
 */
export const BOON_RESULT_FORMS = Object.freeze(['stat', 'resource']);

const MANIFEST_FIELDS = Object.freeze(['schema_version', 'entries', 'provenance', '_comment']);

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fail = (message) => { throw new ContentPackError(`pack structure: ${message}`); };

/** `{ pack, kind, slug }` of a structure id, or null. */
export function parseStructureId(id) {
    const m = typeof id === 'string' ? STRUCTURE_ID_PATTERN.exec(id) : null;
    return m ? { pack: m[1], kind: m[2], slug: m[3] } : null;
}

/**
 * A modifies `part` → `{ part, id? }`, or null when it is not on the closed
 * list (`time`, `limit`, `results.<id>`, `requires.<id>`).
 */
export function parseModifiesPart(part) {
    if (part === 'time' || part === 'limit') return { part };
    const m = typeof part === 'string' ? /^(results|requires)\.(.+)$/.exec(part) : null;
    if (!m || !parseStructureId(m[2])) return null;
    return { part: m[1], id: m[2] };
}

/** One reference: a structure id whose kind is one of `kinds`; refused by name otherwise. Returns the id. */
function ref(at, field, value, kinds) {
    const p = parseStructureId(value);
    if (!p) fail(`${at}: ${field} ${JSON.stringify(value)} is not a structure id (<pack>:<kind>/<slug>)`);
    if (!kinds.includes(p.kind)) fail(`${at}: ${field} "${value}" is a ${p.kind}, not ${kinds.length > 1 ? 'one of ' : 'a '}${kinds.join(', ')}`);
    return value;
}

function onlyFields(at, obj, allowed, what) {
    if (!isObject(obj)) fail(`${at}: ${what} is not an object`);
    for (const f of Object.keys(obj)) if (!allowed.includes(f)) fail(`${at}: ${what} has unknown field "${f}" (${allowed.join(', ')})`);
}

/** Every id one entry names, as `[{ field, id, kinds }]` (for the stack's cross-check). */
function referencesOf(entry) {
    const out = [];
    const add = (field, id, kinds) => { if (id !== undefined && id !== '*') out.push({ field, id, kinds }); };
    add('owner', entry.owner, ['task', 'place']);
    for (const [i, m] of (entry.modifies ?? []).entries()) {
        add(`modifies[${i}].entry`, m.entry, ['task']);
        const p = parseModifiesPart(m.part);
        if (p?.id) add(`modifies[${i}].part`, p.id, STRUCTURE_KINDS);
    }
    add('place', entry.place, ['place']);
    add('time', entry.time, ['resource']);
    for (const [i, set] of (entry.requires ?? []).entries()) {
        for (const [j, member] of set.entries()) {
            add(`requires[${i}][${j}]`, member.stat ?? member.resource, member.stat ? ['stat'] : ['resource']);
        }
    }
    for (const [i, r] of (entry.results ?? []).entries()) {
        const form = RESULT_FORMS.find((f) => f in r);
        add(`results[${i}].${form}`, r[form], form === 'opens' ? ['place', 'task'] : [form]);
    }
    if (isObject(entry.limit)) add('limit.grows_with', entry.limit.grows_with, ['stat']);
    for (const [i, set] of (entry.after ?? []).entries()) for (const [j, id] of set.entries()) add(`after[${i}][${j}]`, id, ['task']);
    return out;
}

function checkModifies(at, list) {
    if (!Array.isArray(list) || !list.length) fail(`${at}: modifies must be a non-empty list`);
    for (const [i, m] of list.entries()) {
        const mAt = `${at}: modifies[${i}]`;
        onlyFields(mAt, m, ['entry', 'part', 'lasts'], 'the modifier');
        if (m.entry !== '*') ref(mAt, 'entry', m.entry, ['task']);
        if (!parseModifiesPart(m.part)) fail(`${mAt}: part ${JSON.stringify(m.part)} is not one of ${MODIFIES_PARTS.join(', ')}`);
        if (!MODIFIES_LASTS.includes(m.lasts)) fail(`${mAt}: lasts ${JSON.stringify(m.lasts)} is not one of ${MODIFIES_LASTS.join(', ')}`);
    }
}

function checkSets(at, field, list, checkMember) {
    if (!Array.isArray(list)) fail(`${at}: ${field} must be a list of sets (a list of lists)`);
    for (const [i, set] of list.entries()) {
        if (!Array.isArray(set) || !set.length) fail(`${at}: ${field}[${i}] is not a non-empty set (a list)`);
        for (const [j, member] of set.entries()) checkMember(`${at}: ${field}[${i}][${j}]`, member);
    }
}

/** A `results` list: each entry exactly one of `forms`, plus `sign` with `resource` and (when `withWhen`) `when`. */
function checkResults(at, results, forms, withWhen) {
    if (!Array.isArray(results)) fail(`${at}: results must be a list`);
    for (const [i, r] of results.entries()) {
        const rAt = `${at}: results[${i}]`;
        if (!isObject(r)) fail(`${rAt} is not an object`);
        const found = RESULT_FORMS.filter((f) => f in r);
        if (found.length !== 1 || !forms.includes(found[0])) {
            fail(`${rAt} needs exactly one of ${forms.join(', ')} (got ${found.length ? found.join(' + ') : 'none'})`);
        }
        const [form] = found;
        const when = withWhen ? ['when'] : [];
        onlyFields(rAt, r, form === 'resource' ? ['resource', 'sign', ...when] : [form, ...when], 'the result');
        ref(rAt, form, r[form], form === 'opens' ? ['place', 'task'] : [form]);
        if (form === 'resource' && r.sign !== '+' && r.sign !== '-') fail(`${rAt}: a resource result needs sign "+" or "-" (got ${JSON.stringify(r.sign)})`);
        if ('when' in r && !RESULT_WHEN.includes(r.when)) fail(`${rAt}: when ${JSON.stringify(r.when)} is not one of ${RESULT_WHEN.join(', ')}`);
    }
}

function checkTask(at, e) {
    if ('place' in e) ref(at, 'place', e.place, ['place']);
    if ('time' in e) ref(at, 'time', e.time, ['resource']);
    if ('requires' in e) {
        checkSets(at, 'requires', e.requires, (mAt, member) => {
            if (!isObject(member)) fail(`${mAt} is not { stat } or { resource, consume? }`);
            if ('stat' in member) {
                onlyFields(mAt, member, ['stat'], 'a stat requirement');
                ref(mAt, 'stat', member.stat, ['stat']);
            } else if ('resource' in member) {
                onlyFields(mAt, member, ['resource', 'consume'], 'a resource requirement');
                ref(mAt, 'resource', member.resource, ['resource']);
                if ('consume' in member && typeof member.consume !== 'boolean') fail(`${mAt}: consume must be true or false`);
            } else {
                fail(`${mAt} is not { stat } or { resource, consume? }`);
            }
        });
    }
    if ('results' in e) checkResults(at, e.results, RESULT_FORMS, true);
    if ('limit' in e) {
        if (e.limit !== true) {
            onlyFields(at, e.limit, ['grows_with'], 'limit (true, or { grows_with })');
            ref(at, 'limit.grows_with', e.limit.grows_with, ['stat']);
        }
    }
    if ('after' in e) checkSets(at, 'after', e.after, (mAt, id) => ref(mAt, 'the task', id, ['task']));
    if ('tags' in e && (!Array.isArray(e.tags) || !e.tags.every((t) => typeof t === 'string' && t.length > 0))) {
        fail(`${at}: tags must be a list of non-empty strings`);
    }
}

/** ⛓ PASS-1/PASS-2 — a terrain entry: `pass` on the closed list, and `needs` exactly when the pass is `needs`. */
function checkTerrain(at, e) {
    if (!TERRAIN_PASSES.includes(e.pass)) {
        fail(`${at}: pass ${JSON.stringify(e.pass)} is not one of ${TERRAIN_PASSES.join(', ')} (a terrain entry declares its passability)`);
    }
    if (e.pass === NEEDS_PASS) {
        if (typeof e.needs !== 'string' || !/^[a-z][a-z0-9_-]*$/.test(e.needs)) {
            fail(`${at}: pass "needs" needs \`needs\`, the bare id of a mechanic concept (got ${JSON.stringify(e.needs)}; `
                + 'never an AP item name or a namespaced key)');
        }
    } else if ('needs' in e) {
        fail(`${at}: needs ${JSON.stringify(e.needs)} is only for pass "needs" (this entry's pass is "${e.pass}")`);
    }
    if (e.pass === ONE_WAY_PASS) {
        const d = e.dirs;
        if (!Array.isArray(d) || !d.length || !d.every((x) => TERRAIN_DIRS.includes(x)) || new Set(d).size !== d.length) {
            fail(`${at}: pass "one-way" needs \`dirs\`, a non-empty list of distinct move directions from ${TERRAIN_DIRS.join(', ')} `
                + `(got ${JSON.stringify(d)})`);
        }
        if (d.length === TERRAIN_DIRS.length) fail(`${at}: dirs ${JSON.stringify(d)} lets every move in: that is pass "walkable", not "one-way"`);
        // ⛓ LEDGE-1 — `rotate`: a named value, and one that allows some set other than `dirs` itself.
        if ('rotate' in e) {
            if (!TERRAIN_ROTATES.includes(e.rotate)) {
                fail(`${at}: rotate ${JSON.stringify(e.rotate)} is not one of ${TERRAIN_ROTATES.join(', ')} (the turns of dirs the generator may place)`);
            }
            if (dirsTurnings(d, e.rotate).length < 2) {
                fail(`${at}: rotate "${e.rotate}" turns dirs ${JSON.stringify(TERRAIN_DIRS.filter((x) => d.includes(x)))} into itself: it allows nothing more; drop it`);
            }
        }
    } else if ('dirs' in e) {
        fail(`${at}: dirs ${JSON.stringify(e.dirs)} is only for pass "one-way" (this entry's pass is "${e.pass}")`);
    }
    if (e.pass !== ONE_WAY_PASS && 'rotate' in e) {
        fail(`${at}: rotate ${JSON.stringify(e.rotate)} is only for pass "one-way" (this entry's pass is "${e.pass}")`);
    }
    // ⛓ GEN-1 — `generate: true` opts the kind in to the generator (`mazeRoom/mazeTileKindsGen.js`); absent or false,
    //   only the editor places it.
    if ('generate' in e && typeof e.generate !== 'boolean') {
        fail(`${at}: generate must be true or false (got ${JSON.stringify(e.generate)}): it says whether the generator may place the kind`);
    }
}

/**
 * ⛓ HAZ-1 — a hazard entry: `shape` on `HAZARD_SHAPES`, `lengths` a non-empty list of distinct lengths that shape
 * takes, `generate` a boolean when present.
 */
function checkHazard(at, e) {
    if (!HAZARD_SHAPES.includes(e.shape)) {
        fail(`${at}: shape ${JSON.stringify(e.shape)} is not one of ${HAZARD_SHAPES.join(', ')} (how the hazard travels its cells)`);
    }
    const allowed = HAZARD_LENGTHS[e.shape];
    const l = e.lengths;
    if (!Array.isArray(l) || !l.length || new Set(l).size !== l.length || !l.every((n) => allowed.includes(n))) {
        fail(`${at}: lengths ${JSON.stringify(l)} must be a non-empty list of distinct lengths a ${e.shape} hazard takes `
            + `(${allowed.join(', ')})`);
    }
    if ('generate' in e && typeof e.generate !== 'boolean') {
        fail(`${at}: generate must be true or false (got ${JSON.stringify(e.generate)}): it says whether the generator may place the hazard`);
    }
}

/** Validate one pack's structure manifest; refuses by name. Returns it. */
export function parseStructureManifest(json, packId) {
    const where = `pack "${packId}" structure manifest`;
    if (!isObject(json) || json.schema_version !== 1) fail(`${where}: schema_version ${JSON.stringify(json?.schema_version)} (this reader reads 1)`);
    for (const field of Object.keys(json)) {
        if (!MANIFEST_FIELDS.includes(field)) fail(`${where}: unknown field "${field}" (${MANIFEST_FIELDS.join(', ')})`);
    }
    const entries = json.entries ?? {};
    if (!isObject(entries)) fail(`${where}: entries is not an object`);
    for (const [key, e] of Object.entries(entries)) {
        const at = `${where}: entry "${key}"`;
        const id = parseStructureId(key);
        if (!id) fail(`${at}: the key is not <pack>:<kind>/<slug> (kind one of ${STRUCTURE_KINDS.join(', ')})`);
        if (id.pack !== packId) fail(`${at}: the key's namespace "${id.pack}" is not its pack's id "${packId}" (ids are namespaced so packs added together cannot collide)`);
        if (!isObject(e)) fail(`${at}: the entry is not an object`);
        if (!STRUCTURE_KINDS.includes(e.kind)) fail(`${at}: kind ${JSON.stringify(e.kind)} is not one of ${STRUCTURE_KINDS.join(', ')}`);
        if (e.kind !== id.kind) fail(`${at}: kind "${e.kind}" does not match the key's kind "${id.kind}"`);
        const allowed = STRUCTURE_FIELDS[e.kind];
        for (const f of Object.keys(e)) if (!allowed.includes(f)) fail(`${at}: field "${f}" is not one a ${e.kind} takes (${allowed.join(', ')})`);
        if ('src' in e && (typeof e.src !== 'string' || !e.src)) fail(`${at}: src must be a provenance source id`);
        if (e.kind === 'stat') {
            if ('owner' in e) ref(at, 'owner', e.owner, ['task', 'place']);
            if ('max' in e && e.max !== true) fail(`${at}: max is true (a maximum exists; its value is in numbers) or absent`);
        }
        if ('modifies' in e) checkModifies(at, e.modifies);
        if (e.kind === 'task') checkTask(at, e);
        if (e.kind === 'boon' && 'results' in e) checkResults(at, e.results, BOON_RESULT_FORMS, false);
        if (e.kind === 'terrain') checkTerrain(at, e);
        if (e.kind === 'hazard') checkHazard(at, e);
    }
    return json;
}

const deepFreeze = (v) => {
    if (v && typeof v === 'object') {
        for (const x of Object.values(v)) deepFreeze(x);
        Object.freeze(v);
    }
    return v;
};

/**
 * ⛓ **THE STRUCTURE OF ONE OR MORE PACKS, ADDED TOGETHER** ("what exists" names
 * one or more packs, Z.5). Packs without a structure layer are skipped. Every
 * id an entry names must be an entry of the stack, of the right kind: refused
 * by name otherwise.
 */
export function createStructure(stack) {
    const entries = new Map();
    for (const loaded of stack) {
        const json = loaded.layers?.structure;
        if (!json) continue;
        parseStructureManifest(json, loaded.id);
        for (const [key, value] of Object.entries(json.entries ?? {})) {
            // Two packs cannot carry one key (its namespace is its pack's id): a stack naming a pack twice is the
            // loader's refusal, so this is a guard, by name.
            if (entries.has(key)) fail(`entry "${key}" is in packs "${entries.get(key).pack}" and "${loaded.id}"`);
            entries.set(key, deepFreeze({ key, pack: loaded.id, ...structuredClone(value) }));
        }
    }
    for (const entry of entries.values()) {
        for (const { field, id, kinds } of referencesOf(entry)) {
            const target = entries.get(id);
            if (!target) fail(`pack "${entry.pack}" entry "${entry.key}": ${field} names "${id}", which no pack in the stack holds`);
            if (!kinds.includes(target.kind)) fail(`pack "${entry.pack}" entry "${entry.key}": ${field} names the ${target.kind} "${id}" (wants ${kinds.join(' or ')})`);
        }
    }
    return Object.freeze({
        has: (key) => entries.has(key),
        keys: () => [...entries.keys()],
        get: (key) => entries.get(key) ?? null,
        ofKind(kind) {
            if (!STRUCTURE_KINDS.includes(kind)) fail(`ofKind(${JSON.stringify(kind)}): not one of ${STRUCTURE_KINDS.join(', ')}`);
            return [...entries.values()].filter((e) => e.kind === kind).map((e) => e.key);
        },
        /** The packs whose structure the stack holds, in stack order. */
        packs: () => [...new Set([...entries.values()].map((e) => e.pack))],
    });
}

/**
 * ⛓ PASS-1 — **A PACK CONCEPT'S DECLARED PASSABILITY**, read through the structure layer: the `pass` of the terrain
 * entry the concept presents, or `DEFAULT_TERRAIN_PASS` (`walkable`) when it presents none. A concept that presents a
 * terrain entry the stack's structure does not hold is refused by name (`assertPresentsStructure`'s sentence), so a
 * missing logic layer never reads as walkable. `structure` may be null when the stack carries no structure layer.
 */
export function terrainPassOf(concept, structure) {
    return terrainOf(concept, structure).pass;
}

/**
 * ⛓ PASS-2 — the declared terrain whole: `{ pass }`, plus `needs` (the mechanic concept id) when the pass is `needs`;
 * ⛓ PASS-3: plus `dirs` (canonical order, `TERRAIN_DIRS`) when it is `one-way`.
 */
export function terrainOf(concept, structure) {
    const id = concept?.presents;
    if (!presentsStructure(id) || parseStructureId(id)?.kind !== 'terrain') return { pass: DEFAULT_TERRAIN_PASS };
    const entry = structure?.get(id) ?? null;
    if (!entry) fail(`pack "${concept.pack}" concept "${concept.key}" presents "${id}", which no structure in the stack holds`);
    if (entry.pass === NEEDS_PASS) return { pass: entry.pass, needs: entry.needs };
    // ⛓ PASS-3 — `dirs` in the engine's order, so two spellings of one declaration compare equal.
    // ⛓ LEDGE-1 — and `rotate`, only when the entry writes it (absent: the kind's dirs are fixed, today's shape).
    if (entry.pass === ONE_WAY_PASS) {
        return { pass: entry.pass, dirs: TERRAIN_DIRS.filter((d) => entry.dirs.includes(d)), ...('rotate' in entry ? { rotate: entry.rotate } : {}) };
    }
    return { pass: entry.pass };
}

/**
 * ⛓ GEN-1 — **MAY THE GENERATOR PLACE THIS CONCEPT'S KIND?** True only when the concept presents a terrain entry the
 * stack's structure holds and that entry says `generate: true` (⚖ the maintainer 2026-11-22, Q3). A concept presenting no
 * terrain, or an entry the structure does not hold, is never placed by the generator (and never refused here: the
 * editor's own lookup reports an unreadable pass).
 */
export function terrainGenerates(concept, structure) {
    const id = concept?.presents;
    if (!presentsStructure(id) || parseStructureId(id)?.kind !== 'terrain') return false;
    return structure?.get(id)?.generate === true;
}

/**
 * ⛓ HAZ-1 — **THE HAZARD SHAPES THIS STRUCTURE LETS THE GENERATOR PLACE**: `[{shape, length}]`, one per length of
 * every hazard entry that says `generate: true`, in entry order (a pair two entries both offer counts twice: the mix
 * is a weighted pool). Empty when `structure` is null or holds none. The world names the packs (`exists`); this reads
 * whatever structure it is handed.
 */
export function generatedHazardShapes(structure) {
    if (!structure) return [];
    const out = [];
    for (const key of structure.ofKind('hazard')) {
        const e = structure.get(key);
        if (e.generate !== true) continue;
        for (const length of e.lengths) out.push(Object.freeze({ shape: e.shape, length }));
    }
    return out;
}

/**
 * ⛓ **EVERY NAMESPACED `presents` NAMES A REAL ENTRY** — the cross-check of the
 * words against what exists, where both are loaded (the resolver; PL-2). Bare
 * (mechanic) ids are `contentRoles.assertPresents`'s. Refused by name.
 */
export function assertPresentsStructure(packConcepts, structure) {
    for (const key of packConcepts.keys()) {
        const c = packConcepts.get(key);
        if (!presentsStructure(c.presents)) continue;
        if (!structure.has(c.presents)) fail(`pack "${c.pack}" concept "${key}" presents "${c.presents}", which no structure in the stack holds`);
    }
}
