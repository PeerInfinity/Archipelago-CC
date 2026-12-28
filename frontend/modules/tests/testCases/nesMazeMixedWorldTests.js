/**
 * In-app rows for worlds with rooms of another kind in the Maze panel's NES view (⚖ the maintainer 2026-12-25, 028b9ddf).
 *
 *   nes-maze-mixed-world — concept_trial AP_1, which begins in a text adventure room: into the first maze room, out again and back,
 *     and by key presses to the goal in the second maze room.
 *   nes-maze-mixed-world-bot — the Playback Bot in Loop mode plays a world of maze, text adventure and bounce rooms to Victory.
 *
 * Each row loads its own world and sets the view itself, and puts it back.
 */
import { registerTest } from '../testRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { ROM_STATE } from '../../nesRom/apnesHost.js';
import { checkedSet, loadFresh, nesViewFor, padReleased, placeIn, snapshotOf, walkKeys, withView } from './nesMazePanelTests.js';
import { playbackBotLoopModeWorld } from './playbackBotTests.js';

const WORLD = './presets/concept_trial/AP_1/AP_1_rules.json';
const [TEXT, FIRST, LAST] = ['region_2_2', 'region_2_3', 'region_1_3'];
const [UP, DOWN, LEFT] = ['ArrowUp', 'ArrowDown', 'ArrowLeft'];
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const here = () => getGameStateSingleton().getCurrentRegion();
const consoleState = () => getPanelInstance()?._nesView?.session?.romState() ?? null;

async function mixedWorld(tc) {
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, WORLD, 'nes-maze-mixed-world');
        const reached = async (what, region) => {
            const ok = await tc.pollForCondition(() => here() === region && consoleState() === ROM_STATE.PLAYING
                && getPanelInstance()._nesView.session.region() === region && placeIn(getPanelInstance()) !== null, what, 15000, 20);
            tc.reportCondition(`${what} (${here()}, console ${consoleState()})`, !!ok);
            return !!ok;
        };
        const began = await tc.pollForCondition(() => here() === TEXT, 'the world begins in the text adventure', 10000, 20);
        tc.reportCondition('the world begins in the text adventure', !!began);
        if (!began) return;
        const { dispatcher } = getPanelInstance().apis;
        /** What the text adventure's own panel tells the app. */
        const tell = (event, data) => dispatcher.publish(event, data, { initialTarget: 'bottom' });
        const leaveText = () => tell('user:regionMove', { sourceRegion: TEXT, targetRegion: FIRST, exitName: 'exit' });
        /** A key press onto an exit: the player is in `region` after it. */
        const pressOut = async (key, region) => {
            const panel = getPanelInstance();
            press(key, true);
            const ok = await reached(`${key}: out into ${region}`, region);
            press(key, false);
            await padReleased(tc, panel);
            return ok;
        };
        const press = (key, down) => getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, bubbles: true }));
        const frames = () => getPanelInstance()._nesView.session?.frames ?? null;
        /** Out into the text adventure by the exit above: the maze is covered, and its console stands still (⚖ the maintainer 2026-12-27). */
        const outToText = async (how) => {
            press(UP, true);
            const ok = await tc.pollForCondition(() => here() === TEXT, `${how}: ${UP} leads out into the text adventure`, 15000, 20);
            tc.reportCondition(`${how}: ${UP} leads out into the text adventure (${here()})`, !!ok);
            const at = frames(), since = performance.now();
            await sleep(600);
            tc.assertEqual(`${how}: the covered console runs no frame in ${Math.round(performance.now() - since)} ms`, at, frames());
            return !!ok;
        };
        /** Back in: the right room and cell, the console runs, nobody pressed a key and nobody moves. */
        const backIn = async (how) => {
            leaveText();
            if (!await reached(`${how}: back in the first maze room`, FIRST)) return false;
            const at = frames();
            await sleep(600);
            tc.reportCondition(`${how}: the console runs on (${at} to ${frames()})`, frames() > at);
            tc.assertEqual(`${how}: on the same cell as before, and no step nobody pressed`, `${FIRST} 4,0`, `${here()} ${placeIn(getPanelInstance())}`);
            tc.assertEqual(`${how}: no check is given twice or lost`, 2, checkedSet(snapshotOf(tc)).size);
            return true;
        };
        const nextStep = (how) => walkKeys(tc, 'nes', `${how}: the next step works`, [[DOWN, '4,1']]);

        tell('system:locationCheck', { locationName: `${TEXT}__loc_0`, regionName: TEXT });
        const armed = await tc.pollForCondition(() => Number(snapshotOf(tc)?.inventory?.['Progressive Sword'] ?? 0) > 0, 'the text adventure\'s item is held', 10000, 20);
        tc.reportCondition('the text adventure\'s item is held', !!armed);
        leaveText();
        if (!armed || !await nesViewFor(tc, rules.game_name)) { tc.reportCondition('the NES view is up in the first maze room', false); return; }
        const view = getPanelInstance()._nesView;
        if (!await reached('the first maze room plays', FIRST)) return;
        tc.assertEqual('the player came in by the way from the text adventure', '4,0', placeIn(getPanelInstance()));
        tc.reportCondition('there is no Download .nes', view.download.hidden);
        if (!await walkKeys(tc, 'nes', 'the item in the first maze room', [[DOWN, '4,1']])) return;
        await tc.pollForCondition(() => checkedSet(snapshotOf(tc)).size === 2, 'the check is given', 10000, 20);
        tc.assertEqual('two checks are given, one of them here', 2, checkedSet(snapshotOf(tc)).size);

        if (!await outToText('key let go under the cover')) return;
        press(UP, false);
        if (!await backIn('key let go under the cover') || !await nextStep('key let go under the cover')) return;

        if (!await outToText('key still down')) return;
        if (!await backIn('key still down')) return;
        press(UP, false);
        await padReleased(tc, getPanelInstance());
        if (!await nextStep('key still down')) return;

        if (!await outToText('Reset meanwhile')) return;
        press(UP, false);
        view.reset();
        await sleep(300);
        tc.assertEqual('Reset meanwhile: the player stays', TEXT, here());
        if (!await backIn('Reset meanwhile')) return;

        if (!await walkKeys(tc, 'nes', 'through the first maze room', [[DOWN, '4,1'], [DOWN, '4,2'], [LEFT, '3,2'], [LEFT, '2,2'], [LEFT, '1,2'], [LEFT, '0,2']])) return;
        if (!await pressOut(UP, LAST)) return;
        if (!await walkKeys(tc, 'nes', 'to the goal in the second', [[LEFT, '6,1'], [UP, '6,0']])) return;
        const won = await tc.pollForCondition(() => view.message === 'Goal reached.' && Number(snapshotOf(tc)?.inventory?.Victory ?? 0) > 0, 'the goal is reached', 10000, 50);
        tc.reportCondition(`the goal is reached (${view.message})`, !!won);
        const counted = await tc.pollForCondition(() => view.statusEl.textContent.includes('checks 2/2 in the maze rooms'), 'the status line counts the maze rooms\' checks', 5000, 50);
        tc.reportCondition(`the status line counts the maze rooms' checks (${view.statusEl.textContent.split('\n')[1]})`, !!counted);
    });
    return tc.getOverallResult();
}

