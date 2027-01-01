/**
 * An exit pressed in the Menu panel in Loop mode only writes the Loops queue, as a map's click does; the player goes when the
 * queue runs (⚖ the maintainer 2026-12-27, b37e1c0e). A real GameState, LoopState and PathFinder over a bus that delivers.
 * Menu leads to A, to B, and by a locked exit to Vault; A leads to B, and B nowhere. Leaving a room costs 1, leaving Menu nothing.
 *
 * Mutants (each red): the move sent in Loop mode too; the way added from the start; no question by hand; the locked exit queued;
 * the line on the press left out, or left standing; the words of Loop mode shown with it off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { GameState } from '../gameState/state.js';
import { LoopState } from '../loops/loopState.js';
import { dialogs } from '../loops/askNewLoop.js';
import { installRafShim, uninstallRafShim, makeStubStateManager } from '../loops/testHarness.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { FakeEl } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

const exit = (from, to, value = true) => ({ name: `${from}>${to}`, connected_region: to, access_rule: { type: 'constant', value } });
const EXITS = { Menu: [exit('Menu', 'A'), exit('Menu', 'B'), exit('Menu', 'Vault', false)], A: [exit('A', 'B')], B: [], Vault: [] };
const w = vi.hoisted(() => ({ regions: null }));
vi.mock('../stateManager/stateManagerProxySingleton.js', () => {
    const at = {
        getStaticData: () => ({ regions: w.regions, items: new Map(), groups: {} }),
        getLatestStateSnapshot: () => ({ inventory: {}, checkedLocations: [], flags: [], regionReachability: { Menu: 'reachable', A: 'reachable', B: 'reachable' } }),
        getStartRegions: () => ['Menu'],
        getEffectiveBidirectionalSetting: () => ({ assumeBidirectional: false }),
    };
    return { default: at, stateManagerProxySingleton: at };
});
const menu = await import('./index.js');
const { MenuPanelUI } = await import('./menuPanelUI.js');

let gs, ls, sent, question, answer, clock, offs, ui;
beforeEach(async () => {
    installRafShim();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    substrateRegistry.clear();
    centralRegistry.publicFunctions.clear();
    w.regions = new Map(Object.entries(EXITS).map(([name, exits]) => [name, { name, exits, locations: [] }]));
    [sent, question, answer, clock] = [[], null, null, 1000];
    const subs = new Map();
    const bus = { subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => subs.set(n, subs.get(n).filter((x) => x !== cb)); },
        publish: (n, d) => { for (const cb of subs.get(n) ?? []) cb(d); } };
    gs = new GameState(bus);
    ls = new LoopState();
    const move = ({ targetRegion, ...d }) => gs.setCurrentRegion(targetRegion, d);
    const api = { getState: () => gs, getQueueEndRegion: () => gs.getLastRegionInPath() };
    for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'clearPath', 'removePathEntry']) api[f] = (...a) => gs[f](...a);
    const dispatcher = { publish: (n, d) => { if (n === 'user:regionMove') move(d); }, publishToNextModule: () => {} };
    ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), gameState: api, dispatcher });
    ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
    ls._resolveLoopStartRegion = () => 'Menu';
    const pub = (module, fns) => Object.entries(fns).forEach(([name, fn]) => centralRegistry.registerPublicFunction(module, name, fn));
    pub('loops', { isLoopModeActive: () => gs.isLoopModeActive, editFromMap: (edit) => ls.editFromMap(edit), isPlayedByHand: () => ls.isPlayedByHand(), askNewLoop: (...a) => ls.askNewLoop(...a) });
    pub('gameState', { getCurrentRegion: () => gs.getCurrentRegion(), isStartRegion: (r) => gs.isStartRegion(r), getState: () => gs });
    vi.spyOn(dialogs, 'open').mockImplementation((text, onAnswer) => { [question, answer] = [text, onAnswer]; return { close: () => {} }; });
    gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e) });
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('Menu');
    gs.setLoopModeActive(true);
    gs.maxMana = gs.currentMana = 1000;
    menu._testOnly_resetModuleState();
    offs = await menu.initialize('menuPanel', 0, { getEventBus: () => bus, getDispatcher: () => ({ publish: (n, d) => { sent.push(d.targetRegion); move(d); } }) });
    await menu.setSkipMenuEnabled(false);
    bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: { game_name: 'W', start_regions: { 1: { default: ['Menu'] } }, regions: { 1: EXITS_DOC() } }, selectedPlayerInfo: { playerId: '1' } });
    const doc = { createElement: (tag) => new DomEl(doc, tag) };
    vi.stubGlobal('document', doc);
    ui = new MenuPanelUI(null, {}, 'menuPanel');
});
afterEach(() => {
    ls.stopProcessing(); offs?.(); menu._testOnly_resetModuleState(); substrateRegistry.clear(); centralRegistry.publicFunctions.clear();
    uninstallRafShim(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});
const EXITS_DOC = () => Object.fromEntries(Object.entries(EXITS).map(([name, exits]) => [name, { exits }]));

/** The testkit's element plus the DOM calls the menu makes, and a click. */
class DomEl extends FakeEl {
    constructor(doc, tag) { super(doc, tag); this.dataset = {}; this.on = {}; this.classList = { add: (...c) => { this.className = [this.className, ...c].filter(Boolean).join(' '); } }; }
    addEventListener(type, fn) { this.on[type] = fn; }
    setAttribute() {}
    replaceChildren(...cs) { this.textContent = ''; cs.forEach((c) => this.appendChild(c)); }
}
const parts = (cls) => ui.rootElement.descendants().filter((d) => d.className.split(' ').includes(cls));
const button = (to) => parts('menu-panel-exit-button').find((b) => b.dataset.targetRegion === to);
const press = (to) => button(to).on.click();
const line = () => parts('menu-panel-told').map((e) => e.textContent).join();
const queue = () => gs.getPath().map((e) => `${e.exitUsed}`).join(' ');
const paid = () => 1000 - gs.currentMana;
const play = () => { for (let i = 0; i < 2000 && ls.isProcessing; i += 1) { clock += 100; ls._processFrame(clock); } };
const at = () => `${gs.getCurrentRegion()} ${ls.getProcessingState()} ${paid()}`;

