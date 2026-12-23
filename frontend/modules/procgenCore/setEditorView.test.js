/**
 * procgenCore/setEditorView — **THE SET EDITOR'S DOM HALF, PINNED AND BOUND TWICE.**
 *
 * EDITOR v3 arc, slice E2b (the EDITOR v3 plan §27, §28).
 * `mountWatchSetEditor` moved out of `seedlingDemo/watchSetEditor.js` and into
 * `setEditorView.js` as `mountSetEditor(opts)`; what stayed behind is a BINDING
 * that hands Seedling's readers, ops and sentences in. Two things are proved
 * here and each needs its own kind of row:
 *
 *  1. ⛔⛔ **THE LIFT IS BYTE-INERT ON SEEDLING, AND IT IS PINNED RATHER THAN
 *     ASSERTED.** The `PIN` literal below was CAPTURED at the pre-lift head
 *     (`956af2029`) by driving `mountWatchSetEditor` — the real function, before
 *     it moved — over the hand-built DOM with a fixed op script, and the same
 *     script through the BINDING has to reproduce it byte for byte. A row that
 *     asked the moved code whether it agreed with itself would pass for ever
 *     (trap 250), which is E2a's own method one layer up (§26.3).
 *  2. ⛓⛓ **THE SECOND BINDING IS REAL, AND IT NEEDS NO PAGE.** The same mount
 *     is driven over `mazeRoom/mazeSetAdapter` and the committed
 *     `demo-maze-pack` — four rooms, endpoint-addressed links, a `region-library`
 *     document, a download with no AP companion. ⛔ That is the existence proof
 *     E2c's `lab.html` arm rests on: a lift whose only witness is a page that
 *     does not exist yet cannot be verified in isolation.
 *
 * ⛓ **THE DOM IS HAND-BUILT** — this repo's vitest is `environment: 'node'`
 * (see `vitest.config.js`), exactly as `editorView.test.js` says, and the fake
 * below honours the things the mount actually relies on: `addEventListener(type,
 * fn, {signal})` detaching on abort, `getElementById` finding only ATTACHED
 * nodes (so a rebuilt table does not answer for its predecessor), `innerHTML =
 * ''` detaching children, and a recording 2D context.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT — the change to `setEditorView.js` that reds it.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { loadAtlasSchema, loadRulesSchema } from './jsonSchemaFiles.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity, validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { labSetIdentity } from '../seedlingDemo/watchSetIdentity.js';
import { levelSetContentHash } from './levelSetReference.js';
import { createLifetime } from './pageLifetime.js';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { buildLevelSet } from '../seedlingDemo/levelSetExporter.js';
import { worldSetBindings } from '../mazeRoom/mazeSetLab.js';
import { seedlingWorld } from '../mazeRoom/setRooms.testkit.js';
import { indexOfRoom, roomRecordOf, roomSourceKind } from '../seedlingDemo/levelSetValidator.js';
import { createSeedlingEditAdapter } from '../seedlingDemo/seedlingEditAdapter.js';
import { createEditSession, resolveBase } from './editCore.js';
import { followRoom } from './setRoomFollow.js';
import { emptyLevel } from '../seedlingDemo/procgenLevel.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import {
    createSeedlingSetAdapter, createSetSession, setRecord, mergeRoomDoors, renumberRoomOp, renumberRoomRecord,
} from '../seedlingDemo/seedlingSetAdapter.js';
import { mountWatchSetEditor } from '../seedlingDemo/watchSetEditor.js';
import {
    SET_CHANGE_WHY, STALE_DOOR_TITLE, STALE_REPORT_NOTE, mountSetEditor,
} from './setEditorView.js';
import { exitArrowShapes } from './setEditorCore.js';
import { exitRuleKey } from './setOverlay.js';
import { BUNDLE_KINDS, readBundle } from '../presets/documentBundle.js';
import { loadJSZipNode } from '../../../scripts/procgen/loadJSZipNode.mjs';
import {
    createMazeSetAdapter, createSetSession as createMazeSetSession,
    emptyMazeOverlay, setRecord as mazeSetRecord,
} from '../mazeRoom/mazeSetAdapter.js';
/**
 * ⛓⛓⛓ EDITOR v3 E2c — **THE BINDING LIST MOVED, IT DID NOT GET COPIED.** §28.9
 * left it here as a literal for E2c to copy; a copy would have been two answers
 * to *"what is the maze's `exits.addressOf`"*, and the first slice to change one
 * would leave the other saying something else. It lives in
 * `mazeRoom/mazeSetLab.js` now, `lab.html`'s SET arm hands the SAME object to
 * the SAME mount, and the ten rows below are that module's rows too.
 */
import { mazeSetBindings } from '../mazeRoom/mazeSetLab.js';

/* ══════════════════════════════════════════════════════════════════════
 * ⛓ THE HAND-BUILT DOM — `editorView.test.js`'s discipline, widened to
 *   the handful of things a FORM needs
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ A recording 2D context: the claims are about what the mount DID. */
const recordingContext = (calls) => new Proxy({}, {
    get(_t, prop) {
        if (prop === 'canvas') return undefined;
        return (...args) => { calls.push(`${String(prop)}(${args.map((a) => (typeof a === 'object' ? '<obj>' : String(a))).join(',')})`); };
    },
    set(_t, prop, value) { calls.push(`${String(prop)}=${String(value)}`); return true; },
});

class FakeElement {
    constructor(doc, tag) {
        this.ownerDocument = doc;
        this.tagName = String(tag).toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.handlers = new Map();
        this.style = {};
        this.id = '';
        this.className = '';
        this._text = undefined;
        this.disabled = false;
        this.checked = false;
        this.value = '';
        this.clientWidth = 800;
        this.clientHeight = 200;
        if (this.tagName === 'CANVAS') {
            this.width = 1;
            this.height = 1;
            this.calls = [];
        }
    }

    /** ⛓ A canvas answers a RECORDING context; nothing else answers one at all. */
    getContext(kind) {
        if (this.tagName !== 'CANVAS' || kind !== '2d') return null;
        return recordingContext(this.calls);
    }

    getBoundingClientRect() {
        return { left: 0, top: 0, width: this.width ?? this.clientWidth, height: this.height ?? this.clientHeight };
    }

    appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        /**
         * ⛓⛓ **A `<select>` ADOPTS ITS FIRST OPTION** (EDITOR v3 E3a). ⛔ Added
         * because the fake DOM was MORE FORGIVING THAN A BROWSER and that is
         * what let §30.12 #1 hide here: a real `<select>` whose options are
         * replaced reports the FIRST option's value, and one whose options are
         * cleared reports `''`. Modelling neither meant a value simply persisted
         * across `innerHTML = ''`, so a row could not tell a panel that
         * PRESERVES its selection from one that merely never lost it.
         */
        if (this.tagName === 'SELECT' && child.tagName === 'OPTION' && this.value === '') {
            this.value = child.value;
        }
        return child;
    }

    removeChild(child) {
        this.children = this.children.filter((c) => c !== child);
        child.parentNode = null;
        return child;
    }

    /** ⛔ The ONE thing the mount uses it for — emptying a box. */
    set innerHTML(v) {
        if (v !== '') throw new Error(`FakeElement: innerHTML = ${JSON.stringify(v)} is not supported; the mount only ever empties a box`);
        for (const c of this.children) c.parentNode = null;
        this.children = [];
        // ⛓ …and an EMPTIED `<select>` has no value — see `appendChild`.
        if (this.tagName === 'SELECT') this.value = '';
    }

    get innerHTML() { return ''; }

    set textContent(v) {
        for (const c of this.children) c.parentNode = null;
        this.children = [];
        this._text = String(v);
    }

    get textContent() {
        if (this._text !== undefined) return this._text;
        return this.children.map((c) => c.textContent).join('');
    }

    /** ⛓ `<select>.options` — the mount reads its LENGTH to disable itself. */
    get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }

    addEventListener(type, fn, options = undefined) {
        if (!this.handlers.has(type)) this.handlers.set(type, new Set());
        this.handlers.get(type).add(fn);
        if (options?.signal) {
            options.signal.addEventListener('abort', () => { this.handlers.get(type)?.delete(fn); });
        }
    }

    removeEventListener(type, fn) { this.handlers.get(type)?.delete(fn); }

    listeners() { return [...this.handlers.values()].reduce((n, s) => n + s.size, 0); }

    dispatch(type, event = {}) {
        for (const fn of [...(this.handlers.get(type) ?? [])]) fn({ target: this, ...event });
    }
}

/** ⛓ Every element id `mountSetEditor` looks up, in the shape `watch.html` gives it. */
const PANEL_IDS = Object.freeze([
    'editSetOverview', 'editSetNote', 'editSetRooms', 'editSetRoom', 'editSetManifest',
    'editSetRoomForm', 'editSetExitList', 'editSetTargetExit', 'editSetOneWay',
    'editSetLocEntity', 'editSetLocName', 'editSetLocItem', 'editSetRuleTarget',
    'editSetRuleNote', 'editSetRuleJson', 'editSetRuleErrors', 'editSetReportOut',
    'editSetReportNote', 'editSetIdentity', 'editMinify',
    'editSetAddRoom', 'editSetDisconnect', 'editSetRuleCommit', 'editSetMarkLocation',
    'editSetReport', 'editSetGesture', 'editSetUndo', 'editRoomClose',
    'editDownloadSet', 'editDownloadRules', 'editDownloadBundle',
    // ⛓ H4c — the reverse link, `hidden` in the HTML of both pages.
    'editOpenApworldEditor',
]);

/** ⛓ The ids that are `<select>` in both documents this mount is bound in. */
const SELECT_IDS = Object.freeze([
    'editSetRoom', 'editSetExitList', 'editSetTargetExit', 'editSetLocEntity',
    'editSetRuleTarget',
]);

class FakeDocument {
    constructor() {
        this.root = new FakeElement(this, 'div');
        this.activeElement = null;
        this.byId = new Map();
        for (const id of PANEL_IDS) {
            /**
             * ⛓⛓ **THE `<select>`s ARE `<select>`s** (EDITOR v3 E3a). ⛔ They
             * were `div`s, which is why §30.12 #1 could not be seen from node:
             * a `div`'s `value` is an ordinary property that survives
             * `innerHTML = ''`, and a browser's `<select>` loses it. The five
             * ids below are `<select>` on `watch.html` and on `lab.html`.
             */
            const tag = id === 'editSetOverview' ? 'canvas'
                : (SELECT_IDS.includes(id) ? 'select'
                    : (id.startsWith('editSetRule') && id.endsWith('Json') ? 'textarea' : 'div'));
            const node = this.createElement(tag);
            node.id = id;
            // ⛓ the overview lives in a sized parent — `overviewLayout` reads it
            const holder = this.createElement('div');
            holder.clientWidth = 900;
            holder.appendChild(node);
            this.root.appendChild(holder);
        }
    }

    createElement(tag) { return new FakeElement(this, tag); }

