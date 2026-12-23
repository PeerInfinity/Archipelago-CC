/**
 * watchLibrary — THE SEEDLING LAB SAVES INTO THE DOCUMENT LIBRARY BY ITSELF (document library B3).
 *
 * ⛓ Loaded DYNAMICALLY by `watchViewer.js` at the first save (an edit or a save point) or the first
 * press of "Recent sets", so a page that never saves fetches nothing new and `dist/bundle.js` carries
 * none of it (study §7). Nothing here runs at boot and nothing restores on reload: a fresh lab opens
 * clean, as before.
 *
 *   · SAVES go to ONE module worker per page (`watchLibraryWorker.js`), created at the first save:
 *     a save point on the vanilla 116 is ~650 ms of report + stamp + canonicalise + hash, which the
 *     page's main thread must not carry (js-22 L3). The page only clones the record into the message.
 *     Without a module worker the same engine runs in-process.
 *   · THE DRAFT DEBOUNCE, the lineage and the status sentences are `watchLibraryCore.js`'s.
 *   · A PAGE HIDE flushes a pending draft at once (`visibilitychange` → hidden, and `pagehide`; js-22 L4).
 *   · A FULL STORAGE raises the app's storage banner in this page (`reportLibraryWriteFailure` →
 *     `showQuotaNotice`), and the status says "NOT saved — storage full". The session and every download
 *     are untouched: the library is beside the download, never in it.
 *   · "RECENT SETS" (in the LOAD box) lists the lineages (`inventory` + `entriesOf`) and opens a chosen
 *     version or draft by FINGERPRINT (`get({idKey, docId, contentHash})`); a non-`held` answer is shown
 *     by name, never a fallback. It loads through the page's own LOAD door (`takeLevelSet`). It creates
 *     no database: with none (`libraryDatabaseExists` false) it says "nothing saved yet".
 *
 *   · B5 ⚖ Q2 "Warn only if unsaved": the browser's "Leave site?" box is armed only while a draft waits
 *     out its debounce or a save is on its way (`out.draftPending || out.inFlight > 0`), and disarmed
 *     the moment it lands (`createLeaveGuard`). `__labLibrary.leaveArmed` says which.
 *   · B5 ⚖ Q3 "Ask once, at first save": `navigator.storage.persist()` once per page load, at the first
 *     save that lands (`createPersistOnce`); the answer is the line under the status
 *     (`#editLibraryPersist`) and `__labLibrary.persist`. A refusal or a throw changes nothing else.
 */
import {
    classifyWhy, createDraftScheduler, createLeaveGuard, createPersistOnce, libraryDbNameOf, LIBRARY_PAGE, newTabId,
    openPlanOf, readRefusalOf, recentRowsOf, statusLineOf, handedLineageVerdict,
} from './watchLibraryCore.js';

/**
 * ⛓ B4 — WHICH LAB THIS PAGE IS (`profile`). The writer is lab-neutral; a lab names its page, its substrate word,
 * the banner's owner, its worker and its in-process engine. The Seedling lab's are the defaults, so `watch.html`
 * passes nothing and writes exactly what it wrote before. One profile per page load (one lab per page), fixed by
 * the first `createLabLibrary`. `banner` (optional): `() => Promise<[storageQuota module, quotaNotice module]>`,
 * the app's storage banner, which the PAGE names (`watchViewer.js` passes it; the maze lab has none).
 */
export const SEEDLING_LIBRARY_PROFILE = Object.freeze({
    page: LIBRARY_PAGE,
    owner: 'Seedling lab',
    workerUrl: () => new URL('./watchLibraryWorker.js', import.meta.url),
    workerName: 'seedling-lab-library',
    engine: () => import('./watchLibraryEngine.js'),
});
let profile = SEEDLING_LIBRARY_PROFILE;

/** Per page load (study §4): every save of this page carries it. */
const TAB_ID = newTabId();
let dbName = null;
/** The database this page uses, fixed at its first use (the seam is read once per page load). */
export function libraryDbName() {
    dbName ??= libraryDbNameOf({
        search: globalThis.location?.search ?? '',
        webdriver: globalThis.navigator?.webdriver === true,
        tabId: TAB_ID,
    });
    return dbName;
}
const source = () => ({ page: profile.page, tab_id: TAB_ID });

/** The readout a driver reads (`window.__labLibrary`). */
const readout = () => {
    globalThis.__labLibrary ??= {
        dbName: libraryDbName(), tabId: TAB_ID, transport: null, status: null, saves: [], inFlight: 0,
        draftPending: false, recent: null, opened: null, leaveArmed: false, persist: null,
    };
    return globalThis.__labLibrary;
};

