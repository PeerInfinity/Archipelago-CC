/**
 * procgenLab/procgenLabPanelUI — **THE HOST HALF.** A Golden Layout panel
 * that mounts ONE substrate's lab page in an iframe and speaks
 * `procgenCore/labProtocol.js` to it.
 *
 * CONSTRUCTIVE-MODE arc, slice 4 (the constructive-mode kickoff
 * §3.5, ⚖ rulings 6 + 7). ⛔ The WRAPPER-PANEL pattern
 * (`textAdventureSubstrateWrapperPanel.js` / `jtaSubstrateWrapperPanel.js`) and
 * NOT the generic `iframePanel` URL loader: that panel's job is "load any URL a
 * reader types", and this one's is "this page, this substrate, this
 * vocabulary". The URL conventions are `iframePanelUI.loadIframe`'s, matched
 * deliberately — `?iframeId=`, `&hostOrigin=`, and
 * `iframeAdapterCore.setExpectedOrigin` before the `src` is set.
 *
 * ── ⛔⛔ THE RESEND, AND WHY IT IS THE WHOLE POINT OF `iframe:appReady` ──
 *
 * `eventBus` HAS NO REPLAY. A `procgenLab:load` published before the iframe has
 * subscribed reaches nobody — worse, `eventBus.publish` returns EARLY when the
 * event has no subscribers at all (`eventBus.js:121`), so the send is not even
 * a warning. And the window is real: a panel constructed in the layout's phase
 * 7 is live long before an iframe document has parsed its module graph, so
 * "press SEND right after the app boots" is the ORDINARY case, not a race.
 *
 * ⇒ a `load`/`navigate` with no connected frame is QUEUED, and flushed when
 * `iframe:appReady` names THIS iframeId. `feedback_iframe_adapter_gotchas`'s
 * standing rule (*"have the host subscribe to `iframe:appReady` and publish
 * your initial-state event"*) and `architecture_init_event_races`' mechanism 2
 * (re-publish on ready) — ⛔ not a third catch-up, the second one, applied.
 *
 * ⚠ THE QUEUE IS ONE-DEEP PER VERB and the LAST send wins. A queue that
 * replayed every press would make the panel's SEND button mean "this level,
 * eventually, after those other ones" — and the reader is looking at the last
 * thing they typed.
 *
 * ── ⛓ THE PANEL DOES NOT KNOW WHAT A LEVEL IS ─────────────────────────
 *
 * It moves payloads and mirrors an identity line. ⛔ Nothing here parses a
 * level, re-derives a seed or decides whether a page is certified — the PAGE
 * is the one renderer and the one authority (⚖ ruling 6's reasoning), and a
 * host that started interpreting would be the second test surface per control
 * that ruling exists to refuse.
 */

import eventBus from '../../app/core/eventBus.js';
import {
    LAB_EVENTS, SUBSTRATES, addressedTo, assertLoad, assertNavigate,
    assertOpenInApworldEditor, assertRelease, assertRequestState, labAtlasRefusal, labLevelSetVerdicts, summarizeValue,
} from '../procgenCore/labProtocol.js';
import { putAtlases } from '../procgenCore/atlasCache.js';
import { levelSetCache } from '../procgenCore/levelSetCache.js';
import { fileLevelSets, levelSetContentHash } from '../procgenCore/levelSetReference.js';
import { classifyDocument } from '../presets/documentBundle.js';
import {
    registerAppEventBus, registerLabPanelInstance, unregisterLabPanelInstance,
} from './labRoomEditor.js';
import { LAB_MODULES, SHARED_LAB_MODULE_ID } from './labModules.js';
import { loadRefusedText, sendRefusedText } from './labOpeningTexts.js';
import { OPENING_HELD, OPENING_OPEN } from '../procgenCore/labOpening.js';

/**
 * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE APP'S BUS, REGISTERED WHERE IT IS ALREADY
 * IN THE GRAPH.** `labRoomEditor.js` used to import it for one thing (the
 * default `bus`), and W4 measured what that costs a page that is not the app:
 * importing that module printed `[centralRegistry] CentralRegistry
 * initialized`, because `app/core/eventBus.js` boots the registry. `lab.html`
 * is *"a standalone static page — no frontend, no GL panel, no eventBus"* and
 * now has a reason to import the contract. ⛓ Same inversion as the instance
 * registry one line down: the APP tells the shared module, never the reverse.
 */
