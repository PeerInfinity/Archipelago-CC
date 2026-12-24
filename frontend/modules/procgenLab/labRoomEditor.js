/**
 * procgenLab/labRoomEditor — **THE HOST SIDE OF THE ROOM-EDITOR CONTRACT
 * FOR SUBSTRATES WHOSE EDITOR IS A LAB PAGE.**
 *
 * EDITOR INTEGRATION arc, slice W3 (the editor-integration plan §3.2,
 * §9). `regionEditors.getRegionEditor(id)` resolves a registry entry whose
 * `roomEditor.kind` is `'lab'` to this module's `openLabRoomEditor`, bound to
 * the entry's own `page` and `arm`. The maze and Seedling substrates therefore
 * get an `Edit ▸`-shaped door with NO second editor written for either: the
 * door is the lab page the arc already built, hosted in that substrate's lab panel
 * (`mazeProcgenLabPanel` / `seedlingProcgenLabPanel`, `labModules.js`).
 *
 * ── ⛓⛓⛓ THREE MOVES ──────────────────
 *
 *   1. **A DOCUMENT IN** — `procgenLab:load` carries the SET document
 *      (`payload` is an OPAQUE object to `assertLoad`), and each page's
 *      `load` SNIFFS it through the ONE classifier it already has, so a region
 *      library / level set / overlay lands on the SET arm's intake instead of
 *      the lab-level box.
 *   2. **ONE ROOM** — `procgenLab:navigate` with the page's own grammar,
 *      `?source=<arm>&room=<n>`. ⛔ The ARM is the registry entry's, not this
 *      file's: the maze's SET arm is `?source=set` and Seedling's edit arm is
 *      `?source=edit`, and a table here naming them would be the second place
 *      those two words live.
 *   3. **THE FOLDED DOCUMENT OUT** — `procgenLab:levelChanged`, whose payload
 *      is a `labRoomEnvelope` while a SET arm holds a session. The page's own
 *      close folds ONE `replace-room` into the record and re-announces.
 *
 * ── ⛔⛔ ONLY THE PAGE'S CLOSE OF **THIS** OPENING IS A SAVE ────────────
 *
 * ⚖ the maintainer 2026-12-20. Each press sends an opening `{id, room}` beside
 * the document, and the page reports that id with a state (`labOpening.js`):
 * `onSave` fires on `closed` with OUR id, in an envelope, because the record
 * travels there. ⛔ "No room is open any more" is NOT a save: a source switch,
 * another document, a reload and a moved room look the same.
 *
 * Every opening ends in exactly ONE of three calls, or in none after the
 * host's own `close()`:
 *   `onSave(record)`   the page's CLOSE
 *   `onLeft()`         it ended any other way; nothing is saved
 *   `onRefused(why)`   the page did not take the document; `why` is
 *                      `labOpening.OPENING_REFUSAL_REASONS`' word
 *
 * ⚠ Trap 599's
 * family: a wait on the number of edits cannot tell one three-cell stroke from
 * three presses, and a close that folded a NO-OP room session would move no
 * count at all — the host would sit forever on a room the reader already shut.
 * The state is a fact about the page's session, published by the page,
 * and it is the same signal whether the reader made 0 edits or 40.
 *
 * ── ⛓ WHY THE PANEL INSTANCES ARE REGISTERED HERE ────────────────────
 *
 * `ui:activatePanel` matches on `componentType` and raises the FIRST panel of
 * that type. Since procgen-lab-split each lab has its own type, but a reader may
 * still open two labs of one kind (`allowMultipleInstances`), so a host that
 * needs a particular mount cannot ask the layout by name; it needs the INSTANCE. The
 * panel registers itself on mount and drops itself on `destroy()` — per mount,
 * because a remounted panel that kept the old mount's entry would hand a
 * caller an iframe that is already `about:blank`.
 *
 * ⛔ THIS MODULE IMPORTS NOTHING FROM A SUBSTRATE. `procgenCore/` is the
 * shared vocabulary (`bindingContract`'s own line); a host that imported
 * `mazeRoom/` or `seedlingDemo/` would be the second place that knows what a
 * maze room is, and its own test asserts the import list.
 */

