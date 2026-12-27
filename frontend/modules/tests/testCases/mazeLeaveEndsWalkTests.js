/**
 * In-app: leaving a room ends its walk, and what the Loops queue makes of it (⚖ the maintainer 2026-12-21).
 *
 *   maze-restart-ends-the-walk — a committed generated maze world that starts at Menu, Loop mode off. The real ▶ button, then the
 *     real Restart button of the Menu panel: the player stays at Menu until the real exit button there is clicked. Then ▶ again,
 *     left alone: the walk that goes out through an exit itself goes on in the next room. Then the real Explore button and Restart,
 *     as with ▶.
 *   maze-play-after-explore — the same world, the real buttons. Explore and Stop; Explore until nothing is left; the Playback Bot's
 *     Play and Stop: each time Explore and ▶ can be pressed, nothing runs, and ▶ walks the room and goes out.
 *
 * Each of these rows loads its own world and puts back the view setting and the Play section's fold.
 *
 *   maze-bot-straight-back — a committed generated maze world. The Playback Bot walks to an exit it is sent to, and is sent straight
 *     back: the player steps off the exit they stand on, back on, and is out (⚖ the maintainer 2026-12-22).
 *
 *   maze-queue-walk-exit-click — the same world with mana in every room and loop costs, Loop mode on. The queue walks the first
 *     room, and an exit is clicked: on its line in the Regions panel and on its card in the Exits panel. Nothing happens, the panel
 *     says so, and the queue walks on to its end (⚖ the maintainer 2026-12-27, 688475b1). No panel can take the player out of a
 *     room the queue walks any more, so the maze itself sends the exit: the exit the queue wants, and the queue goes on to its end;
 *     another one, which no later entry fits, and the player stays there, off the queue. Last, Loop mode off: the clicks go through.
 *
 * It sets the discovery mode, the Exits panel's click setting, "Show all regions", the queue and the walk's speed itself, and puts them back.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';
import { getActivePanel as getBotPanel } from '../../playbackBot/index.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { resolveQueueBlocks } from '../../loops/blockIdentity.js';
import discoveryStateSingleton from '../../discovery/singleton.js';

export const PRESET_PATH = './presets/procgen_maze/AP_3/AP_3_rules.json';
export const ROOM = 'region_2_2';
/** Longer than the walk needed to take the player out of Menu before (about 1.5 s at 4 steps a second). */
const STAY_MS = 4000;

