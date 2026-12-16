/**
 * The Cloudberry panel's build: the user's choice (settings), the stored build (zipBuild/buildStore.js)
 * and the panel's picker (buildPicker.js) meet here. `cloudberrySource.js` decides; this module acts.
 *
 * "Remember the choice" (⚖ the maintainer 2026-12-01: an opt-in toggle) uses the settings-overrides system:
 *   - remember OFF → the choice is a session override (`updateSetting(…, { persist: false })`): it
 *     holds until the page reloads, and the saved value is emptied;
 *   - remember ON  → the choice is saved (`persist: true`) and comes back after a reload.
 * A stored build is ALWAYS kept until "Forget" (it lives in Cache Storage, not in settings); with no
 * remembered choice, the next load plays it.
 */
import {
    LEGACY_SITE_URL_KEY, REMEMBER_KEY, SOURCE_KIND_KEY, SOURCE_URL_KEY, describeSource, legacyChoice,
    normaliseChoice, resolveLocation, resolveSource,
} from './cloudberrySource.js';
import {
    BuildStoreError, buildUrls, clearStore, ensureWorker, importFromUrl, readMeta, storeFolderFiles, storeZipFile,
} from './zipBuild/buildStore.js';
import { BUILD_HOWTO } from './zipBuild/buildLayout.js';

/** The words every caller gets when there is nothing to play (never a 404 or a hang). */
export const NO_BUILD_MESSAGE = 'No Cloudberry build loaded. Drop your build ZIP (or its folder) on the Cloudberry panel, '
    + `or give it a URL or a path. To make one: ${BUILD_HOWTO}.`;

export class NoCloudberryBuildError extends Error {
    constructor(problem) {
        super(problem ? `${problem} ${NO_BUILD_MESSAGE}` : NO_BUILD_MESSAGE);
        this.name = 'NoCloudberryBuildError';
        this.code = 'no-build';
    }
}

/**
 * @param {object} deps
 * @param {{ getSetting: Function, updateSetting: Function }} deps.settings  settingsManager
 * @param {() => string} deps.pageHref     the frontend page's base (document.baseURI)
 * @param {() => void} deps.onSiteChanged  the panel re-resolves its iframe
 * @param {object} [deps.cachesApi] [deps.nav] [deps.fetchImpl]
 */
