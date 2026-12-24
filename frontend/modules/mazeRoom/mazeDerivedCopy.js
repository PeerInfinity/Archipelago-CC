/**
 * mazeRoom/mazeDerivedCopy — **A SEEDLING-DERIVED ROOM, AND ITS EDITABLE COPY** (slice F2 lab-maze-derived-view-copy;
 * ⚖ the maintainer R5, 2026-12-05: "derived rooms stay derived … the lab opens them view-only … Make an editable copy: the copy
 * drops the derived marker (`level`), keeps `converted_from` as provenance only, and is a maze-native room from then on").
 *
 * Pure: no DOM, no storage. Three things live here, once:
 *
 * ── (1) WHICH ROOM IS VIEW-ONLY (⚖ design-13 D13-5) ───────────────────────────────────────────────────────────────
 * A room is VIEW-ONLY when its payload carries an integer `level` (it is derived: the lab's capture keeps the marker
 * since F2, `mazeLabCapture` (3)), OR when it has interior exits and is NOT an editable copy (a capture made before F2,
 * which dropped `level`). Every other room is editable exactly as before. ⛔ The generator filter and the export refusal
 * stay keyed on interior exits (D13-1, D13-2): a copy is never generated and never exported.
 *
 * ── (2) WHAT A COPY IS (⚖ design-13 D13-4; ⚖ js-35 items 2–4) ────────────────────────────────────────────────────
 * ONE room, made from the ORIGINAL payload (never from the drawn view, never from a capture that dropped a field): the
 * lab's capture of the original's world, with the atlas provenance (`level`, `tile_size`, `origin`) moved out of the
 * payload into the ENTRY's `converted_from` block, with `region`, `atlas_region`, `atlas_sub_region` and (when the
 * opener's rules proved it) `map_document`. `converted_from` is PROVENANCE ONLY: the link line and the banner read it;
 * no rules, export or derivation path does. It is entry-level because the payload is what every edit-close re-captures
 * from the world, and the world does not hold it; `mazeSetAdapter.replaceRoom` carries it across a close.
 *
 * ── (3) THE COPY NEVER DROPS A FIELD (⚖ js-35 item 4; ⚖ design-13 Q2) ────────────────────────────────────────────
 * Before a copy is handed out, it is checked field by field against the original. Allowed differences, and only these:
 *   · instance identity the region-library format strips from EVERY entry (exit `targetRegion` / `targetExitId` /
 *     `isBackExit` / `isTeleporter` / `exitName`; items become location SLOTS) — exit geometry and `side` must be
 *     byte-equal, and the slot cells must be the items' cells;
 *   · the provenance fields, which must be byte-equal in `converted_from`;
 *   · pull `passes`, compared as a SET of the same length (the engine holds them as a Set); every other list is bytes.
 * Anything else is a refusal naming the fields — never a silent drop, never a looser copy. The copy must also be a
 * capture fixed point (an unedited close of it changes nothing).
 */

import { captureSerialize, captureSerializeCore, namesOnlyExtraction } from './mazeLabCapture.js';
import { captureTileGridLibraryEntry, interiorExitCount } from './mazeLibraryEntry.js';
import { withoutMemory } from './mazeObstacleMemory.js';
import { partsAsChildren } from './mazeRuleParts.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';

/** The entry-level provenance block of an editable copy. */
export const COPY_MARKER = 'converted_from';

/**
 * ⛓ F3 lab-maze-exits-entry-gates (⚖ design-14 / js-37, Phase 0 § 2.2) — the ENTRY-level mark of a maze-native room that
 * gained interior exits in the lab (`mazeSetAdapter` replace-room writes it, only on an editable room). It gates
 * EDITABILITY only: a room carrying it is not view-only for its interior exits. A `level`-derived payload stays view-only
 * whatever it carries. No export, derivation or generator path reads it.
 */
export const NATIVE_MARKER = 'maze_native';

/** ⛓ The payload's atlas provenance: drawing only, moved into `converted_from` by the copy. */
export const ATLAS_PROVENANCE_FIELDS = Object.freeze(['level', 'atlas_region', 'atlas_sub_region', 'tile_size', 'origin']);