async function restartEndsTheWalk(tc) {
    const gs = getGameStateSingleton();
    const p = () => getPanelInstance();
    const at = () => `${p().state.player_pos.x},${p().state.player_pos.y}`;
    const inRoom = (name) => tc.pollForCondition(() => !!p()?.world && p().externalInventory !== null && p().currentRegionId === name
        && gs.getCurrentRegion() === name, `the player is in ${name}`, 15000, 50);
    const click = async (what, find) => {
        const button = await tc.pollForValue(find, what, 5000, 50);
        tc.reportCondition(`${what} is on the page and enabled`, !!button && !button.disabled);
        button?.click();
        return !!button;
    };
    const PLAY = ['the play button', () => p().rootElement.querySelector('.playback-control-bar-button-play')];
    const EXPLORE = ['the Explore button', () => p().rootElement.querySelector('.maze-room-explore-btn')];

    let view = 'js';
    let playWasOpen = true;
    const moves = [];
    const onMove = (d) => { if (!d?.resync) moves.push(d.newRegion); };
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await tc.loadRulesFromFile(PRESET_PATH);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        tc.eventBus.publish('ui:activatePanel', { panelId: 'menuPanel' });
        if (gs.getCurrentRegion() !== ROOM) moveToRegion(ROOM, gs.getCurrentRegion());
        if (!await inRoom(ROOM)) { tc.reportCondition(`the player is in ${ROOM}`, false); return tc.getOverallResult(); }
        playWasOpen = p().expandedSections.has('play');
        p().expandedSections.add('play');
        p().render();
        tc.eventBus.subscribe('gameState:regionChanged', onMove);

        const restart = () => click('the Restart button', () => document.querySelector('#menu-panel-restart'));
        const backIn = async (name) => {
            await click('the exit button of the menu', () => document.querySelector('.menu-panel-exit-button'));
            tc.reportCondition(`${name}: the exit of the menu leads into ${ROOM}`, !!await inRoom(ROOM));
        };
        const entrance = at();
        const leaveUnder = async ([name, find]) => {
            await click(name, find);
            const walked = await tc.pollForCondition(() => at() !== entrance && p()._visualizer.isWalking(), `${name}: a step is walked`, 5000, 5);
            tc.reportCondition(`${name}: a step is walked, and the walk goes on`, !!walked);
            await restart();
            tc.assertEqual(`${name}, Restart: the player is at Menu`, 'Menu', gs.getCurrentRegion());
            moves.length = 0;
            await new Promise((resolve) => { setTimeout(resolve, STAY_MS); });
            tc.assertEqual(`${name}, Restart, nothing for ${STAY_MS} ms: still at Menu, no walk`, 'Menu, moves: , walking: false, clock: false',
                `${gs.getCurrentRegion()}, moves: ${moves.join(' ')}, walking: ${p()._visualizer.isWalking()}, clock: ${p()._visualizer.isRunning()}`);
            await backIn(name);
            tc.assertEqual(`${name}: back at the entrance`, entrance, at());
        };

        await leaveUnder(PLAY);
        moves.length = 0;
        await click(...PLAY);
        await tc.pollForCondition(() => moves.length >= 2, 'a walk left alone goes on through two exits', 20000, 20);
        tc.reportCondition(`a walk left alone goes on through its own exits (${moves.join(' ')})`, moves.length >= 2 && !moves.includes('Menu'));
        await restart();
        await backIn('the walk through the rooms');
        await leaveUnder(EXPLORE);
    } finally {
        tc.eventBus.unsubscribe?.('gameState:regionChanged', onMove);
        p()?._visualizer?.stop();
        if (!playWasOpen && p()) { p().expandedSections.delete('play'); p().render(); }
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-restart-ends-the-walk',
    name: 'Maze: Restart ends the walk of the room you leave',
    description: 'A generated maze world that starts at Menu. The real play button, then the real Restart button: the player stays at Menu until the '
        + 'exit there is clicked. The same with Explore. A walk that goes out through an exit by itself goes on in the next room.',
    testFunction: restartEndsTheWalk,
    category: 'Maze crossing gate',
    enabled: false,
});

