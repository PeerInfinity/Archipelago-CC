/**
 * procgenCore/labBridge — **THE IN-PAGE HALF OF THE HOSTING CONTRACT, ONCE.**
 * Connect to the host over the existing iframe adapter, route the four
 * host→page events by `iframeId`, publish the page→host ones.
 *
 * CONSTRUCTIVE-MODE arc, slice 4 (the constructive-mode kickoff
 * §3.5). The vocabulary is `labProtocol.js`; this is the transport
 * and the routing, and it is a THIRD file because the two bridges'
 * connect/route/publish bodies were byte-identical apart from four function
 * references. ⚖ §5's ONE OF EVERYTHING: two copies of "which events do I
 * subscribe to and in what order relative to `notifyAppReady`" is exactly the
 * pair that drifts, and the drift is silent (an event published before the
 * iframe subscribes is simply LOST — `feedback_iframe_adapter_gotchas`).
 *
 * ── ⛔⛔ THE ORDER IS THE CONTRACT ─────────────────────────────────────
 *
 *   1. `client.connect()`            — the adapter registers this iframeId
 *   2. `subscribeEventBus` × 4       — the host bus now HAS these events
 *   3. `client.notifyAppReady()`     — the host publishes `iframe:appReady`
 *   4. publish `procgenLab:ready`    — the page's own "I am up and drawn"
 *
 * ⛔ 2 BEFORE 3, ALWAYS. `iframe:appReady` is the host panel's cue to (re)send
 * any `load`/`navigate` it queued before this frame existed; if the
 * subscriptions were not in place first, the resend would arrive at an iframe
 * the adapter does not yet know is listening and vanish — which is the exact
 * failure mutant (b) reproduces on purpose.
 *
 * ⚠ AND 4 IS NOT A DUPLICATE OF 3. `iframe:appReady` says *an* iframe app is
 * up and carries only `{iframeId, timestamp}`; `procgenLab:ready` says *this
 * lab page* is up, names its SUBSTRATE and its URL, and is what a reader (or a
 * browser row) can assert the identity of a frame from.
 *
 * ── ⛓ `levelChanged` IS DERIVED FROM THE WORLD, NOT FROM A CALLER'S CLAIM ──
 *
 * §3.5 says `levelChanged` fires *"on KEPT / edit / load"*. This file does not
 * take that as three call sites: it serialises the page's payload on every
 * announce and publishes when the LEVEL differs from the last one published.
 * Trap 263's law (*"ask the world, not the tool that changed it"*), which the
 * maze page already paid for once: `mazeLab.applyEdit` had to stop trusting
 * the editor's own descriptor because a no-op click was reported as a change.
 * A caller-driven `levelChanged` has the same shape — a page that forgot one
 * of the three sites would go silent with no symptom, and one that called it
 * on every render would flood the host with identical levels.
 *
 * ⛔ NO DOM. The bridge registers no `addEventListener` of its own (the one
 * `message` listener belongs to `AdapterClient`, inside `shared/`), so it adds
 * nothing the pages' lifetime holders would need to see — the pages' law
 * (trap 259: `watchViewer.js`/`mazeLabView.js` may not call `addEventListener`
 * at all) is not weakened by it. `dispose()` exists for symmetry with the
 * host panel's `destroy()` and stops every publish at the source.
 */

import { OPENING_HELD, OPENING_REFUSED, REFUSED_DOCUMENT, REFUSED_ROOM, REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK, createOpeningKeeper } from './labOpening.js';
import {
    LAB_EVENTS, NOT_LOADED, SET_OVER_EDITS, addressedTo, assertLevelChanged, assertLoad, assertNavigate,
    assertOpenInApworldEditor, assertReady, assertRelease, assertRequestState, assertSelectTile,
    assertStateChanged,
} from './labProtocol.js';

