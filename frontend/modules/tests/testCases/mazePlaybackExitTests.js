/**
 * In-app: a maze recording is played to its exit, or stops before it (⚖ the maintainer 2026-12-22).
 *
 *   maze-playback-leaves-by-its-last-step — the first maze on Record is walked to its door by real key presses. The recording
 *     holds the step onto the exit too, and in the next loop it plays and leaves by it: the queue waits in the second maze.
 *
 *   maze-playback-stops-before-the-exit — the recording is one that runs into a wall. The Loops panel says so and the block's
 *     setting stays on Playback; the real Start button changes nothing; key presses walk out and the queue goes on.
 *
 *   maze-playback-record-next-time — the same stop. The button "Record next time" stays while the view goes to NES and back. Pressed,
 *     the room is on Record and the line is gone; this visit is not saved, the next one is.
 *
 *   maze-record-left-by-a-walk — the first maze on Record, two key presses, and the maze walks the rest by itself, out through the
 *     exit (⚖ the maintainer 2026-12-23): the visit is saved whole, the green line says what is going on, and it plays and leaves.
 *
 *   maze-hazards-start-on-arrival — every room gets a moving hazard, and the player comes into the next one by the Play button, by
 *     keys, by the Playback Bot, by the Bot block, by the recording and, Loop mode off, by a click on the exit's card, at normal speed and on
 *     Instant: the hazard stands at its start each time (⚖ the maintainer 2026-12-23).
 *
 *   maze-walks-wait-for-a-hazard — a hazard goes in and out of the only way through the first room, every other turn. The Play
 *     button, the Playback Bot (also stopped, with a wait by hand in between), a Bot block and the recording at normal speed and on
 *     Instant wait for it, are not caught, and go out; to the exit no safe way leads to, the Bot says so and stays (⚖ the
 *     maintainer 2026-12-24).
 *
 * World, settings, panels and their restoring are `inLoopWorld`'s.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getSavedQueues, saveQueue } from '../../loops/savedQueueStore.js';
import { moveEntry } from '../../mazeRoom/mazeKeys.js';
import { TILE_WALL } from '../../mazeRoom/mazeRoomEngine.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { inLoopWorld, WAY } from './mazeRecordLeftByPanelTests.js';
import { ROOM, WANTED } from './mazeLeaveEndsWalkTests.js';

const NEXT = WANTED.to;
const KEYS = WAY[ROOM];
const WHOLE = `${KEYS.length} steps, out by ${WANTED.name}`;
const LINE = `The recording of ${ROOM} stopped before the exit. Play the rest by hand; the next loop plays the recording again.`;
const shown = (el) => !!el && el.offsetParent !== null;
const stopped = () => {
    const line = document.querySelector('#loop-playback-stopped');
    return { text: shown(line) ? line.querySelector('span').textContent : '', button: shown(line?.querySelector('button')) ? line.querySelector('button') : null };
};

/** The first maze recorded by keys. */
async function record(tc, { start, press, saved, loops, gs }) {
    if (!await start('a visit on Record', ['record', 'manual'], ROOM)) return false;
    press(KEYS);
    tc.assertEqual('the visit is saved with the step onto the exit, the room is on Playback', `${NEXT}, ${WHOLE}, playback`,
        `${gs.getCurrentRegion()}, ${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);
    return gs.getCurrentRegion() === NEXT;
}

/** The recording replaced by twenty steps to the east, and the queue started: it plays, and stops at a wall. */
async function stopAtAWall(tc, rig) {
    if (!await record(tc, rig)) return false;
    const { loops, p, start, open } = rig;
    const hash = loops()._rulesHash();
    const [recording] = getSavedQueues(hash, ROOM, 'maze');
    const { entry } = saveQueue(hash, { ...recording, actions: [moveEntry('E', 20)], recordedAt: recording.recordedAt + 1 });
    loops().setBlockPick(ROOM, 1, entry.recordedAt); // the visit just recorded is the block's pick
    if (!await start('the recording that runs into a wall', ['playback', 'manual'], ROOM)) return false;
    tc.reportCondition(`the maze says why it stopped: ${p().message}`, /^Replay stopped at action \d+ \(move E\)/.test(p().message ?? ''));
    open('loopsPanel'); // the replay brought the maze to the front
    const told = await tc.pollForCondition(() => stopped().text === LINE && !!stopped().button, 'the Loops panel says so, with the button', 5000, 20);
    tc.reportCondition(`the Loops panel says so, with the button: ${stopped().text}`, !!told);
    return true;
}

const playedOut = (tc) => inLoopWorld(tc, 'maze-playback-leaves-by-its-last-step', async (rig) => {
    if (!await record(tc, rig)) return;
    const { p, loops, start } = rig;
    if (!await start('the recording is played, and leaves', ['playback', 'manual'], NEXT)) return;
    tc.assertEqual('nothing stopped, the room is on Playback', ', playback', `${stopped().text}, ${loops().getBlockMode(ROOM, 1)}`);
    tc.reportCondition(`no replay is left: ${p().message}`, !p()._replayDriver && !/Replay stopped/.test(p().message ?? ''));
});

const wallInTheWay = (tc) => inLoopWorld(tc, 'maze-playback-stops-before-the-exit', async (rig) => {
    if (!await stopAtAWall(tc, rig)) return;
    const { gs, p, loops, press } = rig;
    const state = () => `${gs.getCurrentRegion()} ${p().state.player_pos.x},${p().state.player_pos.y}, ${loops().getBlockMode(ROOM, 1)}, entry ${loops().currentActionIndex}, live ${loops().livePlayRegion()}`;
    const before = state();
    const startButton = document.querySelector('#loop-ui-toggle-pause');
    tc.assertEqual('the button of the queue', 'Start', startButton?.textContent);
    startButton?.click();
    await new Promise((r) => setTimeout(r, 500));
    tc.assertEqual('Start changes nothing: still on Playback, the player where the recording stopped', before, state());
    press(KEYS.slice(1));
    const goesOn = await tc.pollForCondition(() => loops().livePlayRegion() === NEXT && gs.getCurrentRegion() === NEXT, 'by hand through the exit: the queue goes on to the next room', 10000, 25);
    tc.reportCondition('by hand through the exit: the queue goes on to the next room', !!goesOn);
    tc.assertEqual('the line is gone, the room still on Playback, no pause', ', playback, false', `${stopped().text}, ${loops().getBlockMode(ROOM, 1)}, ${loops()._offQueue !== null}`);
});

/** `inLoopWorld` takes the items out of the next room: its locations go too, or the world makes no ROM. */
const withoutLocations = (rules) => { rules.regions['1'][NEXT].locations = []; };

const recordNextTime = (tc) => inLoopWorld(tc, 'maze-playback-record-next-time', async (rig) => {
    if (!await stopAtAWall(tc, rig)) return;
    const { p, loops, press, saved, start } = rig;
    for (const view of ['nes', 'js']) {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false });
        const switched = p().syncView();
        await switched;
        const stands = await tc.pollForCondition(() => !!p()._nesView === (view === 'nes') && !!stopped().button && stopped().text === LINE, `the ${view} view: the line with the button`, 20000, 5);
        tc.reportCondition(`the ${view} view: the line with the button${stands ? '' : ` (NES view ${!!p()._nesView}, notice ${p()._nesNotice}, button ${!!stopped().button}, line ${stopped().text})`}`, !!stands);
    }
    const old = saved(ROOM);
    stopped().button?.click();
    tc.assertEqual('Record next time: the room is on Record, the line is gone', 'record, ', `${loops().getBlockMode(ROOM, 1)}, ${stopped().text}`);
    press(KEYS.slice(1));
    tc.assertEqual('this visit is not saved', `${old}, record`, `${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);
    if (!await start('the next visit', ['record', 'manual'], ROOM)) return;
    press(KEYS);
    tc.assertEqual('the next one is, beside the one that ran into the wall', `20 steps, out by ${WANTED.name}; ${WHOLE}, playback`, `${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);
}, { prepare: withoutLocations });

const leftByAWalk = (tc) => inLoopWorld(tc, 'maze-record-left-by-a-walk', async (rig) => {
    const { gs, p, loops, press, saved, start, open } = rig;
    const green = () => { const el = document.querySelector('#loop-state-banner'); return shown(el) ? el.textContent : ''; };
    const rest = (to) => `; exit to ${to} to resume the queue (any other exit skips to the next queue entry that fits, if there is one).`;
    if (!await start('a visit on Record', ['record', 'manual'], ROOM)) return;
    open('loopsPanel');
    const line = `Recording ${ROOM} — play it by hand${rest(NEXT)}`;
    const says = await tc.pollForCondition(() => green() === line, 'the green line says Recording', 5000, 20);
    tc.reportCondition(`the green line says Recording: ${green()}`, !!says);
    press(KEYS.slice(0, 2));
    const controller = p().getPlaybackController();
    controller.walkTo({ kind: 'exit', name: WANTED.name, region: ROOM });
    controller.play();
    const out = await tc.pollForCondition(() => gs.getCurrentRegion() === NEXT, 'the maze walks out by itself', 20000, 25);
    controller.stop();
    tc.reportCondition('the maze walks out by itself', !!out);
    tc.assertEqual('the visit is saved with the keys and the walked steps, the room is on Playback', `${WHOLE}, playback`, `${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);
    if (!await start('the recording is played, and leaves', ['playback', 'manual'], NEXT)) return;
    open('loopsPanel');
    const next = await tc.pollForCondition(() => green().startsWith(`Manual region — play ${NEXT} by hand; `), 'the green line is the next room\'s', 5000, 20);
    tc.reportCondition(`the green line is the next room's: ${green()}`, !!next);
    tc.assertEqual('nothing stopped', '', stopped().text);
});

/** A hazard in every room, on three wall cells: it is in nobody's way, and its place in the round can be read. */
function hazardsInTheWalls(rules) {
    for (const { playable_payload: room } of Object.values(rules.preset_sidecars['1'])) {
        const walls = room.tiles.flatMap((t, i) => (t === TILE_WALL ? [{ x: i % room.width, y: Math.floor(i / room.width) }] : [])).slice(0, 3);
        room.hazards = [{ shape: 'linear', length: 3, tiles: walls, cycleLength: 4 }];
    }
}

const hazardsStartOnArrival = (tc) => inLoopWorld(tc, 'maze-hazards-start-on-arrival', async (rig) => {
    const { gs, p, loops, loopMode, press, start, open } = rig;
    const arrived = async (how) => {
        const out = await tc.pollForCondition(() => p().currentRegionId !== ROOM && gs.getCurrentRegion() === p().currentRegionId, `${how}: in another room`, 25000, 5);
        p()._visualizer.stop();
        tc.reportCondition(`${how}: in another room`, !!out);
        tc.assertEqual(`${how}: the hazard stands at its start`, 0, p().world.hazards?.[0]?.phase);
    };
    const byHand = (how) => start(how, ['manual', 'manual'], ROOM);
    if (await byHand('the Play button')) {
        const wasOpen = p().expandedSections.has('play');
        p().expandedSections.add('play');
        p().render();
        const button = p().rootElement.querySelector('.playback-control-bar-button-play');
        tc.reportCondition('the Play button is on the page and enabled', !!button && !button.disabled);
        button?.click();
        await arrived('the Play button');
        if (!wasOpen) p().expandedSections.delete('play');
        p().render();
    }
    if (await byHand('the Playback Bot')) {
        const bot = p().getPlaybackController();
        bot.walkTo({ kind: 'exit', name: WANTED.name, region: ROOM });
        bot.play();
        await arrived('the Playback Bot');
        bot.stop();
    }
    if (await start('the Bot block', ['bot', 'manual'], NEXT)) await arrived('the Bot block');
    if (!await start('keys, on Record', ['record', 'manual'], ROOM)) return;
    press(KEYS);
    await arrived('keys, on Record');
    for (const instant of [false, true]) {
        const how = `the recording${instant ? ' on Instant' : ''}`;
        loops().setBlockInstant(ROOM, 1, instant);
        if (await start(how, ['playback', 'manual'], NEXT)) await arrived(how);
    }
    loops().setBlockInstant(ROOM, 1, false);
    // In Loop mode no panel's click takes the player out of a room.
    if (!await byHand('the exit card')) return;
    await loopMode(false);
    open('exitsPanel');
    const card = await tc.pollForValue(() => [...document.querySelectorAll('.exit-card[data-exit]')]
        .find((el) => JSON.parse(decodeURIComponent(el.dataset.exit)).name === WANTED.name), 'the exit card is shown', 10000, 50);
    tc.reportCondition(`the player is in ${ROOM}`, gs.getCurrentRegion() === ROOM && p().currentRegionId === ROOM);
    card?.click();
    await arrived('the exit card, Loop mode off');
}, { prepare: hazardsInTheWalls });

/** On the way out and beside it: one step, one wait, four steps, and nobody gets past it to the exit in the east. */
const inTheWay = (rules) => {
    rules.preset_sidecars['1'][ROOM].playable_payload.hazards = [{ shape: 'linear', length: 2, tiles: [{ x: 5, y: 4 }, { x: 6, y: 4 }], cycleLength: 2 }];
};
const NO_WAY = 'exit_0';

const waitForAHazard = (tc) => inLoopWorld(tc, 'maze-walks-wait-for-a-hazard', async (rig) => {
    const { gs, p, loops, start } = rig;
    let [turns, caught] = [0, 0];
    const panel = p();
    const { _tickHazards: tick, _fireHazardTeleport: teleport } = panel;
    const failed = [];
    const onFailed = (d) => failed.push(d.reason);
    const out = async (how) => {
        const there = await tc.pollForCondition(() => p().currentRegionId === NEXT && gs.getCurrentRegion() === NEXT, `${how}: in the next room`, 25000, 10);
        const said = `${turns} turns, caught ${caught} times`; // the last step is no turn of the hazard
        p()._visualizer.stop();
        tc.reportCondition(`${how}: in the next room`, !!there);
        tc.assertEqual(`${how}: it waits once and is not caught`, `${KEYS.length} turns, caught 0 times`, said);
    };
    const begin = async (how, mode, at = ROOM) => { [turns, caught] = [0, 0]; return start(how, [mode, 'manual'], at); };
    const bot = (name = WANTED.name) => { const c = p().getPlaybackController(); c.walkTo({ kind: 'exit', name, region: ROOM }); return c; };
    try {
        panel._tickHazards = function (...a) { if (this.currentRegionId === ROOM) turns += 1; return tick.apply(this, a); };
        panel._fireHazardTeleport = function (...a) { caught += 1; return teleport.apply(this, a); };
        tc.eventBus.subscribe('playback:walkFailed', onFailed, 'tests');
        if (await begin('the Play button', 'manual')) {
            const wasOpen = p().expandedSections.has('play');
            p().expandedSections.add('play');
            p().render();
            const button = p().rootElement.querySelector('.playback-control-bar-button-play');
            tc.reportCondition('the Play button is on the page and enabled', !!button && !button.disabled);
            button?.click();
            await out('the Play button');
            if (!wasOpen) p().expandedSections.delete('play');
            p().render();
        }
        if (await begin('the Playback Bot, a wait by hand in between', 'manual')) {
            const c = bot();
            c.step();
            c.stop();
            p().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
            c.play();
            await out('the Playback Bot, a wait by hand in between');
        }
        if (await begin('the exit nobody gets to', 'manual')) {
            const before = `${p().state.player_pos.x},${p().state.player_pos.y}`;
            bot(NO_WAY).play();
            const told = await tc.pollForCondition(() => failed.length > 0, 'the exit nobody gets to: the Bot is told', 5000, 10);
            tc.reportCondition(`the exit nobody gets to: the Bot is told: ${failed[0]}`, !!told && /no path/.test(failed[0]));
            tc.assertEqual('and the player stays', `${ROOM} ${before}, 0 turns, caught 0 times`, `${p().currentRegionId} ${p().state.player_pos.x},${p().state.player_pos.y}, ${turns} turns, caught ${caught} times`);
        }
        if (await begin('a Bot block', 'bot', NEXT)) await out('a Bot block');
        if (!await begin('the Playback Bot, on Record', 'record')) return;
        bot().play();
        await out('the Playback Bot, on Record');
        tc.assertEqual('the visit is saved with the wait, the room is on Playback', `${KEYS.length + 1} steps, out by ${WANTED.name}, playback`, `${rig.saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);
        for (const instant of [false, true]) {
            const how = `the recording${instant ? ' on Instant' : ''}`;
            loops().setBlockInstant(ROOM, 1, instant);
            if (await begin(how, 'playback', NEXT)) await out(how);
        }
        loops().setBlockInstant(ROOM, 1, false);
    } finally {
        tc.eventBus.unsubscribe('playback:walkFailed', onFailed, 'tests');
        delete panel._tickHazards;
        delete panel._fireHazardTeleport;
    }
}, { prepare: inTheWay });

registerTest({
    id: 'maze-walks-wait-for-a-hazard',
    name: 'Maze: a walk waits for a moving hazard, whoever makes it',
    description: 'A generated maze world in Loop mode with a moving hazard in the way. The Play button, the Playback Bot, a Bot block and the recording at '
        + 'normal speed and on Instant wait one turn, are not caught and go out. Where no safe way leads, the Bot says so and the player stays.',
    testFunction: waitForAHazard,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-hazards-start-on-arrival',
    name: 'Maze: the hazards stand at their start on arrival, whatever the way in',
    description: 'A generated maze world in Loop mode with a moving hazard in every room. The next room is entered by the Play button, the exit card, the '
        + 'Playback Bot, the Bot block, keys, and the recording at normal speed and on Instant: the hazard has made no step yet.',
    testFunction: hazardsStartOnArrival,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-record-left-by-a-walk',
    name: 'Maze on Record: left by a walk of its own, the visit is saved whole',
    description: 'A generated maze world in Loop mode. Two key presses, then the maze walks out through the exit by itself: every step is saved, '
        + 'the Loops panel says that the room is being recorded, and in the next loop the recording plays and leaves.',
    testFunction: leftByAWalk,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-playback-leaves-by-its-last-step',
    name: 'Maze on Playback: the recording leaves the room by its last step',
    description: 'A generated maze world in Loop mode. The first room is recorded by key presses, the step onto the exit included; in the next '
        + 'loop the recording plays and leaves by that step, and the queue goes on.',
    testFunction: playedOut,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-playback-stops-before-the-exit',
    name: 'Maze on Playback: a recording that stops hands the room to the player',
    description: 'A generated maze world in Loop mode, a recording that runs into a wall. The Loops panel says so, the setting stays on Playback, '
        + 'the Start button changes nothing, and key presses walk out: the queue goes on.',
    testFunction: wallInTheWay,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-playback-record-next-time',
    name: 'Maze on Playback: "Record next time" after a recording stopped',
    description: 'A generated maze world in Loop mode, a recording that runs into a wall. The button goes and comes back with the NES view; '
        + 'pressed, the room is on Record: this visit is not saved, the next one is.',
    testFunction: recordNextTime,
    category: 'Maze crossing gate',
    enabled: false,
});