import { LAB_EVENTS, SUBSTRATES, addressedTo } from '../procgenCore/labProtocol.js';
import {
    OPENING_CLOSED, OPENING_HELD, OPENING_LEFT, OPENING_OPEN, OPENING_REFUSED, REFUSED_ROOM, REFUSED_ROOM_OPEN, newOpeningId,
} from '../procgenCore/labOpening.js';
import { isSetRecordEnvelope } from '../procgenCore/labRoomEnvelope.js';
import { LAB_MODULES } from './labModules.js';
/**
 * ⛓ EDITOR INTEGRATION W4 — **THE WIRE FORMAT, FROM THE ONE PLACE IT LIVES.**
 * `shared/communicationProtocol.js` is what `AdapterClient` speaks, so a
 * transport that minted its own message names would be the second spelling of a
 * handshake the client alone decides. ⛔ `shared/` is a SUBMODULE and is READ,
 * never edited.
 */
import { MessageTypes, createMessage } from '../shared/communicationProtocol.js';
import { handshakeStep, newHandshakeState } from '../iframeAdapter/iframeHandshake.js';

const MODULE_ID = 'procgenLabRoomEditor';

/**
 * ⛓ **WHAT THIS HOST DECLARES IN `ADAPTER_READY`** — a HOST PARAMETER, and one
 * entry where the app adapter's `IframeAdapterCore.CAPABILITIES` has four. Both
 * are honest: a standalone lab page fronts an event bus and nothing else — no
 * dispatcher, no stateManager, no logging config. ⚠ Measured: no child keys on
 * the list (`shared/adapterClient.js` names `capabilities` only in its OWN
 * outbound `IFRAME_READY`, and `connect()` resolves on `ADAPTER_READY` arriving
 * at all), so a row is the only thing that can hold either list honest.
 */
const PAGE_CAPABILITIES = ['eventBus'];

/* ══════════════════════════════════════════════════════════════════════
 * THE LIVE PANEL INSTANCES
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE APP'S BUS IS REGISTERED, NOT IMPORTED, AND
 * THAT IS A DEFECT W4 FOUND BY DRIVING ITS OWN CHANGE.**
 *
 * This module imported `app/core/eventBus.js` for ONE thing: the DEFAULT value
 * of `openLabRoomEditor`'s `bus`. W4 gave `lab.html` a reason to import this
 * module (a world strip opening a Seedling room needs the contract), and
 * MEASURED what that costs a page whose own docblock says *"a standalone static
 * page — no frontend, no GL panel, no eventBus"*: importing this file printed
 * **`[centralRegistry] CentralRegistry initialized`**, and the edge is
 * `app/core/eventBus.js` itself. That is trap 829's family exactly — a
 * `loadable` module that drags the whole app graph in behind one import — one
 * host over.
 *
 * ⛓ **THE CURE IS THE INVERSION THIS FILE ALREADY USES FOR PANELS.** The panel
 * registers ITSELF on mount; now it registers the app's BUS the same way, at
 * its own import, where `eventBus` is already in the graph. ⛔ Not a dynamic
 * import: `openLabRoomEditor` is SYNCHRONOUS by contract (*"it refuses, it does
 * not throw and it does not hang"*) and awaiting a module would make every
 * refusal a promise. ⛓ And it cannot silently answer nothing: a caller with no
 * bus and no registered one has no panel either (a panel can only be mounted if
 * `procgenLabPanelUI` was imported, and importing it is what registers the
 * bus), so `findLabPanel` refuses BY NAME first.
 */
let APP_BUS = null;

/** Called by `procgenLabPanelUI.js` at ITS import — the app's own bus, once. */
export function registerAppEventBus(bus) {
    APP_BUS = bus;
}

/** ⛓ TEST-ONLY, and named so, beside `clearLabPanelInstances`. */
export function appEventBus() {
    return APP_BUS;
}

/** ⛓ Mounted `ProcgenLabPanelUI`s, newest last. See the docblock for why. */
const instances = new Set();

/** Called by `ProcgenLabPanelUI`'s constructor — ONE entry per MOUNT. */
export function registerLabPanelInstance(panel) {
    instances.add(panel);
}

/** Called by `ProcgenLabPanelUI.destroy()`. Idempotent. ⛓ The panel's page goes with it, and so does a room open there. */
export function unregisterLabPanelInstance(panel) {
    instances.delete(panel);
    for (const end of [...(openingsOf(panel).waiting.values())]) end();
}

