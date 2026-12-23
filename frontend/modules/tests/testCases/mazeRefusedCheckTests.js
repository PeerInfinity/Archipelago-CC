/**
 * In-app: a check the app refuses is collected by ▶ once its rule holds (⚖ the maintainer 2026-12-22, slice walker-refused-check).
 *
 *   maze-refused-check — a committed world, offline, Loop mode off. In a maze room that logic can't reach yet, whose check can be
 *     walked to, the real Step button walks onto the check: the real state manager refuses it. Then the world's items come in, and
 *     Step again, with no Reset, has the check given.
 *
 * The room and its check are read off the file. The row sets its own view (JS) and puts it back.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import settingsManager from '../../../app/core/settingsManager.js';

const ID = 'maze-refused-check';
const PRESET = './presets/seedling_atlas_sphere/AP_1/AP_1_rules.json';
const MAX_STEPS = 40;

async function refusedCheck(tc) {
    const doc = await (await fetch(PRESET, { cache: 'no-store' })).json();
    const regions = doc.regions['1'], sidecars = doc.preset_sidecars?.['1'] ?? {};
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    const viewBefore = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js');
    let playWasOpen = true;
    const snap = () => tc.stateManager.getLatestStateSnapshot();
    const given = (name) => (snap()?.checkedLocations ?? []).includes(name);
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: doc, selectedPlayerId: '1', sourceName: ID });
        await loaded;
        await tc.stateManager.pingWorker(`${ID}-loaded`, 3000);
        // a plain room with one item, a check with no rule of its own: only the way to the room is shut
        const pick = Object.entries(regions).map(([region, r]) => {
            const p = sidecars[region]?.substrate === 'maze' ? sidecars[region].playable_payload : null;
            const [location] = r.locations ?? [];
            return p && r.locations.length === 1 && p.items?.length === 1 && !p.obstacles?.length && location.access_rule?.rule === 'True_'
                && snap()?.locationReachability?.[location.name] === 'unreachable' ? { region, name: location.name, cell: p.items[0] } : null;
        }).find(Boolean);
        tc.reportCondition(`premise: a room whose check can't be reached by logic yet${pick ? ` (${pick.region}: ${pick.name})` : ''}`, !!pick);
        if (!pick) return tc.getOverallResult();

        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        window.eventDispatcher?.publish(ID, 'user:regionMove', { sourceRegion: gs.getCurrentRegion?.() ?? null, targetRegion: pick.region, exitName: null }, { initialTarget: 'bottom' });
        const panel = await tc.pollForValue(() => { const p = getPanelInstance(); return p?.currentRegionId === pick.region && p.state ? p : null; }, `the maze panel stands in ${pick.region}`, 20000, 100);
        tc.reportCondition(`the maze panel stands in ${pick.region}`, !!panel);
        if (!panel) return tc.getOverallResult();
        const onCell = () => panel.state.player_pos.x === pick.cell.x && panel.state.player_pos.y === pick.cell.y;
        playWasOpen = panel.expandedSections.has('play');
        panel.expandedSections.add('play');
        panel.render();
        const button = () => panel.rootElement.querySelector('.playback-control-bar-button-step');
        const drawn = await tc.pollForCondition(() => !!button() && !button().disabled, 'the Step button can be pressed', 5000, 25);
        tc.reportCondition('the Step button can be pressed', !!drawn);
        if (!drawn) return tc.getOverallResult();
        /** The real Step button until `done`; how often it was pressed. */
        const walk = async (done) => {
            let n = 0;
            for (; n < MAX_STEPS && !done() && panel.currentRegionId === pick.region; n++) {
                button()?.click();
                await tc.stateManager.pingWorker(`${ID}-step`, 3000);
            }
            return n;
        };

        const refusals = [];
        const onRefusal = (d) => { if (d?.locationName === pick.name) refusals.push(d.reason); };
        tc.eventBus.subscribe('stateManager:locationCheckRejected', onRefusal, 'tests');
        try {
            await walk(onCell);
            tc.reportCondition('Step walks onto the check', onCell());
            const told = await tc.pollForCondition(() => refusals.length > 0, 'the app refuses it', 5000, 25);
            tc.assertEqual('the app refuses it, once, and it is not given', 'not_accessible false', `${told ? refusals.join(' ') : 'nothing'} ${given(pick.name)}`);

            const names = new Set(Object.values(regions).flatMap((r) => r.locations ?? []).filter((l) => l.name !== pick.name).map((l) => l.item?.name).filter(Boolean));
            for (const name of names) await tc.stateManager.addItemToInventory(name, 1);
            const holds = await tc.pollForCondition(() => snap()?.locationReachability?.[pick.name] === 'reachable', 'with the other items its rule holds', 5000, 25);
            tc.reportCondition('with the other items its rule holds, and it is still not given', !!holds && !given(pick.name));

            const steps = await walk(() => given(pick.name));
            tc.reportCondition(`Step again, with no Reset, has it given (${steps} steps)`, given(pick.name) && onCell());
            tc.assertEqual('the walk steps off the check and on again', 2, steps);
        } finally {
            tc.eventBus.unsubscribe?.('stateManager:locationCheckRejected', onRefusal, 'tests');
        }
    } finally {
        const panel = getPanelInstance();
        panel?._visualizer?.stop();
        if (!playWasOpen && panel) { panel.expandedSections.delete('play'); panel.render(); }
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, viewBefore, { persist: false });
    }
    return tc.getOverallResult();
}

registerTest({
    id: ID,
    name: 'Maze walk: a check the app refused is collected once its rule holds, with no Reset',
    description: 'A committed world, offline. In a room logic can\'t reach yet the Step button walks onto the check and the state manager refuses it. '
        + 'The other items come in; Step again steps off and on, and the check is given.',
    testFunction: refusedCheck,
    category: 'Maze things',
    enabled: false, // off by default: runs only in the test-substrates mode
});