/* ── B5: the leave warning (⚖ Q2) and the one persistence request (⚖ Q3), per page load ── */

const leave = createLeaveGuard({ win: globalThis });
/** Re-arm or disarm "Leave site?" from what is unsaved NOW (call after every change to it). */
function syncLeave() {
    const out = readout();
    out.leaveArmed = leave.update(out.draftPending === true || out.inFlight > 0);
}
const persistOnce = createPersistOnce({ storage: globalThis.navigator?.storage });
async function askPersist(statusEl) {
    const first = !persistOnce.asked;
    const answer = await persistOnce.ask();
    if (!first) return;
    readout().persist = answer;
    const doc = globalThis.document;
    if (!doc || !statusEl?.parentNode) return;
    let line = doc.getElementById('editLibraryPersist');
    if (!line) {
        line = doc.createElement('div');
        line.id = 'editLibraryPersist';
        statusEl.insertAdjacentElement('afterend', line);
    }
    line.className = answer.status === 'granted' || answer.status === 'already' ? 'note' : 'note bad';
    line.textContent = answer.line;
}

/* ── the transport: one worker per page ─────────────────────────────── */

let transport = null;

function makeTransport(schemas) {
    if (transport) return transport;
    if (typeof globalThis.Worker === 'function') {
        try {
            const w = new globalThis.Worker(profile.workerUrl(), { type: 'module', name: profile.workerName });
            let next = 1;
            let dead = null;
            const waiting = new Map();
            const fail = (why) => {
                dead = why;
                for (const res of waiting.values()) res({ status: 'failed', why });
                waiting.clear();
            };
            w.onmessage = (ev) => {
                const { id, answer } = ev.data ?? {};
                const res = waiting.get(id);
                waiting.delete(id);
                res?.(answer);
            };
            w.onerror = (ev) => {
                ev.preventDefault?.();
                fail(`the library worker failed: ${ev.message || 'it did not load'}`);
            };
            w.postMessage({ type: 'init', dbName: libraryDbName(), schemas, source: source() });
            transport = {
                kind: 'worker',
                send(msg) {
                    if (dead) return Promise.resolve({ status: 'failed', why: dead });
                    const id = next++;
                    return new Promise((resolve) => {
                        waiting.set(id, resolve);
                        try {
                            w.postMessage({ ...msg, id });
                        } catch (e) {
                            waiting.delete(id);
                            resolve({ status: 'failed', why: `the set could not be sent to the library worker: ${e?.name}: ${e?.message}` });
                        }
                    });
                },
            };
            return transport;
        } catch { /* no module worker here: in-process below */ }
    }
    const engine = profile.engine()
        .then((m) => m.createLibraryEngine({ dbName: libraryDbName(), schemas, source: source() }));
    transport = {
        kind: 'in-process',
        async send(msg) {
            const e = await engine;
            if (msg.type === 'start') {
                await e.start(msg);
                return { status: 'started' };
            }
            return e.save(msg);
        },
    };
    return transport;
}

/* ── the storage banner (the app's, shown in THIS document) ─────────── */

let quotaModules = null;
async function reportFailure(answer) {
    try {
        return await raiseBanner(answer);
    } catch {
        // the banner's modules did not load: the status still says what happened
        return /^(QuotaExceededError|NS_ERROR_DOM_QUOTA_REACHED)\b/.test(answer.why ?? '');
    }
}
async function raiseBanner(answer) {
    // ⛔ B4: the banner's modules are the PAGE's to name (`profile.banner`), never this writer's: a literal import of
    // `frontend/app/` here would sit in the import graph of every lab that loads the writer, and the maze lab's gate
    // holds that graph to ZERO app modules (`check-maze-lab.mjs`). No banner → the status line alone says it.
    if (typeof profile.banner !== 'function') throw new Error('this lab shows no storage banner');
    quotaModules ??= profile.banner().then(([q, n]) => {
        q.onStorageWriteFailure((notice) => n.showQuotaNotice(notice, {
            onOpen: () => {
                const el = globalThis.document?.getElementById('editLibraryStatus');
                if (el) el.textContent += ' — the Storage panel is in the app (Panels ▸ Storage): it lists the saved sets and can clear old ones';
            },
        }));
        return q;
    });
    const q = await quotaModules;
    return q.reportLibraryWriteFailure({
        why: answer.why, owner: profile.owner, database: libraryDbName(),
    }) !== null;
}

/* ── the writer, one per set arm ────────────────────────────────────── */

