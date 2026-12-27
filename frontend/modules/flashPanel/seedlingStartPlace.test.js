/**
 * ⛓ A NEW GAME STARTS IN FRONT OF THE HOUSE, whatever is still loading (⚖ the maintainer 2026-12-26).
 *
 * The start place is proven by the sub-region partition (`bootSpawnIn`); without it the answer is the start region's
 * first exit. The panel used to fetch that file at every rules load and drop the old copy first, so a start hop before
 * the answer (a slow file, or the same world loaded again) landed at that exit. The binding now HAS the file. Every row
 * holds back every request; places are DERIVED from the committed presets.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = { payload: null, staticData: null, glue: null };
vi.mock('../stateManager/index.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getLastRawJsonData: () => state.payload,
    stateManagerProxySingleton: { getStaticData: () => state.staticData },
}));
vi.mock('./index.js', async (importOriginal) => ({ ...(await importOriginal()), getSeedlingRegionGlue: () => state.glue }));

const { FlashPanelUI } = await import('./flashPanelUI.js');
const { SeedlingRegionGlue, POSITION_POLL_MS } = await import('./seedlingRegionGlue.js');
const { PLAYER_LANDING_OFFSET, seedlingStartSpawn } = await import('./seedlingRegionBinding.js');
const { substrateRegistryEntry: seedlingEntry, FLASH_SEEDLING_SUBSTRATE_ID } = await import('./flashSeedlingLibrary.js');
const { substrateRegistryEntry: genEntry } = await import('./flashSeedlingGenLibrary.js');
const { findStartRegion } = await import('../procgenPlayer/procgenPlayerEngine.js');

const PRESET_DIR = fileURLToPath(new URL('../../presets/', import.meta.url));
const PARTITION = JSON.parse(readFileSync(new URL('./atlases/seedling-subregion-partition.json', import.meta.url), 'utf8'));
const ENTRIES = new Map([seedlingEntry, genEntry].map((e) => [e.id, e]));

/** `{region, world}` of a preset's start hop when it enters a Seedling room, else null. */
function startOf(rules) {
    const sidecars = rules.preset_sidecars?.['1'] ?? {};
    const hop = findStartRegion(rules, '1', { has: (r) => Object.hasOwn(sidecars, r) });
    const entry = ENTRIES.get(sidecars[hop?.region]?.substrate);
    return entry ? { region: hop.region, world: entry.deserializeWorld(sidecars[hop.region].playable_payload) } : null;
}
const STARTS = readdirSync(PRESET_DIR).filter((d) => d.startsWith('seedling'))
    .flatMap((d) => readdirSync(`${PRESET_DIR}${d}`).map((a) => `${d}/${a}/${a}_rules.json`))
    .filter((f) => existsSync(`${PRESET_DIR}${f}`))
    .map((preset) => { const rules = JSON.parse(readFileSync(`${PRESET_DIR}${preset}`, 'utf8')); return { preset, rules, ...startOf(rules) }; })
    .filter((s) => s.world);

const at = (s) => [s.level, s.x, s.y];
const right = (world) => at(seedlingStartSpawn({ world, partition: PARTITION }));
const without = (world) => at(seedlingStartSpawn({ world }));
const hop = ({ region, world }, extra = {}) => ({ region_id: region, world, arrivedFrom: { exit_id: 'GameStart', source_region: 'Menu' }, startHop: true, ...extra });
const DEEP = STARTS.find((s) => s.preset.startsWith('seedling_playthrough/'));

/** A glue with a game that reports, the position timer in the test's hand, and a bare panel over it. */
function game({ level = 0 } = {}) {
    const g = { clock: 0, sent: [], moves: [], live: null, tick: null, lines: [] };
    g.glue = state.glue = new SeedlingRegionGlue({
        now: () => g.clock,
        eventBus: { subscribe: () => () => {}, publish: () => {} },
        getPanel: () => ({ _panelLog: (m) => g.lines.push(m) }),
        getDispatcher: () => ({ publish: (_n, d) => g.moves.push(d) }),
        getProcgen: () => ({ getRegionInfo: () => ({ substrate: FLASH_SEEDLING_SUBSTRATE_ID }) }),
        timers: { setInterval: (fn, ms) => { expect(ms).toBe(POSITION_POLL_MS); g.tick = fn; return 1; }, clearInterval: () => {} },
    });
    g.glue.start();
    g.adapter = {
        teleport: (t) => { g.sent.push(at(t)); g.live = { level: t.level, x: t.x + PLAYER_LANDING_OFFSET, y: t.y + PLAYER_LANDING_OFFSET }; },
        _getFlash: () => ({ botStatus: () => JSON.stringify(g.live) }),
    };
    g.panel = Object.assign(Object.create(FlashPanelUI.prototype), { componentState: {}, adapter: g.adapter, isInitialized: true, _panelLog: (m) => g.lines.push(m) });
    /** Rules in: the first ones with the attach, later ones over the running game (same wiring: nothing re-mounts). */
    g.rules = (rules) => {
        state.payload = { source: 'test', rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } };
        state.staticData = { flash_panel: rules.flash_panel };
        g.panel._lastFlashPanelKey = JSON.stringify(rules.flash_panel);
        if (g.up) return g.panel._onRulesLoaded();
        g.up = true;
        g.panel._attachRegionGlue(g.adapter);
        return g.report(level);
    };
    g.report = (l) => g.adapter.onStateReport('level', l);
    g.wait = (ms) => { for (const end = g.clock + ms; g.clock < end;) { g.clock += POSITION_POLL_MS; g.tick?.(); } };
    return g;
}

