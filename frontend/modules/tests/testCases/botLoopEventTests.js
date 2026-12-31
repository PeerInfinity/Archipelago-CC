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
 *   bot-restarts-maze, -maze-nes, bot-restarts-seedling — the Menu panel's Restart by hand and the bot's own, "Skip the menu" on and off.
 *   bot-button-lock-maze — Level 20, whose way on is a lock that a button opens (⚖ the maintainer 2026-12-26, cdfe0790): the bot from the start
 *   of the world with Loop mode off, a walk sent by a click, and a Bot block of the Loops queue.
 *   bot-whole-walk-maze — a location in another part of the level the bot comes into (⚖ the maintainer 2026-12-26, 5d29f88c): one walk all the
 *   way there, over the lines between the parts. Level 67 on Play, Level 80 by a click with Instant.
 *   loops-bot-towards-check-maze — Level 67's chest by a Bot block of the Loops queue: the walk into its part is towards the check (⚖ the
 *   maintainer 2026-12-27, fa4d7fad; no moves inside a level since 2026-12-30, 8c2c707a).
 *   bot-route-limit-press — a click in Level 40 with 18 items held and no obstacle opened (⚖ the maintainer 2026-12-26, 0c3a66a1): planning the
 *   way took minutes, in which the page stood still.
 *   bot-hole-exit-maze — Level 83's pit lands on the middle of Level 84's nine pits, and the player falls on to Level 85 at once, without a step
 *   (⚖ the maintainer 2026-12-30, 7118a745, 4db32134): on the bot's way, and by Trim Path back to Level 84.
 *
 *   bot-refused-exit-maze — Level 89 with one Progressive Swim (⚖ the maintainer 2026-12-29, 5a2fafdc), and the rules of the two ways back up its
 *   waterfall loosened ON PURPOSE to one Swim: the room asks for two. So the bot wants a way that is not there. It restarts, once, and walks round.
 *
 *   bot-event-restart-maze — two staircases of the loaded copy swapped (⚖ the maintainer 2026-12-29, 66902cd4): from a room
 *   without a way there the bot restarts, opens Level 20's lock and goes on to Level 17. The committed world is loaded again at the end.
 *
 *   bot-back-and-forth-maze — the room lets the player out by another door than the one the bot sent them to (⚖ the maintainer 2026-12-29,
 *   3a7db6e3). No room of the maze does that, so the row has the panel's own controller walk to the wrong door ON PURPOSE. Twice, one Restart, and round.
 *   bot-sent-on-maze-nes — the NES view with Instant on (same ruling): one click takes the player to a chest two rooms away, and the Manual walk-to
 *   to a cell of the next room.
 *   bot-discovery-restart-maze — the target source Discovery in a room without a way out (same ruling): one Restart, and on from the start.
 *   bot-carry-on-maze — the same source in Level 12 with one of the two things its last lock needs (⚖ the maintainer 2026-12-30, d88f2199): the
 *   lock is put aside, and the bot goes on to a location.
 *
 * Each row loads its own world, sets the view, the discovery mode, the mana and the bot (its Instant box too) itself, and puts back what it changed.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { LOCK_FIRST, NO_WAY_OUT, POCKET, swapDoors } from '../../mazeRoom/swapDoors.testkit.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { setSkipMenuEnabled } from '../../menuPanel/index.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { BUILD_SPAWN } from '../../seedlingDemo/seedlingBootSpawn.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { buildLoopPath, findRoute } from '../../playbackBot/loopDriver.js';
import { gameStatePlaceNames } from '../../procgenCore/eventRoute.js';
import { buildContext } from '../../tutorials/tutorialContext.js';

const RATE = 20; // steps a second in ordinary play, whatever an earlier row left
const QUICK = 200; // where the row is not about the walk's speed
const POOL = 1e6; // no loop here runs out of it
const RUNTIME_KEY = 'moduleSettings.flashPanel.runtime';
const maze = (view) => ({
    preset: './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', panelId: 'mazeRoomPanel', setting: [MAZE_VIEW_SETTING, view],
    before: () => null,
    up: (region) => getPanelInstance()?.currentRegionId === region && !!getPanelInstance().state && !!getPanelInstance()._nesView === (view === 'nes'),
});
const WALK_TO_REVEAL = { enableDiscoveryMode: true, regionDiscoveryTrigger: 'onEnter', autoDiscoverLocations: true, autoDiscoverExits: true };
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
/** The start of a new Seedling game, as `flashSpot` says it: the game counts the middle of the player's tile. */
const flashStart = `${BUILD_SPAWN.level} ${BUILD_SPAWN.x + 8},${BUILD_SPAWN.y + 8}`;
/** Where the Seedling game has the player; '' before its first room (level -1). */
const flashSpot = () => { try { const s = JSON.parse(getActivePanelInstance().adapter._getFlash().botStatus()); return s.level < 0 ? '' : `${s.level} ${Math.round(s.x)},${Math.round(s.y)}`; } catch { return ''; } };

