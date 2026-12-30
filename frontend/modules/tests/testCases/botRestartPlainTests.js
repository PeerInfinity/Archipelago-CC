// The Playback Bot in a world without rooms: where no walk leads on, it restarts from the menu.

import { registerTest } from '../testRegistry.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { WALK_ORDERS } from '../../playbackBot/walkOrder.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { buildContext } from '../../tutorials/tutorialContext.js';

const ALTTP_RULES = './presets/alttp/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const START = 'Menu';
// Where a run in the sphere log's order stands once it has checked LAST: no walk leads from there to the log's next location, one from the start does.
const LAST = 'Turtle Rock - Pokey 1 Key Drop';
const ROOM = 'Turtle Rock (Pokey Room)';

async function botRestartsTest(tc) {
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
    // The first move to the start after the run left it, and what was checked by then.
    let restart = null;
    const onRegion = (d) => {
        if (!restart && d?.newRegion === START && d.sourceRegion && d.sourceRegion !== START) restart = { from: d.sourceRegion, by: d.exitName ?? null, checks: new Set(checked()) };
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
        // As far as the run gets by walks, without the walks: they would take minutes.
        const log = getSphereStateSingleton().getSphereData().flatMap((s) => s.locations ?? []);
        const before = log.slice(0, log.indexOf(LAST) + 1);
        tc.reportCondition(`the sphere log holds "${LAST}"`, before.length > 0);
        await tc.stateManager.batchCheckLocations(before);
        if (!await until(`the ${before.length} locations before it are checked`, () => before.every((n) => checked().includes(n)))) return tc.getOverallResult();
        loopStateSingleton.dispatcher.publish('user:regionMove', { sourceRegion: gs.getCurrentRegion(), targetRegion: ROOM, exitName: null, fromReset: true, updatePath: false }, { initialTarget: 'bottom' });
        if (!await until(`the player stands in ${ROOM}`, () => gs.getCurrentRegion() === ROOM)) return tc.getOverallResult();
        bot.refresh();
        tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
        const status = () => bot.getStatus() || '';
        await bot.instant();
        const later = () => restart && checked().some((n) => !restart.checks.has(n));
        await until('the bot restarts and checks a location after it', () => later() || /^(error|blocked|finished)/.test(status()), 20000);
        bot.stop();
        tc.reportCondition(`it restarted (${restart ? `from ${restart.from}` : `no; status: "${status()}"`})`, !!restart);
        if (!restart) return tc.getOverallResult();
        tc.assertEqual('by no exit', null, restart.by);
        tc.reportCondition('no walk led on: the log says so', bot.getLog().some((l) => l.includes(`restarting (no walk from ${restart.from})`)));
        tc.reportCondition('and checked a location after it', !!later());
        // The path begins again at the start, each step out of the region before it, up to where the player stands.
        const steps = gs.getPath().filter((e) => e.type === 'regionMove');
        const end = steps.reduce((at, e) => (at === e.sourceRegion && e.exitUsed ? e.destinationRegion : null), START);
        tc.assertEqual('the path leads from the start to the player, without a jump', gs.getCurrentRegion(), end);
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
    id: 'bot-restart-plain-alttp',
    name: 'Playback Bot: restarts from the menu where no walk leads on (A Link to the Past)',
    category: 'Playback Bot',
    description: 'A Link to the Past, Loop mode and Discovery mode off, sphere log in order, Instant. The player stands in Turtle Rock, everything '
        + 'the log lists up to there is checked, and no walk leads to its next location: the bot '
        + 'restarts from the menu and checks a location after that; the path begins again at the start.',
    testFunction: botRestartsTest,
    enabled: false,
});
