/**
 * In-app rows for recordings in the Maze panel's NES view (slice nes-recordings; ⚖ the maintainer 2026-12-25 d9a18e04, 7437262a).
 *
 *   nes-maze-recording-by-keys — a level whose steps cost mana (`mazeRoom/crossGateWorld.testkit.js`) is on Record and played with
 *     real key presses, over a line, onto a check and out: the visit is saved, the block is on Playback, and in the next loop the
 *     recording plays the ROM out of the level, for the same mana in the same rooms.
 *   nes-maze-recording-runtime-change — while that recording plays, Runtime is set to JS: the NES view plays it to its end, over the
 *     line too, and the next room is in the JS view.
 *   nes-maze-recording-instant-key — a recording of some hundred steps on Instant: a key gets through while it runs, stops it, and
 *     is the player's own next step.
 *
 * World, view, Loop mode, queue, mana and their restoring are `inLoopMode`'s; the saved recordings are put back here.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { _testOnly_restoreRaw, _testOnly_snapshotRaw, saveQueue } from '../../loops/savedQueueStore.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { moveEntry } from '../../mazeRoom/mazeKeys.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { inLoopMode, listed, manaWorld } from './nesMazeLoopModeTests.js';
import { padReleased, placeIn, walkKeys } from './nesMazePanelTests.js';

const [RIGHT, DOWN] = ['ArrowRight', 'ArrowDown'];
const ROOMS = ['A', 'B', 'Out'];

/** Loop mode in `view`, with the level A and B recorded by keys: `body(W, R)`; `R.hand`: what the visit cost. */
export async function withRecording(tc, source, body, view = 'nes') {
    const stored = _testOnly_snapshotRaw();
    try {
        await inLoopMode(tc, view, manaWorld(), source, async (W) => {
            const loops = W.loops(), auto = loops.autoSwitchToPlaybackAfterRecord;
            const recording = () => loops._lookupBoundRecording(loops.blockNameOf('A'), 1);
            loops.autoSwitchToPlaybackAfterRecord = true;
            try {
                if (!await W.start(ROOMS, [['A', 'record']]) || !await W.parked('A')) return;
                tc.assertEqual('the visit is being recorded', 'record', loops.handPlay());
                if (!await walkKeys(tc, view, 'by hand: over the line, onto the check',
                    [[DOWN, '1,2'], [DOWN, '1,3'], [RIGHT, '2,3'], [RIGHT, '3,3'], [RIGHT, '4,3'], [RIGHT, '5,3']])) return;
                await key(tc, DOWN, () => W.inRoom('Out'));
                const saved = await tc.pollForCondition(() => !!recording(), 'the visit is saved', 5000, 20);
                tc.assertEqual('the visit is saved, and the block is on Playback', 'true playback', `${!!saved} ${loops.getBlockMode(loops.blockNameOf('A'), 1)}`);
                if (!saved) return;
                await body(W, { loops, recording, hand: listed(W.taken()) });
            } finally {
                loops.setBlockInstant(loops.blockNameOf('A'), 1, false);
                loops.autoSwitchToPlaybackAfterRecord = auto;
            }
        });
    } finally { _testOnly_restoreRaw(stored); }
    return tc.getOverallResult();
}

/** A key goes down, `until` is waited for, and it goes up again. */
async function key(tc, name, until) {
    const send = (type) => getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true }));
    send('keydown');
    const there = await until();
    send('keyup');
    await padReleased(tc, getPanelInstance());
    return there;
}
const nesUp = () => !!getPanelInstance()?._nesView?.session;
const playbackMessage = () => (/^Replay/.test(getPanelInstance().message ?? '') ? getPanelInstance().message : '');

const byKeys = (tc) => withRecording(tc, 'nes-maze-recording-by-keys', async (W, { hand }) => {
    let steps = 0, inNes = 0;
    W.eachPay(() => { steps += 1; if (nesUp()) inNes += 1; });
    if (!await W.start(ROOMS, [['A', 'playback']])) return;
    const out = await W.inRoom('Out', 40000);
    W.eachPay(null);
    tc.reportCondition(`the recording plays the ROM out of the level (${inNes} of ${steps} steps in the NES view)`, out && steps > 5 && inNes === steps);
    tc.assertEqual('nothing stopped it', '', playbackMessage());
    // the check was given in the first loop, so its cell costs what any other does
    tc.assertEqual('it costs what the visit by hand cost, in the same rooms', hand.replace('B 11', 'B 3'), listed(W.taken()));
});