registerAppEventBus(eventBus);

/**
 * ⛓ The bus publisher name when the panel has no lab of its own (a test that
 * constructs the base class). A lab panel publishes as its own module.
 */
const MODULE_ID = SHARED_LAB_MODULE_ID;

/**
 * ⛓ THE TWO NAMES THE REVERSE LINK PUBLISHES UNDER (H4c), spelled here rather
 * than imported: `apworldEditor/index.js` is a MODULE with a panel class, an
 * `initialize` and the app `eventBus` in its graph, and this panel importing it
 * for two strings would put the hub's whole module behind every lab panel. The
 * strings are what `procgenPipeline/index.js` and `regionMarkingTool/index.js`
 * already register by hand, for the same reason.
 */
const APWORLD_EDITOR_LOAD_RULES = 'apworldEditor:loadRules';
const APWORLD_EDITOR_PANEL_ID = 'apworldEditorPanel';

/**
 * ⛓ THE TWO PAGES, AND THEIR BOOT QUERY.
 *
 * ⚠ `source=generate` FOR SEEDLING AND NOTHING FOR THE MAZE, and the asymmetry
 * is the two pages' own (slice 3 §10.4): `watch.html` REFUSES to infer its
 * GENERATE arm because that arm spends seconds per press, while `lab.html`
 * defaults to it because a maze solve is milliseconds. ⛔ Neither carries
 * `run=1`: a panel that ran a full ladder the moment the app booted would
 * spend the reader's first seconds on a level nobody asked for.
 */
export const LAB_PAGES = Object.freeze({
    maze: { path: './modules/mazeRoom/lab.html', query: '', title: LAB_MODULES.maze.title },
    seedling: {
        path: './modules/seedlingDemo/watch.html',
        query: 'source=generate',
        title: LAB_MODULES.seedling.title,
    },
});

/**
 * ⛓ A UNIQUE, READABLE iframeId per instance.
 *
 * ⛔ NOT `generateClientId()`'s bare default. `communicationProtocol.generateClientId`
 * is a PASSTHROUGH for a named id, so two panels sharing a name would register
 * as one entry in `iframeAdapterCore.iframes` and the second mount would
 * silently steal the first's window pointer (`feedback_iframe_adapter_gotchas`,
 * the 2026-05-23 entry — one of N substrate panels goes silent with no error).
 * ⚠ And NOT the timestamp-random default either: `allowMultipleInstances` means
 * a reader may open two maze labs, so the id must be unique — but a browser row
 * has to be able to say WHICH FRAME it is asserting about, and
 * `procgenLab-maze-1` is a name a failure message can carry.
 */
let instanceCounter = 0;
export function nextLabIframeId(substrate) {
    instanceCounter += 1;
    return `procgenLab-${substrate}-${instanceCounter}`;
}

/** ⛓ The link a reader clicks to open the frame's CURRENT view in a tab. */
export function standaloneUrlFrom(frameUrl) {
    if (typeof frameUrl !== 'string' || frameUrl === '') return null;
    let url;
    try {
        url = new URL(frameUrl, window.location.href);
    } catch {
        return null;
    }
    /**
     * ⛔ THE ADDRESS COMES OFF. `?iframeId=`/`?hostOrigin=` are how this frame
     * is reached INSIDE the host; a standalone tab carrying them would build an
     * `AdapterClient` pointed at a `window.parent` that is itself, and the page
     * would sit waiting on a handshake nobody is going to answer.
     */
    url.searchParams.delete('iframeId');
    url.searchParams.delete('hostOrigin');
    return url.toString();
}

