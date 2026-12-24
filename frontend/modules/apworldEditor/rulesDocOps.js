/**
 * apworldEditor/rulesDocOps — **THE RULES DOCUMENT'S ATOMIC OPS** (EDITOR
 * INTEGRATION slice B-c; plan §3.1's APWorld row and §15.11's #4).
 *
 * ⛔ PURE, COPY-ON-WRITE, AND IT KNOWS NOTHING ABOUT A PANEL. Every op in
 * `RULES_OP_KINDS` takes a `rules.json` document and returns a NEW one sharing
 * every untouched sub-object, so `editCore.foldEdits` can walk a chain of them
 * and `undo` can re-fold a shorter list. Nothing here reads the DOM, the
 * session, the event bus or `stateManager`.
 *
 * ── ⛓ KEY ORDER IS CONTENT, AND THAT DECIDES HOW THINGS ARE COPIED ────
 *
 * `cloneFullRulesDoc`'s contract is that a procgen-generated world round-trips
 * its non-standard top-level keys (`procgen_metadata`, `loop_costs`,
 * `preset_sidecars`) untouched, and Apply publishes the document the exporter
 * reads. So `withKey(obj, k, v)` is `{...obj, [k]: v}` — an EXISTING key keeps
 * its position and a NEW one appends, which is exactly what `obj.k = v` did —
 * and a delete is a rest-destructure, which is what `delete obj.k` did. The
 * adapter's `equal` is `deepEqualKeyOrder`, so an op that only re-ordered keys
 * would be a real edit rather than a silently dropped one.
 *
 * ⚠ THE THREE RENAMES ARE THE EXCEPTION, and it is trap 861's, verbatim.
 * `renameRegionInRules` / `renameLocationInRules` / `renameItemInRules` walk
 * every rule tree and write THROUGH the document; re-spelling their walk as a
 * copy-on-write one would be a second implementation of `walkRuleTrees` whose
 * only job is to disagree with the first. So a rename op clones the document
 * with `JSON.parse(JSON.stringify(…))` — the only clone that keeps key order —
 * and runs the shipped cascade on the clone. The eight `rulesUtils.test.js`
 * rows keep the functions they already pin, untouched.
 *
 * ── ⛓⛓ WHERE THE REFUSAL SENTENCES COME FROM: `validateRules`, DERIVED ─
 *
 * `bounceLevelOps` quotes `validateLevel`'s sentences; the analogue here is
 * `validateRules`, and it is a REPORT rather than a throw — so a refusal
 * quotes the issue the validator ITSELF would raise about the document the op
 * would have produced, found by differencing the errors before and after.
 * ⛔ Nothing here re-spells one of those sentences: a copy would drift the day
 * the validator's wording moved, and the whole point of quoting is that a
 * person who has seen the message in the validation bar has seen it here.
 *
 * ⚠ The difference is only computed when a CHEAP STRUCTURAL PRE-CHECK says
 * there is a reference to break, so the common case costs no validation at all
 * and the fold does not walk the document twice per op.
 *
 * ── ⛓⛓ THE TWO CASCADES ARE `group`s, AND THE ATOMIC OP REFUSES ───────
 *
 * B-b's rule (§15.4): the atomic op REFUSES the state the cascade exists to
 * avoid, and a `…Ops(doc, id)` builder returns the FLAT list the caller wraps
 * in `group`, so one undo restores everything and a reader of `payload().edits`
 * can see what the delete took with it.
 *
 *   · `delete-region` refuses while a SURVIVING region's exit points at it;
 *     `deleteRegionOps` blanks those first (which is what the panel's own
 *     handler did, so the bytes are unmoved), then deletes.
 *   · `delete-item` refuses while a pool count or a starting-items entry names
 *     it — both are validator ERRORS on their own — and `deleteItemOps` clears
 *     those first, then deletes.
 *
 * ⛔ THE RENAMES ARE *NOT* GROUPS, and that is a measurement rather than a
 * preference — see `rulesDocOps.test.js`'s FOLD row, which builds the group of
 * atomic ops by hand and asserts it produces the same bytes as the one op. It
 * does; the one op is four lines against twenty-plus, its member list does not
 * have to be recomputed from the document at build time, and `apply-analysis`
 * (§13.4) is the precedent for a cascade whose rules already exist as a
 * function.
 *
 * ── ⚠ A NO-OP IS NOT THIS MODULE'S BUSINESS ───────────────────────────
 *
 * Setting a field to the value it already holds is APPLIED-FALSE by the
 * SESSION through `equal`, never refused here. A refusal for a field the
 * person re-typed unchanged would be a readout announcing something that did
 * not happen.
 */

import { DEFAULT_PLAYER_ID } from '../shared/playerIdUtils.js';
import { makeExit, makeTrueRule } from '../shared/rulesJsonBuilder.js';
import { TILE_PACKS_KEY, tilePacksToRecord } from '../procgenPipeline/worldContent.js';
import { LOSS_PLACES, libraryEntryLossSentence } from '../procgenPipeline/libraryEntryLoss.js';
import { entranceRandomizationProblems } from '../procgenCore/entranceRandomizationCheck.js';
import {
    hasUnmergeableCounts,
    renameItemInGoal,
    renameItemInRules,
    renameLocationInRules,
    renameRegionInRules,
    validateRules,
} from './rulesUtils.js';
// ⛓ PRESET SIDECARS M2 — the map moves' layout arithmetic. It is the one import
//   here that reaches the pipeline ENGINE and the substrate REGISTRY (both
//   behind `regionLayout.js`); every refusal sentence stays in this file.
// ⛓ APWORLD SUBSTRATE CHANGE R0 — one region's payload rebuilt by a substrate's
//   realiser, through the same kind of door (`regionRegenerate.js`).
import {
    REGION_SOURCE_KINDS, libraryEntryLossOf, libraryEntryPrecheck, regenerateRegionEntry, regenerateTargetFacts, startingItemsOf,
} from './regionRegenerate.js';
// ⛓ APWORLD SUBSTRATE CHANGE R5b — a region's CONTENT replaced by a zone
//   (`regionContent.js`: the cascade's mechanics and its sentences).
import {
    REPLACE_REGION_CONTENT_OP, ZONE_PAGE_NEVER_EXTRACTS, applyZoneContent, describeZoneReplacement,
    replaceRegionContentFromZone,
} from './regionContent.js';
// ⛓ APWORLD SUBSTRATE CHANGE R7 — a bare slot laid out and realised in place
//   (`slotInitialise.js`: the engine's four top-down stages; the sentences stay here).
import {
    BACK_EXITS, INITIALISE_BLOCKERS, INITIALISE_OP, INITIALISE_SIZE_KEYS, INITIALISE_STAGES, INITIALISE_XP_EFFECTS,
    SPHERE_LOG_SOURCE,
    initialiseFacts, initialiseOpFor, initialiseSlot, initialiseSphereLog,
} from './slotInitialise.js';
import { roomRulesClause, roomRulesRefusal, withRoomRules } from './roomRules.js';
import {
    SIDE_WORDS, exitSideVerdicts, exitSidesOfSubstrate, layoutChange, occupantAt, pairLinkFlips,
    rewriteExitFlags, rewriteExits, sideSharingOfSubstrate, slotLayout,
} from './regionLayout.js';

/** ⛓ THE VOCABULARY, as data. */
export const RULES_OP_KINDS = Object.freeze([
    'add-region',
    'delete-region',
    'rename-region',
    'add-exit',
    'delete-exit',
    'set-exit-field',
    'add-location',
    'delete-location',
    'rename-location',
    'add-item',
    'delete-item',
    'rename-item',
    'set-item-field',
    'set-starting-count',
    'add-item-group',
    'rename-item-group',
    'delete-item-group',
    'set-progression-mapping',
    'set-canonical-placement',
    'set-meta',
    'set-start-region',
    'set-completion-condition',
    'set-rule-tree',
    'replace-region-sidecar',
    'set-region-sidecar',
    'regenerate-region-sidecar',
    'replace-region-content',
    'initialise-procgen-layout',
    'move-region',
    'swap-regions',
    'move-exit-side',
    'swap-exit-sides',
    'set-key',
    'replace-document',
    'clear',
]);

/**
 * ⛓⛓ **WHERE A `set-key` WRITES**, as a table rather than a boolean, so the op
 * that RECORDS a Document-tab edit says out loud which of the two shapes it
 * meant. ⛔ Presence of `player` could not carry this: every op in this module
 * carries `player`, and the panel stamps it on all of them, so "a player is
 * named" would silently nest EVERY key under a slot the moment the Document tab
 * grew a selector — which is exactly the tab that op exists for.
 */
export const SET_KEY_SCOPES = Object.freeze({
    document: Object.freeze({ path: (key) => [key] }),
    player: Object.freeze({ path: (key, p) => [key, p] }),
});

/**
 * ⛓⛓⛓ **ONE TABLE THE OP AND THE ROW BOTH READ** — trap 823's cure. An op
 * that ENUMERATES its fields drops a new one silently, so the enumeration is
 * exported and `rulesDocOps.test.js` scans `apworldEditorUI.js`'s own
 * `set-item-field` call sites and asserts the two sets are EQUAL in both
 * directions: a field the panel writes that the table does not hold is a
 * refusal nobody predicted, and a field the table holds that no row writes is
 * a vocabulary entry with no caller.
 *
 * `where` is which container the field lives in — `item` is `items[p][name]`,
 * `pool` is `itempool_counts[p][name]`. ⚠ The STARTING count is not here: it
 * is a count of entries in a LIST, not a field, and it has its own op.
 */
export const ITEM_FIELDS = Object.freeze({
    id: Object.freeze({ where: 'item' }),
    classification: Object.freeze({ where: 'item' }),
    max_count: Object.freeze({ where: 'item' }),
    groups: Object.freeze({ where: 'item' }),
    event: Object.freeze({ where: 'item' }),
    pool_count: Object.freeze({ where: 'pool' }),
});

/** ⛓ The two fields an exit row writes directly. ⚠ `access_rule` is NOT one —
 *  it is a TREE and `set-rule-tree` carries it. */
export const EXIT_FIELDS = Object.freeze(['name', 'connected_region']);

/**
 * ⛓⛓ **THE META FIELDS AND WHERE EACH ONE LIVES**, as a table of PATHS, so the
 * op does not hold eight branches and the panel's eight rows name a key rather
 * than spelling a path. `path(player)` because three of them are per-slot.
 *
 * ⚠ `undefined` DELETES the key rather than storing it. `doc.schema_version =
 * undefined` — what the panel's closure did on an unparseable number — leaves a
 * key `JSON.stringify` then DROPS, so the published bytes were already those of
 * a delete; the op does what the bytes did.
 */
export const META_FIELDS = Object.freeze({
    game_name: Object.freeze({ path: () => ['game_name'] }),
    game_directory: Object.freeze({ path: () => ['game_directory'] }),
    world_class_name: Object.freeze({ path: (p) => ['world', p, 'world_class_name'] }),
    archipelago_version: Object.freeze({ path: () => ['archipelago_version'] }),
    schema_version: Object.freeze({ path: () => ['schema_version'] }),
    generation_seed: Object.freeze({ path: () => ['generation_seed'] }),
    seed_name: Object.freeze({ path: () => ['seed_name'] }),
    player_name: Object.freeze({ path: (p) => ['player_names', p] }),
});

/** ⛓ The two places an access-rule tree hangs off a region. */
export const RULE_TREE_KINDS = Object.freeze(['exit', 'location']);

const refuse = (error) => ({ ok: false, error });

const ok = (doc, description, value, op) => ({
    ok: true, doc, description,
    ...(value === undefined ? {} : { value }),
    ...(op === undefined ? {} : { op }),
});

/* ── copy-on-write primitives ─────────────────────────────────────────── */

/** ⛓ `obj.k = v` — an existing key keeps its POSITION, a new one appends. */
const withKey = (obj, k, v) => ({ ...(obj ?? {}), [k]: v });

/** ⛓ `delete obj.k`, as a rest-destructure. */
const withoutKey = (obj, k) => {
    const { [k]: _dropped, ...rest } = obj ?? {};
    return rest;
};

/**
 * ⛓ Write (or, with `undefined`, DELETE) a leaf at `path`, rebuilding only the
 * spine and sharing everything else.
 */
function setPath(obj, path, value) {
    const [head, ...rest] = path;
    if (rest.length === 0) {
        return value === undefined ? withoutKey(obj, head) : withKey(obj, head, value);
    }
    return withKey(obj, head, setPath((obj ?? {})[head], rest, value));
}

/** ⛓ The slot maps, READ-ONLY: an accessor that lazily CREATED its container
 *  would write through the session's folded record. */
const regionsOf = (doc, p) => doc?.regions?.[p] ?? {};
const itemsOf = (doc, p) => doc?.items?.[p] ?? {};
const poolOf = (doc, p) => doc?.itempool_counts?.[p] ?? {};
const startingOf = (doc, p) => (Array.isArray(doc?.starting_items?.[p])
    ? doc.starting_items[p] : []);

const withRegions = (doc, p, next) => setPath(doc, ['regions', p], next);
const withItems = (doc, p, next) => setPath(doc, ['items', p], next);
const withPool = (doc, p, next) => setPath(doc, ['itempool_counts', p], next);
const withStarting = (doc, p, next) => setPath(doc, ['starting_items', p], next);

/** ⛓ Replace ONE region, keeping the map's key order. */
const withRegion = (doc, p, name, region) => withRegions(doc, p,
    withKey(regionsOf(doc, p), name, region));

const playerOf = (op) => op?.player ?? DEFAULT_PLAYER_ID;

/**
 * ⛓⛓⛓ **A PAYLOAD AN OP CARRIES IS COPIED INTO THE RECORD, NEVER ALIASED.**
 *
 * ⛔ FOUND BY THE FIRST BROWSER RUN, and it is the sharpest defect this slice
 * had. Three ops carry arbitrary JSON a CALLER built — `set-rule-tree`'s tree,
 * `set-completion-condition`'s condition, `set-item-field`'s value. Storing the
 * reference makes the record and the caller's object THE SAME OBJECT, and the
 * APWorld panel's rule editor is a caller that keeps editing its copy in place:
 * the next keystroke wrote THROUGH the record, `equal(record, next)` then saw
 * two identical documents, and the session reported a NO-OP for an edit that
 * had already happened invisibly. Undo could not see it either.
 *
 * ⚠ It also breaks the fold's own law transitively — `apply` does not mutate
 * the record it is handed, but an op list re-folded after a caller touched its
 * own payload would reconstruct a DIFFERENT document.
 *
 * ⇒ Everything a caller hands in is structurally cloned on the way in. JSON is
 * the clone that keeps key order (trap 861), which is what this document's
 * `equal` reads.
 *
 * ⛓⛓ **THERE IS EXACTLY ONE CLONE SITE, AND THAT IS A MEASUREMENT.** The first
 * fix cloned in TWO places — the op on the way in AND each payload on the way
 * into the record — and the mutant that removed the second came back **GREEN**
 * across the whole browser gate and the node rows. It had to: `applyRulesDocOp`
 * copies the op BEFORE dispatch, so by the time a handler reads `op.tree` it is
 * already reading this module's own object and a second clone is a second copy
 * of a copy. The guard that cannot be shown to do anything is the guard that
 * goes (traps 824/825); what is left is one clone at the door, which every
 * handler is downstream of.
 */
const carried = (value) => (value === null || typeof value !== 'object'
    ? value
    : JSON.parse(JSON.stringify(value)));

/**
 * ⛓ FIRST FREE `${stem}` / `${stem} N` — the panel's own naming rule, and it is
 * a FUNCTION OF THE RECORD, so an `add-…` op that omits its name gets the same
 * name on every fold of the same list from the same base. That is what lets the
 * panel record `{op:'add-region'}` with no name and still have undo reproduce
 * the document byte for byte (`bounceLevelOps.nextId`'s rule).
 */
export function nextName(stem, taken) {
    const used = new Set(taken);
    if (!used.has(stem)) return stem;
    let i = 2;
    while (used.has(`${stem} ${i}`)) i += 1;
    return `${stem} ${i}`;
}

/* ── the validator, quoted rather than re-spelled ─────────────────────── */

/**
 * ⛓⛓⛓ **THE ERROR `next` WOULD INTRODUCE, IN `validateRules`' OWN WORDS.**
 *
 * ⛔ Differenced against the errors the document ALREADY has, so an op is never
 * refused for a dangling reference somebody else left behind. Returns `null`
 * when the op breaks nothing new.
 */
function newValidationError(doc, next, player) {
    const before = new Set(validateRules(doc, player)
        .filter((i) => i.severity === 'error').map((i) => i.message));
    for (const issue of validateRules(next, player)) {
        if (issue.severity === 'error' && !before.has(issue.message)) return issue.message;
    }
    return null;
}

/** ⛓ The cascade refusal's shape, shared by the two deletes that have one. */
const refuseCascade = (message, opName, builder) => refuse(`${message} ⛔ The cascade is a `
    + `GROUP: \`${builder}\` builds it — the clearing ops FIRST, THEN the `
    + `\`${opName}\`, so every intermediate document is one the validator accepts and one `
    + 'undo restores what the delete took with it.');


/* ── ⛓⛓ ER E4b — THE ENTRANCE-RANDOMIZATION REFERENCES FOLLOW AN EXIT'S NAME ──────────────────────
 * `er.reverse` and the block's `placements[].exit/target` name an exit BY NAME (E2: UNIQUE). An exit
 * rename rewrites every reference to the old name, and a delete drops them — the placement rows naming
 * the gone exit and the `reverse` that named it. A delete whose result the E2 validator refuses (a coupled
 * shuffled exit left without its reverse, a placement's mirror gone) is REFUSED by name instead: the shuffle
 * is a layout, and half a pair is not one. Only a name exactly ONE exit of the player carries is cascaded —
 * a shared name is two exits, and a reference to it was already ambiguous (the validator names it).
 */
const erBlockOf = (doc, p) => doc?.entrance_randomization?.[p] ?? null;
const exitNameCount = (doc, p, name) => Object.values(regionsOf(doc, p))
    .reduce((n, r) => n + (r?.exits ?? []).filter((e) => e?.name === name).length, 0);
/** Does anything in the player's ER data name `name`? */
function erNames(doc, p, name) {
    const block = erBlockOf(doc, p);
    if (block && (block.placements ?? []).some((r) => r?.exit === name || r?.target === name)) return true;
    return Object.values(regionsOf(doc, p)).some((r) => (r?.exits ?? []).some((e) => e?.er?.reverse === name));
}
/** In place on a deep clone: every ER reference to `from` → `to` (`to` null: dropped). */
function rewriteErReferences(next, p, from, to) {
    for (const r of Object.values(next.regions[p])) {
        for (const e of r.exits ?? []) {
            if (e?.er?.reverse !== from) continue;
            if (to === null) delete e.er.reverse; else e.er.reverse = to;
        }
    }
    const block = erBlockOf(next, p);
    if (!block || !Array.isArray(block.placements)) return;
    block.placements = to === null
        ? block.placements.filter((r) => r?.exit !== from && r?.target !== from)
        : block.placements.map((r) => ({ ...r, ...(r?.exit === from ? { exit: to } : {}), ...(r?.target === from ? { target: to } : {}) }));
}
/** The ER problems `next` has that `doc` did not (empty: the edit kept the shuffle whole). */
function newErProblems(doc, next, p) {
    const before = new Set(entranceRandomizationProblems(doc, p));
    return entranceRandomizationProblems(next, p).filter((m) => !before.has(m));
}
/**
 * A delete of the exits named `names` (each of `p`'s): `next` with their ER references dropped, or a refusal
 * naming what the shuffle loses. `next` is the op's own result; it is deep-cloned only when a reference exists.
 */
function cascadeErDelete(doc, next, p, names, what) {
    const referenced = names.filter((n) => exitNameCount(doc, p, n) === 1 && erNames(doc, p, n));
    if (referenced.length === 0) return { next };
    const out = JSON.parse(JSON.stringify(next));
    for (const n of referenced) rewriteErReferences(out, p, n, null);
    const broken = newErProblems(doc, out, p);
    if (broken.length) {
        return {
            error: `apworld: deleting ${what} breaks the slot's entrance randomization — ${broken.join('; ')}. `
                + `⛔ Un-shuffle its pair first (\`er.shuffle: false\` on both exits, their placement rows removed), or clear the block.`,
        };
    }
    return { next: out };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ ONE ATOMIC OP → `{ok, doc, description, value?}` / `{ok:false, error}`
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛔ The shape is `atlasOps.applyAtlasOp`'s and `bounceLevelOps.applyBounceOp`'s,
 * deliberately: the adapter maps `error` → `description` and `doc` → `record` in
 * three lines, exactly as the other two do. Three substrates, one adapter shape.
 */
export function applyRulesDocOp(doc, op) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
        return refuse(`apworld: a rules document is an object, got ${JSON.stringify(doc)}.`);
    }
    /**
     * ⛓⛓⛓ **THE OP IS COPIED BEFORE IT IS READ, AND THE COPY IS WHAT GETS
     * RECORDED.** ⛔ Cloning only on the way into the RECORD is not enough: the
     * EDIT LIST is the identity, `editCore` records `res.op ?? op`, and an op
     * whose payload the caller can still mutate makes the list reconstruct a
     * document nobody edited on the next fold — which is exactly what the first
     * browser run measured (the undo came back with the LATER value in it).
     * From here on the caller's object and the record share nothing.
     */
    const resolved = carried(op);
    const res = withTilePacks(doc, dispatchRulesDocOp(doc, resolved), resolved);
    return res.ok ? { ...res, op: res.op ?? resolved } : res;
}

/** The ops that put a whole document or a whole key down as it was handed in: nothing beside it is worked out. */
const VERBATIM_OPS = new Set(['set-key', 'replace-document', 'clear']);

/**
 * The packs whose pictures the slot's rooms need (`worldContent.TILE_PACKS_KEY`), worked out again when an op changed one of
 * them, so UNDO, a shorter fold, takes it back. A slot without a `procgen_metadata` block gets none: that block is
 * what says the slot was generated. The list is for pictures only, so it never stops an edit: where it can't be worked
 * out (something else in the slot is malformed, or a substrate isn't registered) it stays as it was.
 */
function withTilePacks(before, res, op) {
    if (!res.ok || VERBATIM_OPS.has(op.op)) return res;
    let { doc } = res;
    for (const [p, sidecars] of Object.entries(doc.preset_sidecars ?? {})) {
        const meta = doc.procgen_metadata?.[p];
        if (!meta || sidecars === before.preset_sidecars?.[p]) continue;
        let packs = null;
        try {
            packs = tilePacksToRecord(sidecars, meta);
        } catch (err) {
            console.warn(`apworld: player ${p}'s \`${TILE_PACKS_KEY}\` list could not be worked out and stays as it was: ${err.message}`);
        }
        if (packs === null || JSON.stringify(packs) === JSON.stringify(meta[TILE_PACKS_KEY] ?? [])) continue;
        const { [TILE_PACKS_KEY]: _was, ...rest } = meta;
        doc = setPath(doc, ['procgen_metadata', p], packs.length > 0 ? { ...rest, [TILE_PACKS_KEY]: packs } : rest);
    }
    return { ...res, doc };
}

