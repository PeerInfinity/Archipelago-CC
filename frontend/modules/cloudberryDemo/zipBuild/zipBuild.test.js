/**
 * The Cloudberry build store's pure parts: the ZIP reader (copied from the fork), the layout check,
 * the shared site crawl, the store against an in-memory Cache Storage, and the worker's pins.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { readZip } from './zip.js';
import { BuildLayoutError, REQUIRED, contentTypeOf, entriesFromFiles, findSiteRoot } from './buildLayout.js';
import { ROOT_FILES, crawlSite, filesNamedBy, joinNormalize, referencesIn } from './siteCrawl.js';
import {
    BUILD_CACHE, META_CACHE, buildUrls, clearStore, ensureWorker, importFromUrl, readMeta, storeEntries, storeFolderFiles,
    storeZipFile,
} from './buildStore.js';
import { fakeCaches, makeZip, minimalBuild } from './testZip.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = 'http://localhost:8000/frontend/';
const PLAY = 'http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/play/';
const text = async (e) => new TextDecoder().decode(await e.data());

describe('readZip (zip.js, from the fork)', () => {
    it('reads stored and deflated entries, leaving directories out', async () => {
        for (const deflate of [false, true]) {
            // eslint-disable-next-line no-await-in-loop
            const entries = await readZip(await makeZip({ 'd/': '', 'd/a.txt': 'hello', 'b.bin': new Uint8Array([0, 1, 2, 255]) }, { deflate }));
            expect(entries.map((e) => e.name)).toEqual(['d/a.txt', 'b.bin']);
            // eslint-disable-next-line no-await-in-loop
            expect(await text(entries[0])).toBe('hello');
            // eslint-disable-next-line no-await-in-loop
            expect([...await entries[1].data()]).toEqual([0, 1, 2, 255]);
            expect(entries[0].size).toBe(5);
        }
    });
    it('refuses a file that is not a ZIP, by name', async () => {
        await expect(readZip(new Blob(['just some text, no end record']))).rejects.toThrow(/not a ZIP file/);
    });
    it('refuses a ZIP64 archive', async () => {
        const zip = new Uint8Array(await (await makeZip({ 'a.txt': 'x' }, { deflate: false })).arrayBuffer());
        new DataView(zip.buffer).setUint32(zip.length - 22 + 16, 0xffffffff, true);   // the EOCD's cd offset
        await expect(readZip(new Blob([zip]))).rejects.toThrow(/ZIP64/);
    });
});

describe('findSiteRoot', () => {
    it('finds the site at the top or inside one folder', () => {
        expect(findSiteRoot(Object.keys(minimalBuild()))).toEqual({ prefix: '' });
        expect(findSiteRoot(Object.keys(minimalBuild('out/site/')))).toEqual({ prefix: 'out/site/' });
    });
    it('names the missing files', () => {
        const names = Object.keys(minimalBuild()).filter((n) => n !== 'content-manifest.json');
        expect(() => findSiteRoot(names)).toThrow(/missing: content-manifest\.json/);
    });
    it('says when it is the game SOURCE, not a build', () => {
        try { findSiteRoot(['Cloudberry-Kingdom/Source/Game/MainClass/CloudberryKingdom.cs']); } catch (e) {
            expect(e).toBeInstanceOf(BuildLayoutError);
            expect(e.code).toBe('source');
            expect(e.message).toMatch(/build_wasm_zip\.sh/);
            return;
        }
        throw new Error('no throw');
    });
    it('refuses no site, and two sites', () => {
        expect(() => findSiteRoot(['readme.txt'])).toThrow(/no built site/);
        expect(() => findSiteRoot([...Object.keys(minimalBuild('a/')), ...Object.keys(minimalBuild('b/'))])).toThrow(/2 builds/);
    });
    it('REQUIRED is the fork loader\'s list', () => {
        expect(REQUIRED).toEqual(['index.html', 'main.js', 'build-info.json', 'content-manifest.json', '_framework/dotnet.js']);
        expect(contentTypeOf('_framework/x.wasm')).toBe('application/wasm');
        expect(contentTypeOf('Content/a.dds')).toBe('application/octet-stream');
    });
    it('entriesFromFiles takes webkitRelativePath, or relPath', async () => {
        const f = new File(['x'], 'a.txt');
        Object.defineProperty(f, 'webkitRelativePath', { value: 'site/a.txt' });
        const g = new File(['y'], 'b.txt');
        g.relPath = 'site/sub/b.txt';
        const e = entriesFromFiles([f, g]);
        expect(e.map((x) => x.name)).toEqual(['site/a.txt', 'site/sub/b.txt']);
        expect(await text(e[1])).toBe('y');
    });
});

describe('siteCrawl (shared with fetch-cloudberry-site.mjs)', () => {
    it('follows only relative file references inside the site', () => {
        const html = '<script src="main.js"></script><link href="./a/b.css"><a href="https://x/y.js"></a><img src="/abs.png">';
        expect(referencesIn(html, 'index.html').sort()).toEqual(['a/b.css', 'main.js']);
        expect(referencesIn("import x from '../up.js'; fetch('data/c.json')", 'sub/m.js').sort()).toEqual(['sub/data/c.json', 'up.js']);
        expect(referencesIn("import('../../out.js')", 'sub/m.js')).toEqual([]);
        expect(joinNormalize('_framework', 'dotnet.js')).toBe('_framework/dotnet.js');
    });
    it('reads the content manifest and the .NET boot config', () => {
        expect(filesNamedBy('content-manifest.json', '["Content/a", 3]')).toEqual(['Content/a']);
        const boot = JSON.stringify({ resources: { hash: 'x', assembly: { 'A.wasm': 'sha' }, jsModuleNative: { 'dotnet.native.js': 'sha' } } });
        expect(filesNamedBy('_framework/blazor.boot.json', boot).sort()).toEqual(['_framework/A.wasm', '_framework/dotnet.native.js']);
    });
    it('crawls a site from its roots', async () => {
        const site = {
            ...minimalBuild(),
            '_framework/blazor.boot.json': JSON.stringify({ resources: { assembly: { 'A.wasm': 's' } } }),
            '_framework/A.wasm': 'wasm',
        };
        const enc = new TextEncoder();
        const files = await crawlSite({ read: async (rel) => { if (!(rel in site)) throw new Error(`404 ${rel}`); return enc.encode(site[rel]); } });
        expect(new Set(files)).toEqual(new Set(Object.keys(site)));
        expect(ROOT_FILES[0]).toBe('index.html');
    });
});

describe('buildStore', () => {
    it('serves under the worker\'s own folder', () => {
        expect(buildUrls(APP)).toEqual({
            scope: 'http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/',
            worker: 'http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/sw.js',
            play: PLAY,
        });
    });
    it('stores a ZIP under play/, typed, with a meta record; a second store replaces it; forget clears', async () => {
        const caches = fakeCaches();
        const seen = [];
        const meta = await storeZipFile(new File([await makeZip(minimalBuild('site/', 'b1'))], 'cb.zip'),
            { appBase: APP, cachesApi: caches, nav: {}, onProgress: (p) => seen.push(p.files) });
        expect(meta).toMatchObject({ build: 'b1', files: 6, sourceKind: 'zip', sourceName: 'cb.zip' });
        expect(seen.length).toBe(6);
        const build = caches.stores.get(BUILD_CACHE);
        expect([...build.keys()].sort()).toContain(`${PLAY}index.html`);
        expect(build.get(`${PLAY}_framework/dotnet.js`).type).toBe('text/javascript');
        expect(await readMeta(caches)).toMatchObject({ build: 'b1' });

        await storeZipFile(new File([await makeZip(minimalBuild('', 'b2'))], 'b.zip'), { appBase: APP, cachesApi: caches, nav: {} });
        expect((await readMeta(caches)).build).toBe('b2');
        expect(caches.stores.get(BUILD_CACHE).size).toBe(6);

        await clearStore(caches);
        expect(await readMeta(caches)).toBeNull();
        expect(caches.stores.has(BUILD_CACHE)).toBe(false);
    });
    it('names a non-ZIP drop, and keeps nothing', async () => {
        const caches = fakeCaches();
        await expect(storeZipFile(new File(['hello'], 'notes.txt'), { appBase: APP, cachesApi: caches, nav: {} }))
            .rejects.toMatchObject({ code: 'not-zip' });
        expect(await readMeta(caches)).toBeNull();
    });
    it('a quota failure is said in words and removes the half-stored build', async () => {
        const caches = fakeCaches({ quota: 40 });
        const nav = { storage: { estimate: async () => ({ quota: 1048576 * 2, usage: 1048576 }) } };
        await expect(storeZipFile(new File([await makeZip(minimalBuild())], 'cb.zip'), { appBase: APP, cachesApi: caches, nav }))
            .rejects.toMatchObject({ code: 'quota', message: expect.stringMatching(/out of storage space.*2\.0 MB/) });
        expect(caches.stores.has(BUILD_CACHE)).toBe(false);
        expect(await readMeta(caches)).toBeNull();
    });
    it('stores a picked folder the same way', async () => {
        const files = Object.entries(minimalBuild('mybuild/', 'f1')).map(([rel, body]) => { const f = new File([body], rel.split('/').pop()); f.relPath = rel; return f; });
        const caches = fakeCaches();
        const meta = await storeFolderFiles(files, { appBase: APP, cachesApi: caches, nav: {} });
        expect(meta).toMatchObject({ build: 'f1', sourceKind: 'folder', sourceName: 'mybuild' });
    });
    it('imports a build from another site by crawling it (CORS), and names a missing one', async () => {
        const site = minimalBuild('', 'remote');
        site['_framework/blazor.boot.json'] = JSON.stringify({ resources: {} });
        const fetchImpl = async (url) => {
            const rel = url.replace('https://example.org/cb/', '');
            return rel in site ? new Response(site[rel]) : new Response('', { status: 404 });
        };
        const caches = fakeCaches();
        const meta = await importFromUrl('https://example.org/cb', { appBase: APP, cachesApi: caches, nav: {}, fetchImpl });
        expect(meta).toMatchObject({ build: 'remote', sourceKind: 'url', sourceName: 'https://example.org/cb/' });
        await expect(importFromUrl('https://example.org/none/', { appBase: APP, cachesApi: fakeCaches(), nav: {}, fetchImpl: async () => new Response('', { status: 404 }) }))
            .rejects.toThrow(/index\.html answered 404: is this the base URL of a Cloudberry build\?/);
    });
    it('no service worker → a refusal in words', async () => {
        await expect(ensureWorker(APP, { nav: {} })).rejects.toMatchObject({ code: 'no-worker' });
    });
    it('an active worker is enough; waitForNew waits for the NEW script (the update path)', async () => {
        const registered = [];
        const reg = { active: { scriptURL: 'old' }, installing: null, waiting: null };
        const nav = { serviceWorker: { register: async (url, opts) => {
            registered.push([url, opts]);
            reg.installing = { scriptURL: url };
            setTimeout(() => { reg.active = { scriptURL: url }; reg.installing = null; }, 30);
            return reg;
        } } };
        const t0 = Date.now();
        await ensureWorker(APP, { nav, query: 'v=2' });
        expect(Date.now() - t0).toBeLessThan(25);   // returned on the old active worker, not after the update
        expect(registered[0][0]).toBe('http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/sw.js?v=2');
        expect(registered[0][1]).toEqual({ scope: 'http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/', updateViaCache: 'none' });
        await ensureWorker(APP, { nav, query: 'v=3', waitForNew: true });
        expect(reg.active.scriptURL).toMatch(/sw\.js\?v=3$/);
    });
    it('a first install is waited for; a worker that never activates times out in words', async () => {
        const reg = { active: null, installing: {}, waiting: null };
        const nav = { serviceWorker: { register: async () => reg } };
        await expect(ensureWorker(APP, { nav, timeoutMs: 100 })).rejects.toThrow(/did not activate within 0\.1 s/);
        setTimeout(() => { reg.active = { scriptURL: 'x' }; }, 20);
        await ensureWorker(APP, { nav, timeoutMs: 1000 });
    });
    it('storeEntries refuses a wrong layout before touching the store', async () => {
        const caches = fakeCaches();
        await storeZipFile(new File([await makeZip(minimalBuild('', 'keep'))], 'k.zip'), { appBase: APP, cachesApi: caches, nav: {} });
        await expect(storeEntries([{ name: 'x.txt', size: 1, data: async () => new Uint8Array(1) }], { appBase: APP, cachesApi: caches, nav: {} }))
            .rejects.toBeInstanceOf(BuildLayoutError);
        expect((await readMeta(caches)).build).toBe('keep');
        expect(META_CACHE).toBe('apcc-cloudberry-build-meta');
    });
});

describe('sw.js (a classic script, never imported)', () => {
    const sw = readFileSync(path.join(here, 'sw.js'), 'utf8');
    it('uses the store\'s cache name, and has no imports', () => {
        expect(sw).toContain(`const CACHE = '${BUILD_CACHE}';`);
        expect(sw).not.toMatch(/^\s*import\b|importScripts\(/m);
    });
    it('takes over on update (skipWaiting + clients.claim) and answers only GETs under play/', () => {
        expect(sw).toMatch(/skipWaiting\(\)/);
        expect(sw).toMatch(/clients\.claim\(\)/);
        expect(sw).toMatch(/if \(!url\.startsWith\(PLAY\) \|\| e\.request\.method !== 'GET'\) return;/);
    });
    it('the worker logic: serves play/ from the cache, leaves everything else alone', async () => {
        const caches = fakeCaches();
        await storeZipFile(new File([await makeZip(minimalBuild('', 'sw'))], 'k.zip'), { appBase: APP, cachesApi: caches, nav: {} });
        const handlers = {};
        const self = {
            registration: { scope: 'http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/' },
            location: new URL('http://localhost:8000/frontend/modules/cloudberryDemo/zipBuild/sw.js'),
            addEventListener: (t, f) => { handlers[t] = f; },
            skipWaiting: () => {},
            clients: { claim: async () => {} },
        };
        // eslint-disable-next-line no-new-func
        new Function('self', 'caches', sw)(self, caches);
        const fetchOf = async (url, method = 'GET') => {
            let p = null;
            handlers.fetch({ request: { url, method }, respondWith: (x) => { p = x; } });
            return p ? await p : null;
        };
        expect(await (await fetchOf(`${PLAY}?embed=1`)).text()).toMatch(/main\.js/);
        expect((await fetchOf(`${PLAY}build-info.json?x=1`)).status).toBe(200);
        expect((await fetchOf(`${PLAY}nope.js`)).status).toBe(404);
        expect(await fetchOf('http://localhost:8000/frontend/modules/flashSubstrate/bridge.js')).toBeNull();
        expect(await fetchOf(`${PLAY}index.html`, 'POST')).toBeNull();
    });
});