export class ProcgenLabPanelUI {
    constructor(container, componentState) {
        this.container = container;
        this.componentState = componentState || {};
        /**
         * ⛔ AN UNKNOWN SUBSTRATE REFUSES ON THE PANEL, BY NAME. The
         * alternative — defaulting to the maze — would mount a page the layout
         * did not ask for and report its state under the other one's name.
         */
        /**
         * ⛓ procgen-lab-split: a LAB panel's class carries its substrate
         * (`registerLab.labPanelClass`), so the layout, the phone and the
         * Modules panel's (+) all get the right page with no componentState.
         * `componentState.substrate` is read only for the base class.
         */
        this.substrate = new.target.substrate ?? this.componentState.substrate ?? SUBSTRATES[0];
        this.page = LAB_PAGES[this.substrate] ?? null;
        this.lab = LAB_MODULES[this.substrate] ?? null;
        this.moduleId = this.lab?.moduleId ?? MODULE_ID;
        this.iframeId = nextLabIframeId(this.substrate);

        this.connected = false;
        this.lastState = null;
        this.lastLevel = null;
        /** ⛓ The room each opening sent from here asked for: the page reports an opening by its id alone. */
        this.openingRooms = new Map();
        /** The buttons pressed here so far: a page's word about one SEND is shown only while nothing was pressed after it. */
        this.presses = 0;
        /** ⛓ lab-apworld-door-map — the last door-A hand-over's atlases: `{put: [atlas_id], refused: [{atlas_id, why}]}`. */
        this.lastAtlasHandover = { put: [], refused: [] };
        /**
         * ⛓ lab-apworld-door-play — the last door-A hand-over's level sets: `{put: [{set_id, content_hash}],
         * refused: [{set_id, why}], uncarried: [{player, set_id, content_hash}], evicted: [{set_id, content_hash}]}`.
         */
        this.lastLevelSetHandover = { put: [], refused: [], uncarried: [], evicted: [] };
        /** ⚠ ONE-DEEP, LAST WINS — see the docblock. */
        this.pendingLoad = null;
        this.pendingNavigate = null;
        this._unsubs = [];

        this._buildDom();
        if (this.page) {
            this._subscribe();
            this._mountIframe();
        }
        /**
         * ⛓⛓ EDITOR INTEGRATION W3 — **THIS MOUNT IS REACHABLE BY SUBSTRATE.**
         * `labRoomEditor` needs *the maze one* and `ui:activatePanel` cannot
         * give it that (it matches on `componentType`, which raises the FIRST
         * panel of a type, and a reader may open two maze labs). ⛔ Per
         * MOUNT and dropped in `destroy()`: a remounted panel that kept the old
         * entry would hand a caller an iframe that is already `about:blank`.
         */
        registerLabPanelInstance(this);
        /**
         * ⛔ MEASURED 2026-10-19 (region-editor-launch): closing the tab did NOT
         * call `destroy()` — the panel manager's wrapper calls `onUnmount` only,
         * and this class had none — so a closed lab stayed REGISTERED and
         * `findLabPanel` handed Edit ▸ a panel no longer on screen. Golden
         * Layout's own `destroy` event is what the app's other panels hang it on.
         */
        container?.on?.('destroy', () => this.destroy());
        this._render();
    }

    getRootElement() { return this.rootElement; }

    /**
     * ⛓⛓ BRING THIS PANEL'S TAB FORWARD. ⛔ Through Golden Layout's OWN API and
     * matched on THIS instance's root element, because `ui:activatePanel` takes
     * a `panelId` (the componentType) and raises the first panel of that type,
     * and a reader may open a second lab of the same kind. `ui:activatePanel`
     * is still published, naming this lab's own type: it is what raises the tab
     * on a phone, where there is no GL stack.
     *
     * ⚠ IT MATTERS BEYOND TIDINESS: Golden Layout hides a non-active stack
     * member with `display: none`, and `getBoundingClientRect()` on a hidden
     * element is ALL ZEROS — so an unraised lab is a canvas the page itself
     * refuses to map a click onto (`labView.tileAtPoint`, by name).
     *
     * @returns {boolean} whether a GL stack item was actually activated
     */
    raise() {
        if (this.lab) eventBus.publish('ui:activatePanel', { panelId: this.lab.componentType }, this.moduleId);
        const gl = typeof window !== 'undefined' ? window.goldenLayoutInstance : null;
        const items = gl?.getAllContentItems?.() ?? [];
        const item = items.find((it) => it.isComponent
            && it.element?.contains?.(this.rootElement));
        if (!item?.parent?.isStack) return false;
        item.parent.setActiveComponentItem(item);
        return true;
    }