/**
 * @param {object} o
 * @param {object} o.lifetime   the arm's lifetime (listeners ride it; its retirement flushes a pending draft)
 * @param {object} o.schemas    `{rulesSchema, levelSetSchema, atlasSchema}` — the ones the page fetched
 * @param {Function} o.getRecord  `() => record|null` — the set session's record NOW
 * @param {object} o.statusEl   where the status sentence goes (`#editLibraryStatus`)
 * @param {object} [o.session]  `{lineageId, parent}` of the session already open
 * @param {Function} [o.onLanded]  `(session, record, answer)` after a save that landed; `session` is the object given here
 *   or to `startSession`, so a page can tell which of its sessions the record belongs to
 * @param {object} [o.profile]  B4: the lab (`SEEDLING_LIBRARY_PROFILE` by default); fixed by the first call per page
 */
export function createLabLibrary({ lifetime, schemas, getRecord, statusEl, session = {}, onLanded = null, profile: lab = null }) {
    if (lab && transport === null) profile = lab;
    const out = readout();
    const send = (msg) => makeTransport(schemas).send(msg);
    out.transport = makeTransport(schemas).kind;
    let record = getRecord;
    let current = session;
    /** The last record sent to the library, and its answer to come. A failed one is forgotten, so it is sent again. */
    let sent = null;

    const show = (answer, quota) => {
        const text = statusLineOf(answer, { quota });
        out.status = text;
        if (statusEl) {
            statusEl.textContent = text;
            statusEl.className = answer.status === 'saved' ? 'note' : 'note bad';
        }
    };

    const save = (kind, savedBecause, why, at = null) => {
        const rec = at ?? record();
        if (!rec) return Promise.resolve(null);
        const mine = { record: rec, done: null };
        sent = mine;
        const failed = () => { if (sent === mine) sent = null; };
        mine.done = saveRecord(rec, current, kind, savedBecause, why).then((answer) => {
            if (answer.status !== 'saved') failed();
            return answer;
        }, (e) => { failed(); throw e; });
        return mine.done;
    };
    const saveRecord = async (rec, forSession, kind, savedBecause, why) => {
        const failNext = globalThis.__labLibraryFailNext ?? null;
        globalThis.__labLibraryFailNext = null;
        out.inFlight += 1;
        syncLeave();
        let answer;
        // ⛓ L3: what the PAGE pays is the clone into the message; the save itself is the worker's.
        const t0 = globalThis.performance.now();
        const pending = send({ type: 'save', record: rec, kind, savedBecause, failNext });
        const mainMs = globalThis.performance.now() - t0;
        try {
            answer = await pending;
        } finally {
            out.inFlight -= 1;
            syncLeave();
        }
        const quota = answer.status === 'failed' ? await reportFailure(answer) : false;
        out.saves.push({ why, kind, ...answer, quota, status_line: statusLineOf(answer, { quota }), main_ms: mainMs });
        show(answer, quota);
        if (answer.status === 'saved') onLanded?.(forSession, rec, answer);
        // ⚖ Q3 — the first save that LANDS asks once; its answer never changes this save's.
        if (answer.status === 'saved') void askPersist(statusEl);
        return answer;
    };

    const drafts = createDraftScheduler({
        setTimer: (fn, ms) => globalThis.setTimeout(fn, ms),
        clearTimer: (t) => globalThis.clearTimeout(t),
        write: () => {
            out.draftPending = false;
            save('draft', null, 'op');
            syncLeave();
        },
    });
    const flush = () => drafts.flush();

    lifetime.on(globalThis.document, 'visibilitychange', () => {
        if (globalThis.document.visibilityState === 'hidden') flush();
    });
    lifetime.on(globalThis, 'pagehide', flush);
    lifetime.onRetire(flush);

    send({ type: 'start', lineageId: session.lineageId ?? null, parent: session.parent ?? null });

    return {
        /** `onSetChange`'s `why`. Save points save now; an edit schedules the draft. */
        changed(why, at = null) {
            const c = classifyWhy(why);
            if (c === null) return null;
            if (c.kind === 'draft') {
                drafts.edited();
                out.draftPending = true;
                syncLeave();
                return null;
            }
            drafts.savePoint();
            out.draftPending = false;
            const saving = save('version', c.savedBecause, why, at);
            syncLeave();
            return saving;
        },
        /** A new set was loaded: the old session's pending draft is written first, then the new lineage. */
        startSession(next = {}, getRec = record) {
            const { lineageId = null, parent = null } = next;
            flush();
            record = getRec;
            current = next;
            return send({ type: 'start', lineageId, parent });
        },
        flush,
        /** The answer to the last record sent (`null` with none on its way, or after a failed one). */
        landing: () => sent?.done ?? Promise.resolve(null),
        /**
         * Save exactly `rec` as the draft NOW, in place of a pending one: `true` once it is in the library. A record
         * already on its way (a CLOSE, the last draft) is not sent twice.
         */
        async keep(rec) {
            drafts.savePoint();
            out.draftPending = false;
            const saving = sent?.record === rec ? sent.done : save('draft', null, 'replaced', rec);
            syncLeave();
            return (await saving)?.status === 'saved';
        },
    };
}

