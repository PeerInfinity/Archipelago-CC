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
 *   bot-from-the-start-maze — nothing given, Loop mode off: from the start to the location after the first one that needs a Restart.
 *   bot-restarts-maze, -maze-nes, bot-restarts-seedling — the Menu panel's Restart by hand and the bot's own, "Skip the menu" on and off;
 *   in the maze the bot's Reset too.
 *   bot-button-lock-maze — Level 20, whose way on is a lock that a button opens (⚖ the maintainer 2026-12-26, cdfe0790): the bot from the start
 *   of the world with Loop mode off, a walk sent by a click, and a Bot block of the Loops queue.
 *
 * Each row loads its own world, sets the view, the discovery mode, the mana and the bot (its Instant box too) itself, and puts back what it changed.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { resolveQueueBlocks } from '../../loops/blockIdentity.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { setSkipMenuEnabled } from '../../menuPanel/index.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { buildLoopPath, findRoute, planNextLoop } from '../../playbackBot/loopDriver.js';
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

const place = ({ region, x, y }) => `${region} ${x},${y}`;
/** Where the maze panel, its walker and (NES view) the ROM have the player. */
const mazePlaces = () => {
    const p = getPanelInstance(), w = p._visualizer;
    return [{ region: p.currentRegionId, ...p.state.player_pos }, { region: w.regionId, ...w._state.player_pos }, ...(p._nesView ? [p._nesView.session.place()] : [])].map(place);
};
const flashSpot = () => { try { const s = JSON.parse(getActivePanelInstance().adapter._getFlash().botStatus()); return `${s.level} ${Math.round(s.x)},${Math.round(s.y)}`; } catch { return ''; } };

/**
 * The bot and the way back to the start (⚖ the maintainer 2026-12-26, 0fb7430f and 7ee268d2): the Menu panel's Restart by hand and
 * the bot's own, with "Skip the menu" on and off. In the maze also the bot's Reset, by its button.
 */