    onMount(container) {
        if (container && typeof container.setTitle === 'function') {
            container.setTitle(this.page?.title ?? `Procgen Lab — ${this.substrate}?`);
        }
    }

    /* ══════════════════════════════════════════════════════════════════
     * THE DOM
     * ══════════════════════════════════════════════════════════════════ */

    _buildDom() {
        const el = (tag, cls, text) => {
            const n = document.createElement(tag);
            if (cls) n.className = cls;
            if (text !== undefined) n.textContent = text;
            return n;
        };
        this.rootElement = el('div', 'procgen-lab-root');
        this.rootElement.dataset.substrate = this.substrate;
        this.rootElement.dataset.iframeId = this.iframeId;

        if (!this.page) {
            this.rootElement.appendChild(el('div', 'procgen-lab-status bad',
                `procgenLabPanel: componentState.substrate is `
                + `${JSON.stringify(this.substrate)}, not one of [${SUBSTRATES.join(', ')}]. `
                + 'There is no page to mount, so nothing was mounted — a default would have '
                + 'shown one substrate\'s lab under the other one\'s name.'));
            return;
        }

        this.statusEl = el('div', 'procgen-lab-status');
        this.statusEl.dataset.role = 'status';
        this.rootElement.appendChild(this.statusEl);

        const bar = el('div', 'procgen-lab-bar');
        this.openLink = el('a', 'procgen-lab-open', 'open standalone ↗');
        this.openLink.target = '_blank';
        this.openLink.rel = 'noopener';
        this.openLink.dataset.role = 'open-standalone';
        bar.appendChild(this.openLink);

        this.sendButton = el('button', 'procgen-lab-send', 'SEND — load this payload');
        this.sendButton.dataset.role = 'send';
        this.sendButton.onclick = () => this._sendFromBox();
        bar.appendChild(this.sendButton);

        this.takeButton = el('button', 'procgen-lab-take', 'TAKE — the page\'s level');
        this.takeButton.dataset.role = 'take';
        this.takeButton.onclick = () => this._takeIntoBox();
        bar.appendChild(this.takeButton);
        this.rootElement.appendChild(bar);

        this.box = document.createElement('textarea');
        this.box.className = 'procgen-lab-box';
        this.box.dataset.role = 'payload';
        this.box.rows = 4;
        this.box.spellcheck = false;
        this.rootElement.appendChild(this.box);

        this.noteEl = el('div', 'procgen-lab-note');
        this.noteEl.dataset.role = 'note';
        this.rootElement.appendChild(this.noteEl);
    }

    _mountIframe() {
        const origin = window.location.origin;
        const query = this.page.query ? `${this.page.query}&` : '';
        const src = `${this.page.path}?${query}iframeId=${encodeURIComponent(this.iframeId)}`
            + `&hostOrigin=${encodeURIComponent(origin)}`;
        /**
         * ⛔ THE EXPECTED ORIGIN IS SET **BEFORE** THE `src`. `iframePanelUI`
         * does the same and for the same reason: the frame can send its
         * IFRAME_READY the instant it parses, and an adapter that had not yet
         * been told which origin to expect would either drop it or fall back
         * to `'*'` for the life of the connection.
         */
        if (window.iframeAdapterCore?.setExpectedOrigin) {
            let expected = null;
            try {
                expected = new URL(this.page.path, window.location.href).origin;
            } catch { expected = null; }
            window.iframeAdapterCore.setExpectedOrigin(this.iframeId, expected);
        }
        this.iframe = document.createElement('iframe');
        this.iframe.className = 'procgen-lab-iframe';
        this.iframe.setAttribute('title', this.page.title);
        // No sandbox attribute, for the reason written out in
        // textAdventureSubstrateWrapperPanel: same-origin first-party content
        // that must run its own ES module graph needs `allow-scripts
        // allow-same-origin`, which is not a boundary — only a warning.
        this.iframe.src = src;
        this.rootElement.appendChild(this.iframe);
        this.initialSrc = src;
    }

    /* ══════════════════════════════════════════════════════════════════
     * THE BUS
     * ══════════════════════════════════════════════════════════════════ */

