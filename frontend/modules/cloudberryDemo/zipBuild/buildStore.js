/**
 * The Cloudberry build the user gave this browser (⚖ the maintainer 2026-12-01, Q1 "A: inside AP-CC"): each
 * file of a dropped ZIP, a picked folder, or a build imported from another site goes into Cache
 * Storage `apcc-cloudberry-build` under `<frontend>/modules/cloudberryDemo/zipBuild/play/<path>`,
 * where `sw.js` (same folder) serves it. The game page then runs exactly as it was built, same-origin
 * with the panel, so the bridge injects as it always has. Nothing leaves the browser; nothing is
 * committed; the build is kept (per browser, per origin) until "Forget" clears it.
 *
 * Adapted from PeerInfinity/cloudberry-kingdom-fna-revival, branch `browser`, commit 9bbf8ba
 * (`loader/loader.js`: store(), the meta record, the service-worker registration; authored in that
 * fork, 7ce5ea6; no upstream FNA/Pwnee code), without its DOM: the panel's picker (`buildPicker.js`)
 * is the UI. Changes: AP-CC's own cache names, a per-file progress callback, the quota/no-worker
 * errors in words, a half-stored build is removed, and the entries may come from a folder or a URL.
 *
 * ⚠ The app page is OUTSIDE the worker's scope (this folder), on purpose: the worker controls only
 * the game pages under play/. Two consequences, both handled here:
 *   - `navigator.serviceWorker.ready` never resolves for the app page, so `ensureWorker` waits on the
 *     registration's own worker;
 *   - a `fetch()` from the app page to play/… is NOT served by the worker, so the build's facts
 *     (build id, size) come from the meta record (`readMeta`), never a fetch.
 */
import { readZip } from './zip.js';
import { BuildLayoutError, REQUIRED, contentTypeOf, entriesFromFiles, findSiteRoot } from './buildLayout.js';
import { crawlSite } from './siteCrawl.js';

export const BUILD_CACHE = 'apcc-cloudberry-build';
export const META_CACHE = 'apcc-cloudberry-build-meta';
/** The folder (relative to the frontend page) the worker lives in; its scope. */
export const WORKER_DIR = './modules/cloudberryDemo/zipBuild/';
export const WORKER_FILE = 'sw.js';
/** The game pages the worker serves, under its scope. */
export const PLAY_DIR = 'play/';
const WORKER_READY_TIMEOUT_MS = 20000;

/** URLs of the worker, its scope and the served build, for a frontend page at `appBase`. */
export function buildUrls(appBase) {
    const scope = new URL(WORKER_DIR, appBase).href;
    return { scope, worker: new URL(WORKER_FILE, scope).href, play: new URL(PLAY_DIR, scope).href };
}

/** A failure the panel shows as is; `code` names the case (tests read it). */
export class BuildStoreError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'BuildStoreError';
        this.code = code;
    }
}

function mb(n) { return `${(n / 1048576).toFixed(1)} MB`; }

/**
 * Register (or update) the worker and wait until A worker is active. `query` (e.g. 'v=2') makes a distinct
 * script URL: the browser installs it as an update of the same scope (the update row uses it).
 *
 * ⚠ With a worker already active this returns at once, even while an update is installing: the active one
 * serves the build, and the update takes over by itself (skipWaiting + clients.claim). Waiting for the update
 * would block the panel for as long as the old worker has fetches in flight — measured 2026-12-01: over 20 s
 * while the game page rebooted through it. `waitForNew` (the update row) waits for the new script instead.
 */