/** ⛓ The dispatch, over an op this module already owns a private copy of. */
function dispatchRulesDocOp(doc, op) {
    switch (op?.op) {
        case 'add-region': return opAddRegion(doc, op);
        case 'delete-region': return opDeleteRegion(doc, op);
        case 'rename-region': return opRenameRegion(doc, op);
        case 'add-exit': return opAddExit(doc, op);
        case 'delete-exit': return opDeleteExit(doc, op);
        case 'set-exit-field': return opSetExitField(doc, op);
        case 'add-location': return opAddLocation(doc, op);
        case 'delete-location': return opDeleteLocation(doc, op);
        case 'rename-location': return opRenameLocation(doc, op);
        case 'add-item': return opAddItem(doc, op);
        case 'delete-item': return opDeleteItem(doc, op);
        case 'rename-item': return opRenameItem(doc, op);
        case 'set-item-field': return opSetItemField(doc, op);
        case 'set-starting-count': return opSetStartingCount(doc, op);
        case 'add-item-group': return opAddItemGroup(doc, op);
        case 'rename-item-group': return opRenameItemGroup(doc, op);
        case 'delete-item-group': return opDeleteItemGroup(doc, op);
        case 'set-progression-mapping': return opSetProgressionMapping(doc, op);
        case 'set-canonical-placement': return opSetCanonicalPlacement(doc, op);
        case 'set-meta': return opSetMeta(doc, op);
        case 'set-start-region': return opSetStartRegion(doc, op);
        case 'set-completion-condition': return opSetCompletionCondition(doc, op);
        case 'set-rule-tree': return opSetRuleTree(doc, op);
        case 'replace-region-sidecar': return opReplaceRegionSidecar(doc, op);
        case 'set-region-sidecar': return opSetRegionSidecar(doc, op);
        case 'regenerate-region-sidecar': return opRegenerateRegionSidecar(doc, op);
        case 'replace-region-content': return opReplaceRegionContent(doc, op);
        case 'initialise-procgen-layout': return opInitialiseProcgenLayout(doc, op);
        case 'move-region': return opMoveRegion(doc, op);
        case 'swap-regions': return opSwapRegions(doc, op);
        case 'move-exit-side': return opMoveExitSide(doc, op);
        case 'swap-exit-sides': return opSwapExitSides(doc, op);
        case 'set-key': return opSetKey(doc, op);
        case 'replace-document': return opReplaceDocument(doc, op);
        case 'clear': return opClear(doc, op);
        default:
            return refuse(`apworld: unknown op ${JSON.stringify(op?.op)} — the vocabulary is `
                + `[${RULES_OP_KINDS.join(', ')}].`);
    }
}

/* ── regions ─────────────────────────────────────────────────────────── */

/** ⛓ `{name?}` — `value` is the region. */
function opAddRegion(doc, op) {
    const p = playerOf(op);
    const regions = regionsOf(doc, p);
    const name = op.name ?? nextName('New Region', Object.keys(regions));
    if (typeof name !== 'string' || !name.trim()) {
        return refuse(`apworld: a region name is a non-empty string, got ${JSON.stringify(op.name)}.`);
    }
    if (name in regions) {
        return refuse(`A region named "${name}" already exists.`);
    }
    const region = { name, exits: [], locations: [] };
    // ⛓ THE RESOLVED OP SPENDS THE DRAWN NAME — `editCore`'s contract for
    //   `apply`'s returned op. The derivation is a function of the record, so
    //   the fold would reach the same name anyway; recording it means a reader
    //   of `payload().edits` sees what was created rather than a rule for it.
    return ok(withRegion(doc, p, name, region), `+ region ${name}`, region, { ...op, name });
}

/** Every SURVIVING region's exits that point at `name`, as `{region, index}`. */
export function exitsPointingAt(doc, player, name) {
    const out = [];
    for (const [rn, region] of Object.entries(regionsOf(doc, player))) {
        if (rn === name) continue;                       // it goes with the region
        (region?.exits ?? []).forEach((ex, index) => {
            if (ex?.connected_region === name) out.push({ region: rn, index });
        });
    }
    return out;
}

/**
 * ⛓⛓ THE CASCADE, AS A FLAT OP LIST — one `set-exit-field` blanking each
 * surviving dangling destination, then the delete.
 *
 * ⛔ THE ORDER IS LOAD-BEARING: every intermediate document inside the group is
 * one the validator accepts, and reversed the delete would refuse on its own
 * danglers. ⚠ It is a plain ARRAY, not a `group`: the caller wraps it, because
 * `editCore.group` is the core's and this module imports nothing from it.
 *
 * ⚠ `''` rather than a removal is the PANEL'S OWN CHOICE, kept: an exit whose
 * destination was blanked is a WARNING the person notices, where a silently
 * deleted exit is a change nobody sees.
 */
export function deleteRegionOps(doc, name, player = DEFAULT_PLAYER_ID) {
    return [
        ...exitsPointingAt(doc, player, name).map(({ region, index }) => ({
            op: 'set-exit-field', region, index, field: 'connected_region', value: '', player,
        })),
        { op: 'delete-region', name, player },
    ];
}

/** ⛓ `{name}` — REFUSES while a surviving exit still points at it. */
function opDeleteRegion(doc, op) {
    const p = playerOf(op);
    const regions = regionsOf(doc, p);
    if (!(op.name in regions)) {
        return refuse(`apworld: no region "${op.name}" to delete — the document holds `
            + `[${Object.keys(regions).join(', ')}].`);
    }
    let next = withRegions(doc, p, withoutKey(regions, op.name));
    if (exitsPointingAt(doc, p, op.name).length) {
        const message = newValidationError(doc, next, p);
        if (message) return refuseCascade(message, 'delete-region', 'deleteRegionOps(doc, name)');
    }
    // ⛓ ER E4b: its exits' ER references go with them (or the delete is refused by name).
    const er = cascadeErDelete(doc, next, p, (regions[op.name]?.exits ?? []).map((e) => e?.name), `region "${op.name}"`);
    if (er.error) return refuse(er.error);
    next = er.next;
    return ok(next, `− region ${op.name}`);
}

/**
 * ⛓⛓⛓ `{from, to}` — **ONE OP CARRYING THE FOUR-SITE CASCADE**, the
 * `apply-analysis` precedent (§13.4) and the FOLD measured in the test file.
 *
 * The four sites: the ordered key AND the region's own `name`; every exit
 * `connected_region`; every `CanReachRegion.region_name` in every rule tree;
 * every `start_regions[p].default` entry.
 *
 * ⛔ It clones through `JSON.parse(JSON.stringify(…))` because
 * `renameRegionInRules` writes THROUGH the document, and a structural clone is
 * the only one that keeps key order (trap 861).
 */
function opRenameRegion(doc, op) {
    const p = playerOf(op);
    const regions = regionsOf(doc, p);
    const to = typeof op.to === 'string' ? op.to.trim() : '';
    if (!(op.from in regions)) {
        return refuse(`apworld: no region "${op.from}" to rename — the document holds `
            + `[${Object.keys(regions).join(', ')}].`);
    }
    if (!to) return refuse('apworld: a region name is a non-empty string.');
    if (to !== op.from && to in regions) {
        return refuse(`A region named "${to}" already exists.`);
    }
    const next = JSON.parse(JSON.stringify(doc));
    // (1) the ordered key rebuild, and the region's own `name`.
    const ordered = {};
    for (const [k, v] of Object.entries(next.regions[p])) {
        if (k === op.from) { v.name = to; ordered[to] = v; } else { ordered[k] = v; }
    }
    next.regions[p] = ordered;
    // (2) exit destinations.
    for (const r of Object.values(ordered)) {
        for (const ex of r.exits ?? []) if (ex.connected_region === op.from) ex.connected_region = to;
    }
    // (3) CanReachRegion references in every rule tree.
    renameRegionInRules(next, p, op.from, to);
    // (4) start_regions.default entries.
    const sr = next.start_regions?.[p];
    if (sr && Array.isArray(sr.default)) sr.default = sr.default.map((n) => (n === op.from ? to : n));
    return ok(next, `rename region ${op.from} → ${to}`);
}

/* ── exits ───────────────────────────────────────────────────────────── */

const regionOr = (doc, p, name) => {
    const regions = regionsOf(doc, p);
    return (name in regions)
        ? { region: regions[name] }
        : {
            error: `apworld: no region "${name}" — the document holds `
                + `[${Object.keys(regions).join(', ')}].`,
        };
};

/** ⛓ `{region, name?}` — `value` is the exit. */
function opAddExit(doc, op) {
    const p = playerOf(op);
    const { region, error } = regionOr(doc, p, op.region);
    if (error) return refuse(error);
    const exits = region.exits ?? [];
    const name = op.name ?? nextName(`${op.region} → ?`, exits.map((e) => e?.name));
    if (exits.some((e) => e?.name === name)) {
        return refuse(`An exit named "${name}" already exists in "${op.region}".`);
    }
    const exit = makeExit(name, '');
    return ok(
        withRegion(doc, p, op.region, withKey(region, 'exits', [...exits, exit])),
        `+ exit ${name} in ${op.region}`,
        exit,
        { ...op, name },
    );
}

const indexedOr = (list, index, what, where) => (
    Number.isInteger(index) && index >= 0 && index < list.length
        ? null
        : `apworld: no ${what} #${index} in "${where}" — it holds ${list.length}.`);

/** ⛓ `{region, index}`. */
function opDeleteExit(doc, op) {
    const p = playerOf(op);
    const { region, error } = regionOr(doc, p, op.region);
    if (error) return refuse(error);
    const exits = region.exits ?? [];
    const bad = indexedOr(exits, op.index, 'exit', op.region);
    if (bad) return refuse(bad);
    const gone = exits[op.index];
    // ⛓ ER E4b: the exit's ER references go with it (or the delete is refused by name).
    const er = cascadeErDelete(doc, withRegion(doc, p, op.region,
        withKey(region, 'exits', exits.filter((_, i) => i !== op.index))), p, [gone?.name], `exit "${gone?.name}"`);
    if (er.error) return refuse(er.error);
    return ok(er.next, `− exit ${gone?.name ?? op.index} in ${op.region}`);
}

/** ⛓ `{region, index, field, value}` — `EXIT_FIELDS` only. */
function opSetExitField(doc, op) {
    const p = playerOf(op);
    const { region, error } = regionOr(doc, p, op.region);
    if (error) return refuse(error);
    const exits = region.exits ?? [];
    const bad = indexedOr(exits, op.index, 'exit', op.region);
    if (bad) return refuse(bad);
    if (!EXIT_FIELDS.includes(op.field)) {
        return refuse(`apworld: an exit row writes [${EXIT_FIELDS.join(', ')}], not `
            + `${JSON.stringify(op.field)}. ⛔ \`access_rule\` is a TREE and \`set-rule-tree\` `
            + 'carries it.');
    }
    const next = exits.map((e, i) => (i === op.index
        ? (op.value === undefined ? withoutKey(e, op.field) : withKey(e, op.field, op.value))
        : e));
    let out = withRegion(doc, p, op.region, withKey(region, 'exits', next));
    // ⛓ ER E4b: a RENAME rewrites every ER reference to the old name (`er.reverse`, `placements[].exit/target`).
    const old = exits[op.index]?.name;
    if (op.field === 'name' && typeof op.value === 'string' && op.value !== old
        && exitNameCount(doc, p, old) === 1 && erNames(doc, p, old)) {
        out = JSON.parse(JSON.stringify(out));
        rewriteErReferences(out, p, old, op.value);
    }
    return ok(
        out,
        `exit #${op.index} in ${op.region}: ${op.field} = ${JSON.stringify(op.value)}`,
    );
}

/* ── locations ───────────────────────────────────────────────────────── */

/** ⛓ `{region, name?}` — `value` is the location. */
function opAddLocation(doc, op) {
    const p = playerOf(op);
    const { region, error } = regionOr(doc, p, op.region);
    if (error) return refuse(error);
    const locations = region.locations ?? [];
    const name = op.name ?? nextName('New Location', locations.map((l) => l?.name));
    if (locations.some((l) => l?.name === name)) {
        return refuse(`A location named "${name}" already exists in this region.`);
    }
    const location = { name, id: null, access_rule: makeTrueRule() };
    return ok(
        withRegion(doc, p, op.region, withKey(region, 'locations', [...locations, location])),
        `+ location ${name} in ${op.region}`,
        location,
        { ...op, name },
    );
}

/** ⛓ `{region, index}`. */
function opDeleteLocation(doc, op) {
    const p = playerOf(op);
    const { region, error } = regionOr(doc, p, op.region);
    if (error) return refuse(error);
    const locations = region.locations ?? [];
    const bad = indexedOr(locations, op.index, 'location', op.region);
    if (bad) return refuse(bad);
    const gone = locations[op.index];
    return ok(
        withRegion(doc, p, op.region,
            withKey(region, 'locations', locations.filter((_, i) => i !== op.index))),
        `− location ${gone?.name ?? op.index} in ${op.region}`,
    );
}

/**
 * ⛓ `{region, index, to}` — ONE op carrying the `CanReachLocation` cascade.
 * The clone is trap 861's, as in `rename-region`.
 */
function opRenameLocation(doc, op) {
    const p = playerOf(op);
    const { region, error } = regionOr(doc, p, op.region);
    if (error) return refuse(error);
    const locations = region.locations ?? [];
    const bad = indexedOr(locations, op.index, 'location', op.region);
    if (bad) return refuse(bad);
    const to = typeof op.to === 'string' ? op.to.trim() : '';
    if (!to) return refuse('apworld: a location name is a non-empty string.');
    const from = locations[op.index]?.name;
    if (locations.some((l, i) => i !== op.index && l?.name === to)) {
        return refuse(`A location named "${to}" already exists in this region.`);
    }
    const next = JSON.parse(JSON.stringify(doc));
    next.regions[p][op.region].locations[op.index].name = to;
    renameLocationInRules(next, p, from, to);
    return ok(next, `rename location ${from} → ${to}`);
}

/* ── items ───────────────────────────────────────────────────────────── */

/**
 * ⛓ `{name?}` — `value` is the item. ⚠ IT ALSO WRITES THE POOL COUNT OF 1,
 * as the panel's handler did, and that is ONE op rather than a group because
 * there is no invalid intermediate to enforce an order against: an item with no
 * pool count is a document the validator accepts (the error is a pool count
 * with no ITEM, which is the delete's problem, not the add's).
 */
function opAddItem(doc, op) {
    const p = playerOf(op);
    const items = itemsOf(doc, p);
    const name = op.name ?? nextName('New Item', Object.keys(items));
    if (typeof name !== 'string' || !name.trim()) {
        return refuse(`apworld: an item name is a non-empty string, got ${JSON.stringify(op.name)}.`);
    }
    if (name in items) return refuse(`An item named "${name}" already exists.`);
    const item = {
        name, id: null, groups: [], classification: 'filler', type: null, max_count: 1,
    };
    const withItem = withItems(doc, p, withKey(items, name, item));
    return ok(
        withPool(withItem, p, withKey(poolOf(doc, p), name, 1)),
        `+ item ${name}`,
        item,
        { ...op, name },
    );
}

/** ⛓ `{name}` — the pool count and starting entries that would dangle. */
export function deleteItemOps(doc, name, player = DEFAULT_PLAYER_ID) {
    const ops = [];
    if (name in poolOf(doc, player)) {
        ops.push({ op: 'set-item-field', item: name, field: 'pool_count', player });
    }
    if (startingOf(doc, player).includes(name)) {
        ops.push({ op: 'set-starting-count', item: name, count: 0, player });
    }
    ops.push({ op: 'delete-item', name, player });
    return ops;
}

/** ⛓ `{name}` — REFUSES while the pool or the starting list still names it. */
function opDeleteItem(doc, op) {
    const p = playerOf(op);
    const items = itemsOf(doc, p);
    if (!(op.name in items)) {
        return refuse(`apworld: no item "${op.name}" to delete — the document holds `
            + `[${Object.keys(items).join(', ')}].`);
    }
    const next = withItems(doc, p, withoutKey(items, op.name));
    if (op.name in poolOf(doc, p) || startingOf(doc, p).includes(op.name)) {
        const message = newValidationError(doc, next, p);
        if (message) return refuseCascade(message, 'delete-item', 'deleteItemOps(doc, name)');
    }
    return ok(next, `− item ${op.name}`);
}

/**
 * ⛓⛓ `{from, to}` — ONE op carrying a SIX-site cascade: the ordered key, the
 * item's own `name`, the `itempool_counts` key, every `starting_items` entry,
 * every item reference in every rule tree (by arg, `RULE_NAME_ARGS`: a name, a
 * list, or the keys of a count map), and every one in the `completion_condition`.
 * ⚠ Not renamed: a name inside a CONSTANT (a `state_method`'s or a helper's
 * argument), which nothing marks as an item's.
 */
function opRenameItem(doc, op) {
    const p = playerOf(op);
    const items = itemsOf(doc, p);
    const to = typeof op.to === 'string' ? op.to.trim() : '';
    if (!(op.from in items)) {
        return refuse(`apworld: no item "${op.from}" to rename — the document holds `
            + `[${Object.keys(items).join(', ')}].`);
    }
    if (!to) return refuse('apworld: an item name is a non-empty string.');
    if (to !== op.from && to in items) return refuse(`An item named "${to}" already exists.`);
    if (to !== op.from && hasUnmergeableCounts(doc, p, op.from, to)) {
        return refuse(`Can't rename "${op.from}" to "${to}": a rule already asks for "${to}", and its count isn't a plain number.`);
    }
    const next = JSON.parse(JSON.stringify(doc));
    const ordered = {};
    for (const [k, v] of Object.entries(next.items[p])) {
        if (k === op.from) { v.name = to; ordered[to] = v; } else { ordered[k] = v; }
    }
    next.items[p] = ordered;
    const counts = next.itempool_counts?.[p];
    if (counts && op.from in counts) {
        const rekeyed = {};
        for (const [k, v] of Object.entries(counts)) rekeyed[k === op.from ? to : k] = v;
        next.itempool_counts[p] = rekeyed;
    }
    const startList = next.starting_items?.[p];
    if (Array.isArray(startList)) {
        next.starting_items[p] = startList.map((n) => (n === op.from ? to : n));
    }
    renameItemInRules(next, p, op.from, to);
    renameItemInGoal(next, p, op.from, to);
    return ok(next, `rename item ${op.from} → ${to}`);
}

/** ⛓ `{item, field, value}` — `ITEM_FIELDS` only; an ABSENT `value` DELETES. */
function opSetItemField(doc, op) {
    const p = playerOf(op);
    const spec = Object.prototype.hasOwnProperty.call(ITEM_FIELDS, op.field ?? '')
        ? ITEM_FIELDS[op.field] : null;
    if (!spec) {
        return refuse(`apworld: an item row writes [${Object.keys(ITEM_FIELDS).join(', ')}], not `
            + `${JSON.stringify(op.field)}. ⛔ The table is \`ITEM_FIELDS\` and the row and the `
            + 'op read the SAME one, so a field a row learns to write is a field this op '
            + 'accepts on the same commit.');
    }
    const items = itemsOf(doc, p);
    if (!(op.item in items)) {
        return refuse(`apworld: no item "${op.item}" — the document holds `
            + `[${Object.keys(items).join(', ')}].`);
    }
    const shown = op.value === undefined ? '(absent)' : JSON.stringify(op.value);
    if (spec.where === 'pool') {
        return ok(
            withPool(doc, p, op.value === undefined
                ? withoutKey(poolOf(doc, p), op.item)
                : withKey(poolOf(doc, p), op.item, op.value)),
            `item ${op.item}: pool count = ${shown}`,
        );
    }
    const item = items[op.item];
    return ok(
        withItems(doc, p, withKey(items, op.item, op.value === undefined
            ? withoutKey(item, op.field)
            : withKey(item, op.field, op.value))),
        `item ${op.item}: ${op.field} = ${shown}`,
    );
}

/**
 * ⛓ The one refusal a starting count can earn beyond a missing name (R3): the
 * player cannot START with an item the slot does not define — measured, 0 of the
 * 222 committed slots does. A count of 0 (removing a name) is never refused, so
 * a stale name can always be taken out. EXPORTED: the Starting inventory block
 * asks it before drawing a grant, so the button and the op say one sentence.
 *
 * @returns {string|null}
 */
export function startingItemRefusal(doc, player, item, count = 1) {
    if (!(count > 0)) return null;
    const defined = doc?.items?.[player] ?? {};
    if (Object.hasOwn(defined, item)) return null;
    return `apworld: player ${player} defines no item "${item}", so it cannot be in the starting inventory — `
        + `add it on the Items tab first. This slot's items are [${listNames(Object.keys(defined))}].`;
}

/**
 * ⛓ `{item, count}` — the LIST rewrite `_setStartingCount` did: every entry for
 * the item removed, then `count` of them appended. ⚠ The panel's rounding and
 * its floor of 0 live HERE, so the op list records the count that was applied
 * rather than the number that was typed.
 */
function opSetStartingCount(doc, op) {
    const p = playerOf(op);
    if (typeof op.item !== 'string' || !op.item) {
        return refuse(`apworld: set-starting-count needs an item name, got ${JSON.stringify(op.item)}.`);
    }
    const c = Math.max(0, Math.floor(op.count) || 0);
    const undefinedItem = startingItemRefusal(doc, p, op.item, c);
    if (undefinedItem) return refuse(undefinedItem);
    const list = startingOf(doc, p).filter((n) => n !== op.item);
    for (let i = 0; i < c; i += 1) list.push(op.item);
    return ok(withStarting(doc, p, list), `starting ${op.item} × ${c}`);
}

/**
 * ⛓⛓ **HOW MANY NAMES A REFUSAL MAY LIST.** The neighbouring refusals
 * (`regionOr`, `opSetMeta`) print the whole vocabulary because a document holds
 * a few dozen regions and eight meta fields. LOCATIONS AND ITEMS ARE NOT THAT:
 * measured over the committed corpus, `dark_souls_3` slot 1 holds **1,194**
 * locations and **1,208** items, `depgraph` **712** and **1,356**, and `sc2` slot 1
 * holds **1,741** items under an **889**-name group registry — a refusal that named
 * them all would be a hundred-kilobyte `alert()`. So the list is
 * bounded and SAYS it is bounded; the sentence still names what the person
 * typed and enough of what the document holds to see the spelling.
 */
export const REFUSAL_NAME_LIMIT = 12;