/* ── "Recent sets" ──────────────────────────────────────────────────── */

let libModules = null;
const loadLibModules = () => (libModules ??= Promise.all([
    import('../procgenCore/documentLibrary.js'),
    import('../procgenCore/documentLibraryIdb.js'),
]));

/** The last press of "Recent sets…" per list element: an older reading of the same list is outdated. */
const lastReading = new WeakMap();

/**
 * List the library's sets into `listEl`, with an Open per version and per draft. Pressed again while it reads, the LAST press
 * decides: an outdated reading writes nothing any more (list, note, `__labLibrary.recent`) and closes its connection.
 * @param {{lifetime: object, listEl: object, noteEl: object, onOpen: Function, doc?: object}} o
 *   `onOpen({set, overlay, lineageId, parent, draft})` loads through the page's LOAD door → boolean
 * @returns {Promise<object[]|null|undefined>} the rows listed (`[]`: nothing saved yet), `null` when the library can't be read,
 *   `undefined` from an outdated reading, which says nothing about the library
 */
export async function showRecentSets({ lifetime, listEl, noteEl, onOpen, doc = globalThis.document }) {
    // ⛔ before the first await: the press is what counts, not when its modules have loaded
    const reading = {};
    lastReading.set(listEl, reading);
    const outdated = () => lastReading.get(listEl) !== reading;
    const out = readout();
    const [{ createDocumentLibrary }, { createIdbBackend, libraryDatabaseExists }] = await loadLibModules();
    if (outdated()) return undefined;
    listEl.textContent = '';
    const say = (text, bad = false) => {
        noteEl.textContent = text;
        noteEl.className = bad ? 'note bad' : 'note';
    };
    const name = libraryDbName();
    const exists = await libraryDatabaseExists(name);
    if (outdated()) return undefined;
    if (exists === false) {
        out.recent = [];
        say('Recent sets: nothing saved yet in this browser');
        return [];
    }
    const backend = createIdbBackend({ dbName: name });
    const lib = createDocumentLibrary({ backend });
    try {
        const inv = await lib.inventory();
        if (outdated()) return undefined;
        if (inv.status !== 'ok') {
            out.recent = null;
            say(`Recent sets: library ${inv.status} (${inv.why})`, true);
            return null;
        }
        const byLineage = new Map();
        for (const l of inv.lineages) {
            const e = await lib.entriesOf(l.lineage_id);
            if (outdated()) return undefined;
            byLineage.set(l.lineage_id, e.status === 'ok' ? e.entries : []);
        }
        const rows = recentRowsOf(inv.lineages, byLineage);
        out.recent = rows.map((r) => ({
            lineage_id: r.lineage_id, label: r.label, versions: r.versions,
            newest: r.newest ? { entry_id: r.newest.entry_id, seq: r.newest.seq } : null,
            drafts: r.drafts.map((d) => ({ entry_id: d.entry_id, wontPlay: d.wontPlay, mine: d.tab_id === TAB_ID })),
        }));
        say(rows.length ? `Recent sets: ${rows.length} set(s) in this browser` : 'Recent sets: nothing saved yet in this browser');
        for (const r of rows) {
            const line = doc.createElement('div');
            line.className = 'line recentSet';
            line.dataset.lineage = r.lineage_id;
            const label = doc.createElement('span');
            label.textContent = `${r.label} — ${r.versions} version(s)`;
            line.appendChild(label);
            const openBtn = (text, entry) => {
                const b = doc.createElement('button');
                b.type = 'button';
                b.textContent = text;
                b.dataset.entry = entry.entry_id;
                // ⛔ through the arm's lifetime, like every listener of this page (`watchLifetime.test.js`)
                lifetime.on(b, 'click', () => openEntry(entry, r.lineage_id, say, onOpen));
                line.appendChild(b);
            };
            if (r.newest) openBtn(`Open version ${r.newest.seq}`, { ...r.newest, draft: false });
            for (const d of r.drafts) {
                openBtn(`Open DRAFT${d.tab_id === TAB_ID ? '' : ' (another tab)'}${d.wontPlay ? ` — won't play: ${d.wontPlay}` : ''}`,
                    { ...d, draft: true });
            }
            listEl.appendChild(line);
        }
        return rows;
    } finally {
        await backend.close();
    }
}

