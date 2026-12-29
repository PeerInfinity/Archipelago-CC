/**
 * In-app: Bounce costs mana only while it really runs (⚖ the maintainer 2026-12-26, d515a1c6; modules/bounceDemo/playClock.js).
 *
 *   bounce-play-clock — a Bot block in the first Bounce room of a committed world, "Auto-open games" off, Loops in front. The row
 *     holds the game page's animation frames back before the room is loaded, as Firefox does behind another tab: the queue runs,
 *     no mana goes, and Loops says that it waits for the game. With the frames again the Bot walks through, and Loops has
 *     charged exactly the whole seconds the page played.
 *   bounce-queue-own-result — Bounce keeps one result per visit, no list of actions. Two visits of a room are recorded, the second
 *     with a check; then a visit is put in before them. Each of the two still plays its own result (⚖ the maintainer 2026-12-28).
 *     Before that, the way out of the first block is changed and changed back by clicks in the Loops panel: the results stay with their visits.
 *     The ways out and the check are sent as the game page sends them; nobody jumps.
 */
import { registerTest } from '../testRegistry.js';
import panelManager from '../../../app/core/panelManager.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { AUTO_OPEN_SETTING } from '../../manaPanel/manaRow2.js';
import discovery from '../../discovery/singleton.js';
import { ROOT_CLASS } from '../../commonUI/questionWindow.js';
import { NEW_LOOP_YES } from '../../loops/askNewLoop.js';
import { byExit, inBlock } from './mazeQueueSkipTests.js';
import { clearForRegion } from '../../loops/savedQueueStore.js';

const PRESET = './presets/bounce_worldgen/AP_14089154938208861744/AP_14089154938208861744_rules.json';
/** The room next to the first one that asks for no more than the item the first room itself holds (the preset's exit rule). */
const NEXT = 'region_2_0';
const PANEL = 'bounceDemoPanel';
const RENDERER_SETTING = 'moduleSettings.bounceDemo.renderer';
/** Longer than two of the drain's one-second looks. */
const HELD_MS = 3500;

/** The game page, once it runs. */
const gamePage = () => {
    for (const frame of document.querySelectorAll('iframe[src*="bounceDemo/game/"]')) {
        try { if (frame.contentWindow?.__bounceDebug) return frame.contentWindow; } catch { /* not loaded yet */ }
    }
    return null;
};

/** Gives the page no animation frame until the returned function is called. */
function holdFrames(page) {
    const real = page.requestAnimationFrame;
    const waiting = [];
    page.requestAnimationFrame = (callback) => waiting.push(callback);
    return () => {
        if (page.requestAnimationFrame === real) return;
        page.requestAnimationFrame = real;
        for (const callback of waiting) page.requestAnimationFrame(callback);
    };
}

