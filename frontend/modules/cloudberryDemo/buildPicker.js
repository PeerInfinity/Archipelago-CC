/**
 * The Cloudberry panel's build picker (host-side DOM, in the panel, not in the game iframe): a one-line
 * build bar above the game, and the picker over it — shown whenever no build is loaded, and on
 * "Change build…". It renders `buildController.js` state and calls its actions; it owns nothing else.
 *
 * ⚖ the maintainer 2026-12-01: drop a compiled ZIP (or pick its unzipped folder), or give a URL, or a path on
 * this server; an opt-in "remember" toggle; a way to forget the stored build; how to build one.
 * Tests find the pieces by `data-cbk` attributes.
 */
import { BUILD_HOWTO } from './zipBuild/buildLayout.js';

const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids) if (k) n.append(k);
    return n;
};
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

/** Walk a dropped folder (DataTransferItem.webkitGetAsEntry) into File objects carrying `relPath`. */
async function filesFromEntry(entry, prefix = '') {
    if (entry.isFile) {
        const file = await new Promise((res, rej) => entry.file(res, rej));
        file.relPath = `${prefix}${file.name}`;
        return [file];
    }
    const reader = entry.createReader();
    const out = [];
    for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const child of batch) {
            // eslint-disable-next-line no-await-in-loop
            out.push(...await filesFromEntry(child, `${prefix}${entry.name}/`));
        }
    }
    return out;
}

/**
 * @param {ReturnType<import('./buildController.js').createBuildController>} controller
 * @returns {{ bar: HTMLElement, overlay: HTMLElement, destroy(): void }}
 */
