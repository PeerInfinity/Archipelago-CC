/**
 * mazeRoom/mazeLoadedRoomDoor — **THE MAZE LAB DOOR FOR A LOADED WORLD'S CURRENT ROOM** (maze panel redesign S4).
 *
 * The Maze Room panel plays a room of a loaded world. This opens THAT room in the Maze Lab (`lab.html?source=set`,
 * hosted in `mazeProcgenLabPanel`) and, when the reader closes it, hands the edited room back to the panel, which adopts
 * it in place. S5's "Edit in Maze Lab ▸" calls `pressEditInLab(panel)`.
 *
 * ── ⛓⛓ NOTHING NEW ON THE WIRE ─────────────────────────────────────────
 * The document is the maze's OWN round-trip declaration (`mazeRegionRoundTrip.open`, the one the APWorld editor's hub
 * opens rooms through): a one-entry region library, room 0. The door is `labRoomEditor.openLabRoomEditor` with the
 * registry entry's own `roomEditor` page and arm. No event, no stored key, no panel DOM.
 *
 * ── ⛓⛓⛓ WHAT A SAVE MEANS: PARITY WITH THE EDITOR THE PANEL HAD UNTIL S5 (⚖ lab-14 / js-32, 2026-12-04) ─────
 * The panel's world IS the procgenPlayer warehouse's object (`publishLoadRegion` hands it over), and that editor
 * mutated it in place: an edit lasts for the session, every shared-world alias sees it, and nothing else moves. The
 * door does exactly that and no more:
 *   · the save's PAYLOAD is deserialized with the registry's `deserializeWorld` and adopted IN PLACE (same object);
 *   · the save's derived `exits` / `locations` are DROPPED — the world's rules, the state manager, storage, the library,
 *     other regions and every committed file are untouched;
 *   · `this.state` (player, fog, inventory) is untouched; the readout and Verifier refresh.
 *
 * ── ⛔⛔ THREE DOOR-LOCAL CORRECTIONS, AND WHY EACH IS PARITY (⚖ lab-14, 2026-12-04) ─────────────────────
 * `mazeRegionRoundTrip.save` writes the serializer's form. MEASURED over the 1,198 committed maze payloads, that form
 * differs from a room's own in three ways nobody edited:
 *   (a) **`longestShortestPath`** — loop-mode mana per tile, computed at write and TRUSTED at play. The atlas projection
 *       omits it and `save` recomputes it. The panel's old editor never recomputed it, so the door keeps the room's OWN value
 *       (or its absence): recomputing would change what an edit means for the game.
 *   (b) **an empty `itemLib`** the room did not carry — the serializer's empty diff against the defaults. Dropped. A
 *       non-empty one (an edit placed an item the defaults lack) is kept.
 *   (c) **key order** — the save appends what the lab was never given. The room's own keys go back in its own
 *       order; a key the edit added is appended.
 * ⛔ The hub's `mazeRegionRoundTrip` is UNCHANGED: it still adds (a)/(b), so the APWorld editor's
 * check (1) still refuses those rooms. These corrections live here, where the parity claim is.
 *
 * ── ⛔⛔ NO ROOM IS OPENED LOSSY ───────────────────────────────────────────
 * Before opening, the door runs the BASELINE: open → the lab's own no-edit close (`closeRoomSession` re-captures the
 * room even with 0 edits — `setEditorView`'s `editRoomClose`) → save → the corrections. A room whose baseline is not
 * byte-equal to the payload it started from — or whose document the hosted lab would not LOAD (below) — is REFUSED BY
 * NAME. MEASURED at lab-maze-refused-rooms-fix: 1,066 committed rooms open; 126 are refused, every one Seedling-derived,
 * for its sideless exits (S4 counted 1,179 / 13 without the lab's load check). F1 lab-maze-interior-exits (⚖ the maintainer R3,
 * "Allow interior exits"): the format takes interior exits, and **all 1,192 open** — the 126 VIEW-ONLY (next block).
 *
 * ── ⛓⛓ THE 13 S4 REFUSED: THEIR ROUND TRIP IS FIXED (lab-maze-refused-rooms-fix, ⚖ the maintainer 2026-12-04) ──────────
 * The door opens through the LAB's capture deps (`mazeLabCapture.LAB_CAPTURE_DEPS`, passed to
 * `mazeRegionRoundTrip.open`; the lab's own close uses them through `MAZE_CAPTURE_DEPS`): ten rock / pole rooms keep the
 * `action_lib` their strike obstacles name, and three Dark Shield rooms (`Has('Progressive Shield', count: 2)`, which
 * the block-world search cannot count) are captured with names only. For a room with such a counted requirement the
 * door saves the PAYLOAD alone (`mazeRegionRoundTrip.savePayload`): it derives nothing, so no derived exit, location,
 * access rule or readout is produced, kept or stale (⚖ design-11); the panel's Verifier re-derives from the adopted
 * world and refuses it with the engine's sentence, as it did before. The door's result carries the lab's sentence as
 * `note`. ⚠ All 13 are Seedling rooms, so the hosted lab still cannot LOAD them (see the next block): their round trip
 * (`labRoundTrip`) is byte-faithful, and the door refuses them by the lab's own sentence.
 *
 * ── ⛔⛔ A ROOM THE LAB WOULD REFUSE IS REFUSED HERE, BY NAME (lab-maze-refused-rooms-fix, ⚖ lab-14 2026-12-05) ─────
 * The hosted lab LOADS the door's document through `parseRegionLibrary` → `validateRegionLibrary` (with the registry's
 * entry capability check) and refuses an invalid one in its own load note — which the door's caller never saw: the door
 * answered `ok` and the room simply never opened. MEASURED: every Seedling-derived maze room (116
 * `seedling_playthrough_maze` + 10 `seedling_atlas_maze`) has ONLY side-null exits (teleporters / interior seams, no
 * boundary crossing), and a region library cannot declare such a room (`exit_sides` must be a non-empty list of
 * N/E/S/W that agrees with the payload's exits). So the baseline runs the SAME validator on the SAME document first and
 * refuses with its sentences. ⛔ The validator is not loosened and no side is invented (⚖ lab-14 / design-11).
 *
 * ── ⛓⛓ F1 lab-maze-interior-exits: THE 126 OPEN, VIEW-ONLY (⚖ the maintainer R3; ⚖ design-13 STOP B, 2026-12-06) ─────────
 * A region library now declares an INTERIOR exit (`side: null`, a teleporter / door / seam): `exit_sides` lists edge
 * sides only and `interior_exits` counts the rest (`mazeLibraryEntry.captureTileGridLibraryEntry`), and the validator
 * takes `exit_sides: []` when interior exits exist. So the lab LOADS every Seedling-derived room. Until F2 ("Make an
 * editable copy") such a room is VIEW-ONLY: the lab refuses each edit by name (`mazeSetAdapter.viewOnlyRefusal`), and its
 * save hands back the ORIGINAL payload verbatim (`mazeRegionRoundTrip`'s view-only save) — never a re-serialisation of a
 * capture that drops its level-world fields. MEASURED: the door opens 1,192 and refuses 0.
 *
 * ── ⛓⛓ S5 maze-panel-edit-in-lab: ONE RULE (⚖ the maintainer 2026-12-23, "what is simplest") ─────────
 * Connected to a server or not, the button opens the room and CLOSE brings the change into the game. The panel calls
 * `pressEditInLab` and says `loadedRoomDoneText`; the sentences are here.
 *
 * ⛔ IMPORTS: no panel, no `mazeRoom/index.js`, no `mazeRoomLibrary.js` (which imports `index.js` → `mazeRoomUI.js`):
 * the panel is a PARAMETER and the deserializer comes off the registry at call time, so there is no cycle back into
 * the panel (the UI→index TDZ trap). `lab.html` does not import this file.
 */

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { leftWithoutCloseText, notOpenedText } from '../procgenLab/labOpeningTexts.js';
import { openLabRoomEditor } from '../procgenLab/labRoomEditor.js';
import { stampLibraryIdentity, validateRegionLibrary } from '../procgenPipeline/regionLibraryValidator.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { ensureRoomEditorHost } from '../procgenPipeline/regionEditors.js';
import { isDerivedPayload } from './mazeDerivedCopy.js';
import { interiorExitCount } from './mazeLibraryEntry.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { LAB_CAPTURE_DEPS, countedRequirements, countedRequirementsNote } from './mazeLabCapture.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { reseatThings } from './mazeThings.js';
import { isOtherPlayersItemId, placedMazePayload } from '../procgenCore/placedMazeItems.js';