/**
 * The bot and the way back to the start (⚖ the maintainer 2026-12-26, 0fb7430f and 7ee268d2): the Menu panel's Restart by hand and
 * the bot's own, with "Skip the menu" on and off.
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
    // Where the player comes into the start room, taken in the turn that puts them there, so no slow page can miss it: the maze panel's
    // place, or the arrival the Seedling panel sends to its game.
    const arrivals = [], through = [];
    const onRegion = (d) => {
        if (d?.resync === true) return; // no move: an embedded page got ready and is told where the player is
        if (d?.newRegion && through.at(-1) !== d.newRegion) through.push(d.newRegion);
        if (inMaze && d?.newRegion === start) queueMicrotask(() => arrivals.push(mazePlaces()[0]));
    };
    const adapter = inMaze ? null : getActivePanelInstance().adapter, { teleport } = adapter ?? {};
    if (adapter) adapter.teleport = function sent(at) { arrivals.push(JSON.stringify(at)); return teleport.call(this, at); };
    tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
    try {
        await setSkipMenuEnabled(true);
        // an obstacle the game remembers, and what is checked, stay through every Restart below
        const opened = [...gameStatePlaceNames(rules.regions['1'])][0];
        await tc.stateManager.checkLocation(opened, true, true);
        await tc.stateManager.pingWorker('opened', 5000);
        const kept = [...tc.stateManager.getLatestStateSnapshot().checkedLocations];
        // the first room without a way to the bot's next location, but with one from the start
        bot._syncCurrentRegion(); bot._ensureQueueBuilt(); bot._seedCheckedFromSnapshot();
        const wayFromStart = (q) => { const { route } = bot._planRoute(start, q.regionName); return route && !route.steps[1]?.restart ? route.steps.map((s) => s.region) : null; };
        const nextGoal = () => bot._queue.find((q) => !isChecked(q.locationName) && wayFromStart(q));
        const noWayFrom = (goal) => Object.keys(sidecars).find((r) => goal && r !== start && bot._planRoute(r, goal.regionName).route?.steps[1]?.restart === true);
        const stuck = noWayFrom(nextGoal());
        tc.log(`next ${nextGoal()?.locationName}; no way to it from ${stuck}`);
        if (!stuck) return tc.reportCondition('⛓ premise: a room the bot can only leave by a Restart', false);
        const into = async () => { move(stuck); return until(`in ${stuck}`, () => gs.getCurrentRegion() === stuck && (inMaze ? getPanelInstance().currentRegionId === stuck : flashSpot() !== home), 20000); };

        // Stop while the bot waits for the state: the answer comes late, and the bot stays stopped
        let answer = null;
        bot._flushSnapshot = () => new Promise((done) => { answer = done; });
        try { void bot.play(); } finally { delete bot._flushSnapshot; }
        bot.stop();
        if (!await into()) return;
        through.length = 0;
        answer();
        await new Promise((done) => { setTimeout(done, 700); });
        tc.assertEqual('Stop while the bot waits for the state: it takes no Restart after it', `${stuck}; `, `${gs.getCurrentRegion()}; ${through.join(' > ')}`);

        let byHand = null;
        for (const instant of { maze: [false, true], mazeNes: [true], seedling: [false] }[viewName]) {
            for (const skip of [true, false]) {
                bot.setInstant(instant);
                await setSkipMenuEnabled(skip);
                const named = `"Skip the menu" ${skip ? 'on' : 'off'}${instant ? ', Instant' : ''}`;
                if (!await into()) return;
                arrivals.length = 0;
                menu('restart');
                if (skip) {
                    await until(`${named}, Restart by hand: at the start`, () => gs.getCurrentRegion() === start && everyoneAt(home), 20000);
                    byHand = arrivals.at(-1); // the player was seen to stand at the start after this one
                } else tc.assertEqual(`${named}, Restart by hand: on the menu`, 'Menu', gs.getCurrentRegion());
                if (!await into()) return;
                bot.reset(); // a clean slate. In the maze the panel's player goes to the part's entrance, the NES console does not: the bot's next act is the Restart, a fresh entry
                bot._syncCurrentRegion(); bot._ensureQueueBuilt(); bot._seedCheckedFromSnapshot();
                const goal = nextGoal(), way = (wayFromStart(goal ?? {}) ?? []).slice(0, inMaze ? undefined : 2); // the game itself walks for minutes: there the first room after the start
                through.length = arrivals.length = 0;
                if (!await until(`${named}: a next location, ${goal?.locationName}`, () => !!goal && bot._planRoute(stuck, goal.regionName).route?.steps[1]?.restart === true, 1000)) return;
                await bot.play();
                await until(`${named}, the bot's own Restart: it walks on to ${way.at(-1)}`, () => through.length > way.length, 60000);
                bot.stop();
                tc.log(`${named}: ${through.join(' > ')}; came in at ${arrivals[0]}; ${bot.getStatus()}`);
                const want = ['Menu', ...way];
                tc.assertEqual(`${named}: by the menu into the start room once, and then the bot's way only`, want.join(' > '), through.slice(0, want.length).join(' > '));
                tc.assertEqual(`${named}: the walk began at the start`, inMaze ? home : byHand, arrivals[0]);
            }
        }
        tc.reportCondition('what was opened and checked before is so still', kept.length > 0 && kept.every(isChecked));
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
        if (adapter) delete adapter.teleport;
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
        // The queue has no step inside a level: in by the one side and out by the other, both ways.
        const outOf = (part) => tc.stateManager.getStaticData().regions.get(part).exits.find((e) => ls.blockNameOf(e.connected_region) !== ls.blockNameOf(part)).connected_region;
        const [beside, before] = [BUTTON_SIDE, LOCK_SIDE].map(outOf);
        const hops = [...findRoute(start, before, exitsOf), ...[[before, LOCK_SIDE], [BUTTON_SIDE, beside], [beside, BUTTON_SIDE], [LOCK_SIDE, before]].map(([from, to]) => ({ from, to, exit: exit(from, to) }))];
        ls.clearQueue();
        await until('the loop is at its start', () => gs.getCurrentRegion() === start, 20000);
        gs.setSubstrateMaxManaBonus('tests', POOL);
        gs.currentMana = POOL;
        gs.setPath(buildLoopPath(hops));
        for (const { name, instance } of ls.queueBlocks().visits) ls.setBlockMode(name, instance, 'bot');
        through.length = 0;
        ls.startProcessing();
        await until('Loop mode: the queue has ended', () => ls.getProcessingState() !== 'running', 180000);
        tc.assertEqual('Loop mode: the queue is through', 'completed', ls.getProcessingState());
        tc.reportCondition('Loop mode: a Bot block takes the player through the lock, from either side', crossed(LOCK_SIDE, BUTTON_SIDE) && crossed(BUTTON_SIDE, LOCK_SIDE));
        tc.log(`Loop mode: ${through.join(' > ')}`);
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', watch, 'tests');
    }
}

/** [the location, the room before its level, by a click]. Level 67's chest is lost to a bot that walks part by part. */
const WHOLE_WALKS = [['Level 067 - Boss Key 4', 'level_59', false], ['Level 080 - Chest', 'level_79__r0c4', true]];