    _on(event, handler) {
        eventBus.subscribe(event, handler, this.moduleId);
        // ⛔ TRAP 259's HOST-SIDE TWIN: every subscription is recorded here at
        // registration, so `destroy()` cannot forget one. A hand-written
        // unsubscribe list beside the subscribe calls is the shape that drifts.
        this._unsubs.push(() => eventBus.unsubscribe?.(event, handler, this.moduleId));
    }

    _subscribe() {
        this._on('iframe:appReady', (data) => {
            if (data?.iframeId !== this.iframeId) return;
            this.connected = true;
            /**
             * ⛓⛓⛓ THE RESEND. This is the ONE line mutant (b) removes, and the
             * gate it reddens is "a `load` sent BEFORE the frame connects must
             * still land". See the docblock for why the window is ordinary.
             */
            this._flushPending();
            this._render();
        });
        this._on(LAB_EVENTS.ready, (data) => {
            if (!addressedTo(data, this.iframeId)) return;
            this.connected = true;
            // ⚠ ALSO FLUSHES, and that is not a duplicate of the appReady
            // flush: `iframe:appReady` fires on a RELOAD of the frame too, and
            // `procgenLab:ready` is the only event that says the LAB is up
            // (the substrate named, the URL known). Flushing on both means a
            // frame that came back cannot lose a queued send to whichever
            // signal happened to arrive first. Idempotent: the queue is
            // emptied as it is flushed.
            this._flushPending();
            this._render();
        });
        this._on(LAB_EVENTS.stateChanged, (data) => {
            if (!addressedTo(data, this.iframeId)) return;
            this.lastState = data;
            this.connected = true;
            if (data.sendRefused !== undefined && data.sendRefused === this.presses) this._note(sendRefusedText(data.sendRefusedWhy), true);
            this._render();
        });
        this._on(LAB_EVENTS.levelChanged, (data) => {
            if (!addressedTo(data, this.iframeId)) return;
            this.lastLevel = data.payload;
            this._render();
        });
        this._on(LAB_EVENTS.selectTile, (data) => {
            if (!addressedTo(data, this.iframeId)) return;
            this.lastTile = { tx: data.tx, ty: data.ty };
            this._render();
        });
        /**
         * ⛓⛓⛓ **THE REVERSE LINK, FORWARDED** (APWorld editor hub, H4c). The
         * page compiled its own rules.json and asked the app to open it; this
         * panel is the only thing on the host side of that iframe boundary, so
         * it is the one that can put the document on the app's bus.
         *
         * ⛔ **IT FORWARDS, IT DOES NOT INTERPRET** — the panel's own law one
         * docblock up. Nothing here reads a region, counts a location or
         * decides whether the document is worth opening: `data.rules` goes
         * across verbatim and `data.source` with it, because the PAGE is the
         * authority on both what it compiled and where that came from.
         * ⛓ lab-apworld-door-map — ONE stated interpretation, and it is the
         * bundle door's: each handed atlas is checked (the bundle's region-atlas
         * shape test, and an id the rules name) before it is cached
         * (`_fileAtlases`). The rules are still forwarded verbatim either way.
         *
         * ⛓ TWO EVENTS, IN THIS ORDER, and it is the pipeline's own pair
         * (`procgenPipelineUI.js`): the focus-safe `apworldEditor:loadRules`
         * hands the document over WITHOUT a global `files:jsonLoaded` (which
         * would wake every substrate panel and steal focus), and
         * `ui:activatePanel` then raises the editor. Reversed, the hub would be
         * raised showing whatever it held a moment ago.
         */
        this._on(LAB_EVENTS.openInApworldEditor, (data) => {
            if (!addressedTo(data, this.iframeId)) return;
            /**
             * ⛔⛔ THE REFUSAL IS CAUGHT AND PRINTED, and that is not defensive
             * decoration: `eventBus.publish` wraps every subscriber in a
             * try/catch and LOGS the error (`eventBus.js:151`), so a validator
             * throwing out of this handler would leave the reader pressing a
             * button that does nothing, with the only evidence in a console
             * they are not looking at. ⛓ The panel's own rule for every other
             * refused message (`_note(e.message, true)` on a bad SEND).
             */
            try {
                assertOpenInApworldEditor(data);
            } catch (e) {
                this._note(e.message, true);
                this._render();
                return;
            }
            const atlasNote = this._fileAtlases(data);
            const setNote = this._fileLevelSets(data);
            eventBus.publish(APWORLD_EDITOR_LOAD_RULES,
                { jsonData: data.rules, source: data.source }, this.moduleId);
            eventBus.publish('ui:activatePanel',
                { panelId: APWORLD_EDITOR_PANEL_ID }, this.moduleId);
            this._note(`opened in the APWorld editor — ${data.source}${atlasNote}${setNote}`,
                this.lastAtlasHandover.refused.length > 0 || this.lastLevelSetHandover.refused.length > 0);
            this._render();
        });
    }