describe('an exit of the Menu panel in Loop mode', () => {
    it('goes into the queue, moves nobody and costs nothing; Start takes the player there, free as before', () => {
        press('A');
        expect([queue(), at(), sent]).toEqual(['Menu>A', 'Menu idle 0', []]);
        ls.setPaused(false); play();
        expect([at(), sent]).toEqual(['A completed 0', []]);
    });
    it('a second exit is added from the END of the queue; the way from there is paid when the queue walks it', () => {
        press('A'); press('B');
        expect([queue(), at()]).toEqual(['Menu>A A>B', 'Menu idle 0']);
        ls.setPaused(false); play();
        expect(at()).toBe('B completed 1');
    });
    it('the exit the queue ends at already: nothing, and nothing is said', () => {
        press('A'); vi.advanceTimersByTime(2000);
        press('A');
        expect([queue(), line()]).toEqual(['Menu>A', '']);
    });
    it('no way from the end of the queue, and a locked exit: nothing is written, and the maps\' line says so', () => {
        press('Vault');
        expect([queue(), at(), line()]).toEqual(['', 'Menu idle 0', 'No path from Menu to Vault']);
        press('B'); press('A');
        expect([queue(), line()]).toEqual(['Menu>B', 'No path from B to A']);
    });
    it('paused, as after the panel\'s Restart: it stays paused', () => {
        ls.restartFromStart({ autoStart: false });
        press('A');
        expect([queue(), at()]).toEqual(['Menu>A', 'Menu paused 0']);
        ls.setPaused(false); play();
        expect(at()).toBe('A completed 0');
    });
    it('a start room the player plays by hand: asked; Cancel changes nothing, yes begins one new loop with the way', () => {
        substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
            loopSupport: { queueActions: ['regionMove'], manual: true, record: true, playback: true } });
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'Menu' ? { substrate: 'game', manaEnabled: true } : null));
        ls.defaultBlockMode = 'manual';
        gs.updatePath('A', 'Menu>A', 'Menu');
        ls.setPaused(false); play();
        expect(ls.isPlayedByHand()).toBe(true);
        const loops = gs.loopResetCount;
        press('B');
        expect([!!question, queue(), line()]).toEqual([true, 'Menu>A', '']);
        answer(false);
        expect([queue(), line(), gs.loopResetCount]).toEqual(['Menu>A', '', loops]);
        press('B'); answer(true);
        expect([queue(), line(), gs.loopResetCount, gs.getCurrentRegion(), sent]).toEqual(['Menu>A A>B', 'Added 1 region(s) to path', loops + 1, 'Menu', []]);
    });
    it('says what the press did, for 2 seconds', () => {
        press('A');
        expect(line()).toBe('Added 1 region(s) to path');
        vi.advanceTimersByTime(1999);
        expect(line()).not.toBe('');
        vi.advanceTimersByTime(1);
        expect(line()).toBe('');
    });
    it('the words over the buttons and on them are Loop mode\'s own, and change with it', () => {
        const words = () => [parts('menu-panel-instructions')[0].textContent, button('B').title];
        expect(words()).toEqual(['In Loop mode, each button adds the way there to the queue in the Loops panel. You go there when the queue runs.', 'Add the way to B to the Loops queue']);
        gs.setLoopModeActive(false);
        expect(words()).toEqual(['Choose where to begin — each button takes one exit out of the start region.', 'Move to B']);
    });
    it('Loop mode off: the player goes at once, also through a locked exit, as before', () => {
        gs.setLoopModeActive(false);
        press('Vault');
        expect([sent, gs.getCurrentRegion()]).toEqual([['Vault'], 'Vault']);
    });
});