const SUBSTRATE = 'maze';
const LSP = 'longestShortestPath';
const ITEM_LIB = 'itemLib';

/**
 * ⛓ The payload the door last saved for a world, keyed on the world OBJECT — so a second open of the same room starts
 * from the first edit. Runtime only: a rules reload re-deserializes, the old object goes, and its entry with it.
 * `{payload, rules, player, regionId}`: `payload` without the items AP placed, and the sidecar entry it belongs to
 * (`regionId`: the carrier's, not always the region being played).
 */
const lastSaved = new WeakMap();

/** ⛓ The room open in the lab through this door: `{world, res}`, or null. The lab holds one room at a time. */
let openRoom = null;

/* ── The panel's sentences (⚖ the maintainer 2026-12-23, exactly these) ── */
export const LAB_NOT_OPENED_TEXT = 'The maze lab did not open. Open "Maze Procgen Lab" from the Modules panel, '
    + 'then press Edit in Maze Lab ▸ again.';
export const VIEW_ONLY_ROOM_TEXT = 'This room comes from a Seedling level, so the maze lab only shows it. '
    + "You can make a copy there; a copy doesn't change this game.";
export const openInLabText = (name) => `"${name}" is open in the maze lab. Press CLOSE there to bring your changes back.`;
export const changedText = (name) => `"${name}" now has your changes from the maze lab. They last until a world is loaded again.`;
export const unchangedText = (name) => `"${name}" was not changed.`;
/* ⚖ the maintainer 2026-12-24 (059a7b85), exactly these: what a placed item does, and what happened to the checks */
export const ITEMS_ONLY_DRAWN_TEXT = 'Items you placed are only drawn. Walking over them gives you nothing.';
export const CHECK_KEEPS_ITEM_TEXT = 'A check keeps its own item, so it lies there again, with its lock if it had one.';
export const coveredCheckText = (name) => `The check "${name}" can't be made in this room, because something stands in its place. `
    + 'Clear that spot in the maze lab and its item comes back.';