/** In through the door, then one walk to the location in another part: no exit inside the level is a target of its own. */
async function walksWhole(tc, { bot, gs, until, isChecked }) {
    const regions = tc.stateManager.getStaticData().regions, level = (region) => region.split('__')[0];
    const names = bot._queue.map((q) => q.locationName), told = [];
    const onRegion = (d) => { if (d?.newRegion && d.resync !== true) told.push(d.newRegion); };
    const onCheck = (d) => { if (d?.locationName) told.push(d.locationName); };
    tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
    tc.eventBus.subscribe('user:locationCheck', onCheck, 'tests');
    try {
        for (const [name, before, click] of WHOLE_WALKS) {
            const home = bot._queue.find((q) => q.locationName === name).regionName;
            // what the log has checked by then; for a click everything else
            for (const other of click ? names : names.slice(0, names.indexOf(name))) if (other !== name && !isChecked(other)) await tc.stateManager.checkLocation(other, true, true);
            await tc.stateManager.pingWorker('given', 5000);
            tc.reportCondition(`${name} is not checked yet`, !isChecked(name));
            loopStateSingleton.dispatcher.publish('user:regionMove', { sourceRegion: gs.getCurrentRegion(), targetRegion: before, exitName: null, fromReset: true, updatePath: false }, { initialTarget: 'bottom' });
            if (!await until(`the player is in ${before}`, () => gs.getCurrentRegion() === before && getPanelInstance().currentRegionId === before, 20000)) return;
            told.length = 0;
            bot.setInstant(click);
            const logged = bot.getLog().length;
            if (click) tc.assertEqual(`a click sends the bot to ${name}`, true, bot.sendByClick({ kind: 'location', name, regionName: home }).ok);
            else await bot.play();
            const there = await until(`${name} is checked${click ? ', by a click with Instant' : `, at ${RATE} steps a second`}`, () => isChecked(name) || /^error/.test(bot.getStatus()), 60000);
            bot.stop();
            const said = bot.getLog().slice(logged);
            const lines = said.slice(0, said.findLastIndex((l) => l.includes(`walking to "${name}"`)) + 1); // after it the bot goes on to its next location
            tc.log(`${told.join(' > ')} | ${lines.join(' | ')}`);
            tc.reportCondition('it is, without an error', there && isChecked(name));
            const inside = told.filter((r) => regions.has(r) && level(r) === level(home));
            tc.reportCondition('it came into another part of the level and crossed into the location\'s', inside.length > 1 && inside[0] !== home && inside.at(-1) === home);
            const exits = inside.flatMap((r) => regions.get(r).exits).filter((e) => level(e.connected_region) === level(home)).map((e) => e.name);
            tc.assertEqual('it was sent to no exit inside the level', '', lines.filter((l) => exits.some((e) => l.includes(`"${e}"`))).join(' | '));
            tc.reportCondition('it said that it walks to the location', lines.some((l) => l.includes(`walking to "${name}"`)));
        }
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
        tc.eventBus.unsubscribe('user:locationCheck', onCheck, 'tests');
    }
}

/** The queue from the start of the world to Level 67's chest, every block on Bot. A move to the nearest cell of the chest's part loses the chest. */
async function queueGetsTheChest(tc, { bot, gs, runner, until, isChecked, loops, rules }) {
    const [[name]] = WHOLE_WALKS, home = bot._queue.find((q) => q.locationName === name).regionName;
    const others = [...new Set([...bot._queue.map((q) => q.locationName), ...gameStatePlaceNames(rules.regions['1'])])].filter((n) => n !== name && !isChecked(n));
    await Promise.allSettled(others.map((n) => tc.stateManager.checkLocation(n, true, true))); // refused: a place that was checked with another one, tied to it
    await tc.stateManager.pingWorker('given', 5000);
    tc.assertEqual('everything else is checked', '', others.filter((n) => !isChecked(n)).join(', '));
    tc.reportCondition(`${name} is not checked yet`, !isChecked(name));
    const ls = loops('getLoopState'), { startRegion: start, exitsOf } = runner._view(), told = [];
    const onRegion = (d) => { if (d?.newRegion && d.resync !== true) told.push(d.newRegion); };
    ls.clearQueue();
    if (!await until('the loop is at its start', () => gs.getCurrentRegion() === start && getPanelInstance().currentRegionId === start, 20000)) return;
    gs.setSubstrateMaxManaBonus('tests', POOL);
    gs.currentMana = POOL;
    const hops = findRoute(start, home, exitsOf);
    gs.setPath(buildLoopPath(hops));
    gs.addLocationCheck(name, home);
    tc.reportCondition(`the queue has no move inside a level (${gs.getPath().length - 1} moves, the way has ${hops.length})`, !gs.getPath().some((e) => ls.isInnerMove(e)));
    for (const { name: block, instance } of ls.queueBlocks().visits) ls.setBlockMode(block, instance, 'bot');
    const quick = setInterval(() => getPanelInstance()?._visualizer?.setRate(QUICK), 50); // each room's walk begins at the ordinary speed
    tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
    try {
        ls.startProcessing();
        await until('the queue has ended', () => ls.getProcessingState() !== 'running', 60000);
        tc.log(`${told.join(' > ')} | ${ls.getProcessingState()}`);
        const levels = (regions) => regions.map((r) => ls.blockNameOf(r)).filter((name, i, all) => name !== all[i - 1]).join(' > '); // inside a level the maze finds its own way
        tc.assertEqual('it went by its moves, from level to level', levels(hops.map((h) => h.to)), levels(told));
        tc.assertEqual('the queue is through', 'completed', ls.getProcessingState()); // idle where the walk to the check failed
        await until(`${name} is checked`, () => isChecked(name), 5000); // the queue doesn't wait for the state manager's answer to its last check
    } finally {
        clearInterval(quick);
        tc.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
        ls.stopProcessing();
    }
}

