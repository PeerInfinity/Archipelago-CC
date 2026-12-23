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
 * ── ⛓⛓⛓ WHAT A SAVE MEANS: PARITY WITH THE PANEL'S OWN EDITOR (⚖ lab-14 / js-32, 2026-12-04) ─────
 * The panel's world IS the procgenPlayer warehouse's object (`publishLoadRegion` hands it over), and today's editor
 * mutates it in place: an edit lasts for the session, every shared-world alias sees it, and nothing else moves. The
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
 *       omits it and `save` recomputes it. The panel's editor never recomputes it, so the door keeps the room's OWN value
 *       (or its absence): recomputing would change what an edit means for the game.
 *   (b) **an empty `itemLib`** the room did not carry — the serializer's empty diff against the defaults. Dropped. A
 *       non-empty one (an edit placed an item the defaults lack) is kept.
 *   (c) **key order** — `save`'s entry-gates merge re-appends `entry_gates`. The room's own keys go back in its own
 *       order; a key the edit added is appended.
 * ⛔ The hub's `mazeRegionRoundTrip` is UNCHANGED: it still adds (a)/(b) and re-appends (c), so the APWorld editor's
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
 * ── ⛓⛓ S5 maze-panel-edit-in-lab: CONNECTED TO A SERVER (⚖ the maintainer 2026-12-23) ─────────
 * A room that can be edited is not changed while connected, whichever came first:
 *   · the press is refused (`CONNECTED_REFUSAL_TEXT`); a Seedling room opens as usual, since the lab only shows it;
 *   · a CLOSE while connected uses nothing and keeps the changes: the next open starts from them (`lastSaved`);
 *   · on connecting, `putBackChangedRooms` puts every room changed earlier back as it was loaded, and keeps its changes.
 * ⚠ A player who already walked through a change into another room stays there.
 * The panel only calls: `pressEditInLab`, `putBackChangedRooms`, `forgetReplacedRooms`; the sentences are here too.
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
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { LAB_CAPTURE_DEPS, countedRequirements, countedRequirementsNote } from './mazeLabCapture.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { placedMazePayload } from '../procgenCore/placedMazeItems.js';

const SUBSTRATE = 'maze';
const LSP = 'longestShortestPath';
const ITEM_LIB = 'itemLib';

/**
 * ⛓ The payload the door last saved for a world, keyed on the world OBJECT — so a second open of the same room starts
 * from the first edit. Runtime only: a rules reload re-deserializes, the old object goes, and its entry with it.
 */
const lastSaved = new WeakMap();

/**
 * ⛓ The rooms changed since their world was loaded: world object → `{regionId, playing, original}`. `playing` is the
 * payload the room is played from now, `original` the loaded one with the world's own fields (`{payload, fields}`).
 * While connected `playing` is the original, and `lastSaved` still holds the changes.
 */
const changedRooms = new Map();

/** ⛓ The room open in the lab through this door: `{world, res}`, or null. The lab holds one room at a time. */
let openRoom = null;

/** ⛓ The panel's two answers. A panel without them is not connected, and its room is still the loaded one. */
const isConnected = (panel) => panel.isConnectedToServer?.() === true;
const isStillLoaded = (panel, world) => panel.holdsLoadedWorld?.(world) !== false;

/* ── The panel's sentences (⚖ the maintainer 2026-12-23, exactly these) ── */
export const CONNECTED_REFUSAL_TEXT = "You are connected, so this room can't be changed.";
export const VIEW_ONLY_ROOM_TEXT = 'This room comes from a Seedling level, so the maze lab only shows it. '
    + "You can make a copy there; a copy doesn't change this game.";