export const OTHER_PLAYER_WAITS_TEXT = 'Another player may be waiting for it.';
export const otherWorldText = (name) => `Your changes to "${name}" were not used, because another world was loaded.`;

/** ⛔ TEST-ONLY, and named so. */
export function _resetDoorForTests() {
    openRoom = null;
}

/** ⛔ TEST-ONLY, and named so. */
export function _lastSavedPayloadOf(world) {
    return lastSaved.get(world)?.payload ?? null;
}

const refuse = (why) => ({ ok: false, why, close() {} });

/**
 * ⛓ THE DOCUMENT'S OWN NAME. `mazeRegionRoundTrip.open` names its library for the APWorld editor ("… (from the
 * APWorld editor)"), and the hosted lab's writer files every close under that name in Lab sets (⚖ the maintainer 2026-12-04
 * (A): "like every lab door"). So the door re-stamps the same one-entry library as the panel's: same entry, its own
 * name and `library_id` (`maze-room-<region>-<hash>`). `save` reads `library.entries[0].payload` only, so nothing
 * about the round trip moves.
 */
function asPanelDocument(record, regionId) {
    const { library_id: _hub, ...rest } = record;
    return stampLibraryIdentity({
        ...rest,
        name: `${regionId} (from the Maze Room panel)`,
        description: 'One room of a loaded world, opened from the Maze Room panel. Closing it hands the edited room '
            + 'back to the room being played.',
    }, `maze-room-${regionId}`);
}
const bytes = (o) => JSON.stringify(o);

/**
 * ⛓⛓ THE THREE CORRECTIONS — the saved payload, put back into the room's own form wherever the edit did not decide.
 * @param {object} saved     `mazeRegionRoundTrip.save(...).payload`
 * @param {object} original  the payload the door opened
 */