async function restarts(tc, { bot, gs, rules, until, isChecked, viewName }) {
    const inMaze = viewName !== 'seedling';
    const menu = (fn) => centralRegistry.getPublicFunction('menuPanel', fn)();
    const start = gs.getCurrentRegion(), sidecars = rules.preset_sidecars['1'];
    const move = (to) => loopStateSingleton.dispatcher.publish('user:regionMove', { sourceRegion: gs.getCurrentRegion(), targetRegion: to, exitName: null, fromReset: true, updatePath: false }, { initialTarget: 'bottom' });
    const everyoneAt = (want) => (inMaze ? mazePlaces().every((at) => at === want) : flashSpot() === want);
    await tc.pollForCondition(() => (inMaze ? !!getPanelInstance().state : flashSpot() !== ''), 'the player is there', 20000, 50);
    const home = inMaze ? place({ region: start, ...getPanelInstance().world.sharedWorld.entrances[start] }) : flashSpot();
    if (!await until(`the player stands at the start: ${home}`, () => everyoneAt(home), 20000)) return;
    const skipped = menu('isSkipMenuEnabled');
    try {
        await setSkipMenuEnabled(true);
        if (inMaze) {
            await bot.play();
            const first = bot.getCurrentHead().locationName, p = getPanelInstance();
            if (!await until('the bot crossed a line inside a level', () => p.levelEntrance && p.levelEntrance.region !== p.currentRegionId, 60000)) return;
            const entrance = place(p.levelEntrance);
            bot.getElement().querySelector('.playback-control-bar-button-reset').click();
            await until(`the bot's Reset: everyone at the level's entrance, ${entrance}`, () => everyoneAt(entrance), 10000);
            await bot.play();
            await until(`and Play walks on from there: ${first}`, () => isChecked(first), 60000);
            bot.stop();
        }
        // an obstacle the game remembers, and what is checked, stay through every Restart below
        const opened = [...gameStatePlaceNames(rules.regions['1'])][0];
        await tc.stateManager.checkLocation(opened, true, true);
        await tc.stateManager.pingWorker('opened', 5000);
        const kept = [...tc.stateManager.getLatestStateSnapshot().checkedLocations];
        // the first room without a way to the bot's next location, but with one from the start
        bot._syncCurrentRegion(); bot._ensureQueueBuilt(); bot._seedCheckedFromSnapshot();
        const goal = bot._queue.find((q) => !isChecked(q.locationName) && bot._planRoute(start, q.regionName).route && !bot._planRoute(start, q.regionName).route.steps[1]?.restart);
        const stuck = Object.keys(sidecars).find((r) => goal && r !== start && bot._planRoute(r, goal.regionName).route?.steps[1]?.restart === true);
        tc.log(`next ${goal?.locationName}; no way to it from ${stuck}`);
        if (!stuck) return tc.reportCondition('⛓ premise: a room the bot can only leave by a Restart', false);
        const into = async () => { move(stuck); return until(`in ${stuck}`, () => gs.getCurrentRegion() === stuck && (inMaze ? getPanelInstance().currentRegionId === stuck : flashSpot() !== home), 20000); };

        for (const skip of [true, false]) {
            await setSkipMenuEnabled(skip);
            const named = `"Skip the menu" ${skip ? 'on' : 'off'}`;
            if (!await into()) return;
            menu('restart');
            if (skip) await until(`${named}, Restart by hand: at the start`, () => gs.getCurrentRegion() === start && everyoneAt(home), 20000);
            else tc.assertEqual(`${named}, Restart by hand: on the menu`, 'Menu', gs.getCurrentRegion());
            if (!await into()) return;
            const through = [], spots = [];
            const watch = (d) => { if (d?.newRegion && through.at(-1) !== d.newRegion) through.push(d.newRegion); };
            tc.eventBus.subscribe('gameState:regionChanged', watch, 'tests');
            const timer = setInterval(() => { const at = gs.getCurrentRegion() === start ? (inMaze ? mazePlaces()[0] : flashSpot()) : null; if (at && spots.at(-1) !== at) spots.push(at); }, 5);
            try {
                bot.reset();
                await bot.play();
                await until(`${named}, the bot's own Restart: it walks on out of the start room`, () => through.indexOf(start) >= 0 && through.length > through.indexOf(start) + 1, 60000);
            } finally {
                clearInterval(timer);
                tc.eventBus.unsubscribe('gameState:regionChanged', watch, 'tests');
            }
            bot.stop();
            tc.log(`${named}: ${through.slice(0, 5).join(' > ')}; ${spots.slice(0, 4).join(' ')}; ${bot.getStatus()}`);
            tc.assertEqual(`${named}: by the menu, into the start room once`, `Menu > ${start}`, through.slice(0, 2).join(' > '));
            tc.reportCondition(`${named}: the walk began at the start`, spots.includes(home));
        }
        tc.reportCondition('what was opened and checked before is so still', kept.length > 0 && kept.every(isChecked));
    } finally {
        await setSkipMenuEnabled(skipped);
    }
}

const [BUTTON_SIDE, LOCK_SIDE] = ['level_20__r1c4', 'level_20__r3c1'];

