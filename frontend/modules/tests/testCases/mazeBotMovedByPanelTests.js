/**
 * In-app: an exit is clicked in a panel while the Playback Bot plays a maze in Loop mode.
 *
 *   maze-bot-moved-by-panel — the bot's plan leads through two mazes to the one location it can check. In the second maze a real
 *     click on the exit back to the first one, on its line in the Regions panel: nothing happens, the panel says so, and the bot
 *     walks on to its location in the same loop (⚖ the maintainer 2026-12-27, 688475b1). Then, the bot stopped and Loop mode off,
 *     the same click goes through. (A bot that is moved out of its plan: `playbackBot/movedByPanel.test.js`.)
 *
 * World, settings, panels and their restoring are `inLoopWorld`'s; the bot's target source is put back here.
 */
import { registerTest } from '../testRegistry.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { inLoopWorld } from './mazeRecordLeftByPanelTests.js';
import { NOTHING_HERE, refusalOf, ROOM, WANTED, QUEUE_END } from './mazeLeaveEndsWalkTests.js';

const TARGET = 'region_2_4__key_green_pickup__3_4';
/** Steps a second: slow until the click has landed, then quick. */
const [SLOW, QUICK] = [1, 20];

/** Only TARGET can be checked, so the bot's plan is ROOM, WANTED, QUEUE_END. */
function onlyTheTarget(rules) {
    for (const region of Object.values(rules.regions['1'])) {
        for (const location of region.locations ?? []) location.access_rule = { rule: location.name === TARGET ? 'True_' : 'False_' };
    }
}

const movedByPanel = (tc) => inLoopWorld(tc, 'maze-bot-moved-by-panel', async ({ gs, p, loops, loopMode, open }) => {
    open('playbackBotPanel');
    const bot = (await tc.pollForValue(() => getActivePanel(), 'the Playback Bot panel', 10000, 50))?.getBot?.();
    tc.reportCondition('the Playback Bot is there', !!bot);
    if (!bot) return;
    const sourceBefore = bot.getTargetSource();
    const press = (name) => document.querySelector(`.playback-bot .playback-control-bar-button-${name}`)?.click();
    const back = () => [...document.querySelectorAll('.regions-panel-container .exit-wrapper')]
        .find((el) => el.textContent.includes(`${ROOM}`) && el.closest('.region-block')?.dataset.region === WANTED.to);
    let resets = 0;
    const onReset = () => { resets += 1; };
    try {
        bot.reset();
        bot.setTargetSource('reachable');
        press('play');
        const walks = await tc.pollForCondition(() => gs.getCurrentRegion() === WANTED.to && !!loops()._delegatedAction && !!p()._loopsDrivenAction && p()._visualizer.isWalking(),
            `the bot walks ${WANTED.to}`, 30000, 5);
        tc.reportCondition(`the bot walks ${WANTED.to}`, !!walks);
        if (!walks) return;
        p()._visualizer.setRate(SLOW);
        tc.assertEqual('its plan', `${ROOM} ${WANTED.to} ${QUEUE_END.to}`, [ROOM, ...gs.getPath().filter((e) => e.type === 'regionMove' && e.destinationRegion !== ROOM).map((e) => e.destinationRegion)].join(' '));
        open('regionsPanel');
        tc.eventBus.publish('ui:navigateToRegion', { regionName: WANTED.to }, 'commonUI'); // a registered publisher of it
        const line = await tc.pollForValue(back, `the exit to ${ROOM} is shown`, 15000, 25);
        const still = gs.getCurrentRegion() === WANTED.to && !!loops()._delegatedAction;
        tc.reportCondition(`the exit to ${ROOM} is shown, and the bot still walks`, !!line && still);
        if (!line || !still) return;
        const [loopsBefore, from] = [bot.getLoopRunner().getLoopCount(), bot.getLog().length];
        tc.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
        line.click();
        await new Promise((r) => { setTimeout(r, 300); });
        tc.assertEqual('nothing happens, and the panel says so', `${WANTED.to}, walking, ${NOTHING_HERE}`,
            `${gs.getCurrentRegion()}, ${p()._visualizer.isWalking() ? 'walking' : 'not walking'}, ${refusalOf('regions')}`);
        p()._visualizer.setRate(QUICK);
        const checked = await tc.pollForCondition(() => (tc.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []).includes(TARGET), 'the location is checked', 60000, 50);
        tc.reportCondition('the bot goes on to its location', !!checked);
        tc.assertEqual('in the same loop, and it never says that its plan was left', '0 loops, 0 resets, false',
            `${bot.getLoopRunner().getLoopCount() - loopsBefore} loops, ${resets} resets, ${bot.getLog().slice(from).some((l) => l.includes('left the plan'))}`);
        // The control: the same click with Loop mode off.
        bot.stop();
        loops().clearQueue();
        await loopMode(false);
        open('regionsPanel');
        tc.eventBus.publish('ui:navigateToRegion', { regionName: WANTED.to }, 'commonUI');
        (await tc.pollForValue(back, `the exit to ${ROOM} is shown again`, 15000, 25))?.click();
        const through = await tc.pollForCondition(() => gs.getCurrentRegion() === ROOM, `the player is in ${ROOM}`, 5000, 20);
        tc.reportCondition('Loop mode off: the click goes through', !!through && refusalOf('regions') === null);
    } finally {
        tc.eventBus.unsubscribe?.('loopState:loopReset', onReset, 'tests');
        bot.stop();
        bot.reset();
        bot.setTargetSource(sourceBefore);
    }
}, { prepare: onlyTheTarget });

registerTest({
    id: 'maze-bot-moved-by-panel',
    name: 'Playback Bot in Loop mode: a click on an exit in a panel does not disturb it',
    description: 'A generated maze world in Loop mode. While the Playback Bot walks the second maze of its plan, the exit back to the first is clicked in '
        + 'the Regions panel: nothing happens, the panel says so, and the bot checks its location in the same loop. With Loop mode off the click goes through.',
    testFunction: movedByPanel,
    category: 'Maze crossing gate',
    enabled: false,
});
