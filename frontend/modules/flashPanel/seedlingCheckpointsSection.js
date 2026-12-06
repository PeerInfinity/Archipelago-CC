/**
 * ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan; ⚖ Robert 2026-12-04: "New Flash Panel section",
 * "Checkbox, default: play on") — **THE FLASH PANEL'S CHECKPOINTS SECTION**: the table of the room's checkpoints, Resume
 * (+ "then press Play in the Playback Bot", ticked by default), Export… / Import… / Clear checkpoints, and the match
 * readout after a resume. DOM only; the panel (`flashPanelUI`) owns the recorder and the resume.
 *
 * Seedling only (the panel hides the section for another game). On the wasm runtime it reads "JS runtime only" and its
 * buttons are disabled (⚖ "JS now, wasm later").
 */

const BTN = 'background:#e94560;color:#fff;border:none;padding:3px 8px;border-radius:3px;cursor:pointer;font-size:12px;';
const CTL = 'background:#333;color:#e0e0e0;border:1px solid #555;padding:2px 4px;border-radius:3px;';
const CELL = 'padding:1px 6px;border-bottom:1px solid #333;text-align:left;white-space:nowrap;';

/** The table's columns (as the mock): #, arrived at, checks n/N, sphere, clock, match. */
export const CHECKPOINT_COLUMNS = Object.freeze(['#', 'arrived at', 'checks', 'sphere', 'clock', 'match']);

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

/** The row's "match" cell: the readout's verdict for the resumed row, else "—". */
export function matchCell(readout, n) {
    if (!readout || readout.k !== n) return '—';
    const fs = ['staging', 'request', 'target'].map((f) => readout[f]?.matches);
    if (fs.some((v) => v === false)) return 'differs';
    if (fs.every((v) => v === true)) return 'matches ✓';
    return '…';
}

const fmtSphere = (s) => (s && typeof s === 'object' ? `${s.integerSphere ?? '?'}.${s.fractionalSphere ?? '?'}` : (s ?? '—'));

/**
 * @param {Document} doc
 * @param {{onResume: (k: number, play: boolean) => void, onExport: () => void, onImport: (text: string) => void,
 *   onClear: () => void}} handlers
 */
export function buildCheckpointsSection(doc, handlers) {
    const root = doc.createElement('div');
    root.className = 'flash-panel-checkpoints';
    root.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin-top:4px;font-size:12px;';
    root.innerHTML = `
      <div class="flash-panel-ckpt-status" style="color:#aaa;"></div>
      <div style="overflow-x:auto;"><table class="flash-panel-ckpt-table" style="border-collapse:collapse;font-size:11px;">
        <thead><tr>${CHECKPOINT_COLUMNS.map((c) => `<th style="${CELL}color:#aaa;">${c}</th>`).join('')}</tr></thead>
        <tbody></tbody></table></div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
        <select class="flash-panel-ckpt-pick" style="${CTL}"></select>
        <button class="flash-panel-ckpt-resume" style="${BTN}">Resume</button>
        <label style="display:flex;align-items:center;gap:3px;color:#ccc;"><input type="checkbox" class="flash-panel-ckpt-play" checked /> then press Play in the Playback Bot</label>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:4px;">
        <button class="flash-panel-ckpt-export" style="${BTN}">Export…</button>
        <button class="flash-panel-ckpt-import" style="${BTN}">Import…</button>
        <button class="flash-panel-ckpt-clear" style="${BTN}">Clear checkpoints</button>
        <input type="file" class="flash-panel-ckpt-file" accept=".json,application/json" style="display:none;" />
      </div>
      <div class="flash-panel-ckpt-readout" style="color:#ccc;white-space:pre-wrap;"></div>
      <div class="flash-panel-ckpt-message" style="color:#e9a045;white-space:pre-wrap;"></div>`;
    const q = (c) => root.querySelector(`.flash-panel-ckpt-${c}`);
    const el = {
        root, status: q('status'), tbody: root.querySelector('tbody'), pick: q('pick'), resume: q('resume'), play: q('play'),
        export: q('export'), import: q('import'), clear: q('clear'), file: q('file'), readout: q('readout'), message: q('message'),
    };
    el.resume.addEventListener('click', () => handlers.onResume?.(Number(el.pick.value), el.play.checked === true));
    el.export.addEventListener('click', () => handlers.onExport?.());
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
     * @param {{supported: boolean, why?: string, state?: object|null, busy?: boolean, message?: string}} v
     */
    function render({ supported, why = '', state = null, busy = false, message } = {}) {
        const entries = state?.entries ?? [];
        root.dataset.supported = String(!!supported);
        root.dataset.count = String(entries.length);
        el.status.textContent = !supported ? (why || 'JS runtime only')
            : `${entries.length} checkpoint(s) for this room · recording ${state?.recording ? 'on' : 'off'}`
              + (state && state.cursor < entries.length ? ` · the next arrival replaces #${state.cursor + 1} onward` : '');
        el.tbody.textContent = '';
        entries.forEach(({ info, record }, i) => {
            const tr = el.tbody.ownerDocument.createElement('tr');
            const n = i + 1;
            const cells = [
                String(n),
                `L${info?.level ?? record.cp?.ctor?.level ?? '?'} ${info?.region ?? record.ap?.regionId ?? ''}`,
                `${info?.checks ?? record.ap?.checked?.length ?? '?'}/${info?.total ?? '?'}`,
                fmtSphere(info?.sphere),
                info?.clock == null ? 'boot' : String(info.clock),
                matchCell(state?.readout, n),
            ];
            for (const c of cells) {
                const td = tr.ownerDocument.createElement('td');
                td.style.cssText = CELL;
                td.textContent = c;
                tr.append(td);
            }
            el.tbody.append(tr);
        });
        const keep = el.pick.value;
        el.pick.textContent = '';
        entries.forEach((e, i) => {
            const o = el.pick.ownerDocument.createElement('option');
            o.value = String(i + 1);
            o.textContent = `#${i + 1} — L${e.info?.level ?? e.record.cp?.ctor?.level} ${e.info?.region ?? e.record.ap?.regionId}`;
            el.pick.append(o);
        });
        if (keep && Number(keep) <= entries.length) el.pick.value = keep;
        const off = !supported || busy;
        el.resume.disabled = off || entries.length === 0;
        el.export.disabled = off || entries.length === 0;
        el.import.disabled = off;
        el.clear.disabled = off;
        el.readout.textContent = readoutText(state?.readout);
        if (message !== undefined) el.message.textContent = message;
    }

    return { element: root, el, render };
}
