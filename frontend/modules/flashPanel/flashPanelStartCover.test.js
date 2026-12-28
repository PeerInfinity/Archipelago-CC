/**
 * Seedling's loading cover comes BEFORE the room-building code is downloaded (⚖ the maintainer 2026-12-28, "Cover, error stays").
 * Driven on a bare panel through the real `_startSeedlingRandomizer`, the real cover (`_seedlingOverlay`), `focusGame` and
 * `_setGameUp`, over real presets. The wiring is imported by its URL below the page's base: each row's base is a folder of its
 * own whose wiring module is the row's (missing = the download fails; one that waits = it never ends).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = { payload: null, staticData: null, glue: null };
vi.mock('../stateManager/index.js', async (original) => ({
  ...(await original()),
  getLastRawJsonData: () => state.payload,
  stateManagerProxySingleton: { getStaticData: () => state.staticData, getLatestStateSnapshot: () => null },
}));
vi.mock('./index.js', async (original) => ({ ...await original(), getSeedlingRegionGlue: () => state.glue }));

const { FlashPanelUI } = await import('./flashPanelUI.js');
const { AP_ASSET_PATHS, loadSeedlingRandomizer, runSeedlingRandomizerLoad } = await import('./seedlingRandomizerWiring.js');
const { atlasIndexPath, atlasPathInIndex } = await import('./mapDocumentPath.js');
const { buildNameFromWasmPath } = await import('./seedlingRandomizerEligibility.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { fakeDocument, keySwallowed, withFocusAndFrameWindows } = await import('../commonUI/rulesPendingNotice.testkit.js');

const FRONTEND = path.resolve(import.meta.dirname, '../..');
const preset = (name) => JSON.parse(fs.readFileSync(path.join(FRONTEND, `presets/${name}/AP_1/AP_1_rules.json`), 'utf8'));
const GENERATED = preset('seedling_generated_room');
const ORIGINAL = preset('seedling_playthrough');
const ATLAS = preset('seedling_atlas_location');
const SHUFFLED = preset('seedling_er');
const PREPARING = 'preparing randomized rooms…';
const RUNTIMES = ['js', 'wasm'];

let doc, tmp, wiring;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'start-cover-'));
  fs.mkdirSync(path.join(tmp, 'modules/flashPanel'), { recursive: true });
  wiring = globalThis.__startCoverWiring = { run: runSeedlingRandomizerLoad, load: async () => ({ stale: true, why: 'stale' }) };
  doc = globalThis.document = withFocusAndFrameWindows(fakeDocument());
  doc.baseURI = pathToFileURL(tmp + path.sep).href;
  state.glue = { substrateIds: new Set(['flash_seedling', 'flash_seedling_gen']), setCheckBinding() {} };
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
  delete globalThis.document;
  delete globalThis.__startCoverWiring;
});

/** The page's wiring module: `head` runs before it is there. Without this call its download fails. */
const serveWiring = (head = '') => fs.writeFileSync(path.join(tmp, 'modules/flashPanel/seedlingRandomizerWiring.js'),
  `${head}\nconst w = globalThis.__startCoverWiring;\nconst load = (a) => w.load(a);\n`
  + 'export { load as loadSeedlingGenerated, load as loadSeedlingRandomizer };\nexport const runSeedlingRandomizerLoad = (a) => w.run(a);\n');

function use(rules) {
  state.payload = { source: 'x', rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } };
  state.staticData = { flash_panel: rules.flash_panel['1'], playerId: '1', locations: new Map(), game_name: rules.game_name };
}

const live = [];
afterEach(() => { for (const ui of live.splice(0)) clearTimeout(ui._focusTimer); });