/** ⛓ `[a, b, … and N more]`, so a refusal is a sentence rather than a dump. */
function listNames(names) {
    const shown = names.slice(0, REFUSAL_NAME_LIMIT);
    const rest = names.length - shown.length;
    return `${shown.join(', ')}${rest > 0 ? `, … and ${rest} more` : ''}`;
}

/* ── item groups ─────────────────────────────────────────────────────── */

/**
 * ⛓⛓⛓ **THE ITEM-GROUP REGISTRY'S KEY**, named once so the ops, the registry
 * table and the Items tab cannot disagree about it (I1).
 */
export const ITEM_GROUPS_KEY = 'item_groups';

/**
 * ⛓⛓⛓ **THE LAW THIS WHOLE SECTION RESTS ON: `item_groups[p]` IS A NAME
 * REGISTRY, AND MEMBERSHIP LIVES ON `items[p][name].groups`.**
 *
 * MEASURED over the 212 committed documents (python over
 * `frontend/presets/*∕AP_*∕AP_*_rules.json`): every one carries `item_groups`,
 * all **224** slots hold an ARRAY of names, and the engine reads it that way —
 * `shared/snapshotInterface.js:631-661`, where an array value makes
 * `HasGroup` / `group_count` / `group_check` count membership through each
 * ITEM's own `groups` field. (The other branch, `{group: [items]}`, is the
 * object form and no committed document uses it.)
 *
 * ⛔ **THE TWO ARE NOT DERIVABLE FROM EACH OTHER, AND THE EDITOR MUST NOT
 * "FIX" EITHER.** Measured: the registry equals the union of the items' own
 * groups in **69** slots and differs in **155** — and the divergence is
 * ONE-DIRECTIONAL. In all 155 the items carry a name the registry LACKS
 * (`Event` in 154 of them); **0** slots carry a registry name no item uses.
 * ⇒ an "unlisted" group is a real, common state and gets shown rather than
 * silently added; a registry entry with no carriers is legal, rare enough that
 * the corpus has none, and is exactly what `add-item-group` creates on the way
 * to populating it.
 *
 * ⚠ The registry's CONTENT has no reader in this tree today:
 * `world_generator/extractors.py:397` extracts it into `WorldData.item_groups`
 * and no template consumes it (`grep '\.item_groups' world_generator/` = the
 * assignment alone) — the generated world's `item_name_groups` is built from
 * the ITEMS' `groups`. The engine reads the slot's value only to pick the
 * array branch. So this registry is the world's declared vocabulary, and that
 * is the thing this editor is for.
 */

/** ⛓ The slot's registry, READ-ONLY and always an array (`regionsOf`'s rule:
 *  an accessor that lazily created its container would write through the
 *  session's folded record). */
export function itemGroupRegistry(doc, player = DEFAULT_PLAYER_ID) {
    const v = doc?.[ITEM_GROUPS_KEY]?.[player ?? DEFAULT_PLAYER_ID];
    return Array.isArray(v) ? v : [];
}

/** ⛓ One item's groups, READ-ONLY and always an array. */
const groupsOfItem = (item) => (Array.isArray(item?.groups) ? item.groups : []);

/**
 * ⛓⛓⛓ **WHICH ITEMS CARRY A GROUP — THE ONE PREDICATE** (P1's shape, one key
 * over). The delete refusal, the Groups section's per-name count, the disabled
 * delete button's `title` and the in-app rows all ask THIS, so a name the
 * section says nothing carries is exactly a name the op will delete.
 *
 * ⛔ A second spelling of "does anything carry this" would agree with the first
 * until the day one of them learned about another container — and then the
 * button would be enabled for a delete the op refuses.
 *
 * ⚠ Document order, never sorted: the tab draws items in the order the
 * generator wrote them.
 */
export function itemsCarryingGroup(doc, name, player = DEFAULT_PLAYER_ID) {
    const items = itemsOf(doc, player ?? DEFAULT_PLAYER_ID);
    return Object.keys(items).filter((n) => groupsOfItem(items[n]).includes(name));
}

/**
 * ⛓⛓ **THE GROUPS THE ITEMS CARRY THAT THE REGISTRY DOES NOT LIST**, in the
 * order the items introduce them. 155 of the 224 committed slots have at least
 * one; they are legal and the editor SHOWS them (with the one gesture it can
 * offer: add this name to the registry) rather than writing them in behind the
 * person's back.
 */
export function unlistedItemGroups(doc, player = DEFAULT_PLAYER_ID) {
    const p = player ?? DEFAULT_PLAYER_ID;
    const listed = new Set(itemGroupRegistry(doc, p));
    const out = [];
    const seen = new Set();
    for (const item of Object.values(itemsOf(doc, p))) {
        for (const g of groupsOfItem(item)) {
            if (typeof g === 'string' && !listed.has(g) && !seen.has(g)) {
                seen.add(g);
                out.push(g);
            }
        }
    }
    return out;
}

/** ⛓ A group name is a non-empty string, trimmed — the rule `add-item-group`
 *  and `rename-item-group` share so the two cannot differ about it. */
const groupName = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * ⛓ `{name}` — appends a name to the slot's registry, CREATING the block when
 * the document has none (a procgen document is where a person wants to add
 * groups, and `makeRulesJsonScaffold` writes `item_groups: {'1': []}` — but a
 * hand-built document need not carry the key at all).
 *
 * ⛓ It is also the *"add to registry"* gesture for an unlisted group: the name
 * is already on the items, and this is what promotes it to the vocabulary.
 */
function opAddItemGroup(doc, op) {
    const p = playerOf(op);
    const name = groupName(op.name);
    if (!name) {
        return refuse('apworld: an item group name is a non-empty string, got '
            + `${JSON.stringify(op.name)}.`);
    }
    const groups = itemGroupRegistry(doc, p);
    if (groups.includes(name)) {
        return refuse(`An item group named "${name}" is already in slot ${p}'s registry — `
            + `[${listNames(groups)}].`);
    }
    return ok(setPath(doc, [ITEM_GROUPS_KEY, p], [...groups, name]),
        `+ item group ${name}`, name, { ...op, name });
}

/**
 * ⛓⛓ `{name, newName}` — ONE op carrying a TWO-site cascade: the registry
 * entry (in place, so the list's order is content) and EVERY item's own
 * `groups` membership. One op means one undo, which is the whole reason the
 * two sites are not two ops: a rename that took two undos to put back would
 * leave the document in a state where the registry and the items disagree.
 *
 * ⚠ An item that already carries `newName` does not get it twice — the map is
 * de-duplicated per item, keeping the first position.
 */
function opRenameItemGroup(doc, op) {
    const p = playerOf(op);
    const from = op.name;
    const to = groupName(op.newName);
    const groups = itemGroupRegistry(doc, p);
    if (typeof from !== 'string' || !groups.includes(from)) {
        return refuse(`apworld: no item group "${from}" in slot ${p} — the registry holds `
            + `[${listNames(groups)}].`);
    }
    if (!to) {
        return refuse('apworld: an item group name is a non-empty string, got '
            + `${JSON.stringify(op.newName)}.`);
    }
    if (to !== from && groups.includes(to)) {
        return refuse(`An item group named "${to}" is already in slot ${p}'s registry — `
            + `[${listNames(groups)}].`);
    }
    let next = setPath(doc, [ITEM_GROUPS_KEY, p], groups.map((g) => (g === from ? to : g)));
    const carriers = itemsCarryingGroup(doc, from, p);
    if (carriers.length) {
        const items = itemsOf(next, p);
        let nextItems = items;
        for (const itemName of carriers) {
            const item = items[itemName];
            const renamed = [];
            for (const g of groupsOfItem(item)) {
                const g2 = g === from ? to : g;
                if (!renamed.includes(g2)) renamed.push(g2);
            }
            nextItems = withKey(nextItems, itemName, withKey(item, 'groups', renamed));
        }
        next = withItems(next, p, nextItems);
    }
    return ok(next, `rename item group ${from} → ${to} (${carriers.length} item`
        + `${carriers.length === 1 ? '' : 's'})`);
}

/**
 * ⛓⛓⛓ `{name}` — **REFUSED BY NAME WHILE ANY ITEM STILL CARRIES THE GROUP.**
 *
 * ⚖ user, 2026-09-09, asked which of "refuse" / "cascade" / "orphan" this
 * should be: *"Let's go with refuse."* So this is NOT a `deleteItemOps`-shaped
 * cascade — there is no builder that clears the members first, deliberately.
 * A group is a classification a person put on items on purpose, and removing
 * it from a hundred of them because a registry row was deleted is not a
 * gesture anyone asked for; the refusal LISTS the carriers so the next click
 * is obvious.
 *
 * ⛔ And the refusal is the OP's, not the button's. The Groups section disables
 * its delete button with the same sentence in the `title`, but that is a
 * courtesy: the guard has to hold for a caller that never drew a button (the
 * Document tab's whole-block `set-key` is a different vocabulary on the same
 * key and is the everything-fallback — W0's rule).
 *
 * ⚠ **Deleting a registry entry does NOT ask about rule trees.** Measured over
 * the corpus: **32** slots carry `HasGroup` / `group_count` / `group_check`
 * nodes (**566** nodes in all) naming **81** distinct groups, and **3** of
 * those references already name a group that is in neither the registry nor on
 * any item — i.e. a dangling group reference is a state the committed corpus
 * is already in, and the ⚖ ruling is about the ITEMS. Whether the refusal
 * should also read the rules is on the record as an open question rather than
 * decided here.
 */
function opDeleteItemGroup(doc, op) {
    const p = playerOf(op);
    const groups = itemGroupRegistry(doc, p);
    if (typeof op.name !== 'string' || !groups.includes(op.name)) {
        return refuse(`apworld: no item group "${op.name}" in slot ${p} to delete — the `
            + `registry holds [${listNames(groups)}].`);
    }
    const carriers = itemsCarryingGroup(doc, op.name, p);
    if (carriers.length) {
        return refuse(`apworld: ${carriers.length} item${carriers.length === 1 ? '' : 's'} still `
            + `carr${carriers.length === 1 ? 'ies' : 'y'} the group "${op.name}" — `
            + `[${listNames(carriers)}]. ⛔ Take the group off those items first (the Groups `
            + 'picker on each item row); this op will not take it off them for you.');
    }
    return ok(setPath(doc, [ITEM_GROUPS_KEY, p], groups.filter((g) => g !== op.name)),
        `− item group ${op.name}`);
}

/* ── progression mappings ────────────────────────────────────────────── */

/**
 * ⛓⛓⛓ **THE PROGRESSION BLOCK'S KEY**, named once so the op, the Items tab's
 * Progression section and the ownership table cannot disagree about it (I2).
 */
export const PROGRESSION_MAPPING_KEY = 'progression_mapping';

/**
 * ⛓⛓⛓ **THE TWO KINDS, AND THE `type` VALUE THAT SELECTS THE SECOND ONE.**
 *
 * The runtime asks exactly one question of an entry — `mapping.type ===
 * 'additive'` (`stateManager/core/inventoryManager.js:262`, `:286`) — so
 * "progressive" is not a tag a document carries, it is the ABSENCE of the
 * additive one. Measured over the 212 committed documents: **136** entries
 * carry no `type` at all and **1** carries `'additive'`; no other value
 * appears.
 */
export const PROGRESSION_KINDS = Object.freeze({
    PROGRESSIVE: 'progressive',
    ADDITIVE: 'additive',
});

/** ⛓ The literal the runtime tests for — the only `type` any entry may carry. */
export const ADDITIVE_TYPE = 'additive';

/**
 * ⛓⛓⛓ **THE LAW, AS MEASURED — AND IT IS NOT THE ONE "VIRTUAL ITEM" SUGGESTS.**
 *
 * `progression_mapping[p]` is `name → mapping`, and the two kinds are consumed
 * by two different readers:
 *
 * · **ADDITIVE** (`{type: 'additive', base_item, items: {itemName: value}}`) —
 *   `inventoryManager._addItemToInventory` (`:258-296`) skips a DIRECT add of
 *   the key, and when any component item is added it accumulates
 *   `mapping.items[component] * count` into `inventory[key]`. So here the key
 *   really is a VIRTUAL counter: messenger's `Shards` is the corpus's one
 *   entry and it is not an item of the slot.
 *
 * · **PROGRESSIVE** (`{base_item, items: [{name, level, provides?}]}`) — read
 *   NOT by the inventory but by `shared/gameLogic/generic/genericLogic.js`
 *   (`has` `:76-107`, `count` `:147-180`). `has(x)` finds `x` among some
 *   entry's `items[].name`, takes that member's `level`, then sums
 *   `inventory[k]` over EVERY entry `k` whose `base_item` equals this one's,
 *   and answers `total >= level`. The inventory adds the key normally
 *   (`:260-271` deliberately does NOT skip it) — so for this kind the key is a
 *   REAL progressive item the player receives.
 *
 * ⛔⛔ **WHICH MEANS "THE KEY IS A VIRTUAL NAME THAT MUST NOT COLLIDE WITH A
 * REAL ITEM" IS BACKWARDS.** Measured: **135 of the 137** committed entries
 * have a key that IS an item of the same slot, by design (`Progressive Sword`
 * is an item you pick up). A refusal on that collision would refuse 98.5 % of
 * the corpus.
 *
 * ⛓⛓ **`base_item` IS A POOL LABEL, NOT AN ITEM REFERENCE.** `genericLogic`
 * only ever compares one entry's `base_item` with another's — it never looks
 * the string up in `items`. Measured: it equals the entry's own key in
 * **127** of 137, and in all **137** it is a KEY OF THE SAME SLOT'S MAPPING.
 * The 10 exceptions are alttp's `Progressive Bow (Alt)` → `Progressive Bow`,
 * which is the whole point of the field: two receivable items pooling into one
 * level count. ⇒ the editor's base picker offers the slot's MAPPING NAMES, and
 * `base_item` naming an item the document does not hold is not an error
 * (messenger's `Shards` and smz3's `ProgressiveBow` are both in that state).
 *
 * ⛓ **A MEMBER NAME NEED NOT BE AN ITEM EITHER, in the corpus as it stands.**
 * 12 members over smz3's 4 entries name resolved forms the slot's `items` does
 * not hold (`Fighter Sword`, `Master Sword`, …) — `has` resolves them THROUGH
 * the mapping, so they are names RULES ask for rather than items anyone
 * receives. That is why the unknown-item refusal is DIFFERENCED (P1's veto
 * shape): a write may not ADD one, and an entry that arrived with one is still
 * shown, still editable, and its stale row is still removable.
 *
 * ⛓ **`provides` IS A THIRD, SCHEMA-DECLARED MEMBER FIELD** (`rules.schema.json`
 * `$defs.progressiveItemLevel`) carried by 13 members, all smz3's. Nothing in
 * `frontend/` reads it today; the section DRAWS it read-only and the op carries
 * it through, because an editor that writes the whole entry is exactly the
 * thing that can silently drop a field it does not know about.
 */

/** ⛓ A plain object — the shape both kinds' containers and the entry itself
 *  are, spelled once so the validator cannot ask it two ways. */
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** ⛓ The slot's mapping table, READ-ONLY and always a plain object — an
 *  accessor that lazily created its container would write through the
 *  session's folded record (`regionsOf`'s rule). */
export function progressionMappings(doc, player = DEFAULT_PLAYER_ID) {
    const v = doc?.[PROGRESSION_MAPPING_KEY]?.[player ?? DEFAULT_PLAYER_ID];
    return isPlainObject(v) ? v : {};
}

/**
 * ⛓⛓ **WHICH KIND ONE ENTRY IS — the one question, asked the way the RUNTIME
 * asks it.** ⛔ Not "does it have an array `items`": an entry mid-edit can have
 * an empty one, and the tag is what `inventoryManager` branches on. A second
 * spelling of this would let the section draw a card the inventory treats as
 * the other kind.
 */
export function progressionKindOf(mapping) {
    return mapping?.type === ADDITIVE_TYPE
        ? PROGRESSION_KINDS.ADDITIVE
        : PROGRESSION_KINDS.PROGRESSIVE;
}

/**
 * ⛓ The names one entry's `items` container holds, in its own order —
 * the array's `name`s for the progressive kind, the object's keys for the
 * additive one. Both kinds, one accessor, so a caller that wants "the item
 * names this mapping mentions" cannot get it right for one kind and wrong for
 * the other.
 */
export function progressionMemberNames(mapping) {
    const items = mapping?.items;
    if (progressionKindOf(mapping) === PROGRESSION_KINDS.ADDITIVE) {
        return isPlainObject(items) ? Object.keys(items) : [];
    }
    return Array.isArray(items)
        ? items.map((m) => (isPlainObject(m) ? m.name : undefined))
            .filter((n) => typeof n === 'string')
        : [];
}

/**
 * ⛓⛓⛓ **THE TWO WAYS ONE ENTRY CAN NAME SOMETHING THE DOCUMENT DOES NOT HOLD**
 * — P1's `PLACEMENT_ISSUE_REASONS` shape, one key over. The op's refusal, the
 * section's marks and the in-app rows all read the one predicate below, so a
 * member the section marks stale is exactly a member the op will not ADD.
 */
export const PROGRESSION_ISSUE_REASONS = Object.freeze({
    UNKNOWN_ITEM: 'unknown item',
    UNPOOLED_BASE: 'base item is not a mapping in this slot',
});

/**
 * ⛓⛓ **EVERY DANGLING NAME IN ONE SLOT — the shared validator.**
 *
 * ⚠ It reports only the two CROSS-REFERENCES a JSON schema cannot assert; the
 * SHAPE (a `base_item` string, a non-empty container, integer levels) is the
 * op's own hard refusal, because no committed entry is in a bad-shape state
 * and a document that is has nothing for a section to draw. Measured over the
 * 212 committed documents: **0** shape failures, **12** `UNKNOWN_ITEM` members
 * (smz3's four entries) and **0** `UNPOOLED_BASE`.
 *
 * @param {object} doc
 * @param {string} [player]
 * @returns {Array<{name: string, member: string|null, reason: string}>} in the
 *   document's own key order, which is the order the section draws.
 */
export function progressionMappingIssues(doc, player = DEFAULT_PLAYER_ID) {
    const p = player ?? DEFAULT_PLAYER_ID;
    const mappings = progressionMappings(doc, p);
    const items = itemsOf(doc, p);
    const bases = new Set(Object.keys(mappings));
    const out = [];
    for (const [name, mapping] of Object.entries(mappings)) {
        if (!isPlainObject(mapping)) continue;
        if (typeof mapping.base_item === 'string' && !bases.has(mapping.base_item)) {
            out.push({
                name, member: mapping.base_item,
                reason: PROGRESSION_ISSUE_REASONS.UNPOOLED_BASE,
            });
        }
        for (const member of progressionMemberNames(mapping)) {
            if (!Object.prototype.hasOwnProperty.call(items, member)) {
                out.push({ name, member, reason: PROGRESSION_ISSUE_REASONS.UNKNOWN_ITEM });
            }
        }
    }
    return out;
}

/**
 * ⛓ ONE ISSUE AS A SENTENCE — the op's refusal, the section's mark title and a
 * test's expectation all read this, so a person who has seen the wording in one
 * place has seen it in the others.
 *
 * ⛓ `member` is THE NAME THAT DANGLES in both cases — the member item for
 * `UNKNOWN_ITEM`, the `base_item` for `UNPOOLED_BASE` — which is what makes one
 * sentence enough for two reasons, and what the difference is keyed on.
 */
export function describeProgressionIssue(issue) {
    return `${issue.name} → ${issue.member} — ${issue.reason}`;
}

/** ⛓ A positive integer — the `level` rule and the additive `value` rule share
 *  the integer half, and only `level` requires it to be ≥ 1. */
const isInteger = (v) => typeof v === 'number' && Number.isInteger(v);

/**
 * ⛓⛓ **THE SHAPE, BY KIND — the hard half of the validation.** Returns a
 * sentence or `null`. ⛔ It is separate from `progressionMappingIssues` because
 * the two have different POPULATIONS and therefore different laws: a shape
 * failure has no committed instance and is refused outright, while a dangling
 * NAME has 12 and is differenced (a document arrives with them, and the one
 * gesture a person needs is the one a blanket refusal would take away).
 */
function progressionShapeError(name, mapping) {
    if (!isPlainObject(mapping)) {
        return `apworld: a progression mapping is an object, got ${JSON.stringify(mapping)}.`;
    }
    if ('type' in mapping && mapping.type !== ADDITIVE_TYPE) {
        return `apworld: the only \`type\` a progression mapping may carry is `
            + `"${ADDITIVE_TYPE}" — the runtime branches on exactly that string `
            + `(\`inventoryManager\`) — got ${JSON.stringify(mapping.type)}.`;
    }
    if (typeof mapping.base_item !== 'string' || !mapping.base_item) {
        return `apworld: "${name}" needs a \`base_item\` NAME (the pool every entry sharing it `
            + `counts into), got ${JSON.stringify(mapping.base_item)}.`;
    }
    if (progressionKindOf(mapping) === PROGRESSION_KINDS.ADDITIVE) {
        if (!isPlainObject(mapping.items) || !Object.keys(mapping.items).length) {
            return `apworld: an additive mapping's \`items\` is a non-empty {item: value} map, `
                + `got ${JSON.stringify(mapping.items)}.`;
        }
        for (const [member, value] of Object.entries(mapping.items)) {
            if (!member) return 'apworld: an additive mapping\'s item name is non-empty.';
            if (!isInteger(value)) {
                return `apworld: the additive value for "${member}" is a whole number, got `
                    + `${JSON.stringify(value)}.`;
            }
        }
        return null;
    }
    if (!Array.isArray(mapping.items) || !mapping.items.length) {
        return `apworld: a progressive mapping's \`items\` is a non-empty list of {name, level}, `
            + `got ${JSON.stringify(mapping.items)}.`;
    }
    const seen = new Set();
    for (const member of mapping.items) {
        if (!isPlainObject(member) || typeof member.name !== 'string' || !member.name) {
            return `apworld: a progressive level is {name, level}, got ${JSON.stringify(member)}.`;
        }
        if (!isInteger(member.level) || member.level < 1) {
            return `apworld: the level for "${member.name}" is a whole number 1 or greater, got `
                + `${JSON.stringify(member.level)}. ⛔ \`genericLogic.has\` compares it against `
                + 'the pooled count of the base item, so 0 would resolve for a player with none.';
        }
        if (seen.has(member.name)) {
            return `apworld: "${member.name}" appears twice in "${name}" — \`genericLogic\` `
                + 'resolves a name by the FIRST level that carries it, so the second is dead.';
        }
        seen.add(member.name);
    }
    return null;
}

