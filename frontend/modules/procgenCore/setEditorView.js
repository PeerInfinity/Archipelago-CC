/**
 * procgenCore/setEditorView — **THE SET EDITOR'S DOM, FOR ANY SET SUBSTRATE.**
 *
 * EDITOR v3 arc, slice E2b (the EDITOR v3 plan §27, §28).
 * D2 built this mount inside `seedlingDemo/watchSetEditor.js`; E2a moved the
 * substrate-free CALCULATIONS out into `setEditorCore.js` and measured what was
 * left. The measurement is why this file exists: of the mount's 1,051 lines,
 * about **26 call sites in five spots** knew they were on Seedling — the record
 * shape, the OEL entity list, the two rule-key spellings, the room-session
 * close and the three-blob download. Everything else already read the ADAPTER.
 *
 * ⇒ the mount MOVED (not copied) and each of those sites became a NAMED
 * PARAMETER. `watchSetEditor.js` keeps `mountWatchSetEditor` as the BINDING
 * that hands Seedling's in; `mazeRoom/` will hand the maze's in when
 * `lab.html` grows its SET arm (E2c). ⛔ Writing this a second time on the lab
 * page would have been a 1,000-line copy that drifts from the day it lands —
 * §7/§16.2's one-toolkit law, and the reason E2a's move happened at all.
 *
 * ── ⛓ WHAT A SUBSTRATE HANDS IN, AND WHY EACH ONE IS NOT DERIVABLE ────
 *
 *  · **`adapterFns`** — `readSetCell`, `exitsOfRoom`, `whatLinksHere`,
 *    `bounds`, `validateForDownload`, `deriveAtlasOf`, `rulesJsonOf`,
 *    `closeRoomSession`, `download`. D1's vocabulary plus the two PAGE seams
 *    (a room session closing into the set; one press → N documents).
 *  · **`document`** = `{kind, noun, validator, idOf, docOf}` — what §1 of the
 *    REPORT calls the thing it validated, and which half of the record that
 *    thing IS (`record.set` for Seedling, `record.library` for the maze).
 *  · **`ruleKeys`** = `{exit, location}`, the overlay's own key BUILDERS, so no
 *    `exit:` prefix is ever typed here (E2a's lesson: a literal is green over
 *    Seedling for ever and reports ZERO inert rules for everyone else).
 *  · **`forms`** = `{manifestRows(), roomRows()}` — `SET_FIELDS`/`NAMED_ROOMS`/
 *    `MUSIC_*` on one substrate, `LIBRARY_FIELDS`/`ROOM_FIELDS` on the other.
 *  · **`exits`** = `{valueOf, labelOf, addressOf, targetOptions, disconnectOp}`
 *    — a Seedling exit is addressed by ORDINAL and a maze exit by `exit_id`, so
 *    the `<option>`'s VALUE is built and read back by the same binding.
 *  · **`locations`** = `{options, emptyWhy, targetOf}` — `mark-location` names
 *    an OEL entity at exact pixels on one substrate and an `items[]` ORDINAL on
 *    the other.
 *  · **`drawRoomStill(canvas, cell, index)`** and **`stillKey(cell)`** — ⚖ the
 *    ONE-RENDERER law: the page draws its own substrate and this file blits
 *    what it is handed. The KEY is the substrate's too, because what makes a
 *    room's still stale is what the substrate copies on write.
 *  · **`linkBound(record)`**, **`isRefusal`**, **`rulesSchema`**,
 *    **`addRoomOp(at)`**.
 *
 * ── ⚖ THE LAWS THIS FILE KEEPS ───────────────────────────────────────
 *
 *  · **ONE RENDERER** (above), and **THE PAGE INJECTS** `compileRegionAtlas` /
 *    `validateRegionAtlas`, exactly as the adapters refuse to name a pipeline
 *    dependency of their own.
 *  · **EVERY REFUSAL IS PRINTED VERBATIM.** An adapter sentence names the room,
 *    the ordinal and the list; a paraphrase is where the evidence channel stops
 *    being evidence.
 *  · **`edit*` IDS, ON THE INJECTED `doc`** (§13.4) — `watch.html` carries them
 *    today and `lab.html` will carry the SAME ones (E2c), which is why there is
 *    no id map here to go stale.
 *  · ⛔ **`bindingContract.test.js` IS THE GATE**: nothing under `seedlingDemo/`,
 *    `mazeRoom/` or `flashPanel/` may be imported from this directory.
 */

import {
    OVERVIEW, exitArrowShapes, moveOrder, openRoomAfterChange, overviewLayout, reportOver, roomBookOf,
    roomRowsOf as coreRoomRowsOf, ruleTargetsOver,
} from './setEditorCore.js';
import { goneRoomLabel, goneWithEditsText, ownDoorText, roomGoneText, savedWithoutText } from './setRoomTexts.js';
import { ruleSchemaErrors } from './jsonSchemaCheck.js';
import { UNDO_COMMAND_ID, mountEditorView } from './editorView.js';
import { createLifetime } from './pageLifetime.js';
import {
    DRAG_THRESHOLD_PX, centreOnRect, engagedView, fitFrame, homeView, panScreen, rectToScreen, resizeView, toScreen,
    toWorld, transformOf, zoomAt, zoomAtCentre,
} from './setMapCamera.js';
import { stringifyLabRulesJson } from './labRulesText.js';
import {
    BUNDLE_KINDS, DEFAULT_RULES_JSON_INDENT, writeBundle,
} from '../presets/documentBundle.js';
import { labLevelSetVerdicts, levelSetRefsNamedBy } from './labProtocol.js';
import { levelSetContentHash } from './levelSetReference.js';

export class SetEditorViewError extends Error {
    constructor(message) {
        super(message);
        this.name = 'SetEditorViewError';
    }
}

const fail = (message) => { throw new SetEditorViewError(message); };

/** E3: one zoom step of the map (keys `+`/`-`, the buttons, Ctrl+wheel). */
const MAP_ZOOM_STEP = 1.25;
/**
 * ⛓ (lab-stale-handover) what the REPORT note and a door's title say once the set changed after REPORT — exported so a
 * check can read the sentence instead of copying it.
 */
export const STALE_REPORT_NOTE = '⚠ the set changed since this REPORT — the rows above describe the EARLIER set. '
    + 'A door (rules.json, the bundle, Open in APWorld Editor) runs REPORT again on the current set first; '
    + 'or press REPORT.';
export const STALE_DOOR_TITLE = 'the set changed since the last REPORT — pressing this runs REPORT again on the '
    + 'current set first';

/**
 * ⛓ `reportOver`'s own discipline (`setEditorCore.js:54`): a reader that was
 * not handed in refuses BY NAME rather than becoming `undefined is not a
 * function` three renders later.
 */
const need = (fn, what) => {
    if (typeof fn !== 'function') {
        fail(`setEditorView: this mount needs \`${what}\` injected — the DOM half may not `
            + 'import a substrate binding (`bindingContract.test.js` is the gate), so every '
            + 'reader of a set document is handed in by the adapter that owns it.');
    }
    return fn;
};

/** ⛓ THE ADAPTER SURFACE THIS MOUNT PRESSES, IN ONE PLACE — D1's vocabulary
 *  plus the two page seams (`closeRoomSession`, `download`). ⛓ `closeRefusalText(error, setSession, roomSession, room)`
 *  is OPTIONAL: the words for a refused close; without it the page shows the error's own message. */
export const ADAPTER_FNS = Object.freeze([
    'readSetCell', 'exitsOfRoom', 'whatLinksHere', 'bounds', 'validateForDownload',
    'deriveAtlasOf', 'rulesJsonOf', 'closeRoomSession', 'download',
]);

/**
 * ⛓⛓⛓ **EVERY REASON THIS MOUNT NOTIFIES ITS PAGE, IN ONE FROZEN LIST**
 * (EDITOR v3 E3a, §31.1 #1). ⛔ It is EXPORTED because it is a CONTRACT and not
 * a detail: a page that switches on `why` has to be able to ask what the
 * vocabulary is, and a roster that lived only in the call sites would grow a
 * sixth value nobody's handler had heard of.
 *
 * ⛓⛓ **TWO OF THE SIX ARE NOT IN THE PLAN'S FOUR** (§31.1 lists
 * `op · report · close · select`), and both were found by applying the rule
 * rather than by reading it:
 *
 * ⛓ `download` — the SET download press ALREADY called `onSetChange` before
 * this slice while the rules and bundle presses, which write the same class of
 * readout global and the same note, did not. Three presses in one family with
 * two behaviours is the very asymmetry item 1 exists to end.
 *
 * ⛓ `room` — the rooms table's OPEN button runs `selectRoom` · the PAGE's
 * `openRoomAt` · this mount's `render()`, IN THAT ORDER. The page's own render
 * therefore happens BEFORE the mount's, so a readout written from it says
 * *"no room open"* while `#editSetIdentity` beside it already says
 * *"ROOM n open with k edit(s)"* — the same stale-readout shape one control
 * over, and the CLOSE half was the only one that had a notification.
 */
/**
 * ⛓⛓ **AND A SEVENTH, H4c: `handoff`.** *"Open in APWorld Editor"* writes the
 * same readout globals and the same note the `rules.json` download beside it
 * writes, so by the rule two paragraphs up it notifies — but it is NOT a
 * download, and reusing that word would tell a page's handler a file was
 * written when none was. The roster is EXPORTED precisely so a value can be
 * added where the call site is.
 */
export const SET_CHANGE_WHY = Object.freeze([
    'op', 'report', 'close', 'select', 'room', 'download', 'handoff',
]);