export function correctSavedPayload(saved, original) {
    const next = { ...saved };
    // (a) the room's own longestShortestPath, or its absence
    if (Object.hasOwn(original, LSP)) next[LSP] = original[LSP];
    else delete next[LSP];
    // (b) an empty itemLib the room did not carry
    if (!Object.hasOwn(original, ITEM_LIB) && next[ITEM_LIB] && typeof next[ITEM_LIB] === 'object'
        && Object.keys(next[ITEM_LIB]).length === 0) delete next[ITEM_LIB];
    // (c) the room's own key order; keys the edit added are appended
    const out = {};
    for (const key of Object.keys(original)) if (Object.hasOwn(next, key)) out[key] = next[key];
    for (const key of Object.keys(next)) if (!Object.hasOwn(out, key)) out[key] = next[key];
    return out;
}

const cellOf = (it) => `${it.x},${it.y}`;
const gateOf = (g) => `${cellOf(g)},${g.dir}`;
const byKey = (list, key) => new Map((list ?? []).map((v) => [key(v), v]));
/** A Map's entries, those `own` has first and in its order: what got everything back is byte for byte what it was, also at a second visit. */
const inOrderOf = (map, own) => [...new Set([...own.keys(), ...map.keys()])].filter((k) => map.has(k)).map((k) => [k, map.get(k)]);

/**
 * ⛓⛓ lab-placed-items (⚖ the maintainer 2026-12-24, 059a7b85) — **A CHECK KEEPS ITS ITEM AND ITS LOCK.** Wherever the lab's own
 * item tool lets an item lie on a check's tile, the tile gets the item and the lock of the LOADED room, whatever the edit left
 * there; where it does not, the check is `covered`.
 * ⛔ FROM THE LOADED RULES, not from what the door opened: a check covered at one CLOSE is back at the one that clears its spot.
 * ⛔ THE LOCK WITH ITS RECORDS: the engine reads an obstacle it has no record of as open.
 * @param {object} next    the payload of this close
 * @param {object} loaded  the room's payload in the loaded rules
 * @returns {{payload: object, back: Set<string>, covered: Set<string>}} `back`: the checks whose item or lock was put back
 */
export function keepChecks(next, loaded, regionId) {
    const [items, ownItems] = [next, loaded].map((p) => byKey(p.items, cellOf));
    const [locks, ownLocks] = [next, loaded].map((p) => byKey(p.obstacles, cellOf));
    const [gates, ownGates] = [next, loaded].map((p) => byKey(p.entry_gates, gateOf));
    const [records, ownRecords] = [next, loaded].map((p) => new Map(Object.entries(p.obstacleLib ?? {})));
    const [actions, ownActions] = [next, loaded].map((p) => new Map(Object.entries(p.action_lib ?? {})));
    const back = new Set();
    const covered = new Set();
    const put = (map, own, key, name) => {
        if (!own.has(key) || bytes(map.get(key)) === bytes(own.get(key))) return;
        map.set(key, own.get(key));
        back.add(name);
    };
    /** A lock's record, and the strikes it names: those alone, so an erased rock's strike stays away. */
    const putRecord = (id, name) => {
        put(records, ownRecords, id, name);
        for (const action of ownRecords.get(id)?.struck_by ?? []) put(actions, ownActions, action, name);
    };
    let lab = null;
    for (const [cell, it] of ownItems) {
        const name = it.locationName;
        if (!name) continue;
        if (!items.has(cell)) {
            lab ??= createEditSession(mazeSetRoomEditAdapter, deserializeMazeWorldWithKinds(next));
            if (!lab.apply({ op: 'setItem', x: it.x, y: it.y, id: it.id }).ok) { covered.add(name); continue; }
        }
        put(items, ownItems, cell, name);
        const lock = ownLocks.get(cell);
        if (!lock) continue;
        put(locks, ownLocks, cell, name);
        putRecord(lock.id, name);
        for (const [slot, gate] of ownGates) {
            if (cellOf(gate) !== cell) continue;
            put(gates, ownGates, slot, name);
            putRecord(gate.gate, name);
        }
    }
    const values = (map, own) => inOrderOf(map, own).map(([, v]) => v);
    const payload = {
        ...next,
        items: values(items, ownItems),
        ...(locks.size > 0 ? { obstacles: values(locks, ownLocks) } : {}),
        ...(gates.size > 0 ? { entry_gates: values(gates, ownGates) } : {}),
        ...(records.size > 0 ? { obstacleLib: Object.fromEntries(inOrderOf(records, ownRecords)) } : {}),
        ...(actions.size > 0 ? { action_lib: Object.fromEntries(inOrderOf(actions, ownActions)) } : {}),
    };
    return { payload: correctSavedPayload(reseatThings(payload, regionId), loaded), back, covered };
}