/**
 * ⛓⛓⛓ `{name, mapping}` — **ONE OP PER MAPPING, CARRYING THE WHOLE ENTRY; an
 * absent `mapping` DELETES it.**
 *
 * ⛓ The whole entry is the unit because the card is the unit of undo: a level
 * changed, a member removed and the kind switched are all one gesture on one
 * card, and a person who presses Undo expects the card they were looking at to
 * come back — not one row of it. (I1's `rename-item-group` for the same reason,
 * one cascade instead of two ops.)
 *
 * ⛓⛓ **THE UNKNOWN-ITEM REFUSAL IS DIFFERENCED, NOT ABSOLUTE** — P1's veto
 * shape, inside the op this time. `progressionMappingIssues` is asked about the
 * document BEFORE and the document AFTER, and only an issue the write ADDS is
 * refused. ⛔ An absolute refusal would make smz3's four entries — 12 members
 * naming resolved forms the slot's `items` does not hold — the four entries
 * nobody can edit, including to take the stale member OUT. That is the
 * "silently dropped" outcome one key over (W3 §10.7, P1 §12.2).
 *
 * ⛓ **A DELETE IS NOT VALIDATED**, for the same reason `set-canonical-placement`'s
 * is not, plus one of its own: deleting the head of a pool (alttp's
 * `Progressive Bow`, which `Progressive Bow (Alt)` names as its `base_item`)
 * ADDS an `UNPOOLED_BASE` issue to a DIFFERENT entry, so a differenced refusal
 * would make exactly the entries that pool the ones that cannot be removed.
 */
function opSetProgressionMapping(doc, op) {
    const p = playerOf(op);
    const name = typeof op.name === 'string' ? op.name.trim() : '';
    if (!name) {
        return refuse('apworld: a progression mapping name is a non-empty string, got '
            + `${JSON.stringify(op.name)}.`);
    }
    const mappings = progressionMappings(doc, p);
    const clearing = op.mapping === undefined || op.mapping === null;
    if (clearing) {
        if (!Object.prototype.hasOwnProperty.call(mappings, name)) {
            return ok(doc, `no progression mapping "${name}"`);
        }
        return ok(setPath(doc, [PROGRESSION_MAPPING_KEY, p, name], undefined),
            `− progression mapping ${name}`);
    }
    const shape = progressionShapeError(name, op.mapping);
    if (shape) return refuse(shape);

    const next = setPath(doc, [PROGRESSION_MAPPING_KEY, p, name], op.mapping);
    // ⛓⛓ THE DIFFERENCE IS THE REFUSAL. Both sides are the SHARED predicate, so
    //   a member the section marks stale is a member this op declines to add —
    //   and one it was already carrying stays editable.
    const before = new Set(progressionMappingIssues(doc, p).map(describeProgressionIssue));
    const added = progressionMappingIssues(next, p)
        .filter((issue) => !before.has(describeProgressionIssue(issue)));
    if (added.length) {
        // ⛓ The hint names the list the READER needs, and the two reasons need
        //   two different ones — the slot's items for a member, the slot's own
        //   mapping names for a base. Printing "the slot's items are …" under a
        //   base complaint would point at the wrong table.
        const reasons = new Set(added.map((issue) => issue.reason));
        const hints = [];
        if (reasons.has(PROGRESSION_ISSUE_REASONS.UNKNOWN_ITEM)) {
            hints.push(`slot ${p}'s items are [${listNames(Object.keys(itemsOf(doc, p)))}]`);
        }
        if (reasons.has(PROGRESSION_ISSUE_REASONS.UNPOOLED_BASE)) {
            hints.push(`a \`base_item\` names one of this slot's mappings — `
                + `[${listNames([...Object.keys(mappings), name])}]`);
        }
        return refuse(`apworld: ${added.length} name${added.length === 1 ? '' : 's'} this edit `
            + `would ADD that slot ${p} cannot resolve — `
            + `${listNames(added.map(describeProgressionIssue))}. ⛔ ${hints.join('; ')}.`);
    }
    const had = Object.prototype.hasOwnProperty.call(mappings, name);
    return ok(next, `${had ? 'progression mapping' : '+ progression mapping'} ${name} `
        + `(${progressionKindOf(op.mapping)}, ${progressionMemberNames(op.mapping).length} `
        + `item${progressionMemberNames(op.mapping).length === 1 ? '' : 's'})`);
}

/* ── canonical placements ────────────────────────────────────────────── */

/**
 * ⛓⛓⛓ **THE SLOT'S LOCATIONS, IN DOCUMENT ORDER, EACH WITH ITS REGION** — and
 * it is EXPORTED because the op and the Placements tab must not disagree about
 * what "a location this slot holds" means.
 *
 * ⛔ The op refuses a location the slot does not hold and the tab lists the
 * locations it may place into; two spellings of that set would agree until the
 * day one of them learned about a second container, and then the tab would
 * offer a row whose every edit was refused. One function, both callers
 * (trap 823's shape: the enumeration is the shared table).
 *
 * ⚠ Order is the DOCUMENT's — region insertion order, then each region's own
 * `locations` array — never sorted, because the tab draws them in this order
 * and a person reading a generated world reads it in the order the generator
 * wrote it.
 */
export function locationsOfPlayer(doc, player = DEFAULT_PLAYER_ID) {
    const out = [];
    for (const [region, body] of Object.entries(regionsOf(doc, player))) {
        const locations = Array.isArray(body?.locations) ? body.locations : [];
        for (const loc of locations) {
            if (typeof loc?.name === 'string') out.push({ region, name: loc.name });
        }
    }
    return out;
}

/** ⛓ The slot's placements, READ-ONLY (the `regionsOf` rule: never lazily created). */
const placementsOf = (doc, p) => doc?.canonical_placements?.[p] ?? {};

/**
 * ⛓⛓⛓ **ONE CANONICAL PLACEMENT — `{location, item}`, per player** (W3).
 *
 * `canonical_placements[player]` is a flat `location name → item name` map, and
 * it is an INPUT rather than a readout: `world_generator/extractors.py` reads it
 * as the `--canonical-seed` placement source, so what this op writes is what the
 * next `Generate.py` places. That is why the refusals are by NAME against the
 * document's own regions and items — a placement naming something the world does
 * not hold is a seed that cannot be generated, and the schema cannot catch it
 * (`additionalProperties: true` on the slot).
 *
 * ⛓⛓ **THE SECOND VOCABULARY ON THIS PATH, DELIBERATELY.** The Document tab's
 * `set-key` already writes the whole `canonical_placements` block, and it keeps
 * that (W0's rule: the pointer AND the block). This op is the small,
 * per-entry one — the same situation W0's §7.7 (1) names for the six fields the
 * Meta tab and the Document tab both write. Both are schema-vetoed, both are one
 * undo, and the Document row says which tab knows the shape.
 *
 * ⛓⛓ **P1 — AND THE REFUSALS ARE `canonicalPlacementIssues`' PREDICATE, ASKED
 * ABOUT ONE ENTRY.** The three sentences below are this op's, because they name
 * what the slot holds and a corpus report has no room for that; but WHICH of
 * them fires is `placementIssueReason`, which the tab, the panel's whole-block
 * veto and `check-canonical-placements.mjs` also read. So an entry the tab
 * marks stale is exactly an entry this op refuses to write, by construction
 * rather than by agreement.
 *
 * ⛓⛓ **AN ABSENT / EMPTY `item` DELETES, AND A DELETE IS NOT VALIDATED.** This
 * is not a loosening — it is the only thing that makes a hand-edited file
 * fixable. A document can carry a placement naming a location or an item that is
 * no longer in it; the tab SHOWS those rather than dropping them, and the only
 * gesture it can offer is removal. Refusing the delete because the name it names
 * is unknown would leave the one entry a person needs to remove as the one entry
 * they cannot. ⇒ the refusals guard what is WRITTEN, never what is removed.
 * (`''` clears, as it does in `set-start-region` — that is the blank
 * "(unplaced)" option's value.)
 *
 * ⛔ Deleting an entry that is not there returns the document UNCHANGED rather
 * than refusing: the session's `equal` reports it as a no-op, which is this
 * module's standing rule, and writing `canonical_placements[p] = {}` into a
 * document that never carried the key would be a byte change for a gesture that
 * removed nothing.
 */
/**
 * ⛓⛓⛓ **THE THREE WAYS ONE ENTRY CAN BE STALE, BY NAME** (P1).
 *
 * They are the refusals `set-canonical-placement` already had, promoted to
 * data so that the op, the Placements tab, the panel's whole-block veto and
 * the corpus gate all ask ONE question. ⛔ A second spelling of *"is this
 * entry writable"* would agree with the first until the day one of them
 * learned about a new container, and then the tab would mark rows the op is
 * happy to write — trap 823's shape, one layer up: the ENUMERATION is the
 * shared table.
 */
export const PLACEMENT_ISSUE_REASONS = Object.freeze({
    UNKNOWN_LOCATION: 'unknown location',
    NON_STRING_VALUE: 'non-string value',
    UNKNOWN_ITEM: 'unknown item',
});

/**
 * ⛓⛓ **THE PREDICATE — `null` for an entry this op would WRITE, a reason
 * otherwise.**
 *
 * ⚠ THE ORDER IS LOAD-BEARING, AND NOT THE ORDER THE REFUSALS USED TO RUN IN.
 * Until P1 the op checked the item's TYPE before the location's membership;
 * the validator cannot, because an entry whose location the slot does not hold
 * has no row to sit on and the tab has to draw it in the orphan block whatever
 * its value is. Reporting `non-string value` for such an entry would take it
 * out of the one list that can offer it a delete — i.e. it would be the
 * "silently dropped" outcome W3's tab exists to prevent. So membership first,
 * and the op follows the validator rather than the other way round.
 *
 * @param {string} location
 * @param {*} item                the stored value, which is why it is not typed
 * @param {Set<string>} held      `locationsOfPlayer` names, as a set
 * @param {object} items          the slot's item table
 * @returns {string|null} one of `PLACEMENT_ISSUE_REASONS`, or `null`
 */
function placementIssueReason(location, item, held, items) {
    if (!held.has(location)) return PLACEMENT_ISSUE_REASONS.UNKNOWN_LOCATION;
    if (typeof item !== 'string') return PLACEMENT_ISSUE_REASONS.NON_STRING_VALUE;
    if (!Object.prototype.hasOwnProperty.call(items, item)) {
        return PLACEMENT_ISSUE_REASONS.UNKNOWN_ITEM;
    }
    return null;
}

/**
 * ⛓⛓⛓ **EVERY STALE ENTRY IN ONE SLOT — the shared validator** (P1; ⚖ user
 * 2026-09-09: *"We can go ahead and implement placement validation if it's
 * easy."*; W3 §10.7 (1) and (2)).
 *
 * `canonical_placements[player]` is the `--canonical-seed` input
 * (`world_generator/extractors.py`), and the JSON schema declares the slot
 * `additionalProperties: true` — a cross-reference between two other blocks of
 * the same document is not something a JSON schema can assert. So this is the
 * assertion, and it is a REPORT rather than a throw, exactly as `validateRules`
 * is: three callers want the list and one of them (the tab) wants to DRAW it.
 *
 * ⛔ **A DELETE IS STILL NOT VALIDATED** — see `opSetCanonicalPlacement`. This
 * function says what is stale; the only gesture the tab can offer for a stale
 * entry is removal, and refusing that would leave the one entry a person needs
 * to remove as the one entry they cannot.
 *
 * ⚠ A slot whose value is not a plain object carries no ENTRIES, so it reports
 * none: the schema's `patternProperties` is the authority on the slot's own
 * type and a second complaint here would be this module inventing one.
 *
 * @param {object} doc
 * @param {string} [player]
 * @returns {Array<{location: string, item: *, reason: string}>} in the
 *   document's own key order, because that is the order the tab and the gate
 *   both print.
 */
export function canonicalPlacementIssues(doc, player = DEFAULT_PLAYER_ID) {
    const p = player ?? DEFAULT_PLAYER_ID;
    const placements = placementsOf(doc, p);
    if (!placements || typeof placements !== 'object' || Array.isArray(placements)) return [];
    const held = new Set(locationsOfPlayer(doc, p).map((l) => l.name));
    const items = itemsOf(doc, p);
    const out = [];
    for (const [location, item] of Object.entries(placements)) {
        const reason = placementIssueReason(location, item, held, items);
        if (reason) out.push({ location, item, reason });
    }
    return out;
}

/**
 * ⛓⛓ **EVERY SLOT OF THE DOCUMENT, EACH ISSUE STAMPED WITH ITS PLAYER** — the
 * shape a whole-document reader needs (the corpus gate; the panel's veto,
 * which differences two documents and must not lose which slot an entry is
 * in).
 *
 * ⛔ The population is the slots `canonical_placements` itself carries, not the
 * slots the document has regions for: a slot with no block has no entry that
 * could be stale, and iterating `regions` instead would make the answer depend
 * on a key this function is not about.
 */
export function canonicalPlacementIssuesByPlayer(doc) {
    const block = doc?.canonical_placements;
    if (!block || typeof block !== 'object' || Array.isArray(block)) return [];
    const out = [];
    for (const player of Object.keys(block)) {
        for (const issue of canonicalPlacementIssues(doc, player)) out.push({ player, ...issue });
    }
    return out;
}

/**
 * ⛓ ONE ISSUE AS A SENTENCE — the panel's refusal, the gate's finding line and
 * a test's expectation all read this, so a person who has seen the wording in
 * one place has seen it in the others.
 */
export function describePlacementIssue(issue) {
    const value = typeof issue.item === 'string' ? issue.item : JSON.stringify(issue.item);
    return `${issue.location} → ${value} — ${issue.reason}`;
}

function opSetCanonicalPlacement(doc, op) {
    const p = playerOf(op);
    const location = op.location;
    if (typeof location !== 'string' || !location) {
        return refuse('apworld: set-canonical-placement needs a location NAME, got '
            + `${JSON.stringify(location)}.`);
    }
    const placements = placementsOf(doc, p);
    const clearing = op.item === undefined || op.item === null || op.item === '';
    if (clearing) {
        if (!Object.prototype.hasOwnProperty.call(placements, location)) {
            return ok(doc, `no canonical placement at ${location}`);
        }
        return ok(setPath(doc, ['canonical_placements', p, location], undefined),
            `unplaced ${location}`);
    }
    // ⛓⛓ THE REFUSALS ARE THE VALIDATOR, ASKED ABOUT ONE ENTRY. The sentences
    //   are this op's — they name what the slot holds, which a report over a
    //   whole corpus has no room for — but WHICH of them fires is
    //   `placementIssueReason`, so a write the tab marks stale cannot be a
    //   write this op accepts (P1).
    const held = locationsOfPlayer(doc, p);
    const items = itemsOf(doc, p);
    const reason = placementIssueReason(location, op.item,
        new Set(held.map((l) => l.name)), items);
    if (reason === PLACEMENT_ISSUE_REASONS.UNKNOWN_LOCATION) {
        return refuse(`apworld: no location "${location}" in slot ${p} — the document holds `
            + `[${listNames(held.map((l) => l.name))}].`);
    }
    if (reason === PLACEMENT_ISSUE_REASONS.NON_STRING_VALUE) {
        return refuse(`apworld: an item name is a string, got ${JSON.stringify(op.item)}.`);
    }
    if (reason === PLACEMENT_ISSUE_REASONS.UNKNOWN_ITEM) {
        return refuse(`apworld: no item "${op.item}" in slot ${p} — the document holds `
            + `[${listNames(Object.keys(items))}].`);
    }
    return ok(setPath(doc, ['canonical_placements', p, location], op.item),
        `placed ${op.item} at ${location}`);
}

/* ── meta ────────────────────────────────────────────────────────────── */

/** ⛓ `{key, value}` — `META_FIELDS` only; an ABSENT `value` DELETES the key. */
function opSetMeta(doc, op) {
    const p = playerOf(op);
    const spec = Object.prototype.hasOwnProperty.call(META_FIELDS, op.key ?? '')
        ? META_FIELDS[op.key] : null;
    if (!spec) {
        return refuse(`apworld: the Meta tab writes [${Object.keys(META_FIELDS).join(', ')}], not `
            + `${JSON.stringify(op.key)}. ⛔ The table is \`META_FIELDS\` and it carries each `
            + 'field\'s PATH, so a new row is one table entry rather than a ninth branch here.');
    }
    const shown = op.value === undefined ? '(absent)' : JSON.stringify(op.value);
    return ok(setPath(doc, spec.path(p), op.value), `${op.key} = ${shown}`);
}

/**
 * ⛓⛓⛓ **ONE TOP-LEVEL KEY OF THE DOCUMENT — the Document tab's whole
 * vocabulary** (APWORLD EDITOR HUB slice H1).
 *
 * `{key, value, scope?, player?}`. `scope: 'document'` (the default) writes
 * `doc[key]`; `scope: 'player'` writes `doc[key][player]`, which is the shape
 * the eighteen slot-map keys have. `value === undefined` DELETES, exactly as
 * `set-meta` does — and for the same reason: that is what the bytes did.
 *
 * ⛓⛓ **THE VALUE IS COPIED AT THE DOOR AND THE OP CARRIES THE RESULT.** It is
 * `applyRulesDocOp`'s `carried()` that does it, once, before dispatch — so the
 * record and the caller's object share nothing and a Document row that keeps
 * editing its own parsed JSON in place cannot write THROUGH the record. That is
 * the defect the first browser run of B-c found on `set-rule-tree`, and this op
 * carries arbitrary JSON for exactly the same reason.
 *
 * ⛔ NO SCHEMA IS READ HERE. Whether a key is per-player is a fact about
 * `rules.schema.json`, and this module is pure and knows nothing about it: the
 * CALLER resolves the scope from the registry (`documentKeys.js`) and the op
 * RECORDS it, so re-folding the edit list reproduces the same document without
 * the schema that was loaded when the edit was made.
 */
function opSetKey(doc, op) {
    const key = op.key;
    if (typeof key !== 'string' || key === '') {
        return refuse(`apworld: set-key needs a top-level key NAME, got ${JSON.stringify(key)}.`);
    }
    const scopeName = op.scope ?? 'document';
    const scope = Object.prototype.hasOwnProperty.call(SET_KEY_SCOPES, scopeName)
        ? SET_KEY_SCOPES[scopeName] : null;
    if (!scope) {
        return refuse(`apworld: set-key scope ${JSON.stringify(op.scope)} is not one of `
            + `[${Object.keys(SET_KEY_SCOPES).join(', ')}]. \`document\` writes the key itself; `
            + '`player` writes the selected slot\'s slice of it.');
    }
    const p = playerOf(op);
    const next = setPath(doc, scope.path(key, p), op.value);
    const where = scopeName === 'player' ? `${key}[${p}]` : key;
    return ok(next, `${where} ${op.value === undefined ? 'deleted' : `= ${describeValue(op.value)}`}`);
}

/** ⛓ A description is a SENTENCE, not a dump: a 2 MB block gets its size. */
function describeValue(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.length} item${value.length === 1 ? '' : 's'}]`;
    const n = Object.keys(value).length;
    return `{${n} key${n === 1 ? '' : 's'}}`;
}

/** ⛓ `{region}` — `''`/absent CLEARS. `start_regions[p].default` is a LIST and
 *  the panel edits its first entry; the op writes the list it produced. */
function opSetStartRegion(doc, op) {
    const p = playerOf(op);
    const region = op.region ?? '';
    if (typeof region !== 'string') {
        return refuse(`apworld: a start region is a name or '', got ${JSON.stringify(op.region)}.`);
    }
    const sr = doc.start_regions?.[p] ?? {};
    const next = withKey(sr, 'default', region ? [region] : []);
    return ok(setPath(doc, ['start_regions', p], next),
        region ? `start region = ${region}` : 'start region cleared');
}

/**
 * ⛓ `{condition}` — carries the PARSED tree (the `replace-level` rule: carry
 * the RESULT). ⛔ A raw JSON TEXT in the op would be a recipe whose parse could
 * fail on the fold, and an edit list that cannot be re-folded is not a record.
 */
function opSetCompletionCondition(doc, op) {
    const p = playerOf(op);
    const c = op.condition;
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
        return refuse(`apworld: a completion condition is an object, got ${JSON.stringify(c)}.`);
    }
    return ok(setPath(doc, ['game_info', p, 'completion_condition'], c),
        `completion condition = ${c.type ?? '(untyped)'}`);
}

/* ── rule trees ──────────────────────────────────────────────────────── */

/**
 * ⛓⛓ `{path: {region, kind, index}, tree}` — carries the RESULT TREE, never a
 * gesture.
 *
 * ⛔ `RuleTreeEditor` keeps `ruleTreeOps` for its four gestures — that is where
 * "the node at this path" is expressed — and the SESSION records the tree that
 * came OUT. Recording the gesture instead would mean re-running a
 * path-addressed op on every fold against a tree the person may since have
 * edited through a field closure, which reconstructs a DIFFERENT rule from the
 * one they saw (trap 787's family, and B-b's `replace-level` rule).
 *
 * ⚠ The path is a CLOSED grammar, not an arbitrary deep key list: an op that
 * could set any path would make every other op in this file redundant and
 * nothing about it validatable.
 */
function opSetRuleTree(doc, op) {
    const p = playerOf(op);
    const path = op.path ?? {};
    if (!RULE_TREE_KINDS.includes(path.kind)) {
        return refuse(`apworld: a rule tree hangs off an [${RULE_TREE_KINDS.join(' | ')}], not `
            + `${JSON.stringify(path.kind)}.`);
    }
    const { region, error } = regionOr(doc, p, path.region);
    if (error) return refuse(error);
    const listKey = path.kind === 'exit' ? 'exits' : 'locations';
    const list = region[listKey] ?? [];
    const bad = indexedOr(list, path.index, path.kind, path.region);
    if (bad) return refuse(bad);
    if (!op.tree || typeof op.tree !== 'object' || typeof op.tree.rule !== 'string') {
        return refuse('apworld: an access rule is a Rule Builder node — an object with a '
            + `\`rule\` string, got ${JSON.stringify(op.tree)}.`);
    }
    const next = list.map((e, i) => (i === op.path.index ? withKey(e, 'access_rule', op.tree) : e));
    return ok(
        withRegion(doc, p, path.region, withKey(region, listKey, next)),
        `access rule on ${path.kind} #${path.index} in ${path.region} = ${op.tree.rule}`,
    );
}

/* ── the region's room: payload + rules, atomically ──────────────────── */

