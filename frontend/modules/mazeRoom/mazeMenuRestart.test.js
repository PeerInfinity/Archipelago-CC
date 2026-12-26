/**
 * The Menu panel's Restart in a world that starts in a maze (⚖ the maintainer 2026-12-26, 0fb7430f): which committed worlds it
 * goes on in, the way through the three real modules (menuPanel, procgenPlayer, this one; no maze panel is open), and the walk
 * that it ends, in the JS view and in the NES view.
 *
 * Mutants, each red here: any flag is enough; the flag is not asked; Loop mode too; the bot's walk goes on; its question is
 * still answered.
 */
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import settingsManager from '../../app/core/settingsManager.js';
import { substrateRegistryEntry as seedling } from '../flashPanel/flashSeedlingLibrary.js';
import { substrateRegistryEntry as seedlingGen } from '../flashPanel/flashSeedlingGenLibrary.js';
import * as menuPanel from '../menuPanel/index.js';
import { RESTARTED_EVENT } from '../menuPanel/menuPanelEngine.js';
import { closeRigs, cross, makeRig, seq } from '../nesMaze/loopModeRig.testkit.js';
import * as procgenPlayer from '../procgenPlayer/index.js';
import { buildWarehouse, findStartRegion } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import * as mazeRoom from './index.js';
import { PARTS, everyone, regions, rules } from './playthroughMaze.testkit.js';
import { mazeAnswersRestart, onMenuRestarted } from './mazeMenuRestart.js';

const START = regions.Menu.exits[0].connected_region, seedlingStart = START, seedlingMaze = rules;
const payloadOf = (rawJsonData, playerId = '1') => ({ rawJsonData, selectedPlayerInfo: { playerId } });

describe('which worlds', () => {
    afterEach(() => substrateRegistry.clear());

    it('of the committed ones: those that start in a maze and have the flag, with no room of a game that warps by itself', () => {
        const root = new URL('../../presets/', import.meta.url), entry = (id) => ({ id, loadRegionEvent: `${id}:loadRegion`, deserializeWorld: () => ({}) });
        const seen = [];
        for (const game of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
            for (const ap of fs.readdirSync(new URL(`${game.name}/`, root))) {
                const file = new URL(`${game.name}/${ap}/${ap}_rules.json`, root), text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
                if (!text.includes('"preset_sidecars"')) continue;
                const doc = JSON.parse(text);
                for (const p of Object.keys(doc.preset_sidecars)) {
                    substrateRegistry.clear();
                    const ids = new Set(Object.values(doc.preset_sidecars[p]).map((s) => s?.substrate).filter(Boolean));
                    for (const id of ids) {
                        const own = [seedling, seedlingGen].find((e) => e.id === id);
                        substrateRegistry.register({ ...entry(id), ...(own ? { restartWarp: own.restartWarp } : {}) });
                    }
                    const warehouse = buildWarehouse(doc, p, substrateRegistry), hop = warehouse && findStartRegion(doc, p, warehouse);
                    if (!hop) continue;
                    const procgen = { getWarehouse: () => warehouse, getResolvedStartRegion: () => hop.region, getRegionInfo: (r) => warehouse.get(r) ?? null };
                    seen.push({ world: `${game.name}/${ap}/${p}`, maze: warehouse.get(hop.region).substrate === 'maze', flag: doc.exporter?.[p]?.return_to_menu === true,
                        warps: [...ids].some((id) => id === seedling.id || id === seedlingGen.id), answers: mazeAnswersRestart({ payload: payloadOf(doc, p), procgen }) });
                }
            }
        }
        const count = (f) => seen.filter(f).length;
        for (const s of seen) expect(s.answers, s.world).toBe(s.maze && s.flag && !s.warps);
        // one of each kind at least, or the line above says nothing
        expect([count((s) => s.answers) > 0, count((s) => s.maze && s.flag && s.warps) > 0, count((s) => s.maze && !s.flag) > 0, count((s) => !s.maze && s.flag) > 0])
            .toEqual([true, true, true, true]);
    }, 120000);
});

