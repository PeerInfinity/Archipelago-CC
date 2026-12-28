/**
 * A covered game behind this bridge stands still (⚖ the maintainer 2026-12-27, "Cover it and stop it"): the registry's `standStill` of
 * the entries → the control event → the page's `setStandStill`. The real proxies and the real bridge; the pages are stand-ins, but
 * for Bounce, whose own loop runs on a bare DOM (Noiz2sa's is in `noiz2saEarlyWalk.test.js`).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { bounceStack } from '../bounceDemo/fixtures/bounceStack.js';

const host = vi.hoisted(() => ({ handlers: new Map() }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { host.handlers.set(name, fn); }
        publishEventBus() {}
        publishEventDispatcher() {}
        notifyAppReady() {}
        getStaticData() { return {}; }
        getStateSnapshot() { return { inventory: {}, checkedLocations: [] }; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));

const anything = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k in t ? t[k] : anything()), set: (t, k, v) => { t[k] = v; return true; }, apply: () => anything() });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('through the bridge', () => {
    let win;
    beforeAll(async () => {
        win = { location: { search: '?loadRegionEvent=g:loadRegion&playbackControlEvent=g:control' }, addEventListener() {}, parent: {} };
        vi.stubGlobal('window', win);
        vi.stubGlobal('location', win.location);
        await import('./bridge.js');
        await vi.waitFor(() => expect(host.handlers.has('g:control')).toBe(true));
    });

    it('the entry\'s proxy tells the page; a game side that comes up later is told after its configure', async () => {
        const { PlaybackProxy } = await import('../textAdventureSubstrateWrapper/playbackProxy.js');
        const proxy = new PlaybackProxy({ eventBus: { publish: (e, d) => host.handlers.get(e)?.(d), subscribe() {} }, controlEvent: 'g:control' });
        proxy.standStill(true); // no game side yet
        const told = [];
        win.__swfBridge = Object.assign(win.__swfBridge ?? {}, { configure: () => told.push('configure'), setStandStill: (on) => told.push(on) });
        host.handlers.get('g:loadRegion')({ region_id: 'R', world: { params: {}, exits: [], locations: [] } });
        expect(told).toEqual(['configure', true]);
        proxy.standStill(false);
        expect(told.at(-1)).toBe(false);
    });

    it('Bounce, Noiz2sa and Cloudberry have it on their entries', async () => {
        for (const file of ['../bounceDemo/bounceDemoLibrary.js', '../noiz2saSubstrate/noiz2saSubstrateLibrary.js', '../cloudberryDemo/cloudberryLibrary.js']) {
            const lib = await import(file), told = [];
            lib.substrateRegistryEntry.standStill(true); // before the module is up: nothing, and no throw
            lib.setPlaybackProxy({ standStill: (on) => told.push(on) });
            lib.substrateRegistryEntry.standStill(true);
            lib.setPlaybackProxy(null);
            expect(told, file).toEqual([true]);
        }
    });
});

it('Cloudberry: the game page is told by its own reason, so the page\'s other reasons (its menu) stay; the waiting page is told nothing', async () => {
    const told = [];
    const page = (src) => ({ getAttribute: () => src, contentWindow: { __cloudberryEmbed: { pause: (...a) => told.push([src.length, ...a]) } } });
    const { CLOUDBERRY_IFRAME_ID, substrateRegistryEntry } = await import('../cloudberryDemo/cloudberryLibrary.js');
    const pages = [page(`waiting.html?iframeId=${CLOUDBERRY_IFRAME_ID}`), page('index.html?iframeId=anotherGame&embed=1')];
    vi.stubGlobal('document', { baseURI: 'http://localhost/', querySelectorAll: () => pages });
    const cloudberry = await import('../cloudberryDemo/index.js');
    vi.spyOn(cloudberry.cloudberryBuildController(), 'load').mockResolvedValue();
    cloudberry.initialize('cloudberryDemo', 0, { getEventBus: () => ({ subscribe: () => () => {}, publish() {} }) });
    substrateRegistryEntry.standStill(true);
    expect(told).toEqual([]);
    const src = `index.html?iframeId=${CLOUDBERRY_IFRAME_ID}&embed=1`;
    pages.push(page(src));
    substrateRegistryEntry.standStill(true);
    substrateRegistryEntry.standStill(false);
    expect(told).toEqual([[src.length, 'covered', true], [src.length, 'covered', false]]);
    // a page whose game is still starting
    told.length = 0;
    const late = pages.at(-1).contentWindow, embed = late.__cloudberryEmbed, waiting = [];
    delete late.__cloudberryEmbed;
    late.addEventListener = (name, fn) => waiting.push(fn);
    substrateRegistryEntry.standStill(false);
    substrateRegistryEntry.standStill(true);
    late.__cloudberryEmbed = embed;
    for (const ready of waiting) ready();
    expect(told.at(-1)).toEqual([src.length, 'covered', true]);
});

it('Bounce: covered it plays no tick; then it goes on with no time to catch up', async () => {
    let frame = null, now = performance.now();
    const seconds = [];
    const win = { location: { search: '' }, addEventListener() {}, parent: {}, __swfBridge: { setPlayClock: (_r, s) => seconds.push(s.gameSeconds) } };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { getElementById: anything, createElement: anything, addEventListener() {}, body: anything() });
    vi.stubGlobal('requestAnimationFrame', (f) => { frame = f; });
    vi.doMock('../bounceDemo/game/render.js', () => ({ renderFrame() {} }));
    vi.doMock('../shared/touchInput.js', () => ({ installTouchControls: () => ({ visible: false, setVisible() {}, destroy() {} }), resolveTouchOverride: () => false }));
    await import('../bounceDemo/game/main.js');
    win.__swfBridge.configure({ regionId: 'R', params: { bounceLevel: bounceStack } });
    const y = () => win.__bounceDebug().player.y;
    /** The heights in `ms` of frames. */
    const run = (ms) => { const seen = new Set(); for (const end = now + ms; now < end;) { now += 16; frame(now); seen.add(y()); } return seen.size; };
    expect(run(1000)).toBeGreaterThan(20);
    win.__swfBridge.setStandStill(true);
    const n = seconds.length;
    expect([run(5000), seconds.length]).toEqual([1, n]);
    win.__swfBridge.setStandStill(false);
    expect(run(32)).toBeLessThan(4);
    expect(run(1000)).toBeGreaterThan(20);
});
