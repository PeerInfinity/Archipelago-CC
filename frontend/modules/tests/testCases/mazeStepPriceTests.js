/**
 * In-app: in Loop mode a maze step costs the same, whoever makes it, and is paid in the room where it was made (⚖ the maintainer
 * 2026-12-23, 105c8f91-6c5a-499e-9758-f5bd3821dc75; a recording that plays: e4774c5f-dcdb-4c6c-a5d6-64a007179d10).
 *
 *   maze-steps-cost-the-same — two rooms, a tile costs 7 in the first and 20 in the second. The first is left through the same exit
 *     by key presses, by the Playback Bot, by a Bot block, and by the recording at normal speed and on Instant: each time its steps
 *     are paid at its own price, with its own experience. The real Play button, which picks its own exit, pays the same price.
 *
 *   maze-explore-out-of-mana — the real Explore button in a Manual block until the mana is gone: a new loop, the player at the
 *     start, and nothing walks or pays any more.
 *
 *   maze-playback-dearer-than-the-mana — a recording that costs more than the mana. Without auto-restart the queue stops at the
 *     start; with it, it tries again by itself until the real Pause button is pressed.
 *
 * World, settings, panels and their restoring are `inLoopWorld`'s.
 */
import { registerTest } from '../testRegistry.js';
import { inLoopWorld, WAY } from './mazeRecordLeftByPanelTests.js';
import { ROOM, WANTED, QUEUE_END } from './mazeLeaveEndsWalkTests.js';

const NEXT = WANTED.to;
const KEYS = WAY[ROOM];
const [TILE, NEXT_TILE] = [7, 20];
const COST = KEYS.length * TILE;
/** The exit the Play button takes from the entrance, and the steps to it. */
const PLAY_WAY = { to: 'region_3_2', steps: 4 };

/** The Play section open while `use(button)` runs, with the button of `selector` in it. */
async function withPlayButton(tc, p, what, selector, use) {
    const wasOpen = p().expandedSections.has('play');
    p().expandedSections.add('play');
    p().render();
    const button = p().rootElement.querySelector(selector);
    tc.reportCondition(`${what} can be pressed`, !!button && !button.disabled);
    try { await use(button); } finally {
        if (!wasOpen) p().expandedSections.delete('play');
        p().render();
    }
}

const prices = (rules) => {
    for (const [room, tile] of [[ROOM, TILE], [NEXT, NEXT_TILE]]) {
        rules.loop_costs['1'].regions[room].moveCost = tile * rules.preset_sidecars['1'][room].playable_payload.longestShortestPath;
    }
};
const round = (n) => Math.round(n * 100) / 100;
/** What this loop has cost so far, and the experience of the two rooms. */
const paid = (gs) => `${round(gs.getMaxMana() - gs.getCurrentMana())} mana, XP ${round(gs.getRegionXP(ROOM)?.xp ?? 0)} and ${round(gs.getRegionXP(NEXT)?.xp ?? 0)}`;
const quiet = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const sameCost = (tc) => inLoopWorld(tc, 'maze-steps-cost-the-same', async (rig) => {
    const { gs, p, loops, press, start } = rig;
    const out = async (how, { to, steps } = { to: NEXT, steps: KEYS.length }) => {
        const there = await tc.pollForCondition(() => gs.getCurrentRegion() === to && p().currentRegionId === to, `${how}: in the next room`, 25000, 10);
        p()._visualizer.stop();
        tc.reportCondition(`${how}: in the next room`, !!there);
        await quiet(300); // the arrival costs nothing
        tc.assertEqual(`${how}: ${steps} steps at ${TILE}, paid in the room they were made in`, `${steps * TILE} mana, XP ${steps * TILE} and 0`, paid(gs));
    };
    const begin = (how, mode, at = ROOM) => { gs.regionXP.clear(); return start(how, [mode, 'manual'], at); };

    if (await begin('key presses', 'manual')) { press(KEYS); await out('key presses'); }
    if (await begin('the Play button', 'manual')) {
        await withPlayButton(tc, p, 'the Play button', '.playback-control-bar-button-play', async (button) => {
            button?.click();
            await out('the Play button', PLAY_WAY);
        });
    }
    if (await begin('the Playback Bot', 'manual')) {
        const bot = p().getPlaybackController();
        bot.walkTo({ kind: 'exit', name: WANTED.name, region: ROOM });
        bot.play();
        await out('the Playback Bot');
        bot.stop();
    }
    if (await begin('a Bot block', 'bot', NEXT)) await out('a Bot block');
    if (!await begin('key presses on Record', 'record')) return;
    press(KEYS);
    await out('key presses on Record');
    for (const instant of [false, true]) {
        const how = `the recording${instant ? ' on Instant' : ''}`;
        loops().setBlockInstant(ROOM, 1, instant);
        if (await begin(how, 'playback', NEXT)) await out(how);
    }
    loops().setBlockInstant(ROOM, 1, false);
}, { prepare: prices });

