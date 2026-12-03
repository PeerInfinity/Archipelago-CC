/**
 * presets/labSetsSection — **THE PRESETS PANEL'S "LAB SETS" SECTION** (document library B6).
 *
 * The library's saved lab sets, newest first; each opens to its versions (number, when, why saved, the set's name and
 * room count), drafts marked, a won't-play draft with its reason. **Load** reads every member of that version BY
 * FINGERPRINT (`get({idKey, docId, contentHash})`, which recomputes the hash) and hands them to the panel's bundle
 * intake (`presetUI.intakeLibraryVersion` → `intakeBundleMembers`, the zip door's own function). Any member not
 * `held` (absent / mismatch / corrupt / unavailable) is named and NOTHING is loaded.
 *
 * ⛓ Fetched RAW by `presetUI._openLabSets` at the section's first open, on either boot. ⛔ So it imports nothing
 *   that holds state (no cache, no event bus, no front): those are the panel's, handed in, so a bundled boot's
 *   caches are the ones written. Its only import is the pure list core.
 * ⛓ Which database: the front's (B5, `levelSetLibrarySource.dbName` ahead of `libraryDbNameOf`). The connection is
 *   closed after every read, so a row that deletes its database is never blocked by this panel.
 * ⛔ No live updates: the list is read when the section opens and on Refresh. Nothing here listens for saves, and a
 *   Load is a press (follow-live is C's).
 * ⛔ GAME-NEUTRAL: no game's words here; what a row says comes from the library (label, substrate, saved_because).
 */
import {
    labSetRowsOf, listStatusOf, loadPlanOf, memberReadsOf, roomCountOf, versionNameOf, whenOf,
} from '../procgenCore/labSetList.js';

/** Class names the in-app rows drive. */
export const LAB_SETS_CONTROLS = Object.freeze({
    refresh: 'lab-sets-refresh',
    db: 'lab-sets-db',
    status: 'lab-sets-status',
    lineages: 'lab-sets-lineages',
    lineage: 'lab-sets-lineage',
    lineageDetails: 'lab-sets-lineage-details',
    version: 'lab-sets-version',
    draft: 'lab-sets-draft',
    rooms: 'lab-sets-rooms',
    block: 'lab-sets-block',
    load: 'lab-sets-load',
    loadStatus: 'lab-sets-load-status',
});
const C = LAB_SETS_CONTROLS;

const STYLE_ID = 'lab-sets-section-style';
const STYLE = `
.lab-sets-section { margin: 6px 0 10px; border: 1px solid #444; border-radius: 4px; padding: 4px 8px; }
.lab-sets-section > summary { cursor: pointer; font-weight: bold; }
.lab-sets-toolbar { display: flex; gap: 8px; align-items: center; margin: 6px 0; font-size: 0.85em; color: #aaa; }
.lab-sets-status { margin: 4px 0; color: #ccc; }
.lab-sets-lineages, .lab-sets-versions { list-style: none; margin: 0; padding: 0; }
.lab-sets-lineage { margin: 4px 0; }
.lab-sets-lineage-details > summary { cursor: pointer; }
.lab-sets-versions { margin: 4px 0 4px 16px; }
.lab-sets-version { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 2px 0; border-top: 1px dotted #333; }
.lab-sets-draft { background: #665500; color: #fff; padding: 0 4px; border-radius: 3px; font-size: 0.8em; }
.lab-sets-block { color: #e8a; font-size: 0.85em; }
.lab-sets-load-status { flex-basis: 100%; font-size: 0.85em; }
.lab-sets-load-status.refused { color: #f88; }
.lab-sets-load-status.loaded { color: #8f8; }
`;

/**
 * @param {object} o
 * @param {object} o.front  the panel's library front (`createLibraryFront`)
 * @param {(version: {docs: Array<{role, doc}>, sourceName: string}) => object} o.intakeVersion  the panel's intake
 * @param {Document} [o.doc]
 */