/** The player comes into `into` by the first door from another level, or from `by`, with the checks of `given` made. */
async function comesInto(tc, { gs, until, isChecked }, into, given, by = null) {
    const regions = tc.stateManager.getStaticData().regions, level = (region) => region.split('__')[0];
    for (const name of given) if (!isChecked(name)) await tc.stateManager.checkLocation(name, true, true);
    await tc.stateManager.pingWorker('given', 5000);
    const [before, door] = [...regions.entries()].filter(([r]) => (by ? r === by : r !== 'Menu' && level(r) !== level(into)))
        .flatMap(([r, d]) => d.exits.filter((e) => e.connected_region === into).map((e) => [r, e]))[0];
    loopStateSingleton.dispatcher.publish('user:regionMove', { sourceRegion: before, targetRegion: into, exitName: door.name, fromReset: true, updatePath: false }, { initialTarget: 'bottom' });
    return until(`the player is in ${into}`, () => gs.getCurrentRegion() === into && getPanelInstance().currentRegionId === into, 20000);
}

/**
 * Level 40: a click to a location behind an obstacle, with what the log has checked before the level. The row ends in the location's part:
 * the player was put into the level, and from the start of the world there is no way there yet, so the state manager refuses the check itself.
 */
async function pressIsPlanned(tc, app) {
    const { bot, until } = app, into = 'level_40__r35c20', name = 'Level 040 - Boss Key 2';
    const home = bot._queue.find((q) => q.locationName === name).regionName;
    const names = bot._queue.map((q) => q.locationName), inLevel = bot._queue.findIndex((q) => q.regionName.startsWith('level_40__'));
    const held = names.slice(0, inLevel);
    tc.log(`${held.length} locations checked before the level`);
    if (!await comesInto(tc, app, into, held)) return;
    const places = gameStatePlaceNames(app.rules.regions['1']), opened = () => tc.stateManager.getLatestStateSnapshot().checkedLocations.filter((n) => places.has(n));
    tc.assertEqual('⛓ premise: no obstacle is open', '', opened().join(', '));
    const told = [];
    const onMove = (d) => { if (d?.newRegion && d.resync !== true) told.push(d.newRegion); };
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    try {
        bot.setInstant(true);
        tc.assertEqual('the click is taken', true, bot.sendByClick({ kind: 'location', name, regionName: home }).ok);
        await until(`the bot gets to ${home}, where the location is`, () => told.at(-1) === home, 60000);
        tc.log(`${told.join(' > ')} | ${bot.getStatus()}`);
        tc.reportCondition('it walked: no Restart, and an obstacle is open now', !told.includes('Menu') && bot.getRouteStats().restarts === 0 && opened().length > 0);
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests');
    }
}

/** Level 83's pit: the bot falls through Level 84 by the pit it lands on, and Trim Path back to there falls again. */
async function throughTheHole(tc, app) {
    const { bot, gs, until, isChecked } = app, hole = 'level_84__r2c4', below = 'level_85', name = 'Level 071 - Chest';
    if (!await comesInto(tc, app, 'level_83', bot._queue.map((q) => q.locationName).filter((n) => n !== name))) return;
    tc.reportCondition('⛓ premise: the location is not checked yet', !isChecked(name));
    const told = [], landings = [], logged = bot.getLog().length;
    const onMove = (d) => { if (d?.newRegion) told.push(d.newRegion); };
    const onLoad = (d) => { if (d?.region_id === below) landings.push(d.arrivedFrom?.source_exit ?? null); };
    const byTheMiddle = `${hole} -> ${below} #2`, exits = () => gs.getPath().filter((e) => e.type === 'regionMove').map((e) => e.exitUsed);
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    tc.eventBus.subscribe('maze:loadRegion', onLoad, 'tests');
    try {
        await bot.play();
        const there = await until('the bot gets to the location below', () => isChecked(name) || /^(error|blocked)/.test(bot.getStatus()), 60000);
        tc.log(`${told.join(' > ')} | ${bot.getLog().slice(logged).join(' | ')}`);
        tc.reportCondition('the location is checked, without an error', there && isChecked(name));
        tc.assertEqual('it went through Level 84 once, and on to Level 85', `${hole} > ${below}`, told.slice(0, 2).join(' > '));
        tc.assertEqual('by the pit it landed on', byTheMiddle, landings.join(' '));
        tc.reportCondition('the path names that pit', exits().includes(byTheMiddle));
        bot.stop();
        gs.setCurrentRegion(hole, gs.wayInto(hole, 1)); // as Trim Path in the Regions panel
        gs.trimPath(hole, 1);
        await until('Trim Path back to Level 84 ends in Level 85', () => gs.getCurrentRegion() === below && getPanelInstance().currentRegionId === below, 10000);
        tc.assertEqual('the path was cut there, and the fall is its end', byTheMiddle, exits().at(-1));
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests');
        tc.eventBus.unsubscribe('maze:loadRegion', onLoad, 'tests');
    }
}

const FEATHER = 'Level 089 - Feather', PAST_THE_FALL = 'Level 090 - Chest', BY_THE_FEATHER = 'level_89__r6c10', ABOVE = ['level_89__r1c10', 'level_89__r1c15'];
/** The Feather is not the second Swim, as in a world with shuffled items: it changes places with the first Seal. → where that Swim is now. */
function featherIsNoSwim(rules) {
    const all = Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []);
    const feather = all.find((l) => l.name === FEATHER), other = all.find((l) => l.item?.name === 'Seal');
    [feather.item, other.item] = [other.item, feather.item];
    return other.name;
}

/** ⚠ LOOSENED ON PURPOSE, in the loaded copy only: with one Swim the rules let the player back up the waterfall, and the room does not. → what they were. */
function loosenTheWayUp(rules) {
    const ups = rules.regions['1'][BY_THE_FEATHER].exits.filter((e) => ABOVE.includes(e.connected_region)), were = ups.map((e) => JSON.stringify(e.access_rule));
    for (const e of ups) e.access_rule = { rule: 'Has', args: { item_name: 'Progressive Swim' } };
    return were;
}

