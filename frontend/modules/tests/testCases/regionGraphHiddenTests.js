/**
 * In-app row for a HIDDEN Region Graph (⚖ the maintainer 2026-12-25): it draws nothing while its tab is not in front, and
 * when the tab is opened it shows what a graph that was in front all along shows.
 *
 * Two copies of the app with the small layout (withChildApp, which puts both storages back) take the same events: Loop
 * mode's start, a move, a check, then another world with a region of the same name. One has the graph in front.
 */
import { registerTest } from '../testRegistry.js';
import { OMSI_TEST_PRESET_PATH } from '../../omsiSubstrateWrapper/test-helpers.js';
import { withChildApp } from './panelOpenOnDemandTests.js';

const PANEL = 'regionGraphPanel';
const NEXT_PRESET_PATH = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const TIMEOUT_MS = 20000;
const POLL_MS = 50;
/** Longer than anything a hidden graph used to start by itself on these events. */
const QUIET_MS = 500;

const uiOf = (w) => w.document.querySelector('.region-graph-panel-container')?.regionGraphUI ?? null;
const api = (w, module, name) => w.centralRegistry.getPublicFunction(module, name);
const loopMode = (w) => api(w, 'loops', 'isLoopModeActive')?.() === true;
const quiet = () => new Promise((resolve) => { setTimeout(resolve, QUIET_MS); });

/**
 * What the graph shows: every element's data and classes, and whether the player's marker stands by its region (on which
 * side follows the layout, which is not the same twice). An exit's label is left out: a graph in front writes it when it
 * builds only, so an exit found since then still reads "???" there, and its name in the one that built later.
 */
function picture(w) {
    const { cy } = uiOf(w);
    const at = cy.getElementById(api(w, 'gameState', 'getCurrentRegion')()).position();
    const marker = cy.getElementById('player').position();
    return JSON.stringify({
        elements: cy.elements().map((e) => ({ data: e.isEdge() ? { ...e.data(), label: null } : e.data(), classes: [...e.classes()].sort() }))
            .sort((a, b) => (a.data.id < b.data.id ? -1 : 1)),
        playerByItsRegion: Boolean(at && marker) && Math.hypot(marker.x - at.x, marker.y - at.y) < 60,
    });
}