export async function ensureWorker(appBase, { query = '', nav = globalThis.navigator, timeoutMs = WORKER_READY_TIMEOUT_MS,
    waitForNew = false } = {}) {
    if (!nav?.serviceWorker?.register) {
        const where = globalThis.location?.protocol === 'file:' ? 'a page opened from a file:// address'
            : 'this browser window (a private window in some browsers, or a page not served over http(s)/localhost)';
        throw new BuildStoreError('no-worker', `Service workers are not available in ${where}, so a stored build cannot be served. `
            + 'Serve the frontend over http://localhost or https, or use "A path on this server" instead.');
    }
    const { scope, worker } = buildUrls(appBase);
    const script = query ? `${worker}?${query}` : worker;
    let reg;
    try {
        reg = await nav.serviceWorker.register(script, { scope, updateViaCache: 'none' });
    } catch (err) {
        throw new BuildStoreError('no-worker', `The Cloudberry build service worker could not be registered: ${err?.message ?? err}`);
    }
    const done = () => (waitForNew ? reg.active?.scriptURL === script : !!reg.active);
    if (done()) return reg;
    await new Promise((resolve, reject) => {
        const t = setTimeout(() => { clearInterval(iv); reject(new BuildStoreError('no-worker',
            `The Cloudberry build service worker did not activate within ${timeoutMs / 1000} s.`)); }, timeoutMs);
        // Poll the registration: the worker that activates may not be the one that was installing when we looked.
        const iv = setInterval(() => {
            if (done()) { clearTimeout(t); clearInterval(iv); resolve(); }
            else if (!reg.installing && !reg.waiting && !reg.active) {
                clearTimeout(t); clearInterval(iv);
                reject(new BuildStoreError('no-worker', 'The Cloudberry build service worker failed to install.'));
            }
        }, 50);
    });
    return reg;
}

/** The stored build's record, or null: `{ build, files, bytes, sourceKind, sourceName, added }`. */
export async function readMeta(cachesApi = globalThis.caches) {
    if (!cachesApi) return null;
    try {
        if (!(await cachesApi.has(META_CACHE))) return null;
        const res = await (await cachesApi.open(META_CACHE)).match('meta');
        return res ? await res.json() : null;
    } catch {
        return null;
    }
}

/** Forget the stored build (both caches). */
export async function clearStore(cachesApi = globalThis.caches) {
    if (!cachesApi) return;
    await cachesApi.delete(BUILD_CACHE);
    await cachesApi.delete(META_CACHE);
}

function isQuota(err) {
    return err?.name === 'QuotaExceededError' || /quota/i.test(String(err?.message ?? ''));
}

async function quotaMessage(total, nav = globalThis.navigator) {
    let room = '';
    try {
        const est = await nav?.storage?.estimate?.();
        if (est?.quota) room = ` This site may use ${mb(est.quota)}, of which ${mb(est.usage ?? 0)} is in use.`;
    } catch { /* no estimate */ }
    return `The browser refused to store the build (${mb(total)}): out of storage space.${room} `
        + 'Free space for this site (or leave private browsing), then try again.';
}

/**
 * Store a build's entries ({ name, size, data() }, from a ZIP, a folder or a crawl) as THE build.
 * Replaces any stored build. `onProgress({ done, total, files, file })` after each file.
 * `source` = { kind: 'zip'|'folder'|'url', name } goes in the meta record. Returns the meta.
 * Throws BuildLayoutError (wrong layout) or BuildStoreError ('quota'); a half-stored build is removed.
 */