async function playAfterExplore(tc) {
    const gs = getGameStateSingleton();
    const p = () => getPanelInstance();
    const at = () => `${p().currentRegionId} ${p().state.player_pos.x},${p().state.player_pos.y}`;
    const inMaze = (sel) => p().rootElement.querySelector(sel);
    const bar = (name) => inMaze(`.maze-room-play .playback-control-bar-button-${name}`);
    const click = async (what, find) => {
        const button = await tc.pollForValue(() => { const b = find(); return b && !b.disabled ? b : null; }, `${what} can be pressed`, 5000, 50);
        tc.reportCondition(`${what} can be pressed`, !!button);
        button?.click();
    };
    const EXPLORE = ['Explore', () => inMaze('.maze-room-explore-btn')];
    const moves = [];
    const onMove = (d) => { if (!d?.resync) moves.push(d.newRegion); };

    let view = 'js';
    let playWasOpen = true;
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await tc.loadRulesFromFile(PRESET_PATH);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        await tc.pollForCondition(() => !!p()?.world && p().externalInventory !== null, 'a maze room is loaded', 15000, 50);
        playWasOpen = p().expandedSections.has('play');
        p().expandedSections.add('play');
        tc.eventBus.subscribe('gameState:regionChanged', onMove);

        /** Into `room` as if for the first time: nothing seen there, and a ▶ that has played nothing. ↺ moves nobody. */
        const enter = async (room) => {
            p().seenTilesByRegion.delete(room);
            moveToRegion(room, gs.getCurrentRegion());
            const there = await tc.pollForCondition(() => p().currentRegionId === room && gs.getCurrentRegion() === room, `the player is in ${room}`, 15000, 50);
            tc.reportCondition(`the player is in ${room}`, !!there);
            const arrived = at();
            await click('↺', () => bar('reset'));
            tc.assertEqual(`↺ in ${room}: the player stays, and the step log is empty`, `${arrived} 0`, `${at()} ${p()._visualizer.getState().log.length}`);
        };
        const stepWalked = async (who, from) => tc.reportCondition(`${who}: a step is walked`,
            !!await tc.pollForCondition(() => at() !== from && p()._visualizer.isWalking(), `${who}: a step is walked`, 8000, 5));
        const thenPlay = async (after) => {
            const status = inMaze('.maze-room-play .playback-control-bar-status')?.textContent ?? '';
            tc.assertEqual(`${after}: Explore and ▶ can be pressed, Stop cannot, not "Running…"`, 'false false true false',
                `${EXPLORE[1]().disabled} ${bar('play').disabled} ${bar('stop').disabled} ${status.includes('Running')}`);
            moves.length = 0;
            await click(`${after}: ▶`, () => bar('play'));
            tc.reportCondition(`${after}: ▶ walks the room and goes out`,
                !!await tc.pollForCondition(() => moves.length > 0, `${after}: ▶ goes out`, 20000, 20));
            await click('Stop', () => bar('stop'));
        };

        await enter(ROOM);
        let from = at();
        await click(...EXPLORE);
        await stepWalked('Explore', from);
        await click('Stop', () => bar('stop'));
        await thenPlay('Explore, Stop');

        // everything there can be seen without going out
        await enter('region_3_2');
        await click(...EXPLORE);
        const ended = await tc.pollForCondition(() => !p()._directExploreActive, 'Explore ends', 15000, 20);
        tc.assertEqual('Explore ends in its room', 'true region_3_2', `${!!ended} ${gs.getCurrentRegion()}`);
        await thenPlay('Explore to its end');

        await enter(ROOM);
        from = at();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        const botBar = (name) => document.querySelector(`.playback-bot .playback-control-bar-button-${name}`);
        await click("the Bot's Play", () => botBar('play'));
        await stepWalked('the Bot', from);
        await click("the Bot's Stop", () => botBar('stop'));
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        await thenPlay('the Bot, Stop');
        getBotPanel()?.getBot?.()?.reset(); // the next row finds a bot that has played nothing
    } finally {
        tc.eventBus.unsubscribe?.('gameState:regionChanged', onMove);
        p()?._visualizer?.stop();
        if (!playWasOpen && p()) { p().expandedSections.delete('play'); p().render(); }
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-play-after-explore',
    name: 'Maze: Explore and Play work again after an Explore or a Bot walk',
    description: 'A generated maze world, the real buttons: Explore and Stop, Explore until nothing is left, and the Playback Bot\'s Play and Stop. '
        + 'Each time Explore and Play can be pressed again, nothing runs, and Play walks the room and goes out.',
    testFunction: playAfterExplore,
    category: 'Maze crossing gate',
    enabled: false,
});