/** Below Level 89's waterfall: the room has no way to the exit the bot wants, and it goes by one Restart of the Menu panel. */
async function roundByARestart(tc, { bot, gs, until, isChecked, swimAt, were }) {
    const twoSwims = JSON.stringify({ rule: 'Has', args: { item_name: 'Progressive Swim', count: 2 } });
    tc.assertEqual('⛓ premise: both ways back up asked for two Swims', [twoSwims, twoSwims].join(), were.join());
    const top = ABOVE[0], left = [FEATHER, PAST_THE_FALL, swimAt], regions = tc.stateManager.getStaticData().regions;
    const given = [...regions.values()].flatMap((r) => r.locations ?? []).filter((l) => !left.includes(l.name) && l.item?.name !== 'Goal').map((l) => l.name);
    if (!await comesInto(tc, { gs, until, isChecked }, top, given)) return;
    tc.assertEqual('⛓ premise: one Swim is held', 1, tc.stateManager.getLatestStateSnapshot().inventory['Progressive Swim']);
    bot._queue = [FEATHER, PAST_THE_FALL].map((name) => bot._queue.find((q) => q.locationName === name));
    const kept = [...tc.stateManager.getLatestStateSnapshot().checkedLocations], through = [], skipped = centralRegistry.getPublicFunction('menuPanel', 'isSkipMenuEnabled')();
    const onMove = (d) => { if (d?.newRegion && d.resync !== true) through.push(d.newRegion); };
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    try {
        await setSkipMenuEnabled(true);
        bot.setInstant(true);
        await bot.play();
        await until('the bot gets the Feather, and the chest beyond the waterfall', () => isChecked(PAST_THE_FALL) || /^(error|blocked)/.test(bot.getStatus()), 60000);
        tc.log(`${through.join(' > ')} | ${bot.getLog().join(' | ')}`);
        tc.reportCondition('both are checked', isChecked(FEATHER) && isChecked(PAST_THE_FALL));
        tc.assertEqual('by one Restart', '1; 1', `${bot.getRouteStats().restarts}; ${through.filter((r) => r === 'Menu').length}`);
        tc.reportCondition('it said so', bot.getLog().some((l) => l.includes(`restarting (no walk from ${BY_THE_FEATHER}) → `)));
        tc.reportCondition('what was checked before is so still', kept.every(isChecked));
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests');
        await setSkipMenuEnabled(skipped);
    }
}

/** With the staircases swapped, every item held and nothing opened, in a room without a way out: one Restart, Level 20's lock, and Level 17. */
async function opensThenRestarts(tc, { bot, gs, rules, until, isChecked }) {
    const all = Object.entries(rules.regions['1']).flatMap(([region, r]) => (r.locations ?? []).map((l) => ({ ...l, region })));
    const events = gameStatePlaceNames(rules.regions['1']), start = gs.getCurrentRegion();
    const lock = all.find((l) => /^L20 .*: lock@/.test(l.name) && l.credit_of === undefined), goal = all.find((l) => l.region === 'level_17' && !events.has(l.name));
    for (const l of all) if (l !== goal && !events.has(l.name) && l.item?.name !== 'Goal' && !isChecked(l.name)) await tc.stateManager.checkLocation(l.name, true, true);
    if (!await comesInto(tc, { gs, until, isChecked }, POCKET, [])) return;
    tc.assertEqual('⛓ premise: nothing is open, and the location is not checked', '', [goal.name, ...events].filter(isChecked).join(', '));
    // The search for one walk through the lock ends at its limit. One that finds it would do without the way tested here: then this is red.
    tc.assertEqual('⛓ premise: the planner alone finds no way there, by a Restart neither', `no path from ${POCKET} to ${goal.region}, nor from the restart target Menu`, bot._planRoute(POCKET, goal.region).why);
    bot._queue = [bot._queue.find((q) => q.locationName === goal.name)];
    const through = [], skipped = centralRegistry.getPublicFunction('menuPanel', 'isSkipMenuEnabled')();
    const onMove = (d) => { if (d?.newRegion && d.resync !== true) through.push(d.newRegion); };
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    try {
        await setSkipMenuEnabled(true);
        bot.setInstant(true);
        await bot.play();
        await until(`the bot gets to ${goal.name}`, () => isChecked(goal.name) || /^(error|blocked)/.test(bot.getStatus()), 60000);
        tc.log(`${through.join(' > ')} | ${bot.getLog().join(' | ')}`);
        tc.reportCondition('the lock is open, and the location is checked', isChecked(lock.name) && isChecked(goal.name));
        tc.assertEqual('by one Restart, before anything else', `1; Menu > ${start}`, `${bot.getRouteStats().restarts}; ${through.slice(0, 2).join(' > ')}`);
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests');
        await setSkipMenuEnabled(skipped);
    }
}

const [HALL, ASTRAY, ONWARD] = ['level_4', 'level_5__r1c5', 'level_3__r0c4'];

/** Everything but `goal` is given, what is an obstacle's too. */
const allBut = (goal) => (regions) => [...regions.values()].flatMap((r) => r.locations ?? []).filter((l) => l.name !== goal && l.item?.name !== 'Goal').map((l) => l.name);

/** From Level 5 over Level 4 to Level 3: sent on, the player comes back to Level 5 each time. */
async function endsBackAndForth(tc, app) {
    const { bot, gs, isChecked, until } = app, goal = 'Level 011 - Chest', regions = tc.stateManager.getStaticData().regions;
    const exit = (to) => regions.get(HALL).exits.find((e) => e.connected_region === to).name, right = exit(ONWARD), wrong = exit(ASTRAY);
    if (!await comesInto(tc, app, ASTRAY, allBut(goal)(regions))) return;
    tc.reportCondition(`⛓ premise: ${goal} is not checked`, !isChecked(goal));
    bot._queue = [bot._queue.find((q) => q.locationName === goal)];
    const controller = getPanelInstance().getPlaybackController(), { walkTo } = controller;
    const through = [], skipped = centralRegistry.getPublicFunction('menuPanel', 'isSkipMenuEnabled')();
    const onMove = (d) => { if (d?.newRegion && d.resync !== true) through.push(d.newRegion); };
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    try {
        await setSkipMenuEnabled(true);
        controller.walkTo = (t) => walkTo(t.kind === 'exit' && t.name === right ? { ...t, name: wrong } : t);
        bot.setInstant(true);
        await bot.play();
        await until(`the bot gets to ${goal}, or stops`, () => isChecked(goal) || through.length > 40 || /^(error|blocked)/.test(bot.getStatus()), 60000);
        bot.stop();
        tc.log(`${through.join(' > ')} | ${bot.getLog().join(' | ')}`);
        tc.reportCondition('the location is checked', isChecked(goal));
        tc.assertEqual('back in Level 5 twice, and then one Restart', '2; 1; 1', `${through.filter((r) => r === ASTRAY).length}; ${bot.getRouteStats().restarts}; ${through.filter((r) => r === 'Menu').length}`);
        tc.reportCondition('it said so', bot.getLog().some((l) => l.includes(`restarting (no walk from ${HALL}) → `)));
    } finally {
        controller.walkTo = walkTo;
        tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests');
        await setSkipMenuEnabled(skipped);
    }
}