async function botPlaysMixedWorld(tc) {
    const seen = { played: 0, waited: 0, wrong: [] };
    let wrongFor = 0;
    // A sample may fall between the app's move and the console's next frames: wrong is what holds for half a second
    const look = setInterval(() => {
        const s = getPanelInstance()?._nesView?.session;
        if (!s) return;
        const at = here(), inMaze = s.tables.holds(at), plays = s.romState() === ROM_STATE.PLAYING;
        if (inMaze && plays && s.region() === at) seen.played += 1;
        if (!inMaze && !plays) seen.waited += 1;
        wrongFor = plays && s.region() !== at ? wrongFor + 1 : 0;
        if (wrongFor === 10) seen.wrong.push(`${s.region()} for ${at}`);
    }, 50);
    try {
        await withView(tc, 'nes', () => playbackBotLoopModeWorld(tc, {
            quotas: { maze: 2, text_adventure: 2, bounce: 1 }, start: 'maze', seed: 11, solvers: null, watchPanel: null,
            itemPool: { victory: 1, key_red: 1, key_green: 1, key_blue: 1 }, goalItem: 'Victory', expectVictory: true,
        }));
    } finally {
        clearInterval(look);
    }
    tc.reportCondition(`the console played the maze rooms (${seen.played} looks) and waited while the player was elsewhere (${seen.waited})`, seen.played > 0 && seen.waited > 0);
    tc.assertEqual('it never played on in a room the player had left', '', seen.wrong.join(', '));
    return tc.getOverallResult();
}

for (const [id, name, testFunction, description] of [
    ['nes-maze-mixed-world', 'Maze NES view: a world with a text adventure room, from there to the goal', mixedWorld,
        'view = nes; loads concept_trial AP_1. Into the first maze room, out again and back three times (the covered console stands still; the key let go meanwhile, still down, '
        + 'Reset), and by key presses to the goal in the second maze room. No Download .nes; the status line counts the checks in the maze rooms.'],
    ['nes-maze-mixed-world-bot', 'Maze NES view: the Playback Bot plays a mixed world in Loop mode', botPlaysMixedWorld,
        'view = nes; generates a small world of maze, text adventure and bounce rooms. The Playback Bot plays it in Loop mode to Victory, and the console plays only '
        + 'the room the player is in.'],
]) registerTest({ id, name, description, testFunction, category: 'NES Maze Loop mode', enabled: false });