function panel(transport = 'js') {
  const ui = Object.create(FlashPanelUI.prototype);
  const log = [];
  Object.defineProperty(ui, 'eventBus', { value: { publish() {}, subscribe() {}, unsubscribe() {} }, configurable: true });
  Object.assign(ui, {
    componentState: {}, transport, flashObjectId: 'game', log, _panelLog: (t) => log.push(t), _renderCheckpoints() {}, _showTeleportOff() {},
    _loadConfig: async () => ({ builds: [{ name: buildNameFromWasmPath(state.staticData.flash_panel.wasm), capabilities: ['apitem'] }] }),
    _customSetRefusal: async () => null, _fitStage() {}, _renderGameScope() {}, _bindJsSave: async () => {}, _bindCheckpoints: async () => {}, _unregisterClickActions() {}, _detachRegionGlue() {},
    swfContainer: doc.createElement('div'), stageElement: doc.createElement('div'), teleportRow: { style: {} }, rootElement: null,
  });
  // a new game: its frame, its adapter, and the load as the panel starts it at bridge ready
  ui.start = (focus = true) => {
    const frame = doc.createElement('iframe');
    const inner = { activeElement: null, defaultView: frame.contentWindow };
    const canvas = { ownerDocument: inner, focus() { inner.activeElement = canvas; } };
    Object.assign(frame, { contentDocument: { querySelector: () => canvas }, addEventListener() {}, removeEventListener() {} });
    ui.canvas = canvas;
    ui.game = frame;
    ui.swfContainer.appendChild(frame);
    const adapter = { detach() {}, teleport: () => true, bot: () => null, _getWin: () => null };
    ui.adapter = adapter;
    if (focus) ui.focusGame('the game started');
    return ui._startSeedlingRandomizer(adapter).finally(() => { if (ui.adapter === adapter) ui._setGameUp(true); });
  };
  doc.getElementById = (id) => (id === 'game' && ui.game?.parentNode ? ui.game : null);
  live.push(ui);
  return ui;
}
const cover = (ui) => ui.swfContainer.children.find((e) => e.className === 'flash-panel-ap-overlay' && e.style.display !== 'none') ?? null;
/** What reaches the game: a key press (the focus is on its canvas, and its window lets the key through), a touch button's, a click. */
const plays = (ui) => {
  const through = !keySwallowed(ui.game.contentWindow);
  return { keys: through && doc.activeElement === ui.game && ui.canvas.ownerDocument.activeElement === ui.canvas, touch: through,
    keyup: !keySwallowed(ui.game.contentWindow, 'keyup'), mouse: ui.game.style.pointerEvents !== 'none' };
};
const PLAYS = { keys: true, touch: true, keyup: true, mouse: true };
const BLOCKED = { keys: false, touch: false, keyup: true, mouse: false };
/** Under a refusal that stays up: a cover without the block, so the keys come back with the focus (a tab change). */
const REFUSED = { keys: false, touch: true, keyup: true, mouse: false };
const until = (what) => vi.waitFor(() => { expect(what()).toBeTruthy(); }, { timeout: 5000, interval: 5 });
const deferred = () => { const d = {}; d.promise = new Promise((r) => { d.resolve = r; }); return d; };