/** Run the events in one copy. `front`: the graph's tab stays in front. → the pictures after each world's events. */
async function play(tc, front) {
    const pictures = [];
    const name = front ? 'in front' : 'hidden';
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=default',
        (w) => Boolean(uiOf(w)?.cy && uiOf(w).graphInitialized && w.stateManagerProxy?.getStaticData?.()), async (w) => {
            const ui = uiOf(w);
            const drawn = { builds: 0, errors: [] };
            const build = ui.dataManager.buildGraphFromRegions;
            ui.dataManager.buildGraphFromRegions = function counted(...args) { drawn.builds += 1; return build.apply(this, args); };
            w.addEventListener('error', (e) => drawn.errors.push(e.message));
            const wait = async (what, cond) => {
                const ok = await tc.pollForCondition(cond, `[${name}] ${what}`, TIMEOUT_MS, POLL_MS);
                tc.reportCondition(`[${name}] ${what}`, ok);
            };
            const settled = () => wait('the graph draws the loaded world and has come to rest', () => ui.isPanelVisible()
                && ui.lastBuiltStaticData === w.stateManagerProxy.getStaticData() && !ui.isLayoutRunning && !ui.deferredRebuildRunning);
            const open = async () => { await w.panelManager.ensurePanel(PANEL); await settled(); };
            const hide = async () => {
                const tabs = [...ui.rootElement.closest('.lm_stack').querySelectorAll('.lm_tab')];
                tabs.find((t) => !t.classList.contains('lm_active')).click();
                await wait('another tab is in front of the graph', () => !ui.isPanelVisible());
                drawn.builds = 0;
            };
            const load = async (path) => {
                const rules = await (await fetch(path)).json();
                const player = { playerId: '1', playerName: 'Player1' };
                await w.stateManagerProxy.loadRules(rules, player, path);
                // As the app's own loading does (testController.js loadRulesFromFile): Loops reads the costs from this event.
                w.eventBus.publish('stateManager:rawJsonDataLoaded', { source: path, rawJsonData: rules, selectedPlayerInfo: player }, 'stateManager');
                await wait(`${rules.game_name} is loaded`, () => w.stateManagerProxy.getStaticData()?.game_name === rules.game_name
                    && api(w, 'loops', 'getCostDataManager')?.()?.isLoaded?.() === Boolean(rules.loop_costs));
                await quiet();
            };
            const setLoopMode = async (on) => {
                w.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'loops');
                // `disableLocationCheckUI` is the last of the discovery settings Loop mode writes.
                await wait(`Loop mode ${on ? 'on' : 'off'}, its discovery settings written`, () => loopMode(w) === on
                    && ui.isDiscoveryModeActive === on && ui.discoverySettings.disableLocationCheckUI === on);
            };
            /** One step out of the start region, then the check of a location: its snapshot is drawn last (a path writes over the labels' counts). */
            const moveAndCheck = async () => {
                const { regions } = w.stateManagerProxy.getStaticData();
                const from = api(w, 'gameState', 'getCurrentRegion')();
                const exit = regions.get(from).exits[0];
                api(w, 'gameState', 'getState')().setCurrentRegion(exit.connected_region, { exitName: exit.name, sourceRegion: from });
                await quiet(); // the arrival discovers the region: a path marks no undiscovered one
                api(w, 'gameState', 'updatePath')(exit.connected_region, exit.name, from);
                await quiet();
                const location = [...regions.values()].flatMap((r) => r.locations ?? [])[0].name;
                await w.stateManagerProxy.checkLocation(location, true, true);
                await wait('the player has moved and the check is made', () => api(w, 'gameState', 'getCurrentRegion')() === exit.connected_region
                    && w.stateManagerProxy.getLatestStateSnapshot()?.checkedLocations?.includes(location));
                await quiet();
            };
            const see = async () => {
                if (!front) {
                    tc.assertEqual(`[${name}] nothing was built while it was hidden`, 0, drawn.builds);
                    await open();
                    tc.assertEqual(`[${name}] opening its tab built it once`, 1, drawn.builds);
                }
                await settled();
                await quiet();
                pictures.push(picture(w));
            };

            await w.panelManager.ensurePanel('loopsPanel'); // the small layout has no Loops tab, and Loop mode is entered from it
            await open();
            await load(OMSI_TEST_PRESET_PATH);
            await setLoopMode(false);
            await settled();
            if (!front) await hide();
            await setLoopMode(true);
            await quiet();
            if (front) await settled(); // a move during its rebuild would lose the path's mark
            await moveAndCheck();
            await see();

            if (!front) await hide();
            await load(NEXT_PRESET_PATH);
            await moveAndCheck();
            await see();

            if (!front) {
                // As a page whose graph had no world to draw at the boot (the bundled one can): the first snapshot finds it hidden.
                await hide();
                ui.cy.elements().remove();
                Object.assign(ui, { graphInitialized: false, lastBuiltStaticData: null, _catchUpBuildFor: null });
                const checked = w.stateManagerProxy.getLatestStateSnapshot().checkedLocations;
                const next = [...w.stateManagerProxy.getStaticData().regions.values()].flatMap((r) => r.locations ?? []).find((l) => !checked.includes(l.name));
                await w.stateManagerProxy.checkLocation(next.name, true, true);
                await quiet();
                tc.assertEqual(`[${name}] a graph never drawn builds nothing while hidden`, 0, drawn.builds);
                await open();
                tc.assertEqual(`[${name}] … and its first opening draws the world`, true,
                    drawn.builds === 1 && ui.cy.nodes('.region').length > 0);
            }
            tc.assertEqual(`[${name}] no error`, '', drawn.errors.join('; '));
        });
    return pictures;
}

async function hiddenCatchesUp(tc) {
    const shown = await play(tc, true);
    const opened = await play(tc, false);
    for (const [i, world] of ['the world Loop mode started in', 'the next world'].entries()) {
        const same = shown[i] !== undefined && shown[i] === opened[i];
        if (!same) tc.log(`${world}: in front ${shown[i]}\nopened ${opened[i]}`);
        tc.reportCondition(`${world}: the opened graph shows what the one in front shows`, same);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'region-graph-hidden-catches-up',
    name: 'Region Graph: hidden it draws nothing, opened it has caught up',
    description: 'Two copies of the app take the same events (Loop mode\'s start, a move, a check, another world), one with the graph in front. The hidden one builds nothing, then once on opening, and shows the same.',
    testFunction: hiddenCatchesUp,
    category: 'Region Graph hidden',
    enabled: false, // enrolled in the substrates config
});