async function bouncePlayClock(tc) {
    const gs = getGameStateSingleton();
    const loops = centralRegistry.getPublicFunction('loops', 'getLoopState')();
    const settings = [];
    for (const [key, fallback] of [[AUTO_OPEN_SETTING, true], [RENDERER_SETTING, 'js']]) settings.push([key, await settingsManager.getSetting(key, fallback)]);
    const waitSeconds = loops.gameWaitSeconds;
    const until = async (what, cond, ms = 15000) => {
        const ok = await tc.pollForCondition(cond, what, ms, 25);
        tc.reportCondition(what, !!ok);
        return !!ok;
    };
    const line = () => { const el = document.querySelector('#loop-state-banner'); return el && el.style.display !== 'none' ? el.textContent : null; };
    let release = null;
    let first = null;
    const charged = [];
    const reports = [];
    const onReport = (data) => { if (data?.region === first) reports.push(data); };
    const charge = loops._chargeLiveAction;
    try {
        await settingsManager.updateSetting(RENDERER_SETTING, 'js', { persist: false });
        await settingsManager.updateSetting(AUTO_OPEN_SETTING, false, { persist: false });
        await panelManager.ensurePanel(PANEL);
        if (!await until('the Bounce page is there', gamePage)) return tc.getOverallResult();
        release = holdFrames(gamePage());

        const rules = await (await fetch(PRESET)).json();
        rules.loop_costs = { 1: { regions: {}, locations: {}, defaultTimeDrainPerSecond: 1 } }; // turns Loop mode on
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'bounce-play-clock' }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const levels = new Map(Object.entries(rules.preset_sidecars['1']).map(([room, side]) => [room, side.playable_payload.params.bounceLevel.id]));
        if (!await until('the player is in a Bounce room and the page has it', () => levels.has(gs.getCurrentRegion())
            && gamePage()?.__bounceDebug().levelId === levels.get(gs.getCurrentRegion()))) return tc.getOverallResult();
        first = gs.getCurrentRegion();
        const room = tc.stateManager.getStaticData().regions.get(first);
        const check = room.locations?.[0]?.name;
        tc.reportCondition(`a check in ${first} (${check})`, !!check);
        const way = room.exits
            .map((e) => ({ name: e.name, to: e.connected_region ?? e.connectedRegion })).find((e) => e.to === NEXT);
        tc.reportCondition(`a way out of ${first} to another room (${way?.name})`, !!way);

        await panelManager.ensurePanel('loopsPanel');
        if (!await until('Loop mode is on', () => gs.isLoopModeActive)) return tc.getOverallResult();
        loops.clearQueue();
        gs.addLocationCheck(check, first); // the way out alone can take less than a second
        gs.updatePath(way.to, way.name, first);
        loops.setBlockMode(first, 1, 'bot');
        gs.maxMana = gs.currentMana = 5000;
        tc.eventBus.subscribe('substrate:playClock', onReport, 'tests');
        loops._chargeLiveAction = function (action, seconds) {
            if (action?.type === 'timeDrain' && action.sourceRegion === first) charged.push(seconds ?? 1);
            return charge.call(this, action, seconds);
        };
        loops.gameWaitSeconds = 1;
        loops.setPaused(false);
        if (!await until('the Bot has begun with the room', () => loops.botSolverRegion() === first)) return tc.getOverallResult();
        await until('no frames: Loops says that the queue waits', () => line() === 'The queue waits for the Bounce Demo panel. Open its tab.', 6000);
        await new Promise((resolve) => { setTimeout(resolve, HELD_MS); });
        tc.assertEqual('no frames: the queue runs and no mana goes', 'running, 5000', `${loops.getProcessingState()}, ${gs.getCurrentMana()}`);

        release();
        await until('frames again: the line goes', () => line() === null, 6000);
        if (!await until(`the Bot leaves for ${way.to}`, () => gs.getCurrentRegion() === way.to, 45000)) return tc.getOverallResult();
        const last = reports.at(-1);
        tc.reportCondition(`the room took more than a second (${last?.stats?.gameSeconds} s)`, last?.stats?.gameSeconds > 1);
        tc.assertEqual('the page\'s last word before the exit: stopped', false, last?.running);
        tc.assertEqual('charged: the whole seconds the page played', Math.floor(last.stats.gameSeconds), charged.reduce((a, b) => a + b, 0));
        tc.reportCondition(`mana went (${5000 - gs.getCurrentMana()})`, gs.getCurrentMana() < 5000);
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        release?.();
        tc.eventBus.unsubscribe('substrate:playClock', onReport, 'tests');
        delete loops._chargeLiveAction; // the class's own again
        loops.gameWaitSeconds = waitSeconds;
        loops.clearQueue();
        tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
        for (const [key, value] of settings) await settingsManager.updateSetting(key, value, { persist: false });
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'bounce-play-clock',
    name: 'Bounce costs mana only while it runs',
    description: 'A Bot block in a Bounce room behind Loops. Without animation frames no mana goes and Loops says that the queue waits '
        + 'for the Bounce Demo panel (after 1 second here, 15 for a player); with them the Bot walks through, and Loops charges the '
        + 'whole seconds the page played.',
    testFunction: bouncePlayClock,
    category: 'Bounce play clock',
    enabled: false,
});