/**
 * ⛓ What this host knows of one panel's openings: the ORDER their documents were sent in (an id seen later in the page
 * than ours has taken our place; an older one is old news), and those still waiting, each with the call that ends it.
 */
const openings = new WeakMap();
const openingsOf = (panel) => {
    if (!openings.has(panel)) openings.set(panel, { order: new Map(), waiting: new Map(), openId: null });
    return openings.get(panel);
};

/** ⛓ Every mounted lab panel, in mount order. */
export function labPanelInstances() {
    return [...instances];
}

/**
 * ⛓ The mounted panel showing `page`'s lab, or `null`. ⚠ `allowMultipleInstances`
 * is true, so a reader may have two maze labs open; the FIRST is taken and the
 * refusal below never fires for that case — which is the honest behaviour, a
 * host cannot know which of two identical panels the reader meant.
 */
export function findLabPanel(page) {
    for (const panel of instances) if (panel?.substrate === page) return panel;
    return null;
}

/** ⛔ TEST-ONLY, and named so — `substrateRegistry.clear()`'s convention. */
export function clearLabPanelInstances() {
    instances.clear();
}

/* ══════════════════════════════════════════════════════════════════════
 * THE DOOR
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ A refusal is a RETURN VALUE, never a throw — see `openLabRoomEditor`. */
const refuse = (why, more = {}) => ({ ok: false, why, ...more, isOpen: () => false, raise() {}, close() {} });

/**
 * Open room `room` of `record` in `page`'s lab, and call `onSave(record)` ONCE
 * when the reader closes it.
 *
 * ⛔ **IT REFUSES, IT DOES NOT THROW AND IT DOES NOT HANG.** Every way this can
 * fail before the page has the document — an unknown page, no panel mounted,
 * a payload the protocol refuses — comes back as `{ok: false, why}` in the same
 * call. The caller (`procgenPipelineUI._editRegion`, a set editor's strip) has
 * a message box and no way to time out an iframe; a promise that never settled
 * would be a room the reader is waiting on with nothing on screen.
 *
 * ⚠ AND THERE IS NO TIMER AFTER THAT. Once the document is in the page, the
 * only thing left is a PERSON editing a room, and a deadline on that would
 * discard their work at whatever number this file guessed.
 *
 * @param {object} opts
 * @param {'maze'|'seedling'} opts.page  which lab page (the registry entry's)
 * @param {string} opts.arm        that page's `?source=` for its SET arm
 * @param {number} opts.room       0-based index into the document's rooms
 * @param {object} opts.record     the SET document to hand in
 * @param {(record:object, how:{numbers:Array<number|null>|null, leftOut:object[], placed?:object[]})=>void} opts.onSave  called ONCE, on the
 *   page's CLOSE of this opening. `how`: `labOpening`'s `numbers` (null: no room moved), `leftOut` and `placed`
 * @param {(record:object, room:number)=>object} [opts.oneRoom]  a host that handed over ONE room and reads the first room of
 *   what comes back: makes that document again when rooms were added or moved there. `room`: its number in `record`
 * @param {(how:{gone:boolean})=>void} [opts.onLeft]  called ONCE instead, when the room ended any other way. `gone`: it was removed there
 * @param {(reason:string, page:string)=>void} [opts.onRefused]  called ONCE instead, when the page did not take the document
 * @param {{lineageId: string, parent: string}} [opts.library]  F3: the library version this edit continues
 *   (a Lab sets version the game is playing); the page checks it in its own library before using it
 * @param {{region_id: string, playable_payload: object, map_document?: string}} [opts.original]  F2: a VIEW-ONLY
 *   room 0's ORIGINAL room, beside the document (never inside it), for the page's "Make an editable copy"
 * @param {object} [opts.bus]      the event bus. Absent, the APP's registered one
 *   (`registerAppEventBus`, called by `procgenLabPanelUI` at its import) — ⛔ this
 *   module does not IMPORT it, see the registry docblock
 * @param {object} [opts.transport] a PANEL-SHAPED host (EDITOR INTEGRATION W4,
 *   §9.6 #1) — `{substrate, iframeId, load, navigate, release?, raise?, _note?}`. Supplied,
 *   it REPLACES the mounted-panel lookup, which is what lets a lab PAGE be the
 *   host. See `createPageLabTransport`.
 * @returns {{ok:boolean, why?:string, refused?:string, isOpen:()=>boolean, raise:()=>void, close:()=>void}}
 *   `refused` (with `page`): the reason word, when ANOTHER room is known to be open on that panel (nothing was sent)
 */
