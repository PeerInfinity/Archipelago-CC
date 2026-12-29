/**
 * ⛓ A LOST ATLAS INDEX GETS ITS OWN MESSAGE (⚖ the maintainer 2026-12-28). When `atlas_files.json` cannot be read, the
 * panel cannot tell a custom set from a served world: it still starts no game, but says that a file could not be
 * loaded, not that the set can't be played. The technical sentence goes to the panel's log only.
 *
 * Driven through the REAL init (`_initializeAdapter`), the REAL rules-loaded handler and the REAL AP load over a real
 * preset, with files off disk. The one stand-in is `_initializeWasm`: it builds an adapter and goes to the AP load,
 * where the real flow arrives at bridge ready.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = { payload: null, staticData: null };

vi.mock('../stateManager/index.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getLastRawJsonData: () => state.payload,
    stateManagerProxySingleton: { getStaticData: () => state.staticData },
}));

const { FlashPanelUI } = await import('./flashPanelUI.js');
const { atlasIndexPath } = await import('./mapDocumentPath.js');
const { AP_ASSET_PATHS } = await import('./seedlingRandomizerWiring.js');
const { unservedAtlasRefusal, unservedAtlasWhy } = await import('./seedlingRandomizerEligibility.js');

/** The approved words, spelled out here on purpose. */
const HEADING = 'This world couldn\'t be started';
const TEXT = 'A file the game needs could not be loaded. Loading the world again or reloading the page may help.';
const CUSTOM_HEADING = 'This set can\'t be played yet';

const FRONTEND = path.resolve(import.meta.dirname, '../..');
const BASE = pathToFileURL(FRONTEND + path.sep).href;
const INDEX_URL = new URL(atlasIndexPath(), BASE).href;
const RECORD_SET_URL = new URL(AP_ASSET_PATHS.recordSet, BASE).href;
const SERVED = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'presets/seedling_atlas/AP_1/AP_1_rules.json'), 'utf8'));
const CUSTOM_ID = 'seedling-lab-2730489e';
const CUSTOM = structuredClone(SERVED);
CUSTOM.region_atlas['1'].atlas_id = CUSTOM_ID;
const technical = (rules) => unservedAtlasRefusal({ atlasId: rules.region_atlas['1'].atlas_id, served: null });

const fakeElement = () => ({ style: {}, children: [], textContent: '', append(...c) { this.children.push(...c); } });

/** The panel before its first init. `lost(n)` answers whether the n-th read of the index (from 1) fails. */
function harness(rules) {
    state.payload = { source: 'presets/x', rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } };
    state.staticData = { flash_panel: rules.flash_panel['1'], playerId: '1', locations: new Map(), game_name: rules.game_name };
    const h = { lost: () => false, indexReads: 0, urls: [], logs: [], started: [], loads: [], box: null, status: null };
    vi.stubGlobal('fetch', async (url) => {
        const href = String(url);
        h.urls.push(href);
        if (href === INDEX_URL && h.lost(h.indexReads += 1)) throw new TypeError('Failed to fetch');
        const file = href.startsWith('file:') ? fileURLToPath(href) : null;
        if (!file || !fs.existsSync(file)) return { ok: false, status: 404, json: async () => null };
        return { ok: true, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
    });
    const panel = Object.create(FlashPanelUI.prototype);
    for (const name of Object.getOwnPropertyNames(FlashPanelUI.prototype)) {
        if (/^_refresh/.test(name)) panel[name] = async () => {}; // settings read from the page: not this file's question
    }
    Object.assign(panel, {
        componentState: {}, isInitialized: false, _initEpoch: 0,
        _panelLog: (m) => h.logs.push(m),
        _setStatus: (t) => { h.status = t; },
        _renderGameScope() {},
        _seedlingOverlay: () => ({ element: null, sticky: false, show() {}, setText() {}, hide() {}, remove() {}, detachSafetyNet() {}, blockKeys() {} }),
        _heldKeys: { uninstall() {}, install() {} },
        swfContainer: { style: {}, replaceChildren(box) { h.box = box; }, set innerHTML(v) { h.box = null; } },
        teleportRow: { style: {} },
        async _initializeWasm() {
            this.transport = 'js'; // the JS runtime: its AP load needs no wasm manifest
            this.adapter = { detach() {}, teleport: () => true, bot: () => null };
            h.started.push(this.adapter);
            await this._startSeedlingRandomizer(this.adapter);
        },
    });
    const init = panel._initializeAdapter;
    panel._initializeAdapter = function tracked() { const p = init.call(this); h.loads.push(p); return p; };
    h.load = async () => { panel._onRulesLoaded(); await Promise.all(h.loads); };
    h.said = () => ({ status: h.status, box: h.box?.children.map((c) => c.textContent) ?? null });
    h.panel = panel;
    return h;
}