async function botStraightBack(tc) {
    const gs = getGameStateSingleton();
    const p = () => getPanelInstance();
    const at = () => `${p().currentRegionId} ${p().state.player_pos.x},${p().state.player_pos.y}`;
    const [FROM, INTO] = ['region_1_0', 'region_2_0'];
    const inRoom = (name) => tc.pollForCondition(() => !!p()?.world && p().externalInventory !== null && p().currentRegionId === name
        && gs.getCurrentRegion() === name, `the player is in ${name}`, 20000, 5);
    const moves = [];
    const onMove = (d) => { if (!d?.resync) moves.push(d.newRegion); };
    let view = 'js';
    let bot = null;
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = (await tc.pollForValue(() => getBotPanel(), 'the Playback Bot panel', 5000, 100))?.getBot?.();
        tc.reportCondition('the Playback Bot is there', !!bot);
        if (!bot) return tc.getOverallResult();
        bot.reset();
        await tc.loadRulesFromFile('./presets/procgen_maze/AP_1/AP_1_rules.json');
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        if (gs.getCurrentRegion() !== FROM) moveToRegion(FROM, gs.getCurrentRegion());
        if (!await inRoom(FROM)) { tc.reportCondition(`the player is in ${FROM}`, false); return tc.getOverallResult(); }
        bot.refresh();
        tc.eventBus.subscribe('gameState:regionChanged', onMove);

        const { exits } = tc.stateManager.getStaticData().regions.get(FROM);
        const there = bot.sendByClick({ kind: 'exit', name: exits.find((e) => e.connected_region === INTO).name, regionName: FROM });
        tc.reportCondition(`the Bot takes the walk to ${INTO} (${JSON.stringify(there)})`, there.ok);
        tc.reportCondition(`the Bot walks to ${INTO}`, !!await inRoom(INTO));
        const arrived = at();
        const { x, y } = p().state.player_pos;
        const door = [...p().world.exits.values()].find((e) => e.x === x && e.y === y);
        tc.assertEqual('the player stands on the exit back', FROM, door?.targetRegion);

        const back = tc.stateManager.getStaticData().regions.get(INTO).exits.find((e) => e.connected_region === FROM);
        const sent = bot.sendByClick({ kind: 'exit', name: back.name, regionName: INTO });
        tc.reportCondition(`the Bot takes the walk back (${JSON.stringify(sent)})`, sent.ok);
        const beside = await tc.pollForCondition(() => p().currentRegionId === INTO && at() !== arrived, 'the player steps off the exit', 5000, 5);
        tc.reportCondition('the player steps off the exit, still in the room', !!beside);
        tc.reportCondition(`and is back in ${FROM}`, !!await inRoom(FROM));
        await new Promise((resolve) => { setTimeout(resolve, 1500); });
        tc.assertEqual('one move there, one back, and none after', `${INTO} ${FROM}`, moves.join(' '));
    } finally {
        tc.eventBus.unsubscribe?.('gameState:regionChanged', onMove);
        bot?.stop?.();
        p()?._visualizer?.stop();
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-bot-straight-back',
    name: 'Maze: the Bot leaves by the exit it stands on',
    description: 'A generated maze world, Loop mode off. The Playback Bot is sent through an exit and straight back: the player steps off the exit '
        + 'they stand on and on again, and is back, once.',
    testFunction: botStraightBack,
    category: 'Maze crossing gate',
    enabled: false,
});

/** The queue out of ROOM, and an exit of ROOM it does not want. Each of the two names is on one exit of the world only, so its card is found by the name. */
export const WANTED = { name: 'exit_2', to: 'region_2_3' };
export const OTHER = { name: 'exit_3', to: 'region_1_2' };
export const QUEUE_END = { name: 'exit_0', to: 'region_2_4' };
/** Steps a second (a walk starts at 4): slow until the click has landed; then quick, for a walk that should be over. */
const [SLOW, QUICK] = [1, 20];

/** The preset as the pipeline's Loop mode option writes it, mana in every maze and loop costs, with the queue's way open. */
export async function loopWorld() {
    const rules = await (await fetch(PRESET_PATH)).json();
    for (const room of Object.values(rules.preset_sidecars['1'])) room.playable_payload.manaEnabled = true;
    // The second room of the queue without its two doors: the player has no keys, and the walk through it is not the question.
    rules.preset_sidecars['1'][WANTED.to].playable_payload.obstacles = [];
    rules.regions['1'][WANTED.to].exits.find((exit) => exit.name === QUEUE_END.name).access_rule = { rule: 'True_' };
    const regions = Object.fromEntries(Object.keys(rules.regions['1']).map((name) => [name, { moveCost: 1, xpEffect: 'cost' }]));
    rules.loop_costs = { 1: { version: '1.0', generatedFrom: 'maze-queue-walk-exit-click', regions, locations: {}, defaultRegionCost: 1, defaultLocationCost: 1 } };
    return rules;
}

/** What a panel says of a click that is switched off in Loop mode, and its line that says it. */
export const NOTHING_HERE = 'In Loop mode this click does nothing here. Choose "Add it to the Loops queue" under "In Loop mode".';
export const refusalOf = (panel) => {
    const el = document.querySelector(`[data-panel-id="${panel}"] .click-actions-strip-refusal`);
    return el && el.style.display !== 'none' ? el.textContent : null;
};

/** The maze itself sends its exit `name` while the queue walks, as when it walks the player out: no panel's click, and nothing a player can click. */
export function mazeSendsExit(p, name) {
    p.apis.dispatcher.publish('user:regionMove', p._exitMoveData(p.world.exits.get(name), { sourceRegion: p.currentRegionId }), { initialTarget: 'bottom' });
}