const el = (doc, tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    // ⛔ `textContent`, never `innerHTML` — every sentence here is an adapter's
    // own, about data a person pasted in.
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * ⛓⛓⛓ **MOUNT THE SET EDITOR.** One call per LOADED DOCUMENT: the page destroys
 * and remounts when a different one arrives, exactly as `runEditor` does for a
 * room, so nothing here has to unpick a previous set's state.
 *
 * @param {object} o
 * @param {object} o.lifetime  the arm's — every listener rides it
 * @param {object} o.session   the SET session
 * @param {object} o.adapter   the SET adapter
 * @param {object} o.deps      passed OPAQUELY to `deriveAtlasOf` and `reportOver`
 * @param {object} o.adapterFns   `ADAPTER_FNS`, each `need()`-checked by name
 * @param {object} o.document  `{kind, noun, validator, idOf, docOf}`
 * @param {object} o.ruleKeys  `{exit, location}` — the overlay's key BUILDERS
 * @param {object} o.forms     `{manifestRows(), roomRows()}`
 * @param {object} o.exits     `{valueOf, labelOf, addressOf, targetOptions, disconnectOp}`
 * @param {object} o.locations `{options(cell), emptyWhy, targetOf(value)}`
 * @param {Function} o.linkBound  `(record) => {ok, why}` — or `ok` for ever, said
 * @param {Function} o.isRefusal  the substrate's own refusal classes
 * @param {object}  [o.rulesSchema] parsed `rules.schema.json`
 * @param {Function} o.compileRegionAtlas  injected — `procgenPipeline/`
 * @param {Function} o.validateRegionAtlas injected — `procgenPipeline/`
 * @param {object}  [o.atlasSchema]  the fetched `region-atlas.schema.json`
 * @param {Function} [o.drawRoomStill] `(canvas, cell, index) => why|null` — the
 *   PAGE's own renderer. Absent, the overview draws labelled boxes and says so.
 * @param {Function} o.stillKey    `(cell) => any` — the stills cache's key
 * @param {Function} o.sourceKind  `(cell) => string|null` — WHERE the room's
 *   contents live, in the substrate's own vocabulary. The strip's `⛔embed`
 *   badge is the one reader: it draws iff this answers `'embed'`
 * @param {Function} [o.cellSubstrate] `(cell) => string|null` — WHICH SUBSTRATE
 *   plays this room (EDITOR INTEGRATION W4). `null` draws no badge, which is
 *   the single-substrate answer; a WORLD reads it off `readCell().substrate`
 * @param {Function} [o.identityOf] `(record) => string` — one clause the
 *   substrate adds to the identity line, where a single-document set names its
 *   overlay and a WORLD has none to name
 * @param {Function} [o.reportRows] `(record, report) => rows[]` — rows only the
 *   substrate can answer, APPENDED to `reportOver`'s. A WORLD's two per-part
 *   rows are the reason it exists; ⛔ they never move `download.rules.allowed`,
 *   which stays `reportOver`'s alone
 * @param {Function} [o.addRoomOp] `(at) => op` — what an ADD ROOM press applies
 * @param {Function} o.say         the status line
 * @param {Function} o.roomSession `() => {room, ops, session, gone, name, canReturn, closing}|null`: the last four are
 *   `setRoomFollow.followRoom`'s, and a page whose rooms never move may leave them out
 * @param {Function} o.openRoomAt  `(index) => boolean`
 * @param {Function} o.discardRoom `({closed}) => void`, `closed: true` only from the CLOSE button, after its fold worked:
 *   a panel that opened the room saves on that and on nothing else (`labOpening.js`)
 * @param {Function} o.download    `(name, text, type) => void`
 * @param {Function} [o.onSetChange] `({why}) => void` — the page re-renders its
 *   own readouts. ⛔ **ONE ORDERING RULE, AND IT IS THE CONTRACT** (EDITOR v3
 *   E3a): this mount's OWN `render()` has already run when it is called, on
 *   every path, so a page may publish what it derives from the MOUNT and not
 *   only what it derives from the SESSION. `why` is one of `SET_CHANGE_WHY`
 * @param {Function} [o.loadZip]   `() => Promise<JSZip>`
 * @param {Function} [o.atlasAtDoor] `(atlas, rules) => atlas` — the `region-atlas` member
 *   a BUNDLE carries, given the report's atlas and the report's rules. A substrate whose
 *   compile stamps a COPY of the atlas (the Seedling watch page:
 *   `seedlingDemo/watchSetIdentity.js`) returns that stamped copy here, so the member's
 *   `atlas_id` is the one `rules.region_atlas[p]` names and the host atlas cache files it
 *   under that id. The report's own atlas stays unstamped. A throw is printed as the
 *   bundle's refusal. The default is the identity, so a mount that never heard of it
 *   bundles exactly what it bundled before
 * @param {object} [o.apworldEditor] the REVERSE LINK (APWorld editor hub, H4c)
 *   — `{available: () => boolean, open: (rules, atlases, levelSets) => boolean}`. ⛓ lab-apworld-door-map: `atlases`
 *   is `[atlasAtDoor(rep.atlas, rep.rules)]` (the SAME member the bundle door writes, so its id is the one
 *   the rules name) or `[]` when the report has no atlas or `atlasAtDoor` refuses; the rules go either way.
 *   ⛓ lab-apworld-door-play: `levelSets` is the `level-set` member(s) of the SAME `adapterFns.download(session)` the
 *   bundle writes, kept only when its computed content hash and `set_id` are the ones the handed rules name
 *   (`labLevelSetVerdicts`, the host's own rule); `[]` when the rules name none, and asked for only then. ⛔ `null` (the
 *   default) is the STANDALONE answer and the button stays HIDDEN, not
 *   disabled: a page with no host has no app to open the hub in, and a disabled
 *   control would advertise a door that does not exist here. ⚠ `available()` is
 *   asked on every render rather than once at mount, because a lab page
 *   installs its bridge ASYNCHRONOUSLY and after its first draw — a value read
 *   at mount would say "standalone" for every hosted session
 * @param {object}  [o.doc]        the DOM the `edit*` ids live in
 * @param {object}  [o.overviewMap] (Seedling editor E3, additive) a 2D MAP of the set drawn on the SAME overview
 *   canvas, in place of the strip: `{frame(record), shapes(record, frame, {selected}), roomAt(record, frame, p),
 *   linkAt(record, frame, p, {selected}), markerAt(record, frame, p, room), setZoom(z), zoom, reset(),
 *   state(record)}`, all in CANVAS PIXELS (see `seedlingDemo/seedlingSetMap.createSetMap`). ⛔ A VIEW: the
 *   adapter's one-row grid, the room ids and every op are unchanged, and a click still answers `{tx: room, ty: 0}`.
 *   `null` (the default) is today's strip, untouched. The substrate builds the provider, because which way a door
 *   leads is a fact about the substrate's documents. OPTIONAL `unreachableOf(report)` → `[{room, partial, regions}]`
 *   (seedling-map-unreachable, additive): the rooms the last REPORT found unreachable, hatched on the map while the
 *   set is still the one REPORT ran over, with a legend in `#editSetMapUnreachable`. A provider without it draws as before.
 * @param {boolean} [o.overviewMapOn] whether the map (rather than the strip) is shown at mount — `false` unless
 *   asked, so a caller that never heard of the map keeps the strip; `#editSetMapView` toggles it
 */
export function mountSetEditor({
    lifetime, session, adapter, deps = {}, compileRegionAtlas, validateRegionAtlas,
    atlasSchema = undefined,
    adapterFns = null, document = null, ruleKeys = null, forms = null,
    exits = null, locations = null,
    linkBound = null, isRefusal = null, rulesSchema = null,
    drawRoomStill = null, stillKey = null, sourceKind = null, addRoomOp = null,
    cellSubstrate = () => null, identityOf = null, reportRows = null,
    say = () => {}, roomSession = () => null, openRoomAt = () => false,
    discardRoom = () => {}, download = () => {}, onSetChange = null,
    loadZip = null, apworldEditor = null, atlasAtDoor = (atlas) => atlas,
    overviewMap = null, overviewMapOn = false,
    doc = globalThis.document,
} = {}) {
    /**
     * ⛓⛓ **EDITOR v3 E1b — `recordToOel` IS GONE FROM THIS MOUNT.** It was
     * REQUIRED BY NAME until now, for the two places this panel rendered a
     * record: ADD ROOM's blank and CLOSE ROOM's write-back. Both hand a RECORD
     * to the adapter since plan §22.8, and the one render left in the pipeline
     * happens at the chunk boundary (`planLevelSetChunks`). ⚠ A caller still
     * PASSING it is harmless — an unread property of the options object — which
     * is why the page's own call site did not have to move for this.
     */
    for (const [name, v] of [
        ['lifetime', lifetime], ['session', session], ['adapter', adapter],
        ['compileRegionAtlas', compileRegionAtlas],
        ['document', document], ['ruleKeys', ruleKeys], ['forms', forms],
        ['adapterFns', adapterFns], ['exits', exits], ['locations', locations],
    ]) {
        if (!v) fail(`setEditorView: \`${name}\` is required — refused by name.`);
    }
    /**
     * ⛓⛓⛓ **EVERY READER OF A SET DOCUMENT IS HANDED IN, BY NAME** — the
     * discipline `reportOver` already follows (`setEditorCore.js:54`). ⛔ A
     * missing one has to refuse HERE rather than at the first render: a mount
     * that came up and then threw inside `paintStrip` would have already
     * emptied the boxes the page was showing.
     */
    for (const name of ADAPTER_FNS) need(adapterFns[name], `adapterFns.${name}`);
    for (const name of ['exit', 'location']) need(ruleKeys[name], `ruleKeys.${name}`);
    for (const name of ['manifestRows', 'roomRows']) need(forms[name], `forms.${name}`);
    for (const name of ['valueOf', 'labelOf', 'addressOf', 'targetOptions', 'disconnectOp']) {
        need(exits[name], `exits.${name}`);
    }
    for (const name of ['options', 'targetOf']) need(locations[name], `locations.${name}`);
    need(document.idOf, 'document.idOf');
    need(document.docOf, 'document.docOf');
    need(linkBound, 'linkBound');
    need(stillKey, 'stillKey');
    need(sourceKind, 'sourceKind');
    need(isRefusal, 'isRefusal');
    /** ⛓ Which room is which, whatever number it has by now (`setEditorCore.roomBookOf`). */
    const roomBook = roomBookOf(session, adapter);
    /** ⛓ The document's NOUN, upper-cased once — every sentence below uses it. */
    const NOUN = String(document.noun).toUpperCase();
    /** ⛓ …and what the approved sentences about a removed room call it (`setRoomTexts.js`): a library is a set to them. */
    const WHERE = document.kind === 'world' ? 'world' : 'set';
    /**
     * ⛓⛓ **THE BUNDLE'S FILENAME IS THE PRIMARY DOCUMENT'S OWN ID** — the one
     * member whose `kind` IS this document's kind. ⛔ Derived rather than passed:
     * a second field naming the id would be a second authority for the thing
     * `document.idOf` already answers, and the two would part company the first
     * time a substrate re-stamped one and not the other.
     */
    const bundleId = (out) => document.idOf(
        out.members.find((m) => m.kind === document.kind)?.doc ?? {});
    const $ = (id) => doc.getElementById(id);

    /**
     * ⛓⛓⛓ **THE REVERSE LINK'S BUTTON, PAINTED IN ONE PLACE** (APWorld editor
     * hub, H4c). Two states, and they answer two different questions:
     *
     *  · **HIDDEN** — `apworldEditor` is absent or `available()` says no. There
     *    is no app on the other side of this page: standalone, `lab.html` and
     *    `watch.html` are documents, and a disabled button would advertise a
     *    door that does not exist rather than one that is shut.
     *  · **DISABLED** — the same three conditions the `rules.json` download
     *    beside it is disabled on, read off `download.rules.allowed`. ⛔ NOT a
     *    second condition of this file's own: the refusal is `reportOver`'s
     *    alone (`setEditorCore.js`'s own docblock), and a graph that does not
     *    close has no compiled document to hand anybody.
     *
     * ⚠ `available()` is asked on EVERY paint. A lab page installs its bridge
     * asynchronously, after its first draw, so a value captured at mount would
     * say "standalone" for every hosted session there is.
     */
    const paintApworldButton = () => {
        const btn = $('editOpenApworldEditor');
        if (!btn) return;
        const here = Boolean(apworldEditor) && apworldEditor.available() === true;
        btn.hidden = !here;
        if (!here) return;
        /**
         * ⛓ (lab-stale-handover) a STALE report (the set changed since it ran) leaves the door OPEN: the press runs
         * REPORT again on the current set first, and refuses by name if that one does not compile.
         */
        const stale = reportState() === 'stale';
        const allowed = stale || (lastReport ? lastReport.download.rules.allowed : false);
        btn.disabled = !allowed;
        btn.title = stale ? STALE_DOOR_TITLE
            : allowed
                ? 'compile this document and open it in the APWorld Editor panel'
                : (lastReport?.download.rules.why
                    ?? 'press REPORT first — the APWorld Editor opens the COMPILED document');
    };

    /**
     * ⛓⛓⛓ **THIS MOUNT OWNS ITS OWN LIFETIME, AND THAT IS A DEFECT THIS SLICE
     * FOUND BY DRIVING IT.**
     *
     * ⛔ A new set REMOUNTS this panel — `takeLevelSet` destroys and rebuilds —
     * and every listener registered on the ARM's lifetime survives that, because
     * the arm has not been retired. Measured: after a second LOAD, `#editSetDisconnect`
     * fired on BOTH mounts, the DEAD one applied its op to the OLD session and
     * repainted the OLD `<select>` over the live one, and the rule-target list
     * the page offered was a document nobody was editing. The op that followed
     * was refused BY NAME against an exit the live record does not have — a true
     * sentence about the wrong subject, produced by a listener nobody had
     * detached.
     *
     * ⇒ every listener here rides a lifetime of THIS mount's, retired by
     * `destroy()`; and it is retired with the arm too, so a page teardown takes
     * it even if nobody calls `destroy`.
     */
    const mine = createLifetime('setEditorView');
    lifetime.onRetire(() => mine.retire('the EDIT arm was retired'));

    /**
     * ⛓⛓ **MINIFY, ON THE PAGE** (EDITOR v3 E1c, §25). `rulesJson.indent` is a
     * `settingsManager` scope in the APP; `watch.html` is a standalone lab page
     * with no settingsManager at all, so the control IS the read — and its
     * UNCHECKED state is `DEFAULT_RULES_JSON_INDENT`, the SAME schema default
     * the app resolves. One default, two doors.
     *
     * ⛔ It is a FUNCTION, not a captured number: the box can be ticked between
     * two presses, and a value read at mount would be the state the page opened
     * with rather than the one the reader chose.
     */
    const indentNow = () => ($('editMinify')?.checked ? 0 : DEFAULT_RULES_JSON_INDENT);

    /* ── STATE: exactly three things, and each is one fact ─────────── */

    /** Which room the forms, the rule box and the highlight are about. */
    let selected = 0;
    /**
     * ⛓⛓ THE GESTURE'S PARAMETER — `armedTemplate`'s shape one panel over
     * (§12.2): `editorView`'s `tool` is the ONE armed value, and this is what
     * the `connect` tool is armed WITH. ⛔ Not a second armed state: with the
     * tool disarmed this is meaningless and is cleared.
     */
    let armedExit = null;
    /** The rule targets, derived ONCE per selection change (§20.11 #4). */
    let targets = { exits: [], locations: [], why: null };

    const record = () => session.record();
    /**
     * ⛔⛔ **THE ADAPTER'S OWN `bounds`, NEVER `record().set.rooms.length`.** The
     * strip, the arrows, the REPORT's room count and `editorView`'s addressing
     * must all agree, and one spelling is how that stays true — a maze record
     * has no `set` key at all, so the literal reading is not merely wrong here,
     * it throws.
     */
    const roomCount = () => adapterFns.bounds(record()).w;
    /**
     * ⛓ **THE LINK-SCAN BOUND IS THE SUBSTRATE'S, AND SO IS ITS ABSENCE.**
     * Seedling prices OEL bytes and record entities (§21.4, §24.7); the maze's
     * links are ONE authored list and E2a measured the whole column at 0.363 ms,
     * so its `linkBound` says `ok` for ever and SAYS SO. ⛔ Not defaulted here:
     * what is not bounded has to be named too.
     */
    const bound = () => linkBound(record());
    let rows = [];

    /* ── THE OVERVIEW STRIP ────────────────────────────────────────── */

    const overview = $('editSetOverview');
    /** ⛓ ONE OFFSCREEN CANVAS PER ROOM, cached by the room's own XML — a still
     *  is only redrawn when the room it draws has changed. */
    const stills = new Map();
    /**
     * ⛓⛓⛓ **THE BADGE'S OWN WITNESS — WHAT THE PAINTER DECIDED, PER CELL**
     * (EDITOR v3 E6b). ⛔ Written by `paintStrip` and by nothing else: E3a's
     * §32.6 measured that NEITHER gate's ink probe can see this glyph (both
     * count non-zero ALPHA and the badge is drawn over stills that are already
     * opaque; the `-arm`'s probe reads a band the strip's rooms sit below), so
     * trap 722's mutant stayed GREEN in the browser on both substrates and the
     * node rows were the only evidence there was.
     *
     * ⛔ NOT a second authority. A readout derived from `record()` would answer
     * *"which rooms ARE embeds"*, which is a different question from *"which
     * rooms did the strip WARN about"* — and the whole of trap 722 is that
     * those two answers had come apart. This is the painter's own decision,
     * recorded where it is made.
     */
    let badgeFlags = [];
    /** ⛓ EDITOR INTEGRATION W4 — the SUBSTRATE badge's own witness, per cell,
     *  written by `paintStrip` and by nothing else, for `badgeFlags`' reason. */
    let substrateFlags = [];

    const layoutNow = () => overviewLayout(roomCount(),
        overview?.parentNode?.clientWidth ?? OVERVIEW.cellPx * roomCount());

    /**
     * ⛓ ONE ROOM'S STILL, FROM THE CACHE OR DRAWN NOW — shared by the strip and the map (E3), so both read the
     * same `stillKey` and one cache. `null` when there is no renderer or no key.
     */
    const stillOf = (i, cell) => {
        const key = stillKey(cell);
        if (!drawRoomStill || key === null) return null;
        let still = stills.get(i);
        if (!still || still.key !== key) {
            const c = doc.createElement('canvas');
            let why = null;
            try {
                why = drawRoomStill(c, cell, i);
            } catch (e) {
                if (!(e instanceof Error)) throw e;
                why = e.message;
            }
            still = { key, canvas: why ? null : c, why };
            stills.set(i, still);
        }
        return still;
    };

    /* ── THE MAP (Seedling editor E3) — the same canvas, a 2D geometry from `overviewMap` ── */

    /** Whether the map, not the strip, is on the canvas. Only ever true with a provider. */
    let mapOn = overviewMap !== null && overviewMapOn === true;
    /** The map's last frame — what `cellAt` and the shapes are measured against. */
    let mapFrame = null;
    /**
     * ⛓⛓⛓ THE MAP'S CAMERA (slice `lab-map-camera`, `setMapCamera.js`). `mapCam` maps the frame (the WORLD) onto the
     * canvas (the SCREEN), `mapVp` is the canvas size. ⛔ Until a gesture ENGAGES it the view is AT HOME: the canvas
     * is the frame's size, the camera is the identity over it, and nothing below transforms — the pre-camera code
     * path, so the opening picture is byte-identical to before (⚖ "the default picture stays unchanged").
     */
    let mapCam = null;
    let mapVp = null;
    let mapEngaged = false;
    /** Whether the paint transforms: never at home (see above). */
    const camMoved = () => mapEngaged && mapCam !== null;
    const mapToScreen = (p) => (camMoved() ? toScreen(mapCam, mapVp, p) : p);
    const mapToWorld = (p) => (camMoved() ? toWorld(mapCam, mapVp, p) : p);
    const mapRect = (r) => (camMoved() ? rectToScreen(mapCam, mapVp, r) : [r.x, r.y, r.w, r.h]);
    /** A DISCONNECT picked on the map and waiting for its confirming click: `{room, value, link}`. */
    let disconnectPick = null;
    /**
     * ⛓ (seedling-map-unreachable, ADDITIVE) the last REPORT's unreachable rooms, `{record, marks}`, taken from the
     * provider's optional `unreachableOf(report)` when REPORT runs. ⛔ THE STALE RULE: the marks are drawn only while
     * `record()` IS the record that REPORT ran over (every op is copy-on-write, so any edit, undo or load makes a new
     * one); after a change they are not drawn and the legend says to run REPORT again. A provider without the hook
     * (the maze's) leaves this `null`, and the map paints exactly what it painted before.
     */
    let reportMarks = null;
    /** The marks the last map paint drew: `[{room, partial, regions}]`. */
    let mapMarks = [];
    const UNREACHABLE_INK = '#ff5a5a';
    const marksNow = () => (reportMarks && reportMarks.record === record() ? reportMarks.marks : []);
    const renderUnreachableLegend = () => {
        const note = $('editSetMapUnreachable');
        if (!note || typeof overviewMap?.unreachableOf !== 'function') return;
        const stale = reportMarks !== null && reportMarks.record !== record();
        const rooms = mapMarks.map((m) => m.room);
        const partial = mapMarks.filter((m) => m.partial).map((m) => m.room);
        note.textContent = !mapOn || reportMarks === null ? ''
            : stale ? '⚠ the set changed since the last REPORT — unreachable rooms are not marked until REPORT runs again'
                : rooms.length === 0 ? '⛓ the last REPORT found no unreachable room'
                    : `▨ red-hatched = UNREACHABLE from the start, as of the last REPORT: room(s) ${rooms.join(', ')}`
                      + (partial.length ? ` (dashed = only some of its regions: ${partial.join(', ')})` : '');
        note.className = !stale && rooms.length > 0 ? 'note bad' : 'note';
    };
    /** Hatch and outline one unreachable cell (partial: a dashed outline only). */
    const paintUnreachable = (ctx, r, partial) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(r.x, r.y, r.w, r.h);
        ctx.clip();
        ctx.strokeStyle = UNREACHABLE_INK;
        if (!partial) {
            ctx.globalAlpha = 0.35;
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let d = -r.h; d < r.w; d += 10) {
                ctx.moveTo(r.x + d, r.y + r.h);
                ctx.lineTo(r.x + d + r.h, r.y);
            }
            ctx.stroke();
            ctx.globalAlpha = 1;
        }
        ctx.lineWidth = 3;
        if (partial) ctx.setLineDash([6, 4]);
        ctx.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3);
        ctx.setLineDash([]);
        ctx.fillStyle = UNREACHABLE_INK;
        ctx.font = '10px monospace';
        ctx.fillText(partial ? '✖ part unreachable' : '✖ unreachable', r.x + 3, r.y + r.h - 4);
        ctx.restore();
    };

    const paintMap = () => {
        const layout = overviewMap.frame(record());
        mapFrame = layout;
        if (!mapEngaged) ({ cam: mapCam, vp: mapVp } = homeView(layout));
        overview.width = mapVp.w;
        overview.height = mapVp.h;
        overview.style.width = `${mapVp.w}px`;
        overview.style.height = `${mapVp.h}px`;
        const ctx = overview.getContext ? overview.getContext('2d') : null;
        if (!ctx) return;
        ctx.clearRect(0, 0, mapVp.w, mapVp.h);
        ctx.fillStyle = '#0c0c0c';
        ctx.fillRect(0, 0, mapVp.w, mapVp.h);
        // ⛓ engaged: everything below is drawn in FRAME px through the camera; at home, no transform at all.
        const moved = camMoved();
        if (moved && typeof ctx.setTransform === 'function') {
            const t = transformOf(mapCam, mapVp);
            ctx.setTransform(t.a, 0, 0, t.d, t.e, t.f);
        }
        for (let i = 0; i < roomCount(); i += 1) {
            const cell = adapterFns.readSetCell(record(), i, 0);
            const r = layout.cells[i];
            ctx.save();
            ctx.fillStyle = i === selected ? '#204050' : '#181818';
            ctx.fillRect(r.x, r.y, r.w, r.h);
            const still = r.w >= OVERVIEW.minStillPx ? stillOf(i, cell) : null;
            const drew = Boolean(still?.canvas && still.canvas.width > 0);
            if (drew) ctx.drawImage(still.canvas, r.still.x, r.still.y, r.still.w, r.still.h);
            ctx.strokeStyle = i === selected ? '#7fe0ff' : '#555';
            ctx.lineWidth = i === selected ? 2 : 1;
            ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
            ctx.fillStyle = drew ? '#ffd75f' : '#bbb';
            ctx.font = '10px monospace';
            ctx.fillText(`L${i}`, r.x + 3, r.y + 11);
            const isEmbed = sourceKind(cell) === 'embed';
            badgeFlags.push(isEmbed);
            if (isEmbed) ctx.fillText('⛔embed', r.x + 3, r.y + 23);
            const substrate = cellSubstrate(cell);
            substrateFlags.push(substrate ?? null);
            if (substrate) {
                ctx.fillStyle = '#8fd7a0';
                ctx.fillText(substrate, r.x + 3, r.y + (isEmbed ? 35 : 23));
            }
            ctx.restore();
        }
        mapMarks = marksNow().filter((m) => layout.cells[m.room]);
        for (const m of mapMarks) paintUnreachable(ctx, layout.cells[m.room], m.partial);
        if (moved && typeof ctx.setTransform === 'function') ctx.setTransform(1, 0, 0, 1, 0, 0);
        renderUnreachableLegend();
    };

    /** A pointer event as a point on the map canvas, in canvas pixels. */
    const mapPoint = (ev) => {
        const rect = overview.getBoundingClientRect();
        if (!(rect.width > 0) || !(rect.height > 0)) return null;
        return {
            x: ((ev.clientX - rect.left) / rect.width) * overview.width,
            y: ((ev.clientY - rect.top) / rect.height) * overview.height,
        };
    };

    /** A pointer event as a point in the map's FRAME (world) pixels — through the camera once it is engaged. */
    const mapWorldPoint = (ev) => {
        const p = mapPoint(ev);
        return p ? mapToWorld(p) : null;
    };

    /**
     * ⛓ The map's shapes, in the overlay's CELL space. `editorView` scales a shape by the adapter's bounds
     * (`{w: rooms, h: 1}`), so a canvas pixel `(x, y)` is cell `(x·n/width, y/height)`. The provider's `link` and
     * `marker` fields are its own and are stripped here. ⛓ (lab-map-camera) a point is taken through the camera to
     * the canvas first; at home that is no conversion at all and the canvas IS the frame.
     */
    const mapShapes = () => {
        if (!mapFrame || !(mapFrame.width > 0) || !mapVp || !(mapVp.w > 0)) return [];
        const n = Math.max(1, roomCount());
        const sx = n / mapVp.w;
        const sy = 1 / mapVp.h;
        return overviewMap.shapes(record(), mapFrame, { selected }).map((sh) => {
            const { link, marker, ...rest } = sh;
            const pick = disconnectPick && link && link.kind === disconnectPick.link.kind
                && link.a === disconnectPick.link.a && link.b === disconnectPick.link.b;
            return {
                ...rest,
                ...(pick ? { highlight: true, label: `✂ ${rest.label ?? 'DISCONNECT?'}` } : {}),
                points: rest.points.map((pt) => mapToScreen(pt)).map((pt) => ({ x: pt.x * sx, y: pt.y * sy })),
            };
        });
    };

    const paintStrip = () => {
        /**
         * ⛔ RESET BEFORE THE EARLY RETURNS, so `badges()` describes THIS paint
         * and not the last one that got as far as the loop. A mount with no
         * `#editSetOverview`, or a canvas with no 2D context, painted no badges
         * and says so with an empty array.
         */
        badgeFlags = [];
        substrateFlags = [];
        if (!overview) return;
        if (mapOn) { paintMap(); return; }
        mapFrame = null;
        mapMarks = [];
        // ⛓ (lab-map-camera) the strip has no camera; the map's comes back home when it is shown again.
        mapEngaged = false;
        renderUnreachableLegend();
        const layout = layoutNow();
        overview.width = layout.width;
        overview.height = layout.height;
        overview.style.width = `${layout.width}px`;
        overview.style.height = `${layout.height}px`;
        const ctx = overview.getContext ? overview.getContext('2d') : null;
        if (!ctx) return;
        ctx.clearRect(0, 0, layout.width, layout.height);
        const top = OVERVIEW.roomTop * layout.height;
        const h = layout.height - top;
        for (let i = 0; i < roomCount(); i += 1) {
            const cell = adapterFns.readSetCell(record(), i, 0);
            const x = i * layout.cellPx;
            ctx.save();
            ctx.fillStyle = i === selected ? '#204050' : '#181818';
            ctx.fillRect(x + 1, top + 1, layout.cellPx - 2, h - 2);
            /**
             * ⛓⛓ EDITOR v3 E2b — THE STILL IS DRAWN BY THE PAGE, FROM THE
             * `readCell` DESCRIPTOR, and the CACHE IS KEYED BY THE SUBSTRATE.
             * ⛔ `stillKey` is a parameter because what makes a still stale is
             * what the substrate copies on write: Seedling keys on the room's
             * `source` OBJECT (every op is copy-on-write, so a changed room has
             * a new `source` by construction, and a `record` room has no string
             * to compare); the maze keys on its `payload`. A key this file chose
             * — the index, or a fresh object — would either never invalidate or
             * never hit.
             */
            let drew = false;
            const still = layout.stills ? stillOf(i, cell) : null;
            if (still) {
                if (still.canvas && still.canvas.width > 0) {
                    ctx.drawImage(still.canvas, x + 2, top + 2,
                        layout.cellPx - 4, h - 4);
                    drew = true;
                }
            }
            ctx.strokeStyle = i === selected ? '#7fe0ff' : '#555';
            ctx.lineWidth = i === selected ? 2 : 1;
            ctx.strokeRect(x + 1, top + 1, layout.cellPx - 2, h - 2);
            ctx.fillStyle = drew ? '#ffd75f' : '#bbb';
            ctx.font = '10px monospace';
            ctx.fillText(`L${i}`, x + 4, top + 12);
            /**
             * ⛓⛓⛓ **THE BADGE IS KEYED ON THE CELL, AND THE VOCABULARY IS THE
             * SUBSTRATE'S** (EDITOR v3 E3a, §31.1 #3; trap 722).
             *
             * ⛔ This read `typeof xml !== 'string'` and `xml` had been an
             * UNDECLARED free variable since E1b replaced the room's `xml` with
             * its `source`. `typeof <undeclared>` is `'undefined'` and never
             * throws, so the test was TRUE on every pass and EVERY room in the
             * strip carried `⛔embed` — all 116 vanilla rooms (which ARE embeds,
             * so nobody could see it there) and all four maze rooms, which have
             * no embeds at all. E2b carried it as a named `const` with a row so
             * that the fix could not be silent; this is the fix, and the row is
             * flipped rather than deleted.
             *
             * ⛔ `sourceKind` is a PARAMETER because *"where does this room's
             * contents live"* is a question only the substrate can answer:
             * Seedling's is `record | xml | embed` off `room.source`, and a maze
             * library entry carries its world INLINE, so its answer is a
             * constant.
             */
            const isEmbed = sourceKind(cell) === 'embed';
            badgeFlags.push(isEmbed);
            if (isEmbed) ctx.fillText('⛔embed', x + 4, top + 24);
            /**
             * ⛓⛓⛓ EDITOR INTEGRATION W4 — **WHICH SUBSTRATE PLAYS THIS ROOM,
             * AS A BADGE.** ⛔ Read off the CELL (`readCell().substrate`, which
             * W2's composite adds per part) and never derived here: a strip
             * that ran a derivation to label a thumbnail would pay an atlas
             * merge per paint, and the descriptor already carries the answer.
             *
             * ⛔ **`null` IS THE SINGLE-SUBSTRATE ANSWER AND IT DRAWS NOTHING.**
             * A page whose rooms are all one substrate would otherwise stamp
             * the same word on every cell — noise that says nothing — so the
             * binding answers `null` there and the flag list records that, which
             * is a claim its gate makes rather than a silence (§32.6: neither
             * gate's ink probe can see a glyph on the strip at all).
             */
            const substrate = cellSubstrate(cell);
            substrateFlags.push(substrate ?? null);
            if (substrate) {
                ctx.fillStyle = '#8fd7a0';
                ctx.fillText(substrate, x + 4, top + (isEmbed ? 36 : 24));
            }
            ctx.restore();
        }
    };

    /* ── THE VIEW ON THE STRIP — polylines, and the two-click gesture ─ */

    /**
     * ⛔ **PIXELS → ROOM, IN THE ADAPTER'S OWN COORDINATES.** `bounds` is
     * `{w: rooms.length, h: 1}`, so the answer is `{tx: room, ty: 0}` and a
     * click below the arrow band is still that room — the band is drawing space,
     * not a second row.
     */
    const cellAt = (ev) => {
        if (mapOn) {
            // ⛓ E3: a map click is still answered in the adapter's own coordinates — `{tx: room, ty: 0}`.
            // ⛓ (lab-map-camera) `point` is in FRAME px: every picker below reads the provider's frame.
            const p = mapWorldPoint(ev);
            const room = p && mapFrame ? overviewMap.roomAt(record(), mapFrame, p) : null;
            /**
             * ⛔ A LINK LIES BETWEEN ROOMS, so with DISCONNECT armed a click in the gap is still a press: it is
             * handed on (as the selected room, which the tool ignores) with its point, and the tool decides.
             */
            if (room === null && p && view?.tool === 'disconnect') return { tx: selected, ty: 0, point: p };
            return room === null ? null : { tx: room, ty: 0, point: p };
        }
        const rect = overview.getBoundingClientRect();
        const n = roomCount();
        if (!(rect.width > 0) || n === 0) return null;
        const tx = Math.floor(((ev.clientX - rect.left) / rect.width) * n);
        return tx >= 0 && tx < n ? { tx, ty: 0 } : null;
    };

    /**
     * ⛓⛓ **THE RETURN DOOR IS AN ORDINAL, NOT A ROOM'S EXIT** — and that is
     * forced by the gesture: `connect` lands on the DESTINATION's return door
     * (D1 §20.4), and which room is the destination is not known until the
     * second click happens. ⛔ The range is DERIVED from the widest room in the
     * set, and a target that has no such exit is refused BY NAME by the adapter
     * with its real count in the sentence — one authority, not two.
     */
    const fillOrdinalSelect = () => {
        const sel = $('editSetTargetExit');
        if (!sel) return;
        const keep = sel.value;
        const most = rows.reduce((n, r) => Math.max(n, r.exitList.length), 0);
        const options = exits.targetOptions(rows);
        sel.innerHTML = '';
        for (const opt of options) {
            const o = el(doc, 'option', null, opt.label);
            o.value = opt.value;
            sel.appendChild(o);
        }
        if (keep !== '' && options.some((o) => o.value === keep)) sel.value = keep;
        sel.disabled = most === 0;
    };

    /**
     * ⛓⛓ **WHICH ROOM THE EXIT LIST WAS LAST FILLED FOR** — the one piece of
     * state preserving its value needs, and the reason it is not simply
     * `fillOrdinalSelect`'s three lines copied over. That list is the SET's
     * distinct target ordinals and does not depend on the selection; THIS one is
     * *"the SELECTED room's exits"*, so a value carried across a room change
     * would be an exit id belonging to a different room.
     */
    let exitListRoom = null;

    /**
     * ⛓⛓⛓ **AND IT KEEPS ITS VALUE ACROSS A RENDER** (EDITOR v3 E3a, §31.1 #4).
     *
     * ⛔ D2's asymmetry, found by E2c's browser row and named in §30.12 #1:
     * `fillOrdinalSelect` preserved and this did not, so a value set before the
     * first click of the CONNECT gesture was gone by the second. The panel's own
     * flow hid it — the list IS the selected room's exits and the first click is
     * what selects the room — but the gesture row had to pick the exit BETWEEN
     * the two clicks to work at all, and nothing declared why.
     *
     * ⛔ **A VANISHED SELECTION FALLS BACK AND SAYS SO.** A `disconnect` or a
     * renumbering can delete the very exit a person had chosen; falling back to
     * the first option silently would leave the next press addressing a door
     * nobody picked. ⚠ Said through `say`, never `setNote`: the note is where
     * the op that removed it is explaining itself, and overwriting that with a
     * consequence of it would be the panel talking over its own account.
     */
    const fillExitSelect = (id, room) => {
        const sel = $(id);
        if (!sel) return;
        const keep = exitListRoom === room ? sel.value : '';
        sel.innerHTML = '';
        const list = rows[room]?.exitList ?? [];
        for (const ex of list) {
            const o = el(doc, 'option', null, exits.labelOf(ex));
            o.value = exits.valueOf(ex);
            sel.appendChild(o);
        }
        sel.disabled = list.length === 0;
        const values = list.map((ex) => String(exits.valueOf(ex)));
        if (keep !== '' && values.includes(keep)) sel.value = keep;
        else if (keep !== '') {
            say(`the exit ${keep} you had picked is no longer on room ${room} — the list `
                + `fell back to ${values.length ? values[0] : 'EMPTY (this room has no exits)'}`,
            true);
        }
        exitListRoom = room;
    };

    /**
     * ⛓⛓ **THE ROOM'S OWN ENTITIES, FOR `mark-location`.** ⛔ Read out of the
     * room's OEL through the injected parser — `mark-location` refuses an
     * entity the room does not hold AT EXACTLY THOSE PIXELS, so a list built
     * from anything else would offer choices the op rejects.
     */
    const fillEntitySelect = (room) => {
        const sel = $('editSetLocEntity');
        if (!sel) return;
        sel.innerHTML = '';
        const options = locations.options(adapterFns.readSetCell(record(), room, 0));
        for (const opt of options) {
            const o = el(doc, 'option', null, opt.label);
            o.value = opt.value;
            sel.appendChild(o);
        }
        sel.disabled = options.length === 0;
    };

    /**
     * ⛓⛓⛓ **THE TWO-CLICK EXIT GESTURE.** Click the SOURCE room, then the
     * TARGET room, and ONE `connect` lands. ⛔ `armed` is still `editorView`'s
     * single `tool`; `armedExit` is this gesture's PARAMETER, exactly as the
     * GENERATE arm's `armedTemplate` is AT…'s (§12.2, and the reason a page tool
     * exists at all).
     */
    const connectAt = (cell) => {
        /**
         * ⛓ E3: ON THE MAP, a click on one of the SOURCE room's door ticks picks THAT exit and keeps CONNECT armed
         * — the list beside it is set to it, so the op below still reads its source exit from the one control.
         */
        if (armedExit !== null && mapOn && cell.point && cell.tx === armedExit.room) {
            const marker = overviewMap.markerAt(record(), mapFrame, cell.point, cell.tx);
            const sel = $('editSetExitList');
            if (marker && sel) {
                sel.value = exits.valueOf(rows[cell.tx].exitList[marker.index]);
                say(`CONNECT — source exit is #${marker.index} of room ${cell.tx}; now click the TARGET room.`);
                return;
            }
        }
        if (armedExit === null) {
            selectRoom(cell.tx);
            armedExit = { room: cell.tx };
            say(`CONNECT — source is room ${cell.tx}; pick WHICH exit in the list, then click `
                + 'the TARGET room (its RETURN DOOR is the ordinal beside the list). '
                + '⚠ Escape disarms.');
            render();
            return;
        }
        /**
         * ⛓⛓ **AN ENDPOINT IS WHAT THE SUBSTRATE SAYS IT IS.** Seedling
         * addresses an exit by its ORDINAL in the room's list; a maze exit is
         * not positional and is addressed by `exit_id` (E2a's `connect`/
         * `disconnect`). ⛔ So the `<option>`'s VALUE is built by the binding
         * and read back by the binding, and this line never converts it.
         */
        applySet({
            op: 'connect',
            from: [armedExit.room, exits.addressOf($('editSetExitList')?.value ?? 0)],
            to: [cell.tx, exits.addressOf($('editSetTargetExit')?.value ?? 0)],
            one_way: Boolean($('editSetOneWay')?.checked),
        });
        armedExit = null;
        view.setTool(null);
    };

    /**
     * ⛓⛓ E3 — DISCONNECT ON THE MAP: the first click on a link picks the door it means (the room at the nearer end,
     * its first exit to the other room — or the one already chosen in the exit list) and says what the press will
     * do, ordinal shift included; a second click on the same link applies the one `disconnect`. Every refusal is the
     * adapter's own sentence. A pit or a `named_rooms` arrival is not an exit and is refused here by name.
     */
    const disconnectAt = (cell) => {
        const p = cell.point;
        const hit = p && mapFrame ? overviewMap.linkAt(record(), mapFrame, p, { selected }) : null;
        if (!hit) {
            say('DISCONNECT — click ON a link (a line between two rooms); that point is a room, not a link', true);
            return;
        }
        const { link } = hit;
        if (link.kind !== 'exit') {
            say(link.kind === 'pit'
                ? `DISCONNECT refused — that line is a PIT (room ${link.from} falls to room ${link.to}), a `
                    + '`fallthrough` on the room, not an exit; `disconnect` addresses exits only'
                : `DISCONNECT refused — that line is a named_rooms arrival (\`${link.key}\`), not an exit; `
                    + 'it is the manifest\'s, edited in the manifest form', true);
            return;
        }
        if (disconnectPick && disconnectPick.link.a === link.a && disconnectPick.link.b === link.b) {
            const { room, value } = disconnectPick;
            disconnectPick = null;
            const res = applySet(exits.disconnectOp(room, value));
            if (!res?.ok || !res.applied) render();
            return;
        }
        const other = hit.nearRoom === link.a ? link.b : link.a;
        let room = hit.nearRoom;
        let candidates = (rows[room]?.exitList ?? []).filter((ex) => ex.to === other);
        if (candidates.length === 0) {
            room = other;
            candidates = (rows[room]?.exitList ?? []).filter((ex) => ex.to === hit.nearRoom);
        }
        if (candidates.length === 0) {
            say(`DISCONNECT — no exit of room ${link.a} or ${link.b} leads to the other`, true);
            return;
        }
        selectRoom(room);
        const sel = $('editSetExitList');
        const chosen = candidates.find((ex) => String(exits.valueOf(ex)) === sel?.value) ?? candidates[0];
        if (sel) sel.value = String(exits.valueOf(chosen));
        disconnectPick = { room, value: exits.valueOf(chosen), link };
        const effect = exits.disconnectEffect ? exits.disconnectEffect(rows, room, exits.valueOf(chosen)) : '';
        say(`DISCONNECT ${exits.labelOf(chosen)} of room ${room}? Click the SAME link again to apply (Escape `
            + `cancels).${candidates.length > 1 ? ` ${candidates.length} exits of room ${room} lead there; pick another `
            + 'in the exit list, then click the link.' : ''} ${effect}`);
        renderMapNote();
        view.repaint();
    };

    /** ⛓ E3: the note under the map — what a DISCONNECT of the listed exit would do, said before the press. */
    const renderMapNote = () => {
        const note = $('editSetMapNote');
        if (!note) return;
        if (!overviewMap) { note.textContent = ''; return; }
        const value = $('editSetExitList')?.value ?? '';
        const ex = (rows[selected]?.exitList ?? []).find((e) => String(exits.valueOf(e)) === value);
        const effect = ex && exits.disconnectEffect ? exits.disconnectEffect(rows, selected, value) : '';
        note.textContent = (disconnectPick ? '✂ PICKED — click the same link again to apply. ' : '')
            + (ex ? `DISCONNECT ${exits.labelOf(ex)} of room ${selected}: ${effect}` : '');
    };

    const view = mountEditorView({
        canvas: overview,
        /**
         * ⛓⛓ **THE `doc` IS THREADED THROUGH, AND UNTIL EDITOR v3 E2b IT WAS
         * NOT.** `mountEditorView` defaults its own `doc` to
         * `globalThis.document` and CREATES the selection overlay with it, so on
         * the page the two were the same object and nothing could tell. ⛔ A
         * mount handed a different `doc` — which is the only way this function
         * is drivable under `environment: 'node'` — built its overlay in a
         * document nobody was looking at, or refused by name when there was no
         * `globalThis.document` at all. Byte-inert on the page BY CONSTRUCTION
         * (the same object), and it is what makes `setEditorView.test.js` a
         * measurement rather than a browser-only hope.
         */
        doc,
        session,
        adapter,
        cellAt,
        /**
         * ⛔ A SET HAS NO BRUSH, AND THAT IS THE **THIRD ANSWER** rather than
         * `null`. "No brush is armed" would send the reader to a palette that
         * does not exist; this says what the strip is for.
         */
        brushOp: () => ({
            refused: `a ROOM is not painted — the strip edits the ${NOUN}. Use OPEN to edit a `
                + 'room\'s contents, CONNECT to join two rooms, or the rooms list to add, '
                + 'remove and reorder them.',
        }),
        floodTarget: () => null,
        pasteOptions: () => ({}),
        tools: [
            { id: 'connect', label: 'CONNECT two rooms', key: 'c', at: connectAt },
            ...(overviewMap ? [{ id: 'disconnect', label: 'DISCONNECT a link (map)', key: 'd', at: disconnectAt }] : []),
        ],
        shapes: () => (mapOn ? mapShapes() : exitArrowShapes(rows, { selected })),
        commands: [{
            id: UNDO_COMMAND_ID,
            label: 'UNDO the last SET edit',
            run: () => {
                const n = session.ops().length;
                if (!session.undo()) { say('the SET session has nothing to undo', true); return; }
                stills.clear();
                say(`UNDO — ${n - 1} SET edit(s) remain`);
                changing = 'UNDO';
                render();
                onSetChange?.({ why: 'op' });
            },
        }, ...(overviewMap ? [
            { id: 'mapZoomIn', label: 'ZOOM the map in', key: '+', run: () => zoomBy(MAP_ZOOM_STEP) },
            { id: 'mapZoomInEq', label: 'ZOOM the map in', key: '=', run: () => zoomBy(MAP_ZOOM_STEP) },
            { id: 'mapZoomOut', label: 'ZOOM the map out', key: '-', run: () => zoomBy(1 / MAP_ZOOM_STEP) },
            { id: 'mapZoomFit', label: 'FIT the map to the panel', key: '0', run: () => zoomFit() },
        ] : [])],
        /**
         * ⛓⛓⛓ **WHICH SESSION `Ctrl+Z` HITS IS THE DOM'S OWN FOCUS.** This view
         * binds its keys to the OVERVIEW CANVAS; the room editor's view binds
         * its own to the document. ⛔ Without the stopper registered below, a
         * key pressed on the strip would BUBBLE to the document and BOTH undo
         * rows would run on one press — two sessions answering one gesture, and
         * the reader could not tell which.
         */
        keyTarget: overview,
        say,
        offRoom: (t) => (mapOn
            ? (t === 'disconnect' ? 'DISCONNECT — click ON a link (a line between two rooms)'
                : 'that point is not on a room of the map')
            : 'that point is past the last room of the strip'),
        onChange: ({ result }) => {
            if (result?.applied) {
                stills.clear();
                /**
                 * ⛓⛓ **THE RULE TARGETS ARE RE-DERIVED ON EVERY APPLIED OP, and
                 * that is still §20.11 #4's bound.** The rule was *"once per
                 * SELECTION change, never per keystroke"*, and an op is neither:
                 * a `disconnect` DELETES a door, so a target list that only
                 * refreshed on selection would offer an exit id the derivation
                 * no longer has — and the commit would be refused for a list the
                 * page itself had gone stale on. Measured: it was.
                 */
            }
            render();
            /**
             * ⛓⛓⛓ **AFTER `render()`, NOT BEFORE — EDITOR v3 E3a, §31.1 #1.**
             * ⛔ It used to fire INSIDE the `applied` branch above, i.e. while
             * this mount's `rows`, its rooms table, its note and its identity
             * line were still the PREVIOUS op's. MEASURED on the two-click
             * CONNECT (§30.8): a page's `set.links` read **1** off the SESSION
             * while anything it read off the MOUNT read `linkedFrom: [0,0,0,0]`,
             * one op behind — so `mazeLabView` published no `strip`, `note` or
             * `identity` at all rather than publish a lie. This line is why it
             * can publish them again.
             */
            if (result?.applied) onSetChange?.({ why: 'op' });
        },
        lifetime: mine,
    });

    // ⛓ See `keyTarget` above — the strip owns its keys.
    mine.on(overview, 'keydown', (e) => e.stopPropagation());

    /* ── E3: THE MAP'S OWN CONTROLS — zoom, the view toggle, re-layout, select and open ── */

    /**
     * ⛓⛓ ENGAGE THE CAMERA (lab-map-camera): the canvas becomes the part of the home canvas its scrolling panel
     * shows, the camera centred where that window's centre was, and the panel's scroll goes back to 0 — so nothing
     * moves on screen at the switch. A no-op once engaged. ⛓ (lab-map-small-set-view) on an axis where the frame
     * fits, the canvas takes the room the panel can give (`panelRoom`); `anchor` says where the camera starts —
     * `'pixels'` (a drag, a wheel: every on-screen pixel stays put) or `'centre'` (`+`/`−`: the window's centre at
     * the new view's centre). See `engagedView`.
     */
    function engageCamera(anchor = 'pixels') {
        if (mapEngaged || !mapOn || !mapFrame) return;
        const panel = overview?.parentNode ?? {};
        ({ cam: mapCam, vp: mapVp } = engagedView(mapFrame, panelRoom(panel), { anchor }));
        mapEngaged = true;
        if (Number.isFinite(panel.scrollLeft)) panel.scrollLeft = 0;
        if (Number.isFinite(panel.scrollTop)) panel.scrollTop = 0;
    }
    /**
     * ⛓⛓ THE ROOM THE PANEL CAN GIVE (slice `lab-map-small-set-view`) — what `engagedView` reads. The width is the
     * panel's client width (the page lays the panel out as a block, so it is as wide as its container whatever the
     * canvas is); the HEIGHT is the panel's own CSS `max-height` in px, because at home a short frame's panel is only
     * as tall as the canvas, and `max-height` is the height the page already gives a tall set's map. No px
     * `max-height` (none, a percentage) → no room is claimed and the axis stays the frame's. Per page, from the page's
     * own CSS; nothing here knows a game.
     */
    function panelRoom(panel) {
        const view = doc?.defaultView;
        let roomHeight;
        if (panel && view && typeof view.getComputedStyle === 'function' && panel.nodeType === 1) {
            const m = /^([0-9.]+)px$/.exec(String(view.getComputedStyle(panel).maxHeight ?? '').trim());
            if (m) roomHeight = Number(m[1]);
        }
        return {
            clientWidth: panel.clientWidth, clientHeight: panel.clientHeight,
            scrollLeft: panel.scrollLeft, scrollTop: panel.scrollTop, roomHeight,
        };
    }
    /** Repaint the map and its overlay only — a camera move changes no row, list or form. */
    function repaintMap() {
        paintStrip();
        view.repaint();
    }
    /** `+`/`-`/the buttons: zoom about the VIEW's centre. */
    function zoomBy(k) {
        if (!overviewMap || !mapOn || !mapFrame) return;
        engageCamera('centre');
        const before = mapCam.zoom;
        mapCam = zoomAtCentre(mapCam, mapVp, k);
        say(`MAP zoom ${mapCam.zoom.toFixed(2)}×${mapCam.zoom === before ? ' (at the limit)' : ''}`);
        render();
    }
    /** `0`/FIT: every room inside the view — BOTH axes. */
    function zoomFit() {
        if (!overviewMap || !mapOn || !mapFrame) return;
        engageCamera();
        mapCam = fitFrame(mapFrame, mapVp);
        say(`MAP fitted to the panel (both axes): zoom ${mapCam.zoom.toFixed(2)}×`);
        render();
    }
    /** CENTRE ON START: the start room at the view's centre, the zoom kept. */
    function centreOnStart() {
        if (!overviewMap || !mapOn || !mapFrame) return;
        const start = typeof overviewMap.startOf === 'function' ? overviewMap.startOf(record()) : 0;
        const cell = mapFrame.cells[start];
        if (!cell) { say('the map has no start room to centre on', true); return; }
        engageCamera();
        mapCam = centreOnRect(mapCam, cell);
        say(`MAP centred on the start room (room ${start})`);
        render();
    }
    const openRoomFromMap = (i) => {
        const row = rows[i];
        if (!row) return;
        if (!row.openable) {
            say(`room ${i} cannot be opened here — ${row.why ?? 'its exits cannot be read'}`, true);
            return;
        }
        selectRoom(i);
        openRoomAt(i);
        render();
        onSetChange?.({ why: 'room' });
    };
    if (overviewMap && overview) {
        /**
         * ⛓ A click with NOTHING ARMED (or the idle BRUSH) selects the room under it and highlights its links in
         * and out; a double click opens it in the room editor, exactly as the rooms table's OPEN does. ⚠
         * `editorView`'s own click listener runs first and says why a brush cannot paint a set; this one runs after
         * it and says what the click did.
         */
        /** ⛓ The set view's idle state: nothing armed, or the default BRUSH (which a set refuses by name). */
        const idle = () => view.tool === null || view.tool === 'brush';
        /**
         * ⛔ IDLENESS IS READ AT THE PRESS, not at the click: a CONNECT that lands (or is refused) disarms itself
         * inside `editorView`'s click handler, which runs first — read then, the same click would also "select" and
         * write over the op's own sentence.
         */
        let idleAtPress = false;
        mine.on(overview, 'mousedown', () => { idleAtPress = idle(); });
        mine.on(overview, 'click', (ev) => {
            if (!mapOn || !idleAtPress) return;
            const c = cellAt(ev);
            if (!c) return;
            selectRoom(c.tx);
            say(`selected room ${c.tx} — its links in and out are highlighted; double-click (or OPEN) edits it, `
                + 'C arms CONNECT, D arms DISCONNECT');
        });
        mine.on(overview, 'dblclick', (ev) => {
            if (!mapOn || !idle() || !idleAtPress) return;
            const c = cellAt(ev);
            if (c) openRoomFromMap(c.tx);
        });
        /**
         * ⛓⛓ CTRL+WHEEL ZOOMS AROUND THE CURSOR (lab-map-camera). ⚖ Ctrl, not the plain wheel: the map sits in a
         * long scrolling page, and a plain wheel taken by the map would trap the page's scroll whenever the pointer
         * crossed it. Ctrl+wheel is also what a trackpad pinch sends. The plain wheel scrolls the page, as before.
         */
        mine.on(overview, 'wheel', (ev) => {
            if (!mapOn || !(ev.ctrlKey || ev.metaKey) || !mapFrame) return;
            ev.preventDefault();
            engageCamera();
            repaintMap();
            const p = mapPoint(ev);
            if (!p) return;
            const before = mapCam.zoom;
            mapCam = zoomAt(mapCam, mapVp, p.x, p.y, ev.deltaY < 0 ? MAP_ZOOM_STEP : 1 / MAP_ZOOM_STEP);
            say(`MAP zoom ${mapCam.zoom.toFixed(2)}× at the cursor${mapCam.zoom === before ? ' (at the limit)' : ''}`);
            repaintMap();
        });
        /**
         * ⛓⛓ DRAG TO PAN (lab-map-camera). A press that moves DRAG_THRESHOLD_PX or more is a drag: it moves the
         * camera, and its click is swallowed (in the capture phase on the panel, before `editorView` or the select
         * handler see it). A press that moves less is still a click. While the button is down on the map, the
         * pointer's moves never reach `editorView` — a set has no brush, so a stroke there could only be refused.
         */
        const panel = overview.parentNode;
        let press = null;
        let swallowDragClick = false;
        mine.on(overview, 'mousedown', (ev) => {
            swallowDragClick = false;
            press = mapOn && ev.button === 0 ? { x: ev.clientX, y: ev.clientY, cam: null, dragging: false } : null;
        });
        const dragMove = (ev) => {
            if (!press || !mapOn) return;
            const dx = ev.clientX - press.x;
            const dy = ev.clientY - press.y;
            if (!press.dragging) {
                if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
                engageCamera();
                repaintMap();
                press.dragging = true;
                press.cam = mapCam;
            }
            const rect = overview.getBoundingClientRect();
            const kx = rect.width > 0 ? overview.width / rect.width : 1;
            const ky = rect.height > 0 ? overview.height / rect.height : 1;
            mapCam = panScreen(press.cam, dx * kx, dy * ky);
            repaintMap();
        };
        if (panel && typeof panel.addEventListener === 'function') {
            mine.on(panel, 'mousemove', (ev) => {
                if (press && mapOn) ev.stopPropagation();
                dragMove(ev);
            }, { capture: true });
            mine.on(panel, 'click', (ev) => {
                if (!swallowDragClick) return;
                swallowDragClick = false;
                ev.stopPropagation();
                ev.preventDefault();
            }, { capture: true });
        }
        /**
         * ⛓ A RESIZED PAGE while engaged (slice `lab-map-small-set-view`): the viewport takes the panel's new width
         * (the panel is a block, so its client width is its container's, whatever the canvas is), the height is
         * kept, and the frame point at the canvas's top-left stays there. At home there is nothing to do — the
         * canvas is the frame's size and the panel scrolls, as before.
         */
        const win = doc?.defaultView;
        if (panel && win && typeof win.addEventListener === 'function') {
            mine.on(win, 'resize', () => {
                if (!mapEngaged || !mapOn || !mapVp) return;
                const cw = Math.floor(panel.clientWidth);
                if (!(cw > 0) || cw === mapVp.w) return;
                ({ cam: mapCam, vp: mapVp } = resizeView(mapCam, mapVp, { w: cw, h: mapVp.h }));
                repaintMap();
            });
        }
        if (doc && typeof doc.addEventListener === 'function') {
            // ⛓ a drag that leaves the panel keeps following the pointer (inside it, the capture above has it).
            mine.on(doc, 'mousemove', dragMove);
            mine.on(doc, 'mouseup', () => {
                if (press?.dragging) {
                    swallowDragClick = true;
                    say(`MAP panned — drag to move it, Ctrl+wheel zooms at the cursor, 0 fits, `
                        + 'CENTRE ON START finds the start');
                }
                press = null;
            });
        }
        const toggle = $('editSetMapView');
        if (toggle) {
            toggle.checked = mapOn;
            mine.on(toggle, 'change', () => {
                mapOn = Boolean(toggle.checked);
                disconnectPick = null;
                if (!mapOn && view.tool === 'disconnect') view.setTool(null);
                say(mapOn ? 'the overview is the MAP' : 'the overview is the STRIP (one cell per room, in index order)');
                render();
            });
        }
        for (const [id, run] of [['editSetZoomIn', () => zoomBy(MAP_ZOOM_STEP)],
            ['editSetZoomOut', () => zoomBy(1 / MAP_ZOOM_STEP)], ['editSetZoomFit', zoomFit],
            ['editSetCentreStart', centreOnStart],
            ['editSetMapRelayout', () => {
                overviewMap.reset();
                say('MAP re-laid out — the canonical layout of this set (positions are derived; none are stored)');
                render();
            }],
            ['editSetDisconnectTool', () => {
                if (!mapOn) { say('DISCONNECT on the map needs the MAP view', true); return; }
                view.setTool('disconnect');
                say('DISCONNECT is ARMED — click a link once to pick it (the note says what it would do), '
                    + 'again to apply. Escape disarms.');
            }]]) {
            const b = $(id);
            if (b) mine.on(b, 'click', run);
        }
        const list = $('editSetExitList');
        if (list) mine.on(list, 'change', () => renderMapNote());
    }

    /* ── THE ONE OP PATH ───────────────────────────────────────────── */

    /**
     * ⛓⛓⛓ **EVERY OP THIS PANEL BUILDS GOES THROUGH `view.apply`** — the one
     * place a set op reaches the session, so the sentence, the repaint and the
     * host notification happen once per press (C2's `apply` door, used exactly
     * as the room-flags form uses it).
     *
     * ⛓ `what`: the press, for what `settleOpenRoom` says about the open room.
     */
    const applySet = (op, { what = null } = {}) => {
        changing = what ?? op.op;
        let res;
        try {
            res = view.apply(op);
        } catch (e) {
            /**
             * ⛔⛔ **A DERIVATION FAILURE IS NOT A REFUSAL CLASS, AND IT REACHED
             * THE PAGE AS AN UNCAUGHT THROW.** Measured by this slice's own
             * driving: `set-access-rule` builds the atlas to check its target,
             * and `deriveAtlas` throws a PLAIN `Error` — which
             * `seedlingSetAdapter.apply` deliberately does NOT catch (*"a
             * TypeError here is a defect"*, D1) and `editorView.applyOp` does
             * not either (it catches `EditCoreError`). So a set whose atlas
             * cannot derive — e.g. one where a `disconnect` deleted the very
             * `<teleporter>` a marked LOCATION sits on — took the arm down.
             *
             * ⛓ CAUGHT HERE, WHERE THE PAGE IS: reported as a refusal with the
             * producer's own sentence, so the reader gets the finding instead of
             * a dead panel. ⚠ The gap itself is D1's and is NAMED rather than
             * changed (§21's out-of-scope list).
             */
            if (!(e instanceof Error)) throw e;
            say(`the op was REFUSED by the DERIVATION — ${e.message}`, true);
            setNote(`⛔ ${op.op} could not be applied: ${e.message}`, true);
            // ⛓ EDITOR v3 E6a — the SYNTHESISED refusal carries a `reason` too,
            //   and it is the thrown error's own class name. A caller branching
            //   on `res.reason` must not have to tell "the session refused" from
            //   "the derivation threw and the page caught it".
            return { ok: false, applied: false, description: e.message, reason: e?.name };
        }
        changing = null; // ⛓ a refused op rendered nothing
        return res;
    };

    const setNote = (text, bad = false) => {
        const n = $('editSetNote');
        if (!n) return;
        n.textContent = text;
        n.className = bad ? 'note bad' : 'note';
    };

    /**
     * ⛓ ⚖ the maintainer 2026-12-21 (909ccc05) — A REFUSAL ON THE NOTE LINE THAT NAMES THE OPEN ROOM FOLLOWS ITS NUMBER. `text(room)` is the
     * sentence for a number; `settleOpenRoom` writes it again when that room has another one. ⛔ Only while it is still the line
     * shown and the same room is open: any other note, and another room, is left alone.
     */
    let roomNote = null;
    const noteOnOpenRoom = (text) => {
        const { room, session: of } = roomSession();
        roomNote = { text, of, shown: text(room) };
        setNote(roomNote.shown, true);
    };
    const followRoomNote = (open) => {
        if (!roomNote) return;
        if ($('editSetNote')?.textContent !== roomNote.shown || open?.session !== roomNote.of) {
            roomNote = null;
            return;
        }
        if (!open.gone && roomNote.text(open.room) !== roomNote.shown) noteOnOpenRoom(roomNote.text);
    };

    /* ── SELECTION ─────────────────────────────────────────────────── */

    function selectRoom(index) {
        if (!Number.isInteger(index) || index < 0 || index >= roomCount()) return;
        /**
         * ⛓⛓ **THE `select` NOTIFICATION IS GUARDED ON AN ACTUAL MOVE**
         * (EDITOR v3 E3a, §31.1 #1). A page DOES read this — `mazeLabView`
         * publishes `window.__mazeLab.set.selected` off `setUi.selected`, and
         * before this it went stale on every strip click that only selected.
         * ⛔ Guarded rather than unconditional for TWO measured reasons: a
         * re-click on the room already selected changes nothing a page could
         * publish, and the mount's own `selectRoom(0)` at the end of mount
         * would otherwise fire `onSetChange` INTO A PAGE WHOSE `setUi` HAS NOT
         * BEEN ASSIGNED YET — the mount-time call that hits the TDZ.
         */
        const moved = selected !== index;
        selected = index;
        const sel = $('editSetRoom');
        if (sel) sel.value = String(index);
        render();
        if (moved) onSetChange?.({ why: 'select' });
    }

    /* ── THE ROOMS LIST ────────────────────────────────────────────── */

    const renderRooms = () => {
        const box = $('editSetRooms');
        if (!box) return;
        box.innerHTML = '';
        const scan = bound();
        const table = el(doc, 'table', 'setRooms');
        const head = el(doc, 'tr');
        for (const h of ['#', 'name', 'music', 'exits', 'links here', 'loc', 'rules', '']) {
            head.appendChild(el(doc, 'th', null, h));
        }
        table.appendChild(head);
        for (const row of rows) {
            const tr = el(doc, 'tr', row.index === selected ? 'sel' : null);
            tr.appendChild(el(doc, 'td', null, String(row.index)));
            tr.appendChild(el(doc, 'td', null, row.name || '(unnamed)'));
            tr.appendChild(el(doc, 'td', null, String(row.music ?? '·')));
            tr.appendChild(el(doc, 'td', null, row.exits === null ? '⛔' : String(row.exits)));
            tr.appendChild(el(doc, 'td', null,
                row.linkedFrom === null ? '(bounded)' : String(row.linkedFrom)));
            tr.appendChild(el(doc, 'td', null, String(row.locations)));
            tr.appendChild(el(doc, 'td', null, String(row.rules)));
            const acts = el(doc, 'td');
            const button = (id, label, run, disabled = false) => {
                const b = el(doc, 'button', null, label);
                b.id = `${id}_${row.index}`;
                b.disabled = disabled;
                mine.on(b, 'click', run);
                acts.appendChild(b);
            };
            button('editSetRowOpen', 'OPEN', () => {
                selectRoom(row.index);
                openRoomAt(row.index);
                render();
                /**
                 * ⛓⛓ **EDITOR v3 E3a — AND THE PAGE IS TOLD AFTER THE MOUNT
                 * RENDERS.** `openRoomAt` is the PAGE's and it re-renders the
                 * page itself, so without this the identity line and
                 * `#editRoomClose` a readout published were the ones from
                 * BEFORE the room opened. ⛔ CLOSE has always had its
                 * notification; OPEN never did.
                 */
                onSetChange?.({ why: 'room' });
            }, !row.openable);
            button('editSetRowUp', '▲', () => {
                const order = moveOrder(roomCount(), row.index, -1);
                applySet({ op: 'reorder', order },
                    { what: 'MOVE UP' });
            }, row.index === 0);
            button('editSetRowDown', '▼', () => {
                const order = moveOrder(roomCount(), row.index, 1);
                applySet({ op: 'reorder', order },
                    { what: 'MOVE DOWN' });
            }, row.index === roomCount() - 1);
            button('editSetRowRemove', 'REMOVE', () => {
                applySet({ op: 'remove-room', room: row.index },
                    { what: 'REMOVE' });
            });
            tr.appendChild(acts);
            mine.on(tr, 'click', () => { selectRoom(row.index); render(); });
            if (row.why) {
                const note = el(doc, 'tr');
                const td = el(doc, 'td', 'note bad', row.why);
                td.colSpan = 8;
                note.appendChild(td);
                table.appendChild(tr);
                table.appendChild(note);
                continue;
            }
            table.appendChild(tr);
        }
        box.appendChild(table);
        if (!scan.ok) box.appendChild(el(doc, 'div', 'note bad', scan.why));
    };

    /* ── THE FORMS ─────────────────────────────────────────────────── */

    /**
     * ⛓⛓ **THE FORMS ARE THE SUBSTRATE'S SHAPE, DERIVED ONCE.** Seedling's rows
     * come from `SET_FIELDS`/`NAMED_ROOMS`/`MUSIC_*` and the maze's from
     * `LIBRARY_FIELDS`/`ROOM_FIELDS` — and MEASURED (§28): neither reads the
     * RECORD, so neither takes one and both are derived at mount exactly as
     * D2 derived them.
     */
    const manifestRows = forms.manifestRows();
    const roomRows = forms.roomRows();

    const renderManifest = () => {
        const box = $('editSetManifest');
        if (!box) return;
        const set = document.docOf(record());
        box.innerHTML = '';
        for (const row of manifestRows) {
            const line = el(doc, 'div', 'line');
            line.appendChild(el(doc, 'label', null, row.label));
            if (row.control === 'text') {
                const input = el(doc, 'input');
                input.id = `editSetField_${row.field}`;
                input.value = set[row.field] ?? '';
                mine.on(input, 'change', () => applySet({
                    op: 'set-field', path: row.field, value: input.value,
                }));
                line.appendChild(input);
            } else if (row.control === 'spawn') {
                const cur = set[row.field] ?? {};
                for (const part of ['level', 'x', 'y']) {
                    const input = el(doc, 'input');
                    input.id = `editSetStart_${part}`;
                    input.type = 'number';
                    input.value = cur[part] === undefined ? '' : String(cur[part]);
                    input.style.width = '5em';
                    line.appendChild(el(doc, 'span', 'note', ` ${part} `));
                    mine.on(input, 'change', () => {
                        const next = { level: Number($('editSetStart_level').value) };
                        for (const p of ['x', 'y']) {
                            const raw = $(`editSetStart_${p}`).value;
                            // ⛓ EMPTY MEANS OMITTED — the schema says an absent
                            // x/y is the Game constructor's own default (80, 128),
                            // so writing one would be inventing a spawn.
                            if (raw !== '') next[p] = Number(raw);
                        }
                        applySet({ op: 'set-field', path: row.field, value: next });
                    });
                    line.appendChild(input);
                }
            } else if (row.control === 'roomlist') {
                const input = el(doc, 'input');
                input.id = `editSetField_${row.field}`;
                input.value = (set[row.field] ?? []).join(', ');
                input.style.width = '20em';
                mine.on(input, 'change', () => applySet({
                    op: 'set-field',
                    path: row.field,
                    value: input.value.split(',').map((v) => v.trim()).filter((v) => v !== '')
                        .map((v) => Number(v)),
                }));
                line.appendChild(input);
                line.appendChild(el(doc, 'span', 'note',
                    ` ⚠ minItems ${row.minItems}: the title screen advances `
                    + '`menuIndex % menuLevels.length`, so an empty list makes that index NaN'));
            } else {
                const cur = set[row.field] ?? {};
                for (const key of row.keys) {
                    const sub = el(doc, 'div', 'line');
                    sub.appendChild(el(doc, 'span', 'note', `${key.key} (${key.cite})`));
                    const input = el(doc, 'input');
                    input.id = `editSetNamed_${key.key}`;
                    input.type = 'number';
                    input.style.width = '5em';
                    const v = cur[key.key];
                    input.value = v === undefined ? ''
                        : String(typeof v === 'object' ? v.level : v);
                    mine.on(input, 'change', () => {
                        const next = { ...cur };
                        if (input.value === '') delete next[key.key];
                        else if (key.position) {
                            next[key.key] = {
                                ...(typeof cur[key.key] === 'object' ? cur[key.key] : {}),
                                level: Number(input.value),
                            };
                        } else next[key.key] = { level: Number(input.value) };
                        applySet({ op: 'set-field', path: row.field, value: next });
                    });
                    sub.appendChild(input);
                    line.appendChild(sub);
                }
            }
            box.appendChild(line);
        }
    };

    const renderRoomForm = () => {
        const box = $('editSetRoomForm');
        if (!box) return;
        box.innerHTML = '';
        const cell = adapterFns.readSetCell(record(), selected, 0);
        box.appendChild(el(doc, 'div', 'note', `room ${selected}`));
        for (const row of roomRows) {
            const line = el(doc, 'div', 'line');
            line.appendChild(el(doc, 'label', null, row.label));
            const input = el(doc, 'input');
            input.id = `editSetRoomField_${row.field}`;
            if (row.control === 'checkbox') {
                input.type = 'checkbox';
                input.checked = Boolean(cell.room[row.field]);
            } else if (row.control === 'number') {
                input.type = 'number';
                input.min = String(row.min);
                input.max = String(row.max);
                input.value = String(cell.room[row.field] ?? row.min);
            } else {
                input.value = cell.room[row.field] ?? '';
            }
            mine.on(input, 'change', () => applySet({
                op: 'set-room-field',
                room: selected,
                field: row.field,
                value: row.control === 'checkbox' ? input.checked
                    : (row.control === 'number' ? Number(input.value) : input.value),
            }));
            line.appendChild(input);
            box.appendChild(line);
        }
    };

    /* ── RULE AUTHORING ────────────────────────────────────────────── */

    const renderRuleTargets = () => {
        const sel = $('editSetRuleTarget');
        if (!sel) return;
        sel.innerHTML = '';
        /**
         * ⛔ **AN ENDPOINT THAT GATES NOTHING IS MARKED, NOT HIDDEN.** ⛓ The
         * justification moved at E3b and the docblock did not (§33.12 #3b,
         * fixed E6a): it used to read *"the op accepts it, so hiding it would
         * be a second authority"*, and the op has REFUSED it by name since E3b
         * (`seedlingSetAdapter`'s `gateabilityOf`). The DECISION is unchanged
         * and the reason is a different one — MARKING rather than hiding keeps
         * the derivation's own sentence in front of the author, so a person
         * meeting an inert endpoint learns that it exists and why it gates
         * nothing instead of meeting a list it is silently missing from. The
         * option says which it is, in the derivation's own words.
         */
        for (const e of targets.exits) {
            const o = el(doc, 'option', null,
                `${ruleKeys.exit(e.id)}${e.gates ? '' : ' ⚠ gates NOTHING'}`);
            o.value = ruleKeys.exit(e.id);
            o.title = e.why ?? '';
            sel.appendChild(o);
        }
        for (const name of targets.locations) {
            const o = el(doc, 'option', null, ruleKeys.location(name));
            o.value = ruleKeys.location(name);
            sel.appendChild(o);
        }
        sel.disabled = sel.options.length === 0;
        const note = $('editSetRuleNote');
        if (note) {
            const inert = targets.exits.filter((e) => !e.gates);
            note.textContent = targets.why
                ?? `${targets.exits.length} exit target(s) and ${targets.locations.length} `
                + 'location target(s) for this room — DERIVED once per selection, never per '
                + `keystroke (building the atlas is what an exit id costs).${inert.length
                    ? ` ⚠ ${inert.length} of the exits GATE NOTHING: ${inert[0].why}`
                    : ''}`;
            note.className = targets.why ? 'note bad' : 'note';
        }
    };

    const checkRuleJson = () => {
        const box = $('editSetRuleJson');
        const out = $('editSetRuleErrors');
        if (!box || !out) return null;
        let tree = null;
        try {
            tree = JSON.parse(box.value);
        } catch (e) {
            out.textContent = `⛔ not JSON — ${e.message}`;
            out.className = 'note bad';
            return null;
        }
        const errs = rulesSchema ? ruleSchemaErrors(tree, rulesSchema) : [];
        out.textContent = errs.length === 0
            ? (rulesSchema ? '⛓ the rule validates against `rules.schema.json`'
                : '⚠ no rules schema was fetched, so only the SHAPE is checked at commit')
            : `⛔ ${errs.join(' | ')}`;
        out.className = errs.length === 0 ? 'note' : 'note bad';
        return errs.length === 0 ? tree : null;
    };

    /* ── THE REPORT ────────────────────────────────────────────────── */

    let lastReport = null;
    /**
     * ⛓⛓⛓ (lab-stale-handover; ⚖ the maintainer 2026-11-20, *"Fix stale hand-over"*) **THE RECORD THE LAST REPORT RAN OVER**,
     * and the rule every door reads it by. Every op is copy-on-write, so ANY change to the set — an edit, a CLOSE, an
     * undo, a paste, another set loaded into this session — makes `record()` a different object: the SAME signal the
     * unreachable marks' stale rule (`reportMarks.record`) already reads, not a parallel one.
     *
     * ⛔ THE DEFECT IT CURES: the three doors (rules.json, Open in APWorld Editor, the bundle) read
     * `lastReport ?? runReport()` and nothing invalidated `lastReport`, so REPORT → edit → a door handed over the OLD
     * rules and atlas (old rooms; for the Seedling lab the old `seedling-lab-<hash>` fingerprint). MEASURED in node on
     * both labs: all three doors' documents were the pre-edit report's byte for byte.
     *
     * ⛓ THE CURE IS "ALWAYS THE CURRENT SET" (option (a)), not "refuse until REPORT is re-run": a door already runs
     * REPORT at the click when there is none, so a stale report is treated exactly as no report. ⛔ With NO change
     * since REPORT `currentReport()` IS `lastReport` and every door's output is what it was.
     */
    let reportRecord = null;
    /** `'none'` (REPORT has not run) · `'current'` (it ran over the set as it is now) · `'stale'` (the set changed since). */
    const reportState = () => (lastReport === null ? 'none' : reportRecord === record() ? 'current' : 'stale');
    /** The last REPORT while it is still about the current set, else `null` — what a door reads before running one. */
    const currentReport = () => (reportState() === 'current' ? lastReport : null);

    const runReport = () => {
        const box = $('editSetReportOut');
        reportRecord = record();
        lastReport = reportOver({
            session,
            deps,
            adapterFns,
            document,
            ruleKeys,
            compileRegionAtlas,
            validateRegionAtlas,
            atlasSchema,
        });
        /**
         * ⛓⛓⛓ EDITOR INTEGRATION W4 — **ROWS ONLY THE SUBSTRATE CAN ANSWER,
         * APPENDED.**
         *
         * ⛔ **AND THE CORE NEEDED NO HOOK** (which is what W4's brief said to
         * STOP over). W2 §8.1 #4 measured that two of `reportOver`'s rows — the
         * inert-rule scan and the location count — are structurally EMPTY for a
         * composite record: both read `record.overlay.rooms` keyed by room index
         * and join a region by `map_ref`, and in a merged atlas that index is
         * the PART's. Both helpers are EXPORTED and pure, so the answer is for
         * the binding to run each part's own row and prefix the part. ⛓ APPENDED
         * rather than merged in: a row this mount cannot check the severity
         * grammar of would otherwise change `download.rules.allowed`, and the
         * refusal is `reportOver`'s alone (its own docblock: *"a page that
         * disabled the button on its own condition would be a second answer"*).
         */
        if (typeof overviewMap?.unreachableOf === 'function') {
            reportMarks = { record: record(), marks: overviewMap.unreachableOf(lastReport) ?? [] };
        }
        if (typeof reportRows === 'function') {
            const extra = reportRows(session.record(), lastReport) ?? [];
            if (extra.length > 0) {
                lastReport = Object.freeze({
                    ...lastReport, rows: Object.freeze([...lastReport.rows, ...extra]),
                });
            }
        }
        if (box) {
            box.innerHTML = '';
            const list = el(doc, 'ul', 'setReport');
            for (const row of lastReport.rows) {
                const li = el(doc, 'li', row.severity === 'error' ? 'bad' : null,
                    `[${row.kind}] ${row.text}`);
                list.appendChild(li);
            }
            box.appendChild(list);
        }
        paintReportState();
        return lastReport;
    };

    /**
     * ⛓⛓ (lab-stale-handover) **THE REPORT NOTE AND THE rules.json BUTTON SAY WHICH SET THEY ARE ABOUT.** Current: the
     * report's own verdict, exactly as `runReport` always wrote it. Stale: the rows stay (they are what the reader
     * saw) and the note says they describe the EARLIER set and that a door runs REPORT again first; the rules button
     * is enabled with that sentence as its title, because pressing it no longer hands over the old document. Painted
     * by `runReport` and by every `render()`, so an undo back to the reported record reads "current" again.
     * ⛔ Before the first REPORT nothing here is touched — the opening view is what it was.
     */
    function paintReportState() {
        if (lastReport === null) return;
        const stale = reportState() === 'stale';
        const btn = $('editDownloadRules');
        if (btn) {
            btn.disabled = !stale && !lastReport.download.rules.allowed;
            btn.title = stale ? STALE_DOOR_TITLE : (lastReport.download.rules.why ?? 'write rules.json');
        }
        paintApworldButton();
        const why = $('editSetReportNote');
        if (why) {
            why.textContent = stale ? STALE_REPORT_NOTE
                : (lastReport.download.rules.why
                    ?? '⛓ the graph closes and the set validates — rules.json may be exported.');
            why.className = stale || !lastReport.download.rules.allowed ? 'note bad' : 'note';
        }
    }

    /* ── THE IDENTITY LINE ─────────────────────────────────────────── */

    const renderIdentity = () => {
        const line = $('editSetIdentity');
        if (!line) return;
        const open = roomSession();
        const focusInSet = doc.activeElement === overview;
        /**
         * ⛓⛓ EDITOR INTEGRATION W4 — **THE OVERLAY CLAUSE IS OPTIONAL, BECAUSE
         * A WORLD'S RECORD HAS NO `overlay` HALF.** Its parts' overlays live
         * INSIDE the world document, keyed by part (W2 §8.2), so `record()` is
         * `{world, parts}` and this line died on `.overlay_id` — the same
         * unguarded read `reportOver` had, one function over. ⛔ Not defaulted
         * to `'(unstamped)'`: a world HAS no single overlay and saying it is
         * unstamped would be a true-looking sentence about a document that does
         * not exist. What replaces it is the substrate's own `identityOf`.
         */
        const overlay = record().overlay;
        line.textContent = `${NOUN} ${document.idOf(document.docOf(record())) ?? '(unstamped)'}`
            + (overlay === undefined ? '' : ` · overlay ${overlay?.overlay_id ?? '(unstamped)'}`)
            + (identityOf ? ` · ${identityOf(record())}` : '')
            + ` · ${view.describe()}`
            + (open ? ` · ROOM ${open.gone ? goneRoomLabel(open.name, WHERE) : open.room} open with ${open.ops} edit(s)` : ' · no room open')
            + ` · ⌨ Ctrl+Z here hits the ${focusInSet ? NOUN : 'ROOM'} session `
            + `(the ${mapOn ? 'map' : 'strip'} owns its keys; focus it to undo the ${NOUN})`;
    };

    /* ── RENDER ────────────────────────────────────────────────────── */

    /** ⛓ The open room as the last render saw it, and which change of the set is being rendered. */
    let openWas = null;
    let changing = null;
    /**
     * ⛓⛓ **THE OPEN ROOM, AFTER ANY CHANGE OF THE SET** — an op, an UNDO, a hand rule: whatever ran, a render follows, so this is
     * asked in it and nowhere else. ⛔ FIRST in the render: what the mount shows below is about the room as it is after this.
     */
    function settleOpenRoom() {
        const open = roomSession();
        const after = openRoomAfterChange(openWas?.session === open?.session ? openWas : null, open, changing ?? 'a change of the set');
        changing = null;
        openWas = open && !after.end ? { session: open.session, room: open.room } : null;
        followRoomNote(open);
        if (after.end) discardRoom();
        if (after.note) setNote(after.note, after.end);
    }

    /**
     * ⛓⛓⛓ **ONE RENDER, AND THE DERIVATION HAPPENS IN IT — ONCE.**
     *
     * ⛔ §20.11 #4's bound is *"once per SELECTION change, never per
     * keystroke"*, and this is the honest reading of it: the rule targets are a
     * function of (the record, the selected room), so they are re-derived
     * exactly when one of those two can have moved — an applied op, an UNDO, or
     * a selection. ⚠ MEASURED, TWICE: a list refreshed only on selection went
     * stale behind a `disconnect`, and a list refreshed only on `onChange` went
     * stale behind an UNDO, and both times the COMMIT was refused for a list the
     * page itself had let rot. Typing in the rule box derives nothing.
     */
    function render() {
        // ⛓ a room that a REMOVE or an UNDO takes away can only be named by what it was called before
        roomBook.note();
        settleOpenRoom();
        const scan = bound();
        rows = coreRoomRowsOf(record(), {
            links: scan.ok,
            readSetCell: adapterFns.readSetCell,
            exitsOfRoom: adapterFns.exitsOfRoom,
            whatLinksHere: adapterFns.whatLinksHere,
            bounds: adapterFns.bounds,
            isRefusal,
        });
        if (selected >= roomCount()) selected = Math.max(0, roomCount() - 1);
        targets = ruleTargetsOver(record(), selected, deps,
            { deriveAtlasOf: adapterFns.deriveAtlasOf });
        renderRooms();
        paintStrip();
        /**
         * ⛓⛓⛓ **AND THE ARROWS FOLLOW THE STRIP — EDITOR v3 E3a, §31.1 #2.**
         *
         * ⛔ D2's shipped defect (§23.11 #5): `mountEditorView` paints its
         * overlay ONCE, at mount, when `#editSetOverview` is still the HTML's
         * `width="1" height="1"` and `rows` is still `[]` — and `paintStrip`,
         * which is what SIZES the canvas, never asked it to paint again. So the
         * exit arcs existed, reached the overlay and landed on a 1×1 surface
         * nobody could see until the first gesture repainted it. MEASURED on the
         * vanilla 116: strip 2088×132 / 181,674 ink, overlay 1×1 / 0.
         *
         * ⛔ HERE AND NOT INSIDE `paintStrip`: the strip painter draws room
         * boxes and knows nothing about a selection overlay, and the ORDER is
         * the contract — the canvas has to be sized before the overlay is asked
         * to match it. ⚠ `render()` is only ever entered after `const view` is
         * initialised (its first call is the last statement of this mount), so
         * this is not the mount-time call that hits the TDZ.
         */
        if (view.tool !== 'disconnect') disconnectPick = null;
        view.repaint();
        fillExitSelect('editSetExitList', selected);
        fillOrdinalSelect();
        fillEntitySelect(selected);
        renderRuleTargets();
        renderManifest();
        renderRoomForm();
        renderIdentity();
        renderMapNote();
        paintApworldButton();
        paintReportState();
        const close = $('editRoomClose');
        if (close) close.disabled = roomSession() === null;
    }

    /* ── THE BUTTONS ───────────────────────────────────────────────── */

    /** ⛓ A removed room that is still open: what a line says that would else ask for CLOSE. */
    const goneNow = (open) => goneWithEditsText(open.name, open.ops, WHERE, open.canReturn());

    const on = (id, run) => {
        const node = $(id);
        if (node) mine.on(node, 'click', run);
    };

    /**
     * ⛓⛓⛓ **A DOWNLOAD'S READOUTS BELONG TO THE PRESS THAT WROTE THEM**
     * (EDITOR v3 E6b, curing §34.7 #1).
     *
     * ⛔⛔ THE DEFECT: these globals were written ONLY at the END of a handler
     * and never cleared, and every handler has early returns (`editDownloadBundle`
     * has four). So a REFUSED press left the PREVIOUS press's array in place and
     * was indistinguishable from the last success — and a driver waiting for
     * `Array.isArray(window.__editorSetBundleKinds)` had its wait satisfied
     * BEFORE it clicked. Measured in E5: two downstream claims red with the
     * wrong member list, a third dead as *"the row itself threw"*, and the run
     * 44 rows short. E5 cured it GATE-SIDE with a `delete` behind the press;
     * the page owns it now, so a driver that never heard of that cure is safe.
     *
     * ⛓ **AND THE COUNTER IS THE POINT.** ⚖ The general shape §34.7 #1 left:
     * *prefer a wait on a value that CHANGES over one on a key that merely
     * exists*. `null` is still a value a stale reader can misread as an answer;
     * `presses === n + 1` cannot be satisfied by anything but THIS press.
     *
     * ⛓ Called BEFORE every guard — the whole point is that a refusal is
     * visible — and it nulls EVERY readout of the family, `…RulesBytes`
     * included: leaving one behind would reinstate the defect for whichever
     * reader read that one.
     *
     * ⛔ **EVERY GLOBAL IS SPELLED OUT AT THE CALL SITE, never built from a
     * template.** These names are a ROSTER two gates and `setEditorView.test.js`
     * read BY NAME; a counter assembled as `__editorSet${family}Presses` would
     * be a global no `grep` could trace back to the line that writes it.
     */
    const pressScope = (counter, readouts) => {
        for (const name of readouts) globalThis[name] = null;
        globalThis[counter] = (globalThis[counter] ?? 0) + 1;
    };

    /**
     * ⛓ ADD ROOM applies the SUBSTRATE'S OWN op — Seedling's `add-room` takes
     * a blank `record` (EDITOR v3 E1b, §22.8) and the maze's takes a `payload`,
     * so the whole op is the binding's and this press only says WHERE. ⛔ No
     * render here: `add-room` refuses an `at` outside `0..rooms.length` on its
     * own, and it is APPENDED.
     */
    on('editSetAddRoom', () => {
        if (!addRoomOp) {
            say('no `addRoomOp` was injected — ADD ROOM is unavailable here', true);
            return;
        }
        const at = roomCount();
        /**
         * ⛔⛔ **THE MINT IS INSIDE THE GUARD, AND IT WAS NOT** (EDITOR v3 E6b).
         * `applySet(addRoomOp(at), …)` evaluates the binding AS AN ARGUMENT —
         * before `applySet`'s own `try` (`:647`) ever runs — so a binding that
         * REFUSES to mint threw straight out of this click listener: no
         * `#editSetNote`, no `say`, a console error, and the note left holding
         * the PREVIOUS press's sentence. Nothing could see it while `addRoomOp`
         * was Seedling-only (`emptyLevel()` never refuses); the maze's takes a
         * SIZE, and `createWorld` refuses a dimension below 2 by name.
         *
         * ⛓ The wording is `applySet`'s own, deliberately: one spelling of
         * *"refused"* on this page. What differs is the SUBJECT — the op does
         * not exist yet, so the sentence names the PRESS (`ADD ROOM`) rather
         * than an `op.op` there is none of.
         *
         * ⛔ AND NO SIZE CHECK HERE. What a blank room may be is the
         * substrate's, said once, by whatever the binding calls.
         */
        let op;
        try {
            op = addRoomOp(at);
        } catch (e) {
            if (!(e instanceof Error)) throw e;
            say(`the op was REFUSED by the MINT — ${e.message}`, true);
            setNote(`⛔ ADD ROOM could not be applied: ${e.message}`, true);
            return;
        }
        applySet(op, { what: 'ADD ROOM' });
    });

    /**
     * ⛔ **THERE IS NO SECOND "CONNECT" BUTTON.** A button that took the same two
     * rooms from two `<select>`s would be a second spelling of the gesture, and
     * the first slice to change one would leave the other saying something else.
     * The gesture is the one way; the SELECTS are its parameters.
     */

    on('editSetDisconnect', () => {
        applySet(exits.disconnectOp(selected, $('editSetExitList')?.value ?? 0));
    });

    on('editSetRuleCommit', () => {
        const tree = checkRuleJson();
        if (tree === null) return;
        applySet({
            op: 'set-access-rule',
            room: selected,
            target: $('editSetRuleTarget')?.value,
            rule: tree,
        });
    });

    /**
     * ⛔ **THE ENTITY IS PARSED BEHIND A GUARD.** `JSON.parse('')` THROWS, and an
     * empty `<select>` is exactly what a room with no bodies gives — so a press
     * with nothing selected would have thrown out of the handler before
     * `applySet` could turn anything into a refusal. Named here rather than
     * left to the disabled attribute, which is a hint and not a gate.
     */
    on('editSetMarkLocation', () => {
        const raw = $('editSetLocEntity')?.value ?? '';
        if (raw === '') {
            setNote(locations.emptyWhy, true);
            return;
        }
        let target;
        try {
            target = locations.targetOf(raw);
        } catch (e) {
            if (!(e instanceof Error)) throw e;
            setNote(`⛔ the entity could not be read — ${e.message}`, true);
            return;
        }
        applySet({
            op: 'mark-location',
            room: selected,
            ...target,
            name: $('editSetLocName')?.value ?? '',
            vanilla_item: $('editSetLocItem')?.value ?? '',
        });
    });

    /**
     * ⛓⛓⛓ **THE REPORT PATH NOTIFIES — THE SEAM'S OTHER FACE** (EDITOR v3 E3a,
     * §31.1 #1; the defect is §30.7's). It ran the report and re-rendered the
     * mount and told the page NOTHING, so no page could publish a REPORT
     * verdict without carrying the one from the previous render — which is why
     * `mazeLabView` published no `report` field at all and its gate read the
     * verdict off `#editSetReportOut`.
     */
    on('editSetReport', () => { runReport(); render(); onSetChange?.({ why: 'report' }); });

    /**
     * ⛓ ARMING THE GESTURE IS THE COMMAND TABLE'S OWN ROW — `view.setTool` —
     * so the button, the `c` key and `editorView`'s own vocabulary are one
     * list and not three (A2's law, kept one panel over).
     */
    on('editSetGesture', () => {
        armedExit = null;
        view.setTool('connect');
        say('CONNECT is ARMED — click the SOURCE room on the strip, then the TARGET. '
            + '⚠ Escape disarms.');
        render();
    });

    on('editSetUndo', () => view.run(UNDO_COMMAND_ID));

    on('editRoomClose', () => {
        const open = roomSession();
        if (!open) return;
        // ⛓ the page's own reason why the room can't close yet (a form with work in it), or null
        const waits = open.closeRefusal?.() ?? null;
        if (waits !== null) { say(waits, true, { now: true }); return; }
        if (open.gone) {
            discardRoom({ closed: false });
            say(roomGoneText(open.name, WHERE), true);
            render();
            // ⛓ `room`: the set did not change, so there is nothing to save
            onSetChange?.({ why: 'room' });
            return;
        }
        // ⛓ what leads to a room that is gone is left out of what is saved, and said
        const { record, gone, clashes } = open.closing?.() ?? { record: open.session.record(), gone: [], clashes: [] };
        const saved = { ...open.session, record: () => record };
        /**
         * ⛓ lab-maze-small-fixes (⚖ the maintainer 2026-12-17, 618b202f) — **A REFUSED CLOSE IS SAID.** It threw out of
         * this handler, so the page showed nothing. ⛔ CAUGHT ONLY TO SHOW IT: the room session stays open with its edits
         * and its undo, nothing is filed or sent (`onSetChange` does not fire), and the whole error still reaches the
         * console. A binding may word it (`adapterFns.closeRefusalText`); without one it is the close's own sentence.
         */
        try {
            adapterFns.closeRoomSession(session, saved, open.room);
        } catch (e) {
            if (!(e instanceof Error)) throw e;
            console.error(`the room session on room ${open.room} was not closed:`, e);
            // ⛓ `now`: nothing re-renders the page after a refusal, so a page whose `say` waits for its render must paint
            say(adapterFns.closeRefusalText?.(e, session, open.session, open.room) ?? e.message, true, { now: true });
            return;
        }
        discardRoom({ closed: true, leftOut: gone.map(({ kind, tile, name }) => ({ kind, tile, name })) });
        stills.clear();
        const said = [...gone.map((ref) => savedWithoutText(open.name, ref, ref.name, WHERE)), ...clashes.map((ref) => ownDoorText(open.name, ref, ref.name))];
        if (said.length === 0) {
            say(`the room session on room ${open.room} was CLOSED into the ${NOUN} — ${open.ops} room `
                + 'edit(s) became ONE `replace-room`');
        }
        render();
        // ⛓ after the render: refilling the exit list has a line of its own when the picked door is gone, and it stood over this one
        if (said.length > 0) say(said.join(' '), true);
        onSetChange?.({ why: 'close' });
    });

    /**
     * ⛓⛓⛓ **N DOCUMENTS, ONE STAMP, ONE PRESS** (§20.6). The substrate's
     * `download` validates, stamps ONCE and hands back its MEMBERS — Seedling's
     * three (the set, the overlay, the `apMappingInvalidation` companion), the
     * maze's two and a sentence about the companion a region library has no
     * reason to emit. Five ops then one press is ONE new id.
     *
     * ⛔ THE ERRORS ARE A **LIST**, through `validateForDownload` — §20.11 #5.
     * The adapter's own download quotes them into one throw, which is right for
     * a module and wrong for a form.
     *
     * ⛔ AND THE PAGE NEVER WRITES `fixtures/` — three browser blobs, like every
     * other download in this arm.
     */
    on('editDownloadSet', () => {
        /**
         * ⛔⛔ **AN OPEN ROOM SESSION WITH EDITS REFUSES THE DOWNLOAD BY NAME.**
         * C2 folded the open room into the download automatically, which was
         * right when the page had exactly ONE write path; a room's edits reach
         * the set through `closeRoomSession` now (ONE `replace-room`), so a
         * download that ignored them would hand somebody a set that is missing
         * work they can see on the canvas — and the stamp would say it is a
         * different set, truthfully, for the wrong reason.
         */
        const open = roomSession();
        if (open && open.gone) {
            setNote(`⛔ NOT DOWNLOADED — ${goneNow(open)}`, true);
            return;
        }
        if (open && open.ops > 0) {
            noteOnOpenRoom((room) => `⛔ NOT DOWNLOADED — room ${room} is open with ${open.ops} unwritten `
                + 'edit(s). Press CLOSE first: that makes them ONE `replace-room` in the '
                + `${NOUN} session, and the download stamps once over everything.`);
            return;
        }
        const check = adapterFns.validateForDownload(session);
        if (!check.ok) {
            const box = $('editSetReportOut');
            if (box) {
                box.innerHTML = '';
                const list = el(doc, 'ul', 'setReport');
                for (const e of check.errors) {
                    list.appendChild(el(doc, 'li', 'bad', `[download] ${e}`));
                }
                box.appendChild(list);
            }
            setNote(`⛔ NOT DOWNLOADED — the ${document.noun} does not validate `
                + `(${check.errors.length} error(s), listed in the REPORT box below)`, true);
            return;
        }
        const out = adapterFns.download(session);
        const indent = indentNow();
        /**
         * ⛓⛓⛓ **ONE BLOB PER MEMBER, ONE READOUT PER MEMBER** (§27.3 #5). The
         * substrate's `download` says WHICH documents one press produces —
         * Seedling's three (set · overlay · the `apMapping` companion), the
         * maze's two and a sentence about the companion it has no reason to
         * emit. ⛔ The mount writes them and NAMES them; it does not know how
         * many there are, which is the whole point of the shape.
         */
        for (const m of out.members) {
            download(m.name, `${JSON.stringify(m.doc, null, indent)}\n`, 'application/json');
            if (m.readout) globalThis[m.readout] = m.doc;
        }
        setNote(`DOWNLOADED ${out.members.map((m) => m.label).join(' · ')} — ONE stamp for `
            + `${out.report.edits} edit(s)`
            + (out.apMappingWhy ? ` ⛓ ${out.apMappingWhy}` : '')
            + (out.report.warnings.length ? ` ⚠ ${out.report.warnings.join(' | ')}` : ''));
        /**
         * ⛓ …AND WHAT IT WROTE IS READABLE. A browser download is a blob and a
         * click; the CLAIM is that the three documents round trip, so they are
         * put where a driver can read them (C2's own reason for `__editorSetOut`).
         */
        render();
        onSetChange?.({ why: 'download' });
    });

    /**
     * ⛓⛓ `rules.json` — through `stringifyLabRulesJson` (`./labRulesText.js`): the MARKING TOOL's own writer,
     * `stringifyRulesJson`, so the bytes this page hands a person are the bytes `region-atlas-compile` would have
     * written for that atlas — except inside the documents a lab world carries (`region_atlas[p]`'s level set and
     * atlas), whose primitive arrays and tile layers go on one line (⚖ the maintainer 2026-12-03; same data).
     *
     * ⛔ AND IT IS DISABLED WITH ITS REASON PRINTED while the graph does not
     * close or the set is invalid — "refuse before export" (§16.4). ⚠ The set
     * and overlay downloads stay OFFERED: a person may want to save work on a
     * graph that does not yet close.
     */
    const rulesBtn = $('editDownloadRules');
    if (rulesBtn) rulesBtn.disabled = true;
    on('editDownloadRules', () => {
        pressScope('__editorSetRulesPresses',
            ['__editorSetRulesOut', '__editorSetRulesBytes']);
        const rep = currentReport() ?? runReport();
        if (!rep.download.rules.allowed) {
            setNote(rep.download.rules.why, true);
            return;
        }
        /**
         * ⛓ THE BYTES ARE THE WRITER'S, and BOTH are put where a driver can read
         * them: the document AND the exact text, so a row can ask node whether
         * they are the same bytes `region-atlas-compile` would have written.
         */
        const text = stringifyLabRulesJson(rep.rules, { indent: indentNow() });
        download('rules.json', text, 'application/json');
        globalThis.__editorSetRulesOut = rep.rules;
        globalThis.__editorSetRulesBytes = text;
        setNote(`DOWNLOADED rules.json — ${rep.report.ap_regions} AP region(s), `
            + `${rep.report.exits} exit(s), ${rep.report.locations} location(s)`);
        /**
         * ⛓ EDITOR v3 E3a — THE SAME FAMILY, THE SAME RULE. This press writes
         * two readout globals and a note and told the page nothing; the SET
         * download beside it always did. ⛔ `render()` here is what makes the
         * notification honest and NOT a second report run: `render` does not
         * touch `#editSetReportOut`, `#editSetReportNote` or the rules button's
         * disabled state — those are `runReport`'s alone.
         */
        render();
        onSetChange?.({ why: 'download' });
    });

    /**
     * ⛓⛓⛓ **"OPEN IN APWORLD EDITOR" — THE SAME DOCUMENT, A DIFFERENT EXIT**
     * (APWorld editor hub, H4c; plan §3 idea 6, *"reverse links everywhere"*).
     *
     * ⛔ **IT HANDS OVER THE REPORT'S `rules`, WHICH IS WHAT THE DOWNLOAD
     * WRITES.** Not a second compile: `runReport` already ran
     * `adapterFns.rulesJsonOf(session, deps, {compileRegionAtlas})`, and a
     * button that compiled again could hand the hub a document that differs
     * from the one the reader is looking at — with no way to notice, because
     * the two never meet.
     *
     * ⛓ THE BYTES ARE NOT STRINGIFIED. The download's blob goes through
     * `stringifyRulesJson` because a person receives a FILE; the hub receives a
     * DOCUMENT and opens an edit session on a clone of it, so a round trip
     * through text here would only be a place for the two to disagree.
     *
     * ⛔ AND THE PAGE OWNS THE PROVENANCE. `apworldEditor.open` is the PAGE's
     * function; this mount does not name a substrate, a page or a URL, and the
     * `source` the hub files the document under is the caller's word.
     */
    const apworldBtn = $('editOpenApworldEditor');
    if (apworldBtn) { apworldBtn.hidden = true; apworldBtn.disabled = true; }
    on('editOpenApworldEditor', () => {
        pressScope('__editorSetApworldPresses',
            ['__editorSetApworldOut', '__editorSetApworldAtlasIds', '__editorSetApworldLevelSetIds']);
        if (!apworldEditor || apworldEditor.available() !== true) {
            setNote('⛔ NOT OPENED — this page has no host to open the APWorld Editor in. '
                + 'A lab page is a standalone document; the editor lives in the app.', true);
            return;
        }
        const rep = currentReport() ?? runReport();
        if (!rep.download.rules.allowed) {
            setNote(rep.download.rules.why, true);
            return;
        }
        /**
         * ⛓ lab-apworld-door-map — **THE ATLAS TRAVELS WITH THE RULES, THROUGH THE BUNDLE'S OWN SEAM.** The rules
         * name their atlas by `region_atlas[p].atlas_id` and carry no body, so the host's Region Map can draw the real
         * map only if the atlas crosses too. `atlasAtDoor` is the call the bundle door makes for its `region-atlas`
         * member (a stamping page returns the stamped copy the rules were compiled from), and `rep` is the same
         * `currentReport() ?? runReport()` both doors read — so the atlas id handed over is ALWAYS the id in the
         * rules handed over, after an edit too (lab-stale-handover). ⛔ A refusal there does NOT stop the hand-off:
         * the rules go over as they always did, with no atlas, and the note says why.
         */
        let atlases = [];
        let atlasWhy = null;
        if (rep.atlas) {
            try {
                atlases = [atlasAtDoor(rep.atlas, rep.rules)];
            } catch (e) {
                if (!(e instanceof Error)) throw e;
                atlasWhy = e.message;
            }
        }
        /**
         * ⛓ lab-apworld-door-play — **AND THE LEVEL SET THE RULES NAME, SO THE SET PLAYS.** The rules name the set
         * their rooms came from (`region_atlas[p].level_set = {set_id, content_hash}`) and carry no body; the player
         * delivers those rooms only when the host HOLDS that exact set. The document is the `level-set` member of the
         * SAME `adapterFns.download(session)` the bundle writes (validated, stamped once), and it travels only when
         * its COMPUTED hash and id are the ones the handed rules name — `labLevelSetVerdicts`, the rule the host
         * applies again before it holds anything — so the page never offers a different version of the set. Asked
         * only when the rules name a set: a door whose rules name none sends `[]`, exactly as before.
         * ⛔ A refusal does NOT stop the hand-off: the rules go over, the player refuses the set by name (slice G).
         */
        let levelSets = [];
        let setWhy = null;
        const setRefs = levelSetRefsNamedBy(rep.rules);
        if (setRefs.length > 0) {
            try {
                const docs = adapterFns.download(session).members
                    .filter((m) => m.kind === 'level-set').map((m) => m.doc);
                const v = labLevelSetVerdicts(docs, rep.rules, { contentHashOf: levelSetContentHash });
                levelSets = v.ok;
                const missing = v.players.filter((p) => !p.carried);
                if (missing.length) {
                    setWhy = [...v.refused.map((r) => r.why),
                        ...missing.map((p) => `no set this page writes is ${JSON.stringify(p.set_id)} @ ${p.content_hash} `
                            + `(player ${p.player})`)].join('; ');
                }
            } catch (e) {
                if (!(e instanceof Error)) throw e;
                levelSets = [];
                setWhy = e.message;
            }
        }
        const sent = apworldEditor.open(rep.rules, atlases, levelSets) === true;
        globalThis.__editorSetApworldOut = rep.rules;
        globalThis.__editorSetApworldAtlasIds = atlases.map((a) => a?.atlas_id ?? null);
        globalThis.__editorSetApworldLevelSetIds = levelSets.map((s) => s.set_id);
        setNote(sent
            ? `OPENED in the APWorld Editor — ${rep.report.ap_regions} AP region(s), `
              + `${rep.report.exits} exit(s), ${rep.report.locations} location(s)`
              + (atlases.length ? ` · with its region atlas ${atlases.map((a) => a.atlas_id).join(', ')}`
                  : ` · no region atlas${atlasWhy ? ` (${atlasWhy})` : ''}`)
              + (levelSets.length ? ` · with its level set ${levelSets.map((s) => s.set_id).join(', ')}` : '')
              + (setWhy ? ` · ⛔ level set NOT carried (${setWhy})` : '')
            : '⛔ NOT OPENED — the host link refused the hand-off.', !sent || setWhy !== null);
        render();
        onSetChange?.({ why: 'handoff' });
    });

    /**
     * ⛓⛓⛓ **THE BUNDLE — ONE PRESS, ONE `.zip`, THE SAME STAMP** (EDITOR v3 E1c,
     * §25; ⚖ the ruling at plan §22.8). A person who has edited a set now walks
     * away with FOUR documents in one file instead of four saves and a folder
     * they have to keep together — and the single `rules.json` is still
     * canonical, still downloadable on its own, still what everything reads.
     *
     * ⛔ **THE MEMBERS ARE THE FOUR DOCUMENTS AND NOTHING ELSE** (§24.12). The
     * `apMapping` companion is NOT one: `apMappingInvalidation` derives it from
     * the set on demand, and its own `reason` field says it is a DERIVED table
     * that can be regenerated per set. It stays a separate blob for the same
     * reason `.chunks.json` is refused as a member — a container that carried
     * everything derivable from its own contents would be describing itself.
     *
     * ⛓ **AND THE IDS ARE THE SEPARATE DOWNLOAD'S IDS.** It goes through the
     * SAME `adapterFns.download(session)` — validated, stamped ONCE — so the
     * ids inside the zip are the ones the separate presses write. §21.9 holds:
     * this is another WAY to press, not another stamp.
     *
     * ⛔ **THE RULES MEMBER IS REFUSED ON THE SAME THREE CONDITIONS**, and the
     * bundle is then written WITHOUT it, saying why — a person may still want to
     * save work on a graph that does not close, which is exactly why the set and
     * overlay downloads stay offered next door. The DERIVED ATLAS travels with
     * the rules or not at all: both are the compile's output, and an atlas
     * beside no rules.json would be half an answer with nothing to say so.
     */
    const bundleBtn = $('editDownloadBundle');
    if (bundleBtn) bundleBtn.disabled = true;
    on('editDownloadBundle', async () => {
        pressScope('__editorSetBundlePresses',
            ['__editorSetBundleOut', '__editorSetBundleKinds']);
        if (typeof loadZip !== 'function') {
            setNote('⛔ NOT BUNDLED — this mount was given no `loadZip`, and nothing here '
                + 'implements a zip container of its own', true);
            return;
        }
        const open = roomSession();
        if (open && open.gone) {
            setNote(`⛔ NOT BUNDLED — ${goneNow(open)}`, true);
            return;
        }
        if (open && open.ops > 0) {
            noteOnOpenRoom((room) => `⛔ NOT BUNDLED — room ${room} is open with ${open.ops} unwritten `
                + 'edit(s). Press CLOSE first: the bundle stamps once over everything, exactly '
                + 'as the download beside it does.');
            return;
        }
        const check = adapterFns.validateForDownload(session);
        if (!check.ok) {
            setNote(`⛔ NOT BUNDLED — the ${document.noun} does not validate `
                + `(${check.errors.length} error(s)): ${check.errors.join(' · ')}`, true);
            return;
        }
        const out = adapterFns.download(session);
        const rep = currentReport() ?? runReport();
        const members = [];
        const notes = [];
        /**
         * ⛔⛔ **A MEMBER KIND `documentBundle` DOES NOT CARRY IS REFUSED BY
         * NAME, AND THE ROSTER IS QUOTED.** `BUNDLE_KINDS` is
         * `rules, level-set, overlay, region-atlas` (`documentBundle.js:66`) —
         * there is no `region-library` and no `ap-mapping` in it. ⛓ A silent
         * drop is the shape this refusal exists to prevent: a person would get
         * a zip that is missing the document they pressed the button for and
         * nothing would say so. E2c adds the fifth kind (§25.12 #1).
         */
        for (const m of out.members) {
            if (BUNDLE_KINDS.includes(m.kind)) {
                members.push({ kind: m.kind, doc: m.doc });
                continue;
            }
            notes.push(`the \`${m.kind}\` document is NOT a member — a bundle carries `
                + `${BUNDLE_KINDS.join(', ')} and nothing else`
                + (m.whyNotMember ? `; ${m.whyNotMember}` : ''));
        }
        if (rep.download.rules.allowed && rep.rules) {
            members.push({ kind: 'rules', doc: rep.rules });
            if (rep.atlas) {
                let atlasMember;
                try {
                    atlasMember = atlasAtDoor(rep.atlas, rep.rules);
                } catch (e) {
                    if (!(e instanceof Error)) throw e;
                    setNote(`⛔ NOT BUNDLED — ${e.message}`, true);
                    return;
                }
                members.push({ kind: 'region-atlas', doc: atlasMember });
            }
        } else {
            notes.push(`no \`rules.json\` member — ${rep.download.rules.bundleWhy ?? rep.download.rules.why}`);
        }
        const indent = indentNow();
        let bytes;
        try {
            bytes = await writeBundle(members, { jszip: await loadZip(), indent });
        } catch (e) {
            setNote(`⛔ NOT BUNDLED — ${e.message}`, true);
            return;
        }
        download(`${bundleId(out)}.zip`, bytes, 'application/zip');
        /**
         * ⛓ …AND WHAT IT WROTE IS READABLE, like every other download on this
         * page (C2's own reason for `__editorSetOut`): the BYTES, so a row can
         * read the zip back in node, and the member kinds, so a row can ask what
         * the press decided without unzipping first.
         */
        globalThis.__editorSetBundleOut = bytes;
        globalThis.__editorSetBundleKinds = members.map((m) => m.kind);
        setNote(`BUNDLED ${bundleId(out)}.zip — ${members.length} member(s) `
            + `(${members.map((m) => m.kind).join(', ')}), ${bytes.length} bytes at indent `
            + `${indent}${indent === 0 ? ' (MINIFIED)' : ''} · ${notes.join(' | ')}`);
        render();
        onSetChange?.({ why: 'download' });
    });

    mine.on($('editSetRuleJson') ?? doc.createElement('textarea'), 'input', checkRuleJson);

    if ($('editSetRoom')) {
        mine.on($('editSetRoom'), 'change', () => {
            selectRoom(Number($('editSetRoom').value));
            render();
        });
    }

    render();
    selectRoom(0);

    return {
        get selected() { return selected; },
        get armedExit() { return armedExit; },
        view,
        render,
        runReport,
        rows: () => rows,
        /**
         * ⛓⛓ **WHICH CELLS THE LAST PAINT BADGED**, one boolean per room, in
         * strip order — a COPY, because a caller that could push into the
         * painter's own array would be a second author of the picture.
         */
        badges: () => [...badgeFlags],
        /**
         * ⛓⛓ EDITOR INTEGRATION W4 — **WHICH SUBSTRATE THE LAST PAINT STAMPED
         * ON EACH CELL**, in strip order, `null` where it stamped none. A COPY,
         * and the PAINTER's own decision rather than a re-derivation from the
         * record — `badges()`' reason, one binding over (trap 722).
         */
        substrates: () => [...substrateFlags],
        applySet,
        selectRoom,
        noteOnOpenRoom,
        /**
         * ⛓ E3 — the MAP, as its last paint left it: `null` with no provider or with the strip shown. Positions are
         * grid cells; `rule` is `canonical` | `sticky` | `unchanged`, `moved` how many rooms the last re-layout moved.
         */
        map: () => (overviewMap && mapOn ? {
            ...overviewMap.state(record()),
            /**
             * ⛓⛓ (lab-map-camera) `zoom`, `frame` and `cells` are AS DRAWN on the canvas: the camera's zoom, the frame
             * at that zoom, each cell's canvas rect. At home they are the provider's own numbers, unconverted.
             * `camera` is the camera itself (`x`, `y`: the FRAME point at the canvas centre), `viewport` the canvas.
             */
            zoom: mapCam && mapEngaged ? mapCam.zoom : overviewMap.state(record()).zoom,
            frame: mapFrame ? (camMoved()
                ? { width: mapFrame.width * mapCam.zoom, height: mapFrame.height * mapCam.zoom }
                : { width: mapFrame.width, height: mapFrame.height }) : null,
            cells: mapFrame ? mapFrame.cells.map((c) => mapRect(c)) : [],
            camera: mapCam ? { x: mapCam.x, y: mapCam.y, zoom: mapCam.zoom, engaged: mapEngaged } : null,
            start: typeof overviewMap.startOf === 'function' ? overviewMap.startOf(record()) : null,
            viewport: mapVp ? { w: mapVp.w, h: mapVp.h } : null,
            picked: disconnectPick ? { room: disconnectPick.room, value: disconnectPick.value } : null,
            /**
             * ⛓ (seedling-map-unreachable) present only with a provider that has `unreachableOf`: the room indices
             * the map marks from the last REPORT, each mark with its cell, and whether that REPORT is `current`,
             * `stale` (the set changed since; nothing is marked) or `none` (REPORT has not run).
             */
            ...(typeof overviewMap.unreachableOf === 'function' ? {
                unreachable: mapMarks.map((m) => m.room),
                unreachableMarks: mapMarks.map((m) => ({
                    room: m.room, partial: m.partial, regions: [...m.regions],
                    cell: mapFrame?.cells[m.room] ? mapRect(mapFrame.cells[m.room]) : null,
                })),
                unreachableReport: reportMarks === null ? 'none'
                    : reportMarks.record === record() ? 'current' : 'stale',
            } : {}),
        } : null),
        report: () => lastReport,
        destroy() {
            view.destroy();
            stills.clear();
            mine.retire('this set editor was replaced by a new one');
        },
    };
}