export function createBuildPicker(controller) {
    let open = false;
    let last = null;

    const barText = el('span', { class: 'cbk-bar-text', 'data-cbk': 'bar-text' });
    const changeBtn = el('button', { type: 'button', class: 'cbk-btn', 'data-cbk': 'change', text: 'Change build…',
        onclick: () => { open = !open; render(last); } });
    const bar = el('div', { class: 'cbk-bar', 'data-cbk': 'bar' }, barText, changeBtn);

    const zipInput = el('input', { type: 'file', accept: '.zip,application/zip', hidden: true, 'data-cbk': 'zip-input',
        onchange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) controller.loadZipFile(f); } });
    const folderInput = el('input', { type: 'file', hidden: true, 'data-cbk': 'folder-input',
        onchange: (e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) controller.loadFolderFiles(fs); } });
    folderInput.webkitdirectory = true;

    const drop = el('div', { class: 'cbk-drop', tabindex: '0', role: 'button', 'data-cbk': 'dropzone',
        'aria-label': 'Drop your Cloudberry build ZIP or its folder here, or press Enter to choose a ZIP' },
    el('div', { class: 'cbk-drop-big', text: 'Drop your Cloudberry build ZIP (or its unzipped folder) here' }),
    el('div', { class: 'cbk-drop-small', text: 'It is stored in this browser, served by this page, and kept until you forget it.' }));
    drop.addEventListener('click', () => zipInput.click());
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zipInput.click(); } });
    for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', async (e) => {
        e.preventDefault();
        drop.classList.remove('is-over');
        const item = [...(e.dataTransfer?.items ?? [])].find((i) => i.kind === 'file');
        const entry = item?.webkitGetAsEntry?.();
        if (entry?.isDirectory) {
            controller.loadFolderFiles(await filesFromEntry(entry));
            return;
        }
        const file = e.dataTransfer?.files?.[0];
        if (file) controller.loadZipFile(file);
    });

    const zipBtn = el('button', { type: 'button', class: 'cbk-btn', 'data-cbk': 'choose-zip', text: 'Choose ZIP…', onclick: () => zipInput.click() });
    const folderBtn = el('button', { type: 'button', class: 'cbk-btn', 'data-cbk': 'choose-folder', text: 'Choose folder…', onclick: () => folderInput.click() });
    const storedBtn = el('button', { type: 'button', class: 'cbk-btn', 'data-cbk': 'use-stored', text: 'Play the stored build', onclick: () => controller.useStored() });
    const forgetBtn = el('button', { type: 'button', class: 'cbk-btn cbk-danger', 'data-cbk': 'forget', text: 'Forget the stored build', onclick: () => controller.forget() });

    const urlInput = el('input', { type: 'text', class: 'cbk-input', 'data-cbk': 'url-input', placeholder: 'https://…/ (a served Cloudberry build)', spellcheck: 'false' });
    const urlBtn = el('button', { type: 'button', class: 'cbk-btn', 'data-cbk': 'load-url', text: 'Load URL', onclick: () => controller.loadUrl(urlInput.value) });
    const pathInput = el('input', { type: 'text', class: 'cbk-input', 'data-cbk': 'path-input', placeholder: './external/cloudberry/', spellcheck: 'false' });
    const pathBtn = el('button', { type: 'button', class: 'cbk-btn', 'data-cbk': 'use-path', text: 'Use path', onclick: () => controller.usePath(pathInput.value) });
    urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') controller.loadUrl(urlInput.value); });
    pathInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') controller.usePath(pathInput.value); });

    const remember = el('input', { type: 'checkbox', 'data-cbk': 'remember', onchange: (e) => controller.setRemember(e.target.checked) });
    const progress = el('progress', { class: 'cbk-progress', 'data-cbk': 'progress', hidden: true });
    const status = el('div', { class: 'cbk-status', 'data-cbk': 'status', 'aria-live': 'polite' });
    const errorLine = el('div', { class: 'cbk-error', 'data-cbk': 'error', role: 'alert' });
    const title = el('div', { class: 'cbk-title', 'data-cbk': 'title' });
    const closeBtn = el('button', { type: 'button', class: 'cbk-btn', 'data-cbk': 'close', text: 'Close', onclick: () => { open = false; render(last); } });

    const howto = el('details', { class: 'cbk-howto', 'data-cbk': 'howto' },
        el('summary', { text: 'How to build one' }),
        el('p', { text: 'Nothing of Cloudberry Kingdom is in this repository: you build the game yourself, from your own copy '
            + 'of Pwnee Studios\' source, and give the result to this panel.' }),
        el('pre', { text: BUILD_HOWTO }),
        el('p', { text: 'About 4 minutes; needs the .NET 9 SDK with the wasm-tools workload (no shader compiler). The ZIP '
            + 'is about 7.5 MB. Keep it to yourself: it is the game\'s compiled code.' }),
        el('p', { text: 'A folder is COPIED into this browser when you pick it: after a rebuild, pick it again. '
            + 'A URL on this server is played where it is; a URL on another site is copied in (that server must allow it). '
            + 'A path on this server (for example ./external/cloudberry/, which scripts/setup/fetch-cloudberry-site.mjs '
            + '--zip <your ZIP> fills) is played where it is.' }));

    const overlay = el('div', { class: 'cbk-picker', 'data-cbk': 'picker' },
        el('div', { class: 'cbk-picker-inner' },
            title,
            drop,
            el('div', { class: 'cbk-row' }, zipBtn, folderBtn, storedBtn, forgetBtn),
            el('label', { class: 'cbk-field' }, el('span', { text: 'A build at a URL' }), el('span', { class: 'cbk-row' }, urlInput, urlBtn)),
            el('label', { class: 'cbk-field' }, el('span', { text: 'A path on this server' }), el('span', { class: 'cbk-row' }, pathInput, pathBtn)),
            el('label', { class: 'cbk-check' }, remember, el('span', { text: 'Remember this choice after a reload' })),
            progress, status, errorLine,
            howto,
            el('div', { class: 'cbk-row' }, closeBtn),
            zipInput, folderInput));

    function render(s) {
        if (!s) return;
        last = s;
        const none = s.resolved.kind === 'none';
        barText.textContent = s.description;
        bar.classList.toggle('is-none', none);
        overlay.hidden = !(none || open || s.busy);
        title.textContent = none ? 'No Cloudberry build loaded' : 'Cloudberry build';
        changeBtn.textContent = open ? 'Hide' : 'Change build…';
        closeBtn.hidden = none;
        storedBtn.hidden = !(s.meta && s.resolved.kind !== 'stored');
        if (s.meta) storedBtn.textContent = `Play the stored build (${s.meta.build ?? 'no id'})`;
        forgetBtn.hidden = !s.meta;
        remember.checked = !!s.remember;
        if ((s.choice.kind === 'url') && document.activeElement !== urlInput && !urlInput.value) urlInput.value = s.choice.url;
        if ((s.choice.kind === 'path') && document.activeElement !== pathInput && !pathInput.value) pathInput.value = s.choice.url;
        for (const b of [zipBtn, folderBtn, storedBtn, forgetBtn, urlBtn, pathBtn]) b.disabled = !!s.busy;
        if (s.busy) {
            progress.hidden = false;
            if (s.busy.total) { progress.max = s.busy.total; progress.value = s.busy.done; } else progress.removeAttribute('value');
            status.textContent = `${s.busy.label}… ${s.busy.files ? `${s.busy.files} files` : ''}${s.busy.done ? `, ${mb(s.busy.done)}` : ''}${s.busy.total ? ` of ${mb(s.busy.total)}` : ''}`;
        } else {
            progress.hidden = true;
            status.textContent = s.info || (s.meta ? `Stored: build ${s.meta.build ?? '(no id)'}, ${s.meta.files} files, ${mb(s.meta.bytes)}, `
                + `from ${s.meta.sourceName || s.meta.sourceKind}, added ${new Date(s.meta.added).toLocaleString()}.` : '');
        }
        errorLine.textContent = s.error || '';
    }

    const unsubscribe = controller.subscribe((s) => {
        // A finished load closes the picker on its own.
        if (last?.busy && !s.busy && !s.error && s.resolved.kind !== 'none') open = false;
        render(s);
    });

    return {
        bar,
        overlay,
        destroy() { unsubscribe(); },
    };
}