    /**
     * ⛓ lab-apworld-door-map — **THE HOST-SIDE WRITER FOR DOOR A.** The rules name their atlas by
     * `region_atlas[p].atlas_id` and carry no body; the page hands the atlas beside them, and this is the one moment
     * the host holds both — exactly the bundle door's moment (`presetUI.loadDocumentFile`). Each atlas goes into the
     * SAME shared `atlasCache` through the SAME `putAtlases`, BEFORE `apworldEditor:loadRules` is published, so the
     * editor's Apply (`files:jsonLoaded` → the Region Map's `hookCtxFor`) finds it.
     *
     * ⛔ **VALIDATED BEFORE THE PUT, AND A REFUSED ATLAS IS NEVER PUT** (put overwrites, so a bad atlas under a good
     * id would shadow the good one). Two checks, both game-neutral: the bundle door's own shape test for a
     * `region-atlas` member (`classifyDocument`), and `labAtlasRefusal` — some player of THESE rules must name that
     * id. A refusal is NAMED in the note and the rules still go over, as they did before atlases travelled.
     *
     * @returns {string} the note's tail
     */
    _fileAtlases(data) {
        const offered = data.atlases ?? [];
        const ok = [];
        const refused = [];
        for (const atlas of offered) {
            const why = classifyDocument(atlas) === 'region-atlas'
                ? labAtlasRefusal(atlas, data.rules)
                : `not a region atlas (the bundle door's test: atlas_id + regions[].region_id): `
                    + `${summarizeValue(atlas)}`;
            if (why) refused.push({ atlas_id: atlas?.atlas_id ?? null, why });
            else ok.push(atlas);
        }
        const put = putAtlases(ok);
        this.lastAtlasHandover = { put, refused };
        return [
            put.length ? ` · region atlas ${put.join(', ')} filed for the Region Map` : '',
            ...refused.map((r) => ` · ⛔ region atlas REFUSED (not cached) — ${r.why}`),
        ].join('');
    }

    /**
     * ⛓⛓ lab-apworld-door-play — **THE HOST-SIDE WRITER FOR DOOR A'S LEVEL SETS.** The rules name the set their rooms
     * came from per player (`region_atlas[p].level_set = {set_id, content_hash}`) and carry no body; the player
     * delivers those rooms only when the host HOLDS that set under that hash (`levelSetReference.heldLevelSetOf`). The
     * page hands the set beside the rules, and each good one goes into the SAME shared `levelSetCache` through the
     * SAME `putLevelSets` the bundle door uses, BEFORE `apworldEditor:loadRules` is published, so the Flash panel's
     * load after Apply finds it.
     *
     * ⛔ **VALIDATED BEFORE THE PUT, AND A REFUSED SET IS NEVER PUT** (put overwrites by `set_id`, so a bad body under a
     * good id would shadow the good one). `labLevelSetVerdicts` with the host's OWN hash (`levelSetContentHash`): the
     * set's COMPUTED content hash and its `set_id` must be the ones some player of THESE rules names — never a hash the
     * document declares about itself. Each player is checked on its own. A refusal is NAMED in the note and the rules
     * still go over (the player then refuses the set by name, slice G).
     * ⛓ `evicted` is what the front's bound pushed out for this put, as versions `{set_id, content_hash}` (B5: the front
     * is keyed by the pair and bounds only UNHELD entries, so a set a running game holds is never among them).
     *
     * @returns {string} the note's tail
     */
    _fileLevelSets(data) {
        const v = labLevelSetVerdicts(data.levelSets ?? [], data.rules, { contentHashOf: levelSetContentHash });
        const { put, evicted } = fileLevelSets(v.ok, levelSetCache);
        const uncarried = v.players.filter((p) => !p.carried)
            .map(({ player, set_id, content_hash }) => ({ player, set_id, content_hash }));
        this.lastLevelSetHandover = { put, refused: v.refused, uncarried, evicted };
        return [
            put.length ? ` · level set ${put.map((r) => r.set_id).join(', ')} held for the player` : '',
            evicted.length ? ` · (the host's set cache let go of ${evicted.map((r) => `${r.set_id} at ${r.content_hash}`).join(', ')})` : '',
            ...v.refused.map((r) => ` · ⛔ level set REFUSED (not held) — ${r.why}`),
        ].join('');
    }