/**
 * ⛓⛓⛓ **THE ROOM EDITOR'S ONE OP BACK** (APWORLD EDITOR HUB slice H4b).
 * `{region, payload, rules}` — replace `preset_sidecars[p][region].playable_payload`
 * AND the region's ACCESS RULES, in ONE op, so a whole sub-edit made in the
 * maze lab or the bounce editor folds away with one undo (§4's "one undo stack").
 *
 * ── ⛓ WHY THE RULES ARE A NAME → RULE MAP AND NOT A REGION ────────────
 *
 * The op could have carried the whole rebuilt region entry, and that would have
 * made it a `set-key` with extra steps: an editor could then rename a location,
 * drop an exit or re-place an item through a door whose only mandate is
 * geometry. ⛔ What an edited ROOM may move is the ACCESS RULES — the
 * document's exit TARGETS, its location NAMES and their AP placements are the
 * FILL's, and the fill is not in this document's gift. So the payload arrives
 * whole and the rules arrive as `{exits: {<exit name>: rule}, locations:
 * {<location name>: rule}}`, keyed by the names the document already holds.
 *
 * ── ⛓⛓ THE MAP IS TOTAL, IN BOTH DIRECTIONS, AND THAT IS THE REFUSAL ──
 *
 * ⛔ **A key naming nothing** is a rule for an exit/location this region does
 * not have — the derivation matched something that is not here.
 * ⛔ **A missing key** is the important one: it means THE NEW GEOMETRY NO
 * LONGER HAS a location or an exit the document names, and the fill placed an
 * item at that location. Dropping it silently would delete somebody's item
 * placement inside an op whose description says "room replaced"; the op refuses
 * BY NAME and says what is on the location.
 *
 * ⚠ Totality is checked HERE and not only in the caller, because it is the only
 * thing that makes the op safe to re-fold: an edit list replayed against a
 * document whose region has since been edited must refuse rather than write
 * rules onto the wrong names.
 *
 * ⛓ THE PAYLOAD IS COPIED AT THE DOOR — `applyRulesDocOp`'s `carried()` clones
 * the whole op before dispatch, so a room editor that keeps mutating its own
 * world object cannot write THROUGH the record. That is `set-rule-tree`'s
 * defect (see `carried`), and a room payload is a much bigger object to alias.
 */
function opReplaceRegionSidecar(doc, op) {
    const p = playerOf(op);
    const name = op.region;
    if (typeof name !== 'string' || !name.trim()) {
        return refuse('apworld: replace-region-sidecar needs a region NAME, got '
            + `${JSON.stringify(op.region)}.`);
    }
    const slotSidecars = doc?.preset_sidecars?.[p];
    const sidecar = slotSidecars?.[name];
    if (!sidecar || typeof sidecar !== 'object' || Array.isArray(sidecar)) {
        return refuse(`apworld: player ${p} has no sidecar for region "${name}", and a region `
            + 'with no sidecar entry has no room to edit. This slot\'s sidecars are '
            + `[${Object.keys(slotSidecars ?? {}).join(', ') || 'none'}].`);
    }
    if (!op.payload || typeof op.payload !== 'object' || Array.isArray(op.payload)) {
        return refuse('apworld: a room payload is an object (the substrate\'s own serialized '
            + `world), got ${Array.isArray(op.payload) ? 'an array' : JSON.stringify(op.payload)}.`);
    }
    const region = regionsOf(doc, p)[name];
    if (!region) {
        return refuse(`apworld: no region "${name}" in \`regions.${p}\` — the sidecar names a `
            + 'region the document does not carry, so there are no rules to move.');
    }
    const rules = op.rules;
    if (!rules || typeof rules !== 'object' || Array.isArray(rules)
        || !isNameMap(rules.exits) || !isNameMap(rules.locations)) {
        return refuse('apworld: replace-region-sidecar needs `rules` as '
            + '`{exits: {<exit name>: rule}, locations: {<location name>: rule}}` — the names '
            + `the DOCUMENT holds, got ${JSON.stringify(rules)}.`);
    }

    const exits = region.exits ?? [];
    const locations = region.locations ?? [];
    for (const [what, list] of [['exit', exits], ['location', locations]]) {
        const seen = new Set();
        for (const e of list) {
            if (seen.has(e?.name)) {
                return refuse(`apworld: region "${name}" holds two ${what}s named `
                    + `"${e.name}", and a name → rule map cannot address either of them. `
                    + 'Rename one first.');
            }
            seen.add(e?.name);
        }
    }

    const missing = [
        ...exits.filter((e) => !(e?.name in rules.exits))
            .map((e) => `exit "${e?.name}" (→ ${e?.connected_region || 'nowhere'})`),
        ...locations.filter((l) => !(l?.name in rules.locations))
            .map((l) => `location "${l?.name}"`
                + (l?.item?.name ? ` (the fill placed "${l.item.name}" there)` : '')),
    ];
    if (missing.length) {
        return refuse(`apworld: the edited room of "${name}" no longer has ${missing.length} `
            + `thing(s) the document names — ${missing.join('; ')}. ⛔ REFUSED rather than `
            + 'dropped: this document is FILLED, and a location that disappears takes an item '
            + 'placement with it. Edit the geometry back, or delete them in the Regions tab '
            + 'first (which is a different op, and one undo of its own).');
    }
    const strayExits = Object.keys(rules.exits).filter((k) => !exits.some((e) => e?.name === k));
    const strayLocs = Object.keys(rules.locations)
        .filter((k) => !locations.some((l) => l?.name === k));
    if (strayExits.length || strayLocs.length) {
        return refuse(`apworld: the rules for "${name}" name things this region does not have — `
            + `${[...strayExits.map((k) => `exit "${k}"`), ...strayLocs.map((k) => `location "${k}"`)]
                .join('; ')}. An edited room may move ACCESS RULES; adding an exit or a `
            + 'location to a filled document is `add-exit` / `add-location`, with an AP id and '
            + 'a pool entry of its own.');
    }

    const withRules = (list, map) => list.map((e) => withKey(e, 'access_rule', map[e.name]));
    const nextRegion = withKey(
        withKey(region, 'exits', withRules(exits, rules.exits)),
        'locations', withRules(locations, rules.locations),
    );
    const next = withRegion(
        setPath(doc, ['preset_sidecars', p, name, 'playable_payload'], op.payload),
        p, name, nextRegion,
    );
    return ok(next, `region ${name}: room replaced (${exits.length} exit rule`
        + `${exits.length === 1 ? '' : 's'}, ${locations.length} location rule`
        + `${locations.length === 1 ? '' : 's'})`);
}

/** ⛓ A `{name: rule}` map — an object, and never an array. */
const isNameMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * ⛓ What a raw sidecar save leaves exactly as it was — the clause
 * `set-region-sidecar`'s description ends with, EXPORTED so the panel's rows
 * assert the sentence the op wrote rather than a copy of it typed there.
 */
export const SIDECAR_NOT_REDERIVED =
    'access rules, location names and derived payload fields NOT re-derived';

/**
 * ⛓⛓⛓ **THE RAW ENTRY SAVE** (PRESET SIDECARS slice S1). `{region, entry}` —
 * replace `preset_sidecars[p][region]` with `entry`, the WHOLE entry (⚖ user,
 * 2026-09-10, Q3 A: `substrate`, `render_hint`, `grid_cell`, `biome`, …, and
 * `playable_payload`), and touch NOTHING else: not the region's access rules,
 * not its locations, not `regions[p]`, not another slot's sidecars.
 *
 * ── ⛓⛓ WHY IT RE-DERIVES NOTHING ────────────────────────────────────
 *
 * ⚖ Q1 C: a raw save writes the entry alone; re-deriving rules from a payload
 * is a SEPARATE button (the S2 rung). Re-derivation exists only where a
 * substrate declares a `regionRoundTrip`, and there it is the baseline
 * machinery `replace-region-sidecar` rides on, which moves only the rules it
 * proved it authored. A raw save that silently ran it would move rules the
 * reader never touched, and for five of the seven substrates there is nothing
 * to run. So the op says what it did NOT do — the description ends with
 * `SIDECAR_NOT_REDERIVED` — and the region's `Edit ▸` is re-asked against the
 * new payload (the panel's verdict cache is keyed on the record, so any
 * applied op invalidates it). A hand-edited payload the substrate's serializer
 * no longer reproduces is then REFUSED by that door's baseline check, which is
 * the honest outcome: the door would otherwise rewrite the region behind you.
 *
 * ── ⛔ IT REPLACES AN ENTRY; IT NEVER CREATES ONE ─────────────────────
 *
 * A region with no sidecar entry has no ROOM, and this op keeps it roomless:
 * refused by name, listing the slot's entries. A room needs a substrate that
 * generated it, and minting a bare `{substrate}` for a classic AP region would
 * hand the play-time host a region it has no payload for. Whether a CREATE op
 * is wanted at all is a ⚖ for the replan (plan §12).
 *
 * ── ⛓ WHAT IS REFUSED, AND WHAT IS DELIBERATELY NOT ───────────────────
 *
 * Refused by name: no region name; no entry for that region in this slot; an
 * `entry` that is not an object; a missing or non-string `substrate` (the
 * schema's own `required` — the host loads the room BY it); a
 * `playable_payload` that is present and not an object. ⛔ The payload's INSIDE
 * is not read: it is OPAQUE to `rules.schema.json` and belongs to the
 * substrate, and ⚖ Q2 (round two) makes a breaking edit the reader's to repair
 * — naming what no longer fits is a validity REPORT's job (the V0 rung), not a
 * refusal here. The panel additionally runs the whole-document schema veto on
 * the op before it reaches the session (`_schemaErrorsAddedBy`), exactly as
 * the Document tab's whole-slot Save does, so `grid_cell`'s `{gx, gy}` and the
 * rest of the entry's declared shape are vetted there, by path.
 *
 * ⛓ APWORLD SUBSTRATE CHANGE R2 — an optional `provenance` object says how the
 * entry came to be (the hub's Generate lands the worker's RESULT this way, plan
 * §9.3, with `{op: 'regenerate-region-sidecar', substrate, seed, regionParams,
 * size, freeItems, ms}`); refused by name when it is not an object,
 * named in the description, and never written into the document.
 *
 * ⛓ library-room-rules1 — an optional `rules` (`roomRules.js`: `{exits, locations}`, by the document's names, total)
 * is written with the entry: a placed library room brings its own rules (⚖ the maintainer 2026-12-20,
 * fe3c76fb-6f54-4449-a09c-3c240f2c03ff), and one Undo takes back both. The description then says which rules changed.
 *
 * ⛓ THE ENTRY IS COPIED AT THE DOOR — `applyRulesDocOp`'s `carried()` clones
 * the whole op before dispatch, so a JSON widget that keeps mutating the object
 * it parsed cannot write THROUGH the record (`set-rule-tree`'s defect).
 */
function opSetRegionSidecar(doc, op) {
    const p = playerOf(op);
    const name = op.region;
    if (typeof name !== 'string' || !name.trim()) {
        return refuse('apworld: set-region-sidecar needs a region NAME, got '
            + `${JSON.stringify(op.region)}.`);
    }
    const slotSidecars = doc?.preset_sidecars?.[p];
    const current = slotSidecars?.[name];
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
        return refuse(`apworld: player ${p} has no sidecar entry for region "${name}". `
            + '⛔ set-region-sidecar REPLACES an entry and never CREATES one — a region with '
            + 'no room stays roomless, because a room needs the substrate that generated it. '
            + `This slot's sidecars are [${Object.keys(slotSidecars ?? {}).join(', ') || 'none'}].`);
    }
    const entry = op.entry;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return refuse(`apworld: a sidecar entry is an object ({substrate, playable_payload, …}), `
            + `got ${entry === undefined ? 'nothing' : describeValue(entry)}.`);
    }
    if (typeof entry.substrate !== 'string') {
        return refuse('apworld: a sidecar entry needs `substrate` as a string — the schema\'s '
            + 'own `required`, and the id the play-time host loads the room with — got '
            + `${entry.substrate === undefined ? 'none' : describeValue(entry.substrate)}.`);
    }
    const hasPayload = Object.prototype.hasOwnProperty.call(entry, 'playable_payload');
    const payload = entry.playable_payload;
    if (hasPayload && (!payload || typeof payload !== 'object' || Array.isArray(payload))) {
        return refuse('apworld: `playable_payload` is the substrate\'s own serialized world, an '
            + `object — got ${describeValue(payload)}.`);
    }
    const prov = op.provenance;
    if (prov !== undefined && (!prov || typeof prov !== 'object' || Array.isArray(prov))) {
        return refuse('apworld: `provenance` says how an entry came to be — an object '
            + `({op, substrate, seed, …}), got ${describeValue(prov)}.`);
    }
    // ⛓ S1 — a per-region Generate DECLARES the library items its realiser was
    //   handed free (the pipeline's `grantedLibraryItems`), in the SAME op.
    const grants = op.grants;
    if (grants !== undefined && (!isPlainObj(grants) || !Array.isArray(grants.starting))) {
        return refuse('apworld: `grants` is {items: {name: def}, starting: [names]} — the library items the '
            + `realiser was handed free — got ${describeValue(grants)}.`);
    }
    if (grants) {
        const bad = grantsRefusal(doc, p, grants.starting, grants.items);
        if (bad) return refuse(bad);
    }
    const placed = op.rules === undefined ? { doc } : withLibraryRoomRules(doc, p, name, op.rules);
    if (placed.error) return refuse(placed.error);
    const n = hasPayload ? Object.keys(payload).length : 0;
    const next = setPath(placed.doc, ['preset_sidecars', p, name], entry);
    return ok(grants ? withGrants(next, p, grants.starting, grants.items) : next,
        `region ${name}: sidecar entry replaced (${hasPayload
            ? `${n} payload key${n === 1 ? '' : 's'}` : 'no payload'}) — ${
            placed.changed ? roomRulesClause(placed.changed) : SIDECAR_NOT_REDERIVED}`
        + (prov ? provenanceClause(prov) : '')
        + (grants ? ` — ${grantsClause(grants.starting)}` : ''));
}

/** The document with a library room's rules on region `name`: `{doc, changed}`, or `{error}`. */
function withLibraryRoomRules(doc, p, name, rules) {
    const region = regionsOf(doc, p)[name];
    if (!region) return { error: `apworld: no region "${name}" in \`regions.${p}\`, so the room's rules have no place to go.` };
    const error = roomRulesRefusal(name, region, rules);
    if (error) return { error };
    const { region: next, changed } = withRoomRules(region, rules);
    return { doc: changed.length ? withRegion(doc, p, name, next) : doc, changed };
}

/** ⛓ The clause a `provenance` adds to `set-region-sidecar`'s description.
 *  EXPORTED for the rows. */
export const SIDECAR_REGENERATED_AS = 'regenerated as';

/**
 * ⛓ `— regenerated as \`bounce\` (seed 3, 1.2 s)` for a `regenerate-region-sidecar`
 * provenance; `— from \`<op>\`` for any other. ⛔ The provenance is RECORDED in
 * the op and never written into the document: the op writes the entry alone.
 */
function provenanceClause(prov) {
    if (prov.op !== 'regenerate-region-sidecar') {
        return ` — from \`${typeof prov.op === 'string' ? prov.op : describeValue(prov.op)}\``;
    }
    const bits = [];
    if (prov.source?.kind === REGION_SOURCE_KINDS.LIBRARY) bits.push(librarySourceLabel(prov.source));
    if (Number.isInteger(prov.seed)) bits.push(`seed ${prov.seed}`);
    if (Number.isFinite(prov.ms)) bits.push(`${(prov.ms / 1000).toFixed(1)} s`);
    return ` — ${SIDECAR_REGENERATED_AS} \`${prov.substrate}\`${bits.length ? ` (${bits.join(', ')})` : ''}`;
}

/* ── the payload regenerated (APWORLD SUBSTRATE CHANGE R0) ────────────── */

/**
 * ⛓ What a Generate leaves exactly as it was — the clause its description ends
 * with. (A library room brings its own rules: `roomRules.roomRulesClause`.) EXPORTED so the rows assert the sentence the op wrote.
 */
export const REGENERATE_RULES_UNCHANGED = 'access rules and location names unchanged';

/** ⛓ The re-link clause's verb (`N exits re-linked`). EXPORTED for the rows. */
export const REGENERATE_RELINKED = 're-linked';

/** ⛓ The no-entry refusal's law — S1's, in this op's name. EXPORTED for the rows. */
export const REGENERATE_NEVER_CREATES = '⛔ regenerate-region-sidecar REPLACES an entry and never '
    + 'CREATES one — a region with no room stays roomless, because a room needs the substrate '
    + 'that generated it.';

/**
 * ⛓ The clause a regeneration adds when it strands siblings that pointed at a
 * value the OLD payload hosted (`regionRegenerate.strandedReferences`): named,
 * never repaired. EXPORTED for the rows.
 */
export const REGENERATE_STRANDED = 'now point at a value no entry in the slot carries';

/** ⛓ The clause a regeneration adds when a one-exit-per-side target moved
 *  colliding exits off their old side. EXPORTED for the rows. */
export const REGENERATE_SIDES_REASSIGNED = 'one exit per side — the realiser assigned';

/** ⛓ The seed refusal's reason. EXPORTED for the rows. */
export const REGENERATE_SEED_REQUIRED = 'the op is replayable only because its seed is IN the op';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * ⛓ Why a registered target cannot rebuild a region here, from the entry's own
 * slots — ⛔ no substrate is named in this source.
 */
function noRealiserSentence(id, facts) {
    const head = `\`${id}\` has no per-region realiser — its registry entry declares neither `
        + '`generateRegionCore` nor `generateZoneForSpecs`/`generateZoneForSpecsGen`';
    if (facts.zoneCount != null && facts.extractsZoneRules) {
        return `${head}. It is pre-built by reference — its zones come from a dataset index `
            + `(\`zoneCount\` ${facts.zoneCount}, \`extractZoneRules(zoneIdx)\`) through the spiral, `
            + 'not from this region\'s rules; selecting a zone is a later rung.';
    }
    return `${head}. Its regions are pre-built by reference (compiled from another source by `
        + 'the pipeline), not from this region\'s rules; selecting an existing region is a later rung.';
}

/**
 * ⛓⛓⛓ **REBUILD ONE REGION'S PAYLOAD FOR A SUBSTRATE** (APWORLD SUBSTRATE CHANGE
 * R0; plan §2.1, ⚖ user 2026-09-23). `{player, region, substrate?, seed,
 * regionParams?, size?, freeItems?}` — `substrate` absent is the
 * RE-ROLL (the entry's own); `seed` is REQUIRED, because the op is replayable
 * only when the randomness is in the op. The rest default as
 * `regionRegenerate.js` says (the target's params hooks, top-down's free-item
 * rule, ⚖ Q4's size rule).
 *
 * ⚠ A payload may HOST a value its siblings reference (a descriptor's
 * `references`); the new one hosts nothing, so those siblings are stranded and
 * the description NAMES them after the unchanged-clause — reported, never
 * repaired (M3's law; the report's `REF_UNRESOLVED` says the same).
 *
 * ⛔ **WHAT IT WRITES:** `preset_sidecars[p][region]` and NOTHING else — the
 * access rules are the spec's, the location names ride into the payload
 * verbatim, and a neighbour's `targetExitId` still names an exit id the spec
 * kept. The envelope keeps `grid_cell`; `substrate`, `render_hint`,
 * `playable_payload`, `biome?`, `grow_telemetry?` are the serialiser's.
 *
 * Refused by name: no region name; no sidecar entry (it never CREATES one);
 * the region missing from `regions[p]` (the spec is its rules); a seed that is
 * not an integer; a target that is not registered, cannot be played
 * (`deserializeWorld`), or has no realiser; a region with more exits than sides
 * for a target that holds one exit per side; malformed optional fields; and the
 * realiser THROWING — its message verbatim, with the items that rode free.
 * ⚠ The panel's `_saveRegionSidecar` veto chain is not this op's (R2 wires it).
 */
/* ── a region's CONTENT replaced by a zone (APWORLD SUBSTRATE CHANGE R5b) ─ */

/** ⛓ The clause a `replace-region-content` provenance adds. EXPORTED for the rows. */
export const ZONE_EXTRACTED_IN = 'zone extracted in';

/**
 * ⛓⛓⛓ `{player, region, source: {kind: 'zone', substrate, zoneIdx, zone?}, provenance?}`
 * — ONE op, ONE undo: the region's locations, the items and pool they need, the
 * canonical placements and the sidecar entry, together (`regionContent.js` holds
 * the cascade and every sentence it refuses with).
 *
 * ⛔ `source.zone` is the zone channel's answer, INLINED: the page lands the op
 * with it (computed in the generation worker) and a refold never installs. An op
 * WITHOUT it computes it here (Node, the worker, the control) — and the RESOLVED
 * op records what was computed, so the record replays pure from then on.
 */
function opReplaceRegionContent(doc, op) {
    const p = String(playerOf(op));
    const src = op.source;
    if (!src || typeof src !== 'object' || Array.isArray(src) || src.kind !== REGION_SOURCE_KINDS.ZONE) {
        return refuse(`apworld: ${REPLACE_REGION_CONTENT_OP} takes \`source: {kind: '${REGION_SOURCE_KINDS.ZONE}', `
            + `substrate, zoneIdx, zone?}\` — got ${src === undefined ? 'none' : describeValue(src)}. `
            + `(${ZONE_PAGE_NEVER_EXTRACTS}.)`);
    }
    const prov = op.provenance;
    if (prov !== undefined && (!prov || typeof prov !== 'object' || Array.isArray(prov))) {
        return refuse('apworld: `provenance` says how the content came to be — an object '
            + `({op, substrate, zoneIdx, ms}), got ${describeValue(prov)}.`);
    }
    const args = { doc, player: p, region: op.region, substrate: src.substrate, zoneIdx: src.zoneIdx };
    const res = src.zone === undefined
        ? replaceRegionContentFromZone(args)
        : applyZoneContent({ ...args, zone: src.zone });
    if (!res.ok) return refuse(res.why);
    const description = describeZoneReplacement({ region: op.region, substrate: src.substrate, zoneIdx: src.zoneIdx, res })
        + (prov && Number.isFinite(prov.ms) ? ` — ${ZONE_EXTRACTED_IN} the generation worker (${Math.round(prov.ms)} ms)` : '');
    const resolved = src.zone === undefined ? { ...op, source: { ...src, zone: res.zone } } : op;
    return ok(res.doc, description, undefined, resolved);
}

function opRegenerateRegionSidecar(doc, op) {
    const refusal = regenerateOpRefusal(doc, op);
    if (refusal) return refuse(refusal);
    const p = playerOf(op);
    const substrate = op.substrate ?? doc.preset_sidecars[p][op.region].substrate;
    const res = regenerateRegionEntry({
        doc, player: p, region: op.region, substrate, seed: op.seed,
        regionParams: op.regionParams, size: op.size, freeItems: op.freeItems,
        ...(op.source !== undefined ? { source: op.source } : {}),
    });
    if (!res.ok) return refuse(regenerateRealiserRefusal({ region: op.region, substrate, res }));
    const placed = res.rules ? withLibraryRoomRules(doc, p, op.region, res.rules) : { doc };
    if (placed.error) return refuse(placed.error);
    return ok(setPath(placed.doc, ['preset_sidecars', p, op.region], res.entry),
        describeRegeneration({ region: op.region, substrate, seed: op.seed, res }));
}

