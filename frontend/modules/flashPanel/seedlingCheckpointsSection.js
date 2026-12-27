/**
 * ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan; ⚖ the maintainer 2026-12-04: "New Flash Panel section",
 * "Checkbox, default: play on") — **THE FLASH PANEL'S CHECKPOINTS SECTION**: the table of the room's checkpoints, Resume
 * (+ "then press Play in the Playback Bot", ticked by default), Export… / Import… / Clear checkpoints, and the match
 * readout after a resume. DOM only; the panel (`flashPanelUI`) owns the recorder and the resume.
 *
 * Seedling only (the panel hides the section for another game). On the wasm runtime it reads "JS runtime only" and its
 * buttons are disabled (⚖ "JS now, wasm later").
 * ⛓ seedling-checkpoints-idb (⚖ the maintainer 2026-12-08 Q1 "Keep both"): the table lists the room's RUNS newest first, each
 * under a header row (started at, n arrivals), with a Resume button on every checkpoint row. The picker chooses the run
 * Export… writes (one run per file, the S3 file format).
 * ⛓ seedling-checkpoints-limits (⚖ the maintainer 2026-12-10: "the checkpoint list for each run to be its own collapsible
 * section, collapsed by default"): a run's header row ("▸ Run started … · n arrivals") opens and closes its rows. Every
 * run starts COLLAPSED, the one being recorded or played too. The message line also carries the limits' note ("2 older
 * runs deleted (limit 3)").
 * ⛓ seedling-checkpoints-leftovers (⚖ the maintainer 2026-12-13, "one small slice for all three") — the OPEN runs are
 * STORED (`RUNS_OPEN_STORAGE_KEY`, a JSON array of run ids, like `flashPanel_sections`), so a reload or a remounted
 * panel shows the same runs open. No key = every run collapsed. Read when the section is built; written on every
 * header toggle; pruned to the shown room's runs, but only once its stored runs are READ (`state.loaded !== false`), so
 * a render before the load never wipes it. Switching rooms forgets the other room's open runs, as before.
 */

/** The localStorage key of the open runs (declared in `flashPanel/index.js`'s `storage`). */
export const RUNS_OPEN_STORAGE_KEY = 'flashPanel_checkpointRunsOpen';

/** The page's localStorage, or null where there is none (or reading it throws). */
function pageStorage() {
    try { return globalThis.localStorage ?? null; } catch { return null; }
}

/** The stored open run ids (a JSON array of integers); anything else reads as none open. */
export function readOpenRuns(storage) {
    let v = null;
    try { v = JSON.parse(storage?.getItem?.(RUNS_OPEN_STORAGE_KEY) ?? 'null'); } catch { v = null; }
    return Array.isArray(v) ? v.filter((id) => Number.isInteger(id)) : [];
}

/** Store the open run ids (sorted); a storage that throws keeps the state for this page only. */
export function writeOpenRuns(storage, ids) {
    try { storage?.setItem?.(RUNS_OPEN_STORAGE_KEY, JSON.stringify([...ids].sort((a, b) => a - b))); } catch { /* this page only */ }
}

const BTN = 'background:#e94560;color:#fff;border:none;padding:3px 8px;border-radius:3px;cursor:pointer;font-size:12px;';
const CTL = 'background:#333;color:#e0e0e0;border:1px solid #555;padding:2px 4px;border-radius:3px;';
const CELL = 'padding:1px 6px;border-bottom:1px solid #333;text-align:left;white-space:nowrap;';

/** The table's columns (as the mock): #, arrived at, checks n/N, sphere, clock, match, and the row's Resume. */
export const CHECKPOINT_COLUMNS = Object.freeze(['#', 'arrived at', 'checks', 'sphere', 'clock', 'match', '']);

/** "✓" / "differs (…)" / "—" for one readout field. */
export function verdictText(v, field) {
    if (!v || v.matches === null || v.matches === undefined) return v?.recorded == null ? `${field}: not recorded` : `${field}: …`;
    return v.matches ? `${field} ✓` : `${field} differs`;
}

/** The match readout's one line (and which fields differ). */
export function readoutText(readout) {
    if (!readout) return '';
    const parts = [verdictText(readout.staging, 'staging'), verdictText(readout.request, 'first request'),
        verdictText(readout.target, 'first target')];
    const differ = ['staging', 'request', 'target'].filter((f) => readout[f]?.matches === false);
    const head = differ.length ? `Resumed #${readout.k}: differs (field ${differ.join(', ')})` : `Resumed #${readout.k}`;
    return `${head} — ${parts.join(' · ')}`;
}