const bytes = (o) => JSON.stringify(o);
const isPlainObject = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

/** A payload derived from a Seedling level: it carries an integer `level`. */
export const isDerivedPayload = (payload) => Number.isInteger(payload?.level);

/**
 * An EDITABLE COPY: an entry whose `converted_from` names its level, and whose payload has no `level`.
 * ⛔ ENTRY-level only: a `converted_from` inside the PAYLOAD (the EDIT arm's save box spelling) is not a copy marker.
 */
export function isEditableCopy(entry) {
    const c = entry?.[COPY_MARKER];
    return isPlainObject(c) && Number.isInteger(c.level) && !isDerivedPayload(entry?.payload);
}

/**
 * ⛓ (1) Why this room is view-only, or null. `'derived'` = its payload carries `level`; `'interior'` = it has interior
 * exits and is not a copy (a capture without the marker).
 * @returns {null | {kind: 'derived'|'interior', level: number|null, interiorExits: number}}
 */
export function viewOnlyKindOf(entry) {
    const n = Number.isInteger(entry?.interior_exits) ? entry.interior_exits : interiorExitCount(entry?.payload?.exits);
    if (isDerivedPayload(entry?.payload)) return { kind: 'derived', level: entry.payload.level, interiorExits: n };
    if (n > 0 && !isEditableCopy(entry) && entry?.[NATIVE_MARKER] !== true) {
        return { kind: 'interior', level: null, interiorExits: n };
    }
    return null;
}

/* ══════════════════════════════════════════════════════════════════════
 * (2) + (3) THE COPY
 * ══════════════════════════════════════════════════════════════════════ */

const cellsOf = (list) => (list ?? []).map((c) => `${c.x},${c.y}`).sort();
const exitGeometry = (exits) => bytes((exits ?? []).map((e) => [e.exit_id, e.x, e.y, e.side]));

/** Same pulls; `passes` a set of the same length (no duplicate collapsed); every other key byte-equal. */
export function pullsSetEqual(want, got) {
    if (!Array.isArray(want) || !Array.isArray(got) || want.length !== got.length) return false;
    return want.every((w, i) => {
        const { passes: pw, ...rw } = w ?? {};
        const { passes: pg, ...rg } = got[i] ?? {};
        const a = (pw ?? []).map(bytes);
        const b = (pg ?? []).map(bytes);
        return bytes(rw) === bytes(rg) && a.length === b.length && new Set(a).size === a.length
            && bytes([...a].sort()) === bytes([...b].sort());
    });
}

/**
 * ⛓ (3) Every field of `original` the copy does not hold, as `field` (missing) or `field≠` (changed). Empty = faithful.
 * @param {object} original  the room's ORIGINAL payload
 * @param {object} copy      the copy ENTRY
 * @returns {string[]}
 */
export function copyLosses(original, copy) {
    const out = [];
    const payload = copy?.payload ?? {};
    const prov = copy?.[COPY_MARKER] ?? {};
    for (const k of Object.keys(original ?? {})) {
        if (ATLAS_PROVENANCE_FIELDS.includes(k)) {
            if (bytes(prov[k]) !== bytes(original[k])) out.push(`${k}≠`);
            continue;
        }
        if (k === 'exits') {
            if (exitGeometry(original.exits) !== exitGeometry(payload.exits)) out.push('exits≠');
            continue;
        }
        if (k === 'items') {
            if (bytes(cellsOf(original.items)) !== bytes(cellsOf(payload.items))) out.push('items≠');
            continue;
        }
        if (!Object.hasOwn(payload, k)) { out.push(k); continue; }
        if (bytes(payload[k]) === bytes(original[k])) continue;
        if (k === 'pulls' && pullsSetEqual(original.pulls, payload.pulls)) continue;
        out.push(`${k}≠`);
    }
    for (const k of ATLAS_PROVENANCE_FIELDS) if (Object.hasOwn(payload, k)) out.push(`${k} (kept in the payload)`);
    return out;
}

