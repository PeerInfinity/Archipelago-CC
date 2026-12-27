/**
 * In-app: a maze on Record, and which visit gets saved (⚖ the maintainer 2026-12-21).
 *
 *   maze-record-left-by-panel — Loop mode, the maze on Record, a recording of an earlier visit still unsaved. The player takes some
 *     steps by real key presses and clicks an exit in the Exits panel and in the Regions panel: nothing happens, both say so, and the
 *     recording goes on (⚖ the maintainer 2026-12-27, 688475b1). Then the rest of the way, out by the door: that visit is saved whole.
 *     Last, Loop mode off: the clicks go through. (What a visit left by a panel does is in `loops/recordLeftByPanel.test.js`.)
 *
 *   maze-record-after-bot-block — a Bot block walks the first maze into the second one, which is on Record. Real key presses walk
 *     it to its door: it is saved with those steps.
 *
 * Both load the world of `maze-queue-walk-exit-click`, set the discovery mode, the Exits panel's click setting, "Show all regions" and
 * the queue themselves, and put them back; what they saved is removed.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { getSavedQueues, clearForRegion } from '../../loops/savedQueueStore.js';
import { TILE_WALL } from '../../mazeRoom/mazeRoomEngine.js';
import { loopWorld, NOTHING_HERE, refusalOf, ROOM, WANTED, OTHER, QUEUE_END } from './mazeLeaveEndsWalkTests.js';

const KEY = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' };
/** The keys from the entrance of each room through its door; the last one is the door itself, a recorded step like the others. */
export const WAY = { [ROOM]: 'RDDLL', [WANTED.to]: 'DDRRRDDD' };

/** The keys that take the player of maze `p` out by its exit `name`: the shortest way over no other exit; from the exit itself a step off and back. */
export function keysOut(p, name) {
    const { width, height, tiles, exits } = p.world;
    const goal = exits.get(name);
    const [start, end] = [p.state.player_pos, goal].map(({ x, y }) => y * width + x);
    const doors = new Set([...exits.values()].map((e) => e.y * width + e.x));
    const steps = (at) => [['U', at - width], ['D', at + width], ['L', at % width ? at - 1 : -1], ['R', (at + 1) % width ? at + 1 : -1]]
        .filter(([, to]) => to >= 0 && to < width * height && tiles[to] !== TILE_WALL && (to === end || !doors.has(to)));
    if (start === end) { const [[key]] = steps(start); return key + { U: 'D', D: 'U', L: 'R', R: 'L' }[key]; }
    const way = new Map([[start, '']]);
    for (const [at, keys] of way) for (const [key, to] of steps(at)) if (!way.has(to)) way.set(to, keys + key);
    return way.get(end) ?? '';
}

/** Load the world (`prepare(rules)` changes it first; `world()` gives another one), Loop mode on, the panels open; `play(rig)`; then everything back as it was. */
export async function inLoopWorld(tc, name, play, { prepare = null, world = null } = {}) {
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const p = () => getPanelInstance();
    const loops = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    const showAll = () => document.querySelector('#show-all-regions');
    const setShowAll = (on) => { const box = showAll(); if (box && box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change')); } };
    let [allShown, autoRestart, hash] = [false, null, null];

    const rig = {
        gs, p, loops, loopMode,
        open: (panelId) => tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests'),
        press: (keys) => { for (const k of keys) p().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEY[k], bubbles: true })); },
        saved: (room) => getSavedQueues(hash, room, 'maze').map((s) => `${s.actions.reduce((n, a) => n + (a.loops ?? 1), 0)} steps, out by ${s.departureExitId}`).join('; ') || 'nothing',
        said: () => { const el = document.querySelector('#loop-feedback-banner'); return el && el.style.display !== 'none' ? el.textContent : ''; },
        /** A new loop with both rooms queued, `modes` for them, and the queue started. True once it waits for the player in `at`. */
        start: async (what, modes, at) => {
            const L = loops();
            L.clearQueue();
            const home = await tc.pollForCondition(() => p()?.currentRegionId === ROOM && gs.getCurrentRegion() === ROOM && p().externalInventory !== null, `${what}: the player is in ${ROOM}`, 15000, 25);
            tc.reportCondition(`${what}: the player is in ${ROOM}`, !!home);
            if (!home) return false;
            gs.updatePath(WANTED.to, WANTED.name, ROOM);
            gs.updatePath(QUEUE_END.to, QUEUE_END.name, WANTED.to);
            L.setBlockMode(ROOM, 1, modes[0]);
            L.setBlockMode(WANTED.to, 1, modes[1]);
            L.startProcessing();
            const waits = await tc.pollForCondition(() => L.livePlayRegion() === at && p().currentRegionId === at && gs.getCurrentRegion() === at, `${what}: the queue waits for the player in ${at}`, 15000, 25);
            tc.reportCondition(`${what}: the queue waits for the player in ${at}`, !!waits);
            return !!waits;
        },
    };
    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        await ctx.setSetting('moduleSettings.exits.clickActions', { enabled: true, exit: { 'path.takeExit': 'now' } });
        await loopMode(false); // so that Loop mode on says the load is through
        const rules = await (world ?? loopWorld)();
        if (!world) rules.preset_sidecars['1'][WANTED.to].playable_payload.items = []; // steps only
        prepare?.(rules);
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: name }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const ready = await tc.pollForCondition(() => gs.isLoopModeActive, 'the load is through, Loop mode is on', 15000, 25);
        tc.reportCondition('the load is through, Loop mode is on', !!ready);
        if (!ready) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const [region, data] of tc.stateManager.getStaticData().regions) {
            discoveryStateSingleton.discoverRegion(region);
            for (const exit of data.exits ?? []) discoveryStateSingleton.discoverExit(region, exit.name);
        }
        for (const id of ['mazeRoomPanel', 'regionsPanel', 'exitsPanel', 'loopsPanel']) rig.open(id);
        await tc.pollForCondition(() => !!p() && !!showAll() && !!document.querySelector('#loop-feedback-banner'), 'the panels are there', 15000, 25);
        allShown = !!showAll()?.checked;
        setShowAll(false); // ticked, a click shows the region behind the exit
        autoRestart = loops().autoRestartQueue;
        loops().setAutoRestartQueue(false);
        gs.maxMana = gs.currentMana = 5000; // no walk here runs out
        hash = loops()._rulesHash();
        for (const room of [ROOM, WANTED.to]) clearForRegion(hash, room, 'maze');
        await play(rig);
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        if (autoRestart !== null) loops()?.setAutoRestartQueue(autoRestart);
        loops()?.clearQueue();
        if (hash !== null) for (const room of [ROOM, WANTED.to]) clearForRegion(hash, room, 'maze');
        p()?._visualizer?.stop();
        setShowAll(allShown);
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