export function createBuildController({ settings, pageHref, onSiteChanged = () => {}, cachesApi = globalThis.caches,
    nav = globalThis.navigator, fetchImpl = (...a) => globalThis.fetch(...a), log = () => {} }) {
    let choice = { kind: '', url: '' };
    let remember = false;
    let meta = null;
    let resolved = { kind: 'none', base: null };
    let workerReady = false;
    let busy = null;      // { label, done, total, files }
    let error = '';
    let info = '';
    const listeners = new Set();
    let loaded = null;

    const urls = () => buildUrls(pageHref());
    const state = () => ({
        choice: { ...choice }, remember, meta, resolved, busy, error, info, workerReady,
        description: describeSource(resolved),
    });
    const emit = () => { const s = state(); for (const fn of listeners) { try { fn(s); } catch (e) { console.error(e); } } };

    function recompute() {
        // A new stored build has the same base (play/): its `added` stamp tells the panel to reload.
        const key = () => `${resolved.kind}|${resolved.base}|${resolved.meta?.added ?? ''}`;
        const before = key();
        resolved = resolveSource({ choice, meta, playUrl: urls().play, pageHref: pageHref() });
        if (resolved.problem && !error) error = resolved.problem;
        const changed = before !== key();
        emit();
        if (changed) onSiteChanged();
    }

    async function readChoice() {
        remember = !!(await settings.getSetting(REMEMBER_KEY, false));
        choice = normaliseChoice(await settings.getSetting(SOURCE_KIND_KEY, ''), await settings.getSetting(SOURCE_URL_KEY, ''));
        if (!choice.kind) {
            // The retired siteUrl (it overrode the automatic site): read ONCE as a remembered choice, so a
            // setup that used it keeps playing the same page; then emptied.
            const legacy = legacyChoice(await settings.getSetting(LEGACY_SITE_URL_KEY, ''));
            if (legacy) {
                log(`the retired siteUrl setting (${legacy.url}) becomes a remembered "${legacy.kind}" choice`);
                remember = true;
                writing += 1;
                try {
                    await settings.updateSetting(REMEMBER_KEY, true);
                    await settings.updateSetting(LEGACY_SITE_URL_KEY, '');
                } finally { writing -= 1; }
                await writeChoice(legacy);
            }
        }
    }

    let writing = 0;     // our own settings writes in flight: their settings:changed echoes are ignored
    async function writeChoice(next) {
        choice = normaliseChoice(next.kind, next.url);
        writing += 1;
        try { await writeChoiceSettings(); } finally { writing -= 1; }
    }
    async function writeChoiceSettings() {
        if (remember) {
            await settings.updateSetting(SOURCE_KIND_KEY, choice.kind);
            await settings.updateSetting(SOURCE_URL_KEY, choice.url);
        } else {
            // Empty the saved value first: a persistent write clears an override, not the other way round.
            await settings.updateSetting(SOURCE_KIND_KEY, '');
            await settings.updateSetting(SOURCE_URL_KEY, '');
            await settings.updateSetting(SOURCE_KIND_KEY, choice.kind, { persist: false });
            await settings.updateSetting(SOURCE_URL_KEY, choice.url, { persist: false });
        }
    }

    /** Read settings + the stored build's record. Idempotent; the first call is shared. */
    function load() {
        loaded ??= (async () => {
            await readChoice();
            meta = await readMeta(cachesApi);
            recompute();
        })();
        return loaded;
    }

    /** A settings change from elsewhere (the Settings panel, a mode load). */
    async function settingsChanged() {
        if (writing) return;
        await readChoice();
        recompute();
    }

    /** The game page's site folder, ready to load (the worker active for a stored build). Throws NoCloudberryBuildError. */
    async function requireSite() {
        await load();
        if (resolved.kind === 'none') throw new NoCloudberryBuildError(resolved.problem);
        if (resolved.kind === 'stored' && !workerReady) {
            await ensureWorker(pageHref(), { nav });
            workerReady = true;
            emit();
            onSiteChanged();
        }
        return resolved.base;
    }

    /** The build id without fetching from the app page (a stored build's play/ is served only to its own pages). */
    async function buildId() {
        const base = await requireSite();
        if (resolved.kind === 'stored') return resolved.meta?.build ?? '';
        try {
            const res = await fetchImpl(`${base}build-info.json`, { cache: 'no-store' });
            return res.ok ? ((await res.json()).build ?? '') : '';
        } catch { return ''; }
    }

    async function run(label, fn) {
        if (busy) return false;
        busy = { label, done: 0, total: 0, files: 0 };
        error = '';
        info = '';
        emit();
        try {
            await fn((p) => { busy = { label, ...p }; emit(); });
            return true;
        } catch (err) {
            error = err?.message ?? String(err);
            log(`${label}: ${error}`);
            return false;
        } finally {
            busy = null;
            recompute();
        }
    }

    async function afterStore(newMeta) {
        meta = newMeta;
        await ensureWorker(pageHref(), { nav });
        workerReady = true;
        await writeChoice({ kind: 'stored' });
        info = `Stored build ${newMeta.build ?? '(no id)'}: ${newMeta.files} files, ${(newMeta.bytes / 1048576).toFixed(1)} MB.`;
    }

    /** Is the location a playable build? (its build-info.json answers) */
    async function probe(href) {
        let res;
        try { res = await fetchImpl(`${href}build-info.json`, { cache: 'no-store' }); } catch (e) { res = null; }
        if (!res?.ok) throw new BuildStoreError('fetch', `No Cloudberry build at ${href} (its build-info.json ${res ? `answered ${res.status}` : 'could not be read'}).`);
    }

    return {
        load,
        settingsChanged,
        requireSite,
        buildId,
        state,
        subscribe(fn) { listeners.add(fn); fn(state()); return () => listeners.delete(fn); },
        /** The iframe's site now, or null (synchronous: the panel's iframeSrc). */
        currentSite() { return resolved.kind === 'none' || (resolved.kind === 'stored' && !workerReady) ? null : resolved.base; },
        /** A token that changes when a new build is stored at the same base (the iframe URL carries it). */
        buildStamp() { return resolved.kind === 'stored' ? String(resolved.meta?.added ?? '') : ''; },
        urls,

        loadZipFile(file) {
            return run(`Storing ${file?.name ?? 'the ZIP'}`, async (progress) => {
                await ensureWorker(pageHref(), { nav });
                await afterStore(await storeZipFile(file, { appBase: pageHref(), onProgress: progress, cachesApi, nav }));
            });
        },
        loadFolderFiles(files) {
            return run('Storing the folder', async (progress) => {
                await ensureWorker(pageHref(), { nav });
                await afterStore(await storeFolderFiles(files, { appBase: pageHref(), onProgress: progress, cachesApi, nav }));
            });
        },
        /** URL option: same-origin → played where it is; another origin → copied into the store. */
        loadUrl(input) {
            return run('Loading the URL', async (progress) => {
                const loc = resolveLocation(input, pageHref());
                if (!loc.ok) throw new BuildStoreError('bad-url', loc.reason);
                if (loc.sameOrigin) {
                    await probe(loc.href);
                    await writeChoice({ kind: 'url', url: loc.href });
                    return;
                }
                await ensureWorker(pageHref(), { nav });
                await afterStore(await importFromUrl(loc.href, { appBase: pageHref(), onProgress: progress, cachesApi, nav, fetchImpl }));
            });
        },
        /** Local-path option: a path on THIS server, played where it is. */
        usePath(input) {
            return run('Using the path', async () => {
                const loc = resolveLocation(input, pageHref());
                if (!loc.ok) throw new BuildStoreError('bad-url', loc.reason);
                if (!loc.sameOrigin) throw new BuildStoreError('bad-url', `${loc.href} is not on this server. For a build on another site, use the URL option.`);
                await probe(loc.href);
                await writeChoice({ kind: 'path', url: input.trim() });
            });
        },
        /** Play the stored build (when another choice is active). */
        useStored() {
            return run('Using the stored build', async () => {
                meta = await readMeta(cachesApi);
                if (!meta) throw new NoCloudberryBuildError();
                await ensureWorker(pageHref(), { nav });
                workerReady = true;
                await writeChoice({ kind: 'stored' });
            });
        },
        /** Set the choice as it is (no probing): how a row puts back the choice it found. */
        async setChoice(next) { await writeChoice(next ?? { kind: '' }); recompute(); },
        /** Play nothing (session or remembered, per the toggle): the no-build state, the store kept. */
        selectNone() {
            return run('Unloading', async () => { await writeChoice({ kind: 'none' }); });
        },
        async setRemember(on) {
            remember = !!on;
            writing += 1;
            try { await settings.updateSetting(REMEMBER_KEY, remember); } finally { writing -= 1; }
            await writeChoice(choice);
            recompute();
        },
        /** Forget the stored build (both caches); a `stored` choice goes with it. */
        forget() {
            return run('Forgetting the stored build', async () => {
                await clearStore(cachesApi);
                meta = null;
                if (choice.kind === 'stored') await writeChoice({ kind: '' });
                info = 'The stored build is gone from this browser.';
            });
        },
        /** Re-read the stored record (another tab may have changed it). */
        async refresh() { meta = await readMeta(cachesApi); recompute(); },
    };
}
