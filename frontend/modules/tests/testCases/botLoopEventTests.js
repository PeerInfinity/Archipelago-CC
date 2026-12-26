/**
 * In-app: the Playback Bot in Loop mode goes and breaks what blocks its way (⚖ the maintainer 2026-12-25, f933efc2).
 *
 *   bot-loop-breaks-obstacle-maze, -maze-nes — the committed Seedling playthrough maze, in the Maze panel's JS and NES view.
 *   bot-loop-breaks-obstacle-seedling — the committed Seedling playthrough, the game itself (its JS runtime).
 *
 * Each row gives the player every location the bot could go to until the way to the next one is closed by an obstacle (no
 * name typed here), then lets the bot play: one loop breaks the obstacle and ends on the game's own word for it, the next
 * loop, a new run of the game, goes for the location, and the obstacle is still broken there: the location is checked.
 *
 *   bot-breaks-obstacle-maze, -maze-nes — the same maze with Loop mode off (⚖ the maintainer 2026-12-26, ea641170): the bot walks
 *   from room to room, over a line of a level too, breaks the obstacle on its way and checks the location.
 *
 * Each row loads its own world, sets the view, the discovery mode, the mana and the bot (its Instant box too) itself, and puts back what it changed.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { planNextLoop } from '../../playbackBot/loopDriver.js';
import { gameStatePlaceNames } from '../../procgenCore/eventRoute.js';
import { buildContext } from '../../tutorials/tutorialContext.js';

const POOL = 1e6; // no loop here runs out of it
const RUNTIME_KEY = 'moduleSettings.flashPanel.runtime';
const maze = (view) => ({
    preset: './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', panelId: 'mazeRoomPanel', setting: [MAZE_VIEW_SETTING, view],
    before: () => null,
    up: (region) => getPanelInstance()?.currentRegionId === region && !!getPanelInstance().state && !!getPanelInstance()._nesView === (view === 'nes'),
});
const VIEWS = {
    maze: maze('js'),
    mazeNes: maze('nes'),
    seedling: {
        preset: './presets/seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744_rules.json', panelId: 'flashPanel', setting: [RUNTIME_KEY, 'js'],
        before: () => getActivePanelInstance()?.adapter ?? null,
        up: (region, stale) => {
            const p = getActivePanelInstance();
            return !!p?.adapter && p.adapter !== stale && p._initRuntime === 'js' && !!p.seedlingPlaybackSurface?.()?.atlas;
        },
    },
};

/** How far ordinary play gets from the start; the way from the fourth location to the fifth needs a restart, which this world does not offer. */
const FROM_THE_START = 4;