/**
 * @param {object} opts
 * @param {'maze'|'seedling'} opts.substrate
 * @param {object} opts.client         a connected-or-connectable AdapterClient
 * @param {string} opts.iframeId       this frame's id (the client's own clientId)
 * @param {object} opts.page           the page adapter — see below
 * @param {(level:string,...a:any[])=>void} [opts.log]
 *
 * `page` is the ONE seam between this file and a substrate's page:
 *   `summary()`  → `{url, source, seed, step, identity, certified, edits, directives}`
 *                  (the page's OWN summary object's fields — never re-derived here)
 *   `payload()`  → the full level payload object, or null before the first draw
 *   `load(payloadObject)`  → the page's ONE reconstruction. Answers (or a promise of) `{refused: <reason>}` when
 *                  the document was NOT taken, a reason of `labOpening.OPENING_REFUSAL_REASONS`; for SEND, `sendWhy` may name the
 *                  word of `labProtocol.SEND_REFUSED_WHYS`. A second argument holds what came beside the document (`send`: SEND was pressed)
 *   `roomOpenRefused(payloadObject)` → optional: the page's own words when a second host's room is refused here
 *   `roomEdits()` → optional: the unwritten edits of the room open on the page
 *   `ownRoomEdits()` → optional: the unwritten edits of a room the PERSON opened there; any refuse a host's room too
 *   `keepOwnWork()` → optional: (a promise of) nothing once the person's own changed document is safe, or
 *                  `{refused: <reason>}` when it is not. Asked before a host's document may replace it
 *   `opening`  → the page's `labOpening` keeper. A page that opens no rooms for a host may leave it out
 *   `navigate(searchString)` → the page's ONE URL reader, no reload
 */