/**
 * ⛓⛓ **EVERY REFUSAL `regenerate-region-sidecar` CAN NAME BEFORE THE REALISER
 * RUNS** — the op's own, EXPORTED so the hub's Region generation form (R2) asks
 * the op's question without running a realiser that may never return (trap
 * 1393): the form prints this sentence and draws no Generate. `null` = the op
 * would hand the region to the realiser.
 *
 * @returns {string|null}
 */
export function regenerateOpRefusal(doc, op) {
    const p = playerOf(op);
    const name = op.region;
    if (typeof name !== 'string' || !name.trim()) {
        return 'apworld: regenerate-region-sidecar needs a region NAME, got '
            + `${JSON.stringify(op.region)}.`;
    }
    const slotSidecars = doc?.preset_sidecars?.[p];
    const current = slotSidecars?.[name];
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
        return `apworld: player ${p} has no sidecar entry for region "${name}". `
            + `${REGENERATE_NEVER_CREATES} This slot's sidecars are `
            + `[${Object.keys(slotSidecars ?? {}).join(', ') || 'none'}].`;
    }
    if (!Object.hasOwn(regionsOf(doc, p), name)) {
        return `apworld: region "${name}" has a sidecar entry but no region in player ${p}'s `
            + '`regions` — a regenerated room is built FROM the region\'s exits, locations and '
            + 'access rules, and there are none to build it from.';
    }
    const sourceRefusal = regenerateSourceRefusal(op.source);
    if (sourceRefusal) return sourceRefusal;
    const library = op.source?.kind === REGION_SOURCE_KINDS.LIBRARY;
    if (library && op.seed !== undefined && op.seed !== null) {
        return `apworld: a library entry is captured geometry and draws no randomness, so a seed means `
            + `nothing to it — ${REGENERATE_LIBRARY_NO_SEED} (got seed ${describeValue(op.seed)}). `
            + 'Drop `seed`, or Generate instead.';
    }
    if (!library && !Number.isInteger(op.seed)) {
        return 'apworld: regenerate-region-sidecar needs `seed` as a whole number — '
            + `${REGENERATE_SEED_REQUIRED} — got ${op.seed === undefined ? 'none' : describeValue(op.seed)}.`;
    }
    const substrate = op.substrate ?? current.substrate;
    if (typeof substrate !== 'string' || !substrate) {
        return 'apworld: regenerate-region-sidecar needs a target `substrate` id, got '
            + `${describeValue(substrate)}.`;
    }
    const facts = regenerateTargetFacts(substrate);
    if (!facts.registered) {
        return `apworld: no module registers substrate "${substrate}" here, so nothing can `
            + 'build a payload for it. Load its library first, or pick a registered substrate.';
    }
    if (!facts.playable) {
        return `apworld: substrate "${substrate}" declares no \`deserializeWorld\` / `
            + '`serializeWorld` pair, so a payload built for it could be neither played nor written.';
    }
    if (library) {
        const refusal = librarySourceRefusal(doc, p, name, substrate, facts, op.source.entry);
        if (refusal) return refusal;
    } else if (!facts.kind) return `apworld: ${noRealiserSentence(substrate, facts)}`;
    const nExits = (regionsOf(doc, p)[name].exits ?? []).length;
    if (facts.sideKeys && nExits > facts.sides) {
        return `apworld: region "${name}" has ${plural(nExits, 'exit')}, and \`${substrate}\` holds ONE exit `
            + `per side (its \`exitSides\` keys ${facts.sideKeys.map((k) => `\`${k}\``).join(', ')} by side) — `
            + `${facts.sides} at most. Pick a target whose sides can share, or remove exits first.`;
    }
    const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    if (op.regionParams !== undefined && !isObj(op.regionParams)) {
        return `apworld: \`regionParams\` is an object, got ${describeValue(op.regionParams)}.`;
    }
    if (op.size !== undefined && !(isObj(op.size) && Number.isInteger(op.size.width)
        && Number.isInteger(op.size.height) && op.size.width > 0 && op.size.height > 0)) {
        return 'apworld: `size` is {width, height} in whole tiles, got '
            + `${describeValue(op.size)}.`;
    }
    if (op.freeItems !== undefined && !(Array.isArray(op.freeItems)
        && op.freeItems.every((n) => typeof n === 'string'))) {
        return `apworld: \`freeItems\` is a list of item names, got ${describeValue(op.freeItems)}.`;
    }
    return null;
}

/** ⛓ The seed refusal for a library source — why a number would lie. EXPORTED for the rows. */
export const REGENERATE_LIBRARY_NO_SEED = 'the record replays from the inlined entry alone';

/** ⛓ The library source's clauses. EXPORTED for the rows and the form. */
export const REGENERATE_FROM_LIBRARY = 'from library entry';
export const REGENERATE_SURPLUS_DROPPED = 'the document has no location for, dropped';
export const REGENERATE_LIBRARY_NEEDS_HOOK = 'declares no `instantiateLibraryEntryForSpecs`';

/**
 * ⛓ `source` is absent (Generate — R0's path), or `{kind: 'library',
 * library_id, entry_id, entry}` with the entry INLINED (so the record replays
 * without a fetch). Every other shape is refused by name.
 */
function regenerateSourceRefusal(source) {
    if (source === undefined) return null;
    const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    if (!isObj(source)) {
        return 'apworld: `source` says where the region\'s data comes from — an object '
            + `({kind: '${REGION_SOURCE_KINDS.LIBRARY}', library_id, entry_id, entry}) or nothing, got `
            + `${describeValue(source)}.`;
    }
    if (source.kind === REGION_SOURCE_KINDS.ZONE) {
        return `apworld: a \`${REGION_SOURCE_KINDS.ZONE}\` source replaces the region's CONTENT — its locations, `
            + `items and placements — which is \`${REPLACE_REGION_CONTENT_OP}\`, not a payload regenerate.`;
    }
    if (source.kind !== REGION_SOURCE_KINDS.LIBRARY) {
        return `apworld: \`source.kind\` ${describeValue(source.kind)} is not a source this op knows — `
            + `\`${REGION_SOURCE_KINDS.LIBRARY}\`, or no \`source\` to generate.`;
    }
    if (!isObj(source.entry)) {
        return 'apworld: a library source carries its ENTRY inline (`source.entry`, the pack\'s '
            + `{entry_id, substrate, payload, location_slots, …}) so the record replays without a fetch — got `
            + `${source.entry === undefined ? 'none' : describeValue(source.entry)}.`;
    }
    if (typeof source.library_id !== 'string' || !source.library_id
        || typeof source.entry_id !== 'string' || !source.entry_id) {
        return 'apworld: a library source names its pack and entry (`library_id`, `entry_id` as strings) '
            + `— got ${describeValue(source.library_id)} / ${describeValue(source.entry_id)}.`;
    }
    return null;
}

/**
 * ⛓ What a library entry cannot do for `region` → `substrate`, BEFORE the
 * hook runs: a target without the hook; an entry of another substrate; more
 * document locations than the entry's captured slots (a zone hook says so
 * too; a tile hook would fill — here it is refused first, for every target).
 */
function librarySourceRefusal(doc, p, region, substrate, facts, entry) {
    if (!facts.offersLibrary) {
        return `apworld: \`${substrate}\` ${REGENERATE_LIBRARY_NEEDS_HOOK} — its registry entry cannot `
            + 'instantiate a captured library entry for a region. Generate instead.';
    }
    if (entry.substrate !== substrate) {
        return `apworld: library entry \`${entry.name ?? entry.entry_id}\` is a \`${entry.substrate}\` room, `
            + `and the target is \`${substrate}\` — pick an entry of the target's own substrate.`;
    }
    // What a placed copy would lose (⚖ the maintainer 2026-12-19), before what the region needs: no region can use the room.
    const loss = libraryEntryLossOf(substrate, entry);
    if (loss) return libraryEntryLossSentence(entry, loss, LOSS_PLACES.editor);
    const nLocs = (regionsOf(doc, p)[region].locations ?? []).length;
    if (!Number.isInteger(entry.location_slots) || nLocs > entry.location_slots) {
        return `apworld: region "${region}" has ${plural(nLocs, 'location')}, and library entry `
            + `\`${entry.name ?? entry.entry_id}\` captured ${Number.isInteger(entry.location_slots)
                ? plural(entry.location_slots, 'slot') : 'no `location_slots`'} — each document location `
            + 'needs a captured slot. Pick an entry with more slots, or Generate.';
    }
    // ⛓ R6 — the hook's own openings/portals refusal, asked BEFORE it runs
    //   (the entry's declared `libraryEntryRefusal`, over the ctx the op hands
    //   the hook): the picker disables the entry in the hook's own words, and
    //   the op refuses it here rather than at the realiser.
    const hook = libraryEntryPrecheck(doc, p, region, substrate, entry);
    if (hook) {
        return `apworld: library entry \`${entry.name ?? entry.entry_id}\` cannot serve region "${region}" — `
            + `${hook}. Pick an entry with more openings, or Generate.`;
    }
    return null;
}

/**
 * ⛓ The free-item clause — or nothing when the target hosts surplus exits
 * natively under the params it was asked with (`res.hostsSurplus`): the items
 * are then granted to the realiser but never drift an exit, so "rode free"
 * would name a device that did not run (plan §7.7 ⚖ #5, RULED 2026-09-23).
 */
function freeItemsClause(res, verb, { list = false } = {}) {
    if (res.hostsSurplus) return '';
    const names = list && res.freeItems.length ? ` [${res.freeItems.join(', ')}]` : '';
    return `${plural(res.freeItems.length, 'item')} ${verb}${names}`;
}

/**
 * ⛓ The starting-inventory clauses (R3, plan §9.2): the spec hands the realiser
 * each rule with `starting_items[p]` OWNED (`buildDocumentRegionSpec` →
 * `ruleWithOwned`), so a rule the starting inventory satisfies is built open
 * and one it only shortens is built on what is left. `regions[p]` keeps every
 * rule as written. EXPORTED for the rows and the hub's answer.
 */
export const REGENERATE_SATISFIED_BY_START = 'treated as satisfied by the starting inventory';
export const REGENERATE_NARROWED_BY_START = 'narrowed by the starting inventory';

/**
 * ⛓ `2 rules treated as satisfied by the starting inventory [Right arrow] (exit
 * X, location Y)` and/or `1 rule narrowed by …` — '' when the starting inventory
 * rewrote no rule of this region.
 */
export function startingInventoryClause(spec) {
    const rows = spec?.rulesSatisfiedByStart ?? [];
    if (!rows.length) return '';
    const isTrue = (r) => r?.rule === 'True_';
    const sat = rows.filter((r) => isTrue(r.after)).map((r) => r.endpoint);
    const nar = rows.filter((r) => !isTrue(r.after)).map((r) => r.endpoint);
    const held = [...new Set(spec.startingItems ?? [])].join(', ');
    const parts = [];
    if (sat.length) parts.push(`${plural(sat.length, 'rule')} ${REGENERATE_SATISFIED_BY_START} [${held}] (${sat.join(', ')})`);
    if (nar.length) {
        parts.push(`${plural(nar.length, 'rule')} ${REGENERATE_NARROWED_BY_START}${sat.length ? '' : ` [${held}]`} `
            + `(${nar.join(', ')})`);
    }
    return parts.join('; ');
}

/** ⛓ The free-item clause's verbs. EXPORTED for the rows. */
export const REGENERATE_RODE_FREE = 'rode free';
export const REGENERATE_RIDING_FREE = 'riding free';

/**
 * ⛓ The op's answer when the REALISER throws — its message verbatim, and the
 * items that rode free (unless the target hosts surplus exits natively).
 * EXPORTED: the hub's worker flow prints the same sentence for the same result.
 */
export function regenerateRealiserRefusal({ region, substrate, res }) {
    if (res.source?.kind === REGION_SOURCE_KINDS.LIBRARY) {
        if (res.unsaid) {
            return `apworld: library entry "${res.source.name ?? res.source.entry_id}" does not say what every ${res.unsaid} needs, `
                + `so region "${region}" can't take its rules from it. Pick another entry, or Generate.`;
        }
        return `apworld: \`${substrate}\`'s ${librarySourceLabel(res.source)} refused region "${region}": ${res.threw}.`;
    }
    const free = freeItemsClause(res, REGENERATE_RIDING_FREE, { list: true });
    const start = startingInventoryClause(res.spec);
    const withs = [free, start].filter(Boolean).join('; ');
    return `apworld: the \`${substrate}\` realiser refused region "${region}": ${res.threw}`
        + `${withs ? ` — with ${withs}` : ''}.`;
}

/**
 * ⛓⛓ **THE OP'S DESCRIPTION, FROM A RESULT** — `regenerateRegionEntry`'s
 * `{entry, freeItems, hostsSurplus, exitsRelinked, spec, stranded}`. EXPORTED:
 * the hub's worker flow lands `set-region-sidecar` with the entry the worker
 * computed (plan §9.3 — the RESULT is recorded, not the pure op) and answers
 * with this sentence, so the two roads cannot describe one result differently.
 */
export function describeRegeneration({ region, substrate, seed, res }) {
    if (res.source?.kind === REGION_SOURCE_KINDS.LIBRARY) return describeLibraryRegeneration({ region, substrate, res });
    const k = res.spec.exitSpecs.length;
    const l = res.spec.locationSpecs.length;
    const free = freeItemsClause(res, REGENERATE_RODE_FREE);
    const start = startingInventoryClause(res.spec);
    const stranded = res.stranded.length
        ? `; ⚠ ${res.stranded.map((x) => `${x.region}'s \`${x.field}\``).join(', ')} `
            + `${REGENERATE_STRANDED} (\`${[...new Set(res.stranded.map((x) => x.target))].join('`, `')}\` `
            + `was hosted by ${region}'s old payload)`
        : '';
    return `region ${region}: payload regenerated as \`${substrate}\` (seed ${seed}; `
        + `${plural(k, 'exit')}, ${plural(l, 'location')} carried; `
        + `${start ? `${start}; ` : ''}`
        + `${free ? `${free}; ` : ''}`
        + `${plural(res.exitsRelinked, 'exit')} ${REGENERATE_RELINKED}`
        + `${res.spec.sidesReassigned.length ? `; ${REGENERATE_SIDES_REASSIGNED} `
            + `${res.spec.sidesReassigned.join(', ')} a free side` : ''}) — ${REGENERATE_RULES_UNCHANGED}`
        + stranded;
}

/** ⛓ `library entry \`<name>\` (\`<library_id>\`)` — the one
 *  spelling of a library source in every sentence. EXPORTED for the form. */
export function librarySourceLabel(source) {
    return `${REGENERATE_FROM_LIBRARY} \`${source?.name ?? source?.entry_id}\` (\`${source?.library_id}\`)`;
}

/** ⛓ The stranded clause both descriptions end with. */
function strandedClause(region, res) {
    return res.stranded.length
        ? `; ⚠ ${res.stranded.map((x) => `${x.region}'s \`${x.field}\``).join(', ')} `
            + `${REGENERATE_STRANDED} (\`${[...new Set(res.stranded.map((x) => x.target))].join('`, `')}\` `
            + `was hosted by ${region}'s old payload)`
        : '';
}

/**
 * ⛓ The library source's description (R5a): no seed (nothing was drawn), no
 * free items (nothing drifts), no starting inventory (the rules are the room's,
 * and named where they changed), the surplus slots dropped and the openings
 * relabelled onto another wall named.
 */
function describeLibraryRegeneration({ region, substrate, res }) {
    const k = res.spec.exitSpecs.length;
    const l = res.spec.locationSpecs.length;
    return `region ${region}: payload rebuilt as \`${substrate}\` ${librarySourceLabel(res.source)} (`
        + `${plural(k, 'exit')}, ${plural(l, 'location')} carried; `
        + `${res.surplusSlots ? `${plural(res.surplusSlots, 'captured slot')} ${REGENERATE_SURPLUS_DROPPED}; ` : ''}`
        + `${res.exitsRelabelled ? `${plural(res.exitsRelabelled, 'opening')} relabelled onto a wall it was not `
            + 'captured on; ' : ''}`
        + `${plural(res.exitsRelinked, 'exit')} ${REGENERATE_RELINKED}`
        + `${res.spec.sidesReassigned.length ? `; ${REGENERATE_SIDES_REASSIGNED} `
            + `${res.spec.sidesReassigned.join(', ')} a free side` : ''}) — ${roomRulesClause(res.rulesChanged)}`
        + strandedClause(region, res);
}

/* ── the map moves (PRESET SIDECARS M2) ───────────────────────────────── */

/**
 * ⛓ The clause a move's description carries when no link turned into a
 * teleporter — ⚖ Q3 C (*"a move may turn a link into a teleporter, and the op
 * names each one"*) names the absence too. EXPORTED so the rows assert the
 * sentence the op wrote.
 */
export const NO_LINK_BECAME_TELEPORTER = 'no link became a teleporter';

/**
 * ⛓ The clause a move's description ends with when it SHRANK the map. The map's
 * size is the extent of the slot's `grid_cell`s (M0's rule — the one the Map
 * draws with, and the one a move's bounds refusal reads), so a move that empties
 * the last row or column takes that row or column off the map, and the move
 * back is then refused as outside it; Undo is the way back. Said out loud rather
 * than discovered. EXPORTED for the rows.
 */
export const MAP_SIZE_IS_THE_EXTENT = 'its size is the extent of the `grid_cell`s';

const cellStr = (c) => `(${c.gx},${c.gy})`;

/** ⛓ The links a move changed, as the description's clauses. */
function linkClauses(flips) {
    const word = (l) => (l.to.side
        ? `${l.from.region} ${SIDE_WORDS[l.from.side]} ↔ ${l.to.region} ${SIDE_WORDS[l.to.side]}`
        : `${l.from.region} ${SIDE_WORDS[l.from.side]} → ${l.to.region}`);
    const links = pairLinkFlips(flips);
    const tele = links.filter((l) => l.teleporter);
    const plain = links.filter((l) => !l.teleporter);
    const clauses = [tele.length === 0 ? NO_LINK_BECAME_TELEPORTER
        : `${tele.length} link${tele.length === 1 ? '' : 's'} became `
            + `${tele.length === 1 ? 'a teleporter' : 'teleporters'}: ${tele.map(word).join(', ')}`];
    if (plain.length) {
        clauses.push(`${plain.length} teleporter${plain.length === 1 ? '' : 's'} became `
            + `${plain.length === 1 ? 'a plain link' : 'plain links'} again: ${plain.map(word).join(', ')}`);
    }
    return clauses.join('; ');
}

/**
 * ⛓ The refusals both moves share: a region NAME that has a sidecar entry with
 * a usable `grid_cell` in this slot. Answers the region's cell, or a refusal.
 */
function mapRegion(doc, p, layout, name, opName, role = 'a region') {
    if (typeof name !== 'string' || !name.trim()) {
        return refuse(`apworld: ${opName} needs ${role} NAME, got ${JSON.stringify(name)}.`);
    }
    const slotSidecars = doc?.preset_sidecars?.[p];
    if (!slotSidecars?.[name] || typeof slotSidecars[name] !== 'object') {
        return refuse(`apworld: player ${p} has no sidecar entry for region "${name}", so it has `
            + 'no cell on the map to move. This slot\'s sidecars are '
            + `[${Object.keys(slotSidecars ?? {}).join(', ') || 'none'}].`);
    }
    if (!layout.cells.has(name)) {
        return refuse(`apworld: region "${name}" carries no usable \`grid_cell\` (got `
            + `${slotSidecars[name].grid_cell === undefined ? 'none' : JSON.stringify(slotSidecars[name].grid_cell)}), so it is not on player ${p}'s map `
            + 'and there is nothing to move.');
    }
    if (layout.clash) {
        const { a, b, cell } = layout.clash;
        return refuse(`apworld: regions "${a}" and "${b}" both sit at ${cellStr(cell)} in player `
            + `${p}'s sidecars — a map with two regions in one cell cannot say which one a move `
            + 'vacates. Give one of them its own `grid_cell` first.');
    }
    return { ok: true, cell: layout.cells.get(name) };
}

/**
 * ⛓ The write-back of one move: `grid_cell` for every region that changed
 * cell, the substrate-serialized `exits` for every payload with a flipped exit —
 * and nothing else, each written in place so every entry keeps its key order.
 */
function layoutWriteBack(doc, p, layout, change) {
    const { after, moved, flips } = layoutChange(doc, p, layout, change);
    const flagsByRegion = new Map();
    for (const f of flips) {
        if (!flagsByRegion.has(f.region)) flagsByRegion.set(f.region, new Map());
        flagsByRegion.get(f.region).set(f.exitId, f.teleporter);
    }
    let next = doc;
    for (const name of moved) {
        next = setPath(next, ['preset_sidecars', p, name, 'grid_cell'], { ...after.get(name) });
    }
    for (const [name, flags] of flagsByRegion) {
        const entry = doc.preset_sidecars[p][name];
        const res = rewriteExitFlags(entry, flags);
        if (res.unwritable) {
            return refuse(`apworld: the move changes ${flags.size} exit flag(s) of region `
                + `"${name}", but its substrate "${entry.substrate}" cannot rewrite them here — `
                + `${res.unwritable}. A payload's exits are written back in the substrate's OWN `
                + 'serialized form or not at all; load the substrate\'s module first.');
        }
        next = setPath(next, ['preset_sidecars', p, name, 'playable_payload', 'exits'], res.exits);
    }
    const was = layout.grid;
    const now = slotLayout(next, p).grid;
    const shrank = now.width !== was.width || now.height !== was.height
        ? `; the map shrinks to ${now.width}×${now.height} (it was ${was.width}×${was.height} — `
            + `${MAP_SIZE_IS_THE_EXTENT})`
        : '';
    return { ok: true, next, flips, shrank };
}

/**
 * ⛓⛓⛓ **MOVE A REGION TO AN EMPTY CELL** (PRESET SIDECARS M2 — ⚖ user,
 * 2026-09-10: *"Yes, I choose option A"*, the map moves are NATIVE hub ops).
 * `{player, region, to: {gx, gy}}` — the region by NAME, so the record survives
 * a later move.
 *
 * ⛔ **WHAT IT NEVER TOUCHES:** `regions[p]` — the region keeps every exit, every
 * `connected_region`, every rule — and every payload exit's `targetRegion` /
 * `targetExitId`. A move changes where a region SITS, never what it connects
 * to. What it writes, and why the engine's relayout is not what writes it:
 * `regionLayout.js`.
 *
 * Refused by name: no region name; no sidecar entry; no usable `grid_cell`; two
 * regions sharing a cell; a `to` that is not two whole numbers; a `to` OUTSIDE
 * the map — ⛔ a move never grows the map, whose size is the extent of the
 * slot's `grid_cell`s (M0's rule, the one the Map draws with); an OCCUPIED `to`
 * (that is a swap, and says so); a payload whose substrate cannot re-serialize
 * the exits the move flips. A move to the region's own cell is a no-op the
 * session drops, never a refusal (⚠ the header's rule).
 */