export function openLabRoomEditor({
    page, arm, room = 0, record, onSave, onLeft = () => {}, onRefused = () => {}, bus = null, transport = null, library = null, original = null, destination = null,
    oneRoom = null,
} = {}) {
    const theBus = bus ?? APP_BUS;
    if (!SUBSTRATES.includes(page)) {
        return refuse(`labRoomEditor: page is ${JSON.stringify(page)}, not one of `
            + `[${SUBSTRATES.join(', ')}]. It names the LAB PAGE this substrate's rooms are `
            + 'edited on, and there is no page for anything else.');
    }
    if (typeof arm !== 'string' || arm === '') {
        return refuse(`labRoomEditor: arm is ${JSON.stringify(arm)} — it must be the `
            + `${page} page's own \`?source=\` for the arm that holds a SET document. ⛔ It `
            + 'comes off the registry entry, because this file must not be the second place '
            + 'those words are spelled.');
    }
    if (!Number.isInteger(room) || room < 0) {
        return refuse(`labRoomEditor: room is ${JSON.stringify(room)} — it must be a `
            + 'non-negative integer index into the document\'s rooms.');
    }
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
        return refuse(`labRoomEditor: record must be the SET document object, got `
            + `${JSON.stringify(record)}. ⛔ A REGION alone is not enough: the lab door hands `
            + 'the page a whole document and asks for room n of it, because that is what its '
            + 'SET arm edits — a caller holding only one region wants the `panel` kind.');
    }
    if (typeof onSave !== 'function') {
        return refuse('labRoomEditor: onSave must be a function — it is the ONLY return '
            + 'path, and an open room whose close reached nobody would lose the edit '
            + 'silently.');
    }

    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W4 (§9.6 #1) — **A TRANSPORT WHOSE HOST IS A
     * PAGE.** `findLabPanel` resolves a mounted lab panel INSTANCE,
     * which exists in the app and does NOT exist inside `lab.html` — and ⚖ Q4
     * ruled `lab.html` is the world editor's page, so a world strip opening a
     * Seedling room has no panel to find. An injected transport is a
     * PANEL-SHAPED object (`substrate`, `iframeId`, `load`, `navigate`,
     * `raise?`, `_note?`) and everything below is unchanged: the three phases,
     * the ONE navigate, the one call at the end. ⛔ The `bus` is already a
     * parameter, which is the other half — a page hands in its own.
     */
    const panel = transport ?? findLabPanel(page);
    if (!panel) {
        const name = LAB_MODULES[page].title;
        return refuse(`labRoomEditor: no ${name} panel is mounted. `
            + `Open "${name}" first. ⛔ Said rather than opened: this `
            + 'module holds no layout and a host that added a panel behind the reader would '
            + 'be a second thing deciding what is on screen.');
    }

    // ⛓ Best-effort, and the row does not depend on it: a hidden Golden Layout
    //   tab has a ZERO-sized canvas, so an unraised panel is a room nobody can
    //   click. `raise()` goes through GL's own API because `ui:activatePanel`
    //   raises the FIRST panel of a type, and a reader may open two of one lab.
    try { panel.raise?.(); } catch { /* the layout may be mid-teardown */ }

    if (!theBus) {
        return refuse('labRoomEditor: no event bus — the app registers its own at '
            + '`procgenLabPanelUI`\'s import and a PAGE hands one in. ⛔ Said rather than '
            + 'defaulted: a door whose close reached nobody would lose the edit silently.');
    }

    /**
     * ⚖ the maintainer 2026-12-20 — one room at a time. The page refuses a second one itself; this is the same answer
     * at the press, when the page itself last reported a room open there, so the panel never says "Editing …" first.
     * In any doubt the document is sent and the page decides.
     */
    const known = openingsOf(panel);
    if (known.openId !== null) {
        return refuse(`labRoomEditor: another room is still open in the ${page} lab.`, { refused: REFUSED_ROOM_OPEN, page });
    }

    const opening = { id: newOpeningId(), room };
    let sent;
    try {
        // ⛓ F3 — the library version this edit continues travels BESIDE the document, never inside it (its hash is
        //   pinned)
        // ⛓ F2 lab-maze-derived-view-copy — a VIEW-ONLY room's ORIGINAL travels beside it the same way (the round trip
        //   puts it on the session only for such a room, so every other load is the call it was)
        const beside = { ...(library ? { library } : {}), ...(original ? { original } : {}), ...(destination ? { destination } : {}), opening };
        sent = panel.load(record, beside);
    } catch (e) {
        return refuse(`labRoomEditor: the ${page} lab refused the document — ${e.message}`);
    }
    // ⚠ `false` is NOT a failure: the panel QUEUES a load for a frame that has
    //   not connected and flushes it on `iframe:appReady`. Only a throw is one.

    const search = `?source=${arm}&room=${room}`;

    /**
     * ⛓⛓ THE THREE PHASES, AND EACH ONE IS A FACT THE PAGE PUBLISHED.
     *   'holding'   — waiting for the page to report it holds OUR document
     *   'open'      — the page reported our room open; the reader is editing
     *   'done'      — one of the three calls has been made, or `close()` was
     */
    let phase = 'holding';
    let navigated = false;
    /** Has the page reported our id yet? Before that, "no opening" is only a page that is still starting. */
    let seen = false;
    /**
     * ⚠ `false` is a load the panel QUEUED: the first `ready` is then the page it was queued for, not a reload. The queue
     * goes out on `iframe:appReady`, and the page posts that and its `ready` in one go (`labBridge`), so no press falls
     * between the two.
     */
    let startDue = sent === false;
    const mine = known.order.size;
    known.order.set(opening.id, mine);

    const finish = (call) => {
        if (phase === 'done') return;
        phase = 'done';
        theBus.unsubscribe?.(LAB_EVENTS.levelChanged, onLevel, MODULE_ID);
        theBus.unsubscribe?.(LAB_EVENTS.stateChanged, onState, MODULE_ID);
        theBus.unsubscribe?.(LAB_EVENTS.ready, onReady, MODULE_ID);
        known.waiting.delete(opening.id);
        if (known.openId === opening.id) known.openId = null;
        call?.();
    };
    const left = (report = null) => finish(() => onLeft({ gone: report?.gone === true }));

    /** One report of the page's opening. `record` only with an envelope: that is where a save's document is. */
    const judge = (report, record = null) => {
        if (phase === 'done') return;
        if (!report) {
            if (seen) left();
            return;
        }
        if (report.id !== opening.id) {
            // a refusal of somebody else's room, and old news, leave ours alone; a LATER document has replaced ours
            const theirs = known.order.get(report.id);
            if (report.state !== OPENING_REFUSED && theirs !== undefined && theirs > mine) left();
            return;
        }
        seen = true;
        if (report.state === OPENING_REFUSED) {
            finish(() => onRefused(report.reason, page));
        } else if (report.state === OPENING_LEFT) {
            left(report);
        } else if (report.state === OPENING_CLOSED) {
            if (known.openId === opening.id) known.openId = null;
            // ⛔ `stateChanged` comes first and carries no record: the envelope behind it is the save
            if (record) {
                const { numbers = null, leftOut = [], placed = null } = report;
                finish(() => onSave(numbers && oneRoom ? oneRoom(record, numbers[room]) : record, { numbers, leftOut, ...(placed ? { placed } : {}) }));
            }
        } else if (report.state === OPENING_OPEN) {
            phase = 'open';
            // ⛓ A removed room is the page's to answer for: "CLOSE that one first", said here, would drop its edits
            known.openId = report.gone ? null : opening.id;
        } else if (report.state === OPENING_HELD && record && !navigated) {
            // ⛓ The page holds the document: ask for our room. ⚠ ONCE
            navigated = true;
            try {
                panel.navigate(search);
            } catch (e) {
                // ⛔ REPORTED WHERE THE PANEL REPORTS, not swallowed
                panel._note?.(`labRoomEditor: ${e.message}`, true);
                panel.release?.(opening.id);
                finish(() => onRefused(REFUSED_ROOM, page)); // nobody ever saw that room
            }
        }
    };

    const onState = (data) => {
        if (addressedTo(data, panel.iframeId)) judge(data.opening);
    };
    const onLevel = (data) => {
        if (!addressedTo(data, panel.iframeId)) return;
        const payload = data.payload;
        if (isSetRecordEnvelope(payload)) judge(payload.opening, payload.record);
        // ⛔ The ladder payload: before our room opened it says nothing; after, the page shows another document
        else if (phase === 'open') left();
    };
    /** A NEW page in that frame holds nothing of ours, whatever the old one held. */
    const onReady = (data) => {
        if (!addressedTo(data, panel.iframeId)) return;
        if (startDue) startDue = false;
        else left();
    };

    known.waiting.set(opening.id, () => left());
    theBus.subscribe(LAB_EVENTS.levelChanged, onLevel, MODULE_ID);
    theBus.subscribe(LAB_EVENTS.stateChanged, onState, MODULE_ID);
    theBus.subscribe(LAB_EVENTS.ready, onReady, MODULE_ID);

    return {
        ok: true,
        /** Is our room open in the page right now? */
        isOpen: () => phase === 'open',
        /** Bring the lab to the front. */
        raise() { try { panel.raise?.(); } catch { /* the layout may be mid-teardown */ } },
        /** ⛓ Give up on this room: none of the three calls is made after it, and the page is told. */
        close() {
            if (phase === 'done') return;
            finish(null);
            try { panel.release?.(opening.id); } catch { /* the panel may be mid-teardown */ }
        },
    };
}