export async function storeEntries(entries, { appBase, source, onProgress = () => {}, cachesApi = globalThis.caches, nav = globalThis.navigator } = {}) {
    if (!cachesApi) throw new BuildStoreError('no-worker', 'Cache Storage is not available in this browser window (it needs http(s) or localhost).');
    const { prefix } = findSiteRoot(entries.map((e) => e.name));
    const files = entries.filter((e) => e.name.startsWith(prefix));
    const total = files.reduce((n, e) => n + e.size, 0);
    const { play } = buildUrls(appBase);

    await clearStore(cachesApi);
    let done = 0;
    let build = null;
    try {
        const cache = await cachesApi.open(BUILD_CACHE);
        for (const e of files) {
            const rel = e.name.slice(prefix.length);
            // eslint-disable-next-line no-await-in-loop
            const data = await e.data();
            // eslint-disable-next-line no-await-in-loop
            await cache.put(new URL(rel, play).href, new Response(data, {
                headers: { 'Content-Type': contentTypeOf(rel), 'Content-Length': String(data.length) },
            }));
            if (rel === 'build-info.json') {
                try { build = JSON.parse(new TextDecoder().decode(data)).build ?? null; } catch { /* shown as no id */ }
            }
            done += e.size;
            onProgress({ done, total, files: files.length, file: rel });
        }
        const meta = {
            build, files: files.length, bytes: total,
            sourceKind: source?.kind ?? 'zip', sourceName: source?.name ?? '', added: Date.now(),
        };
        await (await cachesApi.open(META_CACHE)).put('meta', new Response(JSON.stringify(meta)));
        nav?.storage?.persist?.().catch?.(() => {});
        return meta;
    } catch (err) {
        await clearStore(cachesApi).catch(() => {});
        if (isQuota(err)) throw new BuildStoreError('quota', await quotaMessage(total, nav));
        throw err;
    }
}

/** A dropped/picked ZIP file → stored. Wraps zip.js's errors in words. */
export async function storeZipFile(file, opts = {}) {
    let entries;
    try {
        entries = await readZip(file);
    } catch (err) {
        const msg = String(err?.message ?? err);
        throw new BuildStoreError(/ZIP64/.test(msg) ? 'zip64' : 'not-zip',
            /ZIP64/.test(msg) ? `${file.name}: ZIP64 archives are not supported; a Cloudberry build is about 7.5 MB, so re-zip it plainly.`
                : `${file.name} is not a ZIP file (${msg}). Drop the ZIP that ${'build_wasm_zip.sh'} wrote.`);
    }
    return storeEntries(entries, { ...opts, source: { kind: 'zip', name: file.name } });
}

/** A picked folder's files (`<input webkitdirectory>`, or a dropped folder walked to `relPath`s) → stored. */
export async function storeFolderFiles(files, opts = {}) {
    const list = [...files];
    const top = (list[0]?.relPath ?? list[0]?.webkitRelativePath ?? '').split('/')[0] || 'folder';
    return storeEntries(entriesFromFiles(list), { ...opts, source: { kind: 'folder', name: top } });
}

/**
 * COPY-IMPORT a build served on ANOTHER origin into the store (it then plays like a dropped ZIP, so
 * the bridge still injects). Needs the server to send CORS (GitHub Pages sends
 * `Access-Control-Allow-Origin: *`); the file list comes from the build itself (siteCrawl.js).
 * `onProgress({ files, done })` per file fetched.
 */
export async function importFromUrl(base, { fetchImpl = globalThis.fetch, onProgress = () => {}, ...opts } = {}) {
    const root = new URL(base.endsWith('/') ? base : `${base}/`);
    const entries = [];
    let done = 0;
    await crawlSite({
        roots: REQUIRED,
        async read(rel) {
            let res;
            try {
                res = await fetchImpl(new URL(rel, root).href, { mode: 'cors', cache: 'no-store' });
            } catch (err) {
                throw new BuildStoreError('fetch', `Could not read ${new URL(rel, root).href}: ${err?.message ?? err}. `
                    + 'A build on another site can be imported only when that server allows it (CORS); otherwise '
                    + 'download it and drop the ZIP, or serve it from this server.');
            }
            if (!res.ok) {
                throw new BuildStoreError('fetch', `${new URL(rel, root).href} answered ${res.status}`
                    + `${rel === 'index.html' || rel === 'build-info.json' ? ': is this the base URL of a Cloudberry build?' : ''}`);
            }
            return new Uint8Array(await res.arrayBuffer());
        },
        onFile(rel, data) {
            entries.push({ name: rel, size: data.length, data: async () => data });
            done += data.length;
            onProgress({ files: entries.length, done, total: 0, file: rel });
        },
    });
    return storeEntries(entries, { ...opts, source: { kind: 'url', name: root.href } });
}

export { BuildLayoutError };