/**
 * ⛓ The sentences after CLOSE about placed items and checks: those that apply, in the approved order.
 * @param {object} o
 * @param {object} o.kept     `keepChecks`' answer
 * @param {object[]} o.placed the lab's report: `[{tile: {tx, ty}, id}]`, the tiles whose item is not the one the room was opened with
 * @param {object} o.shown    the loaded room with the items the world placed there (`placedMazePayload`)
 * @param {Set<string>} o.checked  the checks made by now
 */
function checkSentences({ kept, placed, shown, checked }) {
    const real = byKey((shown.items ?? []).filter((it) => it.locationName), cellOf);
    const now = byKey(kept.payload.items, cellOf);
    const back = new Set(kept.back);
    let drawn = false;
    for (const { tile, id } of placed) {
        const cell = `${tile.tx},${tile.ty}`;
        const check = real.get(cell);
        if (!check) drawn ||= now.has(cell);
        else if (id !== check.id) back.add(check.locationName);
    }
    return [
        ...(drawn ? [ITEMS_ONLY_DRAWN_TEXT] : []),
        ...([...back].some((name) => !checked.has(name)) ? [CHECK_KEEPS_ITEM_TEXT] : []),
        ...[...real.values()].filter((it) => kept.covered.has(it.locationName) && !checked.has(it.locationName))
            .flatMap((it) => [coveredCheckText(it.locationName), ...(isOtherPlayersItemId(it.id) ? [OTHER_PLAYER_WAITS_TEXT] : [])]),
    ];
}

/**
 * ⛓ What the lab's close hands back — the REAL close path, not `opened.unedited`: the lab re-captures on every close.
 * `edit(roomSession, world)` (optional) runs before the close; without it, a session nobody edited.
 */
function labClose(record, edit = null) {
    const set = createSetSession(createMazeSetAdapter(), { library: record, overlay: {} });
    const world = deserializeMazeWorldWithKinds(set.record().library.entries[0].payload);
    const room = createEditSession(mazeSetRoomEditAdapter, world);
    edit?.(room, world);
    closeRoomSession(set, room, 0);
    return set.record();
}

/**
 * ⛓ The door's save of a lab close: the round trip's full `save` — or, for a room `savesPayloadOnly` names, its payload
 * half alone (nothing derived). Then the three corrections.
 */
function savedPayloadOf(saved, ctx, payloadOnly) {
    const back = payloadOnly ? mazeRegionRoundTrip.savePayload(saved, ctx) : mazeRegionRoundTrip.save(saved, ctx);
    return correctSavedPayload(back.payload, ctx.payload);
}

/**
 * ⛓ Is the room saved as its payload alone, with nothing worked out from it? A Seedling level's room (view-only: its
 * save IS the original), or one with a counted requirement, read off the payload it opens from.
 */
const savesPayloadOnly = (payload) => isDerivedPayload(payload)
    || countedRequirements(deserializeMazeWorldWithKinds(payload)).length > 0;

/**
 * The room had no interior exit in the loaded rules, so the ones it has were placed in the lab: it stays editable
 * (⚖ the maintainer 2026-12-24). A room of a Seedling level is not such a room.
 */
const nativeRoom = (payload, loaded) => !isDerivedPayload(payload)
    && interiorExitCount(payload.exits) > 0 && interiorExitCount(loaded.exits) === 0;

/**
 * ⛓⛓ THE ROOM'S ROUND TRIP, WITHOUT THE LAB'S LOAD CHECK: open (the lab's capture) → the lab's close (with `edit`, or
 * none) → the door's save → the corrections. The byte-level contract the capture owes every committed room, whether or
 * not the hosted lab can load its document today (a Seedling room cannot — `labLoadRefusal`).
 * @returns {object} the payload the door would adopt
 */