/** By Discovery, nothing given, in a room without a way out: one Restart, and on to what is found from the start of the world. */
async function startsOverByDiscovery(tc, app) {
    const { bot, gs, until } = app, start = gs.getCurrentRegion();
    const checked = () => tc.stateManager.getLatestStateSnapshot().checkedLocations.length;
    if (!await comesInto(tc, app, NO_WAY_OUT, [])) return;
    tc.assertEqual('⛓ premise: nothing is checked', 0, checked());
    const through = [], skipped = centralRegistry.getPublicFunction('menuPanel', 'isSkipMenuEnabled')();
    const onMove = (d) => { if (d?.newRegion && d.resync !== true) through.push(d.newRegion); };
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    try {
        await setSkipMenuEnabled(true);
        bot.setTargetSource('discovery');
        bot.setInstant(true);
        await bot.play();
        await until('the bot checks a location, or stops', () => checked() > 0 || /^(error|blocked|finished)/.test(bot.getStatus()), 60000);
        bot.stop();
        tc.log(`${through.join(' > ')} | ${bot.getLog().join(' | ')}`);
        tc.reportCondition('a location is checked', checked() > 0);
        tc.assertEqual('by one Restart, before any other room', `1; Menu > ${start}`, `${bot.getRouteStats().restarts}; ${through.slice(0, 2).join(' > ')}`);
        tc.reportCondition('it said so', bot.getLog().some((l) => l.startsWith(`restarting (no walk from ${NO_WAY_OUT}) → `)));
        tc.reportCondition('no goal of the run was the end', bot.getDiscoveryGoals().every((g) => g.kind !== 'stop'));
    } finally {
        tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests');
        await setSkipMenuEnabled(skipped);
    }
}

/** The NES view, Instant on: sent once, and the player is there. */
async function sentOnce(tc, app) {
    const { bot, gs, rules, isChecked, until } = app, home = 'level_17', regions = tc.stateManager.getStaticData().regions;
    const goal = bot._queue.find((q) => q.regionName === home).locationName;
    const panel = getPanelInstance(), romIn = (region) => panel._nesView?.session?.place()?.region === region;
    const comes = async (into) => await comesInto(tc, app, into, allBut(goal)(regions)) && until(`the ROM has the player in ${into}`, () => romIn(into), 20000);
    bot.setInstant(true);
    if (!await comes('level_15__r1c9')) return;
    tc.reportCondition(`⛓ premise: ${goal} is not checked`, !isChecked(goal));
    tc.assertEqual('the click is taken', true, bot.sendByClick({ kind: 'location', name: goal, regionName: home }).ok);
    await until(`one click, from two rooms away: ${goal} is checked`, () => isChecked(goal), 20000);
    tc.reportCondition('in the NES view, by the ROM\'s own player', romIn(home) && gs.getCurrentRegion() === home);
    const next = 'level_16__r1c1';
    if (!await comes(next)) return;
    // the cell: of the room's own floor, no door and no chest on it, the farthest from where the doors from `next` land
    const room = (region) => rules.preset_sidecars['1'][region].playable_payload, { width, tiles, exits, items } = room(home);
    const landings = room(next).exits.filter((e) => e.targetRegion === home).map((e) => e.arrivalTile);
    const far = (c) => Math.min(...landings.map((l) => Math.abs(c.x - l.x) + Math.abs(c.y - l.y)));
    const [{ x, y }] = tiles.map((tile, i) => ({ tile, x: i % width, y: Math.floor(i / width) }))
        .filter((c) => c.tile === 0 && ![...exits, ...items].some((o) => o.x === c.x && o.y === c.y)).sort((a, b) => far(b) - far(a));
    tc.reportCondition(`⛓ premise: ${x},${y} is a walk away from where the player lands`, landings.length > 0 && far({ x, y }) > 1);
    const want = `${home} ${x},${y}`;
    tc.assertEqual('the Manual walk-to is taken', true, bot.walkToTile(home, x, y).ok);
    await until(`sent once to a cell of the next room: panel, walker and ROM have the player at ${want}`, () => mazePlaces().length === 3 && mazePlaces().every((at) => at === want), 20000);
    tc.log(`${mazePlaces().join(' | ')} | ${bot.getLog().join(' | ')}`);
}