export function createLabSetsSection({ front, intakeVersion, doc = globalThis.document }) {
    let root = null;
    /** What the list last read, and what the last Load did (a readout for rows). */
    const state = { status: 'idle', line: null, dbName: null, rows: [], lastLoad: null, reads: 0 };
    const roomCounts = new Map(); // `${entry_id}` → count (null: not a set of rooms)

    const el = (tag, cls, text) => {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    };

    function injectStyle() {
        if (doc.getElementById(STYLE_ID)) return;
        const s = el('style');
        s.id = STYLE_ID;
        s.textContent = STYLE;
        doc.head.appendChild(s);
    }

    /** The library, or `{status, why}` when it is not there. Every caller closes the front after. */
    async function openLibrary() {
        const lib = await front.open();
        state.dbName = front.state().dbName ?? (await front.dbName().catch(() => null));
        return lib;
    }

    async function readRows() {
        const lib = await openLibrary();
        if (typeof lib?.inventory !== 'function') return { answer: lib, rows: [] };
        const inv = await lib.inventory();
        if (inv.status !== 'ok') return { answer: inv, rows: [] };
        const entries = new Map();
        for (const l of inv.lineages) {
            const got = await lib.entriesOf(l.lineage_id);
            if (got.status !== 'ok') return { answer: got, rows: [] };
            entries.set(l.lineage_id, got.entries);
        }
        return { answer: inv, rows: labSetRowsOf(inv.lineages, entries) };
    }

    async function refresh() {
        state.status = 'reading';
        render();
        try {
            const { answer, rows } = await readRows();
            state.rows = rows;
            state.status = answer?.status ?? 'unknown';
            state.line = listStatusOf(answer);
        } catch (e) {
            state.rows = [];
            state.status = 'failed';
            state.line = listStatusOf({ status: 'failed', why: `${e?.name ?? 'Error'}: ${e?.message ?? e}` });
        } finally {
            state.reads += 1;
            await front.close();
        }
        render();
        return state;
    }

    /** The room counts of a lineage's versions, read by fingerprint when the lineage is opened. */
    async function countRooms(row) {
        const missing = row.versions.filter((v) => !roomCounts.has(v.entry_id));
        if (!missing.length) return;
        try {
            const lib = await openLibrary();
            if (typeof lib?.get !== 'function') return;
            for (const v of missing) {
                const set = memberReadsOf(v).find((r) => r.role === 'set');
                const got = set ? await lib.get(set.ref) : null;
                roomCounts.set(v.entry_id, got?.status === 'held' ? roomCountOf(got.doc) : null);
            }
        } catch { /* the count is a nicety; Load reads again and names any refusal */ } finally {
            await front.close();
        }
    }

    /** Load = every member by fingerprint, then the panel's intake; any refusal loads nothing. */
    async function load(lineage, v) {
        const name = versionNameOf(lineage.label, v);
        let result;
        if (v.block) {
            result = { ok: false, entry_id: v.entry_id, name, refusals: [v.block.why] };
        } else {
            try {
                const lib = await openLibrary();
                if (typeof lib?.get !== 'function') {
                    result = { ok: false, entry_id: v.entry_id, name, refusals: [listStatusOf(lib)] };
                } else {
                    const reads = [];
                    for (const r of memberReadsOf(v)) {
                        let answer;
                        try { answer = await lib.get(r.ref); } catch (e) { answer = { status: 'failed', why: `${e?.name}: ${e?.message}` }; }
                        reads.push({ ...r, answer });
                    }
                    const plan = loadPlanOf(reads);
                    result = plan.ok ? { ok: true, entry_id: v.entry_id, name, docs: plan.docs.map((d) => d.role) }
                        : { ok: false, entry_id: v.entry_id, name, refusals: plan.refusals };
                    if (plan.ok) {
                        await front.close();
                        // ⛓ F3 — the version loaded is recorded beside its rules (Edit ▸ continues its lineage in the lab)
                        result.put = intakeVersion({ docs: plan.docs, sourceName: name,
                            origin: { lineage_id: lineage.lineage_id, entry_id: v.entry_id } });
                    }
                }
            } catch (e) {
                result = { ok: false, entry_id: v.entry_id, name, refusals: [`${e?.message ?? e}`] };
            } finally {
                await front.close();
            }
        }
        state.lastLoad = result;
        // ⛓ a successful intake replaces the panel's content (the loaded document's page, as a bundle file's does);
        // a refusal stays on the list, beside its version
        const line = root?.querySelector(`.${C.version}[data-entry-id="${cssEscape(v.entry_id)}"] .${C.loadStatus}`);
        if (line && line.isConnected) {
            line.className = `${C.loadStatus} ${result.ok ? 'loaded' : 'refused'}`;
            line.textContent = result.ok ? `Loaded ${name}.` : `NOT loaded — ${result.refusals.join('; ')}`;
        }
        return result;
    }

    /**
     * ⛓ B7 — **LOAD ONE VERSION BY ITS ENTRY ID** (a game panel's "Play it" after an Edit ▸ close). The library is
     * read as the list reads it (`readRows`), and THIS section's own `load` does the rest: the same reads by
     * fingerprint, the same refusals, the same intake. ⛔ It loads exactly `entry_id`, never the lineage's newest.
     */
    async function loadEntry({ lineage_id: lineageId, entry_id: entryId } = {}) {
        let lineage = null;
        let refusal = null;
        try {
            const { answer, rows } = await readRows();
            if (answer?.status !== 'ok') refusal = listStatusOf(answer);
            lineage = rows.find((r) => r.lineage_id === lineageId) ?? null;
        } catch (e) {
            refusal = listStatusOf({ status: 'failed', why: `${e?.name ?? 'Error'}: ${e?.message ?? e}` });
        } finally {
            await front.close();
        }
        const v = lineage?.versions.find((x) => x.entry_id === entryId) ?? null;
        if (!v) {
            state.lastLoad = { ok: false, entry_id: entryId ?? null, name: null,
                refusals: [refusal ?? `the version ${entryId} of lab set ${lineageId} is not in the library`] };
            return state.lastLoad;
        }
        return load(lineage, v);
    }

    function cssEscape(s) {
        return globalThis.CSS?.escape ? globalThis.CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&');
    }

    function versionLine(v) {
        const li = el('li', C.version);
        li.dataset.entryId = v.entry_id;
        if (v.seq !== null) li.dataset.seq = String(v.seq);
        if (v.draft) li.dataset.draft = 'true';
        li.appendChild(el('strong', null, v.draft ? '' : `v${v.seq}`));
        if (v.draft) li.appendChild(el('span', C.draft, 'DRAFT'));
        li.appendChild(el('span', null, whenOf(v.saved_at)));
        li.appendChild(el('span', null, v.saved_because ? `saved: ${v.saved_because}` : ''));
        if (v.label) li.appendChild(el('span', null, v.label));
        const n = roomCounts.get(v.entry_id);
        li.appendChild(el('span', C.rooms, n === undefined || n === null ? '' : `${n} room${n === 1 ? '' : 's'}`));
        const btn = el('button', C.load, 'Load');
        btn.type = 'button';
        if (v.block) {
            btn.disabled = true;
            btn.title = v.block.why;
        }
        li.appendChild(btn);
        if (v.block) li.appendChild(el('span', C.block, v.block.why));
        li.appendChild(el('div', C.loadStatus, ''));
        return { li, btn };
    }

    function lineageLine(row) {
        const li = el('li', C.lineage);
        li.dataset.lineageId = row.lineage_id;
        const det = el('details', C.lineageDetails);
        const counts = `${row.versionCount} version${row.versionCount === 1 ? '' : 's'}`
            + `${row.draftCount ? `, ${row.draftCount} draft${row.draftCount === 1 ? '' : 's'}` : ''}`;
        det.appendChild(el('summary', null,
            `${row.label} — ${counts}${row.substrate ? ` · ${row.substrate}` : ''} · newest ${whenOf(row.latest)}`));
        const list = el('ul', 'lab-sets-versions');
        det.appendChild(list);
        const draw = () => {
            list.replaceChildren();
            for (const v of row.versions) {
                const { li: vl, btn } = versionLine(v);
                btn.addEventListener('click', () => { load(row, v); });
                list.appendChild(vl);
            }
        };
        draw();
        det.addEventListener('toggle', () => {
            if (!det.open) return;
            countRooms(row).then(draw);
        });
        li.appendChild(det);
        return li;
    }

    function render() {
        if (!root || !root.isConnected) return;
        root.replaceChildren();
        const bar = el('div', 'lab-sets-toolbar');
        const btn = el('button', C.refresh, 'Refresh');
        btn.type = 'button';
        btn.disabled = state.status === 'reading';
        btn.addEventListener('click', () => { refresh(); });
        bar.appendChild(btn);
        bar.appendChild(el('span', C.db, state.dbName ? `library: ${state.dbName}` : ''));
        root.appendChild(bar);
        const line = state.status === 'reading' ? 'Reading the library…' : state.line;
        root.appendChild(el('div', C.status, line ?? `${state.rows.length} lab set${state.rows.length === 1 ? '' : 's'}, newest first.`));
        const ul = el('ul', C.lineages);
        for (const row of state.rows) ul.appendChild(lineageLine(row));
        root.appendChild(ul);
    }

    return {
        /** Draw into `node` (the section's body; the panel re-renders it, so this is called at every open). */
        mount(node) {
            root = node;
            injectStyle();
            render();
        },
        refresh,
        load,
        loadEntry,
        /** A readout for rows. */
        state: () => ({ ...state, rows: state.rows.map((r) => ({ ...r })) }),
    };
}