/** The way through Level 20's lock: the bot opens it on its way from the start, then a click's walk and a Loops block take it both ways and one way. */
async function throughTheButtonLock(tc, { bot, gs, runner, until, loopMode, loops, discoveryOff }) {
    const names = bot._queue.map((q) => q.locationName), after = names.indexOf('Level 020 - Shield') + 1;
    // what the bot has checked when it comes to the lock; the obstacles on its way are its own to open
    for (const name of names.slice(0, after - 1)) await tc.stateManager.checkLocation(name, true, true);
    await tc.stateManager.pingWorker('given', 5000);
    const through = [];
    const watch = (d) => { if (d?.newRegion && through.at(-1) !== d.newRegion) through.push(d.newRegion); };
    const crossed = (from, to) => through.some((r, i) => r === from && through[i + 1] === to);
    tc.eventBus.subscribe('gameState:regionChanged', watch, 'tests');
    try {
        bot.setInstant(true);
        await bot.play();
        const there = await until('Loop mode off, the bot from the start: over the lock\'s line', () => crossed(BUTTON_SIDE, LOCK_SIDE) || /^error/.test(bot.getStatus()), 120000);
        tc.log(`${through.slice(-6).join(' > ')}; ${bot.getStatus()}`);
        tc.reportCondition('it went through the lock, without an error', there && crossed(BUTTON_SIDE, LOCK_SIDE));
        bot.stop();

        const exit = (from, to) => tc.stateManager.getStaticData().regions.get(from).exits.find((e) => e.connected_region === to).name;
        const inRoom = (region) => until(`the player is in ${region}`, () => gs.getCurrentRegion() === region && getPanelInstance().currentRegionId === region, 20000);
        loopStateSingleton.dispatcher.publish('user:regionMove', { sourceRegion: gs.getCurrentRegion(), targetRegion: BUTTON_SIDE, exitName: null, fromReset: true, updatePath: false }, { initialTarget: 'bottom' });
        if (!await inRoom(BUTTON_SIDE)) return;
        for (const [from, to] of [[BUTTON_SIDE, LOCK_SIDE], [LOCK_SIDE, BUTTON_SIDE]]) {
            tc.assertEqual(`a click sends the bot from ${from} to ${to}`, true, bot.sendByClick({ kind: 'exit', name: exit(from, to), regionName: from }).ok);
            if (!await inRoom(to)) return;
        }
        bot.stop();

        if (!await loopMode(true) || !await until('the costs are there', () => loops('getCostDataManager')?.isLoaded?.() === true, 30000)) return;
        await discoveryOff();
        const { startRegion: start, exitsOf, eventBefore } = runner._view(), ls = loops('getLoopState');
        // a loop begins in the start region: what still closes the way from there is opened
        for (let e = eventBefore({ regionName: BUTTON_SIDE }); e; e = eventBefore({ regionName: BUTTON_SIDE })) {
            tc.log(`given: ${e.name}`);
            await tc.stateManager.checkLocation(e.name, true, true);
            await tc.stateManager.pingWorker('given', 5000);
        }
        // the way in goes over the lock's line too, from the other side
        const hops = [...findRoute(start, BUTTON_SIDE, exitsOf), { from: BUTTON_SIDE, to: LOCK_SIDE, exit: exit(BUTTON_SIDE, LOCK_SIDE) }];
        ls.clearQueue();
        await until('the loop is at its start', () => gs.getCurrentRegion() === start, 20000);
        gs.setSubstrateMaxManaBonus('tests', POOL);
        gs.currentMana = POOL;
        gs.setPath(buildLoopPath(hops));
        for (const { name, instance } of resolveQueueBlocks(ls.getActionQueue(), ls.levels()).visits) ls.setBlockMode(name, instance, 'bot');
        through.length = 0;
        ls.startProcessing();
        await until('Loop mode: a Bot block takes the player through the lock', () => crossed(BUTTON_SIDE, LOCK_SIDE), 180000);
        tc.log(`Loop mode: ${through.join(' > ')}`);
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', watch, 'tests');
    }
}