const exploreOut = (tc) => inLoopWorld(tc, 'maze-explore-out-of-mana', async ({ gs, p, loops, start }) => {
    const fog = p().fogEnabled;
    try {
        p().fogEnabled = true;
        if (!await start('an Explore', ['manual', 'manual'], ROOM)) return;
        gs.regionXP.clear();
        p().seenTilesByRegion.clear();
        p()._expandFogVisibility(p()._computeVisibleAt(p().state.player_pos));
        p().render();
        const steps = 3;
        gs.currentMana = steps * TILE - 1;
        const loop = gs.getLoopResetCount();
        const entrance = `${p().state.player_pos.x},${p().state.player_pos.y}`;
        await withPlayButton(tc, p, 'Explore', '.maze-room-explore-btn', async (button) => button?.click());
        const over = await tc.pollForCondition(() => gs.getLoopResetCount() > loop, 'the mana runs out and a new loop begins', 15000, 10);
        tc.reportCondition('the mana runs out and a new loop begins', !!over);
        const said = () => `${gs.getLoopResetCount() - loop} new loop, at ${p().currentRegionId} ${p().state.player_pos.x},${p().state.player_pos.y}, `
            + `${round(gs.getMaxMana() - gs.getCurrentMana())} paid, exploring ${!!p()._directExploreActive}, walking ${p()._visualizer.isRunning()}, ${loops().getProcessingState()}`;
        const want = `1 new loop, at ${ROOM} ${entrance}, 0 paid, exploring false, walking false, idle`;
        tc.assertEqual('back at the start, the Explore is over', want, said());
        tc.assertEqual('its steps were paid', steps * TILE, round(gs.getRegionXP(ROOM)?.xp ?? 0));
        await quiet(2000);
        tc.assertEqual('and nothing goes on', want, said());
    } finally {
        p().fogEnabled = fog;
        p().render();
    }
}, { prepare: prices });

const tooDear = (tc) => inLoopWorld(tc, 'maze-playback-dearer-than-the-mana', async ({ gs, p, loops, press, start, open }) => {
    gs.regionXP.clear();
    if (!await start('the visit', ['record', 'manual'], ROOM)) return;
    press(KEYS);
    tc.assertEqual('the room is on Playback', `${NEXT}, playback`, `${gs.getCurrentRegion()}, ${loops().getBlockMode(ROOM, 1)}`);
    const L = loops();
    gs.maxMana = COST - 8;
    L.clearQueue();
    await tc.pollForCondition(() => p().currentRegionId === ROOM && gs.getCurrentRegion() === ROOM, 'back at the start', 15000, 25);
    gs.updatePath(WANTED.to, WANTED.name, ROOM);
    gs.updatePath(QUEUE_END.to, QUEUE_END.name, WANTED.to);
    L.setBlockMode(ROOM, 1, 'playback');
    let loop = gs.getLoopResetCount();
    L.startProcessing();
    const once = await tc.pollForCondition(() => gs.getLoopResetCount() > loop, 'the mana runs out during the recording', 15000, 10);
    tc.reportCondition('the mana runs out during the recording', !!once);
    await quiet(2500);
    const said = () => `${gs.getLoopResetCount() - loop} new, ${gs.getCurrentRegion()}, ${L.getProcessingState()}`;
    tc.assertEqual('without auto-restart the queue stops at the start', `1 new, ${ROOM}, idle`, said());

    open('loopsPanel');
    loop = gs.getLoopResetCount();
    L.setAutoRestartQueue(true);
    L.startProcessing();
    const again = await tc.pollForCondition(() => gs.getLoopResetCount() >= loop + 2, 'with auto-restart it tries again by itself', 20000, 10);
    tc.reportCondition('with auto-restart it tries again by itself', !!again && gs.getCurrentRegion() === ROOM);
    const pause = document.querySelector('#loop-ui-toggle-pause');
    tc.assertEqual('the button of the queue', 'Pause', pause?.textContent);
    pause?.click();
    await quiet(2500); // the recording under way goes on to the end of its mana
    loop = gs.getLoopResetCount();
    await quiet(2500);
    tc.assertEqual('Pause ends it', `0 new, ${ROOM}, paused`, said());
}, { prepare: prices });

registerTest({
    id: 'maze-steps-cost-the-same',
    name: 'Maze in Loop mode: a step costs the same, whoever makes it',
    description: 'A generated maze world, two rooms with different prices. The first is left by key presses, the Playback Bot, a Bot block and the '
        + 'recording at normal speed and on Instant: each time the same mana, its experience to that room. The Play button pays the same price.',
    testFunction: sameCost,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-explore-out-of-mana',
    name: 'Maze in Loop mode: an Explore that runs out of mana',
    description: 'A generated maze world. The Explore button in a Manual block until the mana is gone: a new loop begins, the player is at the start, '
        + 'and nothing walks or pays any more.',
    testFunction: exploreOut,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-playback-dearer-than-the-mana',
    name: 'Maze in Loop mode: a recording that costs more than the mana',
    description: 'A generated maze world. Without auto-restart the queue stops at the start of the new loop; with it, it plays the recording again and '
        + 'again until the Pause button is pressed.',
    testFunction: tooDear,
    category: 'Maze crossing gate',
    enabled: false,
});