describe.each(RUNTIMES)('the cover at the start (%s)', (transport) => {
  it.each([['generated rooms', GENERATED], ['the original rooms', ORIGINAL]])('%s: up before the download is asked for', async (_l, rules) => {
    use(rules);
    serveWiring();
    const ui = panel(transport);
    let atAsk = null;
    const base = doc.baseURI;
    // the URL of the download is made from the page's base, right before it is asked for
    Object.defineProperty(doc, 'baseURI', { get() { atAsk ??= [cover(ui)?.textContent, plays(ui)]; return base; } });
    await ui.start();
    expect(atAsk).toEqual([PREPARING, BLOCKED]);
  });

  it('a download that fails: the cover stays with the error, the game takes no keys; another load takes it away', async () => {
    use(GENERATED);
    const ui = panel(transport);
    await ui.start();
    expect(cover(ui).textContent).toMatch(/^the randomized rooms could not be prepared — .*[^.]\. Reloading the page may help\.$/s);
    expect(ui.log.join()).not.toMatch(/Reloading/);
    expect(plays(ui)).toEqual(BLOCKED);
    serveWiring();
    ui._teardownForReinit();
    expect(cover(ui)).toBeNull();
    await ui.start();
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
  });

  it('the same world loaded again after a failure starts again; after a load that worked it starts nothing', async () => {
    use(GENERATED);
    const ui = panel(transport);
    let started = null;
    Object.assign(ui, { isInitialized: true, _lastFlashPanelKey: JSON.stringify(state.staticData.flash_panel), _reloadRulesDerived() {},
      _initializeAdapter() { ui.isInitialized = true; started = ui.start(); } });
    await ui.start();
    expect(cover(ui)).not.toBeNull();
    serveWiring();
    ui._onRulesLoaded();
    expect(started).not.toBeNull();
    await started;
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
    started = null;
    ui._onRulesLoaded();
    expect(started).toBeNull();
  });

  it('a load that throws after its cover had gone: the game plays, and the same world loaded again starts nothing', async () => {
    use(GENERATED);
    serveWiring();
    const ui = panel(transport);
    let started = false;
    Object.assign(ui, { isInitialized: true, _lastFlashPanelKey: JSON.stringify(state.staticData.flash_panel), _reloadRulesDerived() {},
      _initializeAdapter() { started = true; } });
    wiring.load = async () => ({ eligibility: { eligible: true }, delivery: {}, checkBinding: {}, table: new Map() });
    wiring.run = async ({ overlay }) => { overlay.hide(); throw new Error('late'); };
    await ui.start();
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
    ui._onRulesLoaded();
    expect(started).toBe(false);
  });

  it('a download that never ends: it goes on preparing', async () => {
    use(GENERATED);
    const asked = deferred();
    wiring.asked = asked.resolve;
    serveWiring('globalThis.__startCoverWiring.asked(); await new Promise(() => {});');
    const ui = panel(transport);
    let ended = false;
    ui.start().finally(() => { ended = true; });
    await asked.promise;
    await new Promise((r) => setTimeout(r, 30));
    expect([ended, cover(ui)?.textContent, plays(ui)]).toEqual([false, PREPARING, BLOCKED]);
  });
});

describe.each(RUNTIMES)('every way out takes the cover away and gives the keys back (%s)', (transport) => {
  const eligible = { eligibility: { eligible: true }, delivery: null, checkBinding: {}, table: new Map(), arm: 'atlas' };
  it.each([
    ['another world was asked for meanwhile', async () => ({ stale: true, why: 'stale' })],
    ['the world keeps its original rooms', async () => ({ eligibility: { eligible: false }, why: 'no placement' })],
    ['no glue', async () => { state.glue = null; return eligible; }],
    ['rooms that are only bound, nothing delivered', async () => eligible],
  ])('%s', async (_label, load) => {
    use(ATLAS);
    serveWiring();
    let during = null;
    const ui = panel(transport);
    wiring.load = async (a) => { during = [cover(ui)?.textContent, plays(ui)]; return load(a); };
    await ui.start();
    expect(during).toEqual([PREPARING, BLOCKED]);
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
  });

  it.each(['the download', 'the assets', 'the save'])('another world is loaded during %s: the old load leaves the new one\'s cover and focus alone', async (at) => {
    if (at === 'the save' && transport === 'js') return; // the original's step only
    use(GENERATED);
    const [asked, gate, second] = [deferred(), deferred(), deferred()];
    wiring.asked = asked.resolve;
    wiring.gate = gate.promise;
    serveWiring(at === 'the download' ? 'globalThis.__startCoverWiring.asked(); await globalThis.__startCoverWiring.gate;' : '');
    let n = 0;
    wiring.load = async () => {
      n += 1;
      if (at !== 'the download' && n === 1) { if (at === 'the assets') { asked.resolve(); await gate.promise; } return eligible; }
      await second.promise;
      return eligible;
    };
    const ui = panel(transport);
    if (at === 'the save') {
      let first = true;
      ui._prepareWasmSave = async () => { if (first) { first = false; asked.resolve(); await gate.promise; } return null; };
    }
    const old = ui.start();
    await asked.promise;
    ui._teardownForReinit();
    const next = ui.start();
    await until(() => cover(ui));
    gate.resolve();
    await old;
    expect([cover(ui)?.textContent, plays(ui)]).toEqual([PREPARING, BLOCKED]);
    second.resolve();
    await next;
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
  });
});