/**
 * ⛓ The triple the copy captures with: the lab's serializer over a NAMES-ONLY extraction. The capture reads an
 * extraction for names only, and then nulls / overwrites every one of them (exit names → `exit_id`, items → slots), so
 * the entry is the lab capture's, byte for byte, without running the block-world search twice per press
 * (`mazeLoadedRoomDoor.slow` pins names-only = the extractor's names on every room the extractor accepts; the test here
 * pins the copy's payload = the lab capture's on a sample).
 */
export const COPY_CAPTURE_DEPS = Object.freeze({ serialize: captureSerialize, extract: namesOnlyExtraction, substrate: 'maze' });

/** The lab's capture of a payload's world, as a library entry. */
function captureOf(payload, entryId) {
    const world = deserializeMazeWorldWithKinds(JSON.parse(bytes(payload)));
    return captureTileGridLibraryEntry({ region_id: entryId, playable_payload: world }, { entry_id: entryId },
        COPY_CAPTURE_DEPS);
}

/**
 * ⛓⛓ (2) The editable copy of a derived room, made from its ORIGINAL payload.
 * @param {object} original  the room's ORIGINAL payload (a preset sidecar's `playable_payload`), never a capture
 * @param {object} args
 * @param {string} args.regionId      the room's region id (the copy's `entry_id`)
 * @param {string|null} [args.mapDocument]  the map the opener's rules proved (`mazeSeedlingLink`), else null
 * @returns {{ok: true, entry: object} | {ok: false, why: 'not-derived'|'losses'|'not-fixed', losses?: string[]}}
 */