/** The row's "match" cell: the readout's verdict for the resumed row (`n` of run `runId`), else "—". */
export function matchCell(readout, n, runId = readout?.runId) {
    if (!readout || readout.k !== n || (readout.runId ?? null) !== (runId ?? null)) return '—';
    const fs = ['staging', 'request', 'target'].map((f) => readout[f]?.matches);
    if (fs.some((v) => v === false)) return 'differs';
    if (fs.every((v) => v === true)) return 'matches ✓';
    return '…';
}

/** The header row's text: the run header behind ▸ (collapsed) or ▾ (open). */
export function runToggleText(run, open) {
    return `${open ? '▾' : '▸'} ${runHeaderText(run)}`;
}

/** A run's header row: "Run started <ISO, to the second> · n arrival(s)". */
export function runHeaderText(run) {
    const at = typeof run?.startedAt === 'string' ? run.startedAt.replace('T', ' ').slice(0, 19) : '?';
    const n = run?.entries?.length ?? 0;
    return `Run started ${at} · ${n} arrival${n === 1 ? '' : 's'}`;
}

const fmtSphere = (s) => (s && typeof s === 'object' ? `${s.integerSphere ?? '?'}.${s.fractionalSphere ?? '?'}` : (s ?? '—'));

/**
 * @param {Document} doc
 * @param {{onResume: (runId: number, k: number, play: boolean) => void, onExport: (runId: number) => void, onImport: (text: string) => void,
 *   onClear: () => void}} handlers
 * @param {{storage?: Storage|null}} [opts] where the open runs are kept (default `localStorage`)
 */