/**
 * ⛓⛓ F3 — **THE HAND-OVER'S NAMED VERSION, CHECKED IN THIS PAGE'S OWN LIBRARY** (`libraryDbName()`, the database its
 * writer and "Recent sets" use, read without fixing it). `{ok: true, lineageId, parent, seq, label}` when the entry is here, in that lineage,
 * numbered, and its set member is the handed set; else `{ok: false, why}` (`handedLineageVerdict`). Never throws.
 * @param {{lineageId: string, parent: string}} library  `procgenLab:load`'s `library`
 * @param {string|null} setHash  the handed set's verified `provenance.content_hash`
 */
export async function checkHandedLineage({ lineageId, parent }, setHash) {
    let backend = null;
    let answer;
    try {
        const [{ createDocumentLibrary }, { createIdbBackend }] = await loadLibModules();
        // ⛔ READ, NOT FIXED: `libraryDbName()` fixes the page's database at its first use, and a hand-over arrives
        //   BEFORE the room navigate that may carry `?libraryDb=` — fixing it here would send the writer elsewhere.
        backend = createIdbBackend({ dbName: dbName ?? libraryDbNameOf({
            search: globalThis.location?.search ?? '',
            webdriver: globalThis.navigator?.webdriver === true,
            tabId: TAB_ID,
        }) });
        answer = await createDocumentLibrary({ backend }).getEntry(parent);
    } catch (e) {
        answer = { status: 'unavailable', why: `${e?.name ?? 'Error'}: ${e?.message ?? e}` };
    } finally {
        try { await backend?.close(); } catch { /* the verdict stands */ }
    }
    return handedLineageVerdict(answer, { lineageId, parent, setHash });
}

async function openEntry(entry, lineageId, say, onOpen) {
    const out = readout();
    const [{ createDocumentLibrary }, { createIdbBackend }] = await loadLibModules();
    const plan = openPlanOf(entry, lineageId);
    if (!plan.set) {
        say(`NOT opened — entry ${entry.entry_id} has no set member`, true);
        return false;
    }
    const backend = createIdbBackend({ dbName: libraryDbName() });
    const lib = createDocumentLibrary({ backend });
    try {
        const set = await lib.get(plan.set);
        if (set.status !== 'held') {
            out.opened = { entry_id: entry.entry_id, refused: readRefusalOf('set', plan.set, set) };
            say(out.opened.refused, true);
            return false;
        }
        let overlay = null;
        if (plan.overlay) {
            const o = await lib.get(plan.overlay);
            if (o.status !== 'held') {
                out.opened = { entry_id: entry.entry_id, refused: readRefusalOf('overlay', plan.overlay, o) };
                say(out.opened.refused, true);
                return false;
            }
            overlay = o.doc;
        }
        /**
         * ⛓ B4 — any OTHER document member (a maze WORLD's part documents, named by their bundle kind) is read the
         * same way, by fingerprint, and handed over beside the set. A Seedling version has none (its members are
         * set / overlay / rules / atlas), so its Open reads exactly what it read before.
         */
        const others = [];
        for (const m of entry.members ?? []) {
            if (['set', 'overlay', 'rules', 'atlas'].includes(m.role)) continue;
            const ref = { idKey: m.id_key ?? null, docId: m.doc_id ?? null, contentHash: m.content_hash };
            const got = await lib.get(ref);
            if (got.status !== 'held') {
                out.opened = { entry_id: entry.entry_id, refused: readRefusalOf(m.role, ref, got) };
                say(out.opened.refused, true);
                return false;
            }
            others.push({ role: m.role, doc: got.doc });
        }
        const ok = onOpen({
            set: set.doc, overlay, lineageId: plan.lineageId, parent: plan.parent, draft: plan.draft,
            ...(others.length ? { others } : {}),
        }) !== false;
        out.opened = ok
            ? { entry_id: entry.entry_id, lineage_id: plan.lineageId, parent: plan.parent, draft: plan.draft,
                set_id: plan.set.docId, content_hash: plan.set.contentHash }
            : { entry_id: entry.entry_id, refused: 'the LOAD door refused it (see the status line)' };
        if (ok) say(`OPENED ${plan.draft ? 'DRAFT' : 'version'} ${entry.seq ?? ''} of this set from the library (${plan.set.docId})`.replace('  ', ' '));
        return ok;
    } finally {
        await backend.close();
    }
}