describe.each(RUNTIMES)('the data files are part of the download (%s)', (transport) => {
  /** The real loader over the real files; `lost` = the file that cannot be fetched. */
  const load = async (rules, lost = null) => {
    use(rules);
    serveWiring();
    const ui = panel(transport);
    const manifest = ui._loadConfig;
    const asked = [];
    ui._loadConfig = async (url) => {
      if (/builds\.json$/.test(url)) return manifest();
      asked.push(path.basename(url));
      if (lost && url.endsWith(lost)) throw new Error('HTTP 404');
      return JSON.parse(fs.readFileSync(path.join(FRONTEND, path.relative(tmp, new URL(url).pathname)), 'utf8'));
    };
    wiring.load = async (a) => { ui.answer = await loadSeedlingRandomizer({ ...a, library: null, baseUrl: doc.baseURI,
      importModule: (url) => import(pathToFileURL(path.join(FRONTEND, path.relative(tmp, new URL(url).pathname))).href) }); return ui.answer; };
    await ui.start();
    if (lost) expect(asked).toContain(path.basename(lost));
    return ui;
  };
  const RECORDS = path.basename(AP_ASSET_PATHS.recordSet);
  const INDEX = path.basename(atlasIndexPath());
  const { atlas_id: ID } = ATLAS.region_atlas['1'];
  const DOCUMENT = atlasPathInIndex(JSON.parse(fs.readFileSync(path.join(FRONTEND, atlasIndexPath()), 'utf8')), ID);

  it.each([
    ['the room records', ORIGINAL, RECORDS], ['the map', ORIGINAL, 'seedling-map.json'], ['the atlas index', ORIGINAL, INDEX],
    ['the room records, rooms that are only bound', ATLAS, RECORDS], ['the atlas index, rooms that are only bound', ATLAS, INDEX],
    ['the atlas document', ATLAS, DOCUMENT],
  ])('%s cannot be fetched: the error stays and blocks', async (_l, rules, lost) => {
    const ui = await load(rules, lost);
    expect(ui.answer.eligibility.eligible).toBe(false);
    ui.onShow();
    expect(cover(ui)?.textContent).toMatch(/^the randomized rooms could not be prepared — /);
    expect(plays(ui)).toEqual(BLOCKED);
  });

  it('a shuffled world: the text of its own', async () => {
    const ui = await load(SHUFFLED, RECORDS);
    expect(cover(ui)?.textContent).toMatch(/shuffled rooms were not delivered: .*\)\. Reloading the page may help\.$/s);
    expect(plays(ui)).toEqual(BLOCKED);
  });

  it('nothing lost: an atlas the index does not list is refused as before, the cover goes and the game plays', async () => {
    const other = structuredClone(ATLAS);
    other.region_atlas['1'].atlas_id = 'not-served';
    const ui = await load(other);
    expect(ui.answer.eligibility.failed).toBe('atlas');
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
  });

  it('nothing lost: a held set that cannot be read, the same', async () => {
    use(ORIGINAL);
    serveWiring();
    const ui = panel(transport);
    const held = { url: 'levelSetCache:x', ok: false, held: { set_id: 'x' } };
    wiring.load = async () => ({ eligibility: { eligible: false, failed: 'assets' }, why: 'assets: x', assets: { recordSet: held, map: held } });
    await ui.start();
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
  });

  it('a file that was lost but did not stop the load changes nothing', async () => {
    use(ATLAS);
    serveWiring();
    const ui = panel(transport);
    ui._loadConfig = ((manifest) => async (url) => { if (/builds/.test(url)) return manifest(); throw new Error('HTTP 404'); })(ui._loadConfig);
    wiring.load = async (a) => { await a.fetchJson('x.json').catch(() => {});
      return { eligibility: { eligible: true }, delivery: null, checkBinding: {}, table: new Map(), arm: 'atlas' }; };
    await ui.start();
    expect([cover(ui), plays(ui)]).toEqual([null, PLAYS]);
  });
});