export function derivedRoomCopyOf(source, { regionId, mapDocument = null }) {
    const original = withoutMemory(source);
    if (!isDerivedPayload(original)) return { ok: false, why: 'not-derived' };
    const captured = captureOf(original, regionId);
    const payload = { ...captured.payload };
    for (const k of ATLAS_PROVENANCE_FIELDS) delete payload[k];
    const provenance = {
        ...(typeof mapDocument === 'string' && mapDocument !== '' ? { map_document: mapDocument } : {}),
        level: original.level,
        edits: 0,
        region: regionId,
        ...Object.fromEntries(ATLAS_PROVENANCE_FIELDS.filter((k) => k !== 'level' && Object.hasOwn(original, k))
            .map((k) => [k, JSON.parse(bytes(original[k]))])),
    };
    const entry = { ...captured, payload, [COPY_MARKER]: provenance };
    const losses = copyLosses(original, entry);
    if (losses.length > 0) return { ok: false, why: 'losses', losses };
    // ⛓ a capture fixed point: an unedited close of the copy changes nothing
    if (bytes(captureOf(payload, regionId).payload) !== bytes(payload)) return { ok: false, why: 'not-fixed' };
    return { ok: true, entry };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE DERIVATION'S VIEW OF A VIEW-ONLY ROOM (⚖ js-35, 2026-12-07)
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ The capture's triple as it was BEFORE F2: (1)/(2) only, no level-world fields. */
const PRE_F2_CAPTURE_DEPS = Object.freeze({ serialize: captureSerializeCore, extract: namesOnlyExtraction, substrate: 'maze' });
const preF2Cache = new WeakMap();

/**
 * ⛓ A view-only room's payload as the capture wrote it BEFORE F2: the same room re-captured through
 * `captureSerializeCore`. F2's capture keeps a view-only room's features so the lab can DRAW them; the derivation must
 * not see them, because F2 is a view + copy slice and what the lab derives, reports and exports may not move (a
 * derived room's export stays refused by F1's sentence; its REPORT atlas, rule targets and exit-rule check stay
 * pre-F2).
 * ⛔ ONLY A PAYLOAD THE F2 CAPTURE WROTE is viewed: one that IS its own F2 capture (a fixed point). Any other payload —
 * a Seedling sidecar's raw payload in a pasted library, which the derivation refused by name before F2 for its
 * shared_world (`mazeExportRefusal.test.js`'s level_62 row) — is returned AS IS, so it derives exactly as before.
 * Cached per payload object (a new payload is a new key).
 * @param {object} payload a view-only room's payload
 * @param {string} [entryId]
 * @returns {object} the pre-F2 payload (the same object when the payload is not an F2 capture)
 */
export function preF2PayloadOf(payload, entryId = 'room') {
    if (payload === null || typeof payload !== 'object') return payload;
    // ⛓ the cache is keyed on the object AND checked on its bytes (⚖ js-35 (2)): a payload mutated in place after a
    //   derivation is a miss, never served stale. One stringify per hit, against a re-capture per miss.
    const key = bytes(payload);
    const hit = preF2Cache.get(payload);
    if (hit && hit.key === key) return hit.out;
    const remember = (out) => {
        preF2Cache.set(payload, { key, out });
        // ⛓ idempotent: a second pass (rulesJsonOf → deriveExportAtlasOf) costs nothing
        if (out !== payload) preF2Cache.set(out, { key: bytes(out), out });
        return out;
    };
    const recapture = (deps) => captureTileGridLibraryEntry(
        { region_id: entryId, playable_payload: deserializeMazeWorldWithKinds(JSON.parse(bytes(payload))) },
        { entry_id: entryId }, deps).payload;
    let isF2Capture = false;
    try {
        isF2Capture = bytes(recapture(COPY_CAPTURE_DEPS)) === key;
    } catch {
        isF2Capture = false; // a payload the capture refuses was not written by it: the derivation judges it as before
    }
    return remember(isF2Capture ? recapture(PRE_F2_CAPTURE_DEPS) : payload);
}

/**
 * ⛓⛓ **THE RECORD THE DERIVATION READS** — `record` with every VIEW-ONLY maze room's payload replaced by its pre-F2
 * capture (`preF2PayloadOf`); every other room (an editable copy included: it is maze-native) is the same object.
 * `mazeAtlasDerivation`'s three entry points (`deriveAtlasOf`, `deriveExportAtlasOf`, `rulesJsonOf`) read through it,
 * so every consumer — the set REPORT, rule targets, the exit-rule check, a world's parts, the export — sees one view.
 * ⛓ lab-and-or-args: And and Or then hold their parts under `children` (`partsAsChildren`).
 * A record with no view-only room and no such rule is returned AS IS (the same object).
 * @param {object} record a maze set record ({library, overlay})
 * @returns {object}
 */
export function derivationViewOf(record) {
    const entries = record?.library?.entries;
    if (!Array.isArray(entries)) return partsAsChildren(record);
    const viewOnly = (e) => e?.substrate === 'maze' && viewOnlyKindOf(e) !== null;
    if (!entries.some(viewOnly)) return partsAsChildren(record);
    return partsAsChildren({
        ...record,
        library: {
            ...record.library,
            entries: entries.map((e) => (viewOnly(e) ? { ...e, payload: preF2PayloadOf(e.payload, e.entry_id) } : e)),
        },
    });
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE SENTENCES AND THE PRESS (⚖ the maintainer Q1 "Refuse, point to preset", Q2 "New Lab set, say where", 2026-12-07)
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ The press's own name, spelled once. */
export const COPY_PRESS = 'Make an editable copy';
/** ⛓ The copy's name: the room's id plus this. */
export const COPY_NAME_SUFFIX = ' (editable copy)';

const roomLabel = (entry) => entry?.name ?? entry?.entry_id;

/**
 * ⛓ Why the lab opens this room VIEW-ONLY, by name (§ 5.4 #4, ⚖ the maintainer Q1), or null for an editable room.
 *   · derived (its payload names its Seedling level): edit the level in the Seedling editor, or copy it;
 *   · interior (a capture that names no level and is not a copy): it can be copied only from its preset.
 */
export function viewOnlySentence(entry, room) {
    const kind = viewOnlyKindOf(entry);
    if (!kind) return null;
    if (kind.kind === 'derived') {
        return `room ${room} ("${roomLabel(entry)}") is derived from Seedling level ${kind.level}: the lab opens it `
            + `VIEW-ONLY (edit the level in the Seedling editor, or press '${COPY_PRESS}'). Nothing was changed.`;
    }
    return `room ${room} ("${roomLabel(entry)}") has ${kind.interiorExits} interior exit(s) (teleporters / doors / seams) `
        + 'and names no Seedling level: it is the lab\'s capture of a Seedling-derived room, so the lab opens it '
        + 'VIEW-ONLY. To copy the room, open it from its preset (APWorld editor → Edit ▸). Nothing was changed.';
}

/** ⛓ § 5.4 #2: the document holds the lab's capture, not the room. */
export function noOriginalSentence(entry, room) {
    return `'${COPY_PRESS}' REFUSED for room ${room} ('${roomLabel(entry)}'): this document holds the lab's capture `
        + 'of the room, not the room itself, so a copy cannot be shown to hold every field of it. Open the room from its '
        + 'preset (APWorld editor → Edit ▸) and copy it there. Nothing was copied.';
}

/** ⛓ § 5.4 #3: the copy would be looser than the room. */
export function unfaithfulCopySentence(entry, room, losses) {
    return `'${COPY_PRESS}' REFUSED for room ${room} ('${roomLabel(entry)}'): the copy would not hold `
        + `${losses.join(', ')} of the room, and a copy is never looser than the room. Nothing was copied.`;
}

/** ⛓ Q2 "say where": the hosted and the standalone press file the copy as a NEW Lab set. */
export function copyFiledSentence(name) {
    return `Filed an editable copy in Lab sets as '${name}': open it from Recent sets.`;
}

/** ⛓ The standalone press also opens the copy (lab-16 (1)). */
export const copyOpenedHereSentence = (name) => `${copyFiledSentence(name)} It is open here.`;

/** ⛓ The press's failure paths (lab-16 (3)): the copy does not validate; it could not be filed. */
export function copyInvalidSentence(entry, room, errors) {
    return `'${COPY_PRESS}' REFUSED for room ${room} ('${entry?.entry_id}'): the copy does not validate `
        + `(${errors.join(' · ')}). Nothing was copied.`;
}
export function copyNotFiledSentence(entry, room, why) {
    return `'${COPY_PRESS}' for room ${room} ('${entry?.entry_id}'): the copy could not be filed in Lab sets (${why}). `
        + 'Nothing was copied.';
}

/**
 * ⛓ A payload the lab's capture WROTE (a fixed point of `COPY_CAPTURE_DEPS`), as against a room's own payload. A
 *   capture is never the original: it stripped the room's instance identity and its atlas region (§ 5.4 #2).
 */
export function isLabCapture(payload, entryId = 'room') {
    try {
        return bytes(captureOf(payload, entryId).payload) === bytes(payload);
    } catch {
        return false;
    }
}

/**
 * ⛓⛓ **THE PRESS.** The editable copy of the held room `entry` (room `room` of the held library), made from its
 * ORIGINAL payload:
 *   · `original` given (`{region_id, playable_payload, map_document?}`: the HOST holds it and sent it beside the
 *     document, `labProtocol`'s optional `load.original`) — it must be THIS room's: the same region id and level, and
 *     its capture IS the held entry's payload, byte for byte (⚖ js-35 (d)); otherwise #3, naming what differs;
 *   · no `original`, and the held payload is the room itself (a derived payload the capture did not write — a pasted
 *     sidecar) — the held payload is the original;
 *   · otherwise (the held payload is a capture: an F1-era one, or an F2 one filed in Lab sets) — #2.
 * Pure: it files nothing. The caller files `entry` as a NEW one-room Lab set named `name`.
 * @returns {{ok: true, entry: object, name: string} | {ok: false, sentence: string}}
 */
export function editableCopyPress({ entry, room, original = null }) {
    const kind = viewOnlyKindOf(entry);
    if (!kind) {
        return { ok: false, sentence: `'${COPY_PRESS}' REFUSED for room ${room} ('${roomLabel(entry)}'): the room is `
            + 'not view-only, so it is edited as it is. Nothing was copied.' };
    }
    const regionId = entry.entry_id;
    let source = null;
    let mapDocument = null;
    if (original !== null && original !== undefined) {
        const p = original.playable_payload;
        const differs = [];
        if (original.region_id !== regionId) differs.push(`its region (the original is "${original.region_id}")`);
        if (!isDerivedPayload(p) || p.level !== entry?.payload?.level) differs.push('level≠');
        if (differs.length === 0 && bytes(captureOf(p, regionId).payload) !== bytes(entry.payload)) {
            differs.push('the held room≠');
        }
        if (differs.length) return { ok: false, sentence: unfaithfulCopySentence(entry, room, differs) };
        source = p;
        mapDocument = original.map_document ?? null;
    } else if (kind.kind === 'derived' && !isLabCapture(entry.payload, regionId)) {
        source = entry.payload;
    }
    if (source === null) return { ok: false, sentence: noOriginalSentence(entry, room) };
    const made = derivedRoomCopyOf(source, { regionId, mapDocument });
    if (!made.ok) {
        const losses = made.why === 'losses' ? made.losses
            : made.why === 'not-fixed' ? ['its own capture (an unedited close would change it)'] : ['its Seedling level'];
        return { ok: false, sentence: unfaithfulCopySentence(entry, room, losses) };
    }
    return { ok: true, entry: { ...made.entry, name: `${regionId}${COPY_NAME_SUFFIX}` }, name: `${regionId}${COPY_NAME_SUFFIX}` };
}

/** ⛓ Q4: the link's label (both banners). */
export const seedlingLinkLabel = (level) => `open level ${level} in the Seedling editor ↗`;

/**
 * ⛓⛓ THE BANNER over the open room (phase0 § 4, ⚖ the maintainer Q4 "Proposed wording", 2026-12-07), or null for any other
 * room (an F1-era capture with no level says why in its status sentence, and has no banner).
 *   · derived: the Seedling link and "Make an editable copy";
 *   · an editable copy: the link only.
 * `convertedFrom` is what the link is decided from (`mazeSeedlingLink.seedlingOriginOf`): the copy's own block, or
 * for a derived room `{level, map_document?}` with the map the host sent beside it.
 * @param {object} entry  the open room's library entry
 * @param {{map_document?: string}|null} [beside]  the host's `original`, when it is THIS room's
 * @returns {null | {kind: 'derived'|'copy', level: number, room: string, text: string, press: boolean,
 *   convertedFrom: object}}
 */
export function derivedBannerOf(entry, beside = null) {
    if (isEditableCopy(entry)) {
        const c = entry[COPY_MARKER];
        const room = c.region ?? entry.entry_id;
        return {
            kind: 'copy', level: c.level, room, press: false, convertedFrom: c,
            text: `Editable maze copy of Seedling level ${c.level} (room '${room}'). The Seedling level is not changed `
                + 'by edits here.',
        };
    }
    if (!isDerivedPayload(entry?.payload)) return null;
    const level = entry.payload.level;
    const room = entry.entry_id;
    const map = typeof beside?.map_document === 'string' ? { map_document: beside.map_document } : {};
    return {
        kind: 'derived', level, room, press: true, convertedFrom: { level, ...map },
        text: `Seedling level ${level} (room '${room}'): derived from the Seedling game, VIEW-ONLY. Change it in the `
            + 'Seedling editor, or make an editable maze copy.',
    };
}

/**
 * ⛓ The NEW one-room region library a successful press files (`editableCopyPress`'s `{entry, name}`): stamped, named
 * "<room> (editable copy)". ⛔ It holds the copy entry and nothing else — never the host's `original` (⚖ js-35 (c)).
 */
export function copyLibraryOf({ entry, name }) {
    const id = `maze-copy-${entry.entry_id}`;
    return stampLibraryIdentity({
        schema_version: 1,
        library_id: id,
        name,
        description: `An editable maze copy of Seedling level ${entry[COPY_MARKER].level} (room `
            + `'${entry.entry_id}'), made by "${COPY_PRESS}". The Seedling level is not changed by edits here.`,
        entries: [entry],
    }, id);
}