/** `play`: 'fromTheStart', 'restarts', 'buttonLock', or null: the way to an obstacle. */
async function breaksTheObstacle(tc, viewName, inLoops = true, play = null) {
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
        bot.setInstant(!inLoops && !play); // the rows from the start and with a Restart play at normal speed: answers also come between two steps there, and the start is seen. No effect in Loop mode
        if (inLoops) bot.reset(); // a run that an earlier row left; the new loop puts the player at the start
        bot.setTargetSource('sphere');
        const runner = bot.getLoopRunner();
        if (!await until('the bot has its queue', () => { bot._ensureQueueBuilt(); return bot._queue.length > 0; }, 10000)) return tc.getOverallResult();

        if (play === 'restarts') {
            await restarts(tc, { bot, gs, rules, until, isChecked, viewName });
            return tc.getOverallResult();
        }
        if (play === 'buttonLock') {
            await throughTheButtonLock(tc, { bot, gs, runner, until, loopMode, loops, discoveryOff: () => ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false) });
            return tc.getOverallResult();
        }
        if (play === 'fromTheStart') {
            const all = bot._queue.map((q) => q.locationName), count = () => all.filter(isChecked).length, through = [];
            tc.reportCondition('nothing is given', count() === 0);
            let atRestart = null; // how many were checked when the bot first had to restart
            await bot.play();
            const there = await tc.pollForCondition(() => {
                if (bot.getStatus() !== was.said) tc.log(was.said = bot.getStatus());
                if (through.at(-1) !== gs.getCurrentRegion()) through.push(gs.getCurrentRegion());
                if (atRestart === null && bot.getRouteStats().restarts > 0) atRestart = count();
                return (atRestart !== null && count() > atRestart) || was.said.startsWith('error');
            }, 'the bot walks to the first locations, and on after its first Restart', 120000, 20);
            const back = through.indexOf('level_3__r8c6'); // it arrives there on an exit cell, a rock before it
            tc.reportCondition('from the exit cell it struck its way into the next part of the level', back >= 0 && through[back + 1] === 'level_3__r0c4');
            tc.log(`${atRestart} locations before the Restart; ${count()} now`);
            tc.reportCondition('it reached locations before it had to restart, and another one after', !!there && atRestart > 0 && count() > atRestart);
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
    description: 'The committed Seedling playthrough with Loop mode off: the bot walks to the first locations, and on its way strikes a rock from the exit cell it arrived on. The way on from there needs a Restart, which it takes: the row ends with the next location.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'fromTheStart'),
    enabled: false,
});
registerTest({
    id: 'bot-loop-breaks-obstacle-seedling',
    name: 'Playback Bot, Loop mode: breaks the obstacle in its way (Seedling)',
    category: 'Seedling JS solver',
    ...row('seedling', true),
});
const restartRow = (view) => ({
    description: 'Loop mode off: a Restart by hand and one the bot takes itself, with "Skip the menu" on and off. The player goes by the menu to the start, '
        + 'the bot walks on from there, and what was opened stays open.' + (view === 'seedling' ? '' : ' Before that the bot\'s Reset inside a level, and Play from there.'),
    testFunction: (tc) => breaksTheObstacle(tc, view, false, 'restarts'),
    enabled: false,
});
registerTest({
    id: 'bot-restarts-maze',
    name: 'Playback Bot: Reset, and Restart to the start of the world (maze)',
    category: 'Playback Bot',
    ...restartRow('maze'),
});
registerTest({
    id: 'bot-restarts-maze-nes',
    name: 'Playback Bot: Reset, and Restart to the start of the world (maze, NES view)',
    category: 'Playback Bot',
    ...restartRow('mazeNes'),
});
registerTest({
    id: 'bot-restarts-seedling',
    name: 'Playback Bot: Restart to the start of the world (Seedling)',
    category: 'Seedling JS solver',
    ...restartRow('seedling'),
});
registerTest({
    id: 'bot-button-lock-maze',
    name: 'Playback Bot and Loops: through a lock that a button opens (maze, Level 20)',
    category: 'Playback Bot in Loop mode',
    description: 'The committed Seedling playthrough maze. Loop mode off: the bot walks from the start into Level 20, presses the button and goes on through the lock; '
        + 'then a click sends it through the lock and back. Loop mode on: a Bot block of the queue walks through it.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'buttonLock'),
    enabled: false,
});
