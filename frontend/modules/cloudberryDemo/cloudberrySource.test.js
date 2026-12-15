/**
 * Source selection (cloudberrySource.js) and the controller's remember/forget behaviour
 * (buildController.js) — ⚖ the maintainer 2026-12-01: no automatic hosted/local fallback; stored ZIP is the
 * default; URL / path options; an opt-in remember toggle (the settings-overrides system).
 */
import { describe, expect, it } from 'vitest';

import {
    LEGACY_SITE_URL_KEY, REMEMBER_KEY, SOURCE_KIND_KEY, SOURCE_URL_KEY, describeSource, legacyChoice, resolveLocation,
    resolveSource,
} from './cloudberrySource.js';
import { NO_BUILD_MESSAGE, createBuildController } from './buildController.js';
import { fakeCaches, makeZip, minimalBuild } from './zipBuild/testZip.js';

const PAGE = 'http://localhost:8000/frontend/';
const PLAY = 'http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/play/';
const META = { build: 'b1', files: 143, bytes: 7.5 * 1048576, sourceKind: 'zip', sourceName: 'cb.zip', added: 1 };

describe('resolveLocation', () => {
    it('resolves paths and URLs to a folder, and says whether it is this origin', () => {
        expect(resolveLocation('./external/cloudberry', PAGE)).toMatchObject({ ok: true, href: `${PAGE}external/cloudberry/`, sameOrigin: true, relative: true });
        expect(resolveLocation('https://peerinfinity.github.io/x/index.html?fps=1', PAGE)).toMatchObject({ ok: true, href: 'https://peerinfinity.github.io/x/', sameOrigin: false });
        expect(resolveLocation('', PAGE)).toMatchObject({ ok: false });
        expect(resolveLocation('ftp://x/', PAGE)).toMatchObject({ ok: false });
    });
});

describe('resolveSource — no automatic fallback', () => {
    const r = (choice, meta = null) => resolveSource({ choice, meta, playUrl: PLAY, pageHref: PAGE });
    it('nothing stored, no choice → none (NEVER a hosted site or a local copy)', () => {
        expect(r({ kind: '', url: '' })).toEqual({ kind: 'none', base: null });
    });
    it('a stored build is the default', () => {
        expect(r({ kind: '' }, META)).toMatchObject({ kind: 'stored', base: PLAY });
    });
    it('a same-origin url/path choice wins over the stored build', () => {
        expect(r({ kind: 'path', url: './external/cloudberry/' }, META)).toEqual({ kind: 'path', base: `${PAGE}external/cloudberry/` });
        expect(r({ kind: 'url', url: 'http://localhost:8000/cb/' }, META)).toEqual({ kind: 'url', base: 'http://localhost:8000/cb/' });
    });
    it('a cross-origin url choice cannot be iframed: none, with the reason', () => {
        const x = r({ kind: 'url', url: 'https://peerinfinity.github.io/cloudberry-kingdom-wasm/' });
        expect(x.kind).toBe('none');
        expect(x.problem).toMatch(/another site/);
    });
    it('"none" is honoured even with a stored build; a stored choice with nothing stored says so', () => {
        expect(r({ kind: 'none' }, META)).toEqual({ kind: 'none', base: null });
        expect(r({ kind: 'stored' }).problem).toMatch(/stored Cloudberry build is gone/);
    });
    it('describes the source for the bar', () => {
        expect(describeSource(r({ kind: '' }, META))).toBe('Build b1 — ZIP cb.zip, 7.5 MB');
        expect(describeSource(r({ kind: '' }))).toBe('No Cloudberry build loaded');
    });
    it('the retired siteUrl becomes a path (relative) or a url', () => {
        expect(legacyChoice('./external/cloudberry/')).toEqual({ kind: 'path', url: './external/cloudberry/' });
        expect(legacyChoice('http://localhost:8000/cb/')).toEqual({ kind: 'url', url: 'http://localhost:8000/cb/' });
        expect(legacyChoice('  ')).toBeNull();
    });
});

/** A settingsManager stand-in with the overrides layer (persisted base + session overrides). */
function fakeSettings(initial = {}) {
    const saved = { ...initial };
    const overrides = new Map();
    return {
        saved,
        overrides,
        async getSetting(k, d) { return overrides.has(k) ? overrides.get(k) : (k in saved ? saved[k] : d); },
        async updateSetting(k, v, { persist = true } = {}) {
            if (persist) { saved[k] = v; overrides.delete(k); } else overrides.set(k, v);
            return true;
        },
        /** a reload: overrides are gone */
        reload() { overrides.clear(); },
    };
}
const okWorker = { serviceWorker: { register: async () => ({ active: { state: 'activated' } }) } };

function controller(settings, caches = fakeCaches(), extra = {}) {
    const changes = [];
    const c = createBuildController({
        settings, pageHref: () => PAGE, cachesApi: caches, nav: okWorker, onSiteChanged: () => changes.push(c.currentSite()), ...extra,
    });
    return { c, changes, caches };
}