async function queueWalkExitClick(tc) {
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const p = () => getPanelInstance();
    const loops = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
    const open = (panelId) => tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    const answers = [];
    const onAnswer = (d) => answers.push(d.completed);
    const showAll = () => document.querySelector('#show-all-regions');
    const setShowAll = (on) => { const box = showAll(); if (box && box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change')); } };
    let [allShown, autoRestart] = [false, null];

    const card = (exit) => [...document.querySelectorAll('.exit-card[data-exit]')].find((el) => JSON.parse(decodeURIComponent(el.dataset.exit)).name === exit.name);
    const line = (exit) => [...document.querySelectorAll('.regions-panel-container .exit-wrapper')]
        .find((el) => el.textContent.includes(exit.name) && el.textContent.includes(exit.to));
    const PANELS = { 'the Regions panel': ['regionsPanel', line, 'regions'], 'the Exits panel': ['exitsPanel', card, 'exits'] };

    /** The exit as `panel` shows it, or null. */
    const shownIn = async (panel, exit) => {
        const [panelId, find] = PANELS[panel];
        open(panelId);
        if (panelId === 'regionsPanel') tc.eventBus.publish('ui:navigateToRegion', { regionName: ROOM }, 'commonUI'); // a registered publisher of it
        const el = await tc.pollForValue(() => find(exit), `${panel}, ${exit.name} is shown`, 15000, 50);
        tc.reportCondition(`${panel}, ${exit.name} is shown`, !!el);
        return el;
    };
    const stands = () => `${p().state.player_pos.x},${p().state.player_pos.y}`;

    /** A new loop, the queue started, its walk some steps on the way in ROOM, slowly. */
    const walkRoom = async (what, panel = null, exit = null) => {
        const L = loops();
        L.clearQueue();
        const home = await tc.pollForCondition(() => p()?.currentRegionId === ROOM && gs.getCurrentRegion() === ROOM && p().externalInventory !== null, `the player is in ${ROOM}`, 15000, 25);
        if (!home) { tc.reportCondition(`${what}: the player is in ${ROOM}`, false); return false; }
        gs.updatePath(WANTED.to, WANTED.name, ROOM);
        gs.updatePath(QUEUE_END.to, QUEUE_END.name, WANTED.to);
        for (const v of resolveQueueBlocks(L.getActionQueue()).visits) L.setBlockMode(v.name, v.instance, 'bot');
        if (panel && !await shownIn(panel, exit)) return false;
        const from = stands();
        answers.length = 0;
        L.startProcessing();
        await tc.pollForCondition(() => !!p()._loopsDrivenAction, `${what}: the walk is handed over`, 15000, 5);
        p()._visualizer.setRate(SLOW);
        const walking = await tc.pollForCondition(() => !!L._delegatedAction && p()._visualizer.isWalking() && stands() !== from,
            `${what}: the queue walks`, 15000, 10);
        tc.reportCondition(`${what}: the queue walks ${ROOM}`, !!walking && gs.getCurrentRegion() === ROOM);
        return !!walking && gs.getCurrentRegion() === ROOM;
    };
    const said = () => { const L = loops(); return `in ${gs.getCurrentRegion()}, ${L.getProcessingState()}, entry ${L.currentActionIndex} of ${L.getActionQueue().length}, off the queue: ${L._offQueue !== null}, answers: ${answers.join(' ')}`; };

    tc.eventBus.subscribe('loops:substrateActionCompleted', onAnswer, 'tests');
    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        await ctx.setSetting('moduleSettings.exits.clickActions', { enabled: true, exit: { 'path.takeExit': 'now' } });
        // Loop mode off first, so that Loop mode on says the load is through: Loops turns it on last, with the world's own costs.
        await loopMode(false);
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: await loopWorld(), selectedPlayerId: '1', sourceName: 'maze-queue-walk-exit-click' }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const ready = await tc.pollForCondition(() => gs.isLoopModeActive, 'the load is through, Loop mode is on', 15000, 25);
        tc.reportCondition('the load is through, Loop mode is on', !!ready);
        if (!ready) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const [name, region] of tc.stateManager.getStaticData().regions) {
            discoveryStateSingleton.discoverRegion(name);
            for (const exit of region.exits ?? []) discoveryStateSingleton.discoverExit(name, exit.name);
        }
        for (const id of ['mazeRoomPanel', 'regionsPanel', 'exitsPanel']) open(id);
        await tc.pollForCondition(() => !!p() && !!showAll(), 'the panels are there', 15000, 25);
        allShown = !!showAll()?.checked;
        setShowAll(false); // ticked, a click shows the region behind the exit
        autoRestart = loops().autoRestartQueue;
        loops().setAutoRestartQueue(false);
        gs.maxMana = gs.currentMana = 5000; // no walk here runs out

        const toTheEnd = async (what, walks) => {
            p()._visualizer.setRate(QUICK);
            await tc.pollForCondition(() => loops().getProcessingState() === 'completed', `${what}: the queue ends`, 15000, 25);
            tc.assertEqual(`${what}: the queue goes on to its end, and ${walks} of its walks answer`,
                `in ${QUEUE_END.to}, completed, entry 2 of 2, off the queue: false, answers: ${Array(walks).fill(true).join(' ')}`, said());
        };
        for (const [panel, [, find, id]] of Object.entries(PANELS)) {
            for (const exit of [WANTED, OTHER]) {
                const what = `${panel}, ${exit.name}`;
                if (!await walkRoom(what, panel, exit)) continue;
                find(exit)?.click();
                await new Promise((resolve) => { setTimeout(resolve, 300); });
                tc.assertEqual(`${what}: the click does nothing, and the panel says so`, `${ROOM}, walking, ${NOTHING_HERE}`,
                    `${gs.getCurrentRegion()}, ${p()._visualizer.isWalking() ? 'walking' : 'not walking'}, ${refusalOf(id)}`);
                await toTheEnd(what, 2);
            }
        }

        if (await walkRoom('the maze sends the wanted exit')) {
            mazeSendsExit(p(), WANTED.name);
            await toTheEnd('the maze sends the wanted exit', 1); // the walk it cut off answers nothing
        }
        if (await walkRoom('the maze sends another exit')) {
            mazeSendsExit(p(), OTHER.name);
            const through = await tc.pollForCondition(() => gs.getCurrentRegion() === OTHER.to, `the player is in ${OTHER.to}`, 5000, 5);
            tc.reportCondition(`the maze sends another exit: the player is in ${OTHER.to}`, !!through);
            p()._visualizer.setRate(QUICK);
            await new Promise((resolve) => { setTimeout(resolve, 2000); }); // at this speed the old walk would be out long ago
            tc.assertEqual('the maze sends another exit: no later entry fits, the player stays, nobody answers',
                `in ${OTHER.to}, idle, entry 0 of 2, off the queue: true, answers: `, said());
            tc.reportCondition('no walk is left in the maze', !p()._loopsDrivenAction && !p()._visualizer.isRunning());
        }

        // The control: the same clicks with Loop mode off.
        loops().clearQueue();
        await loopMode(false);
        for (const [panel, exit] of [['the Regions panel', OTHER], ['the Exits panel', WANTED]]) {
            (await shownIn(panel, exit))?.click();
            const through = await tc.pollForCondition(() => gs.getCurrentRegion() === exit.to, `the click takes the player to ${exit.to}`, 5000, 10);
            tc.reportCondition(`Loop mode off, ${panel}, ${exit.name}: the click takes the player to ${exit.to}`, !!through);
        }
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        tc.eventBus.unsubscribe?.('loops:substrateActionCompleted', onAnswer, 'tests');
        if (autoRestart !== null) loops()?.setAutoRestartQueue(autoRestart);
        loops()?.clearQueue();
        p()?._visualizer?.stop(); // the next start sets the speed
        setShowAll(allShown);
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-queue-walk-exit-click',
    name: 'Maze: a click on an exit while the Loops queue walks the room',
    description: 'A generated maze world in Loop mode. The queue walks the first room, and an exit is clicked in the Regions panel and in the Exits panel. '
        + 'Nothing happens, the panel says so, and the queue walks on to its end. When the maze itself sends the exit, the queue goes on from it if it wants it; '
        + 'by another exit the player is off the queue. With Loop mode off the clicks go through.',
    testFunction: queueWalkExitClick,
    category: 'Maze crossing gate',
    enabled: false,
});