async function breaksTheObstacle(tc, viewName, inLoops = true, fromTheStart = false) {
    const V = VIEWS[viewName];
    const gs = getGameStateSingleton(), ctx = buildContext({ eventBus: tc.eventBus });
    const loops = (fn) => centralRegistry.getPublicFunction('loops', fn)?.();
    const snapshot = () => tc.stateManager.getLatestStateSnapshot();
    const isChecked = (name) => snapshot().checkedLocations.includes(name);
    const until = async (what, cond, ms) => {
        const ok = await tc.pollForCondition(cond, what, ms, 50);
        tc.reportCondition(what, !!ok);
        return !!ok;
    };
    const loopMode = (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return until(`Loop mode ${on ? 'on' : 'off'}`, () => gs.isLoopModeActive === on, 30000);
    };
    let bot = null, was = null;
    try {
        await ctx.setSetting(...V.setting);
        if (viewName === 'seedling') await ctx.setSetting('moduleSettings.flashPanel.seedlingSolverWalk', true);
        if (!await loopMode(false)) return tc.getOverallResult();
        // Loops ends its rules cycle late: until its last step, `resetForNewRules`, its auto-exit can still turn Loop mode off.
        let settled = false;
        const onReset = (d) => { if (d?.paused === true) settled = true; };
        const stale = V.before();
        const rules = await (await fetch(V.preset, { cache: 'no-store' })).json();
        tc.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
        try {
            const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
            tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: V.preset });
            await loaded;
            if (!await until('Loops is through with the new rules', () => settled && loops('getCostDataManager')?.isLoaded?.() === false, 15000)) return tc.getOverallResult();
        } finally {
            tc.eventBus.unsubscribe('loopState:loopReset', onReset, 'tests');
        }
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: V.panelId });
        if (!await until('the view is up', () => V.up(gs.getCurrentRegion(), stale), 60000)) return tc.getOverallResult();
        if (inLoops && (!await loopMode(true) || !await until('the costs are there', () => loops('getCostDataManager')?.isLoaded?.() === true, 30000))) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on

        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = await tc.pollForValue(() => getActivePanel()?.getBot?.() ?? null, 'the Playback Bot', 5000, 50);
        if (!bot) { tc.reportCondition('the Playback Bot is there', false); return tc.getOverallResult(); }
        was = { source: bot.getTargetSource(), strategy: bot.getManaStrategy(), instant: bot.isInstant() };
        bot.setInstant(!inLoops && !fromTheStart && viewName === 'maze'); // at normal speed answers also come between two steps; no effect in Loop mode
        if (inLoops) bot.reset(); // its Reset puts a maze walker on the level's first entrance; Loop mode's new loop sets that right
        bot.setTargetSource('sphere');
        const runner = bot.getLoopRunner();
        if (!await until('the bot has its queue', () => { bot._ensureQueueBuilt(); return bot._queue.length > 0; }, 10000)) return tc.getOverallResult();

        if (fromTheStart) {
            const names = bot._queue.slice(0, FROM_THE_START).map((q) => q.locationName), through = [];
            tc.reportCondition('nothing is given', !names.some(isChecked));
            await bot.play();
            const there = await tc.pollForCondition(() => {
                if (bot.getStatus() !== was.said) tc.log(was.said = bot.getStatus());
                if (through.at(-1) !== gs.getCurrentRegion()) through.push(gs.getCurrentRegion());
                return names.every(isChecked) || was.said.startsWith('error');
            }, 'the bot walks to the first locations', 90000, 20);
            const back = through.indexOf('level_3__r8c6'); // it arrives there on an exit cell, a rock before it
            tc.reportCondition('from the exit cell it struck its way into the next part of the level', back >= 0 && through[back + 1] === 'level_3__r0c4');
            tc.reportCondition(`${names.join(', ')}: checked`, !!there && names.every(isChecked));
            return tc.getOverallResult();
        }

        // Every location the bot has a way to is given, until it has none to the next.
        const plan = () => planNextLoop({ ...runner._view(), eventBefore: undefined, openingEvent: undefined });
        let given = 0;
        for (let p = plan(); p.kind === 'check'; p = plan(), given += 1) {
            await tc.stateManager.checkLocation(p.location, true, true);
            await tc.stateManager.pingWorker('given', 5000);
        }
        const blocked = runner._view().target;
        const closed = plan();
        tc.log(`${given} locations given; next ${blocked?.locationName}: ${closed.reason}`);
        tc.assertEqual('⛓ premise: the next location has no way to it', 'unreachable', closed.kind);
        const places = gameStatePlaceNames(rules.regions['1']);
        if (!inLoops) {
            const before = new Set(snapshot().checkedLocations), through = new Set();
            await bot.play();
            const there = await tc.pollForCondition(() => {
                if (bot.getStatus() !== was.said) tc.log(was.said = bot.getStatus());
                through.add(gs.getCurrentRegion());
                return isChecked(blocked.locationName) || was.said.startsWith('error');
            }, 'the bot walks and breaks its way to the location', 180000, 20);
            const level = (region) => region.split('__')[0];
            tc.reportCondition('it broke an obstacle on its way', snapshot().checkedLocations.some((n) => places.has(n) && !before.has(n)));
            tc.reportCondition('it went from one part of a level into another', [...through].some((a) => [...through].some((b) => a !== b && level(a) === level(b))));
            tc.reportCondition(`${blocked.locationName} is checked`, !!there && isChecked(blocked.locationName));
            return tc.getOverallResult();
        }

        gs.setSubstrateMaxManaBonus('tests', POOL); // a plain `maxMana` is made anew with every item, the event's too
        gs.currentMana = POOL;
        await bot.play();
        const broken = [];
        let last = null;
        const watched = await tc.pollForCondition(() => {
            const p = runner.getLastPlan();
            if (p !== last) { last = p; tc.log(`loop ${runner.getLoopCount()}: ${bot.getStatus()}`); if (p?.event) broken.push(p); }
            return isChecked(blocked.locationName) || !runner.isActive();
        }, 'the bot breaks its way to the location', 240000, 20);
        tc.log(`at the end: ${bot.getStatus()}; in ${gs.getCurrentRegion()}`);
        tc.reportCondition('a loop went and broke an obstacle', broken.length > 0);
        tc.reportCondition('only events\' own places', broken.every((p) => places.has(p.event)));
        tc.reportCondition('it said so, and named no destination', broken.every((p) => /^breaking \S+@\d+,\d+ first \(\S+\) — the route needs it$/.test(p.reason)));
        tc.assertEqual('each was broken by one loop, and is broken still after the later loops began', broken.map((p) => p.event).join(', '),
            [...new Set(broken.map((p) => p.event))].filter(isChecked).join(', '));
        tc.reportCondition(`${blocked.locationName} is checked`, !!watched && isChecked(blocked.locationName));
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        bot?.stop();
        if (was) { bot.setTargetSource(was.source); bot.setManaStrategy(was.strategy); bot.setInstant(was.instant); }
        loops('getLoopState')?.clearQueue();
        gs.setSubstrateMaxManaBonus('tests', 0);
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