const NEW_MESSAGE = { status: HEADING, box: [HEADING, TEXT] };
const oldMessage = (id) => ({ status: CUSTOM_HEADING, box: [CUSTOM_HEADING, unservedAtlasWhy(id)] });

/** No game, the technical sentence in the log (once, behind the new heading) and nowhere a person reads. */
function expectLostIndex(h, rules) {
    expect(h.said()).toEqual(NEW_MESSAGE);
    expect(h.panel.adapter ?? null).toBeNull();
    expect(h.urls).not.toContain(RECORD_SET_URL); // the AP load never went on
    expect(h.logs.filter((l) => l.includes(technical(rules)))).toEqual([`${HEADING} — ${technical(rules)}`]);
    expect(h.panel._apLoadRefusal).toBe(`atlas: ${technical(rules)}`); // what the bot reads, as before
}
function expectPlaying(h) {
    expect(h.panel.adapter).toBe(h.started.at(-1));
    expect(h.panel.adapter).toBeTruthy();
    expect(h.panel._customSetShown).toBe(false);
    expect(h.box).toBeNull();
    expect(h.panel._seedlingAtlas?.regions?.size).toBeGreaterThan(0); // the world's rooms are bound
}

describe('the atlas index could not be read', () => {
    let previousDocument;
    beforeEach(() => {
        previousDocument = globalThis.document;
        globalThis.document = { baseURI: BASE, createElement: fakeElement };
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        if (previousDocument === undefined) delete globalThis.document;
        else globalThis.document = previousDocument;
    });

    it('at the init: the new message and no game; the same world loaded again with the index back plays', async () => {
        const h = harness(SERVED);
        h.lost = () => true;
        await h.load();
        expect(h.started).toEqual([]);
        expectLostIndex(h, SERVED);

        const reads = h.indexReads;
        await h.load(); // still lost: asked again, the same message
        expect(h.indexReads).toBeGreaterThan(reads);
        expect(h.said()).toEqual(NEW_MESSAGE);
        expect(h.started).toEqual([]);

        h.lost = () => false;
        await h.load();
        expect(h.started).toHaveLength(1);
        expectPlaying(h);
    });

    it('at bridge ready: the booting game is stopped with the new message; loaded again with the index back it plays', async () => {
        const h = harness(SERVED);
        h.lost = (n) => n === 2; // the init's read answers, the bridge-ready one fails
        await h.load();
        expect(h.started).toHaveLength(1);
        expectLostIndex(h, SERVED);

        await h.load();
        expect(h.started).toHaveLength(2);
        expectPlaying(h);
    });

    it('a real custom set: the new message while the index is lost, the old one once it is read', async () => {
        const h = harness(CUSTOM);
        h.lost = () => true;
        await h.load();
        expectLostIndex(h, CUSTOM);

        h.lost = () => false;
        await h.load();
        expect(h.said()).toEqual(oldMessage(CUSTOM_ID));
        expect(h.started).toEqual([]);
    });

    it('a real custom set with the index read: status, box, log and refusal unchanged', async () => {
        const h = harness(CUSTOM);
        await h.load();
        expect(h.said()).toEqual(oldMessage(CUSTOM_ID));
        expect(h.logs).toContain(`${CUSTOM_HEADING} — ${unservedAtlasWhy(CUSTOM_ID)}`);
        expect(h.panel._apLoadRefusal).toBe(`atlas: ${unservedAtlasWhy(CUSTOM_ID)}`);
        expect(h.started).toEqual([]);
    });
});
