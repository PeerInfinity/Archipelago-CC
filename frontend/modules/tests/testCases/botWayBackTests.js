// The Playback Bot in a world without rooms whose data lists only the ways in: it goes back the way it came.

import { registerTest } from '../testRegistry.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { WALK_ORDERS } from '../../playbackBot/walkOrder.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { buildContext } from '../../tutorials/tutorialContext.js';

const ALTTP_RULES = './presets/alttp/AP_14089154938208861744/AP_14089154938208861744_rules.json';

async function botGoesBackTest(tc) {
    const gs = getGameStateSingleton(), ctx = buildContext({ eventBus: tc.eventBus });
    const until = async (what, cond, ms = 10000) => {
        const ok = await tc.pollForCondition(cond, what, ms, 20);
        tc.reportCondition(what, !!ok);
        return !!ok;
    };
    const loopModeOff = () => {
        if (gs.isLoopModeActive) tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
        return until('Loop mode off', () => !gs.isLoopModeActive);
    };
    const checked = () => tc.stateManager.getLatestStateSnapshot()?.checkedLocations ?? [];
    // The first move out of a region that has no such exit, and what was checked by then.
    let back = null;
    const onRegion = (d) => {
        const exits = tc.stateManager.getStaticData()?.regions?.get?.(d?.sourceRegion)?.exits;
        if (back || !d?.exitName || !exits || exits.some((e) => e.name === d.exitName)) return;
        back = { from: d.sourceRegion, to: d.newRegion, by: d.exitName, checks: new Set(checked()) };
    };
    let bot = null, was = null;
    try {
        if (!await loopModeOff()) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
        bot = await tc.pollForValue(() => getActivePanel()?.getBot?.() ?? null, 'the Playback Bot', 10000, 50);
        if (!bot) { tc.reportCondition('the Playback Bot is there', false); return tc.getOverallResult(); }
        was = { source: bot.getTargetSource(), order: bot.getWalkOrder(), instant: bot.isInstant() };
        bot.stop();
        await tc.loadRulesFromFile(ALTTP_RULES);
        await getSphereStateSingleton().loadSphereLog(ALTTP_RULES.replace('_rules.json', '_sphere_log.jsonl'));
        if (!await loopModeOff()) return tc.getOverallResult();
        bot.setTargetSource('sphere');
        bot.setWalkOrder(WALK_ORDERS.inOrder);
        bot.refresh();
        tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
        const status = () => bot.getStatus() || '';
        await bot.instant();
        const later = () => back && checked().filter((n) => !back.checks.has(n)).length > 0;
        await until('the bot goes back by the way in, and checks on from there', () => later() || /^(error|blocked)/.test(status()));
        bot.stop();
        tc.reportCondition(`it went back (${back ? `${back.from} > ${back.to} by "${back.by}"` : `no; status: "${status()}"`})`, !!back);
        if (!back) return tc.getOverallResult();
        const wayIn = tc.stateManager.getStaticData().regions.get(back.to)?.exits?.find((e) => e.name === back.by);
        tc.assertEqual('by the way in that leads to where it stood', back.from, wayIn?.connected_region);
        tc.reportCondition('and checked a location after it', later());
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
        bot?.stop();
        if (was) { bot.setTargetSource(was.source); bot.setWalkOrder(was.order); bot.setInstant(was.instant); }
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'bot-way-back-alttp',
    name: 'Playback Bot: goes back the way it came where the data lists only the way in (A Link to the Past)',
    category: 'Playback Bot',
    description: 'A Link to the Past, Loop mode and Discovery mode off, sphere log in order, Instant. The bot goes into a dead end, comes back out by its '
        + 'way in, and checks a location after that.',
    testFunction: botGoesBackTest,
    enabled: false,
});
