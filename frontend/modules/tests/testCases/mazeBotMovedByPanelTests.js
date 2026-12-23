/**
 * In-app: the player is moved by a panel while the Playback Bot plays a maze in Loop mode (⚖ the maintainer 2026-12-22).
 *
 *   maze-bot-moved-by-panel — the bot's plan leads through two mazes to the one location it can check. In the second maze a real
 *     click on the exit back to the first one, on its line in the Regions panel: a room of the plan, not the one the queue wants.
 *     The bot says that the player left its plan, begins ONE new loop, and checks the location in it.
 *
 * World, settings, panels and their restoring are `inLoopWorld`'s; the bot's target source is put back here.
 */
import { registerTest } from '../testRegistry.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { inLoopWorld } from './mazeRecordLeftByPanelTests.js';
import { ROOM, WANTED, QUEUE_END } from './mazeLeaveEndsWalkTests.js';

const TARGET = 'region_2_4__key_green_pickup__3_4';
/** Steps a second: slow until the click has landed, then quick. */
const [SLOW, QUICK] = [1, 20];

/** Only TARGET can be checked, so the bot's plan is ROOM, WANTED, QUEUE_END. */
function onlyTheTarget(rules) {
    for (const region of Object.values(rules.regions['1'])) {
        for (const location of region.locations ?? []) location.access_rule = { rule: location.name === TARGET ? 'True_' : 'False_' };
    }
}

const movedByPanel = (tc) => inLoopWorld(tc, 'maze-bot-moved-by-panel', async ({ gs, p, loops, open }) => {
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
        const began = await tc.pollForCondition(() => bot.getLoopRunner().getLoopCount() > loopsBefore && !!p()._loopsDrivenAction, 'the bot begins a new loop', 10000, 10);
        tc.reportCondition('the bot begins a new loop', !!began);
        p()._visualizer.setRate(QUICK);
        tc.reportCondition('its status says why', bot.getLog().slice(from).some((s) => s.includes(`left the plan for ${ROOM}`)));
        const checked = await tc.pollForCondition(() => (tc.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []).includes(TARGET), 'the location is checked', 60000, 50);
        tc.reportCondition('the bot goes on to its location', !!checked);
        tc.assertEqual('one new loop for the one move', `1 loop, 1 reset`, `${bot.getLoopRunner().getLoopCount() - loopsBefore} loop, ${resets} reset`);
    } finally {
        tc.eventBus.unsubscribe?.('loopState:loopReset', onReset, 'tests');
        bot.stop();
        bot.reset();
        bot.setTargetSource(sourceBefore);
    }
}, { prepare: onlyTheTarget });

registerTest({
    id: 'maze-bot-moved-by-panel',
    name: 'Playback Bot in Loop mode: moved by a panel to another room of its plan, it begins a new loop',
    description: 'A generated maze world in Loop mode. While the Playback Bot walks the second maze of its plan, the exit back to the first is clicked in '
        + 'the Regions panel: the bot says the player left its plan, begins one new loop and checks its location.',
    testFunction: movedByPanel,
    category: 'Maze crossing gate',
    enabled: false,
});