describe('buildController', () => {
    it('with nothing: requireSite throws the no-build words', async () => {
        const { c } = controller(fakeSettings());
        await expect(c.requireSite()).rejects.toMatchObject({ code: 'no-build', message: NO_BUILD_MESSAGE });
        expect(c.currentSite()).toBeNull();
    });
    it('a dropped ZIP plays, survives a reload (stored, not a setting), and Forget brings the drop zone back', async () => {
        const settings = fakeSettings();
        const caches = fakeCaches();
        const { c } = controller(settings, caches);
        await c.load();
        expect(await c.loadZipFile(new File([await makeZip(minimalBuild('', 'z1'))], 'cb.zip'))).toBe(true);
        expect(c.currentSite()).toBe(PLAY);
        expect(c.state().error).toBe('');
        settings.reload();
        const again = controller(settings, caches).c;
        expect(await again.requireSite()).toBe(PLAY);
        expect(again.state().meta.build).toBe('z1');
        await again.forget();
        expect(again.currentSite()).toBeNull();
        expect(again.state().resolved.kind).toBe('none');
    });
    it('remember OFF: a path choice is a session override, gone after a reload', async () => {
        const settings = fakeSettings();
        const fetchImpl = async () => new Response('{"build":"p"}');
        const { c } = controller(settings, fakeCaches(), { fetchImpl });
        await c.load();
        expect(await c.usePath('./external/cloudberry/')).toBe(true);
        expect(c.currentSite()).toBe(`${PAGE}external/cloudberry/`);
        expect(settings.saved[SOURCE_KIND_KEY]).toBe('');
        expect(settings.overrides.get(SOURCE_KIND_KEY)).toBe('path');
        settings.reload();
        const again = controller(settings, fakeCaches(), { fetchImpl }).c;
        await again.load();
        expect(again.currentSite()).toBeNull();
    });
    it('remember ON: the choice is saved and comes back after a reload', async () => {
        const settings = fakeSettings();
        const fetchImpl = async () => new Response('{"build":"u"}');
        const { c } = controller(settings, fakeCaches(), { fetchImpl });
        await c.load();
        await c.setRemember(true);
        await c.loadUrl('http://localhost:8000/served/');
        expect(settings.saved).toMatchObject({ [REMEMBER_KEY]: true, [SOURCE_KIND_KEY]: 'url', [SOURCE_URL_KEY]: 'http://localhost:8000/served/' });
        settings.reload();
        const again = controller(settings, fakeCaches(), { fetchImpl }).c;
        await again.load();
        expect(again.currentSite()).toBe('http://localhost:8000/served/');
    });
    it('a URL on another site is COPIED into the store; a path off this server is refused', async () => {
        const site = { ...minimalBuild('', 'remote'), '_framework/blazor.boot.json': '{"resources":{}}' };
        const fetchImpl = async (url) => { const rel = url.replace('https://example.org/cb/', ''); return rel in site ? new Response(site[rel]) : new Response('', { status: 404 }); };
        const { c } = controller(fakeSettings(), fakeCaches(), { fetchImpl });
        await c.load();
        expect(await c.loadUrl('https://example.org/cb/')).toBe(true);
        expect(c.state().resolved).toMatchObject({ kind: 'stored', base: PLAY });
        expect(c.state().meta).toMatchObject({ build: 'remote', sourceKind: 'url' });
        expect(await c.usePath('https://example.org/cb/')).toBe(false);
        expect(c.state().error).toMatch(/not on this server/);
    });
    it('a same-origin URL with no build there is an error in words, and nothing changes', async () => {
        const { c } = controller(fakeSettings(), fakeCaches(), { fetchImpl: async () => new Response('', { status: 404 }) });
        await c.load();
        expect(await c.loadUrl('./nothing-here/')).toBe(false);
        expect(c.state().error).toMatch(/No Cloudberry build at .*answered 404/);
        expect(c.currentSite()).toBeNull();
    });
    it('the retired siteUrl is read once, as a remembered choice, and emptied', async () => {
        const settings = fakeSettings({ [LEGACY_SITE_URL_KEY]: './external/cloudberry/' });
        const { c } = controller(settings);
        await c.load();
        expect(c.state().choice).toEqual({ kind: 'path', url: './external/cloudberry/' });
        expect(settings.saved).toMatchObject({ [LEGACY_SITE_URL_KEY]: '', [REMEMBER_KEY]: true, [SOURCE_KIND_KEY]: 'path' });
    });
    it('a second ZIP replaces the first and changes the stamp (the panel reloads)', async () => {
        const { c, changes } = controller(fakeSettings());
        await c.load();
        await c.loadZipFile(new File([await makeZip(minimalBuild('', 'a'))], 'a.zip'));
        const s1 = c.buildStamp();
        await new Promise((r) => { setTimeout(r, 2); });
        await c.loadZipFile(new File([await makeZip(minimalBuild('', 'b'))], 'b.zip'));
        expect(c.buildStamp()).not.toBe(s1);
        expect(changes.length).toBeGreaterThanOrEqual(2);
        expect(await c.buildId()).toBe('b');
    });
});