describe('through the three modules, with no maze panel open', () => {
    let here, moves, loaded, subs, offs;
    const small = (flag) => ({
        start_regions: { 1: ['Menu'] }, exporter: { 1: flag ? { return_to_menu: true } : {} },
        regions: { 1: { Menu: { exits: [{ name: 'GameStart', connected_region: 'Room' }], locations: [] }, Room: { exits: [], locations: [] }, Else: { exits: [], locations: [] } } },
        preset_sidecars: { 1: { Room: { substrate: 'maze', playable_payload: { tag: 'room' } }, Else: { substrate: 'other', playable_payload: { tag: 'else' } } } },
    });
    async function boot({ flag = true, skip = true, loop = false } = {}) {
        here = 'Menu'; moves = []; loaded = []; subs = new Map();
        const bus = {
            publish: (e, d) => { if (e === 'maze:loadRegion') loaded.push(d); for (const f of [...(subs.get(e) ?? [])]) f(d); },
            subscribe: (e, f) => { subs.set(e, [...(subs.get(e) ?? []), f]); return () => subs.set(e, subs.get(e).filter((g) => g !== f)); },
        };
        const api = (more = {}) => new Proxy(more, { get: (t, k) => t[k] ?? (() => {}) });
        let receive;
        const dispatcher = { publish: (_e, d) => { moves.push(d); receive(d); if (d.targetRegion) here = d.targetRegion; }, publishToNextModule: () => {} };
        centralRegistry.publicFunctions.clear();
        for (const [m, n, f] of [['gameState', 'getCurrentRegion', () => here], ['gameState', 'getState', () => ({ startRegions: ['Menu'] })], ['gameState', 'clearPath', () => {}],
            ['loops', 'isLoopModeActive', () => loop], ['loops', 'getLoopState', () => ({ restartFromStart: () => {} })]]) centralRegistry.registerPublicFunction(m, n, f);
        vi.spyOn(settingsManager, 'updateSetting').mockResolvedValue(undefined);
        vi.spyOn(settingsManager, 'getSetting').mockImplementation(async (_k, d) => d);
        const publicOf = { registerPublicFunction: (m, n, f) => centralRegistry.registerPublicFunction(m, n, f) };
        for (const m of [menuPanel, procgenPlayer, mazeRoom]) m._testOnly_resetModuleState();
        substrateRegistry.clear();
        mazeRoom.register(api());
        const maze = substrateRegistry.get('maze');
        substrateRegistry.clear();
        for (const e of [{ ...maze, deserializeWorld: (w) => w }, { ...maze, id: 'other', loadRegionEvent: 'other:loadRegion', deserializeWorld: (w) => w }]) substrateRegistry.register(e);
        vi.stubGlobal('document', { createElement: () => ({}), head: { appendChild: () => {} } });
        try { menuPanel.register(api(publicOf)); } finally { vi.unstubAllGlobals(); }
        procgenPlayer.register(api({ ...publicOf, registerDispatcherReceiver: (_m, _e, f) => { receive = f; } }));
        const init = api({ getEventBus: () => bus, getDispatcher: () => dispatcher, getLogger: () => api(), getModuleFunction: (m, n) => centralRegistry.getPublicFunction(m, n) });
        offs = [];
        for (const [name, m] of [['menuPanel', menuPanel], ['procgenPlayer', procgenPlayer], ['mazeRoom', mazeRoom]]) offs.push(await m.initialize(name, 0, init));
        await menuPanel.setSkipMenuEnabled(skip);
        bus.publish('stateManager:rawJsonDataLoaded', payloadOf(small(flag)));
        bus.publish('stateManager:rulesLoaded', {});
        dispatcher.publish('user:regionMove', { sourceRegion: here, targetRegion: 'Else', exitName: null });
        moves.length = loaded.length = 0;
        menuPanel.restart();
    }
    beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); });
    afterEach(() => { for (const off of offs) off?.(); for (const m of [menuPanel, procgenPlayer, mazeRoom]) m._testOnly_resetModuleState(); substrateRegistry.clear(); centralRegistry.publicFunctions.clear(); vi.restoreAllMocks(); });

    it('from a room of another kind: to the menu, and on into the start room, which waits for the panel', async () => {
        await boot();
        expect([here, moves.map((m) => m.targetRegion), loaded.map((l) => [l.region_id, l.startHop, l.restart])]).toEqual(['Room', ['Menu', 'Room'], [['Room', true, true]]]);
        expect(mazeRoom.consumePendingLoadRegion()?.region_id).toBe('Room');
    });
    it.each([['"Skip the menu" is off', { skip: false }], ['the world has no flag', { flag: false }]])('%s: the player stays on the menu', async (_why, how) => {
        await boot(how);
        expect([here, loaded]).toEqual(['Menu', []]);
    });
    it('Loop mode: nothing is added to what Loops does', async () => {
        await boot({ loop: true });
        expect([here, moves]).toEqual(['Else', []]);
    });
    it('the module is gone: it does not answer any more', async () => {
        await boot({ skip: false });
        await menuPanel.setSkipMenuEnabled(true);
        offs.pop()();
        for (const f of subs.get(RESTARTED_EVENT) ?? []) f({ mode: 'world', target: 'Menu' });
        expect(here).toBe('Menu');
    });
});