function opMoveRegion(doc, op) {
    const p = playerOf(op);
    const layout = slotLayout(doc, p);
    const at = mapRegion(doc, p, layout, op.region, 'move-region');
    if (!at.ok) return at;
    const to = op.to;
    if (!to || typeof to !== 'object' || !Number.isInteger(to.gx) || !Number.isInteger(to.gy)) {
        return refuse('apworld: move-region needs `to` as a cell {gx, gy} — two whole numbers — '
            + `got ${to === undefined ? 'none' : JSON.stringify(to)}.`);
    }
    const target = { gx: to.gx, gy: to.gy };
    const { grid } = layout;
    if (!grid.isInBounds(target)) {
        return refuse(`apworld: ${cellStr(target)} is outside player ${p}'s map, which is `
            + `${grid.width}×${grid.height} cells — the extent of its \`grid_cell\`s. ⛔ A move never `
            + 'grows the map.');
    }
    if (target.gx === at.cell.gx && target.gy === at.cell.gy) {
        return ok(doc, `region ${op.region} is already at ${cellStr(target)}`);
    }
    const occupant = occupantAt(layout, target);
    if (occupant) {
        return refuse(`apworld: ${cellStr(target)} is occupied by region "${occupant}" — a move `
            + `needs an EMPTY cell. To exchange the two, swap them (swap-regions).`);
    }
    const res = layoutWriteBack(doc, p, layout, { kind: 'move', region: op.region, to: target });
    if (!res.ok) return res;
    return ok(res.next, `Moved ${op.region} ${cellStr(at.cell)} → ${cellStr(target)}; `
        + linkClauses(res.flips) + res.shrank);
}

/**
 * ⛓⛓⛓ **SWAP TWO REGIONS' CELLS** (PRESET SIDECARS M2). `{player, a, b}` — two
 * region NAMES. Both must be on the map; everything else is `move-region`'s
 * contract: links preserved by construction, `regions[p]` untouched, the flags
 * the swap changes written in each substrate's own form and named. Swapping a
 * region with itself is a no-op, never a refusal.
 */
function opSwapRegions(doc, op) {
    const p = playerOf(op);
    const layout = slotLayout(doc, p);
    const atA = mapRegion(doc, p, layout, op.a, 'swap-regions', '`a` as a region');
    if (!atA.ok) return atA;
    const atB = mapRegion(doc, p, layout, op.b, 'swap-regions', '`b` as a region');
    if (!atB.ok) return atB;
    if (op.a === op.b) return ok(doc, `region ${op.a} swapped with itself`);
    const res = layoutWriteBack(doc, p, layout, { kind: 'swap', a: op.a, b: op.b });
    if (!res.ok) return res;
    return ok(res.next, `Swapped ${op.a} ${cellStr(atA.cell)} ↔ ${op.b} ${cellStr(atB.cell)}; `
        + linkClauses(res.flips) + res.shrank);
}

/* ── the exit-side moves (PRESET SIDECARS M3) ─────────────────────────── */

/**
 * ⛓ The word a link's end carries in an exit-side answer, and the marker of a
 * link whose two ends disagree. EXPORTED so the rows assert the sentence the op
 * wrote.
 */
export const EXIT_LINK_ONE_WAY = 'ONE-WAY';

/**
 * ⛓ The refusal clause for a substrate that declares no `exitSides` — the
 * declaration's own words (`procgenCore/exitSides.js`). EXPORTED for the rows
 * and the widget's "why".
 */
export const NO_EXIT_SIDES_DECLARED = 'its registry entry declares no `exitSides`, so the hub cannot '
    + 'say what else in the payload is keyed by side';

const sideWord = (s) => `${s} (${SIDE_WORDS[s]})`;

/**
 * ⛓ The refusals both exit-side ops share, in order: a region NAME with a
 * sidecar entry, a payload `exits` list, and a substrate whose `exitSides` the
 * registry answers. Answers `{ok, entry, exits, decl}` or a refusal.
 */
function exitSideRegion(doc, p, name, opName) {
    if (typeof name !== 'string' || !name.trim()) {
        return refuse(`apworld: ${opName} needs a region NAME, got ${JSON.stringify(name)}.`);
    }
    const slotSidecars = doc?.preset_sidecars?.[p];
    const entry = slotSidecars?.[name];
    if (!entry || typeof entry !== 'object') {
        return refuse(`apworld: player ${p} has no sidecar entry for region "${name}", so it has `
            + 'no exit to move. This slot\'s sidecars are '
            + `[${Object.keys(slotSidecars ?? {}).join(', ') || 'none'}].`);
    }
    const exits = entry.playable_payload?.exits;
    if (!Array.isArray(exits)) {
        return refuse(`apworld: region "${name}"'s payload carries no \`exits\` list, so it has no exit `
            + 'to move.');
    }
    return { ok: true, entry, exits };
}

/** ⛓ One exit of the region by id, or the refusal naming the ones it has. */
function exitById(exits, name, id, role) {
    const x = exits.find((e) => e?.exit_id === id);
    if (x) return { ok: true, exit: x };
    return refuse(`apworld: region "${name}" has no exit ${JSON.stringify(id)}${role} — its exits are `
        + `[${exits.map((e) => e?.exit_id).join(', ') || 'none'}].`);
}

/** ⛓ The declaration, or the refusal in its own words. */
function exitSidesDecl(entry, name) {
    const got = exitSidesOfSubstrate(entry.substrate);
    if (got.decl) return { ok: true, decl: got.decl };
    const why = got.unregistered ? 'no module registers it here'
        : (got.malformed ?? NO_EXIT_SIDES_DECLARED);
    return refuse(`apworld: region "${name}"'s substrate "${entry.substrate}" cannot have an exit moved `
        + `to another side — ${why}.`);
}

/**
 * ⛓⛓ The write-back of an exit-side change: the declaration's relabel of the
 * payload, then the payload's `exits` through its own serializer with the
 * moved exits' sides (and each flag whose side-law verdict changed) set on the
 * world — written as ONE `playable_payload`, in place.
 */
function exitSideWriteBack(doc, p, name, entry, decl, moves, verdicts) {
    let relabelled;
    try {
        relabelled = decl.relabel(entry.playable_payload, moves);
    } catch (err) {
        return refuse(`apworld: region "${name}"'s substrate "${entry.substrate}" refused the side `
            + `relabel — ${err.message}.`);
    }
    if (!relabelled || typeof relabelled !== 'object' || Array.isArray(relabelled)) {
        return refuse(`apworld: region "${name}"'s substrate "${entry.substrate}" answered the side `
            + `relabel with ${JSON.stringify(relabelled)}, not a payload.`);
    }
    const sideOf = new Map(moves.map((m) => [m.exitId, m.to]));
    const flagOf = new Map(verdicts.filter((v) => v.flip).map((v) => [v.exitId, !v.now]));
    const res = rewriteExits(entry, (e) => {
        if (!sideOf.has(e?.exit_id)) return;
        e.side = sideOf.get(e.exit_id);
        // ⛓ G1's law, as the engine's `relabelExitSide` applies it: a tile a
        //   pre-G1 document still carries is on the OLD side; the renderer then
        //   draws the exit by its side. (The tracked corpus carries none.)
        delete e.x;
        delete e.y;
        if (flagOf.has(e.exit_id)) e.isTeleporter = flagOf.get(e.exit_id);
    }, relabelled);
    if (res.unwritable) {
        return refuse(`apworld: region "${name}"'s substrate "${entry.substrate}" cannot rewrite its `
            + `exits here — ${res.unwritable}. A payload's exits are written back in the substrate's `
            + 'OWN serialized form or not at all; load the substrate\'s module first.');
    }
    const payload = withKey(relabelled, 'exits', res.exits);
    return { ok: true, next: setPath(doc, ['preset_sidecars', p, name, 'playable_payload'], payload) };
}

/** ⛓ The link clause of one moved exit: its state after, and whether it is one-way. */
function exitLinkClause(name, v) {
    if (!v.target) return `exit ${v.exitId} leads nowhere (no \`targetRegion\`), so no link was judged`;
    if (!v.judged) {
        return `the link to ${v.target} was not judged — region ${v.unplaced} has no cell on the map, so `
            + 'its flag is kept';
    }
    const state = (adjacent) => (adjacent ? 'adjacent' : 'a teleporter');
    let clause = `the link to ${v.target} is ${v.flip ? 'now ' : 'still '}${state(v.now)}`;
    if (v.flip) clause += ` (it was ${state(v.was)})`;
    if (!v.reciprocal) return `${clause}; ${v.target} has no exit leading back`;
    const r = v.reciprocal;
    const end = `${r.region}'s exit ${r.exitId}${SIDE_WORDS[r.side] ? ` (${SIDE_WORDS[r.side]})` : ''}`;
    if (r.teleporter === !v.now) return `${clause}; ${end} leads back as ${state(!r.teleporter)} too`;
    return `${clause} — ${EXIT_LINK_ONE_WAY}: ${end} is ${state(!r.teleporter)} (its flag is its own; `
        + 'this op does not re-judge it)';
}

/**
 * ⛓ R2 — a move onto a side other exits already hold says how many that side now
 * holds, by name (the moved exit first). Empty when the side was free.
 */
const sharedSideClause = (exits, moved, side) => {
    const others = exits.filter((e) => e !== moved && e?.side === side).map((e) => e.exit_id);
    if (others.length === 0) return '';
    return `; side ${side} now holds ${others.length + 1} exits (${[moved.exit_id, ...others].join(', ')})`;
};

const reKeyedClause = (entry, decl) => (decl.keys.length
    ? `relabelled by "${entry.substrate}"'s \`exitSides\` (the side-keyed fields it declares: ${decl.keys.join(', ')})`
    : `relabelled by "${entry.substrate}"'s \`exitSides\` (it declares no side-keyed field besides the exit's own side)`);

/**
 * ⛓⛓⛓ **MOVE AN EXIT TO ANOTHER SIDE** (PRESET SIDECARS M3 — ⚖ §5e Q1 A: M2's
 * shape, zone substrates only, no relayout). `{player, region, exitId, side}` —
 * the region by NAME (the pipeline's `move-exit-side` addresses a CELL; a hub
 * record must survive a later region move).
 *
 * WRITES `preset_sidecars[p][region].playable_payload` only: the moved exit's
 * `side` (and its `isTeleporter` iff the side law's verdict on it changed), plus
 * what the substrate's `exitSides.relabel` re-keys (`procgenCore/exitSides.js`).
 * ⛔ NEVER `regions[p]`, `grid_cell`, or any `targetRegion` / `targetExitId`: the
 * exit leads where it led; only the side it leaves by changed.
 *
 * Refused by name: no region name; no sidecar entry; no `exits` list; no such
 * exit; a side outside N/S/E/W; then — after the no-op, a move to the exit's
 * own side, which the session drops and which asks nothing of the substrate — a
 * substrate that is unregistered, declares no `exitSides` or declares a
 * malformed one; a side already carrying another exit of this region WHEN the
 * substrate's declaration keys a payload fact by side (that is a swap, and says
 * so — ⛓ PIPELINE RELAYOUT R2: where it keys nothing, `sideMayHoldAnotherExit`,
 * the exit JOINS that side and the answer counts the side's exits); a relabel
 * that throws; a substrate that cannot re-serialize.
 */
function opMoveExitSide(doc, op) {
    const p = playerOf(op);
    const name = op.region;
    const at = exitSideRegion(doc, p, name, 'move-exit-side');
    if (!at.ok) return at;
    const ex = exitById(at.exits, name, op.exitId, '');
    if (!ex.ok) return ex;
    if (!Object.hasOwn(SIDE_WORDS, op.side)) {
        return refuse(`apworld: move-exit-side needs \`side\` as one of ${Object.keys(SIDE_WORDS).join('/')}, `
            + `got ${op.side === undefined ? 'none' : JSON.stringify(op.side)}.`);
    }
    const from = ex.exit.side;
    if (from === op.side) return ok(doc, `exit ${op.exitId} of ${name} is already on side ${sideWord(from)}`);
    const d = exitSidesDecl(at.entry, name);
    if (!d.ok) return d;
    const other = at.exits.find((e) => e !== ex.exit && e?.side === op.side);
    // ⛓ PIPELINE RELAYOUT R2 — an occupied side is legal where the declaration
    //   keys nothing by side (`sideMayHoldAnotherExit`); a keyed one keeps M3's
    //   refusal, word for word.
    if (other && !sideSharingOfSubstrate(at.entry.substrate).may) {
        return refuse(`apworld: side ${sideWord(op.side)} of region "${name}" already carries exit `
            + `${other.exit_id} — moving ${op.exitId} there is a swap, and says so: `
            + `swap-exit-sides {exitA: ${op.exitId}, exitB: ${other.exit_id}}.`);
    }
    if (!Object.hasOwn(SIDE_WORDS, from)) {
        return refuse(`apworld: exit ${op.exitId} of region "${name}" carries side ${JSON.stringify(from)}, `
            + 'not one of N/S/E/W — there is no side key to move it from.');
    }
    const moves = [{ exitId: op.exitId, from, to: op.side }];
    const verdicts = exitSideVerdicts(doc, p, slotLayout(doc, p), name, moves);
    const res = exitSideWriteBack(doc, p, name, at.entry, d.decl, moves, verdicts);
    if (!res.ok) return res;
    return ok(res.next, `Moved exit ${op.exitId} of ${name} to side ${op.side} (${SIDE_WORDS[from]} → `
        + `${SIDE_WORDS[op.side]})${sharedSideClause(at.exits, ex.exit, op.side)}; `
        + `${exitLinkClause(name, verdicts[0])}; ${reKeyedClause(at.entry, d.decl)}`);
}

/**
 * ⛓⛓⛓ **SWAP THE SIDES OF TWO EXITS OF ONE REGION** (PRESET SIDECARS M3).
 * `{player, region, exitA, exitB}`. `move-exit-side`'s contract, for two exits
 * at once: the relabel is ONE simultaneous re-key (never two moves in a row),
 * each exit re-judged by the side law on its own, each answer named. Swapping
 * an exit with itself, or two exits on one side, is a no-op.
 */
function opSwapExitSides(doc, op) {
    const p = playerOf(op);
    const name = op.region;
    const at = exitSideRegion(doc, p, name, 'swap-exit-sides');
    if (!at.ok) return at;
    const a = exitById(at.exits, name, op.exitA, ' (`exitA`)');
    if (!a.ok) return a;
    const b = exitById(at.exits, name, op.exitB, ' (`exitB`)');
    if (!b.ok) return b;
    const sA = a.exit.side;
    const sB = b.exit.side;
    if (op.exitA === op.exitB || sA === sB) {
        return ok(doc, `exits ${op.exitA} and ${op.exitB} of ${name} are on one side — nothing to swap`);
    }
    const d = exitSidesDecl(at.entry, name);
    if (!d.ok) return d;
    for (const [id, s] of [[op.exitA, sA], [op.exitB, sB]]) {
        if (!Object.hasOwn(SIDE_WORDS, s)) {
            return refuse(`apworld: exit ${id} of region "${name}" carries side ${JSON.stringify(s)}, not one `
                + 'of N/S/E/W — there is no side key to swap.');
        }
    }
    const moves = [{ exitId: op.exitA, from: sA, to: sB }, { exitId: op.exitB, from: sB, to: sA }];
    const verdicts = exitSideVerdicts(doc, p, slotLayout(doc, p), name, moves);
    const res = exitSideWriteBack(doc, p, name, at.entry, d.decl, moves, verdicts);
    if (!res.ok) return res;
    return ok(res.next, `Swapped exits ${op.exitA} ↔ ${op.exitB} of ${name} (${op.exitA} ${SIDE_WORDS[sA]} → `
        + `${SIDE_WORDS[sB]}, ${op.exitB} ${SIDE_WORDS[sB]} → ${SIDE_WORDS[sA]}); `
        + `${op.exitA}: ${exitLinkClause(name, verdicts[0])}; ${op.exitB}: ${exitLinkClause(name, verdicts[1])}; `
        + reKeyedClause(at.entry, d.decl));
}

/* ── the whole document ───────────────────────────────────────────────── */

/**
 * ⛓⛓⛓ **THE RAW VIEW'S ONE OP — `{document}` REPLACES THE WHOLE RECORD**
 * (APWORLD EDITOR HUB slice H2).
 *
 * The raw view is a text editor over `JSON.stringify(record, null, 2)`, and a
 * person editing text can move any part of the document at once — rename a
 * region and add a top-level key in the same keystroke run. ⛔ There is no
 * decomposition of that into the other atomic ops, and inventing one would
 * be a diff algorithm whose output nobody typed. So the edit IS the new
 * document, recorded as one op, and one undo folds it away entirely.
 *
 * ⛓⛓ **THE VALUE IS COPIED AT THE DOOR** — `applyRulesDocOp`'s `carried()`
 * clones the whole op before dispatch, so the record and the textarea's parsed
 * object share nothing. Without that, a raw view that re-parses its own text on
 * every keystroke writes THROUGH the record: `equal(record, next)` then sees
 * two identical documents, the session reports a NO-OP for an edit that already
 * happened invisibly, and undo cannot see it either. That is the defect the
 * first browser run of B-c found on `set-rule-tree`, and this op carries a
 * WHOLE document for exactly the same reason.
 *
 * ⛔ NO SCHEMA IS READ HERE, and no `validateRules` either. This module is pure
 * and the op is a replacement, not an edit of a reference: `newValidationError`
 * differences against the document BEING REPLACED, whose errors say nothing
 * about the one arriving. The CALLER (the panel) runs `rulesJsonSchemaErrors`
 * over the candidate and refuses BY PATH before the op is ever built — the
 * `set-key` veto's shape, and for the same reason.
 *
 * ⚠ `player` is ignored on purpose: a whole document is not a slot's slice of
 * one. The panel still stamps the field (`_stampPlayer` stamps every op) and
 * the op records it, which costs nothing and keeps the edit list uniform.
 */
function opReplaceDocument(doc, op) {
    const next = op.document;
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
        return refuse('apworld: replace-document needs a rules document (a JSON object), got '
            + `${Array.isArray(next) ? 'an array' : JSON.stringify(next)}.`);
    }
    const keys = Object.keys(next);
    return ok(next, `document replaced (${keys.length} top-level key`
        + `${keys.length === 1 ? '' : 's'})`);
}

/* ── a bare slot's procgen data, initialised (APWORLD SUBSTRATE CHANGE R7) ─ */

/** ⛓ What an initialise leaves exactly as it was — the clause its description
 *  ends with. EXPORTED so the rows assert the sentence the op wrote. */
export const INITIALISE_RULES_UNCHANGED = 'location names and existing access rules unchanged';

/** ⛓ The re-initialise law, in the refusal. EXPORTED for the rows and the door. */
export const INITIALISE_BARE_ONLY = '⛔ initialise-procgen-layout lays out a BARE slot and never touches an '
    + 'entry that exists — a re-initialise is a delete of the slot\'s entries first, and the hub does not '
    + 'offer one.';

/** ⛓ The return-exit clause's words. EXPORTED for the rows. */
export const INITIALISE_RETURN_EXITS_ADDED = 'return exits added';
export const INITIALISE_RETURN_EXITS_OFF = 'return exits OFF — the rooms keep the document\'s one-way links';

/** ⛓ The unplaced clause's word. EXPORTED for the rows. */
export const INITIALISE_UNPLACED = 'unplaced';

const isPlainObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** ⛓ rules F2 — `{"<p>": …}`: a plain object whose every key is a slot id (`{}` included). */
const isSlotMap = (v) => isPlainObj(v) && Object.keys(v).every((k) => /^[0-9]+$/.test(k));

/* ── the grants an op DECLARES (APWORLD SUBSTRATE CHANGE S1) ──────────── */

/** ⛓ The grant clause's words. EXPORTED for the rows and the form. */
export const GRANTED_AS_STARTING = 'granted as starting items';

/**
 * ⛓⛓ **WHAT A GRANT MUST BE TO BE WRITTEN** — `names` (the granted library
 * items, in grant order) and `defs` (`{name: def}`, one per name, the
 * pipeline's `grantedItemDef` shape): a name the slot already DEFINES or
 * already HOLDS is not a grant (the rule never grants one, so an op that
 * carries one was composed against another document), and a def never takes
 * an id the slot already uses. `null` when the grant can be written.
 */
function grantsRefusal(doc, p, names, defs) {
    if (!Array.isArray(names) || names.some((n) => typeof n !== 'string')) {
        return `apworld: the granted items are a list of item names, got ${describeValue(names)}.`;
    }
    if (!isPlainObj(defs) || Object.keys(defs).length !== names.length
        || names.some((n) => !Object.hasOwn(defs, n))) {
        return `apworld: every granted item needs exactly one definition — names [${listNames(names)}], `
            + `definitions ${describeValue(defs)}.`;
    }
    const badDef = names.filter((n) => !isPlainObj(defs[n]) || defs[n].name !== n || !Number.isInteger(defs[n].id));
    if (badDef.length) {
        return 'apworld: a granted item\'s definition is {name, id, classification, groups} under its own name — '
            + `${listNames(badDef)} ha${badDef.length === 1 ? 's' : 've'} none.`;
    }
    const defined = names.filter((n) => doc?.items?.[p]?.[n] != null);
    if (defined.length) {
        return `apworld: player ${p} already defines ${listNames(defined)}, so ${defined.length === 1
            ? 'it is' : 'they are'} not a grant — a grant never overwrites an item definition.`;
    }
    const held = names.filter((n) => startingItemsOf(doc, p).includes(n));
    if (held.length) {
        return `apworld: player ${p} already starts with ${listNames(held)}, so ${held.length === 1
            ? 'it is' : 'they are'} not a grant.`;
    }
    const ids = new Set(Object.values(doc?.items?.[p] ?? {}).map((d) => d?.id));
    const taken = names.filter((n) => ids.has(defs[n].id));
    if (taken.length) {
        return `apworld: the granted definition(s) of ${listNames(taken)} take an item id player ${p} already `
            + `uses (${taken.map((n) => defs[n].id).join(', ')}).`;
    }
    return null;
}

/** ⛓ The grant written: a def per name into `items[p]`, the names appended to
 *  `starting_items[p]`, and one pool count each in `itempool_counts[p]` —
 *  the compile's contract (`buildRulesJson`): the pool is precollected +
 *  placed, and world_generator's pool is `itempool_counts − starting_items`.
 *  Nothing when there is nothing to grant. */
function withGrants(doc, p, names, defs) {
    if (!names.length) return doc;
    let next = withItems(doc, p, {
        ...(doc?.items?.[p] ?? {}), ...Object.fromEntries(names.map((n) => [n, defs[n]])),
    });
    const pool = { ...poolOf(doc, p) };
    for (const n of names) pool[n] = (pool[n] ?? 0) + 1;
    next = withPool(next, p, pool);
    const held = Array.isArray(doc?.starting_items?.[p]) ? doc.starting_items[p] : [];
    return withStarting(next, p, [...held, ...names]);
}

