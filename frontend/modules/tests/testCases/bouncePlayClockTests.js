/**
 * In-app: Bounce costs mana only while it really runs (⚖ the maintainer 2026-12-26, d515a1c6; modules/bounceDemo/playClock.js).
 *
 *   bounce-play-clock — a Bot block in the first Bounce room of a committed world, "Auto-open games" off, Loops in front. The row
 *     holds the game page's animation frames back before the room is loaded, as Firefox does behind another tab: the queue runs,
 *     no mana goes, and Loops says that it waits for the game. With the frames again the Bot walks through, and Loops has
 *     charged exactly the whole seconds the page played.
 */
import { registerTest } from '../testRegistry.js';
import panelManager from '../../../app/core/panelManager.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { AUTO_OPEN_SETTING } from '../../manaPanel/manaRow2.js';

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