export function labRoundTrip(regionId, payload, edit = null, loaded = payload) {
    const ctx = { regionId, payload, native: nativeRoom(payload, loaded), captureDeps: LAB_CAPTURE_DEPS };
    const opened = mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS });
    return savedPayloadOf(labClose(opened.session.record, edit), ctx, savesPayloadOnly(payload));
}

/** ⛓ The entry capability check the lab's loader runs (`regionLibraryLoader.registryCapabilityCheck`), on `registry`. */
const capabilityCheckOn = (registry) => (entry) => {
    const adapter = registry.get(entry.substrate);
    return adapter && typeof adapter.validateLibraryEntry === 'function' ? adapter.validateLibraryEntry(entry) : {};
};

/**
 * ⛓⛓ WOULD THE HOSTED LAB LOAD THIS DOCUMENT? The lab's own check (`parseRegionLibrary`: the JSON text, then
 * `validateRegionLibrary` with the registry's capability check), on the document the door hands it.
 * @returns {null|string} null when it loads; else the refusal, by name
 */
export function labLoadRefusal(document, regionId, registry = substrateRegistry) {
    const res = validateRegionLibrary(JSON.parse(JSON.stringify(document)), { entryCapabilityCheck: capabilityCheckOn(registry) });
    if (res.ok) return null;
    return `the Maze Lab cannot open the room "${regionId}": its region-library document is refused by `
        + `\`validateRegionLibrary\` — ${res.errors.join(' · ')}.`;
}

/**
 * ⛓⛓ THE BASELINE: would the lab load the room's document, and does an open → no-edit close → save of `payload` give
 * back `payload`, byte for byte?
 * @returns {{ok: true} | {ok: false, why: string}}
 */
export function roomBaseline(regionId, payload, { registry = substrateRegistry, loaded = payload } = {}) {
    const ctx = { regionId, payload, native: nativeRoom(payload, loaded), captureDeps: LAB_CAPTURE_DEPS };
    let back;
    try {
        const opened = mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS });
        const refusal = labLoadRefusal(asPanelDocument(opened.session.record, regionId), regionId, registry);
        if (refusal) return { ok: false, why: refusal };
        back = savedPayloadOf(labClose(opened.session.record), ctx, savesPayloadOnly(payload));
    } catch (e) {
        return { ok: false, why: `the room "${regionId}" does not survive the Maze Lab's round trip — ${e.message}` };
    }
    if (bytes(back) !== bytes(payload)) {
        const keys = [...new Set([...Object.keys(back), ...Object.keys(payload)])]
            .filter((k) => bytes(back[k]) !== bytes(payload[k]));
        return {
            ok: false,
            why: `opening and closing the room "${regionId}" in the Maze Lab UNCHANGED would already rewrite it `
                + `(${keys.length ? keys.join(', ') : 'key order'}), so the door would edit it behind you.`,
        };
    }
    return { ok: true };
}

/**
 * ⛓ The sidecar entry that CARRIES the panel's room: its own, or — for a shared-world alias (no payload) — its
 * carrier's, the entry that shares the world and holds the payload (`procgenPlayerEngine`'s own alias rule).
 */
function carrierOf(sidecars, regionId) {
    const own = sidecars?.[regionId];
    if (!own || typeof own !== 'object') return null;
    if (own.playable_payload !== undefined) return { regionId, entry: own };
    if (typeof own.shared_world !== 'string') return null;
    for (const [id, e] of Object.entries(sidecars)) {
        if (e?.shared_world === own.shared_world && e.substrate === own.substrate && e.playable_payload !== undefined) {
            return { regionId: id, entry: e };
        }
    }
    return null;
}

/**
 * Open the Maze Room panel's current room in the Maze Lab; on the reader's close, the edited room replaces it.
 *
 * ⛔ IT REFUSES, IT DOES NOT THROW (the `openLabRoomEditor` contract, one caller up).
 *
 * @param {object} panel  the Maze Room panel (`loadedRoomForLab()`, `adoptRoomFromLab(world, next)`, `holdsLoadedWorld(world)`)
 * @param {object} [o]
 * @param {object} [o.bus]        passed to `openLabRoomEditor` (absent: the app's registered bus)
 * @param {object} [o.transport]  passed to `openLabRoomEditor` (absent: the mounted maze lab panel)
 * @param {object} [o.registry]   the substrate registry (tests)
 * @param {(r: {ok: boolean, regionId: string, changed?: boolean, says?: string[], why?: string}) => void} [o.onDone]  after the close is
 *   adopted (or refused); `loadedRoomDoneText(r)` is its sentence
 * @returns {{ok: boolean, why?: string, regionId?: string, note?: string, text?: string, again?: boolean, close: () => void}}
 *   `text`: the panel's sentence while the room is open. `again`: that room was open already, and the lab came forward.
 */