const runtimeChange = (tc) => withRecording(tc, 'nes-maze-recording-runtime-change', async (W) => {
    const views = [];
    let changed = null;
    W.eachPay(() => {
        views.push(nesUp() ? 'nes' : 'js');
        changed ??= settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false }); // at the first step; `withView` puts it back
    });
    if (!await W.start(ROOMS, [['A', 'playback']])) return;
    const p = getPanelInstance;
    const out = await tc.pollForCondition(() => W.gs.getCurrentRegion() === 'Out' && p().currentRegionId === 'Out' && !p()._nesView && placeIn(p()) !== null, 'the next room, in the JS view', 40000, 20);
    W.eachPay(null);
    await changed;
    tc.reportCondition(`every step of the recording is in the NES view, over the line too (${views.join(' ')})`, views.length > 5 && views.every((v) => v === 'nes'));
    tc.reportCondition('the next room is in the JS view', !!out);
    tc.assertEqual('nothing stopped the recording', '', playbackMessage());
});

const LONG = 300;
const instantKey = (tc) => withRecording(tc, 'nes-maze-recording-instant-key', async (W, { loops, recording }) => {
    const { actions, ...rest } = structuredClone(recording());
    const toAndFro = Array.from({ length: LONG }, () => [moveEntry('E', 1), moveEntry('W', 1)]).flat();
    const { entry } = saveQueue(loops._rulesHash(), { ...rest, actions: [...toAndFro, ...actions], recordedAt: rest.recordedAt + 1 });
    loops.setBlockPick(loops.blockNameOf('A'), 1, entry.recordedAt); // the visit just recorded is the block's pick
    tc.reportCondition('⛓ premise: the long recording is the block\'s', recording().actions.length > 2 * LONG);
    loops.setBlockInstant(loops.blockNameOf('A'), 1, true);
    let steps = 0;
    W.eachPay(() => { steps += 1; });
    const started = W.start(ROOMS, [['A', 'playback']]);
    const runs = await tc.pollForCondition(() => steps > 20, 'the recording runs', 20000, 5);
    const at = steps;
    // the page hears this only between two pieces
    const stopped = await key(tc, DOWN, () => tc.pollForCondition(() => getPanelInstance()._replayDriver === null && placeIn(getPanelInstance())?.endsWith(',2'), 'the key stops it and makes a step', 10000, 5));
    await started;
    W.eachPay(null);
    tc.reportCondition(`the key gets through while the recording runs (after ${at} steps, over after ${steps} of ${2 * LONG + 7})`, !!runs && at < 2 * LONG && steps < 2 * LONG);
    tc.assertEqual('it is the player\'s own next step, in the NES view, and the rest is theirs', 'true true A manual', `${!!stopped} ${nesUp()} ${W.gs.getCurrentRegion()} ${loops.handPlay()}`);
});

for (const [id, name, testFunction, description] of [
    ['nes-maze-recording-by-keys', 'Maze NES view, Loop mode: a visit by keys is recorded, and plays in the next loop', byKeys,
        'On a small level made in memory: played with key presses on Record, then as a recording. Both cost the same mana in the same rooms, all of it in the NES view.'],
    ['nes-maze-recording-runtime-change', 'Maze NES view, Loop mode: Runtime changed while a recording plays', runtimeChange,
        'Runtime is set to JS at the first step of a recording: the NES view plays it to its end, over the line of the level too, and the next room is in the JS view.'],
    ['nes-maze-recording-instant-key', 'Maze NES view, Loop mode: a key stops a long recording on Instant', instantKey,
        'A recording of some hundred steps on Instant: a key pressed while it runs stops it, and is the player\'s own next step.'],
]) registerTest({ id, name, description, testFunction, category: 'NES Maze Loop mode', enabled: false });