export const openInLabText = (name) => `"${name}" is open in the maze lab. Press CLOSE there to bring your changes back.`;
export const changedText = (name) => `"${name}" now has your changes from the maze lab. They last until a world is loaded again.`;
export const unchangedText = (name) => `"${name}" was not changed.`;
export const otherWorldText = (name) => `Your changes to "${name}" were not used, because another world was loaded.`;
export const keptWhileConnectedText = (name) => `You are connected, so your changes to "${name}" are not used. `
    + 'They are kept: disconnect, press Edit in Maze Lab ▸, then CLOSE, and they are back.';

/**
 * ⛓ Forget the changed rooms of a world that is no longer loaded. For the panel to call when a world is loaded; a room
 * the loaded world still holds is kept, so the order of the load's events does not matter.
 */
export function forgetReplacedRooms(panel) {
    for (const world of [...changedRooms.keys()]) if (!isStillLoaded(panel, world)) changedRooms.delete(world);
}

/**
 * ⛓⛓ ON CONNECTING (⚖ the maintainer 2026-12-23): every changed room of the loaded world is as it was loaded, and its changes
 * are kept: the next open starts from them. For the panel to call once the login is applied; a second call finds nothing.
 * @returns {{regionId: string, world: object, text: string}[]} the rooms put back, each with its sentence
 */
export function putBackChangedRooms(panel) {
    forgetReplacedRooms(panel);
    const back = [];
    for (const [world, room] of changedRooms) {
        if (bytes(room.playing) === bytes(room.original.payload)) continue;
        panel.adoptRoomFromLab(world, room.original.fields);
        room.playing = room.original.payload;
        back.push({ regionId: room.regionId, world, text: keptWhileConnectedText(room.regionId) });
    }
    return back;
}

/** ⛔ TEST-ONLY, and named so. */
export function _resetDoorForTests() {
    changedRooms.clear();
    openRoom = null;
}