/**
 * ⛓ The shape `regionEditors.js` stores: a `roomEditor` declaration of kind
 * `'lab'` becomes ONE opener bound to that entry's page and arm, so the
 * pipeline's `open({region, contract, onSave})` and a set editor's strip call
 * the same function with the same words.
 */
export function bindLabRoomEditor({ page, arm }) {
    return (session = {}) => openLabRoomEditor({ ...session, page, arm });
}

/**
 * ⛓ …and the SECOND binding of the same kind: the host is a PAGE, so the
 * transport and its bus come from the caller and the panel registry is never
 * consulted. ⛔ A separate binder rather than an optional argument on the first
 * one, because *"which host"* is a fact about the CALLER and not about the
 * substrate — `regionEditors` resolves the registry entry and gets the panel
 * form; `lab.html` builds its own and gets this one.
 */
export function bindPageLabRoomEditor({ page, arm, transport, bus }) {
    return (session = {}) => openLabRoomEditor({ ...session, page, arm, transport, bus });
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ EDITOR INTEGRATION W4 — A TRANSPORT WHOSE HOST IS A PAGE (§9.6 #1)
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⛔⛔ **WHY `procgenLabPanelUI`'s HOST HALF COULD NOT BE REUSED — MEASURED.**
 * That class takes a Golden Layout `container`, publishes on the APP's
 * `eventBus` singleton, and moves every message through
 * `window.iframeAdapterCore` — whose constructor takes the app's bus, its
 * dispatcher and its dynamic-publisher registrar and which imports
 * `gameState/singleton.js`. None of those exist inside `lab.html`, and standing
 * one up there would import the app into a standalone page. ⇒ the transport is
 * the alternative, and it is the SMALLEST thing that can be one: the child page
 * already speaks `AdapterClient` (it installs its bridge under `?iframeId=`), so
 * what is missing is the four wire messages that client waits for.
 *
 * ⛓ **NOTHING ABOUT THE CONTRACT MOVES.** `openLabRoomEditor`'s three phases,
 * its ONE navigate and its one call at the end are unchanged; this supplies
 * the same members a panel does (`substrate`, `iframeId`, `load`, `navigate`,
 * `release`) and a bus.
 */

/**
 * ⛓ A bus for ONE page — `subscribe`/`unsubscribe`/`publish`, the three members
 * `openLabRoomEditor` uses. ⛔ Not the app's: `lab.html` has no app, and a
 * module-level singleton would leak one page's frames into the next mount.
 */
export function createPageLabBus() {
    const byEvent = new Map();
    return {
        subscribe(event, handler) {
            if (!byEvent.has(event)) byEvent.set(event, new Set());
            byEvent.get(event).add(handler);
        },
        unsubscribe(event, handler) {
            byEvent.get(event)?.delete(handler);
        },
        publish(event, data) {
            for (const handler of [...(byEvent.get(event) ?? [])]) handler(data);
        },
        /** ⛓ TEST-ONLY, and named so — how many listeners a close left behind. */
        count: (event) => (byEvent.get(event)?.size ?? 0),
    };
}

/**
 * ⛓⛓⛓ **THE WIRE MESSAGES AN `AdapterClient` WAITS FOR**, and where each rule
 * lives. ⛔ The names are `shared/communicationProtocol.js`'s own — this file
 * spells no message string of its own, for `labProtocol`'s reason.
 *
 * Four of them are `iframeAdapter/iframeHandshake.js`'s `handshakeStep`, the
 * reducer this transport shares with the APP's `iframeAdapterCore` — the two
 * hosts answer the same child, and before the helper they spelled the rules
 * twice (plan §17.1 row F10):
 *
 *   `IFRAME_READY`     → answer `ADAPTER_READY`, which RESOLVES the child's
 *                        `connect()` promise. Without it the client retries for
 *                        10 s and then rejects, and the page comes up with no
 *                        bridge at all (a working standalone page, silently).
 *                        `PAGE_CAPABILITIES` is what THIS host declares in it.
 *   `SUBSCRIBE_EVENT_BUS` → the child says which events it wants; recorded in
 *                        the handshake state, refused when the frame never sent
 *                        `IFRAME_READY`. ⚠ **CORRECTED**: this docblock used to
 *                        say the record lets *"a `load` sent before the
 *                        subscription be re-sent"*, and no host has ever done
 *                        that. The record is ROUTING, and only on the APP side
 *                        (`handleEventBusEvent` picks the frames an app-bus
 *                        event reaches); a page transport pushes straight down
 *                        its one frame and reads the set nowhere. It never
 *                        needed one either: `procgenCore/labBridge.js`
 *                        subscribes to its events BEFORE `notifyAppReady()`, the order its own docblock (`:17-19`) states
 *                        as the contract, so nothing can arrive early enough to
 *                        need re-sending.
 *   `IFRAME_APP_READY` → the child has subscribed AND drawn. This is the flush
 *                        point, and it is the SECOND catch-up
 *                        `feedback_iframe_adapter_gotchas` names: a publish
 *                        before this reaches nobody and is not even queued.
 *   `HEARTBEAT`        → answered because the client starts a beat on connect.
 *                        Nothing HERE depends on it (the app host stamps
 *                        `lastHeartbeat` and drops a 60 s-stale frame; this one
 *                        has a single frame it can see), and an unanswered beat
 *                        is not fatal to the client either — it reads no part of
 *                        the response (`shared/adapterClient.js:226-228`).
 *
 * The fifth is this transport's alone, and stays below:
 *
 *   `PUBLISH_EVENT_BUS` → everything the page says, `levelChanged` included.
 *
 * @param {object} o
 * @param {'maze'|'seedling'} o.page   which lab page this frame is
 * @param {string} o.src               the page's URL, WITHOUT `iframeId`/`hostOrigin`
 * @param {HTMLElement} o.mount        where the iframe goes
 * @param {object} [o.bus]             `createPageLabBus()`'s, by default
 * @param {Function} [o.listen]        `(target, event, handler) => void` — the
 *   page's own lifetime holder, so the `message` listener is retired with the
 *   arm. Defaults to `addEventListener`, which is what a node row hands a stub for
 * @param {Function} [o.note]          `(text, bad) => void` — the page's box
 * @param {Function} [o.onEvent]      `(what) => void` — called when the child
 *   becomes READY and on every event it publishes, so the host page can
 *   re-render its own readout. See the `IFRAME_APP_READY` branch for why
 * @param {object} [o.win]             the window (`globalThis`, by default)
 * @param {object} [o.doc]             the document (`win.document`, by default)
 * @returns {{substrate, iframeId, bus, iframe, load, navigate, raise, _note, dispose}}
 */
export function createPageLabTransport({
    page, src, mount, bus = createPageLabBus(), listen = null, note = () => {},
    win = globalThis, doc = null, onEvent = () => {},
} = {}) {
    const document_ = doc ?? win.document;
    const iframeId = `pagelab-${page}-${(win.__labTransportSeq = (win.__labTransportSeq ?? 0) + 1)}`;
    const origin = win.location?.origin ?? '';
    const iframe = document_.createElement('iframe');
    iframe.className = 'labRoomFrame';
    iframe.dataset.iframeId = iframeId;
    /**
     * ⛔ **THE ADDRESS IS SET BEFORE THE FRAME IS IN THE DOM.** `?iframeId=` is
     * how the child knows to install its bridge at all (both pages check it and
     * return early without it), and `&hostOrigin=` is what lets it target its
     * sends at us instead of falling back to `'*'`.
     */
    const join = src.includes('?') ? '&' : '?';
    iframe.src = `${src}${join}iframeId=${encodeURIComponent(iframeId)}`
        + `&hostOrigin=${encodeURIComponent(origin)}`;
    mount.appendChild(iframe);

    let ready = false;
    let disposed = false;
    const queued = new Map();

    const post = (type, data) => {
        const target = iframe.contentWindow;
        if (!target || disposed) return false;
        target.postMessage(createMessage(type, iframeId, data), origin || '*');
        return true;
    };

    const sendEvent = (eventName, eventData) => post(
        MessageTypes.EVENT_BUS_MESSAGE, { eventName, eventData },
    );

    /**
     * ⛓ ONE-DEEP PER VERB AND THE LAST SEND WINS — the panel's own queue rule
     * (a queue that replayed every press would make SEND mean *"this document,
     * eventually, after those other ones"*).
     */
    const flush = () => {
        for (const [eventName, eventData] of [...queued]) {
            queued.delete(eventName);
            sendEvent(eventName, eventData);
        }
    };

    let handshake = newHandshakeState();

    const onMessage = (event) => {
        const message = event?.data;
        if (disposed || !message || typeof message !== 'object') return;
        const id = message.clientId || message.iframeId || message.windowId;
        if (id !== iframeId) return;
        const T = MessageTypes;

        /** ⛓ the four rules, from the reducer the app adapter also runs */
        const step = handshakeStep(handshake, message, { capabilities: PAGE_CAPABILITIES });
        handshake = step.state;
        for (const reply of step.replies) post(reply.type, reply.data);
        for (const effect of step.effects) {
            if (effect.kind !== 'appReady') continue;
            ready = true;
            flush();
            /**
             * ⛓⛓⛓ **THE HOST IS TOLD, AND THAT IS NOT A CONVENIENCE.** `ready`
             * is the FLUSH POINT — the one fact that separates *"the frame is
             * loading"* from *"the document is in it"* — and a host page
             * publishes its readout from its own `render()`. Without this the
             * flip would be invisible until something else happened to
             * re-render, and a browser row waiting on it would read a STUCK
             * that was really a page nobody asked to repaint (traps 246/258's
             * family: a wait on a readout that no writer moves).
             */
            onEvent('ready');
        }
        /**
         * ⛓ The `refuse` effect has no channel HERE and is deliberately dropped:
         * the app host answers it with a `CONNECTION_ERROR`, this one has no
         * error path to the child and inventing one would be a new contract.
         * A host applies the effects it CAN.
         */
        if (step.handled) return;

        if (message.type === T.PUBLISH_EVENT_BUS) {
            bus.publish(message.data?.eventName, message.data?.eventData);
            onEvent(message.data?.eventName);
        }
    };

    if (listen) listen(win, 'message', onMessage);
    else win.addEventListener('message', onMessage);

    const address = () => ({ substrate: page, iframeId });

    const send = (eventName, payload) => {
        if (!ready) { queued.set(eventName, payload); return false; }
        return sendEvent(eventName, payload);
    };

    return {
        substrate: page,
        iframeId,
        bus,
        iframe,
        load: (payload, beside = {}) => send(LAB_EVENTS.load, { ...address(), payload, ...beside }),
        navigate: (search) => send(LAB_EVENTS.navigate, { ...address(), search }),
        /** The panel's `release`: a load still queued goes out without its opening; an unready page is told nothing. */
        release: (opening) => {
            const waiting = queued.get(LAB_EVENTS.load);
            if (waiting?.opening?.id === opening) delete waiting.opening;
            return ready ? sendEvent(LAB_EVENTS.release, { ...address(), opening }) : false;
        },
        /** ⛓ The frame is ON the page and there is no stack to raise it out of —
         *  a no-op that SAYS it is one rather than an absent member the opener
         *  would have to feature-detect. */
        raise: () => false,
        _note: (text, bad) => note(text, bad),
        ready: () => ready,
        dispose() {
            disposed = true;
            queued.clear();
            iframe.remove?.();
        },
    };
}