export function buildCheckpointsSection(doc, handlers, { storage = pageStorage() } = {}) {
    const root = doc.createElement('div');
    root.className = 'flash-panel-checkpoints';
    root.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin-top:4px;font-size:12px;';
    root.innerHTML = `
      <div class="flash-panel-ckpt-status" style="color:#aaa;"></div>
      <div style="overflow-x:auto;"><table class="flash-panel-ckpt-table" style="border-collapse:collapse;font-size:11px;">
        <thead><tr>${CHECKPOINT_COLUMNS.map((c) => `<th style="${CELL}color:#aaa;">${c}</th>`).join('')}</tr></thead>
        <tbody></tbody></table></div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
        <label style="display:flex;align-items:center;gap:3px;color:#ccc;"><input type="checkbox" class="flash-panel-ckpt-play" checked /> then press Play in the Playback Bot</label>
      </div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
        <select class="flash-panel-ckpt-pick" style="${CTL}" title="The run Export… writes"></select>
        <button class="flash-panel-ckpt-export" style="${BTN}">Export…</button>
        <button class="flash-panel-ckpt-import" style="${BTN}">Import…</button>
        <button class="flash-panel-ckpt-clear" style="${BTN}">Clear checkpoints</button>
        <input type="file" class="flash-panel-ckpt-file" accept=".json,application/json" style="display:none;" />
      </div>
      <div class="flash-panel-ckpt-readout" style="color:#ccc;white-space:pre-wrap;"></div>
      <div class="flash-panel-ckpt-message" style="color:#e9a045;white-space:pre-wrap;"></div>`;
    const q = (c) => root.querySelector(`.flash-panel-ckpt-${c}`);
    const el = {
        root, status: q('status'), tbody: root.querySelector('tbody'), pick: q('pick'), play: q('play'),
        export: q('export'), import: q('import'), clear: q('clear'), file: q('file'), readout: q('readout'), message: q('message'),
    };
    /** The runs whose rows are shown (by id); every other run is collapsed (the default). Stored (`RUNS_OPEN_STORAGE_KEY`). */
    const open = new Set(readOpenRuns(storage));
    const save = () => writeOpenRuns(storage, open);
    let last = null;
    // one listener for every row's Resume and every run header's toggle (the rows are redrawn at each render)
    el.tbody.addEventListener('click', (ev) => {
        const head = ev.target?.closest?.('.flash-panel-ckpt-run');
        if (head) { setRunOpen(Number(head.dataset.run), !open.has(Number(head.dataset.run))); return; }
        const b = ev.target?.closest?.('.flash-panel-ckpt-resume');
        if (!b || b.disabled) return;
        handlers.onResume?.(Number(b.dataset.run), Number(b.dataset.k), el.play.checked === true);
    });
    el.export.addEventListener('click', () => handlers.onExport?.(Number(el.pick.value)));
    el.clear.addEventListener('click', () => handlers.onClear?.());
    el.import.addEventListener('click', () => el.file.click());
    el.file.addEventListener('change', async () => {
        const f = el.file.files?.[0];
        el.file.value = '';
        if (!f) return;
        let text = '';
        try { text = await f.text(); } catch (err) { el.message.textContent = `Import: the file could not be read — ${err.message}`; return; }
        handlers.onImport?.(text);
    });

    /**
     * @param {{supported: boolean, why?: string, state?: object|null, busy?: boolean, message?: string, resumeWhy?: string|null}} v
     *   `resumeWhy`: why no checkpoint can be resumed now; the buttons are grey, and the status line says it
     */
    function render(v = {}) {
        last = v;
        const { supported, why = '', state = null, busy = false, message, resumeWhy = null } = v;
        const runs = state?.runs ?? [];
        // a deleted run forgets its state — judged only once the room's stored runs are read (a pre-load render keeps it)
        if (state && state.loaded !== false && Array.isArray(state.runs)) {
            const before = open.size;
            for (const id of [...open]) if (!runs.some((r) => r.id === id)) open.delete(id);
            if (open.size !== before) save();
        }
        const total = runs.reduce((n, r) => n + r.entries.length, 0);
        const off = !supported || busy;
        root.dataset.supported = String(!!supported);
        root.dataset.count = String(total);
        root.dataset.runs = String(runs.length);
        el.status.textContent = !supported ? (why || 'JS runtime only')
            : `${total} checkpoint(s) in ${runs.length} run(s) for this room · recording ${state?.recording ? 'on' : 'off'}`
              + (state && state.loaded === false ? ' · reading the stored runs…' : '') + (resumeWhy && total ? ` · ${resumeWhy}` : '');
        const doc = el.tbody.ownerDocument;
        el.tbody.textContent = '';
        for (const run of runs) {
            const isOpen = open.has(run.id);
            const head = doc.createElement('tr');
            head.className = 'flash-panel-ckpt-run';
            head.dataset.run = String(run.id);
            head.dataset.open = String(isOpen);
            head.style.cursor = 'pointer';
            head.title = isOpen ? 'Hide this run\'s checkpoints' : 'Show this run\'s checkpoints';
            const th = doc.createElement('td');
            th.colSpan = CHECKPOINT_COLUMNS.length;
            th.style.cssText = `${CELL}color:#e94560;`;
            th.textContent = runToggleText(run, isOpen);
            head.append(th);
            el.tbody.append(head);
            run.entries.forEach(({ info, record }, i) => {
                const tr = doc.createElement('tr');
                tr.className = 'flash-panel-ckpt-row';
                tr.dataset.run = String(run.id);
                if (!isOpen) tr.style.display = 'none';
                const n = i + 1;
                const cells = [
                    String(n),
                    `L${info?.level ?? record.cp?.ctor?.level ?? '?'} ${info?.region ?? record.ap?.regionId ?? ''}`,
                    `${info?.checks ?? record.ap?.checked?.length ?? '?'}/${info?.total ?? '?'}`,
                    fmtSphere(info?.sphere),
                    info?.clock == null ? 'boot' : String(info.clock),
                    matchCell(state?.readout, n, run.id),
                ];
                for (const c of cells) {
                    const td = doc.createElement('td');
                    td.style.cssText = CELL;
                    td.textContent = c;
                    tr.append(td);
                }
                const td = doc.createElement('td');
                td.style.cssText = CELL;
                const b = doc.createElement('button');
                b.className = 'flash-panel-ckpt-resume';
                b.style.cssText = BTN;
                b.textContent = 'Resume';
                b.dataset.run = String(run.id);
                b.dataset.k = String(n);
                b.disabled = off || !!resumeWhy;
                if (resumeWhy) b.style.opacity = '0.5';
                td.append(b);
                tr.append(td);
                el.tbody.append(tr);
            });
        }
        const keep = el.pick.value;
        el.pick.textContent = '';
        runs.forEach((run) => {
            const o = doc.createElement('option');
            o.value = String(run.id);
            o.textContent = runHeaderText(run);
            el.pick.append(o);
        });
        if (keep && runs.some((r) => String(r.id) === keep)) el.pick.value = keep;
        el.export.disabled = off || runs.length === 0;
        el.pick.disabled = off || runs.length === 0;
        el.import.disabled = off;
        el.clear.disabled = off;
        el.readout.textContent = readoutText(state?.readout);
        if (message !== undefined) el.message.textContent = message;
    }

    /** Open (show the rows of) or collapse one run, and redraw. */
    function setRunOpen(runId, isOpen) {
        if (isOpen) open.add(runId); else open.delete(runId);
        save();
        if (last) render({ ...last, message: undefined });
    }

    return { element: root, el, render, setRunOpen, isRunOpen: (runId) => open.has(runId) };
}