export async function createLabBridge({ substrate, client, iframeId, page, log = () => {} }) {
    let disposed = false;
    /**
     * ⛓ THE LAST LEVEL PUBLISHED, as its serialised form. `null` before the
     * first announce, so the first drawn level always counts as a change.
     */
    let lastLevelJson = null;
    /** ⛓ Which room a host waits for, and how that went. The page marks it; this file begins, releases and reports it. */
    const opening = page.opening ?? createOpeningKeeper();

    const address = () => ({ substrate, iframeId });

    const publish = (event, payload, assert) => {
        if (disposed) return null;
        assert(payload);
        client.publishEventBus(event, payload);
        return payload;
    };

    /**
     * ⛔ THE ROUTING PREDICATE IS `labProtocol.addressedTo`, NOT A LOCAL
     * COMPARISON. Two panels are open; the adapter forwards a host publish to
     * every iframe subscribed to the name, so a frame that did not filter
     * would load the OTHER frame's level and report it as its own.
     */
    const mine = (payload) => addressedTo(payload, iframeId);

    const connected = await client.connect().catch((e) => {
        // ⛔ RAW TRUTH, and the page stays a page. A lab page that could not
        // reach a host is still a working standalone document; it simply has
        // no bridge. The refusal is reported, not swallowed.
        log('error', `procgenLab: connect() refused — ${e.message}`);
        return false;
    });
    if (connected === false) {
        /**
         * ⛓⛓ THE STANDALONE HANDLE ANSWERS EVERY VERB, AND `openInApworldEditor`
         * ANSWERS `false` (H4c). A page with no host has no app to open the hub
         * in — so the button that would call it is HIDDEN, not disabled, and
         * `connected` is what the page reads to decide that. The method exists
         * anyway because a handle that dropped a verb would make every caller
         * write `bridge.x?.()` and turn "there is no host" into "this build is
         * older than that verb".
         */
        return { iframeId, substrate, connected: false, announce() {}, selectTile() {},
            openInApworldEditor() { return false; },
            dispose() { disposed = true; } };
    }

    /* ── 2. SUBSCRIBE, BEFORE notifyAppReady ──────────────────────────── */

    /**
     * The host's loads and navigates, one after the other: a second host's load is judged when the first one is held, not
     * while it arrives, and a navigate that is still running cannot be taken for the one a later document waits for.
     */
    let turns = Promise.resolve();
    const inTurn = (work) => {
        const turn = turns.then(work);
        turns = turn.catch(() => {});
        return turn;
    };
    client.subscribeEventBus(LAB_EVENTS.load, (data) => {
        if (!mine(data)) return undefined;
        assertLoad(data);
        return inTurn(() => takeLoad(data));
    });

    /** ⛓ leave-lab-without-close — NOT TAKEN: one message about the NEW id; the page's own opening is reported as before. */
    const refuseLoad = (data, reason) => {
        if (data.opening) announceState({ id: data.opening.id, state: OPENING_REFUSED, reason });
        announce({ force: true });
    };

    /** ⚖ the maintainer 2026-12-21: a document of the panel's SEND that was not taken. The panel shows it for THAT press. */
    const answerPress = (data, why) => {
        if (data.send !== undefined) announceState(opening.report(), { sendRefused: data.send, sendRefusedWhy: why });
    };

    /** Openings released while their document was still on its way in: nobody waits for them when it is held. */
    const releasedEarly = new Set();

    /**
     * ⚖ the maintainer 2026-12-20: one room at a time (`blocksAnother`), and a person's own room with edits stays too. The
     * other panel's room is asked first; `roomOpenRefused` speaks of that one only.
     */
    const roomInTheWay = (data) => {
        const another = opening.blocksAnother(page.roomEdits?.() ?? 0);
        if (!another && !((page.ownRoomEdits?.() ?? 0) > 0)) return false;
        // ⛓ A room that was removed from its set: its CLOSE would drop the edits, so the page's own sentence says what keeps them
        const gone = page.roomGoneRefused?.(data.payload) === true;
        if (!gone && another) page.roomOpenRefused?.(data.payload);
        refuseLoad(data, gone ? REFUSED_UNSAVED_WORK : REFUSED_ROOM_OPEN);
        return true;
    };

    async function takeLoad(data) {
        if (data.opening && roomInTheWay(data)) return;
        // ⛓ A document nobody waits on has ONE sender, the lab panel's SEND button. It does nothing while another panel
        //   waits, like the page's own load buttons, and says so itself (`procgenLabPanelUI._sendFromBox`)
        if (!data.opening && opening.waits()) {
            if (page.roomGoneRefused?.(data.payload, data.send) === true) answerPress(data, NOT_LOADED);
            refuseLoad(data, REFUSED_ROOM_OPEN);
            return;
        }
        // ⚖ the maintainer 2026-12-20: a person's own changed set is saved before a host's room replaces it, or it stays
        if (data.opening && page.keepOwnWork) {
            const kept = await page.keepOwnWork();
            if (kept?.refused) {
                refuseLoad(data, kept.refused);
                return;
            }
            // ⛓ asked again: a room may have been opened, or edited, while the save was on its way
            if (roomInTheWay(data)) return;
        }
        // ⛓ F3 — the optional `library` reaches the page as a second argument, ONLY when sent (a page that takes
        //   no second argument, the maze lab's, gets the same one-argument call as before)
        // ⛓ F2 — and the optional `original` the same way, ONLY when sent
        const beside = {
            ...(data.library ? { library: data.library } : {}), ...(data.original ? { original: data.original } : {}),
            ...(data.destination ? { destination: data.destination } : {}), ...(data.send !== undefined ? { send: data.send } : {}),
            ...(data.opening ? { opening: data.opening } : {}),
        };
        let answer;
        try {
            answer = await (Object.keys(beside).length ? page.load(data.payload, beside) : page.load(data.payload));
        } catch (e) {
            answerPress(data, NOT_LOADED);
            refuseLoad(data, REFUSED_DOCUMENT);
            throw e;
        }
        if (answer?.refused) {
            answerPress(data, answer.sendWhy ?? (answer.refused === REFUSED_ROOM_OPEN ? SET_OVER_EDITS : NOT_LOADED));
            refuseLoad(data, answer.refused);
            return;
        }
        opening.begin(data.opening && !releasedEarly.delete(data.opening.id) ? data.opening : null);
        /**
         * ⚠ FORCED, for `requestState`'s reason (MEASURED 2026-10-19,
         * region-editor-launch): a host that loads the SAME document again — a
         * second Edit ▸ on a room saved unedited — changed no level, so the
         * page's own announce stayed silent and `labRoomEditor`'s door waited
         * forever for the "holding, no room open" it navigates on. A load is a
         * request, and it is answered.
         */
        announce({ force: true });
    }

    client.subscribeEventBus(LAB_EVENTS.navigate, (data) => {
        if (!mine(data)) return undefined;
        assertNavigate(data);
        return inTurn(() => takeNavigate(data));
    });

    async function takeNavigate(data) {
        try {
            await page.navigate(data.search);
        } finally {
            // ⛓ The page's navigate is over (the room opens inside it), and the opening is still only `held`: its room
            //   did not open. Nobody can CLOSE it, so nothing may go on waiting for it. No timer is involved.
            const now = opening.report();
            if (now?.state === OPENING_HELD) {
                opening.release(now.id);
                announceState({ id: now.id, state: OPENING_REFUSED, reason: REFUSED_ROOM });
                announce();
            }
        }
    }

    client.subscribeEventBus(LAB_EVENTS.release, (data) => {
        if (!mine(data)) return;
        assertRelease(data);
        if (opening.report()?.id === data.opening) opening.release(data.opening);
        else releasedEarly.add(data.opening);
        announce();
    });

    client.subscribeEventBus(LAB_EVENTS.requestState, (data) => {
        if (!mine(data)) return;
        assertRequestState(data);
        // ⚠ FORCED, not conditional: `requestState` is a question, and
        // answering it only when something changed would leave the asker
        // waiting for an event that is never coming.
        announce({ force: true });
    });

    /* ── THE PUBLISHES ────────────────────────────────────────────────── */

    /** ⛓ The small one, with what it says about the opening. `beside`: an optional field of the protocol. */
    function announceState(report, beside = {}) {
        if (disposed) return null;
        const summary = page.summary();
        if (!summary) return null;
        return publish(LAB_EVENTS.stateChanged, {
            ...address(),
            url: summary.url,
            source: summary.source,
            seed: summary.seed,
            step: summary.step,
            identity: summary.identity,
            certified: summary.certified,
            edits: summary.edits,
            directives: summary.directives,
            opening: report,
            ...beside,
        }, assertStateChanged);
    }

    /**
     * ⛓ ONE ENTRY FROM THE PAGE, called from its RENDER. Publishes
     * `stateChanged` every time (it is small and the host mirrors it), and
     * `levelChanged` only when the level, or the opening in its envelope, moved.
     */
    function announce({ force = false } = {}) {
        const state = announceState(opening.report());
        if (!state) return null;

        const payload = page.payload();
        if (payload) {
            const levelJson = JSON.stringify(payload.level ?? payload);
            if (force || levelJson !== lastLevelJson) {
                lastLevelJson = levelJson;
                publish(LAB_EVENTS.levelChanged, { ...address(), payload }, assertLevelChanged);
            }
        }
        return state;
    }

    /** ⛓ A canvas click, in TILE coordinates — the page converted the pixels. */
    function selectTile(tx, ty) {
        return publish(LAB_EVENTS.selectTile, { ...address(), tx, ty }, assertSelectTile);
    }

    /**
     * ⛓⛓⛓ **THE REVERSE LINK** (APWorld editor hub, H4c). The page compiled its
     * own document and wants the app to open it in the APWorld editor.
     *
     * ⛔ THE PAGE COMPILES, THIS FILE ONLY CARRIES. `rules` is whatever the
     * page's own `rulesJsonOf` returned — the same value its `Download
     * rules.json` writes — because a bridge that re-derived a document would be
     * a second answer to *"what does this page hold"* on the far side of a
     * postMessage boundary, where the two answers could never be compared.
     *
     * ⛓ lab-apworld-door-map — `atlases` (default `[]`): the region atlas(es) the page compiled `rules` from, carried
     * the same way, so the host can file them in its `atlasCache` under the id the rules name.
     * ⛓ lab-apworld-door-play — `levelSets` (default `[]`): the level-set document(s) the rules name
     * (`region_atlas[p].level_set`), carried the same way, so the host can hold them for the player as the bundle
     * door does. The HOST checks each one's content hash against the rules before it holds it.
     *
     * @returns {boolean} whether the message went out (`false` = disposed).
     */
    function openInApworldEditor(rules, source, atlases = [], levelSets = []) {
        return Boolean(publish(LAB_EVENTS.openInApworldEditor,
            { ...address(), rules, source, atlases, levelSets }, assertOpenInApworldEditor));
    }

    /* ── 3 + 4. READY ─────────────────────────────────────────────────── */

    client.notifyAppReady();
    publish(LAB_EVENTS.ready, { ...address(), url: page.summary()?.url ?? '' }, assertReady);
    // ⛔ AND THE FIRST STATE WITH IT. A host that mounted before the page drew
    // would otherwise sit on "connected" with an empty status line until the
    // reader pressed something — the page HAS a state at `ready` and saying so
    // costs one small event.
    announce({ force: true });

    log('info', `procgenLab: ${substrate} bridge connected as ${iframeId}`);

    return {
        iframeId,
        substrate,
        connected: true,
        announce,
        selectTile,
        openInApworldEditor,
        dispose() { disposed = true; },
    };
}