let hadDocument;
let previousDocument;
beforeEach(() => {
    hadDocument = 'document' in globalThis;
    previousDocument = globalThis.document;
    globalThis.document = { baseURI: 'http://localhost/frontend/' };
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))); // no request is ever answered
});
afterEach(() => {
    vi.unstubAllGlobals();
    if (hadDocument) globalThis.document = previousDocument;
    else delete globalThis.document;
});

describe('a new game starts in front of the house', () => {
    it('every committed Seedling preset, no request answered: a fresh game and the same world loaded again', () => {
        const moved = [];
        for (const s of STARTS) {
            const g = game();
            const again = structuredClone(s.rules); // a load of the same file: new objects
            g.rules(s.rules);
            g.glue.handleLoadRegion(hop(s));
            g.rules(again);
            g.glue.handleLoadRegion(hop({ region: s.region, world: startOf(again).world }));
            expect(g.sent, s.preset).toEqual([right(s.world), right(s.world)]);
            if (String(right(s.world)) !== String(without(s.world))) moved.push(s.preset);
        }
        // the premise: the partition decides for some presets, and changes nothing for the others
        expect(moved.length).toBeGreaterThan(0);
        expect(moved.length).toBeLessThan(STARTS.length);
        expect(fetch.mock.calls.filter(([url]) => /partition/.test(String(url)))).toEqual([]);
    });

    it('a start hop before any rules have reached the panel, and a second one', () => {
        const g = game();
        g.glue.attachAdapter(g.adapter);
        g.report(0);
        g.glue.handleLoadRegion(hop(DEEP));
        g.clock += 60000;
        g.glue.handleLoadRegion(hop(DEEP));
        expect(g.sent).toEqual([right(DEEP.world), right(DEEP.world)]);
        expect(right(DEEP.world)).not.toEqual(without(DEEP.world));
    });

    it('right after the same world is loaded again: a Restart, the randomized load\'s reset, and a set with its own start', () => {
        const g = game();
        g.rules(DEEP.rules);
        g.glue.handleLoadRegion(hop(DEEP));
        g.rules(structuredClone(DEEP.rules));
        expect(at(g.glue.binding.startSpawn({ set: null }))).toEqual(right(DEEP.world)); // what the reset asks
        g.glue.handleLoadRegion(hop(DEEP, { restart: true }));
        expect(g.sent.at(-1)).toEqual(right(DEEP.world));
        g.glue.binding.setStartSet({ start: { level: 0, x: 48, y: 160 } });
        g.glue.handleLoadRegion(hop(DEEP, { restart: true }));
        expect(g.sent.at(-1)).toEqual([0, 48, 160]);
    });
});

describe('the sub-region map is there in the turn the rules are', () => {
    it('position reads from then on — before the start hop, after it, and after the world is loaded again — move nobody', () => {
        const g = game();
        const [level, x, y] = right(DEEP.world); // where the game itself boots
        g.live = { level, x: x + PLAYER_LANDING_OFFSET, y: y + PLAYER_LANDING_OFFSET };
        g.rules(DEEP.rules);
        expect(g.glue.binding.subRegions).toBeTruthy();
        g.wait(1000);
        g.glue.handleLoadRegion(hop(DEEP));
        g.wait(1000);
        g.rules(structuredClone(DEEP.rules));
        g.wait(1000);
        g.glue.handleLoadRegion(hop(DEEP));
        g.wait(1000);
        expect(g.glue.stats.positionReads).toBeGreaterThan(0);
        expect(g.moves).toEqual([]);
        expect(g.glue.binding.region).toBe(DEEP.region);
    });

    it('ANOTHER world\'s rules over the running game: a read before its start hop does not move the old region', () => {
        const other = STARTS.find((s) => s.preset.startsWith('seedling_atlas/'));
        const g = game();
        g.rules(DEEP.rules);
        g.glue.handleLoadRegion(hop(DEEP));
        g.wait(1000);
        g.rules(other.rules);
        g.wait(1000);
        expect(g.moves).toEqual([]);
        g.glue.handleLoadRegion(hop(other));
        g.wait(1000);
        expect(g.moves).toEqual([]);
        expect(g.sent.at(-1)).toEqual(right(other.world));
    });
});