const leftByPanel = (tc) => inLoopWorld(tc, 'maze-record-left-by-panel', async ({ gs, loops, loopMode, open, press, saved, said, start }) => {
    const PANELS = [
        ['the Exits panel', 'exits', WANTED, (exit) => [...document.querySelectorAll('.exit-card[data-exit]')].find((el) => JSON.parse(decodeURIComponent(el.dataset.exit)).name === exit.name)],
        ['the Regions panel', 'regions', OTHER, (exit) => [...document.querySelectorAll('.regions-panel-container .exit-wrapper')].find((el) => el.textContent.includes(exit.name) && el.textContent.includes(exit.to))],
    ];
    const click = async ([panel, id, exit, find]) => {
        open(`${id}Panel`);
        if (id === 'regions') tc.eventBus.publish('ui:navigateToRegion', { regionName: ROOM }, 'commonUI'); // a registered publisher of it
        const shown = await tc.pollForValue(() => find(exit), `${panel}, ${exit.name} is shown`, 15000, 50);
        tc.reportCondition(`${panel}, ${exit.name} is shown`, !!shown);
        shown?.click();
    };
    // A visit nobody saves: the room on Manual, walked to its door.
    if (!await start('an earlier visit', ['manual', 'manual'], ROOM)) return;
    press(WAY[ROOM]);
    tc.assertEqual('the earlier visit went out by the door, and nothing is saved', `${WANTED.to}, nothing`, `${gs.getCurrentRegion()}, ${saved(ROOM)}`);

    if (!await start('on Record', ['record', 'manual'], ROOM)) return;
    press(WAY[ROOM].slice(0, 2));
    for (const which of PANELS) {
        const [panel, id, exit] = which;
        await click(which);
        await new Promise((r) => { setTimeout(r, 400); });
        tc.assertEqual(`${panel}, ${exit.name}: nothing happens, and the panel says so`, `${ROOM}, ${NOTHING_HERE}`, `${gs.getCurrentRegion()}, ${refusalOf(id)}`);
        tc.assertEqual(`${panel}, ${exit.name}: the room is still recorded and the player's, the queue waits`, `nothing, record, ${ROOM}, , true`,
            `${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}, ${loops().livePlayRegion()}, ${said()}, ${loops()._offQueue === null}`);
    }
    press(WAY[ROOM].slice(2));
    tc.assertEqual('on by the door: the visit is saved whole, the room is on Playback', `${WAY[ROOM].length} steps, out by ${WANTED.name}, playback`, `${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);

    // The control: the same clicks with Loop mode off.
    loops().clearQueue();
    await loopMode(false);
    for (const which of PANELS) {
        await click(which);
        const through = await tc.pollForCondition(() => gs.getCurrentRegion() === which[2].to, `the player is in ${which[2].to}`, 5000, 20);
        tc.reportCondition(`Loop mode off, ${which[0]}: the click takes the player to ${which[2].to}`, !!through);
    }
});

const afterBotBlock = (tc) => inLoopWorld(tc, 'maze-record-after-bot-block', async ({ gs, p, loops, press, saved, start }) => {
    const room = WANTED.to;
    if (!await start('a Bot block walks in', ['bot', 'record'], room)) return;
    const at = () => `${p().state.player_pos.x},${p().state.player_pos.y}`;
    const from = at();
    press(WAY[room][0]);
    const to = `${from.split(',')[0]},${Number(from.split(',')[1]) + 1}`;
    tc.assertEqual('the first key press moves the player', to, at());
    press(WAY[room].slice(1));
    tc.assertEqual('the keys lead out by the door', QUEUE_END.to, gs.getCurrentRegion());
    tc.assertEqual('the room is saved with those steps', `${WAY[room].length} steps, out by ${QUEUE_END.name}, playback`, `${saved(room)}, ${loops().getBlockMode(room, 1)}`);
});

registerTest({
    id: 'maze-record-left-by-panel',
    name: 'Maze on Record: a click on an exit in a panel does not end the recording',
    description: 'A generated maze world in Loop mode, the first room on Record, an earlier visit still unsaved. An exit clicked in the Exits panel and in '
        + 'the Regions panel does nothing, and both say so. By its door the visit is saved whole. With Loop mode off the clicks go through.',
    testFunction: leftByPanel,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-record-after-bot-block',
    name: 'Maze on Record after a Bot block: the keys work, and the visit is saved as played',
    description: 'A generated maze world in Loop mode. A Bot block walks the first maze into the second, which is on Record; key presses walk it to its '
        + 'door, and it is saved with those steps.',
    testFunction: afterBotBlock,
    category: 'Maze crossing gate',
    enabled: false,
});