export function openLoadedRoomInLab(panel, {
    bus = null, transport = null, registry = substrateRegistry, onDone = null,
} = {}) {
    const room = typeof panel?.loadedRoomForLab === 'function' ? panel.loadedRoomForLab() : null;
    if (!room) {
        return refuse('the Maze Room panel has no room of a loaded world to open — load a world with a maze '
            + 'region and enter it first.');
    }
    if (typeof panel.adoptRoomFromLab !== 'function') {
        return refuse('the Maze Room panel cannot take an edited room back (no `adoptRoomFromLab`).');
    }
    const { world, regionId, rules, player } = room;
    const sidecars = rules?.preset_sidecars?.[String(player ?? '1')] ?? null;
    if (!sidecars?.[regionId]) {
        return refuse(`the loaded rules have no room for "${regionId}" (player ${player ?? '1'}), so there is `
            + 'nothing to open it from.');
    }
    if (sidecars[regionId].substrate !== SUBSTRATE) {
        return refuse(`"${regionId}" is a ${JSON.stringify(sidecars[regionId].substrate)} room, not a maze room.`);
    }
    const carrier = carrierOf(sidecars, regionId);
    if (!carrier) {
        return refuse(`"${regionId}" shares a level world, but no room of the loaded rules carries that world.`);
    }
    const entry = registry.get(SUBSTRATE);
    const decl = entry?.roomEditor;
    if (decl?.kind !== 'lab' || typeof entry?.deserializeWorld !== 'function') {
        return refuse('the maze substrate is not registered with a lab room editor and a deserializer.');
    }

    const loaded = carrier.entry.playable_payload;
    const viewOnly = isDerivedPayload(loaded);
    if (openRoom?.world === world) {
        openRoom.res.raise();
        return { ...openRoom.res, regionId, again: true };
    }

    const payload = lastSaved.get(world)?.payload ?? loaded;
    const base = roomBaseline(carrier.regionId, payload, { registry, loaded });
    if (!base.ok) return refuse(base.why);

    // ⛓ F2 — the map the loaded rules declare for the player, beside a view-only room's original (the lab's link)
    const mapDocument = rules?.region_atlas?.[String(player ?? '1')]?.map_document ?? null;
    const ctx = { regionId: carrier.regionId, payload, native: nativeRoom(payload, loaded), captureDeps: LAB_CAPTURE_DEPS, mapDocument };
    const opened = mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS });
    const payloadOnly = savesPayloadOnly(payload);
    const note = countedRequirementsNote(deserializeMazeWorldWithKinds(payload));
    const done = (r) => {
        if (openRoom?.world === world) openRoom = null;
        try { onDone?.(r); } catch { /* a caller's note must not lose the adopted room */ }
    };

    const res = openLabRoomEditor({
        page: decl.page,
        arm: decl.arm,
        room: opened.session.room,
        oneRoom: opened.session.oneRoom,
        record: asPanelDocument(opened.session.record, carrier.regionId),
        // ⛓ F2 — a VIEW-ONLY room's ORIGINAL, beside the document (absent for every other room)
        ...(opened.session.original ? { original: opened.session.original } : {}),
        bus,
        transport,
        // ⛓ Nothing was saved, so the room being played stays as it is
        onLeft: ({ gone }) => done({ ok: false, regionId, why: leftWithoutCloseText(regionId, { reopen: false, gone }) }),
        onRefused: (why, page) => done({ ok: false, regionId, why: notOpenedText(regionId, page, why) }),
        onSave(saved, { placed = [] } = {}) {
            let next;
            let kept;
            let nextWorld;
            try {
                kept = keepChecks(savedPayloadOf(saved, ctx, payloadOnly), loaded, carrier.regionId);
                next = kept.payload;
                // play shows the items AP placed there; `next`, what a later open starts from, keeps the room's own
                nextWorld = entry.deserializeWorld(placedMazePayload(rules, player ?? '1', next));
            } catch (e) {
                done({ ok: false, regionId, why: `the Maze Lab's save of "${regionId}" was refused — ${e.message}` });
                return;
            }
            const changed = bytes(next) !== bytes(payload);
            const checked = panel.loadedRoomForLab()?.checked ?? new Set(); // ⛓ now, not when the room was opened
            const says = checkSentences({ kept, placed, shown: placedMazePayload(rules, player ?? '1', loaded), checked });
            if (!changed && says.length === 0) {
                // ⛓ An unedited close is a NO-OP: the room is not touched at all.
                done({ ok: true, regionId, changed });
                return;
            }
            if (!panel.holdsLoadedWorld(world)) {
                done({ ok: false, regionId, why: otherWorldText(regionId) });
                return;
            }
            if (changed) {
                panel.adoptRoomFromLab(world, nextWorld);
                lastSaved.set(world, { payload: next, rules, player: String(player ?? '1'), regionId: carrier.regionId });
            }
            done({ ok: true, regionId, changed, ...(says.length > 0 ? { says } : {}) });
        },
    });
    // ⛓ Another room is open there: the same sentence as when the page says it
    if (res.refused) return { ...res, why: notOpenedText(regionId, res.page, res.refused) };
    if (!res.ok) return res;
    const close = () => {
        if (openRoom?.world === world) openRoom = null;
        res.close();
    };
    const handle = { ...res, close, regionId, text: viewOnly ? VIEW_ONLY_ROOM_TEXT : openInLabText(regionId), ...(note ? { note } : {}) };
    openRoom = { world, res: handle };
    return handle;
}