/** ⛓ `6 library items granted as starting items (Right arrow, …)`, or the none clause. */
export function grantsClause(names) {
    return names.length
        ? `${plural(names.length, 'library item')} ${GRANTED_AS_STARTING} (${listNames(names)})`
        : `no library items ${GRANTED_AS_STARTING}`;
}

/* ── loop mode on an initialise (APWORLD SUBSTRATE CHANGE S3) ──────────── */

/** ⛓ The loop-mode clause's words. EXPORTED for the rows and the form. */
export const INITIALISE_LOOP_MODE_ON = 'loop mode on';
export const INITIALISE_MANA_ON_EVERY_PAYLOAD = 'mana enabled on every payload';

/** ⛓ Two writers of one slot's `loop_costs` entry (the blocks' rule; P1a — the block is per player). */
function heldLoopCostsSentence(doc, p) {
    const held = doc?.loop_costs?.[p];
    const n = Object.keys(isPlainObj(held?.regions) ? held.regions : {}).length;
    return `apworld: player ${p} already carries a \`loop_costs\` block (${plural(n, 'region')} priced), and loop `
        + 'mode on an initialise writes one; two writers of one block would overwrite each other silently, so the '
        + 'op refuses rather than pick one. Turn loop mode off, or delete the slot\'s block on the Sidecars tab first.';
}

/**
 * ⛓⛓ **LOOP MODE NEEDS THE SLOT'S SPHERE LOG** — the op's refusal when loop mode
 * is on and neither the page (`args.sphereLog`) nor the document (`sphere_log`)
 * holds a usable one (`initialiseSphereLog`'s precedence). EXPORTED so the form
 * draws its toggle DISABLED with this very sentence (1305). `null` = a log is
 * reachable, or loop mode is off.
 */
export function initialiseSphereLogRefusal(doc, args) {
    if (args?.loopMode?.enabled !== true) return null;
    const p = String(args?.player ?? DEFAULT_PLAYER_ID);
    const log = initialiseSphereLog(doc, p, args?.sphereLog);
    if (!log.entries) {
        return 'apworld: loop mode needs the slot\'s sphere log to price its regions; none is loaded and the '
            + 'document embeds none (`sphere_log`).';
    }
    if (!log.forPlayer) {
        return `apworld: loop mode needs the slot's sphere log, and the ${log.source === SPHERE_LOG_SOURCE.PAGE ? 'loaded' : 'embedded'} `
            + `one has no entry for player ${p} — it is another document's, so it would price nothing.`;
    }
    return null;
}

/** ⛓ `; loop mode on: loop_costs written (10 regions, 24 locations), mana enabled on every payload`, or nothing. */
export function loopModeClause(loopCosts) {
    if (!isPlainObj(loopCosts)) return '';
    const r = Object.keys(isPlainObj(loopCosts.regions) ? loopCosts.regions : {}).length;
    const l = Object.keys(isPlainObj(loopCosts.locations) ? loopCosts.locations : {}).length;
    return `, ${INITIALISE_LOOP_MODE_ON}: loop_costs written (${plural(r, 'region')}, ${plural(l, 'location')}), `
        + INITIALISE_MANA_ON_EVERY_PAYLOAD;
}

/**
 * ⛓⛓ **EVERY REFUSAL `initialise-procgen-layout` CAN NAME BEFORE THE ENGINE
 * RUNS** — the op's own, EXPORTED so the hub's form prints the op's sentence
 * and draws no Generate (1305: the op is the authority, the form a courtesy).
 * `args` = `{player, substrate, gridDims, seed, backExits, bag?, loopMode?}`. `null` = the op
 * would lay the slot out. (S3: the sphere-log refusal is `initialiseSphereLogRefusal`
 * — a record's result carries its block, so only a build needs the log.)
 *
 * @returns {string|null}
 */
export function initialiseOpRefusal(doc, args) {
    const p = String(args?.player ?? DEFAULT_PLAYER_ID);
    const facts = initialiseFacts(doc, p);
    if (facts.blocker === INITIALISE_BLOCKERS.NO_REGIONS) {
        return `apworld: player ${p} has no regions in \`regions.${p}\` — there is nothing to lay out.`;
    }
    if (facts.blocker === INITIALISE_BLOCKERS.HAS_ENTRIES) {
        return `apworld: player ${p} already carries ${facts.entries} sidecar `
            + `${facts.entries === 1 ? 'entry' : 'entries'}. ${INITIALISE_BARE_ONLY}`;
    }
    if (facts.blocker === INITIALISE_BLOCKERS.MULTI_START) {
        return `apworld: player ${p} declares ${facts.declaredStarts.length} start regions (\`start_regions.${p}\` `
            + `names ${facts.declaredStarts.map((s) => `"${s}"`).join(', ')}) — the layout grows the grid outward `
            + 'from ONE start, which is also the menu; a combined menu for several is not built yet.';
    }
    if (facts.blocker === INITIALISE_BLOCKERS.NO_START) {
        return `apworld: player ${p} has no usable start region (\`start_regions.${p}\` names `
            + `${facts.declaredStart === null ? 'none' : `"${facts.declaredStart}", which is not one of its regions`}) — `
            + 'the layout grows the grid outward from the start, so it has nowhere to begin.';
    }
    if (facts.blocker === INITIALISE_BLOCKERS.HAS_METADATA) {
        return `apworld: player ${p} already carries a \`procgen_metadata\` block `
            + `(driver ${describeValue(doc.procgen_metadata?.[p]?.driver ?? null)}), and an initialise of the slot `
            + 'writes one; two writers of one block would overwrite each other silently, so the op refuses '
            + 'rather than pick one.';
    }
    if (facts.blocker === INITIALISE_BLOCKERS.ENTRANCE_RANDOMIZED) {
        const { block, er } = facts.entranceRandomized;
        return `apworld: player ${p} is entrance-randomized (${block ? `an \`entrance_randomization.${p}\` block` : 'no block'}, `
            + `${er} exit(s) carrying \`er\`) — the layout rebuilds every exit, and \`er\` and the placements name exits by `
            + 'name, so laying the slot out would drop the shuffle; re-deriving it over a new layout is not built, so the op refuses.';
    }
    const substrate = args?.substrate;
    if (typeof substrate !== 'string' || !substrate) {
        return `apworld: ${INITIALISE_OP} needs a \`substrate\` id, got ${describeValue(substrate)}.`;
    }
    const facts2 = regenerateTargetFacts(substrate);
    if (!facts2.registered) {
        return `apworld: no module registers substrate "${substrate}" here, so nothing can build `
            + 'the slot\'s payloads. Load its library first, or pick a registered substrate.';
    }
    if (!facts2.playable) {
        return `apworld: substrate "${substrate}" declares no \`deserializeWorld\` / \`serializeWorld\` `
            + 'pair, so a payload built for it could be neither played nor written.';
    }
    if (!facts2.kind) return `apworld: ${noRealiserSentence(substrate, facts2)}`;
    const dims = args?.gridDims;
    if (!(isPlainObj(dims) && Number.isInteger(dims.width) && Number.isInteger(dims.height)
        && dims.width >= 1 && dims.height >= 1)) {
        return 'apworld: `gridDims` is {width, height} in whole cells, each at least 1, got '
            + `${dims === undefined ? 'none' : describeValue(dims)}${isPlainObj(dims)
                ? ` (${describeValue(dims.width)} × ${describeValue(dims.height)})` : ''}.`;
    }
    if (!Number.isInteger(args?.seed)) {
        return `apworld: ${INITIALISE_OP} needs \`seed\` as a whole number — ${REGENERATE_SEED_REQUIRED} — `
            + `got ${args?.seed === undefined ? 'none' : describeValue(args.seed)}.`;
    }
    if (!Object.values(BACK_EXITS).includes(args?.backExits)) {
        return `apworld: \`backExits\` is one of [${Object.values(BACK_EXITS).join(', ')}], got `
            + `${describeValue(args?.backExits)}.`;
    }
    // ⛓ S2 — the settings bag is optional (a record made before S2 has none and
    //   replays as it was); when present it is an object, and a region size it
    //   carries is whole tiles, each at least 1 (the layout sizes every room by it).
    const bag = args?.bag;
    if (bag !== undefined && !isPlainObj(bag)) {
        return `apworld: ${INITIALISE_OP}'s \`bag\` (the generation settings) is an object of knobs, got `
            + `${describeValue(bag)}.`;
    }
    for (const key of Object.values(INITIALISE_SIZE_KEYS)) {
        if (bag && bag[key] !== undefined && !(Number.isInteger(bag[key]) && bag[key] >= 1)) {
            return `apworld: the bag's \`${key}\` is the region size in whole tiles, at least 1, got `
                + `${describeValue(bag[key])}.`;
        }
    }
    // ⛓ S3 — loop mode is optional (absent = off, the pre-S3 op); when present it
    //   is {enabled, regionXpEffect} with an effect the generator knows (it would
    //   silently normalise a stranger to its default — the op names it instead).
    const loopMode = args?.loopMode;
    if (loopMode !== undefined) {
        if (!isPlainObj(loopMode) || typeof loopMode.enabled !== 'boolean') {
            return `apworld: ${INITIALISE_OP}'s \`loopMode\` is {enabled, regionXpEffect}, got ${describeValue(loopMode)}.`;
        }
        if (loopMode.regionXpEffect !== undefined && !INITIALISE_XP_EFFECTS.includes(loopMode.regionXpEffect)) {
            return `apworld: loop mode's \`regionXpEffect\` is one of [${INITIALISE_XP_EFFECTS.join(', ')}], got `
                + `${describeValue(loopMode.regionXpEffect)}.`;
        }
        if (loopMode.enabled && Object.hasOwn(doc?.loop_costs ?? {}, p)) return heldLoopCostsSentence(doc, p);
    }
    return null;
}

/**
 * ⛓ What an INLINED result must hold to be written: entries for regions the
 * slot has, return exits on regions the slot has, to regions it has, under
 * names those regions do not already use; top-level blocks the document lacks.
 */
function initialiseResultRefusal(doc, p, result) {
    if (!isPlainObj(result) || !isPlainObj(result.entries) || !isPlainObj(result.procgen_metadata)
        || !Array.isArray(result.returnExits)) {
        return `apworld: ${INITIALISE_OP}'s \`result\` is {entries, procgen_metadata, returnExits, grantedItems, grantedDefs, blocks?} — `
            + `the worker's answer, inlined — got ${describeValue(result)}.`;
    }
    const regions = regionsOf(doc, p);
    const stray = Object.keys(result.entries).filter((n) => !Object.hasOwn(regions, n));
    if (stray.length) {
        return `apworld: the result has entries for ${stray.length} region(s) player ${p} does not have — `
            + `${listNames(stray)}.`;
    }
    const noSubstrate = Object.entries(result.entries)
        .filter(([, e]) => !isPlainObj(e) || typeof e.substrate !== 'string').map(([n]) => n);
    if (noSubstrate.length) {
        return `apworld: every entry needs \`substrate\` as a string — ${listNames(noSubstrate)} ha${
            noSubstrate.length === 1 ? 's' : 've'} none.`;
    }
    const added = new Map();
    for (const r of result.returnExits) {
        const name = r?.exit?.name;
        const target = r?.exit?.connected_region;
        if (!Object.hasOwn(regions, r?.region) || typeof name !== 'string' || !Object.hasOwn(regions, target)) {
            return `apworld: a return exit is {region, exit: {name, connected_region, access_rule}} between `
                + `regions player ${p} has, got ${describeValue(r)}.`;
        }
        const taken = new Set([...(regions[r.region].exits ?? []).map((e) => e?.name), ...(added.get(r.region) ?? [])]);
        if (taken.has(name)) {
            return `apworld: region "${r.region}" already has an exit named "${name}", so the return exit to `
                + `"${target}" cannot take that name.`;
        }
        added.set(r.region, [...(added.get(r.region) ?? []), name]);
    }
    // ⛓ S1 — a record made before S1 carries no grants: it replays as it was.
    const grant = grantsRefusal(doc, p, result.grantedItems ?? [], result.grantedDefs ?? {});
    if (grant) return grant;
    const blocks = result.blocks ?? {};
    if (!isPlainObj(blocks)) return `apworld: \`blocks\` is an object, got ${describeValue(blocks)}.`;
    // ⛓ rules F2: a block is the SLOT's (`doc[k][p]`, the P1a shape), so the
    //   refusal is per slot — a SECOND slot takes its own block; the same slot
    //   written twice is still two writers of one block. ⛔ A key the document
    //   holds as anything but a slot map is a document-level value: writing
    //   `[k, p]` into it would clobber it, so that is refused by name too.
    const flat = Object.keys(blocks).filter((k) => Object.hasOwn(doc, k) && !isSlotMap(doc[k]));
    if (flat.length) {
        return `apworld: the substrate asks for per-slot block(s) ${listNames(flat.map((k) => `\`${k}\``))}, which `
            + 'the document carries at the document level, not as a slot map — the op refuses rather than '
            + 'overwrite it.';
    }
    const held = Object.keys(blocks).filter((k) => Object.hasOwn(doc[k] ?? {}, p));
    if (held.length) {
        return `apworld: the substrate asks for block(s) ${listNames(held.map((k) => `\`${k}[${p}]\``))}, which `
            + `player ${p} already carries — two writers of one block would overwrite each other silently, `
            + 'so the op refuses rather than pick one.';
    }
    // ⛓ S3 — a record made before S3 (or with loop mode off) carries no block.
    const costs = result.loop_costs;
    if (costs !== undefined) {
        if (!isPlainObj(costs) || !isPlainObj(costs.regions) || !isPlainObj(costs.locations)) {
            return `apworld: \`loop_costs\` is the cost block {version, regions, locations, …}, got ${describeValue(costs)}.`;
        }
        if (Object.hasOwn(doc.loop_costs ?? {}, p)) return heldLoopCostsSentence(doc, p);
    }
    // ⛓ The block and the payloads' mana flag are ONE setting: a result with one
    //   and not the other was not built by loop mode (or not built for it).
    const unflagged = Object.entries(result.entries)
        .filter(([, e]) => isPlainObj(e.playable_payload) && (e.playable_payload.manaEnabled === true) !== (costs !== undefined))
        .map(([n]) => n);
    if (unflagged.length) {
        return costs !== undefined
            ? `apworld: the result carries \`loop_costs\` but ${listNames(unflagged)} ${unflagged.length === 1 ? 'is' : 'are'} `
                + 'built without mana — loop mode is one setting for the block and every payload.'
            : `apworld: ${listNames(unflagged)} ${unflagged.length === 1 ? 'is' : 'are'} built with mana but the result `
                + 'carries no `loop_costs` — loop mode is one setting for the block and every payload.';
    }
    return null;
}

/**
 * ⛓ A build that did not land, in the op's words (without the "nothing was …"
 * tail the op and the form each add): the realiser threw, or (S3) the loop-cost
 * generator did. ⛔ The pipeline writes an `{error, regions: {}}` marker block
 * on a generator throw so a NEW document still compiles; the hub edits an
 * existing one and can simply refuse, so it does — nothing half-built lands.
 */
export function initialiseFailureSentence(substrate, res) {
    if (res?.stage === INITIALISE_STAGES.LOOP_COSTS) {
        return `apworld: loop mode's cost generator (\`generateLoopCosts\`) threw — ${res.why}.`;
    }
    return `apworld: the \`${substrate}\` realiser threw${res?.region ? ` on region "${res.region}"` : ''} — ${res?.why}.`;
}

/**
 * ⛓⛓ **THE OP'S SENTENCE** — every number interpolated, the unplaced listed by
 * name grouped by why. EXPORTED so the hub's answer IS the op's description.
 */
export function describeInitialise({ player, substrate, gridDims, backExits, result, unplaced = [], ms }) {
    const s = result.stats ?? {};
    const placed = Number.isInteger(s.placed) ? s.placed : Object.keys(result.entries).length;
    const tele = Number.isInteger(s.teleporters) ? s.teleporters : 0;
    const back = backExits === BACK_EXITS.NONE
        ? INITIALISE_RETURN_EXITS_OFF
        : `${result.returnExits.length} ${INITIALISE_RETURN_EXITS_ADDED}`;
    const grants = grantsClause(result.grantedItems ?? []);
    const byWhy = new Map();
    for (const u of unplaced) byWhy.set(u.why, [...(byWhy.get(u.why) ?? []), u.region]);
    const unplacedClause = unplaced.length
        ? `${plural(unplaced.length, 'region')} ${INITIALISE_UNPLACED} (${[...byWhy]
            .map(([why, names]) => `${why}: ${listNames(names)}`).join('; ')})`
        : `0 regions ${INITIALISE_UNPLACED}`;
    return `slot ${player} initialised as \`${substrate}\`: ${plural(placed, 'region')} on a `
        + `${gridDims.width}×${gridDims.height} grid (${plural(tele, 'teleporter')}), ${back}, ${grants}`
        + `${loopModeClause(result.loop_costs)}, ${unplacedClause} — `
        + `${INITIALISE_RULES_UNCHANGED}`
        + (Number.isFinite(ms) ? ` — built in the generation worker (${(ms / 1000).toFixed(1)} s)` : '');
}

/**
 * ⛓⛓⛓ **INITIALISE A BARE SLOT'S PROCGEN DATA** (APWORLD SUBSTRATE CHANGE R7;
 * plan §19, ⚖ user 2026-09-26). Two shapes, one op:
 *
 *   · the RECORD's — `{player, result: {entries, procgen_metadata, returnExits,
 *     blocks?, stats}, provenance: {substrate, gridDims, seed, backExits, ms,
 *     unplaced, bag?}}` (S2: `bag` = the generation settings it was built under;
 *     absent on a record made before S2, which replays as it was): the generation worker's answer INLINED, so a refold is a
 *     write, never a 70-second realise (§9.3's rule; `slotInitialise.initialiseOpFor`);
 *   · the SCRIPT's — `{player, substrate, gridDims, seed, backExits, bag?}`: computed
 *     here (`slotInitialise.initialiseSlot`), and the RESOLVED op records the
 *     result, so the record replays pure from then on.
 *
 * ⛔ **WHAT IT WRITES:** `preset_sidecars[p]` (the slot's entries),
 * `procgen_metadata[p]` (driver `apworld-initialise`, `source_game`,
 * `source_counts`, `grid_dims`, `region_count`, `substrate_configs` per R6b),
 * the substrate's top-level blocks the document lacks, with `backExits: 'add'`
 * one exit per return route appended to `regions[p][R].exits` (the pipeline's
 * own edit, with the forward exit's rule), and (S1) the GRANTS: a def per
 * granted library item in `items[p]` and the names appended to
 * `starting_items[p]` — the realiser was handed them free (the pipeline's
 * `grantedLibraryItems`), so the document must hold them; (S3, loop mode on)
 * the slot's `loop_costs[p]` block, the payloads carrying `manaEnabled: true`
 * — REFUSED when the slot already holds one. NOTHING else: no
 * location, placement, existing item or existing rule moves.
 */
function opInitialiseProcgenLayout(doc, op) {
    const p = String(playerOf(op));
    const inline = op.result !== undefined;
    const prov = op.provenance;
    if (inline && !isPlainObj(prov)) {
        return refuse(`apworld: an inlined ${INITIALISE_OP} result needs its \`provenance\` `
            + `({substrate, gridDims, seed, backExits, ms, unplaced}), got ${describeValue(prov)}.`);
    }
    if (!inline && prov !== undefined && !isPlainObj(prov)) {
        return refuse(`apworld: \`provenance\` is an object, got ${describeValue(prov)}.`);
    }
    const args = inline ? { ...prov, player: p } : { ...op, player: p };
    const refusal = initialiseOpRefusal(doc, args);
    if (refusal) return refuse(refusal);
    let result = op.result;
    let resolved = op;
    let unplaced = Array.isArray(prov?.unplaced) ? prov.unplaced : [];
    if (!inline) {
        const noLog = initialiseSphereLogRefusal(doc, args);
        if (noLog) return refuse(noLog);
        const res = initialiseSlot({ doc, player: p, substrate: args.substrate, gridDims: args.gridDims,
            seed: args.seed, backExits: args.backExits, ...(args.bag !== undefined ? { bag: args.bag } : {}),
            ...(args.loopMode !== undefined ? { loopMode: args.loopMode, sphereLog: args.sphereLog } : {}) });
        if (!res.ok) return refuse(`${initialiseFailureSentence(args.substrate, res)} Nothing was written.`);
        resolved = initialiseOpFor(args, res);
        result = resolved.result;
        unplaced = res.unplaced;
    }
    const bad = initialiseResultRefusal(doc, p, result);
    if (bad) return refuse(bad);

    let next = setPath(doc, ['preset_sidecars', p], result.entries);
    next = setPath(next, ['procgen_metadata', p], result.procgen_metadata);
    for (const [k, v] of Object.entries(result.blocks ?? {})) next = setPath(next, [k, p], v);
    for (const { region, exit } of result.returnExits) {
        const r = regionsOf(next, p)[region];
        next = withRegion(next, p, region, withKey(r, 'exits', [...(r.exits ?? []), exit]));
    }
    next = withGrants(next, p, result.grantedItems ?? [], result.grantedDefs ?? {});
    if (result.loop_costs !== undefined) next = setPath(next, ['loop_costs', p], result.loop_costs);
    const description = describeInitialise({
        player: p, substrate: args.substrate, gridDims: args.gridDims, backExits: args.backExits,
        result, unplaced, ...(inline && Number.isFinite(prov.ms) ? { ms: prov.ms } : {}),
    });
    return ok(next, description, undefined, resolved === op ? undefined : resolved);
}

/* ── clear ───────────────────────────────────────────────────────────── */

/**
 * ⛓⛓⛓ **CLEAR IS AN OP, NOT A SESSION BOUNDARY** — and the distinction is
 * where its input comes from.
 *
 * A BOUNDARY is a document that arrived from OUTSIDE: the app published a new
 * `rules.json`, the marking tool handed one over, Reload fetched the one the
 * rest of the app holds. Nothing in the record can express that, and the
 * session's base changes. ⛔ CLEAR INVENTS NO NEW BASE: it is a function of the
 * document being edited — empty the four per-slot containers, keep every other
 * key — so it is expressible, deterministic, and therefore UNDOABLE, which is
 * the whole point of the slice. Spelling it as a boundary would be the one
 * gesture in the panel that destroys work with no way back.
 *
 * ⚠ It carries no payload for the same reason `replace-level` carries one: this
 * recipe cannot reconstruct differently. There is no generator behind it, only
 * four deletions the record already determines.
 */
function opClear(doc, op) {
    const p = playerOf(op);
    let next = withRegions(doc, p, {});
    next = withItems(next, p, {});
    next = withPool(next, p, {});
    next = withStarting(next, p, []);
    return ok(next, `cleared regions/items for player ${p}`);
}

export default applyRulesDocOp;
