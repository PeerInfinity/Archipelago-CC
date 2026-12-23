/**
 * In-app: a maze recording is played to its exit, or stops before it (⚖ the maintainer 2026-12-22).
 *
 *   maze-playback-leaves-by-its-last-step — the first maze on Record is walked to its door by real key presses. The recording
 *     holds the step onto the exit too, and in the next loop it plays and leaves by it: the queue waits in the second maze.
 *
 *   maze-playback-stops-before-the-exit — the recording is one that runs into a wall. The Loops panel says so and the block's
 *     setting stays on Playback; the real Start button changes nothing; key presses walk out and the queue goes on.
 *
 *   maze-playback-record-next-time — the same stop. The button "Record next time" goes and comes back with the NES view. Pressed,
 *     the room is on Record and the line is gone; this visit is not saved, the next one is.
 *
 * World, settings, panels and their restoring are `inLoopWorld`'s.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getSavedQueues, saveQueue } from '../../loops/savedQueueStore.js';
import { moveEntry } from '../../mazeRoom/mazeKeys.js';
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
    saveQueue(hash, { ...recording, actions: [moveEntry('E', 20)], recordedAt: recording.recordedAt + 1 });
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
    tc.assertEqual('the line is gone, the room still on Playback, no pause', ', playback, false', `${stopped().text}, ${loops().getBlockMode(ROOM, 1)}, ${loops()._queuePausedUntilReset}`);
});

const recordNextTime = (tc) => inLoopWorld(tc, 'maze-playback-record-next-time', async (rig) => {
    if (!await stopAtAWall(tc, rig)) return;
    const { p, loops, press, saved, start } = rig;
    for (const [view, has] of [['nes', false], ['js', true]]) {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false });
        const switched = p().syncView();
        const follows = await tc.pollForCondition(() => !!stopped().button === has && stopped().text === LINE, `the ${view} view: the line ${has ? 'with' : 'without'} the button`, 20000, 5);
        tc.reportCondition(`the ${view} view: the line ${has ? 'with' : 'without'} the button`, !!follows);
        await switched;
    }
    const old = saved(ROOM);
    stopped().button?.click();
    tc.assertEqual('Record next time: the room is on Record, the line is gone', 'record, ', `${loops().getBlockMode(ROOM, 1)}, ${stopped().text}`);
    press(KEYS.slice(1));
    tc.assertEqual('this visit is not saved', `${old}, record`, `${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);
    if (!await start('the next visit', ['record', 'manual'], ROOM)) return;
    press(KEYS);
    tc.assertEqual('the next one is', `${WHOLE}, playback`, `${saved(ROOM)}, ${loops().getBlockMode(ROOM, 1)}`);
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