describe('the refusals that stay up keep their own rules: no block, the keys come back after a tab change', () => {
  it('a refused delivery', async () => {
    use(GENERATED);
    serveWiring();
    const ui = panel();
    wiring.load = async () => ({ eligibility: { eligible: true }, checkBinding: {}, table: new Map(), set: { rooms: [] },
      delivery: { attachBot() {}, deliver: () => ({ ok: false, why: 'no' }) } });
    state.glue.setDelivery = () => {};
    wiring.run = (a) => runSeedlingRandomizerLoad({ ...a, waitFrame: async () => {} });
    await ui.start();
    expect(cover(ui).textContent).toMatch(/^the randomized rooms did NOT load — no/);
    expect(cover(ui).textContent).not.toMatch(/Reloading/);
    expect(plays(ui)).toEqual(REFUSED);
    ui.onShow();
    expect(plays(ui)).toEqual({ ...REFUSED, keys: true });
  });

  it('a shuffled world that keeps its original rooms: its refusal covers a game that has the keys', async () => {
    use(SHUFFLED);
    serveWiring();
    const ui = panel();
    wiring.load = async () => ({ eligibility: { eligible: false }, why: 'no placement' });
    await ui.start();
    expect(cover(ui).textContent).toMatch(/no placement/);
    expect(cover(ui).textContent).not.toMatch(/Reloading/);
    expect(plays(ui)).toEqual(PLAYS);
  });

  it('a shuffled world whose load threw: its text on the loading cover, which blocks', async () => {
    use(SHUFFLED);
    const ui = panel();
    await ui.start();
    ui.onShow();
    expect(cover(ui).textContent).toMatch(/shuffled rooms were not delivered: .*\)\. Reloading the page may help\.$/s);
    expect(plays(ui)).toEqual(BLOCKED);
  });

  it('a text that ends its own sentence gets no second full stop', async () => {
    use(GENERATED);
    serveWiring();
    wiring.load = async () => { throw new Error('It broke.'); };
    const ui = panel();
    await ui.start();
    expect(cover(ui).textContent).toBe('the randomized rooms could not be prepared — It broke. Reloading the page may help.');
  });
});

describe('the keys under the cover', () => {
  /** A load that waits, or one whose download failed. */
  const under = async (what) => {
    use(GENERATED);
    if (what === 'waiting') serveWiring('await new Promise(() => {});');
    const ui = panel();
    const run = ui.start();
    if (what === 'waiting') await until(() => cover(ui)); else await run;
    return ui;
  };
  it.each(['waiting', 'the error'])('%s: the tab shown again, or a region loaded, does not give them to the game', async (what) => {
    const ui = await under(what);
    ui.onShow();
    expect(plays(ui)).toEqual(BLOCKED);
  });

  it('a focus still being tried when the cover comes stops', async () => {
    use(GENERATED);
    serveWiring('await new Promise(() => {});');
    const ui = panel();
    ui.start(false);
    ui._focusTimer = null;
    await until(() => cover(ui));
    ui._teardownForReinit();
    // the game's canvas is not there at the first try
    const real = doc.getElementById;
    let tries = 0;
    doc.getElementById = (id) => (id === 'game' && tries++ === 0 ? null : real(id));
    ui.start();
    await until(() => cover(ui));
    await new Promise((r) => setTimeout(r, 1100));
    expect(plays(ui)).toEqual(BLOCKED);
  });

  it('the player\'s own cover over the error, and gone again: the error is there and the game takes no keys', async () => {
    let active = null;
    vi.spyOn(centralRegistry, 'getPublicFunction').mockImplementation((_m, f) => (
      { getActiveSubstrate: () => active, getWarehouse: () => new Map() }[f] ?? null));
    const make = doc.createElement;
    doc.createElement = (tag) => {
      const e = make(tag);
      e.addEventListener ??= () => {};
      e.replaceChildren = (...k) => { e.textContent = ''; e.append(...k); };
      return e;
    };
    const ui = await under('the error');
    expect(ui._covered).toBe(true);
    ui.onShow();
    active = { substrate: 'flash_seedling_gen', componentType: 'flashPanel', label: 'Seedling' };
    ui._updateCover();
    expect(ui._covered).toBe(false);
    expect(cover(ui)?.textContent).toMatch(/could not be prepared/);
    expect(plays(ui)).toEqual(BLOCKED);
  });
});