async function bounceQueueOwnResult(tc) {
    const gs = getGameStateSingleton();
    const L = centralRegistry.getPublicFunction('loops', 'getLoopState')();
    const renderer = await settingsManager.getSetting(RENDERER_SETTING, 'js');
    const autoRestart = L.autoRestartQueue;
    const until = async (what, cond, ms = 15000) => {
        const ok = await tc.pollForCondition(cond, what, ms, 25);
        tc.reportCondition(what, !!ok);
        if (!ok) throw new Error(`not reached: ${what} (${L.getProcessingState()}, entry ${L.currentActionIndex}, off the queue ${L.isOffQueue()}, plays ${L.livePlayRegion()}, `
            + `in ${gs.getCurrentRegion()}, done ${L.getActionQueue().map((a) => Number(a.completed)).join('')})`);
    };
    const applied = [];
    const onApplied = ({ region, summary }) => { if (region === NEXT) applied.push(summary.checks.length); };
    let [forget, release] = [() => {}, null];
    try {
        await settingsManager.updateSetting(RENDERER_SETTING, 'js', { persist: false });
        await panelManager.ensurePanel(PANEL);
        await panelManager.ensurePanel('loopsPanel');
        await until('the Bounce page is there', gamePage);
        release = holdFrames(gamePage()); // or the page takes checks of its own
        const rules = await (await fetch(PRESET)).json();
        const open = { rule: 'True_' }; // the player has no items here
        for (const e of rules.regions['1'][NEXT].exits.concat(Object.values(rules.regions['1']).flatMap((r) => r.exits.filter((x) => x.connected_region === NEXT)))) e.access_rule = open;
        rules.regions['1'][NEXT].locations[0].access_rule = open;
        rules.loop_costs = { 1: { regions: {}, locations: {}, defaultTimeDrainPerSecond: 1 } }; // turns Loop mode on
        for (const room of Object.values(rules.regions['1'])) for (const e of room.exits ?? []) e.access_rule = { rule: 'True_' }; // to be clicked without items
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'bounce-queue-own-result' }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const { regions } = tc.stateManager.getStaticData();
        await until('Loop mode is on, and the player is in a room with a way to the next one', () => gs.isLoopModeActive
            && regions.get(gs.getCurrentRegion())?.exits.some((e) => e.connected_region === NEXT));
        const first = gs.getCurrentRegion();
        const wayOut = (from, to) => regions.get(from).exits.find((e) => e.connected_region === to).name;
        const [there, back] = [wayOut(first, NEXT), wayOut(NEXT, first)];
        const check = regions.get(NEXT).locations[0].name;
        forget = () => { for (const room of [first, NEXT]) clearForRegion(L._rulesHash(), room, L._lookupSubstrateId(room)); };
        forget();
        const send = (name, data) => L.dispatcher.publish(name, data, { initialTarget: 'bottom' });
        const plays = (region) => until(`the player plays ${region}`, () => L.livePlayRegion() === region);
        const go = async (from, to, exitName) => {
            await plays(from);
            send('user:regionMove', { sourceRegion: from, targetRegion: to, exitName });
        };
        const leave = async (from, to, exitName) => {
            await go(from, to, exitName);
            await until(`the player is in ${to}`, () => gs.getCurrentRegion() === to);
        };
        const modes = (mode) => { for (const n of [1, 2, 3]) { L.setBlockMode(first, n, 'manual'); L.setBlockMode(NEXT, n, mode); } };

        L.setAutoRestartQueue(false);
        L.clearQueue();
        gs.maxMana = gs.currentMana = 5000;
        for (const [to, exit, from] of [[NEXT, there, first], [first, back, NEXT], [NEXT, there, first], [first, back, NEXT]]) gs.updatePath(to, exit, from);
        modes('record');
        L.startProcessing();
        await leave(first, NEXT, there);
        await leave(NEXT, first, back);
        await leave(first, NEXT, there);
        await plays(NEXT);
        send('user:locationCheck', { locationName: check, regionName: NEXT });
        await until('the check is made', () => tc.stateManager.getSnapshot()?.checkedLocations?.includes(check));
        await leave(NEXT, first, back);
        await until('every entry is done', () => L.getActionQueue().every((a) => a.completed));
        const checksOf = (n) => L._lookupBoundSummary(NEXT, n)?.summary.checks.length ?? 'nothing';
        tc.assertEqual('two results: without the check and with it', '0, 1', `${checksOf(1)}, ${checksOf(2)}`);

        // The way out of the first block, clicked in the Loops panel: the visits behind it are grey, and get their results back with it.
        for (const e of regions.get(first).exits) discovery.discoverExit(first, e.name);
        const other = regions.get(first).exits.find((e) => e.name !== there);
        const click = async (exit) => (await inBlock(tc, first, byExit([first, null, exit])))?.click();
        const compact = document.querySelector('#loop-ui-compact-view');
        const wasCompact = compact.textContent === 'Normal View';
        const visits = () => `${L.queueBlocks().visits.filter((v) => v.name === NEXT).map((v) => v.key).join(', ')}; ${L.unfitEntries().size > 0}; ${checksOf(1)}, ${checksOf(2)}`;
        tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
        if (wasCompact) compact.click();
        const was = visits();
        await click(other.name);
        const yes = await tc.pollForValue(() => [...document.querySelectorAll(`.${ROOT_CLASS} button`)].find((el) => el.textContent === NEW_LOOP_YES), 'the app asks', 4000, 25);
        tc.reportCondition('an exit in a block the queue has been through: the app asks', !!yes);
        yes?.click();
        await until('a new loop, and the queue, which had ended, waits at the start', () => gs.getCurrentRegion() === first && L.currentActionIndex === 0 && !gs.getPath()[0].completed);
        tc.assertEqual('the first block is left by the clicked exit, and what followed is grey', `${other.connected_region}, true`, `${gs.getPath()[0].destinationRegion}, ${L.unfitEntries().size > 0}`);
        await click(there);
        tc.assertEqual('with the old exit again all fits, each visit with its own result', was, visits());
        if (wasCompact) compact.click();

        gs.insertMoveAt(0, { sourceRegion: first, sourceInstance: 1 }, { destinationRegion: NEXT, exitUsed: there });
        gs.insertMoveAt(1, { sourceRegion: NEXT, sourceInstance: 3 }, { destinationRegion: first, exitUsed: back });
        const blocks = () => L.queueBlocks().visits.filter((v) => v.name === NEXT).map((v) => v.key).join(', ');
        tc.assertEqual('a visit is put in before the two', `${NEXT}#3, ${NEXT}#1, ${NEXT}#2`, blocks());
        modes('playback');
        L.setBlockMode(NEXT, 3, 'manual');
        tc.eventBus.subscribe('loops:summaryApplied', onApplied, 'tests');
        L.restartFromStart();
        tc.assertEqual('all of the queue fits', 0, L.unfitEntries().size);
        await leave(first, NEXT, there);
        await leave(NEXT, first, back);
        for (const n of [1, 2]) {
            await go(first, NEXT, there); // a result takes no time: the player is back at once
            await until(`result ${n} is played, and the player is back`, () => applied.length === n && gs.getCurrentRegion() === first);
        }
        tc.assertEqual('each visit played its own result: without the check, then with it', '0, 1', applied.join(', '));
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        release?.();
        tc.eventBus.unsubscribe('loops:summaryApplied', onApplied, 'tests');
        L.clearQueue();
        L.setAutoRestartQueue(autoRestart);
        forget();
        tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
        await settingsManager.updateSetting(RENDERER_SETTING, renderer, { persist: false });
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'bounce-queue-own-result',
    name: 'Loops: a Bounce visit keeps its own result when a visit is put in before it',
    description: 'Two visits of a Bounce room are recorded, the second with a check. Another exit and then the old one are clicked in the block before them: each keeps its result. A visit is put in before them, and a new loop plays both '
        + 'results: each visit its own, not the one before it.',
    testFunction: bounceQueueOwnResult,
    category: 'Bounce play clock',
    enabled: false,
});