    /** ⛔ ATTACHED nodes only — a rebuilt table must not answer for its predecessor. */
    getElementById(id) {
        const walk = (node) => {
            if (node.id === id) return node;
            for (const c of node.children) {
                const hit = walk(c);
                if (hit) return hit;
            }
            return null;
        };
        return walk(this.root);
    }
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓ THE SEEDLING HARNESS — D2's own fixture shape
 * ══════════════════════════════════════════════════════════════════════ */

const TILE = 16;
const ROOMS = 6;
const DEPS = Object.freeze({
    parseOel: parseOelLevel,
    tileSize: TILE,
    tileTypeForPlacement,
    rulesSchema: loadRulesSchema(),
    atlas: { game: 'set-editor-view-test', mapDocument: 'set-editor-view-test.json' },
});
const ATLAS_SCHEMA = loadAtlasSchema();

/**
 * ⛔ **THE SET IS GENERATED, NOT AUTHORED** — `buildLevelSet({link: true})` over
 * `emptyLevel` rooms, exactly as D2's own rows are (and `watchSetEditor.test.js`
 * says why: a document written to make a row pass is a row that measures
 * nothing). ⚠ THE BRIEF SAID `fixtures/seedling-demo-set*.json`; there is no
 * such fixture and D2's tests use this. §28.
 */
const generatedSet = (n = ROOMS, setId = 'set-editor-view-test') => buildLevelSet(
    Array.from({ length: n }, (_, level) => emptyLevel({ level })), { setId, link: true },
).set;

const realNow = ({ room, follow }) => ({
    gone: follow.now() === null, room: follow.last(), ops: room.ops().length, session: room,
    name: follow.name(), canReturn: follow.canReturn, closing: follow.closing,
});
const seedlingHarness = ({
    rooms = ROOMS, onSetChange = null, embeds = [], apworldEditor = null, overviewMapOn = false,
    loadZip = null, labIdentity = false,
} = {}) => {
    /**
     * ⛓ lab-apworld-door-play — `labIdentity: true` mounts with the WATCH PAGE's own compile hooks
     * (`labSetIdentity`: the stamped atlas + `region_atlas[p].level_set`), so the rules name a level set the way the
     * real page's do. ⛔ `false` by default: every older row drives the plain compile it always did.
     */
    const lab = labIdentity ? labSetIdentity({ compileRegionAtlas, stampAtlasIdentity }) : null;
    const adapter = createSeedlingSetAdapter(DEPS);
    /**
     * ⛓ A ROOM SESSION STUB — the mount reads `{room, ops}` and
     * `adapterFns.closeRoomSession` reads `roomSession.record()`, and those
     * three are the whole surface (§20.7). ⛔ Not a second edit session: what
     * §21.5's rules route on is the OP COUNT, and a real session would make the
     * pin depend on a room adapter this file is not about.
     */
    let open = null;
    /**
     * ⛓ The stub's record is the room's OWN, with one entity appended — so the
     * `replace-room` `closeRoomSession` commits is a real change and the fold
     * cannot report `applied: false` for a session that edited nothing.
     */
    const openStub = (index) => {
        const room = session.record().set.rooms[index];
        const base = roomRecordOf(room, { parseOel: parseOelLevel });
        const edited = {
            ...base,
            entities: [...(base.entities ?? []),
                { type: 'Coin', x: 48, y: 48, values: {} }],
        };
        return { room: index, ops: 1, session: { record: () => edited } };
    };
    /**
     * ⛓⛓ **AND SOME ROOMS MAY BE MADE `embed`s** (EDITOR v3 E3a). The generated
     * set is all `record`-sourced, which is the document where the `⛔embed`
     * badge fix is VISIBLE; the committed vanilla fixture is 116 rooms and all
     * 116 ARE embeds, so a row over that one would be green under both builds.
     * ⛔ The source is REPLACED in the document rather than applied as an op:
     * there is no adapter op that turns a room into an embed, and inventing one
     * for a row would be a second way to write a set.
     */
    const built = generatedSet(rooms);
    const record = setRecord(embeds.length === 0 ? built : {
        ...built,
        rooms: built.rooms.map((r, i) => (embeds.includes(i)
            ? { ...r, source: { embed: `levels/room_${i}.oel` } } : r)),
    }, emptyOverlay());
    const session = createSetSession(adapter, record,
        { base: { kind: 'set', set_id: record.set.set_id } });
    const doc = new FakeDocument();
    const said = [];
    const discards = [];
    const reopened = [];
    const downloads = [];
    const stillCalls = [];
    const ui = mountWatchSetEditor({
        lifetime: createLifetime('setEditorView.test'),
        session,
        adapter,
        deps: DEPS,
        compileRegionAtlas: lab ? lab.compileRegionAtlas : compileRegionAtlas,
        ...(lab ? { atlasAtDoor: lab.atlasAtDoor } : {}),
        validateRegionAtlas,
        atlasSchema: ATLAS_SCHEMA,
        drawRoomStill: (canvas, roomRecord) => {
            stillCalls.push(roomRecord.level);
            canvas.width = 32;
            canvas.height = 32;
            return null;
        },
        emptyLevel: () => emptyLevel({ level: session.record().set.rooms.length }),
        say: (text, bad, { now = false } = {}) => said.push({ text, bad: Boolean(bad), ...(now ? { now } : {}) }),
        roomSession: () => (open?.follow ? realNow(open) : open),
        openRoomAt: (index) => { reopened.push(index); open = openStub(index); return true; },
        // ⛓ Seedling editor E3 — `false` unless a row asks, so every older row drives the strip it always did.
        overviewMapOn,
        discardRoom: ({ closed = false } = {}) => { discards.push(closed); open = null; },
        download: (name, text) => downloads.push({ name, bytes: String(text).length }),
        /**
         * ⛓ EDITOR v3 E3a — the page seam, RECORDABLE. ⛔ `null` by default, so
         * every row that predates this slice drives the SAME mount it always
         * did (`mountSetEditor`'s own default is `null` too), and the byte-inert
         * PIN is untouched by the existence of this option.
         */
        onSetChange,
        /**
         * ⛓ H4c — the REVERSE LINK seam. ⛔ `null` by default, which is the
         * STANDALONE answer and `mountSetEditor`'s own default, so every row
         * that predates this slice drives the same mount it always did.
         */
        apworldEditor,
        // ⛓ lab-stale-handover — `null` by default, the mount's own default, so older rows drive the same mount.
        loadZip,
        doc,
    });
    return {
        adapter, session, doc, said, downloads, stillCalls, ui,
        openRoom: (i, record = null) => { open = openStub(i); if (record) open = { ...open, session: { record: () => record } }; },
        openNow: () => (open?.follow ? realNow(open) : open),
        /** ⛓ …or a REAL room session that goes along with the set (`setRoomFollow`), as the page wires it. */
        openReal: (index) => {
            const rooms = createSeedlingEditAdapter({ parseOel: parseOelLevel, levelSetSource: () => session.record().set });
            const read = (room) => resolveBase(rooms, { kind: 'set-room', set_id: session.record().set.set_id, room });
            const room = createEditSession(rooms, read(index));
            const numbers = {
                record: (at, record, remap) => renumberRoomRecord(session.record(), at, record, remap),
                op: (at, record, op, remap) => renumberRoomOp(session.record(), at, op, remap),
                doors: (at, levels) => mergeRoomDoors(session.record(), at, levels),
            };
            open = { room, follow: followRoom({ held: { session, adapter }, index, room, read, numbers }) };
            return room;
        },
        dropRoom: () => { open = null; },
        discards,
        reopened,
    };
};

/**
 * ⛓ A HOST LINK STUB — the `{available, open}` seam plus what it was handed.
 * ⛔ `state.here` is MUTABLE and `available()` reads it at call time: the claim
 * under test is that the mount asks on every paint (a lab page installs its
 * bridge asynchronously), and a fixed `true`/`false` could not show that.
 */
const hostLink = ({ here = true, accepts = true } = {}) => {
    const state = { here, seen: [], atlases: [], levelSets: [], asked: 0 };
    state.link = {
        available: () => { state.asked += 1; return state.here; },
        open: (rules, atlases, levelSets) => {
            state.seen.push(rules); state.atlases.push(atlases); state.levelSets.push(levelSets);
            return accepts;
        },
    };
    return state;
};


/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE FIXED OP SCRIPT, AND WHAT IT CAPTURES
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓ **THE READOUT ROSTER, PINNED BY NAME** (§27.3 #4). Four of these are the
 * MOUNT's own (`rules`, `bundle`) and the rest are written one per DOWNLOAD
 * MEMBER, so the roster is where a substrate's members and the mount's two
 * derived documents are visible in one list. ⛔ The `-arm` gate reads every one
 * of them by name; shrinking this roster is a mutant with no other witness.
 */
const READOUT_NAMES = Object.freeze([
    '__editorSetOut', '__editorSetOverlayOut', '__editorSetMappingOut',
    '__editorSetRulesOut', '__editorSetRulesBytes',
    '__editorSetBundleOut', '__editorSetBundleKinds',
]);

/**
 * ⛓⛓⛓ **THE PRESS COUNTERS** (EDITOR v3 E6b). ⛔ A SECOND roster and not two
 * more entries in the one above: `READOUT_NAMES` is the DOCUMENTS a download
 * writes, one per member plus the mount's two derived, and a press COUNT is not
 * a document. The `-arm` reads these by name too.
 *
 * ⛔⛔ **AND EVERY WAIT ON A DOWNLOAD MOVED TO THEM.** The handlers null their
 * readout family before their first guard now, so `__editorSetBundleKinds ===
 * undefined` — which is what the two async bundle rows below used to spin on —
 * is FALSE the instant the press starts, and the row would read the previous
 * press's container. That is §34.7 #1's defect, and it comes back the moment a
 * wait is on a key that merely exists.
 */
const PRESS_COUNTERS = Object.freeze([
    '__editorSetRulesPresses', '__editorSetBundlePresses',
]);

const $ = (h, id) => h.doc.getElementById(id);
const textOf = (h, id) => $(h, id)?.textContent ?? null;
/** ⛓ Rows of a table / list / select — the DOM's own account, as text. */
const rowsOf = (h, id) => {
    const box = $(h, id);
    if (!box) return null;
    const out = [];
    const walk = (node) => {
        if (node.tagName === 'TR' || node.tagName === 'LI') { out.push(node.textContent); return; }
        if (node.tagName === 'OPTION') { out.push(`${node.value}=${node.textContent}`); return; }
        for (const c of node.children) walk(c);
    };
    walk(box);
    return out;
};

/** ⛓ The FORMS, as `id:type=value` lines — their SHAPE is what moves with the mount. */
const formOf = (h, id) => {
    const box = $(h, id);
    if (!box) return null;
    const out = [];
    const walk = (node) => {
        if (node.tagName === 'INPUT') {
            out.push(`${node.id}:${node.type ?? 'text'}=${node.value}${node.checked ? ':checked' : ''}`);
            return;
        }
        if (node._text !== undefined && node._text !== '') out.push(`«${node._text}»`);
        for (const c of node.children) walk(c);
    };
    walk(box);
    return out;
};

const snapshot = (h) => ({
    note: textOf(h, 'editSetNote'),
    identity: textOf(h, 'editSetIdentity'),
    rooms: rowsOf(h, 'editSetRooms'),
    manifest: formOf(h, 'editSetManifest'),
    roomForm: formOf(h, 'editSetRoomForm'),
    ruleTargets: rowsOf(h, 'editSetRuleTarget'),
    ruleNote: textOf(h, 'editSetRuleNote'),
    exits: rowsOf(h, 'editSetExitList'),
    ordinals: rowsOf(h, 'editSetTargetExit'),
    entities: rowsOf(h, 'editSetLocEntity'),
    report: rowsOf(h, 'editSetReportOut'),
    reportNote: textOf(h, 'editSetReportNote'),
    closeDisabled: $(h, 'editRoomClose')?.disabled ?? null,
    rulesDisabled: $(h, 'editDownloadRules')?.disabled ?? null,
});

const click = (h, id) => $(h, id)?.dispatch('click');

/**
 * ⛓ **PRESS A DOWNLOAD AND WAIT FOR ITS OWN COUNTER** — `editDownloadBundle` is
 * `async` (it awaits `loadZip`), so a row has to yield to the microtask queue
 * before it can read what the press wrote. ⛔ The wait is on the COUNTER and on
 * the readout being non-`null`, never on the readout merely EXISTING: the
 * handler sets it to `null` on its way in, so `!== undefined` is true before the
 * press has done anything at all.
 */
const pressDownload = async (h, id, counter, readout) => {
    const before = globalThis[counter] ?? 0;
    click(h, id);
    for (let i = 0; i < 200; i += 1) {
        if (globalThis[counter] === before + 1
            && (readout === null || globalThis[readout] !== null)) break;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => { setTimeout(r, 5); });
    }
    return before + 1;
};
const setValue = (h, id, v) => { const n = $(h, id); if (n) n.value = v; };

/** ⛓ A click ON THE STRIP at room `i` — `cellAt` reads `clientX` against the rect. */
const clickRoom = (h, i, n) => {
    const c = $(h, 'editSetOverview');
    c.dispatch('click', { clientX: ((i + 0.5) / n) * c.width, clientY: 4 });
};

/**
 * ⛓⛓⛓ **THE SCRIPT** — select 2 · CONNECT 0→3 through the two-click gesture ·
 * MOVE UP room 3 · commit a rule · mark a location · open room 1 and CLOSE it ·
 * REPORT. ⛔ Every step goes through the DOM (a button's `click`, a canvas's
 * `click`, a `<select>`'s value) rather than through `ui.applySet`, because
 * what this file pins is the MOUNT and not the adapter.
 */
const runScript = (h) => {
    for (const k of [...READOUT_NAMES, ...PRESS_COUNTERS]) delete globalThis[k];
    const steps = [];
    const step = (what) => steps.push({
        what,
        ops: h.session.ops().length,
        describe: h.session.describe ? undefined : undefined,
        note: textOf(h, 'editSetNote'),
        said: h.said.length ? h.said[h.said.length - 1].text : null,
    });

    h.ui.selectRoom(2);
    step('select 2');

    click(h, 'editSetGesture');
    setValue(h, 'editSetExitList', '0');
    setValue(h, 'editSetTargetExit', '0');
    clickRoom(h, 0, 6);
    clickRoom(h, 3, 6);
    step('connect 0→3 (two clicks)');

    click(h, 'editSetRowUp_3');
    step('MOVE UP room 3');

    const target = rowsOf(h, 'editSetRuleTarget')[0];
    setValue(h, 'editSetRuleTarget', target.split('=')[0]);
    setValue(h, 'editSetRuleJson', '{"rule":"Reachable","region":"level_0"}');
    $(h, 'editSetRuleJson').dispatch('input');
    click(h, 'editSetRuleCommit');
    step('set-access-rule');

    const ent = rowsOf(h, 'editSetLocEntity')[0] ?? null;
    if (ent !== null) {
        setValue(h, 'editSetLocEntity', ent.slice(0, ent.indexOf('=')));
        setValue(h, 'editSetLocName', 'a coin');
        setValue(h, 'editSetLocItem', 'Coin');
        click(h, 'editSetMarkLocation');
    }
    step(`mark-location (${ent === null ? 'no entity offered' : 'offered'})`);

    h.openRoom(1);
    h.ui.render();
    step('room 1 OPEN with 1 edit');

    click(h, 'editRoomClose');
    step('room 1 CLOSED');

    click(h, 'editSetReport');
    step('REPORT');

    /** ⚖ the maintainer 2026-12-21: a renumbering with an EDITED room open leaves it open; the capture ended it here, so the script does. */
    h.openRoom(2);
    h.ui.render();
    click(h, 'editSetRowUp_4');
    step('MOVE UP with room 2 open and edited');
    steps.at(-1).open = h.openNow()?.room;
    h.dropRoom();
    h.ui.render();

    click(h, 'editDownloadSet');
    step('DOWNLOAD');

    /**
     * ⛓ THE STILLS CACHE STILL HITS — two more renders over a set nothing
     * touched must draw NOTHING. ⛔ MUTANT: `stillKey` returns a fresh object
     * (or the cache is keyed on the index alone) — this count moves.
     */
    const before = h.stillCalls.length;
    h.ui.render();
    h.ui.render();

    return {
        steps,
        dom: snapshot(h),
        ruleErrors: textOf(h, 'editSetRuleErrors'),
        stills: h.stillCalls.slice(0, before),
        stillsAfterTwoIdleRenders: h.stillCalls.length - before,
        ops: h.session.ops().map((o) => o.op),
        downloads: h.downloads.map((d) => d.name),
        readouts: READOUT_NAMES.filter((k) => globalThis[k] !== undefined),
        surface: Object.keys(h.ui).sort(),
        said: h.said.map((s) => s.text),
    };
};

/**
 * ⛔⛔⛔ **THE PIN — CAPTURED AT THE PRE-LIFT HEAD, BEFORE ONE LINE MOVED.**
 *
 * Every literal below came out of `mountWatchSetEditor` as it stood at
 * `956af2029` (E1..E2a merged, `watchSetEditor.js` still 1,452 lines), driven
 * by `runScript` over the fake DOM. After the lift the SAME script through
 * `mountWatchSetEditor` — now a BINDING over `mountSetEditor` — has to
 * reproduce it byte for byte.
 *
 * ⛔ **THIS IS WHY THE CAPTURE CAME FIRST.** A row that asked the moved code
 * whether it agreed with itself would pass for ever (trap 250); a row that
 * quotes what the code said BEFORE the change is the only kind that can fail.
 */
const PIN = Object.freeze({
        "steps": [
            {
                "what": "select 2",
                "ops": 0,
                "note": "",
                "said": null
            },
            {
                "what": "connect 0→3 (two clicks)",
                "ops": 1,
                "note": "",
                "said": "connect room 0 exit 0 ↔ room 3 exit 0, arriving at (128, 128)"
            },
            {
                "what": "MOVE UP room 3",
                "ops": 2,
                "note": "",
                "said": "reorder 6 rooms to [0, 1, 3, 2, 4, 5]"
            },
            {
                "what": "set-access-rule",
                "ops": 3,
                "note": "",
                "said": "set the access rule on exit:out_teleporter_128_128 in room 0 to Reachable"
            },
            {
                "what": "mark-location (offered)",
                "ops": 4,
                "note": "",
                "said": "mark room 0 <teleporter> at (128, 128) as location \"a coin\" holding Coin"
            },
            {
                "what": "room 1 OPEN with 1 edit",
                "ops": 4,
                "note": "",
                "said": "mark room 0 <teleporter> at (128, 128) as location \"a coin\" holding Coin"
            },
            {
                "what": "room 1 CLOSED",
                "ops": 5,
                "note": "",
                "said": "the room session on room 1 was CLOSED into the SET — 1 room edit(s) became ONE `replace-room`"
            },
            {
                "what": "REPORT",
                "ops": 5,
                "note": "",
                "said": "the room session on room 1 was CLOSED into the SET — 1 room edit(s) became ONE `replace-room`"
            },
            {
                "what": "MOVE UP with room 2 open and edited",
                "ops": 6,
                "note": "",
                "said": "reorder 6 rooms to [0, 1, 2, 4, 3, 5]"
            },
            {
                "what": "DOWNLOAD",
                "ops": 6,
                "note": "DOWNLOADED set-editor-view-test-21854d21 · overlay overlay-684a125f · the apMapping companion — ONE stamp for 6 edit(s) ⚠ this set has 6 rooms; the LIVE debug warps on keys 1-9 (Player.as:1827-1999, each preceded by Main.clearSave()) reach levels 2, 13, 12, 37, 45, 95, 12, 93, 110, of which 13, 12, 37, 45, 95, 93, 110 are out of range here and would boot as \"everything already cleared\" (§8.3). Guarded by a debug keypress, so this is not a refusal.",
                "said": "reorder 6 rooms to [0, 1, 2, 4, 3, 5]"
            }
        ],
        "dom": {
            "note": "DOWNLOADED set-editor-view-test-21854d21 · overlay overlay-684a125f · the apMapping companion — ONE stamp for 6 edit(s) ⚠ this set has 6 rooms; the LIVE debug warps on keys 1-9 (Player.as:1827-1999, each preceded by Main.clearSave()) reach levels 2, 13, 12, 37, 45, 95, 12, 93, 110, of which 13, 12, 37, 45, 95, 93, 110 are out of range here and would boot as \"everything already cleared\" (§8.3). Guarded by a debug keypress, so this is not a refusal.",
            "identity": "SET set-editor-view-test-2e3dc7c0 · overlay (unstamped) · 6 edit(s) · no room open · ⌨ Ctrl+Z here hits the ROOM session (the strip owns its keys; focus it to undo the SET)",
            "rooms": [
                "#namemusicexitslinks herelocrules",
                "0Procgen0_00001211OPEN▲▼REMOVE",
                "1Procgen1_00102100OPEN▲▼REMOVE",
                "2Procgen3_00302300OPEN▲▼REMOVE",
                "3Procgen4_00402200OPEN▲▼REMOVE",
                "4Procgen2_00202100OPEN▲▼REMOVE",
                "5Procgen5_00501100OPEN▲▼REMOVE"
            ],
            "manifest": [
                "«name»",
                "editSetField_name:text=",
                "«description»",
                "editSetField_description:text=",
                "«start»",
                "« level »",
                "editSetStart_level:number=0",
                "« x »",
                "editSetStart_x:number=",
                "« y »",
                "editSetStart_y:number=",
                "«menu_rooms»",
                "editSetField_menu_rooms:text=0",
                "« ⚠ minItems 1: the title screen advances `menuIndex % menuLevels.length`, so an empty list makes that index NaN»",
                "«named_rooms»",
                "«moonrock_target (Scenery/Moonrock.as:134 (teleporter) and :135 (persistence))»",
                "editSetNamed_moonrock_target:number=",
                "«watcher_text (Scenery/FinalDoor.as:50)»",
                "editSetNamed_watcher_text:number=",
                "«dark_shrum_death (Player.as:491)»",
                "editSetNamed_dark_shrum_death:number=",
                "«bloody_seed_ending (Pickups/Seed.as:73)»",
                "editSetNamed_bloody_seed_ending:number=",
                "«light_boss_exit (Enemies/LightBossController.as:104)»",
                "editSetNamed_light_boss_exit:number=",
                "«tentacle_beast_mouth (Enemies/TentacleBeast.as:213)»",
                "editSetNamed_tentacle_beast_mouth:number="
            ],
            "roomForm": [
                "«room 0»",
                "«name»",
                "editSetRoomField_name:text=Procgen0_000",
                "«music»",
                "editSetRoomField_music:number=0",
                "«music_override_exempt»",
                "editSetRoomField_music_override_exempt:checkbox=",
                "«snow_gradient»",
                "editSetRoomField_snow_gradient:checkbox="
            ],
            "ruleTargets": [
                "exit:out_teleporter_128_128=exit:out_teleporter_128_128",
                "exit:in_L1_128_128=exit:in_L1_128_128 ⚠ gates NOTHING",
                "exit:in_L2_128_128=exit:in_L2_128_128 ⚠ gates NOTHING",
                "loc:a coin=loc:a coin"
            ],
            "ruleNote": "3 exit target(s) and 1 location target(s) for this room — DERIVED once per selection, never per keystroke (building the atlas is what an exit id costs). ⚠ 2 of the exits GATE NOTHING: the ARRIVAL side of a ONE-WAY connection — the compiler builds no AP exit for it (`regionAtlasCompiler.js:341`, `arrivalOnly`), so a rule here gates nothing and the edge stays FREE",
            "exits": [
                "0=#0 teleporter → room 2 @(128,128)"
            ],
            "ordinals": [
                "0=#0",
                "1=#1"
            ],
            "entities": [
                "{\"type\":\"teleporter\",\"x\":128,\"y\":128}=teleporter @(128,128)"
            ],
            "report": [
                "[level-set] this set has 6 rooms; the LIVE debug warps on keys 1-9 (Player.as:1827-1999, each preceded by Main.clearSave()) reach levels 2, 13, 12, 37, 45, 95, 12, 93, 110, of which 13, 12, 37, 45, 95, 93, 110 are out of range here and would boot as \"everything already cleared\" (§8.3). Guarded by a debug keypress, so this is not a refusal.",
                "[region-atlas] validateRegionAtlas: ok — 6 region(s), 1 warning(s); schema included",
                "[region-atlas] provenance.content_hash missing — stamp with --restamp",
                "[region-atlas] the derived atlas is DELIBERATELY UNSTAMPED — it is not a document anybody keeps, it is rebuilt from the set on every report, so the `provenance.content_hash` warning above is expected here and only here",
                "[unwired] no unwired exits — every boundary crossing is in the graph",
                "[free] FREE location \"Level 000 - a coin\" in region \"level_0\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_1 -> level_3\" in region \"level_1\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_1 -> level_0\" in region \"level_1\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_2 -> level_4\" in region \"level_2\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_2 -> level_0\" in region \"level_2\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_3 -> level_2\" in region \"level_3\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_3 -> level_1\" in region \"level_3\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_4 -> level_5\" in region \"level_4\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_4 -> level_2\" in region \"level_4\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"level_5 -> level_4\" in region \"level_5\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[free] FREE exit \"GameStart\" in region \"Menu\" — its compiled `access_rule` is `True_`, which is a logic obligation nobody has met",
                "[inert-rule] every authored exit rule sits on an endpoint the compiler builds an AP exit for",
                "[reach] region \"level_1\" is UNREACHABLE from the start — no chain of exits gets there at all, under any rule set",
                "[reach] region \"level_3\" is UNREACHABLE from the start — no chain of exits gets there at all, under any rule set",
                "[locations] 1 location(s) in the OVERLAY, 1 compiled"
            ],
            /**
             * ⛔⛔ (lab-stale-handover, ON PURPOSE) the script's last REPORT is followed by a MOVE UP — a set change —
             * so the note it ends on is the STALE sentence, and the rules button is open (a press re-runs REPORT on
             * the current set). Captured before: the old verdict, `⛔ REFUSED BEFORE EXPORT — 2 region(s) (level_1,
             * level_3) cannot be reached from the start; …`, and `rulesDisabled: true` — the pin had recorded the
             * defect's visible face. Every other field is the pre-lift capture, unmoved.
             */
            "reportNote": STALE_REPORT_NOTE,
            "closeDisabled": true,
            "rulesDisabled": false
        },
        "ruleErrors": "⛓ the rule validates against `rules.schema.json`",
        "stills": [
            0,
            1,
            2,
            3,
            4,
            5,
            0,
            1,
            2,
            3,
            4,
            5,
            0,
            1,
            2,
            3,
            4,
            5,
            0,
            1,
            2,
            3,
            4,
            5,
            0,
            1,
            2,
            3,
            4,
            5,
            0,
            1,
            2,
            3,
            4,
            5,
            0,
            1,
            2,
            3,
            4,
            5
        ],
        "stillsAfterTwoIdleRenders": 0,
        "ops": [
            "connect",
            "reorder",
            "set-access-rule",
            "mark-location",
            "replace-room",
            "reorder"
        ],
        "downloads": [
            "set-editor-view-test-21854d21.json",
            "overlay-684a125f.overlay.json",
            "set-editor-view-test-21854d21.apmapping.json"
        ],
        "readouts": [
            "__editorSetOut",
            "__editorSetOverlayOut",
            "__editorSetMappingOut"
        ],
        "surface": [
            "applySet",
            "armedExit",
            "badges",
            "destroy",
            "map",
            "noteOnOpenRoom",
            "render",
            "report",
            "rows",
            "runReport",
            "selectRoom",
            "selected",
            "substrates",
            "view"
        ],
        "said": [
            "CONNECT is ARMED — click the SOURCE room on the strip, then the TARGET. ⚠ Escape disarms.",
            "CONNECT — source is room 0; pick WHICH exit in the list, then click the TARGET room (its RETURN DOOR is the ordinal beside the list). ⚠ Escape disarms.",
            "connect room 0 exit 0 ↔ room 3 exit 0, arriving at (128, 128)",
            "reorder 6 rooms to [0, 1, 3, 2, 4, 5]",
            "set the access rule on exit:out_teleporter_128_128 in room 0 to Reachable",
            "mark room 0 <teleporter> at (128, 128) as location \"a coin\" holding Coin",
            "the room session on room 1 was CLOSED into the SET — 1 room edit(s) became ONE `replace-room`",
            "reorder 6 rooms to [0, 1, 2, 4, 3, 5]"
        ]
    });

describe('⛔⛔ EDITOR v3 E2b — the lift is BYTE-INERT on Seedling, and it is PINNED', () => {
    /**
     * ⛓⛓⛓ THE WHOLE CAPTURE, IN ONE COMPARISON. ⛔ MUTANT: any of the eight
     * below, and this row is the one that catches a ninth nobody thought of.
     */
    it('the fixed op script reproduces the PRE-LIFT capture in full', () => {
        const out = runScript(seedlingHarness());
        delete out.steps.find((x) => x.what.startsWith('MOVE UP with room 2')).open;
        expect(out).toEqual(PIN);
    });

    /** ⚖ the maintainer 2026-12-21 (ccd35b64 item 7): this step of the capture changed; everything after it is the capture's. */
    it('a renumbering leaves a room that is open with edits alone', () => {
        const out = runScript(seedlingHarness());
        expect(out.steps.find((x) => x.what.startsWith('MOVE UP with room 2'))).toMatchObject({ open: 2, note: '' });
    });

    /**
     * ⛓⛓ MUTANT: `roomCount()` reads `record().set.rooms.length` instead of
     * `adapterFns.bounds(record()).w`. Seedling is unmoved (the two agree), so
     * THIS row cannot see it — the MAZE binding below is where it reds, and
     * that asymmetry is the whole reason the second binding exists.
     */
    it('the rooms table, the strip note and the identity line are unchanged', () => {
        const out = runScript(seedlingHarness());
        expect(out.dom.rooms).toEqual(PIN.dom.rooms);
        expect(out.dom.identity).toBe(PIN.dom.identity);
        expect(out.dom.note).toBe(PIN.dom.note);
    });

    /**
     * ⛓ MUTANT: `forms.manifestRows`/`roomRows` re-derived per render instead
     * of once at mount, or the `named_rooms` keys read off the JSON schema
     * rather than off `levelSetValidator.NAMED_ROOMS` (§21.7) — the rows move.
     */
    it('both FORMS keep their shape, their ids and their values', () => {
        const out = runScript(seedlingHarness());
        expect(out.dom.manifest).toEqual(PIN.dom.manifest);
        expect(out.dom.roomForm).toEqual(PIN.dom.roomForm);
    });

    /**
     * ⛔⛔ **AND ONE MUTANT NEITHER BINDING CAN CATCH, SAID RATHER THAN
     * CLAIMED.** `ruleKeys.exit` replaced by the literal `'exit:'` is GREEN on
     * both substrates: ⛓ MEASURED — `mazeSetAdapter.exitRuleKey('')` and
     * `seedlingSetOverlay.exitRuleKey('')` are both `exit:`, because both
     * overlays are built by `createSetOverlay`. The parameter is still the law
     * (E2a's reason stands: a literal reports ZERO inert rules for any
     * substrate that spells it differently), but the two substrates that exist
     * today cannot discriminate it, and a row asserting otherwise would be a
     * claim about a build nobody has. Trap 713's lesson.
     */
    it('the rule targets, their note and the REPORT rows are unchanged', () => {
        const out = runScript(seedlingHarness());
        expect(out.dom.ruleTargets).toEqual(PIN.dom.ruleTargets);
        expect(out.dom.ruleNote).toBe(PIN.dom.ruleNote);
        expect(out.dom.report).toEqual(PIN.dom.report);
        expect(out.dom.reportNote).toBe(PIN.dom.reportNote);
        expect(out.ruleErrors).toBe(PIN.ruleErrors);
    });

    /**
     * ⛓⛓⛓ MUTANT: the two-click gesture emits its `connect` with the ordinals
     * swapped, or `exits.addressOf` drops the `Number.isInteger` guard — the op
     * list or the sentence moves.
     */
    it('the OP LIST and every sentence the mount said are unchanged', () => {
        const out = runScript(seedlingHarness());
        expect(out.ops).toEqual(PIN.ops);
        expect(out.said).toEqual(PIN.said);
    });

    /**
     * ⛓⛓ MUTANT: `stillKey(cell)` defaults to something fresh per call (an
     * object literal, or the index) — `stillsAfterTwoIdleRenders` stops being 0
     * and every re-render redraws all six rooms.
     */
    it('the stills cache HITS across a re-render of an unedited set', () => {
        const out = runScript(seedlingHarness());
        expect(out.stills).toEqual(PIN.stills);
        expect(out.stillsAfterTwoIdleRenders).toBe(0);
        expect(PIN.stillsAfterTwoIdleRenders).toBe(0);
    });

    /**
     * ⛓⛓ MUTANT: the readout roster shrinks, or a member writes to a global
     * the `-arm` gate does not read. ⛔ The DOWNLOAD note is pinned with it,
     * because the note is what names the members a person actually got.
     */
    it('the DOWNLOAD writes the same three blobs, the same readouts and the same note', () => {
        const out = runScript(seedlingHarness());
        expect(out.downloads).toEqual(PIN.downloads);
        expect(out.readouts).toEqual(PIN.readouts);
        expect(out.steps.at(-1).note).toBe(PIN.steps.at(-1).note);
    });

    /**
     * ⛓⛓⛓ **THE ROW E2b LEFT SO THE FIX COULD NOT BE SILENT — FLIPPED, NOT
     * DELETED** (EDITOR v3 E3a, §31.1 #3, trap 722).
     *
     * The strip's `⛔embed` label was drawn behind `typeof xml !== 'string'`,
     * and `xml` had been an UNDECLARED free variable since E1b replaced the
     * room's `xml` with its `source`. `typeof <undeclared>` is `'undefined'` and
     * never throws, so the test was TRUE on every pass and EVERY room carried
     * the label whether it drew a still or not — six labels against six `L${i}`
     * captions, measured here.
     *
     * ⛔⛔ **AND THE SUBJECT IS WHAT MAKES THIS A MEASUREMENT.** The committed
     * vanilla fixture is 116 rooms and ALL 116 ARE `embed`s, so on that document
     * the badge is under every room BOTH before and after the fix and a row over
     * it would be green for the wrong reason. This harness's set is GENERATED —
     * every room `record`-sourced (E1b, §22.8) — which is the document where the
     * two builds differ: six badges before, ZERO after.
     * ⛓ MUTANT: key the badge on `typeof xml` again, or bind `sourceKind` to a
     * constant `'embed'` — this row goes red on the first expectation.
     */
    it('⛓ the `⛔embed` badge is drawn on EMBED rooms only — ZERO on a generated set', () => {
        const h = seedlingHarness();
        runScript(h);
        const calls = $(h, 'editSetOverview').calls;
        const labels = calls.filter((c) => c.startsWith('fillText(⛔embed'));
        const captions = calls.filter((c) => c.startsWith('fillText(L'));
        const drew = calls.filter((c) => c.startsWith('drawImage('));
        expect(captions.length).toBeGreaterThan(0);
        expect(drew.length).toBeGreaterThan(0);
        // ⛓ every room of this set is `record`-sourced, and none is an embed
        expect(h.session.record().set.rooms
            .map((r) => roomSourceKind(r.source))).toEqual(Array(6).fill('record'));
        expect(labels.length).toBe(0);
    });

    /**
     * ⛓⛓ **AND ON ROOMS THAT REALLY ARE EMBEDS THE BADGE IS STILL DRAWN** — the
     * fix is a CONDITION, not a deletion. ⛔ This is the half the row above
     * cannot see on its own: a `sourceKind` bound to a constant `'record'`, or
     * a badge simply removed, would pass *"zero on a generated set"* and lose
     * the label for ever. ⛓ EXACTLY the embed rooms, by index — a count alone
     * cannot tell six badges spread over the right two rooms from six over the
     * wrong ones.
     */
    it('⛓ …and EXACTLY the `embed` rooms carry it — by index, not by count', () => {
        const h = seedlingHarness({ embeds: [0, 3] });
        // ⛔ ONE render's worth of calls: the mount renders twice on its way up
        //   (`render()` then `selectRoom(0)`), and a count over the accumulated
        //   log would be a multiple of the answer rather than the answer.
        const calls = $(h, 'editSetOverview').calls;
        calls.length = 0;
        h.ui.render();
        expect(h.session.record().set.rooms.map((r) => roomSourceKind(r.source)))
            .toEqual(['embed', 'record', 'record', 'embed', 'record', 'record']);
        /**
         * ⛓ THE BADGE'S `x` IS THE CELL'S — `paintStrip` draws it at
         * `x + 4` where `x = i * cellPx`, and the caption `L${i}` is drawn at
         * the same `x + 4`. So the rooms that carry a badge are the rooms whose
         * caption shares its x, and THAT is an index claim rather than a count.
         */
        const xOf = (c) => Number(c.slice(c.indexOf(',') + 1, c.lastIndexOf(',')));
        const badgeX = calls.filter((c) => c.startsWith('fillText(⛔embed')).map(xOf);
        const captionX = new Map(calls.filter((c) => c.startsWith('fillText(L'))
            .map((c) => [xOf(c), Number(c.slice('fillText(L'.length, c.indexOf(',')))]));
        expect(badgeX.length).toBe(2);
        expect([...new Set(badgeX.map((x) => captionX.get(x)))].sort()).toEqual([0, 3]);
    });

    /**
     * ⛓⛓⛓ **THE BADGE HAS A READOUT NOW, AND IT IS THE PAINTER'S OWN**
     * (EDITOR v3 E6b). §32.6 measured the hole this fills: BOTH gates' ink
     * probes count non-zero ALPHA, and `⛔embed` is drawn over stills that are
     * already opaque — so trap 722's mutant (`typeof <undeclared> !== 'string'`,
     * every room badged) was **ALL CHECKS PASSED** in Chromium on both
     * substrates, and these node rows were the only evidence there was.
     *
     * ⛔ `badges()` is asserted AGAINST THE `fillText` LOG, not instead of it:
     * a readout that agreed with itself would be the fixed point
     * [[feedback_fixed_point_is_not_correctness]] warns about. What makes it a
     * witness is that the two readers are the DRAW CALLS and the FLAG the same
     * pass recorded, and a build where they disagree is exactly the build
     * `strip.badges` exists to expose in a browser.
     * ⛓ MUTANT: `badgeFlags.push(isEmbed)` moved above the `sourceKind` call
     * and hardcoded `false` — the by-index rows above stay green and this one
     * reds.
     */
    it('⛓⛓ `badges()` IS the painter\'s own decision — it matches the `⛔embed` draws', () => {
        const plain = seedlingHarness();
        runScript(plain);
        expect(plain.ui.badges()).toEqual(Array(6).fill(false));
        const h = seedlingHarness({ embeds: [0, 3] });
        const calls = $(h, 'editSetOverview').calls;
        calls.length = 0;
        h.ui.render();
        expect(h.ui.badges()).toEqual([true, false, false, true, false, false]);
        // ⛓ ONE flag per CAPTION — the strip drew six cells and answered for six
        expect(h.ui.badges()).toHaveLength(
            calls.filter((c) => c.startsWith('fillText(L')).length);
        expect(h.ui.badges().filter(Boolean)).toHaveLength(
            calls.filter((c) => c.startsWith('fillText(⛔embed')).length);
        // ⛔ …and it is a COPY: a caller cannot push into the painter's array
        const taken = h.ui.badges();
        taken.push('nonsense');
        expect(h.ui.badges()).toHaveLength(6);
    });

    /**
     * ⛓⛓⛓ **THE KEYDOWN STOPPER IS STILL ON THE STRIP** (§21.5). ⛔ MUTANT: the
     * `mine.on(overview, 'keydown', …)` line is dropped in the move — a key
     * pressed on the strip then BUBBLES to the document, both undo rows run on
     * one press, and a reader cannot tell which session answered.
     * ⚠ The fake DOM deliberately does NOT bubble (the PIN was captured against
     * it, and adding bubbling would move every click through the rooms table),
     * so what this row measures is the CALL: the handler exists and it calls
     * `stopPropagation` on the event it is handed.
     */
    it('§21.5 — a keydown on the strip is STOPPED before it can reach the document', () => {
        const h = seedlingHarness();
        const overview = $(h, 'editSetOverview');
        let stopped = 0;
        overview.dispatch('keydown', {
            key: 'z', ctrlKey: true, stopPropagation: () => { stopped += 1; }, preventDefault: () => {},
        });
        expect(stopped).toBe(1);
    });

    /**
     * ⛓ MUTANT: `mountWatchSetEditor` re-exports `mountSetEditor` by the SAME
     * object instead of binding it — then it takes `mountSetEditor`'s options,
     * refuses `adapterFns` by name at the page's own call site, and the surface
     * below never exists. The surface is D2's.
     */
    it('the wrapper returns D2\'s own surface, and is NOT the core\'s function', () => {
        expect(mountWatchSetEditor).not.toBe(mountSetEditor);
        expect(() => mountSetEditor({
            lifetime: createLifetime('x'), session: {}, adapter: {}, compileRegionAtlas: () => {},
        })).toThrow(/`document` is required/);
        expect(runScript(seedlingHarness()).surface).toEqual(PIN.surface);
        /**
         * ⛔⛔ **AND THE PIN'S SURFACE HAS GROWN, EACH TIME ON PURPOSE**
         * (EDITOR v3 E6b's `badges`; EDITOR INTEGRATION W4's `substrates`;
         * Seedling editor E3's `map`, the MAP's readout — `null` on the strip;
         * lab-leave-set-view's `noteOnOpenRoom`, the page's way to the note line).
         * All are ADDITIONS — every accessor the pre-lift capture had is still
         * here, in the same spelling — so what the pin still catches is a
         * REMOVAL or a RENAME, which is what it was captured to catch. ⛓ Said
         * here rather than silently re-captured: a pin edited without a
         * sentence is a pin that stopped being a control.
         */
        expect(PIN.surface).toEqual([
            'applySet', 'armedExit', 'badges', 'destroy', 'map', 'noteOnOpenRoom', 'render', 'report', 'rows',
            'runReport', 'selectRoom', 'selected', 'substrates', 'view',
        ]);
    });
});


/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ EDITOR v3 E3a — **`fillExitSelect` KEEPS ITS VALUE** (§31.1 #4)
 * ══════════════════════════════════════════════════════════════════════ */

describe('⛓⛓ EDITOR v3 E6a — `applySet` hands the page the REFUSAL CLASS', () => {
    /**
     * ⛔⛔ **§33.12 #1's DEFECT, AT THE LAYER THAT CARED.** The Seedling adapter
     * has told its refusal classes apart since E3b — `SeedlingSetAdapterError`,
     * `SeedlingSetOverlayError`, `LevelSetExitError` and the fourth,
     * `SeedlingSetDeriveRefusal` for *"this set cannot be DERIVED as it
     * stands"*. `editCore`'s session dropped the field, so the ONE consumer
     * that would branch on it — a page choosing between "you typed something
     * wrong" and "the world is not finished" — had only `description` text.
     *
     * ⛓ THE SUBJECT IS BUILT, NOT FOUND: an added room holding a `torchpickup`
     * that nothing links to is the smallest set `deriveAtlas` refuses (a lost
     * collectible), and `set-access-rule` derives to check its target.
     *
     * ⛓⛓ MUTANT: drop the `...(res.reason ? {reason} : {})` spread from
     * `editCore.js`'s session refusal arm — `reason` reads `undefined` here and
     * the row goes red while `description` stays word-for-word the same, which
     * is the point: the sentence was never the missing thing.
     */
    it('a set-access-rule on an UNDERIVABLE set returns reason === "SeedlingSetDeriveRefusal"', () => {
        const h = seedlingHarness();
        const orphan = emptyLevel({ level: ROOMS });
        const added = h.ui.applySet({
            op: 'add-room',
            record: {
                ...orphan,
                entities: [...(orphan.entities ?? []),
                    { type: 'torchpickup', x: 4 * TILE, y: 3 * TILE, values: {} }],
            },
            name: 'orphan',
        });
        expect(added.ok).toBe(true);
        const marked = h.ui.applySet({
            op: 'mark-location', room: ROOMS,
            entity: { type: 'torchpickup', x: 4 * TILE, y: 3 * TILE },
            name: 'Orphan Torch', vanilla_item: 'Light',
        });
        expect(marked.ok).toBe(true);

        const res = h.ui.applySet({
            op: 'set-access-rule', room: 0, target: 'exit:out_teleporter_128_128',
            rule: { rule: 'True_' },
        });
        expect(res.ok).toBe(false);
        expect(res.reason).toBe('SeedlingSetDeriveRefusal');
        expect(res.description).toMatch(/cannot be DERIVED as it stands/);
        // ⛔ NOT VACUOUS in the other direction: an ordinary refusal on the SAME
        //    mount carries the adapter's OWN class, not the derive one.
        const plain = h.ui.applySet({ op: 'set-room-field', room: 0, field: 'nope', value: 1 });
        expect(plain.ok).toBe(false);
        expect(plain.reason).toBe('SeedlingSetAdapterError');
    });
});

describe('⛓⛓⛓ EDITOR v3 E3a — the exit list preserves its selection, as the ordinal list does', () => {
    /** ⛓ The `<option>` VALUES of a select, in order — `rowsOf` gives
     *  `value=label`, and what a gesture reads back is the value. */
    const valuesOf = (h, id) => (rowsOf(h, id) ?? []).map((r) => r.slice(0, r.indexOf('=')));
    /**
     * ⛓ THE ROOM WITH THE MOST EXITS — DERIVED, never a literal index. The set
     * is a generated CHAIN, so its end rooms have ONE exit and a row that
     * hard-coded room 0 would be asserting the shape of the linker's output.
     */
    const widestRoom = (h) => h.ui.rows()
        .reduce((best, r) => ((r.exits ?? 0) > (best.exits ?? 0) ? r : best)).index;

    /**
     * ⛔⛔ **D2's ASYMMETRY, NAMED IN §30.12 #1 AND MEASURED HERE.**
     * `fillOrdinalSelect` preserved its value across a render and this one did
     * not, so a value chosen before the first click of the CONNECT gesture was
     * gone by the second — and E2c's browser row had to pick the exit BETWEEN
     * the two clicks to work at all.
     *
     * ⛓⛓ MUTANT: drop the `keep`/restore pair from `fillExitSelect` — the
     * value falls back to the FIRST option and this row goes red.
     * ⚠ It could only go red once the fake `<select>`s became `<select>`s: a
     * `div`'s `value` is an ordinary property that survives `innerHTML = ''`,
     * which is exactly why node saw nothing while the browser row worked around
     * it (⚖ a fixture only gates a change it can DISTINGUISH).
     */
    it('the chosen exit SURVIVES a render that does not change the list', () => {
        const h = seedlingHarness();
        h.ui.selectRoom(widestRoom(h));
        const values = valuesOf(h, 'editSetExitList');
        expect(values.length).toBeGreaterThan(1);
        setValue(h, 'editSetExitList', values[1]);
        h.ui.render();
        expect($(h, 'editSetExitList').value).toBe(values[1]);
        // …and again, over an op that leaves room 0's exits alone
        click(h, 'editSetReport');
        expect($(h, 'editSetExitList').value).toBe(values[1]);
        expect(valuesOf(h, 'editSetExitList')).toEqual(values);
    });

    /**
     * ⛓⛓⛓ **A ROOM CHANGE DOES NOT CARRY THE VALUE ACROSS, AND THAT IS WHY
     * THIS IS NOT `fillOrdinalSelect`'s THREE LINES COPIED.** The ordinal list
     * is the SET's distinct target exits and does not depend on the selection;
     * this list IS *"the selected room's exits"*, so a value preserved across a
     * room change would be an exit id belonging to a different room.
     */
    it('…but a change of ROOM refills from scratch — the list is the SELECTED room\'s', () => {
        const h = seedlingHarness();
        const wide = widestRoom(h);
        h.ui.selectRoom(wide);
        const room0 = valuesOf(h, 'editSetExitList');
        setValue(h, 'editSetExitList', room0[room0.length - 1]);
        h.ui.selectRoom(wide === 0 ? 1 : 0);
        const room1 = valuesOf(h, 'editSetExitList');
        expect($(h, 'editSetExitList').value).toBe(room1[0]);
        expect(h.said.some((x) => /no longer on room/.test(x.text))).toBe(false);
    });

    /**
     * ⛔⛔ **AND A VANISHED SELECTION FALLS BACK *AND SAYS SO*.** A `disconnect`
     * deletes the very door a person picked; falling back to the first option in
     * silence would leave the next press addressing an exit nobody chose.
     * ⛓ Said through `say`, never `setNote` — the note is where the op that
     * removed it is explaining itself.
     */
    it('a render that REMOVES the chosen exit falls back to the first, and SAYS so', () => {
        const h = seedlingHarness();
        const wide = widestRoom(h);
        h.ui.selectRoom(wide);
        const before = valuesOf(h, 'editSetExitList');
        expect(before.length).toBeGreaterThan(1);
        setValue(h, 'editSetExitList', before[before.length - 1]);
        click(h, 'editSetDisconnect');
        const after = valuesOf(h, 'editSetExitList');
        expect(after.length).toBe(before.length - 1);
        expect(after).not.toContain(before[before.length - 1]);
        expect($(h, 'editSetExitList').value).toBe(after[0]);
        const fell = h.said.filter((x) => new RegExp(`no longer on room ${wide}`).test(x.text));
        expect(fell.length).toBe(1);
        expect(fell[0].bad).toBe(true);
        // ⛔ …and it is said ONCE: the next render's kept value is a live one
        h.ui.render();
        expect(h.said.filter((x) => /no longer on room/.test(x.text)).length).toBe(1);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ EDITOR v3 E3a — **ONE ORDERING RULE FOR `onSetChange`** (§31.1 #1)
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓ A RECORDING PAGE. ⛔ The DOM is read INSIDE the callback, which is the
 * whole point: what §30.8 measured was not *"the readout is wrong"* but
 * *"the readout is written at the wrong MOMENT"*, and only a probe that looks
 * at that moment can tell the two builds apart.
 */
const recordingHarness = () => {
    const seen = [];
    let H = null;
    const h = seedlingHarness({
        onSetChange: (arg) => seen.push({
            why: arg?.why ?? null,
            arg,
            rooms: H === null ? null : rowsOf(H, 'editSetRooms'),
            note: H === null ? null : textOf(H, 'editSetNote'),
            identity: H === null ? null : textOf(H, 'editSetIdentity'),
            report: H === null ? null : rowsOf(H, 'editSetReportOut'),
            closeDisabled: H === null ? null : ($(H, 'editRoomClose')?.disabled ?? null),
        }),
    });
    H = h;
    h.seen = seen;
    return h;
};

describe('⛓⛓⛓ EDITOR v3 E3a — the mount renders FIRST, then tells the page why', () => {
    /**
     * ⛔⛔⛔ **THE DEFECT, AS A ROW.** Before E3a the applied-op path was
     * `onChange: ({result}) => { if (applied) { stills.clear(); onSetChange?.(); } render(); }`
     * — the page was told BEFORE the mount had re-rendered, so a snapshot
     * written from the callback carried the PREVIOUS op's rooms table. MEASURED
     * on `lab.html` (§30.8): `set.links` read 1 off the session while a `strip`
     * field read `linkedFrom: [0,0,0,0]`, one op behind.
     *
     * ⛓⛓ MUTANT: move `onSetChange?.({why: 'op'})` back inside the `applied`
     * branch, above `render()` — the recorded "links here" column becomes the
     * PRE-op one and this row goes red on the first expectation.
     */
    it('the applied-op callback sees the rooms table ALREADY carrying the new link', () => {
        const h = recordingHarness();
        const linksColumn = (rows) => rows.slice(1).map((r) => r.split('\n')[0]);
        const before = rowsOf(h, 'editSetRooms');
        click(h, 'editSetGesture');
        setValue(h, 'editSetExitList', '0');
        setValue(h, 'editSetTargetExit', '0');
        clickRoom(h, 0, 6);
        clickRoom(h, 3, 6);
        const op = h.seen.filter((c) => c.why === 'op');
        expect(op.length).toBe(1);
        // the callback's own view of the table IS the post-render one …
        expect(op[0].rooms).toEqual(rowsOf(h, 'editSetRooms'));
        // … and it is NOT the table as it stood before the op landed.
        expect(op[0].rooms).not.toEqual(before);
        expect(linksColumn(op[0].rooms)).not.toEqual(linksColumn(before));
    });

    /**
     * ⛓⛓⛓ **THE `why` ROSTER IS A CONTRACT, AND IT IS EXPORTED.** ⛔ MUTANT:
     * the roster SHRINKS (a value is dropped from `SET_CHANGE_WHY`, or a call
     * site stops passing one) — the second expectation names exactly which.
     */
    it(`\`SET_CHANGE_WHY\` is the ${SET_CHANGE_WHY.length} reasons, and every call site `
        + 'passes one of them', () => {
        expect(SET_CHANGE_WHY)
            .toEqual(['op', 'report', 'close', 'select', 'room', 'download', 'handoff']);
        const h = recordingHarness();
        runScript(h);
        click(h, 'editSetReport');
        h.ui.selectRoom(0);
        expect(h.seen.length).toBeGreaterThan(0);
        for (const c of h.seen) expect(SET_CHANGE_WHY).toContain(c.why);
        click(h, 'editSetRowOpen_0');
        expect([...new Set(h.seen.map((c) => c.why))].sort())
            .toEqual(['close', 'download', 'op', 'report', 'room', 'select']);
    });

    /**
     * ⛓⛓⛓ **THE OPEN BUTTON'S OWN HOLE, FOUND BY APPLYING THE RULE.** The rooms
     * table's OPEN runs `selectRoom` · the PAGE's `openRoomAt` · the mount's
     * `render()`, so the page re-rendered ITSELF one step before the identity
     * line and `#editRoomClose` caught up. ⛔ CLOSE always had a notification
     * and OPEN never did — one control apart, opposite behaviours.
     * ⛓ MUTANT: drop `onSetChange?.({why: 'room'})` — the roster row above goes
     * red and this one reports `[]`.
     */
    it('the OPEN button notifies with `why: \'room\'`, after the identity line moved', () => {
        const h = recordingHarness();
        h.seen.length = 0;
        click(h, 'editSetRowOpen_1');
        const room = h.seen.filter((c) => c.why === 'room');
        expect(room.length).toBe(1);
        expect(room[0].identity).toMatch(/ROOM 1 open with 1 edit\(s\)/);
        expect(room[0].closeDisabled).toBe(false);
    });

    /**
     * ⛔⛔ **THE SEAM'S OTHER FACE** (§30.7): the REPORT press ran `runReport()`
     * and the mount's own `render()` and told the page NOTHING, so a page could
     * only publish a verdict one press stale. ⛓ MUTANT: drop the
     * `onSetChange?.({why: 'report'})` — `report.length` is 0 and this row goes
     * red without any other row moving.
     */
    it('the REPORT press notifies, and the report box is already filled at that moment', () => {
        const h = recordingHarness();
        click(h, 'editSetReport');
        const report = h.seen.filter((c) => c.why === 'report');
        expect(report.length).toBe(1);
        expect(report[0].report.length).toBeGreaterThan(0);
        expect(report[0].report).toEqual(rowsOf(h, 'editSetReportOut'));
        // the mount's own `report()` is what a page publishes, and it is current
        expect(h.ui.report().rows.map((r) => `[${r.kind}] ${r.text}`))
            .toEqual(rowsOf(h, 'editSetReportOut'));
    });

    /**
     * ⛓ CLOSE ALREADY FIRED AFTER ITS RENDER and still fires exactly ONCE —
     * the ordering rule did not turn one press into two notifications. ⛔ And
     * the callback sees `#editRoomClose` ALREADY disabled, which is the mount
     * state a page would publish as *"no room open"*.
     */
    it('CLOSE fires once, with `why: \'close\'`, after the button went disabled', () => {
        const h = recordingHarness();
        h.openRoom(1);
        h.ui.render();
        h.seen.length = 0;
        click(h, 'editRoomClose');
        const close = h.seen.filter((c) => c.why === 'close');
        expect(close.length).toBe(1);
        expect(close[0].closeDisabled).toBe(true);
        expect(close[0].identity).toMatch(/no room open/);
    });

    /**
     * ⛓⛓ **`select` FIRES ON A MOVE AND ONLY ON A MOVE**, and never at mount.
     * ⛔ The mount ends with `selectRoom(0)` while `selected` is already 0; an
     * unguarded notification there would reach a page whose own `setUi` handle
     * is still unassigned — the mount-time call that hits the TDZ.
     */
    it('`select` fires only when `selected` actually moves, and never during mount', () => {
        const h = recordingHarness();
        expect(h.seen).toEqual([]);
        h.ui.selectRoom(3);
        expect(h.seen.map((c) => c.why)).toEqual(['select']);
        h.ui.selectRoom(3);
        expect(h.seen.map((c) => c.why)).toEqual(['select']);
        h.ui.selectRoom(99);
        expect(h.seen.map((c) => c.why)).toEqual(['select']);
        h.ui.selectRoom(1);
        expect(h.seen.map((c) => c.why)).toEqual(['select', 'select']);
    });

    /** ⛓ MUTANT: `settleOpenRoom` at the END of the render — the callback sees a CLOSE button for a room that is gone. */
    it('a REMOVE of the open room notifies once, with the mount already current', () => {
        const h = recordingHarness();
        const last = h.session.record().set.rooms.length;
        click(h, 'editSetAddRoom');
        const room = h.openReal(last);
        h.ui.render();
        h.seen.length = 0;
        click(h, `editSetRowRemove_${last}`);
        expect(h.session.record().set.rooms).toHaveLength(last);
        expect(room.ops()).toHaveLength(0);
        expect(h.seen).toHaveLength(1);
        expect(h.seen[0]).toMatchObject({ why: 'op', closeDisabled: true });
        expect(h.seen[0].identity).toMatch(/no room open/);
        expect(h.seen[0].note).toMatch(/was closed — REMOVE removed that room/);
    });

    /**
     * ⛓ EVERY DOWNLOAD PRESS IN THE FAMILY NOTIFIES, and says `download`. ⛔ The
     * SET press already did and the rules press did not — one family, two
     * behaviours, which is the asymmetry item 1 exists to end.
     */
    /* ══════════════════════════════════════════════════════════════
     * ⛓⛓⛓ H4c — THE REVERSE LINK: "Open in APWorld Editor"
     * ══════════════════════════════════════════════════════════════ */

    /**
     * ⛔⛔ **HIDDEN, NOT DISABLED, WITH NO HOST.** A standalone lab page has no
     * app to open the hub in — the bridge module is not even FETCHED — so a
     * disabled button would advertise a door that does not exist rather than
     * one that is shut.
     *
     * ⛑ **THE FIRST SHAPE OF THIS ROW COULD NOT SEE ITS OWN MUTANT.** With
     * only *"no link ⇒ `hidden` is true"* it stayed GREEN under
     * `btn.disabled = !here` — because the mount's WIRING already sets
     * `hidden = true` once, before any paint, and the row was reading that
     * initial value rather than anything the painter did. ⇒ the claim is the
     * TRANSITION, in both directions: a link that arrives SHOWS the button and
     * a link that goes away (a bridge disposed, a frame gone) HIDES it again.
     * Under the mutant the second half reds, because `hidden` never returns to
     * true. Same family as H4b's mutants 15/16: a fixture on which two
     * implementations agree cannot say which one shipped.
     */
    it('⛔ the APWorld button is HIDDEN with no host link, and hidden AGAIN when one goes '
        + 'away', () => {
        const bare = seedlingHarness();
        expect($(bare, 'editOpenApworldEditor').hidden).toBe(true);
        click(bare, 'editSetReport');
        expect($(bare, 'editOpenApworldEditor').hidden).toBe(true);

        const host = hostLink();
        const h = seedlingHarness({ apworldEditor: host.link });
        click(h, 'editSetReport');
        expect($(h, 'editOpenApworldEditor').hidden).toBe(false);
        host.here = false;
        click(h, 'editSetReport');
        expect($(h, 'editOpenApworldEditor').hidden).toBe(true);
    });

    /**
     * ⛓⛓ **AND `available()` IS ASKED ON EVERY PAINT.** The maze and Seedling
     * pages install their bridge ASYNCHRONOUSLY and after the first draw, so a
     * value captured at mount would say "standalone" for every hosted session.
     * ⛔ MUTANT: read `apworldEditor.available()` once into a `const` at mount
     * — the button never appears and this row reds on the second expectation.
     */
    it('⛓ the button appears when the host link ARRIVES after the mount', () => {
        const host = hostLink({ here: false });
        const h = seedlingHarness({ apworldEditor: host.link });
        expect($(h, 'editOpenApworldEditor').hidden).toBe(true);
        host.here = true;
        click(h, 'editSetReport');
        expect($(h, 'editOpenApworldEditor').hidden).toBe(false);
    });

    /**
     * ⛓⛓⛓ **IT HANDS OVER THE REPORT'S OWN `rules`** — the same document the
     * `Download rules.json` button beside it writes, and not a second compile.
     * ⛔ MUTANT: call `adapterFns.rulesJsonOf` again in the handler — this row
     * still passes on VALUE, so the claim is asserted by IDENTITY.
     */
    it('⛓⛓ hands the host link the REPORT\'s document, by identity, and notifies '
        + '`why: \'handoff\'`', () => {
        const host = hostLink();
        const seen = [];
        const h = seedlingHarness({
            apworldEditor: host.link, onSetChange: (c) => seen.push(c.why),
        });
        click(h, 'editSetReport');
        const btn = $(h, 'editOpenApworldEditor');
        expect(btn.hidden).toBe(false);
        expect(btn.disabled).toBe(false);
        seen.length = 0;
        click(h, 'editOpenApworldEditor');
        expect(host.seen).toHaveLength(1);
        /**
         * ⛔ IDENTITY AGAINST THE **REPORT**, not against the global this same
         * handler writes — that comparison is a fixed point and would hold for
         * any document the press invented. `ui.report()` is the accessor over
         * `lastReport`, so this is the object `runReport` compiled.
         */
        expect(host.seen[0]).toBe(h.ui.report().rules);
        expect(globalThis.__editorSetApworldOut).toBe(host.seen[0]);
        expect(seen).toEqual(['handoff']);
        expect(textOf(h, 'editSetNote')).toMatch(/OPENED in the APWorld Editor/);
        // ⛔ AND NOTHING WAS WRITTEN TO DISK. This is a hand-off, not a download.
        expect(h.downloads).toEqual([]);
    });

    /**
     * ⛓ AND A LINK THAT REFUSES THE HAND-OFF SAYS SO. `open` returns whether
     * the message went out; a bridge disposed between the paint and the press
     * answers `false`, and a button that reported success anyway would be the
     * one failure mode a reader cannot tell from a working door.
     */
    it('⛓ says NOT OPENED when the host link refuses the hand-off', () => {
        const host = hostLink({ accepts: false });
        const h = seedlingHarness({ apworldEditor: host.link });
        click(h, 'editSetReport');
        click(h, 'editOpenApworldEditor');
        expect(host.seen).toHaveLength(1);
        expect(textOf(h, 'editSetNote')).toMatch(/NOT OPENED — the host link refused/);
    });

    it('the SET download and the rules download BOTH notify with `why: \'download\'`', () => {
        const h = recordingHarness();
        click(h, 'editSetReport');
        h.seen.length = 0;
        click(h, 'editDownloadSet');
        expect(h.seen.map((c) => c.why)).toEqual(['download']);
        const rulesBtn = $(h, 'editDownloadRules');
        if (!rulesBtn.disabled) {
            h.seen.length = 0;
            click(h, 'editDownloadRules');
            expect(h.seen.map((c) => c.why)).toEqual(['download']);
        }
        expect(h.downloads.length).toBeGreaterThan(0);
    });
});


/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE SECOND BINDING — THE SAME MOUNT, OVER `mazeSetAdapter`, WITH
 *   NO PAGE. E2c's `lab.html` arm rests on exactly this.
 * ══════════════════════════════════════════════════════════════════════ */

const MAZE_LIB = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../region-libraries/demo-maze-pack.json', import.meta.url)), 'utf8'));

/**
 * ⛓ **THE MAZE'S BINDINGS — `mazeSetLab.mazeSetBindings`, AND THIS FILE NO
 * LONGER OWNS THEM.** ⛔ The wrapper stays so the ten rows below read exactly as
 * they did before the move: what they assert is the mount's behaviour OVER this
 * binding, and rewriting them at the same time as the code under them would
 * have made the move unverifiable.
 *
 * ⚠ `drawRoomStill` is left `null` here and STUBBED by the harness — the claim
 * these rows make is *which room the mount asked for*, not what it looked like.
 * `mazeSetLab.test.js` drives the REAL one against a recording context.
 */
const mazeBindings = (rulesSchema, blankSize = null) => mazeSetBindings({ rulesSchema, blankSize });

const mazeHarness = ({
    overlay = emptyMazeOverlay(), loadZip = null, extraMember = null, blankSize = null,
    apworldEditor = null, atlasAtDoor = undefined, onSetChange = null,
} = {}) => {
    for (const k of [...READOUT_NAMES, ...PRESS_COUNTERS]) delete globalThis[k];
    const adapter = createMazeSetAdapter({ rulesSchema: DEPS.rulesSchema });
    const record = mazeSetRecord(MAZE_LIB, overlay);
    const session = createMazeSetSession(adapter, record);
    const doc = new FakeDocument();
    const said = [];
    const discards = [];
    const reopened = [];
    const downloads = [];
    const stillCalls = [];
    let open = null;
    const ui = mountSetEditor({
        lifetime: createLifetime('setEditorView.test.maze'),
        session,
        adapter,
        deps: {},
        compileRegionAtlas,
        validateRegionAtlas,
        atlasSchema: ATLAS_SCHEMA,
        apworldEditor,
        onSetChange,
        ...(atlasAtDoor ? { atlasAtDoor } : {}),
        ...(() => {
            const b = mazeBindings(DEPS.rulesSchema, blankSize);
            if (!extraMember) return b;
            /** ⛓ ONE EXTRA MEMBER, to drive the by-name refusal path. */
            const inner = b.adapterFns.download;
            return {
                ...b,
                adapterFns: {
                    ...b.adapterFns,
                    download: (s) => {
                        const out = inner(s);
                        return { ...out, members: [...out.members, extraMember] };
                    },
                },
            };
        })(),
        /** ⛓ A RECORDING STILL — E2c points this at `mazeRoomRender.drawWorld`. */
        drawRoomStill: (canvas, cell, index) => {
            stillCalls.push({ index, width: cell.payload.width, height: cell.payload.height });
            canvas.width = 32;
            canvas.height = 32;
            return null;
        },
        say: (text, bad, { now = false } = {}) => said.push({ text, bad: Boolean(bad), ...(now ? { now } : {}) }),
        roomSession: () => open,
        openRoomAt: (index) => { reopened.push(index); return false; },
        discardRoom: ({ closed = false } = {}) => { discards.push(closed); open = null; },
        download: (name, text) => downloads.push({ name, bytes: String(text).length }),
        loadZip,
        doc,
    });
    return {
        adapter,
        session,
        doc,
        said,
        downloads,
        stillCalls,
        ui,
        openRoom: (room, ops = 1, record = null) => { open = { room, ops, session: { record: () => record } }; },
        openNow: () => open,
        discards,
        reopened,
    };
};

/** ⛓ The 4-link RING over the demo pack, built through the adapter's own op. */
const RING = Object.freeze([
    { from: [0, 'exit_1'], to: [1, 'exit_3'] },
    { from: [1, 'exit_1'], to: [2, 'exit_3'] },
    { from: [2, 'exit_1'], to: [3, 'exit_3'] },
    { from: [3, 'exit_1'], to: [0, 'exit_3'] },
]);

const connectAll = (h, links) => links.map((l) => h.ui.applySet({
    op: 'connect', from: l.from, to: l.to, one_way: false,
}));

describe('⛓⛓⛓ EDITOR v3 E2b — the SAME mount, bound to `mazeSetAdapter`, with no page', () => {
    /**
     * ⛓⛓⛓ **THE MUTANT THIS BINDING EXISTS TO CATCH.** `roomCount()` reading
     * `record().set.rooms.length` is GREEN over Seedling for ever and THROWS
     * here — a maze record has no `set` key at all. The Seedling pin cannot see
     * it; this row is the whole reason the second binding is not optional.
     */
    it('the STRIP is four rooms, and every one drew a still', () => {
        const h = mazeHarness();
        expect(h.ui.rows()).toHaveLength(4);
        expect(h.ui.rows().map((r) => r.name)).toEqual(
            MAZE_LIB.entries.map((e) => e.name));
        expect(h.stillCalls.slice(0, 4).map((c) => c.index)).toEqual([0, 1, 2, 3]);
        expect(h.stillCalls[0]).toMatchObject({ width: 11, height: 11 });
    });

    /**
     * ⛓⛓ MUTANT: `exitsOfRoom`'s overlay JOIN is dropped — `row.exitList[].to`
     * is `null` everywhere and `exitArrowShapes` draws nothing, on a library
     * whose links are the WHOLE graph.
     */
    /**
     * ⛓⛓ **AND THE `⛔embed` BADGE IS DRAWN ON NONE OF THEM** (EDITOR v3 E3a,
     * trap 722). A region-library entry carries its captured world INLINE as
     * `payload`, so `mazeSetBindings.sourceKind` answers `'record'` for every
     * one and the strip has no reason to warn about anything. ⛔ E2b shipped
     * this badge under all FOUR maze rooms, because the condition read an
     * undeclared `xml` and `typeof <undeclared>` is `'undefined'`.
     * ⛓ The CAPTIONS are counted beside it: a row that only asserted "no
     * badges" would be green over a strip that drew nothing at all.
     */
    it('⛓ NO room carries the `⛔embed` badge — the maze has no embeds at all', () => {
        const h = mazeHarness();
        const calls = $(h, 'editSetOverview').calls;
        calls.length = 0;
        h.ui.render();
        expect(calls.filter((c) => c.startsWith('fillText(L')).length)
            .toBe(MAZE_LIB.entries.length);
        expect(calls.filter((c) => c.startsWith('fillText(⛔embed')).length).toBe(0);
        /**
         * ⛓⛓ EDITOR v3 E6b — **AND THE PAINTER SAYS SO IN A READOUT** the
         * browser can read. ⛔ Four `false`s and not an empty array: `[]` is
         * what a strip that painted NOTHING answers, and telling those two
         * apart is the whole of `setEditorView.test.js:918-921`'s warning —
         * so the length is asserted against the CAPTION count above.
         */
        expect(h.ui.badges()).toEqual(Array(MAZE_LIB.entries.length).fill(false));
    });

    /**
     * ⛓⛓⛓ **ADD ROOM ON THE SECOND SUBSTRATE** (EDITOR v3 E6b). E2c left the
     * button disabled because the maze's `add-room` takes a PAYLOAD and the arm
     * had no blank room to mint; E3b landed `blankMazeRoomPayload` and this is
     * the binding that calls it. ⛔ The press is the mount's own and says only
     * WHERE (`at = roomCount()`), so what this row measures is the BINDING: the
     * op's shape, the id `add-room` mints, and the `carried_rules: null`
     * contract the CAPTURE path is the sole author of.
     *
     * ⛓ MUTANT: `addRoomOp` builds the entry itself instead of going through
     * `blankMazeRoomPayload` → `entryFromPayload` — `carried_rules` comes back
     * `undefined` and `region_size` disagrees with the payload.
     */
    it('ADD ROOM appends a BLANK room — `room_4`, `carried_rules: null`, no exits', () => {
        const h = mazeHarness({ blankSize: () => ({ width: 7, height: 5 }) });
        expect(h.ui.rows()).toHaveLength(4);
        click(h, 'editSetAddRoom');
        expect(h.session.ops()).toHaveLength(1);
        expect(h.session.ops()[0]).toMatchObject({ op: 'add-room', at: 4 });
        expect(h.ui.rows()).toHaveLength(5);
        const added = h.session.record().library.entries[4];
        expect(added.entry_id).toBe('room_4');
        expect(added.carried_rules).toBe(null);
        expect(added.region_size).toEqual({ width: 7, height: 5 });
        /**
         * ⛓ **DOORLESS, AND THAT IS THE POINT** — `blankTileGridLibraryEntry`
         * hands `createWorld` an explicit `exits: []`, so the room arrives with
         * nothing to link and the REPORT warns about it until a `connect` gives
         * it a door.
         */
        expect(added.payload.exits).toEqual([]);
        expect(h.ui.rows()[4].exits).toBe(0);
        expect(h.ui.rows()[4].linkedFrom).toBe(0);
    });

    /**
     * ⛔⛔ **THE SIZE HAS ONE AUTHORITY AND IT IS `createWorld`.** The page's
     * `<input min="2">` is a hint; neither `mazeSetBindings` nor the mount
     * checks a dimension, so a 1-wide room is refused by the engine's OWN
     * sentence and that sentence is what `#editSetNote` prints.
     * ⛓ MUTANT: a pre-check in the binding — the note then carries a paraphrase
     * and the two sentences drift the day `createWorld`'s bound moves.
     */
    it('a `blankSize` below 2 is REFUSED by `createWorld`\'s own sentence, and no room lands',
        () => {
            const h = mazeHarness({ blankSize: () => ({ width: 1, height: 11 }) });
            click(h, 'editSetAddRoom');
            expect(h.session.ops()).toHaveLength(0);
            expect(h.ui.rows()).toHaveLength(4);
            expect(textOf(h, 'editSetNote')).toMatch(/createWorld: invalid dimensions 1x11/);
        });

    /**
     * ⛔ **AND WITH NO `blankSize` THE BUTTON STILL SAYS SO** — `mazeSetBindings`
     * returns `addRoomOp: null`, which is the mount's own "no `addRoomOp` was
     * injected" sentence and not a second one in the binding.
     */
    it('with no `blankSize` the binding injects NO `addRoomOp`, and the press says so', () => {
        const h = mazeHarness();
        expect(mazeSetBindings({}).addRoomOp).toBe(null);
        click(h, 'editSetAddRoom');
        expect(h.session.ops()).toHaveLength(0);
        expect(h.said.at(-1)).toMatchObject({ bad: true });
        expect(h.said.at(-1).text).toMatch(/no `addRoomOp` was injected/);
    });

    it('the ARROWS are `exitArrowShapes` over the JOINED exits — none, then two', () => {
        const h = mazeHarness();
        expect(exitArrowShapes(h.ui.rows(), { selected: 0 })).toHaveLength(0);
        connectAll(h, RING.slice(0, 2));
        const shapes = exitArrowShapes(h.ui.rows(), { selected: 0 });
        expect(shapes.length).toBeGreaterThan(0);
        expect(h.ui.rows()[0].exitList.filter((e) => e.to !== null).map((e) => e.to))
            .toEqual([1]);
        expect(h.ui.rows()[1].exitList.filter((e) => e.to !== null).map((e) => e.to).sort())
            .toEqual([0, 2]);
    });

    /**
     * ⛓⛓⛓ **THE TWO-CLICK GESTURE EMITS ONE `connect`, ENDPOINT-ADDRESSED.**
     * ⛔ MUTANT: `exits.addressOf` coerces with `Number()` (Seedling's spelling)
     * — every endpoint becomes `NaN` and `connect` refuses by name, listing the
     * exits the entry really has.
     */
    it('the two-click gesture lands ONE `connect` whose endpoints are [room, exit_id]', () => {
        const h = mazeHarness();
        click(h, 'editSetGesture');
        setValue(h, 'editSetExitList', 'exit_1');
        setValue(h, 'editSetTargetExit', 'exit_3');
        clickRoom(h, 0, 4);
        clickRoom(h, 1, 4);
        expect(h.session.ops()).toHaveLength(1);
        expect(h.session.ops()[0]).toEqual({
            op: 'connect', from: [0, 'exit_1'], to: [1, 'exit_3'], one_way: false,
        });
        expect(h.session.record().overlay.links).toHaveLength(1);
    });

    /**
     * ⛓ MUTANT: the exit `<option>`'s value is built by one binding and read
     * back by another — the select offers `exit_1` and the op carries `0`.
     */
    it('the exit SELECT offers `exit_id`s and the target list is the DISTINCT set', () => {
        const h = mazeHarness();
        expect(rowsOf(h, 'editSetExitList')).toEqual([
            'exit_0=exit_0 (N) → unlinked', 'exit_1=exit_1 (E) → unlinked',
            'exit_2=exit_2 (S) → unlinked', 'exit_3=exit_3 (W) → unlinked',
        ]);
        expect(rowsOf(h, 'editSetTargetExit')).toEqual([
            'exit_0=exit_0', 'exit_1=exit_1', 'exit_2=exit_2', 'exit_3=exit_3',
        ]);
    });

    it('MOVE UP with an edited room session open leaves it alone', () => {
        const h = mazeHarness();
        h.openRoom(2, 1);
        h.ui.render();
        click(h, 'editSetRowUp_2');
        expect(textOf(h, 'editSetNote')).toBe('');
        expect(h.discards).toEqual([]);
        expect(h.session.ops().map((o) => o.op)).toEqual(['reorder']);
    });

    /**
     * ⛓⛓⛓ **THE REPORT REFUSES AN UNCLOSED GRAPH BY NAME AND ALLOWS A CLOSED
     * ONE.** ⛔ MUTANT: `document` not threaded through to `reportOver` — §1 of
     * the verdict names `validateLevelSet` and a `set`, over a library.
     */
    it('the REPORT refuses an UNCLOSED graph by name and allows the 4-link ring', () => {
        const two = mazeHarness();
        connectAll(two, RING.slice(0, 2));
        const r2 = two.ui.runReport();
        expect(r2.download.rules.allowed).toBe(false);
        expect(r2.download.rules.why).toMatch(/cannot be reached from the start/);
        expect(r2.rows.some((row) => /validateRegionLibrary: ok/.test(row.text))).toBe(true);
        // ⛓ the row's KIND is the DOCUMENT's, so §1 of the verdict cannot be
        //   about a level set on a substrate that has none.
        expect(r2.rows.some((row) => row.kind === 'region-library')).toBe(true);
        expect(r2.rows.some((row) => row.kind === 'level-set')).toBe(false);

        const four = mazeHarness();
        connectAll(four, RING);
        const r4 = four.ui.runReport();
        expect(r4.download.rules.allowed).toBe(true);
        expect(r4.rows.filter((row) => row.severity === 'error')).toEqual([]);
    });

    /**
     * ⛓⛓⛓ H4c — **THE APWORLD BUTTON'S REFUSAL IS `reportOver`'S, NOT ITS
     * OWN.** A graph that does not close has no compiled document to hand
     * anybody, and the sentence the button prints is the core's — a second
     * condition in the view would be a second answer to *"may this be
     * exported"*, which is exactly what `setEditorCore`'s docblock forbids.
     *
     * ⛓ THE TWO-LINK LIBRARY IS THE ONE DETERMINISTIC REFUSAL IN THIS FILE
     * (the row above owns it), which is why this claim lives on the MAZE
     * binding and not beside the other four.
     */
    it('⛓ H4c — a refused rules download refuses the APWorld hand-off, in the same words',
        () => {
            const host = hostLink();
            const two = mazeHarness({ apworldEditor: host.link });
            connectAll(two, RING.slice(0, 2));
            const rep = two.ui.runReport();
            expect(rep.download.rules.allowed).toBe(false);
            const btn = $(two, 'editOpenApworldEditor');
            expect(btn.hidden).toBe(false);
            expect(btn.disabled).toBe(true);
            expect(btn.title).toBe(rep.download.rules.why);
            // ⛔ AND THE HANDLER REFUSES TOO, not only the disabled attribute:
            // a `<button disabled>` is a hint to a person, and the press path
            // is what a driver (or a keyboard) actually reaches.
            click(two, 'editOpenApworldEditor');
            expect(host.seen).toEqual([]);
            expect(textOf(two, 'editSetNote')).toBe(rep.download.rules.why);

            // …and the closed ring hands it over.
            const four = mazeHarness({ apworldEditor: host.link });
            connectAll(four, RING);
            const r4 = four.ui.runReport();
            expect(r4.download.rules.allowed).toBe(true);
            expect($(four, 'editOpenApworldEditor').disabled).toBe(false);
            click(four, 'editOpenApworldEditor');
            expect(host.seen).toHaveLength(1);
            expect(host.seen[0]).toBe(r4.rules);
        });

    /**
     * ⛓ MUTANT: the identity line reads `record().set.set_id` — `undefined` on
     * a library, printed as `(unstamped)` over a document that IS stamped.
     */
    it('the IDENTITY line prints `library_id` and the document NOUN', () => {
        const h = mazeHarness();
        const line = textOf(h, 'editSetIdentity');
        expect(line.startsWith(`LIBRARY ${MAZE_LIB.library_id} · overlay (unstamped)`)).toBe(true);
        expect(line).toContain('focus it to undo the LIBRARY');
    });

    /**
     * ⛓⛓⛓ **THE DOWNLOAD IS TWO MEMBERS AND A SENTENCE ABOUT THE THIRD.**
     * ⛔ MUTANT: `apMappingWhy` dropped — a person reads two files where
     * Seedling gives three and nothing says a region library has no vanilla
     * mapping to invalidate (E2a's §26.6: an empty companion would read as
     * "checked, nothing to say").
     */
    it('the DOWNLOAD writes library + overlay, and PRINTS `apMappingWhy`', () => {
        const h = mazeHarness();
        connectAll(h, RING);
        click(h, 'editDownloadSet');
        expect(h.downloads.map((d) => d.name.replace(/-[0-9a-f]{8}/g, '-<hash>'))).toEqual([
            'demo-maze-pack-<hash>.json', 'maze-overlay-<hash>.overlay.json',
        ]);
        const note = textOf(h, 'editSetNote');
        expect(note).toMatch(/^DOWNLOADED demo-maze-pack-[0-9a-f]{8} · overlay maze-overlay-/);
        expect(note).toContain('ONE stamp for 4 edit(s)');
        expect(note).toContain('a region library has no VANILLA mapping to invalidate');
        expect(READOUT_NAMES.filter((k) => globalThis[k] !== undefined))
            .toEqual(['__editorSetOut', '__editorSetOverlayOut']);
    });

    /**
     * ⛓⛓⛓ **THE BUNDLE CARRIES THE LIBRARY — THIS ROW FLIPPED IN E2c's FIRST
     * COMMIT.** Until then `BUNDLE_KINDS` was `rules, level-set, overlay,
     * region-atlas` and the mount refused the maze's own PRIMARY document by
     * name, quoting that roster (§28.9: the flip has to be a deliberate edit and
     * not a silence). ⛔ The `region-library` kind is `documentBundle`'s now —
     * one predicate and one entry, §25.12 #1 — so the four documents a person
     * pressing this button has are library · overlay · rules · region-atlas,
     * and NOTHING is refused.
     *
     * ⛔ MUTANT (still live): the button pushes an unknown kind silently —
     * `writeBundle` then either throws about a document the reader never named
     * or writes a zip missing the very document the press was for. The refusal
     * PATH is still asserted, one row down, against a kind that really is not a
     * member.
     */
    it('the BUNDLE button carries `region-library` · overlay · rules · region-atlas', async () => {
        const h = mazeHarness({ loadZip: async () => loadJSZipNode() });
        connectAll(h, RING);
        h.ui.runReport();
        const presses = await pressDownload(h, 'editDownloadBundle',
            '__editorSetBundlePresses', '__editorSetBundleKinds');
        const note = textOf(h, 'editSetNote');
        // ⛓ EDITOR v3 E6b — the press SCOPES its own readouts, and the counter
        //   is the only thing this row can honestly wait on (see `pressDownload`).
        expect(presses).toBe(1);
        expect(globalThis.__editorSetBundlePresses).toBe(1);
        expect(BUNDLE_KINDS).toContain('region-library');
        expect(note).not.toContain('is NOT a member');
        expect(globalThis.__editorSetBundleKinds)
            .toEqual(['region-library', 'overlay', 'rules', 'region-atlas']);
        expect(note).toMatch(/^BUNDLED demo-maze-pack-[0-9a-f]{8}\.zip — 4 member\(s\)/);
        // ⛓ the zip's NAME is the primary document's own id — `document.idOf` of
        //   the member whose kind IS the document's kind, derived and not passed.
        expect(h.downloads.at(-1).name).toMatch(/^demo-maze-pack-[0-9a-f]{8}\.zip$/);
    });

    /**
     * ⛓⛓ **AND THE BY-NAME REFUSAL IS STILL THERE, ASSERTED AGAINST A KIND THAT
     * IS REALLY NOT A MEMBER.** ⛔ Without this row, flipping the one above would
     * have DELETED the only witness that an unknown member kind is NAMED rather
     * than dropped — an E1c claim retired by a slice that was only supposed to
     * widen the roster. The subject is `ap-mapping`, the companion §24.12
     * refuses on purpose and which no roster will ever carry.
     */
    it('a member kind OUTSIDE `BUNDLE_KINDS` is still refused BY NAME, quoting the roster', async () => {
        const h = mazeHarness({
            loadZip: async () => loadJSZipNode(),
            extraMember: {
                kind: 'ap-mapping',
                doc: { reason: 'a DERIVED table, regenerated per set' },
                name: 'ap-mapping.json',
                label: 'the apMapping companion',
                whyNotMember: 'it is DERIVED from the set on demand',
            },
        });
        connectAll(h, RING);
        h.ui.runReport();
        await pressDownload(h, 'editDownloadBundle',
            '__editorSetBundlePresses', '__editorSetBundleKinds');
        const note = textOf(h, 'editSetNote');
        expect(BUNDLE_KINDS).not.toContain('ap-mapping');
        expect(note).toContain('the `ap-mapping` document is NOT a member');
        expect(note).toContain(BUNDLE_KINDS.join(', '));
        expect(note).toContain('it is DERIVED from the set on demand');
        // ⛓ …and the rest still travels: the refusal drops ONE member, not the zip.
        expect(globalThis.__editorSetBundleKinds)
            .toEqual(['region-library', 'overlay', 'rules', 'region-atlas']);
    });

    /**
     * ⛓⛓⛓ **A DOWNLOAD'S READOUTS BELONG TO THE PRESS THAT WROTE THEM**
     * (EDITOR v3 E6b, curing §34.7 #1). E5 measured the defect from the gate's
     * side: the globals were written only at the END of a handler and never
     * cleared, so a REFUSED press left the previous press's array in place and
     * a driver waiting for `Array.isArray(__editorSetBundleKinds)` had its wait
     * satisfied BEFORE it clicked — two downstream claims red with the wrong
     * member list, a third dead, the run 44 rows short. It was cured GATE-side;
     * this is the property, in node, where it belongs.
     *
     * ⛔ THE COUNTER IS THE POINT. `null` is still a value a stale reader can
     * misread; `presses === n + 1` cannot be satisfied by anything but THIS
     * press. ⚖ §34.7 #1's general shape: wait on a value that CHANGES.
     * ⛓ MUTANT: the nulling moved back to the END of the handler — the second
     * press below refuses and this row reads the FIRST press's four kinds.
     */
    it('a REFUSED bundle press advances the counter and NULLS its readouts', async () => {
        const h = mazeHarness({ loadZip: async () => loadJSZipNode() });
        connectAll(h, RING);
        h.ui.runReport();
        expect(globalThis.__editorSetBundlePresses).toBeUndefined();
        await pressDownload(h, 'editDownloadBundle',
            '__editorSetBundlePresses', '__editorSetBundleKinds');
        expect(globalThis.__editorSetBundleKinds).toHaveLength(4);
        // ⛓ …now open a room and give it an unwritten edit: `:1370`'s guard.
        h.openRoom(1, 1);
        const presses = await pressDownload(h, 'editDownloadBundle',
            '__editorSetBundlePresses', null);
        expect(presses).toBe(2);
        expect(globalThis.__editorSetBundlePresses).toBe(2);
        expect(globalThis.__editorSetBundleKinds).toBe(null);
        expect(globalThis.__editorSetBundleOut).toBe(null);
        expect(textOf(h, 'editSetNote')).toMatch(/^⛔ NOT BUNDLED — room 1 is open/);
    });

    /**
     * ⛓⛓ **AND THE RULES PRESS IS THE SAME SHAPE, INCLUDING `…RulesBytes`.**
     * ⛔ The whole FAMILY is nulled, not just the document: leaving the bytes
     * behind would reinstate the defect for whichever reader read that one —
     * and `check-maze-lab` had a wait (`__editorSetRulesBytes !== undefined`)
     * that this slice had to move for exactly that reason.
     */
    it('the rules press scopes `…RulesOut` AND `…RulesBytes`, and counts', () => {
        const h = mazeHarness();
        connectAll(h, RING);
        h.ui.runReport();
        expect($(h, 'editDownloadRules').disabled).toBe(false);
        click(h, 'editDownloadRules');
        expect(globalThis.__editorSetRulesPresses).toBe(1);
        expect(globalThis.__editorSetRulesOut).not.toBe(null);
        expect(typeof globalThis.__editorSetRulesBytes).toBe('string');
        // ⛓ a REFUSING press — the report is stale-proofed by re-running it on a
        //   graph that does not close, so the second press takes the `why` arm.
        for (const l of RING) {
            h.ui.applySet({ op: 'disconnect', room: l.from[0], exit_id: l.from[1] });
        }
        h.ui.runReport();
        click(h, 'editDownloadRules');
        expect(globalThis.__editorSetRulesPresses).toBe(2);
        expect(globalThis.__editorSetRulesOut).toBe(null);
        expect(globalThis.__editorSetRulesBytes).toBe(null);
    });

    /**
     * ⛓ MUTANT: `locations.options` reads an OEL entity list — a maze cell has
     * no `entities` and the picker is empty, so `mark-location` can never be
     * pressed on the substrate whose whole location model is the slot ordinal.
     */
    it('the LOCATION picker offers `items[]` ORDINALS, and `mark-location` takes one', () => {
        const h = mazeHarness();
        expect(rowsOf(h, 'editSetLocEntity')).toEqual([
            '0=slot_0 @(0,5)', '1=slot_1 @(8,7)', '2=slot_2 @(1,8)',
        ]);
        setValue(h, 'editSetLocEntity', '1');
        setValue(h, 'editSetLocName', 'the hub chest');
        setValue(h, 'editSetLocItem', 'Coin');
        click(h, 'editSetMarkLocation');
        expect(h.session.ops()).toEqual([{
            op: 'mark-location', room: 0, item: 1, name: 'the hub chest', vanilla_item: 'Coin',
        }]);
    });

    /**
     * ⛓⛓ lab-set-seedling-identity — **`atlasAtDoor`: THE BUNDLE'S ATLAS MEMBER IS THE
     * HOOK'S ANSWER, ASKED WITH THE REPORT'S ATLAS AND RULES.** The Seedling watch page
     * passes its stamped copy here (`seedlingDemo/watchSetIdentity.js`); a mount that
     * passes nothing keeps the identity (the row above, unchanged, is that half).
     */
    it('`atlasAtDoor` is asked with the REPORT\'s atlas and rules, and its answer is the member', async () => {
        const calls = [];
        const h = mazeHarness({
            loadZip: async () => loadJSZipNode(),
            atlasAtDoor: (atlas, rules) => {
                calls.push({ atlas, rules });
                return { ...structuredClone(atlas), description: 'the door\'s copy' };
            },
        });
        connectAll(h, RING);
        const rep = h.ui.runReport();
        await pressDownload(h, 'editDownloadBundle',
            '__editorSetBundlePresses', '__editorSetBundleKinds');
        expect(calls).toHaveLength(1);
        expect(calls[0].atlas).toBe(rep.atlas);
        expect(calls[0].rules).toBe(rep.rules);
        expect(globalThis.__editorSetBundleKinds)
            .toEqual(['region-library', 'overlay', 'rules', 'region-atlas']);
        const back = await readBundle(globalThis.__editorSetBundleOut, { jszip: loadJSZipNode() });
        expect(back.members.find((m) => m.kind === 'region-atlas').doc.description).toBe('the door\'s copy');
        expect(rep.atlas.description).not.toBe('the door\'s copy');
    });
    it('a bundle without rules says a split floor\'s own sentence; the rules button keeps the short reason', async () => {
        const h = mazeHarness({ loadZip: async () => loadJSZipNode() });
        const { payload } = h.session.record().library.entries[1];
        const tiles = [...payload.tiles];
        for (const [x, y] of [[8, 9], [9, 8], [8, 7], [7, 8]]) tiles[y * payload.width + x] = 1;
        tiles[8 * payload.width + 8] = 0;
        const out = h.session.apply({ op: 'replace-room', room: 1, payload: { ...payload, tiles } });
        expect(out.ok, out.description).toBe(true);
        const rep = h.ui.runReport();
        const says = rep.rows.find((r) => r.kind === 'derive').text;
        expect(says).toMatch(/^Room 1 \("mz_hub"\) can't be exported: 6 tiles of its floor/);
        expect(rep.download.rules.why).toBe('the atlas does not derive, so there is nothing to compile');
        await pressDownload(h, 'editDownloadBundle', '__editorSetBundlePresses', '__editorSetBundleKinds');
        expect(globalThis.__editorSetBundleKinds).not.toContain('rules');
        expect(textOf(h, 'editSetNote')).toContain(`no \`rules.json\` member — ${says}`);
    });
    it('…and a hook that THROWS refuses the bundle by name, writing nothing', async () => {
        const h = mazeHarness({
            loadZip: async () => loadJSZipNode(),
            atlasAtDoor: () => { throw new Error('no compile on this page made that atlas'); },
        });
        connectAll(h, RING);
        h.ui.runReport();
        const before = h.downloads.length;
        await pressDownload(h, 'editDownloadBundle', '__editorSetBundlePresses', null);
        expect(textOf(h, 'editSetNote')).toBe('⛔ NOT BUNDLED — no compile on this page made that atlas');
        expect(h.downloads.length).toBe(before);
    });
});

describe('⛓⛓ Seedling editor E3 — the MAP on the same overview canvas (the shared mount\'s additive `overviewMap`)', () => {
    const centre = (cell) => ({ clientX: cell[0] + cell[2] / 2, clientY: cell[1] + cell[3] / 2 });

    /** MUTANT: show the map to a caller that did not ask for it (the strip's byte-inert pin would move too). */
    it('without the opt-in the overview is the STRIP and `map()` is null', () => {
        expect(seedlingHarness().ui.map()).toBe(null);
    });

    /**
     * MUTANT: answer a map click with the STRIP's `x / width × rooms` formula — the CONNECT lands on the wrong rooms.
     */
    it('a CONNECT made with two clicks on the MAP is the same ONE `connect` the strip makes, and moves no room', () => {
        const h = seedlingHarness({ overviewMapOn: true });
        const m0 = h.ui.map();
        expect(m0).not.toBe(null);
        expect(m0.cells.length).toBe(ROOMS);
        const c = $(h, 'editSetOverview');
        click(h, 'editSetGesture');
        setValue(h, 'editSetExitList', '0');
        setValue(h, 'editSetTargetExit', '0');
        c.dispatch('mousedown', centre(m0.cells[0]));
        c.dispatch('click', centre(m0.cells[0]));
        setValue(h, 'editSetExitList', '0');
        c.dispatch('mousedown', centre(m0.cells[3]));
        c.dispatch('click', centre(m0.cells[3]));
        const ops = h.session.ops();
        expect(ops.length).toBe(1);
        expect(ops[0]).toEqual({ op: 'connect', from: [0, 0], to: [3, 0], one_way: false });
        const m1 = h.ui.map();
        expect(m1.positions).toEqual(m0.positions);
        expect(m1.moved).toBe(0);
    });

    /**
     * MUTANT: let the idle click fall through without selecting; or answer a map click with the strip's formula
     * (this set lays out as ONE ROW in index order, so only a click in the GAP between two rooms can tell them apart).
     */
    it('an idle click on the MAP selects the room under it, and a click between rooms selects none', () => {
        const h = seedlingHarness({ overviewMapOn: true });
        const cells = h.ui.map().cells;
        const c = $(h, 'editSetOverview');
        c.dispatch('mousedown', centre(cells[4]));
        c.dispatch('click', centre(cells[4]));
        expect(h.ui.selected).toBe(4);
        const gap = { clientX: (cells[1][0] + cells[1][2] + cells[2][0]) / 2, clientY: centre(cells[1]).clientY };
        c.dispatch('mousedown', gap);
        c.dispatch('click', gap);
        expect(h.ui.selected).toBe(4);
        expect(h.session.ops().length).toBe(0);
    });

    /**
     * ⛓⛓ lab-map-camera — the opening view is HOME: the canvas is the provider's frame, the cells are its cells, and
     * the paint does not transform at all. MUTANT: transform even at home (a `setTransform` lands in the paint).
     */
    it('the opening MAP is HOME — the frame\'s own canvas and cells, and no transform', () => {
        const h = seedlingHarness({ overviewMapOn: true });
        const m = h.ui.map();
        const c = $(h, 'editSetOverview');
        expect(m.camera).toMatchObject({ zoom: 1, engaged: false });
        expect(m.viewport).toEqual({ w: m.frame.width, h: m.frame.height });
        expect([c.width, c.height]).toEqual([m.frame.width, m.frame.height]);
        expect(m.start).toBe(0);
        expect(c.calls.some((k) => k.startsWith('setTransform('))).toBe(false);
    });

    /**
     * ⛓⛓ lab-map-camera — after `+` the map is drawn through the camera, and a click on a room AS DRAWN selects that
     * room. MUTANT: the picker reads the canvas point as a frame point — it lands on another room or none.
     */
    it('after a zoom, a click on a room as DRAWN selects THAT room (the picker reads through the camera)', () => {
        const h = seedlingHarness({ overviewMapOn: true });
        const home = h.ui.map().cells;
        const c = $(h, 'editSetOverview');
        const key = (k) => c.dispatch('keydown', { key: k, stopPropagation() {}, preventDefault() {} });
        key('+');
        key('+');
        const m = h.ui.map();
        expect(m.camera).toMatchObject({ zoom: 1.5625, engaged: true });
        expect(c.calls.some((k) => k.startsWith('setTransform('))).toBe(true);
        const under = (cells, p) => cells.findIndex(([x, y, w, hh]) => p.clientX >= x && p.clientX < x + w
            && p.clientY >= y && p.clientY < y + hh);
        const target = m.cells.findIndex((cell, i) => i !== 0 && cell[0] > 0 && cell[0] + cell[2] < m.viewport.w
            && under(home, centre(cell)) !== i);
        expect(target).toBeGreaterThan(0);
        c.dispatch('mousedown', { ...centre(m.cells[target]), button: 0 });
        c.dispatch('click', centre(m.cells[target]));
        expect(h.ui.selected).toBe(target);
        expect(h.session.ops().length).toBe(0);
    });

    /** ⛓ lab-map-camera — a press that moves past the threshold pans the camera by exactly the drag. */
    it('a DRAG pans the camera by the drag; a move under the threshold does not', () => {
        const h = seedlingHarness({ overviewMapOn: true });
        const c = $(h, 'editSetOverview');
        const panel = c.parentNode;
        const m0 = h.ui.map();
        const ev = (x, y) => ({ clientX: x, clientY: y, button: 0, stopPropagation() {}, preventDefault() {} });
        c.dispatch('mousedown', ev(50, 40));
        panel.dispatch('mousemove', ev(52, 41));
        expect(h.ui.map().camera).toEqual(m0.camera);
        panel.dispatch('mousemove', ev(80, 30));
        const m1 = h.ui.map();
        expect(m1.camera.engaged).toBe(true);
        // ⛓ (lab-map-small-set-view) the drag engages keeping every pixel: the canvas's top-left stays frame (0, 0)
        expect(m1.camera.x).toBe(m1.viewport.w / 2 - 30);
        expect(m1.camera.y).toBe(m1.viewport.h / 2 + 10);
        expect(m1.cells[1]).toEqual([m0.cells[1][0] + 30, m0.cells[1][1] - 10, m0.cells[1][2], m0.cells[1][3]]);
    });

    /**
     * ⛓⛓ lab-map-small-set-view — on a frame SMALLER than its panel, the first gesture gives the map the panel's
     * room: the panel's width, and its CSS `max-height` (read through `getComputedStyle`). `+` engages CENTRED (the
     * window's centre at the view's centre, then the zoom about it); FIT then zooms IN to fill the tight axis.
     * MUTANT: the old `min(panel, frame)` window → the viewport stays the frame's and FIT stays ≤ the home zoom.
     */
    it('a SMALL set\'s map takes the panel\'s room once engaged (width + CSS max-height); `+` is centred; FIT zooms in',
        () => {
            const h = seedlingHarness({ overviewMapOn: true });
            const c = $(h, 'editSetOverview');
            const panel = c.parentNode;
            panel.nodeType = 1;
            h.doc.defaultView = { getComputedStyle: (el) => ({ maxHeight: el === panel ? '640px' : 'none' }) };
            const m0 = h.ui.map();
            expect(m0.frame.width).toBeLessThan(panel.clientWidth);
            expect(m0.frame.height).toBeLessThan(640);
            const key = (k) => c.dispatch('keydown', { key: k, stopPropagation() {}, preventDefault() {} });
            key('+');
            const m1 = h.ui.map();
            expect(m1.viewport).toEqual({ w: panel.clientWidth, h: 640 });
            expect([c.width, c.height]).toEqual([panel.clientWidth, 640]);
            // the frame point at the home window's centre is the new view's centre (zoomAtCentre keeps it there)
            expect(m1.camera).toMatchObject({ x: m0.frame.width / 2, y: m0.frame.height / 2, zoom: 1.25 });
            key('0');
            const m2 = h.ui.map();
            expect(m2.camera.zoom).toBeGreaterThan(1);
            const xs = m2.cells.flatMap(([x, , w]) => [x, x + w]);
            const ys = m2.cells.flatMap(([, y, , hh]) => [y, y + hh]);
            const slack = Math.min(m2.viewport.w - (Math.max(...xs) - Math.min(...xs)),
                m2.viewport.h - (Math.max(...ys) - Math.min(...ys)));
            expect(slack).toBeLessThan(17);
            expect(Math.min(...xs)).toBeGreaterThanOrEqual(-1e-6);
            expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-6);
        });

    /**
     * ⛓ seedling-map-unreachable — the map marks the rooms the LAST REPORT finds unreachable, and only while the set
     * is the one that REPORT ran over. MUTANTS: the provider's `unreachableOf` removed (nothing marked); the stale
     * rule dropped (the marks survive the undo); the marks painted before REPORT runs (the `none` assertion).
     */
    it('REPORT → the unreachable rooms are marked; any change clears them until REPORT runs again', () => {
        const h = seedlingHarness({ overviewMapOn: true });
        const c = $(h, 'editSetOverview');
        const red = (from) => c.calls.slice(from).filter((k) => k === 'strokeStyle=#ff5a5a').length;
        expect(h.ui.map()).toMatchObject({ unreachable: [], unreachableReport: 'none' });
        // ⛓ room 4's exit #1 is its only door to 5 (the linked chain), so 5 is cut off
        h.ui.applySet({ op: 'disconnect', room: 4, exitIndex: 1 });
        expect(h.ui.map()).toMatchObject({ unreachable: [], unreachableReport: 'none' });
        let at = c.calls.length;
        click(h, 'editSetReport');
        const m = h.ui.map();
        expect(m.unreachableReport).toBe('current');
        expect(m.unreachable).toEqual([5]);
        expect(m.unreachableMarks).toEqual([{ room: 5, partial: false, regions: ['level_5'], cell: m.cells[5] }]);
        expect(red(at)).toBeGreaterThan(0);
        at = c.calls.length;
        click(h, 'editSetUndo');
        expect(h.session.ops().length).toBe(0);
        expect(h.ui.map()).toMatchObject({ unreachable: [], unreachableReport: 'stale' });
        expect(red(at)).toBe(0);
        click(h, 'editSetReport');
        expect(h.ui.map()).toMatchObject({ unreachable: [], unreachableReport: 'current' });
    });
});


/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ lab-stale-handover — A DOOR HANDS OVER THE SET AS IT IS NOW
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓⛓ **REPORT → ONE EDIT → EVERY DOOR CARRIES THE CURRENT SET** (⚖ the maintainer 2026-11-20, "Fix stale hand-over").
 * Before this slice the three doors read `lastReport ?? runReport()` and nothing invalidated `lastReport`, so after
 * an edit each door handed over the rules (and the atlas) of the set as it was at the last REPORT.
 * ⛔ MUTANT: the doors read the never-invalidated `lastReport` again — every row in the first half reds, because the
 * door's document equals the PRE-edit report's and not a fresh one's.
 */
const LAB_EDITS = Object.freeze({
    maze: {
        harness: (o) => mazeHarness(o),
        before: (h) => connectAll(h, RING),
        /** ⛓ one exit of the closed ring gains a rule — the graph still closes, so every door stays open. */
        edit: (h) => h.ui.applySet({
            op: 'set-access-rule', room: 0, target: exitRuleKey('exit_1'),
            rule: { rule: 'Has', args: { item_name: 'key_red' } },
        }),
        primaryKind: 'region-library',
    },
    seedling: {
        harness: (o) => seedlingHarness(o),
        before: () => {},
        /** ⛓ room 0's exit gains a rule (the fixed script's own rule) — the graph still closes, every door stays open. */
        edit: (h) => h.ui.applySet({
            op: 'set-access-rule', room: 0, target: exitRuleKey('out_teleporter_128_128'),
            rule: { rule: 'Reachable', region: 'level_0' },
        }),
        primaryKind: 'level-set',
    },
});
const json = (d) => JSON.stringify(d);

describe('⛓⛓⛓ lab-stale-handover — after an edit, every door carries the CURRENT set (both labs)', () => {
    for (const lab of ['maze', 'seedling']) {
        const L = LAB_EDITS[lab];
        const setup = (extra = {}) => {
            const host = hostLink();
            const h = L.harness({ loadZip: async () => loadJSZipNode(), apworldEditor: host.link, ...extra });
            L.before(h);
            click(h, 'editSetReport');
            const old = h.ui.report();
            expect(old.download.rules.allowed).toBe(true);
            return { h, host, old };
        };
        /** ⛔ NOT VACUOUS: the edit really changes the compiled rules, so "equals a fresh REPORT" can tell. */
        it(`${lab}: the edit changes what a fresh REPORT compiles`, () => {
            const { h, old } = setup();
            expect(L.edit(h).ok).toBe(true);
            expect(json(h.ui.runReport().rules)).not.toBe(json(old.rules));
        });
        it(`${lab}: the rules.json download writes the edited set's rules, not the last REPORT's`, () => {
            const { h, old } = setup();
            const res = L.edit(h);
            expect(res.ok).toBe(true);
            click(h, 'editDownloadRules');
            const out = globalThis.__editorSetRulesOut;
            expect(json(out)).not.toBe(json(old.rules));
            expect(json(out)).toBe(json(h.ui.runReport().rules));
        });
        it(`${lab}: Open in APWorld Editor hands over the edited set's rules`, () => {
            const { h, host, old } = setup();
            expect(L.edit(h).ok).toBe(true);
            click(h, 'editOpenApworldEditor');
            expect(host.seen).toHaveLength(1);
            expect(json(host.seen[0])).not.toBe(json(old.rules));
            expect(json(host.seen[0])).toBe(json(h.ui.runReport().rules));
        });
        /**
         * ⛔⛔ THE HOLD — with NO change after REPORT every door hands over the REPORT's own documents, by identity,
         * and REPORT is not run again (the report object is the same one). MUTANT: invalidate on every render (or
         * on a non-set event) — `report()` becomes a new object and the identity reds.
         */
        it(`${lab}: with NO edit after REPORT, every door hands over the REPORT's own documents`, async () => {
            const { h, host, old } = setup();
            click(h, 'editDownloadRules');
            expect(globalThis.__editorSetRulesOut).toBe(old.rules);
            click(h, 'editOpenApworldEditor');
            expect(host.seen[0]).toBe(old.rules);
            await pressDownload(h, 'editDownloadBundle', '__editorSetBundlePresses', '__editorSetBundleKinds');
            const back = await readBundle(globalThis.__editorSetBundleOut, { jszip: loadJSZipNode() });
            expect(json(back.members.find((m) => m.kind === 'rules').doc)).toBe(json(old.rules));
            expect(h.ui.report()).toBe(old);
        });
        /**
         * ⛓⛓ THE REPORT PANEL SAYS IT IS OUT OF DATE. After an edit the rows stay (they are what the reader saw), the
         * note says they describe the EARLIER set, and the rules button is open with the sentence that a press runs
         * REPORT again; a door press re-runs it, and the panel is the fresh verdict again. MUTANT: drop the
         * `paintReportState()` call from `render()` — the note keeps the old verdict and the first expectation reds.
         */
        it(`${lab}: the REPORT panel says it is out of date after an edit, and is current again after a door`, () => {
            const { h, old } = setup();
            const verdict = textOf(h, 'editSetReportNote');
            const rows = rowsOf(h, 'editSetReportOut');
            expect(verdict).not.toBe(STALE_REPORT_NOTE);
            expect(L.edit(h).ok).toBe(true);
            expect(textOf(h, 'editSetReportNote')).toBe(STALE_REPORT_NOTE);
            expect(rowsOf(h, 'editSetReportOut')).toEqual(rows);
            expect($(h, 'editDownloadRules').disabled).toBe(false);
            expect($(h, 'editDownloadRules').title).toBe(STALE_DOOR_TITLE);
            expect($(h, 'editOpenApworldEditor').title).toBe(STALE_DOOR_TITLE);
            click(h, 'editDownloadRules');
            expect(h.ui.report()).not.toBe(old);
            expect(textOf(h, 'editSetReportNote')).toBe(verdict);
            expect($(h, 'editDownloadRules').title).not.toBe(STALE_DOOR_TITLE);
        });
        it(`${lab}: the bundle's rules and region-atlas members are the edited set's`, async () => {
            const { h, old } = setup();
            expect(L.edit(h).ok).toBe(true);
            await pressDownload(h, 'editDownloadBundle', '__editorSetBundlePresses', '__editorSetBundleKinds');
            const back = await readBundle(globalThis.__editorSetBundleOut, { jszip: loadJSZipNode() });
            const member = (k) => back.members.find((m) => m.kind === k)?.doc;
            const fresh = h.ui.runReport();
            expect(json(member('rules'))).not.toBe(json(old.rules));
            expect(json(member('rules'))).toBe(json(fresh.rules));
            expect(json(member('region-atlas'))).toBe(json(fresh.atlas));
        });
        /**
         * ⛓⛓ lab-apworld-door-map — **DOOR A CARRIES THE ATLAS THE RULES IT HANDS OVER NAME**, before and after an
         * edit post-REPORT: one atlas, its id = `rules.region_atlas['1'].atlas_id`, and it is the bundle door's member
         * for the same press state. MUTANT: `apworldEditor.open(rep.rules)` (no atlases) — `atlases` is undefined and
         * every expectation below reds.
         */
        it(`${lab}: Open in APWorld Editor carries the atlas the handed-over rules name, after an edit too`, () => {
            const { h, host, old } = setup();
            click(h, 'editOpenApworldEditor');
            expect(host.atlases[0]).toHaveLength(1);
            expect(host.atlases[0][0]).toBe(old.atlas);
            expect(host.atlases[0][0].atlas_id).toBe(host.seen[0].region_atlas['1'].atlas_id);
            expect(globalThis.__editorSetApworldAtlasIds).toEqual([old.atlas.atlas_id]);
            expect(L.edit(h).ok).toBe(true);
            click(h, 'editOpenApworldEditor');
            const fresh = h.ui.report();
            expect(fresh).not.toBe(old);
            expect(host.atlases[1]).toHaveLength(1);
            expect(host.atlases[1][0]).toBe(fresh.atlas);
            expect(host.atlases[1][0].atlas_id).toBe(host.seen[1].region_atlas['1'].atlas_id);
            expect(json(host.atlases[1][0])).toBe(json(h.ui.runReport().atlas));
        });
    }
});

describe('⛓⛓ lab-apworld-door-map — door A hands over `atlasAtDoor`\'s atlas, and a refusal there sends the rules anyway', () => {
    /** ⛓ A STAMPING page (the Seedling watch page's shape): the door's copy, under the id the rules name. */
    it('the atlas handed over is `atlasAtDoor`\'s answer for the report\'s atlas and rules', () => {
        const host = hostLink();
        const calls = [];
        const h = mazeHarness({
            apworldEditor: host.link,
            atlasAtDoor: (atlas, rules) => {
                calls.push({ atlas, rules });
                return { ...structuredClone(atlas), description: 'the door\'s copy' };
            },
        });
        connectAll(h, RING);
        const rep = h.ui.runReport();
        click(h, 'editOpenApworldEditor');
        expect(calls).toHaveLength(1);
        expect(calls[0].atlas).toBe(rep.atlas);
        expect(calls[0].rules).toBe(host.seen[0]);
        expect(host.atlases[0].map((a) => a.description)).toEqual(['the door\'s copy']);
        expect(textOf(h, 'editSetNote')).toMatch(new RegExp(`with its region atlas ${rep.atlas.atlas_id}$`));
    });
    it('…and when `atlasAtDoor` throws, the RULES still go over, with no atlas, and the note names why', () => {
        const host = hostLink();
        const h = mazeHarness({
            apworldEditor: host.link,
            atlasAtDoor: () => { throw new Error('no compile on this page made that atlas'); },
        });
        connectAll(h, RING);
        const rep = h.ui.runReport();
        click(h, 'editOpenApworldEditor');
        expect(host.seen).toEqual([rep.rules]);
        expect(host.atlases).toEqual([[]]);
        expect(globalThis.__editorSetApworldAtlasIds).toEqual([]);
        expect(textOf(h, 'editSetNote')).toMatch(/no region atlas \(no compile on this page made that atlas\)$/);
    });
});


describe('⛓⛓ lab-apworld-door-play — door A carries the level set the handed rules name, after an edit too', () => {
    const refOf = (rules) => rules.region_atlas['1'].level_set;
    /**
     * ⛓⛓ THE SET'S COMPUTED HASH IS THE HANDED RULES' `content_hash`, before and after an edit post-REPORT, and it is
     * the bundle's `level-set` member for the same press state. MUTANT: `apworldEditor.open(rep.rules, atlases)` (no
     * sets) — `levelSets` is undefined and every expectation below reds.
     */
    it('seedling (watch-page compile): one set, its hash = the rules\' content_hash, its id = the rules\' set_id', async () => {
        const host = hostLink();
        const h = seedlingHarness({ apworldEditor: host.link, labIdentity: true, loadZip: async () => loadJSZipNode() });
        click(h, 'editSetReport');
        const old = h.ui.report();
        click(h, 'editOpenApworldEditor');
        expect(host.levelSets[0]).toHaveLength(1);
        const [set0] = host.levelSets[0];
        expect(set0.set_id).toBe(refOf(host.seen[0]).set_id);
        expect(levelSetContentHash(set0)).toBe(refOf(host.seen[0]).content_hash);
        expect(globalThis.__editorSetApworldLevelSetIds).toEqual([set0.set_id]);
        expect(textOf(h, 'editSetNote')).toMatch(new RegExp(`with its level set ${set0.set_id}$`));
        expect(host.seen[0]).toBe(old.rules);
        await pressDownload(h, 'editDownloadBundle', '__editorSetBundlePresses', '__editorSetBundleKinds');
        const back = await readBundle(globalThis.__editorSetBundleOut, { jszip: loadJSZipNode() });
        expect(json(back.members.find((m) => m.kind === 'level-set').doc)).toBe(json(set0));

        // ⛓ an edit to the SET'S BODY after REPORT (a room opened, edited and CLOSED into the set — one `replace-room`)
        h.openRoom(1);
        h.ui.render();
        click(h, 'editRoomClose');
        click(h, 'editOpenApworldEditor');
        expect(h.ui.report()).not.toBe(old);
        const [set1] = host.levelSets[1];
        const ref1 = refOf(host.seen[1]);
        expect(ref1.content_hash).not.toBe(refOf(host.seen[0]).content_hash);
        expect(set1.set_id).toBe(ref1.set_id);
        expect(levelSetContentHash(set1)).toBe(ref1.content_hash);
        expect(json(host.seen[1])).toBe(json(h.ui.runReport().rules));
    });
    /** ⛔ Rules that name no set (the plain compile; the maze lab) send `[]`, and the note says nothing new. */
    it('rules that name no level set: `[]`, exactly as before (seedling plain compile, maze)', () => {
        for (const make of [(o) => seedlingHarness(o), (o) => mazeHarness(o)]) {
            const host = hostLink();
            const h = make({ apworldEditor: host.link });
            if (make.toString().includes('maze')) connectAll(h, RING);
            const rep = h.ui.runReport();
            click(h, 'editOpenApworldEditor');
            expect(Object.values(host.seen[0].region_atlas ?? {}).some((r) => r.level_set)).toBe(false);
            expect(host.levelSets).toEqual([[]]);
            expect(globalThis.__editorSetApworldLevelSetIds).toEqual([]);
            expect(textOf(h, 'editSetNote')).not.toMatch(/level set/);
            expect(rep.download.rules.allowed).toBe(true);
        }
    });
});

/**
 * ⛓⛓ lab-maze-small-fixes (⚖ the maintainer 2026-12-17, 618b202f) — A REFUSED CLOSE IS SAID, AND NOTHING ELSE HAPPENS. It
 * threw out of the click handler, so neither page showed anything. ⛔ MUTANT: the catch gone — the click throws: red. ⛔
 * MUTANT: the handler goes on after the catch (no `return`) — the room is discarded and `close` is notified: red.
 */
describe('⛓⛓ lab-maze-small-fixes — a refused CLOSE is said on the page, in both labs', () => {
    let logged;
    beforeEach(() => { logged = vi.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => { logged.mockRestore(); });

    const pressRefused = (h, seen) => {
        const was = json(h.session.record());
        const ops = h.session.ops().length;
        const room = h.openNow();
        seen.length = 0;
        const said = h.said.length;
        click(h, 'editRoomClose');
        expect(h.openNow()).toBe(room); // open, with the same session, edits and undo
        expect(h.discards).toEqual([]); // ⛔ and a panel that waits for it is told nothing
        expect([json(h.session.record()), h.session.ops().length]).toEqual([was, ops]);
        expect(seen).toEqual([]); // the one seam a page files, reports or tells its host through
        expect($(h, 'editRoomClose').disabled).toBe(false);
        expect(logged.mock.calls).toHaveLength(1);
        expect(logged.mock.calls[0][1]).toBeInstanceOf(Error);
        expect(h.said.length).toBe(said + 1);
        return h.said.at(-1);
    };

    /** ⛓ F8 lab-maze-rule-locks. ⛔ MUTANT: the reason not asked for → the room closes: red. */
    it('a page that gives a reason to wait: CLOSE says it and does nothing else; without one CLOSE is as it was', () => {
        for (const make of [mazeHarness, seedlingHarness]) {
            const h = make();
            h.openRoom(1);
            h.ui.render();
            const open = h.openNow();
            const ops = h.session.ops().length;
            expect(open.closeRefusal).toBeUndefined(); // what both labs' older rows close with
            open.closeRefusal = () => 'The form is not saved yet.';
            click(h, 'editRoomClose');
            expect(h.said.at(-1)).toMatchObject({ text: 'The form is not saved yet.', bad: true });
            expect([h.openNow() !== null, h.session.ops().length]).toEqual([true, ops]);
            // ⛓ with nothing left to wait for, CLOSE goes the way it goes without the question (the maze stub's own close is refused)
            const press = (answer) => { const n = h.session.ops().length; open.closeRefusal = answer; click(h, 'editRoomClose'); return [h.said.at(-1)?.text ?? null, h.openNow() === open, h.session.ops().length - n]; };
            const plain = make();
            plain.openRoom(1);
            plain.ui.render();
            const n = plain.session.ops().length;
            const same = plain.openNow();
            click(plain, 'editRoomClose');
            expect(press(() => null)).toEqual([plain.said.at(-1)?.text ?? null, plain.openNow() === same, plain.session.ops().length - n]);
        }
    });

    it('the maze lab: a deleted exit that is still linked; DISCONNECT the selected exit, and CLOSE works', () => {
        const seen = [];
        const h = mazeHarness({ onSetChange: (c) => seen.push(c.why) });
        connectAll(h, RING);
        const world = deserializeMazeWorld(structuredClone(h.session.record().library.entries[0].payload));
        world.exits = new Map([...world.exits].filter(([id]) => id !== 'exit_1'));
        h.openRoom(0, 1, world);
        h.ui.selectRoom(0);
        h.ui.render();
        expect(pressRefused(h, seen)).toEqual({
            bad: true,
            now: true, // painted at once: the maze page's `say` otherwise waits for a render that never comes
            text: 'Room 0 ("mz_cross") was not closed, and your edits are still open. Exit exit_1 was deleted but is still linked to '
                + 'another room. Undo the deletion (Ctrl+Z), or pick exit_1 in room 0\'s exit list and press "DISCONNECT the selected '
                + 'exit". Then close the room.',
        });
        // the way out the sentence names, with the room still open
        setValue(h, 'editSetExitList', 'exit_1');
        click(h, 'editSetDisconnect');
        expect(h.openNow()?.room).toBe(0);
        seen.length = 0;
        click(h, 'editRoomClose');
        expect(h.openNow()).toBeNull();
        expect(seen).toEqual(['close']);
        expect(h.session.record().library.entries[0].payload.exits.map((e) => e.exit_id)).not.toContain('exit_1');
    });

    it('the Seedling lab: a rope with no second end, in the words its close already has', () => {
        const seen = [];
        const h = seedlingHarness({ onSetChange: (c) => seen.push(c.why) });
        const base = h.session.record().set.rooms[0].source.record;
        h.openRoom(0, { ...base, entities: [...base.entities, { type: 'rope', x: 32, y: 32, attrs: {}, nodes: [] }] });
        h.ui.render();
        expect(pressRefused(h, seen)).toEqual({
            bad: true,
            now: true, // painted at once: the maze page's `say` otherwise waits for a render that never comes
            text: 'seedlingSetAdapter: room 0 — ⛔ not saved: <rope> at (32,32) has no <node>: the game\'s level loader dies on it '
                + '(`Game.as:2427` reads `pt.x` of a point it never set). Give it an end with NODE.',
        });
    });
});

describe('leave-lab-without-close — how a room session ended, which a waiting panel goes by, in both labs', () => {
    const LABS = { maze: (o) => mazeHarness(o), Seedling: (o) => seedlingHarness(o) };
    it.each(Object.entries(LABS))('the %s lab: only the CLOSE button says `closed`; a change of the list ends nothing', (lab, harness) => {
        const h = harness();
        // the maze lab's CLOSE needs a live world
        if (lab === 'maze') h.openRoom(1, 1, deserializeMazeWorld(structuredClone(h.session.record().library.entries[1].payload)));
        else h.openRoom(1);
        h.ui.render();
        click(h, 'editRoomClose');
        expect(h.discards).toEqual([true]);
        h.openRoom(2);
        h.ui.render();
        // ⛓ a renumbering ends nothing, with edits or without
        click(h, 'editSetRowUp_2');
        h.openNow().ops = 0;
        click(h, 'editSetRowUp_2');
        expect(h.discards).toEqual([true]);
        expect(h.reopened).toEqual([]);
    });
});

/**
 * ⚖ the maintainer 2026-12-21 (ccd35b64, 665b5ed0) — A ROOM THAT IS OPEN WITH EDITS, AND A SET THAT CHANGES AROUND IT, through the
 * mount's own buttons. ⛔ MUTANTS: CLOSE without the `gone` branch (the edits land in another room); CLOSE without `closing()`
 * (the door goes into the set); the download without the `gone` branch (it says CLOSE).
 */
describe('a room open with edits while the set changes', () => {
    const WALL = { op: 'paint', tx: 5, ty: 5, column: 3 };
    const records = (h) => h.session.record().set.rooms.map((r) => json(r.source.record));
    const names = (h) => h.session.record().set.rooms.map((r) => r.name);
    const mounted = () => {
        const seen = [];
        const h = seedlingHarness({ onSetChange: (c) => seen.push(c.why), loadZip: loadJSZipNode });
        return { h, seen };
    };

    it('moved: the ROOM line has its number now, and CLOSE writes into that room only', () => {
        const { h } = mounted();
        const room = h.openReal(4);
        room.apply(WALL);
        h.ui.render();
        click(h, 'editSetRowUp_4');
        expect(textOf(h, 'editSetIdentity')).toContain('ROOM 3 open with 1 edit(s)');
        const before = records(h);
        const named = names(h);
        click(h, 'editRoomClose');
        expect(h.said.at(-1).text).toMatch(/the room session on room 3 was CLOSED into the SET/);
        const after = records(h);
        expect(after.map((r, i) => r !== before[i])).toEqual([false, false, false, true, false, false]);
        expect(names(h)).toEqual(named);
        expect(named[3]).toMatch(/^Procgen4/);
    });

    it('removed: it is named, the downloads say how to keep the edits, and CLOSE writes nothing', () => {
        const { h, seen } = mounted();
        click(h, 'editSetAddRoom');
        const room = h.openReal(6);
        room.apply(WALL);
        h.ui.render();
        click(h, 'editSetRowRemove_6');
        expect(textOf(h, 'editSetIdentity')).toContain('ROOM "room 6" (no longer in this set) open with 1 edit(s)');
        const how = '"room 6" is no longer in this set, but it is still open with 1 edit(s). To keep them, undo set changes until it is back. CLOSE drops them.';
        click(h, 'editDownloadSet');
        expect(textOf(h, 'editSetNote')).toBe(`⛔ NOT DOWNLOADED — ${how}`);
        click(h, 'editDownloadBundle');
        expect(textOf(h, 'editSetNote')).toBe(`⛔ NOT BUNDLED — ${how}`);
        expect(h.downloads).toEqual([]);
        const was = json(h.session.record());
        seen.length = 0;
        click(h, 'editRoomClose');
        expect(h.said.at(-1)).toMatchObject({ bad: true, text: '"room 6" is no longer in this set, so its edits were not saved.' });
        expect(json(h.session.record())).toBe(was);
        expect(h.discards).toEqual([false]);
        expect(seen).toEqual(['room']);
    });

    /** ⚖ the maintainer 2026-12-21 (f3df9821 item 4): the same line in a WORLD, with a world's own bindings. ⛔ MUTANT: the number for a gone room. */
    it('a world\'s room, removed: the ROOM line names it, as gone from this world', () => {
        const w = seedlingWorld();
        const { offset } = w.spans().find((s) => s.part.id === 'mz');
        const doc = new FakeDocument();
        const room = { ops: () => [WALL], undoneOps: () => [], record: () => null, baseRecord: () => null, rebase: () => ({ ok: true }) };
        const open = { room, follow: followRoom({ held: w, index: offset + 1, room, read: () => null }) };
        const ui = mountSetEditor({
            lifetime: createLifetime('setEditorView.test.world'), session: w.session, adapter: w.adapter, deps: {}, compileRegionAtlas, validateRegionAtlas,
            atlasSchema: ATLAS_SCHEMA, ...worldSetBindings({ parts: w.parts, deps: {}, parseOel: parseOelLevel, drawMazeStill: () => null, gameName: 'World' }),
            say: () => {}, roomSession: () => realNow(open), openRoomAt: () => false, discardRoom: () => {}, download: () => {}, doc,
        });
        ui.render();
        const line = () => doc.getElementById('editSetIdentity').textContent;
        expect(line()).toContain(`ROOM ${offset + 1} open with 1 edit(s)`);
        click({ doc }, `editSetRowRemove_${offset + 1}`);
        expect(line()).toContain('ROOM "Hub" (no longer in this world) open with 1 edit(s)');
    });

    it('removed, then UNDO: it is back with its edits, and CLOSE saves them', () => {
        const { h } = mounted();
        click(h, 'editSetAddRoom');
        const room = h.openReal(6);
        room.apply(WALL);
        h.ui.render();
        click(h, 'editSetRowRemove_6');
        click(h, 'editSetUndo');
        expect(textOf(h, 'editSetIdentity')).toContain('ROOM 6 open with 1 edit(s)');
        click(h, 'editRoomClose');
        expect(h.session.ops().map((o) => o.op)).toEqual(['add-room', 'replace-room']);
    });

    /**
     * ⚖ the maintainer 2026-12-21 (909ccc05). ⛔ MUTANTS: `followRoomNote` not called → the old number stays; its test for the line shown
     * dropped → another note is overwritten; its test for the session dropped → a note about a room that was closed changes.
     */
    it.each([['editDownloadSet', 'NOT DOWNLOADED'], ['editDownloadBundle', 'NOT BUNDLED']])('%s refused: the line follows the room\'s number', (button, head) => {
        const { h } = mounted();
        const room = h.openReal(3);
        room.apply(WALL);
        h.ui.render();
        click(h, button);
        const first = textOf(h, 'editSetNote');
        expect(first).toMatch(new RegExp(`^⛔ ${head} — room 3 is open with 1 unwritten edit\\(s\\)\\.`));
        const at = (n) => expect(textOf(h, 'editSetNote')).toBe(first.replace('room 3', `room ${n}`));
        for (const [press, now] of [
            ['editSetAddRoom', 3], ['editSetRowUp_3', 2], ['editSetRowDown_2', 3],
            // the new room, which no door leads to, goes in front of the open one and is removed there
            ['editSetRowUp_6', 3], ['editSetRowUp_5', 3], ['editSetRowUp_4', 4], ['editSetRowRemove_3', 3], ['editSetUndo', 4], ['editSetUndo', 3],
        ]) {
            click(h, press);
            at(now);
        }
    });

    it('a note that is not about the open room, and one about a room that was closed, stay as they are', () => {
        const { h } = mounted();
        h.openReal(3).apply(WALL);
        h.ui.render();
        click(h, 'editDownloadSet');
        const note = h.doc.getElementById('editSetNote');
        note.textContent = 'room 3 is open with something else';
        click(h, 'editSetRowUp_3');
        expect(note.textContent).toBe('room 3 is open with something else');
        click(h, 'editDownloadSet');
        const said = note.textContent;
        expect(said).toMatch(/room 2 is open with/);
        h.dropRoom();
        h.openReal(2).apply(WALL);
        click(h, 'editSetRowUp_2');
        expect(note.textContent).toBe(said);
    });

    it('its ADD undone: it can not come back, and the line says so', () => {
        const { h } = mounted();
        click(h, 'editSetAddRoom');
        const room = h.openReal(6);
        room.apply(WALL);
        h.ui.render();
        click(h, 'editSetUndo');
        click(h, 'editDownloadSet');
        expect(textOf(h, 'editSetNote')).toBe('⛔ NOT DOWNLOADED — "room 6" is no longer in this set, but it is still open with 1 edit(s). '
            + 'They can\'t be saved in this set any more. CLOSE drops them.');
    });

    /** ⚖ the maintainer 2026-12-21 (ccd35b64 item 8). ⛔ MUTANT: `clashes` not said. */
    it('a door of it was connected in the set, and the person deleted it: the room\'s counts, and it is said', () => {
        const { h } = mounted();
        const exits = (room) => indexOfRoom(h.session.record().set.rooms[room]).exits;
        const [mine] = exits(1);
        const other = [2, 3, 4, 5].find((n) => n !== mine.to && exits(n).length > 0);
        const room = h.openReal(1);
        expect(room.apply({ op: 'remove', tx: mine.x / 16, ty: mine.y / 16 })).toMatchObject({ ok: true, applied: true });
        const count = exits(1).length;
        expect(h.session.apply({ op: 'connect', from: [1, 0], to: [other, 0] }).ok).toBe(true);
        h.ui.render();
        const all = names(h);
        click(h, 'editRoomClose');
        expect(h.said.at(-1).text).toBe(`"${all[1]}" was saved with your own change to its door at (${mine.x / 16},${mine.y / 16}). `
            + `The door in "${all[other]}" still leads to "${all[1]}".`);
        expect(exits(1)).toHaveLength(count - 1);
    });

    /** ⛔ MUTANT: the sentence said before the render: the exit list's own line about the picked door stands over it. */
    it('…also when that door is the one picked in the exit list', () => {
        const { h } = mounted();
        const exits = (room) => indexOfRoom(h.session.record().set.rooms[room]).exits;
        const mine = exits(0).at(-1);
        const other = [1, 2, 3, 4, 5].find((n) => n !== mine.to && exits(n).length > 0);
        const room = h.openReal(0);
        expect(room.apply({ op: 'remove', tx: mine.x / 16, ty: mine.y / 16 })).toMatchObject({ ok: true, applied: true });
        expect(h.session.apply({ op: 'connect', from: [0, exits(0).length - 1], to: [other, 0] }).ok).toBe(true);
        h.ui.render();
        h.doc.getElementById('editSetExitList').value = String(exits(0).length - 1);
        const all = names(h);
        click(h, 'editRoomClose');
        expect(h.said.map(({ text }) => text).filter((t) => t.startsWith('the exit '))).toHaveLength(1);
        expect(h.said.at(-1).text).toBe(`"${all[0]}" was saved with your own change to its door at (${mine.x / 16},${mine.y / 16}). `
            + `The door in "${all[other]}" still leads to "${all[0]}".`);
    });

    it('its new doors lead to rooms that are removed: each is left out and said, and the rest is saved', () => {
        const { h } = mounted();
        click(h, 'editSetAddRoom');
        click(h, 'editSetAddRoom');
        const room = h.openReal(1);
        const attrs = (to) => ({ to: String(to), playerx: '32', playery: '32', sign: '0' });
        for (const [tx, to] of [[2, 6], [3, 7]]) {
            const res = room.apply({ op: 'place', tx, ty: 4, type: 'teleporter', attrs: attrs(to) });
            expect(res, res.description).toMatchObject({ ok: true, applied: true });
        }
        h.ui.render();
        click(h, 'editSetRowRemove_7');
        click(h, 'editSetRowRemove_6');
        const [, name] = names(h);
        click(h, 'editRoomClose');
        expect(h.said.at(-1).text).toBe(`"${name}" was saved without its door at (2,4), because "room 6" is no longer in this set. `
            + `"${name}" was saved without its door at (3,4), because "room 7" is no longer in this set.`);
        const doors = h.session.record().set.rooms[1].source.record.entities.filter((e) => e.type === 'teleporter');
        expect(doors.every((e) => Number(e.attrs.to) < 6)).toBe(true);
        expect(h.openNow()).toBeNull();
    });
});