/** By Discovery, with the Wand only, at Level 12's last door, which has a lock for it and one for a key: the bot can't open it, puts it aside and goes on. */
async function putsAsideAndGoesOn(tc, app) {
    const { bot, until } = app, into = 'level_12__r42c28', lock = 'L12 flag 7: magicallock@32,864 cleared';
    const checked = () => tc.stateManager.getLatestStateSnapshot().checkedLocations;
    const skipped = centralRegistry.getPublicFunction('menuPanel', 'isSkipMenuEnabled')();
    if (!await comesInto(tc, app, into, ['Level 043 - Wand', 'Level 012 - Chest'], 'level_12__r0c19')) return; // the door from another level is the lock's own cell
    const before = [...checked()], more = () => checked().filter((n) => !before.includes(n));
    try {
        await setSkipMenuEnabled(true);
        bot.setTargetSource('discovery');
        bot.setInstant(true);
        await bot.play();
        await until('the bot checks a location, or stops', () => more().length > 0 || /^(error|blocked|finished)/.test(bot.getStatus()), 60000);
        const aside = bot.getPutAside(), log = bot.getLog();
        bot.stop();
        tc.log(`${more().join(', ')} | ${log.join(' | ')}`);
        tc.assertEqual('the lock was put aside first, once', `${into}: ${lock}`, aside.map((e) => `${e.region}: ${e.name}`)[0]);
        tc.assertEqual('the log says so, and why', 1, log.filter((l) => l.startsWith(`put aside: ${into}: the bot cannot walk to location "${lock}" — `)).length);
        tc.reportCondition('and then a location is checked', more().length > 0 && !more().includes(lock));
        tc.assertEqual('without an error', '', log.filter((l) => l.startsWith('error')).join(' | '));
        tc.assertEqual('Stop forgets what was put aside', 0, bot.getPutAside().length);
    } finally { await setSkipMenuEnabled(skipped); }
}