const row = (view, inLoops) => ({
    description: 'The committed Seedling playthrough, given every location up to the first that an obstacle closes the way to: '
        + (inLoops ? 'one loop of the bot breaks the obstacle, and the next, a new run of the game, reaches the location through it.'
            : 'with Loop mode off the bot walks there, breaks the obstacle on its way and checks the location.'),
    testFunction: (tc) => breaksTheObstacle(tc, view, inLoops),
    enabled: false,
});

// Literal ids and categories: `testBatches.test.js` compares them with the config's.
registerTest({
    id: 'bot-loop-breaks-obstacle-maze',
    name: 'Playback Bot, Loop mode: breaks the obstacle in its way (maze)',
    category: 'Playback Bot in Loop mode',
    ...row('maze', true),
});
registerTest({
    id: 'bot-loop-breaks-obstacle-maze-nes',
    name: 'Playback Bot, Loop mode: breaks the obstacle in its way (maze, NES view)',
    category: 'Playback Bot in Loop mode',
    ...row('mazeNes', true),
});
registerTest({
    id: 'bot-breaks-obstacle-maze',
    name: 'Playback Bot: walks into the next part of a level and breaks the obstacle in its way (maze)',
    category: 'Playback Bot',
    ...row('maze', false),
});
registerTest({
    id: 'bot-breaks-obstacle-maze-nes',
    name: 'Playback Bot: walks into the next part of a level and breaks the obstacle in its way (maze, NES view)',
    category: 'Playback Bot',
    ...row('mazeNes', false),
});
registerTest({
    id: 'bot-from-the-start-maze',
    name: 'Playback Bot: from the start of the world, nothing given, to the first locations (maze)',
    category: 'Seedling JS solver',
    description: 'The committed Seedling playthrough with Loop mode off: the bot walks to the first locations, and on its way strikes a rock from the exit cell it arrived on.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, true),
    enabled: false,
});
registerTest({
    id: 'bot-loop-breaks-obstacle-seedling',
    name: 'Playback Bot, Loop mode: breaks the obstacle in its way (Seedling)',
    category: 'Seedling JS solver',
    ...row('seedling', true),
});