/**
 * ⛓ lab-nes-changed-rooms (⚖ the maintainer 2026-12-24, 70f7bc50): the loaded rules with the rooms changed in the lab written
 * over, which the NES view builds its ROM from. A copy: `rules` itself is never touched. A payload goes in without the items AP
 * placed; the converter writes those over it, as over a loaded one.
 * @param {object} rules             the loaded rules
 * @param {string} player
 * @param {Iterable<object>} worlds  the room objects in play
 * @returns {object} `rules` itself when none of `worlds` differs from what these rules hold
 */
export function rulesWithChangedRooms(rules, player, worlds) {
    const own = rules?.preset_sidecars?.[player];
    const changed = {};
    for (const world of worlds) {
        const saved = lastSaved.get(world);
        if (!saved || saved.rules !== rules || saved.player !== player) continue;
        const entry = own[saved.regionId];
        if (bytes(entry.playable_payload) !== bytes(saved.payload)) changed[saved.regionId] = { ...entry, playable_payload: saved.payload };
    }
    if (Object.keys(changed).length === 0) return rules;
    return { ...rules, preset_sidecars: { ...rules.preset_sidecars, [player]: { ...own, ...changed } } };
}

/** ⛓ The panel's sentence for what `onDone` was told. */
export function loadedRoomDoneText({ ok, regionId, changed, why, says = [] }) {
    if (!ok) return why;
    if (!changed && says.length === 0) return unchangedText(regionId);
    return [...(changed ? [changedText(regionId)] : []), ...says].join(' ');
}

/**
 * ⛓⛓ THE PRESS: the lab's tab is opened again when it was closed (`ensureRoomEditorHost`, as for the lab's other doors),
 * then the room.
 * @param {object} panel
 * @param {object} [o]  `openLoadedRoomInLab`'s, and `host`: what `ensureRoomEditorHost` takes (tests)
 * @returns {Promise<object>} `openLoadedRoomInLab`'s answer, or the refusal of the lab's tab
 */
export async function pressEditInLab(panel, { host = {}, ...o } = {}) {
    let ready;
    try {
        ready = await ensureRoomEditorHost(SUBSTRATE, host);
    } catch (e) {
        ready = { ok: false, why: e.message }; // creating the tab threw: an answer, never a press that says nothing
    }
    if (ready.ok) return openLoadedRoomInLab(panel, o);
    console.error('[mazeRoom] the maze lab did not open:', ready.why);
    return refuse(LAB_NOT_OPENED_TEXT);
}