/** `play`: 'fromTheStart', 'restarts', 'buttonLock', 'wholeWalk', 'loopsCheck', 'press', 'hole', 'refusedExit', 'eventRestart', 'backAndForth', 'sentOnce', 'discovery', 'carryOn', or null: the way to an obstacle. */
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
    const load = async (world) => {
        // Loops ends its rules cycle late: until its last step, `resetForNewRules`, its auto-exit can still turn Loop mode off.
        let settled = false;
        const onReset = (d) => { if (d?.paused === true) settled = true; };
        tc.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
        try {
            const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
            tc.eventBus.publish('files:jsonLoaded', { jsonData: world, selectedPlayerId: '1', sourceName: V.preset });
            await loaded;
            return await until('Loops is through with the new rules', () => settled && loops('getCostDataManager')?.isLoaded?.() === false, 15000);
        } finally {
            tc.eventBus.unsubscribe('loopState:loopReset', onReset, 'tests');
        }
    };
    let bot = null, was = null, committed = null; // `committed`: the world to put back after a row that changed its copy
    try {
        if (viewName !== 'seedling') await ctx.setSetting(...V.setting);
        if (viewName === 'seedling') await ctx.setSetting('moduleSettings.flashPanel.seedlingSolverWalk', true);
        if (!await loopMode(false)) return tc.getOverallResult();
        const byDiscovery = play === 'discovery' || play === 'carryOn';
        if (byDiscovery) for (const [key, value] of Object.entries(WALK_TO_REVEAL)) await ctx.setSetting(`moduleSettings.discovery.${key}`, value); // before the load
        const rules = await (await fetch(V.preset, { cache: 'no-store' })).json();
        if (play === 'refusedExit' || play === 'eventRestart') committed = structuredClone(rules);
        const swimAt = play === 'refusedExit' ? featherIsNoSwim(rules) : null, were = play === 'refusedExit' ? loosenTheWayUp(rules) : null;
        if (play === 'eventRestart') swapDoors(rules, ...LOCK_FIRST); // throws where the committed staircases are not as expected
        if (!await load(rules)) return tc.getOverallResult();
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        // Seedling: the runtime AFTER the world, so that a new game comes up on it. (A world loaded into a game that is already up has a row of
        // its own, `seedling-js-runtime-start-in-front`.) `stale` right before the setting: the world may put up a game too.
        const stale = V.before();
        if (viewName === 'seedling') {
            if (await ctx.getSetting(RUNTIME_KEY, 'auto') === 'js') await ctx.setSetting(RUNTIME_KEY, 'auto'); // on it already: setting it would do nothing
            await ctx.setSetting(...V.setting);
        }
        tc.eventBus.publish('ui:activatePanel', { panelId: V.panelId });
        if (!await until('the view is up', () => V.up(gs.getCurrentRegion(), stale), 60000)) return tc.getOverallResult();
        if (viewName === 'seedling' && !await until('the game came up with the player at its start', () => flashSpot() === flashStart, 20000)) return tc.getOverallResult();
        if (inLoops && (!await loopMode(true) || !await until('the costs are there', () => loops('getCostDataManager')?.isLoaded?.() === true, 30000))) return tc.getOverallResult();
        if (!byDiscovery) await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on

        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = await tc.pollForValue(() => getActivePanel()?.getBot?.() ?? null, 'the Playback Bot', 5000, 50);
        if (!bot) { tc.reportCondition('the Playback Bot is there', false); return tc.getOverallResult(); }
        was = { source: bot.getTargetSource(), strategy: bot.getManaStrategy(), instant: bot.isInstant(), rate: bot._rate };
        bot.setInstant(!inLoops && !play && viewName === 'maze'); // the others walk step by step (`restarts` has a part of each): answers also come between two steps there. No effect in Loop mode
        if (!inLoops) bot.setRate(RATE);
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
        if (play === 'wholeWalk') {
            await walksWhole(tc, { bot, gs, until, isChecked });
            return tc.getOverallResult();
        }
        if (play === 'loopsCheck') {
            await queueGetsTheChest(tc, { bot, gs, runner, until, isChecked, loops, rules });
            return tc.getOverallResult();
        }
        if (play === 'press' || play === 'hole') {
            await (play === 'press' ? pressIsPlanned : throughTheHole)(tc, { bot, gs, rules, until, isChecked });
            return tc.getOverallResult();
        }
        if (play === 'refusedExit') {
            await roundByARestart(tc, { bot, gs, until, isChecked, swimAt, were });
            return tc.getOverallResult();
        }
        if (play === 'eventRestart') {
            await opensThenRestarts(tc, { bot, gs, rules, until, isChecked });
            return tc.getOverallResult();
        }
        if (play === 'backAndForth' || play === 'sentOnce') {
            await (play === 'sentOnce' ? sentOnce : endsBackAndForth)(tc, { bot, gs, rules, until, isChecked });
            return tc.getOverallResult();
        }
        if (byDiscovery) {
            await (play === 'carryOn' ? putsAsideAndGoesOn : startsOverByDiscovery)(tc, { bot, gs, rules, until, isChecked });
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
        const plan = async () => {
            for (;;) {
                const next = runner.nextPlan({ eventBefore: undefined, openingEvent: undefined });
                if (!next.wait) return next.plan;
                await next.wait;
            }
        };
        let given = 0;
        for (let p = await plan(); p.kind === 'check'; p = await plan(), given += 1) {
            await tc.stateManager.checkLocation(p.location, true, true);
            await tc.stateManager.pingWorker('given', 5000);
        }
        const blocked = runner._view().target;
        const closed = await plan();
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
        if (was) { bot.setTargetSource(was.source); bot.setManaStrategy(was.strategy); bot.setInstant(was.instant); bot.setRate(was.rate); }
        loops('getLoopState')?.clearQueue();
        gs.setSubstrateMaxManaBonus('tests', 0);
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
        if (committed && !await load(committed)) throw new Error('the committed world is not back'); // the row's result is made already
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
        + 'the bot walks on from there, and what was opened stays open.',
    testFunction: (tc) => breaksTheObstacle(tc, view, false, 'restarts'),
    enabled: false,
});
registerTest({
    id: 'bot-restarts-maze',
    name: 'Playback Bot: Restart to the start of the world (maze)',
    category: 'Playback Bot',
    ...restartRow('maze'),
});
registerTest({
    id: 'bot-restarts-maze-nes',
    name: 'Playback Bot: Restart to the start of the world (maze, NES view)',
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
registerTest({
    id: 'bot-whole-walk-maze',
    name: 'Playback Bot: one walk to a location in another part of the level (maze, Levels 67 and 80)',
    category: 'Playback Bot in Loop mode',
    description: 'The committed Seedling playthrough maze, Loop mode off. The bot comes into Level 67 and walks to its chest in one walk, at 20 steps a second: '
        + 'part by part it would lose the block it needs. Then a click sends it, with Instant, to the chest of Level 80, over the lines between its parts.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'wholeWalk'),
    enabled: false,
});
registerTest({
    id: 'loops-bot-towards-check-maze',
    name: 'Loops queue on Bot: the walk into another part of the level leads towards the check there (maze, Level 67)',
    category: 'Playback Bot in Loop mode',
    description: 'The committed Seedling playthrough maze in Loop mode, everything but one chest given. A queue from the start of the world to the chest of Level 67, '
        + 'every block on Bot, gets it: the shortest way into its part of the level would lose the block it needs.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', true, 'loopsCheck'),
    enabled: false,
});
registerTest({
    id: 'bot-route-limit-press',
    name: 'Playback Bot: a click far into the world is planned without a stop of the page (maze, Level 40)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze, Loop mode off, with every item found before Level 40 and no obstacle opened. A click sends the bot to a '
        + 'location behind an obstacle of the level: it plans the way, opens the obstacle and walks to the part of the level where the location is. Planning it used to take minutes.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'press'),
    enabled: false,
});
registerTest({
    id: 'bot-hole-exit-maze',
    name: 'Playback Bot: a pit that lands on a pit is fallen through at once (maze, Level 84)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze, Loop mode off. Level 83\'s pit lands on one of the nine pits of Level 84. The player '
        + 'falls on to Level 85 without a step, by that pit; the bot goes on to a location below. Trim Path back to Level 84 falls again.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'hole'),
    enabled: false,
});
registerTest({
    id: 'bot-refused-exit-maze',
    name: 'Playback Bot: no way back to the exit, so by a Restart and round (maze, Level 89 with loosened rules)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze, Loop mode off, with one Progressive Swim, another item at the Feather, and the rules of the ways '
        + 'back up the waterfall loosened on purpose. The bot goes down to the Feather and can not come back up. It restarts, once, and walks from the start of the world to the chest beyond the waterfall.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'refusedExit'),
    enabled: false,
});
registerTest({
    id: 'bot-event-restart-maze',
    name: 'Playback Bot: restarts, opens a lock, and goes on (maze with two staircases swapped)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze with two staircases swapped in the loaded copy, Loop mode off, every item given and nothing opened. '
        + 'The planner finds no walk to the chest of Level 17, from the start neither: the bot restarts, once, opens the lock of Level 20, and walks there.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'eventRestart'),
    enabled: false,
});
registerTest({
    id: 'bot-back-and-forth-maze',
    name: 'Playback Bot: sent to a door and out by another, twice: by a Restart and round (maze)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze, Loop mode off, everything given but one chest. The walker is made to leave Level 4 by the wrong door. '
        + 'The bot sends the player back twice; then it restarts, once, and walks round from the start of the world to the chest.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'backAndForth'),
    enabled: false,
});
registerTest({
    id: 'bot-sent-on-maze-nes',
    name: 'Playback Bot: one click is enough in the NES view with Instant on (maze)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze in the NES view, Loop mode off, Instant on. One click takes the player to a chest two rooms away; '
        + 'the Manual walk-to takes them to a cell of the next room.',
    testFunction: (tc) => breaksTheObstacle(tc, 'mazeNes', false, 'sentOnce'),
    enabled: false,
});
registerTest({
    id: 'bot-discovery-restart-maze',
    name: 'Playback Bot: Discovery goes on by a Restart when nothing is left from here (maze)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze, Loop mode off, Discovery mode on, nothing given. The player is put into a room without a way out. '
        + 'The bot, by Discovery, restarts, once, and goes on to a location it finds from the start of the world.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'discovery'),
    enabled: false,
});
registerTest({
    id: 'bot-carry-on-maze',
    name: 'Playback Bot: Discovery puts aside what it can not open yet, and goes on (maze, Level 12)',
    category: 'Playback Bot',
    description: 'The committed Seedling playthrough maze, Loop mode off, Discovery mode on, the Wand and one chest given. The player is put before a door with two locks. '
        + 'The bot, by Discovery, can open one of them and not the other: it puts the lock aside, says so in its log, and goes on to a location.',
    testFunction: (tc) => breaksTheObstacle(tc, 'maze', false, 'carryOn'),
    enabled: false,
});