describe.each(['js', 'nes'])('the walk that a Restart ends, in the %s view', (view) => {
    afterEach(closeRigs);
    const HELD = Object.fromEntries(Object.entries(rules.items['1']).filter(([n]) => n !== 'Goal').map(([n, i]) => [n, i.max_count ?? 9]));
    const places = new Map(Object.values(regions).flatMap((r) => (r.locations ?? []).map((l) => [l.name, l])));
    async function rigAt(region, held = HELD, { world: rules = seedlingMaze, start: START = seedlingStart } = {}) {
        const R = await makeRig(rules, { view, start: START, held });
        vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => ({ locations: places, regions: new Map(Object.entries(regions)) }));
        await R.enter(region);
        R.failed = [];
        R.p.constructor.moduleApis.eventBus.subscribe('playback:walkFailed', (d) => R.failed.push(d.reason));
        R.restart = (mode = 'world') => {
            if (mode === 'loop') return onMenuRestarted({ mode }, { payload: payloadOf(rules), panel: R.p, procgen: R.procgen });
            R.move({ sourceRegion: R.gs.getCurrentRegion(), targetRegion: 'Menu', fromReset: true, updatePath: false });
            return onMenuRestarted({ mode: 'world', target: 'Menu' }, { payload: payloadOf(rules), panel: R.p, procgen: R.procgen });
        };
        R.procgen = {
            getWarehouse: () => centralRegistry.getPublicFunction('procgenPlayer', 'getWarehouse')(), getResolvedStartRegion: () => START,
            getRegionInfo: (r) => centralRegistry.getPublicFunction('procgenPlayer', 'getRegionInfo')(r),
            retakeStartHop: () => { R.move({ sourceRegion: 'Menu', targetRegion: START, exitName: 'GameStart', restart: true }); return { taken: true }; },
        };
        return R;
    }
    const atStart = (R) => { const { x, y } = R.p.world.sharedWorld.entrances[START]; return Array(view === 'nes' ? 3 : 2).fill(`${START} ${x},${y}`); };

    it('from everywhere in the start level: a fresh entry at the start', async () => {
        const level = START.split('__')[0], R = await rigAt(START);
        const parts = PARTS.filter((r) => r.split('__')[0] === level);
        expect(parts.length).toBeGreaterThan(1);
        for (const part of parts) {
            await R.enter(part);
            const was = R.p.state;
            was.broken = ['1,1']; // something opened in this visit
            expect(R.restart()).toBe(true);
            await R.run(1500);
            expect([everyone(R), R.p.state.broken]).toEqual([atStart(R), []]);
        }
        expect(R.errors).toEqual([]);
    }, 60000);

    it('from another part of the start level, after a block was pushed there: the block is back', async () => {
        const world = { ...structuredClone(cross), exporter: { 1: { return_to_menu: true } } }, R = await rigAt('A', {}, { world, start: 'A' });
        const blocks = () => [R.p.state.blocks, ...(view === 'nes' ? [R.session().reader().readRoom().state.blocks] : [])];
        const fresh = structuredClone(blocks()), began = everyone(R);
        for (const k of seq('E E E E')) await R.key(k);
        R.p._visualizer.lookAtRom();
        expect(R.gs.getCurrentRegion()).toBe('B');
        expect(blocks().at(-1)).not.toEqual(fresh[0]);
        expect(R.restart()).toBe(true);
        await R.run(1500);
        expect([blocks(), everyone(R), R.errors]).toEqual([fresh, began, []]);
    }, 60000);

    it('in the middle of the Playback Bot\'s walk: it is over, and the next one is walked to its end', async () => {
        const R = await rigAt(START), c = R.p.getPlaybackController(), exit = regions[START].exits.map((e) => e.name);
        const walk = () => exit.find((name) => c.walkTo({ kind: 'exit', name }) !== false && R.p._visualizer.getState().target);
        const name = walk();
        c.play(4);
        for (let i = 0; i < 100 && everyone(R).at(-1) === atStart(R)[0]; i++) await R.run(50);
        expect([everyone(R).at(-1) !== atStart(R)[0], R.gs.getCurrentRegion(), R.p._visualizer.isRunning()]).toEqual([true, START, true]);
        expect(R.restart()).toBe(true);
        await R.run(4000);
        expect([everyone(R), R.p._visualizer.getState().target ?? null, R.p._visualizer.isRunning()]).toEqual([atStart(R), null, false]);
        expect(walk()).toBe(name);
        c.play(20);
        await R.run(12000);
        expect([R.gs.getCurrentRegion(), R.failed, R.errors]).toEqual([regions[START].exits.find((e) => e.name === name).connected_region, [], []]);
    }, 60000);

    it('a Restart in Loop mode is Loops\' own: the walk here is not touched', async () => {
        const R = await rigAt(START), end = vi.spyOn(R.p, 'endWalkForRestart');
        expect([R.restart('loop'), R.log, end.mock.calls.length]).toEqual([false, [], 0]);
    }, 60000);

    it('an answer that comes after the Restart is nobody\'s: the next walk goes on', async () => {
        const [region, place] = Object.entries(regions).flatMap(([r, d]) => (d.locations ?? []).map((l) => [r, l])).find(([, l]) => l.name.startsWith('L16 flag 0:'));
        const R = await rigAt(region, { ...HELD, [place.item.name]: 0 }), c = R.p.getPlaybackController(), pings = [];
        vi.spyOn(stateManager, 'checkLocation').mockImplementation(async () => {}); // it does not open, so the answer is a no
        vi.spyOn(stateManager, 'pingWorker').mockImplementation(() => new Promise((done) => { pings.push(done); }));
        c.walkTo({ kind: 'location', name: place.name });
        c.play(20);
        await R.run(12000);
        expect(pings.length).toBeGreaterThan(0);
        expect(R.restart()).toBe(true);
        await R.run(1500);
        for (const done of pings) done();
        await R.run(3000);
        expect(R.failed).toEqual([]);
        expect(everyone(R)).toEqual(atStart(R));
    }, 60000);
});