/** ⛔ TEST-ONLY, and named so. */
export function _lastSavedPayloadOf(world) {
    return lastSaved.get(world) ?? null;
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
 * ⛓⛓ THE ROOM'S ROUND TRIP, WITHOUT THE LAB'S LOAD CHECK: open (the lab's capture) → the lab's close (with `edit`, or
 * none) → the door's save → the corrections. The byte-level contract the capture owes every committed room, whether or
 * not the hosted lab can load its document today (a Seedling room cannot — `labLoadRefusal`).
 * @returns {object} the payload the door would adopt
 */
export function labRoundTrip(regionId, payload, edit = null) {
    const ctx = { regionId, payload, captureDeps: LAB_CAPTURE_DEPS };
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
export function roomBaseline(regionId, payload, { registry = substrateRegistry } = {}) {
    const ctx = { regionId, payload, captureDeps: LAB_CAPTURE_DEPS };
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
 * @param {object} panel  the Maze Room panel (`loadedRoomForLab()`, `adoptRoomFromLab(world, next)`)
 * @param {object} [o]
 * @param {object} [o.bus]        passed to `openLabRoomEditor` (absent: the app's registered bus)
 * @param {object} [o.transport]  passed to `openLabRoomEditor` (absent: the mounted maze lab panel)
 * @param {object} [o.registry]   the substrate registry (tests)
 * @param {(r: {ok: boolean, regionId: string, changed?: boolean, why?: string}) => void} [o.onDone]  after the close is
 *   adopted (or refused); `loadedRoomDoneText(r)` is its sentence
 * @returns {{ok: boolean, why?: string, regionId?: string, note?: string, text?: string, again?: boolean, close: () => void}}
 *   `text`: the panel's sentence while the room is open. `again`: that room was open already, and the lab came forward.
 *
 * ⛓ The panel answers two more questions, each optional: `isConnectedToServer()` (a room that can be edited is refused, and
 * a CLOSE while connected keeps the changes without using them) and `holdsLoadedWorld(world)` (does the loaded world
 * still hold this room object?).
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
    if (!viewOnly && isConnected(panel)) return refuse(CONNECTED_REFUSAL_TEXT);
    if (openRoom?.world === world) {
        openRoom.res.raise();
        return { ...openRoom.res, regionId, again: true };
    }

    const payload = lastSaved.get(world) ?? loaded;
    const base = roomBaseline(carrier.regionId, payload, { registry });
    if (!base.ok) return refuse(base.why);

    // ⛓ F2 — the map the loaded rules declare for the player, beside a view-only room's original (the lab's link)
    const mapDocument = rules?.region_atlas?.[String(player ?? '1')]?.map_document ?? null;
    const ctx = { regionId: carrier.regionId, payload, captureDeps: LAB_CAPTURE_DEPS, mapDocument };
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
        onSave(saved) {
            let next;
            let nextWorld;
            try {
                next = savedPayloadOf(saved, ctx, payloadOnly);
                // play shows the items AP placed there; `next`, what a later open starts from, keeps the room's own
                nextWorld = entry.deserializeWorld(placedMazePayload(rules, player ?? '1', next));
            } catch (e) {
                done({ ok: false, regionId, why: `the Maze Lab's save of "${regionId}" was refused — ${e.message}` });
                return;
            }
            // ⛓ Against the room IN PLAY, not the one the lab opened: after a disconnect the lab opens the kept changes,
            //   and a CLOSE without a further edit brings them back.
            const playing = changedRooms.get(world)?.playing ?? loaded;
            if (bytes(next) === bytes(playing)) {
                // ⛓ A close that gives the room in play is a NO-OP: the room is not touched at all. Kept changes that
                //   were undone in the lab are not kept any longer.
                if (bytes(next) !== bytes(payload)) lastSaved.set(world, next);
                done({ ok: true, regionId, changed: false });
                return;
            }
            if (!isStillLoaded(panel, world)) {
                done({ ok: false, regionId, why: otherWorldText(regionId) });
                return;
            }
            lastSaved.set(world, next);
            if (isConnected(panel)) {
                done({ ok: false, regionId, why: keptWhileConnectedText(regionId) });
                return;
            }
            const room = changedRooms.get(world) ?? { original: { payload: loaded, fields: { ...world } } };
            changedRooms.set(world, { ...room, regionId, playing: next }); // before the adoption, which draws the panel
            panel.adoptRoomFromLab(world, nextWorld);
            done({ ok: true, regionId, changed: true });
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

/** ⛓ The panel's sentence for what `onDone` was told. */
export function loadedRoomDoneText({ ok, regionId, changed, why }) {
    if (!ok) return why;
    return changed ? changedText(regionId) : unchangedText(regionId);
}

/**
 * ⛓⛓ THE PRESS: the lab's tab is opened again when it was closed (`ensureRoomEditorHost`, as for the lab's other doors),
 * then the room. A press that is refused while connected opens no tab.
 * @param {object} panel
 * @param {object} [o]  `openLoadedRoomInLab`'s, and `host`: what `ensureRoomEditorHost` takes (tests)
 * @returns {Promise<object>} `openLoadedRoomInLab`'s answer, or the refusal of the lab's tab
 */
export async function pressEditInLab(panel, { host = {}, ...o } = {}) {
    const early = refusalWhileConnected(panel);
    if (early) return early;
    let ready;
    try {
        ready = await ensureRoomEditorHost(SUBSTRATE, host);
    } catch (e) {
        return refuse(e.message); // creating the tab threw: an answer, never a press that says nothing
    }
    return ready.ok ? openLoadedRoomInLab(panel, o) : ready;
}

/** ⛓ The refusal a press gets while connected, for a room of the loaded rules that could be edited; else null. */
function refusalWhileConnected(panel) {
    const room = panel?.loadedRoomForLab?.() ?? null;
    if (!room || !isConnected(panel)) return null;
    const carrier = carrierOf(room.rules?.preset_sidecars?.[String(room.player ?? '1')], room.regionId);
    return carrier && !isDerivedPayload(carrier.entry.playable_payload) ? refuse(CONNECTED_REFUSAL_TEXT) : null;
}