    _publish(event, payload, assert) {
        assert(payload);
        eventBus.publish(event, payload, this.moduleId);
    }

    _address() { return { substrate: this.substrate, iframeId: this.iframeId }; }

    /* ══════════════════════════════════════════════════════════════════
     * THE FOUR VERBS
     * ══════════════════════════════════════════════════════════════════ */

    /** Load a level payload into the frame. Queued while it is not connected. */
    load(payload, { library = null, original = null, destination = null, opening = null, send = null } = {}) {
        // ⛓ F3 — `library` (`{lineageId, parent}`) is labProtocol's optional field, sent only when given
        // ⛓ F2 — `original` (a view-only room's ORIGINAL, beside the document) likewise: absent unless given
        const message = {
            ...this._address(), payload, ...(library ? { library } : {}), ...(original ? { original } : {}),
            ...(destination ? { destination } : {}), ...(opening ? { opening } : {}), ...(send ? { send } : {}),
        };
        assertLoad(message);
        if (!this.connected) {
            this.pendingLoad = message;
            this._note('queued — the frame has not connected yet; it will be sent on '
                + 'iframe:appReady');
            return false;
        }
        this._publishLoad(message);
        return true;
    }

    _publishLoad(message) {
        if (message.opening) this.openingRooms.set(message.opening.id, message.opening.room);
        this._publish(LAB_EVENTS.load, message, assertLoad);
    }

    /** Drive the frame's URL grammar. Queued while it is not connected. */
    navigate(search) {
        const message = { ...this._address(), search };
        assertNavigate(message);
        if (!this.connected) {
            this.pendingNavigate = message;
            return false;
        }
        this._publish(LAB_EVENTS.navigate, message, assertNavigate);
        return true;
    }

    /**
     * Tell the frame that nobody waits for this opening any more. A load still queued for it goes out WITHOUT the
     * opening (the document is still shown, as before). Nothing to tell a frame that is not connected.
     */
    release(opening) {
        if (this.pendingLoad?.opening?.id === opening) delete this.pendingLoad.opening;
        if (!this.connected) return false;
        this._publish(LAB_EVENTS.release, { ...this._address(), opening }, assertRelease);
        return true;
    }

    /** Ask the frame to restate itself. Never queued — it is a question. */
    requestState() {
        if (!this.connected) return false;
        this._publish(LAB_EVENTS.requestState, this._address(), assertRequestState);
        return true;
    }

    _flushPending() {
        // ⛔ NAVIGATE FIRST, THEN LOAD. A navigate re-mounts the arm from the
        // URL, so the other order would run the load and then throw it away.
        if (this.pendingNavigate) {
            const m = this.pendingNavigate;
            this.pendingNavigate = null;
            this._publish(LAB_EVENTS.navigate, m, assertNavigate);
        }
        if (this.pendingLoad) {
            const m = this.pendingLoad;
            this.pendingLoad = null;
            this._publishLoad(m);
        }
    }

    /* ══════════════════════════════════════════════════════════════════
     * THE BUTTONS
     * ══════════════════════════════════════════════════════════════════ */

