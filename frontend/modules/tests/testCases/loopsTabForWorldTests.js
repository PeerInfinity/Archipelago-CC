/**
 * In-app rows for Loop mode and the worlds that bring their own costs, in the small layout, which has no Loops tab
 * (⚖ the maintainer 2026-12-25): loading one opens the Loops tab, not in front, and starts Loop mode with Discovery;
 * loading a world without costs ends both, also with the tab closed.
 *
 * Each row boots a second copy of the app (withChildApp, which puts both storages back) and loads its worlds there.
 */
import { registerTest } from '../testRegistry.js';
import { OMSI_RANDOMIZED_PRESET_PATH, OMSI_TEST_PRESET_PATH } from '../../omsiSubstrateWrapper/test-helpers.js';
import { layoutShape, withChildApp } from './panelOpenOnDemandTests.js';

const LOOPS = 'loopsPanel';
const SMALL = 'mode=default&reset=true&layoutPreset=default';
const PLAIN_PRESET_PATH = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const TIMEOUT_MS = 20000;
const POLL_MS = 50;
/** How long a thing that must not happen is watched for: the request goes out within milliseconds of a load. */
const QUIET_MS = 500;

const quiet = () => new Promise((resolve) => { setTimeout(resolve, QUIET_MS); });
const shape = (w) => layoutShape(w.goldenLayoutInstance);
const loopsTabs = (w) => shape(w).stacks.flat().filter((type) => type === LOOPS).length;
const loops = (w, name) => w.centralRegistry.getPublicFunction('loops', name)?.();
const booted = (w) => Boolean(w.moduleManagerApi && w.stateManagerProxy?.getStaticData?.() && loops(w, 'getLoopState'));

/** The small app, with what every row asks of it. */
function small(query, check) {
    return async (tc) => {
        await withChildApp(tc, query, booted, async (w) => {
            const wait = async (what, cond) => tc.reportCondition(what, await tc.pollForCondition(cond, what, TIMEOUT_MS, POLL_MS));
            const discovery = () => w.settingsManager.getSetting('moduleSettings.discovery.enableDiscoveryMode', false);
            const discoveryIs = async (on) => {
                const end = Date.now() + TIMEOUT_MS;
                while (await discovery() !== on && Date.now() < end) await new Promise((resolve) => { setTimeout(resolve, POLL_MS); });
                tc.assertEqual(`Discovery is ${on ? 'on' : 'off'}`, on, await discovery());
            };
            const app = {
                w, wait, discoveryIs,
                /** Load a world as the Presets panel does, and wait until Loops is through with it. */
                load: async (path) => {
                    const jsonData = await (await fetch(path)).json();
                    let through = false;
                    const onReset = (d) => { if (d?.paused === true) through = true; };
                    w.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
                    w.eventBus.registerPublisher('files:jsonLoaded', 'tests');
                    w.eventBus.publish('files:jsonLoaded', { jsonData, selectedPlayerId: '1', sourceName: path }, 'tests');
                    await wait(`${jsonData.game_name} is loaded, ${jsonData.loop_costs ? 'with its costs' : 'without costs'}`, () => through
                        && w.stateManagerProxy.getStaticData()?.game_name === jsonData.game_name
                        && loops(w, 'getCostDataManager')?.isLoaded?.() === Boolean(jsonData.loop_costs));
                    w.eventBus.unsubscribe('loopState:loopReset', onReset, 'tests');
                },
                closeLoops: async () => {
                    await w.panelManager.destroyPanelByComponentType(LOOPS);
                    await wait('the Loops tab is closed', () => loopsTabs(w) === 0);
                },
                started: async (front) => {
                    await wait('the Loops tab is there, once', () => loopsTabs(w) === 1);
                    await wait('Loop mode is on', () => loops(w, 'isLoopModeActive') === true);
                    await discoveryIs(true);
                    await quiet();
                    tc.assertEqual('Loop mode stays on', true, loops(w, 'isLoopModeActive'));
                    if (front) tc.assertEqual('the tabs in front are the same', front.join(), shape(w).front.join());
                    else tc.reportCondition(`the Loops tab is not in front (${shape(w).front.join()})`, !shape(w).front.includes(LOOPS));
                },
            };
            await check(tc, app);
        });
        return tc.getOverallResult();
    };
}

const loadedWithoutTheTab = small(SMALL, async (tc, { w, wait, load, closeLoops, started, discoveryIs }) => {
    tc.assertEqual('no Loops tab at the start', 0, loopsTabs(w));
    let { front } = shape(w);
    await load(OMSI_TEST_PRESET_PATH);
    await started(front);

    await closeLoops();
    ({ front } = shape(w));
    await load(OMSI_RANDOMIZED_PRESET_PATH);
    await started(front);

    await closeLoops();
    await load(PLAIN_PRESET_PATH);
    await wait('Loop mode is off', () => loops(w, 'isLoopModeActive') === false);
    await discoveryIs(false);
    await quiet();
    tc.assertEqual('no Loops tab for a world without costs', 0, loopsTabs(w));
});

const openedAfterTheLoad = small(SMALL, async (tc, { w, wait, load, discoveryIs }) => {
    await load(PLAIN_PRESET_PATH);
    await discoveryIs(false);
    await w.panelManager.ensurePanel(LOOPS);
    const button = () => w.document.querySelector('#loop-ui-accept-defaults');
    await wait('the Loops panel offers default costs', () => Boolean(button()));
    button().click();
    await wait('Loop mode is on', () => loops(w, 'isLoopModeActive') === true);
    await discoveryIs(true);
});

const inTheAddress = small(`${SMALL}&game=omsi_substrate_test&seed=1`, async (tc, { started }) => started());

const TESTS = [
    ['loops-tab-for-world-loaded', 'Loops tab: a world with its own costs opens it and starts Loop mode',
        'In the small layout: the tab opens behind the one in front, Loop mode and Discovery are on. The same for a second such world after the tab was closed. A world without costs then ends both, with the tab closed.', loadedWithoutTheTab],
    ['loops-tab-opened-after-load', 'Loops tab: opened after the world was loaded, it turns Discovery on',
        'In the small layout: a world without costs, then the Loops panel, then Accept Defaults. Loop mode and Discovery are on.', openedAfterTheLoad],
    ['loops-tab-for-world-in-address', 'Loops tab: a world with its own costs in the address',
        'The small layout booted with ?game=: the world is loaded before a tab can be opened. The tab comes, not in front, and Loop mode and Discovery are on.', inTheAddress],
];

for (const [id, name, description, testFunction] of TESTS) {
    registerTest({ id, name, description, testFunction, category: 'Loops tab for a world', enabled: false }); // enrolled in the substrates config
}