    _sendFromBox() {
        this.presses += 1;
        // ⚖ the maintainer 2026-12-20 — another panel's room is open here: a load button does nothing, and says so
        const now = this.lastState?.opening;
        // ⛓ …unless that room was removed there: then the page says what keeps its edits
        if ([OPENING_HELD, OPENING_OPEN].includes(now?.state) && !now.gone) {
            const asked = this.openingRooms.get(now.id) ?? 0;
            this._note(loadRefusedText(`room ${now.numbers?.[asked] ?? asked}`), true);
            return;
        }
        let payload;
        try {
            payload = JSON.parse(this.box.value);
        } catch (e) {
            // ⛔ VERBATIM, and the box is not cleared: the reader's text is
            // their work and a panel that ate it on a typo would be the input/
            // readout confusion `resetPageChrome` is careful about one page down.
            this._note(`that is not JSON — ${e.message}`, true);
            return;
        }
        try {
            const sent = this.load(payload, { send: this.presses });
            if (sent) this._note('SENT — the page reconstructs it and reports agreement');
        } catch (e) {
            this._note(e.message, true);
        }
    }

    _takeIntoBox() {
        this.presses += 1;
        if (!this.lastLevel) {
            this._note('nothing to take yet — the page has not reported a level '
                + '(procgenLab:levelChanged)', true);
            return;
        }
        this.box.value = JSON.stringify(this.lastLevel, null, 2);
        this._note('TAKEN — the last level the page reported');
    }

    _note(text, bad = false) {
        if (!this.noteEl) return;
        this.noteEl.textContent = text;
        this.noteEl.classList.toggle('bad', bad);
    }

    /* ══════════════════════════════════════════════════════════════════
     * THE READOUT
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛓ THE STATUS LINE, AS A PURE FUNCTION OF WHAT ARRIVED. Exported shape so
     * a headless test can assert the sentence without a DOM: the panel's whole
     * v1 job is mirroring, and "does it mirror" is the only thing to check.
     */
    statusText() {
        if (!this.page) return 'no such substrate';
        if (!this.connected) return `${this.substrate} · connecting…`;
        const s = this.lastState;
        if (!s) return `${this.substrate} · connected · (the page has not reported a state)`;
        /**
         * ⛔ THREE WORDS, NOT TWO. `null` is CERTIFIED-UNKNOWN — nobody has
         * asked — and `false` is the oracle refusing; a panel that printed
         * "UNCERTIFIED" for both would merge the distinction both pages keep
         * (trap 262) at the last step before a human reads it.
         */
        const cert = s.certified === null ? 'CERTIFIED?' : (s.certified ? 'CERTIFIED' : 'UNCERTIFIED');
        return `${this.substrate} · connected · ${s.identity} · ${cert} · ${s.edits} edit(s)`;
    }

    _render() {
        if (!this.page) return;
        this.statusEl.textContent = this.statusText();
        /**
         * ⛔ FROM THE LAST `stateChanged`, NOT FROM `initialSrc`. The page
         * rewrites its own bar on every press (its ONE writer), so the initial
         * src stops naming what the frame is showing at the first STEP — and
         * "open standalone" that opened the run BEFORE the one on screen would
         * be the layout-consistency payoff pointing at the wrong level.
         */
        const href = standaloneUrlFrom(this.lastState?.url ?? '');
        if (href) {
            this.openLink.href = href;
            this.openLink.removeAttribute('aria-disabled');
        } else {
            this.openLink.removeAttribute('href');
            this.openLink.setAttribute('aria-disabled', 'true');
        }
    }

    destroy() {
        if (this._destroyed) return;
        this._destroyed = true;
        // ⛔ FIRST, and before the iframe goes to `about:blank`: a room editor
        // that resolved this instance a line later would address a dead frame.
        unregisterLabPanelInstance(this);
        for (const off of this._unsubs) {
            try { off(); } catch { /* the bus may already be gone */ }
        }
        this._unsubs = [];
        if (this.iframe) {
            if (window.iframeAdapterCore?.unregisterIframe) {
                window.iframeAdapterCore.unregisterIframe(this.iframeId);
            }
            this.iframe.src = 'about:blank';
            this.iframe = null;
        }
        if (this.rootElement?.parentNode) {
            this.rootElement.parentNode.removeChild(this.rootElement);
        }
        this.rootElement = null;
    }
}
