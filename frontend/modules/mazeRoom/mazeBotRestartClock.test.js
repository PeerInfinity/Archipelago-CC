/**
 * Play where only a Restart helps, with the real Playback Bot and maze panel (⚖ the maintainer 2026-12-26, 0fb7430f and 7ee268d2):
 * the walker makes no step before the bot has given it a target, and then goes the bot's way alone. A walker with a clock and no
 * target plays the room by itself: under Instant it had been through three other rooms before the bot's first target came.
 *
 * Mutant, red here: Play starts the clock whether a target stands or not.
 */
import { afterEach, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { everyone, regions, rules } from './playthroughMaze.testkit.js';

const START = regions.Menu.exits[0].connected_region, STUCK = 'level_0__r2c13', GOAL = 'Level 086 - Chest', GOAL_ROOM = 'level_86';
const world = { ...rules, exporter: { 1: { return_to_menu: true } }, start_regions: { 1: ['Menu'] } };
const offs = [];
afterEach(() => { for (const off of offs.splice(0)) off(); closeRigs(); });

/** The graph's walks; none leads out of STUCK. */
function findPathWithExits(from, to) {
    if (from === STUCK) return null;
    const queue = [[{ region: from, exitUsed: null }]], seen = new Set([from]);
    for (const path of queue) {
        const here = path.at(-1).region;
        if (here === to) return { steps: path, length: path.length - 1 };
        for (const e of regions[here].exits) if (!seen.has(e.connected_region)) { seen.add(e.connected_region); queue.push([...path, { region: e.connected_region, exitUsed: e.name }]); }
    }
    return null;
}

const CASES = ['js', 'nes'].flatMap((view) => [true, false].flatMap((reset) => [true, false].flatMap((skip) => ['Instant', 'Play', 'Step'].map((how) => [view, how, skip ? 'on' : 'off', reset ? 'after a Reset' : 'after a walk', reset, skip]))));
it.each(CASES)('%s view, %s, "Skip the menu" %s, %s: no step before the first target, then the bot\'s way only', async (view, how, _s, _r, reset, skip) => {
    const R = await makeRig(world, { view, start: START });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => ({ locations: new Map(), regions: new Map(Object.entries(regions)) }));
    await R.enter(STUCK);
    const controller = R.p.getPlaybackController(), early = [];
    if (!reset) {
        expect(regions[STUCK].exits.some((e) => controller.walkTo({ kind: 'exit', name: e.name }) !== false)).toBe(true);
        controller.stop();
    }
    let given = false;
    const bot = new PlaybackBotUI({
        getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: [GOAL] }],
        getStaticData: () => ({ regions: new Map(Object.entries(regions)) }), getRulesJson: () => world, pathFinder: { findPathWithExits },
        getActiveController: () => ({ ...controller, walkTo: (t) => { given = true; return controller.walkTo(t); } }),
        isLoopModeActive: () => false, getCurrentRegion: () => R.gs.getCurrentRegion(),
        stateManagerProxy: { pingWorker: () => new Promise((r) => setTimeout(r, how === 'Instant' ? 40 : 700)), getLatestStateSnapshot: () => ({ checkedLocations: [...R.snap.checkedLocations] }) },
        restart: () => {
            R.move({ sourceRegion: R.gs.getCurrentRegion(), targetRegion: 'Menu', exitName: null, fromReset: true });
            R.p.endWalkForRestart();
            if (skip) R.move({ sourceRegion: 'Menu', targetRegion: START, exitName: 'GameStart' });
            return { mode: 'world', target: 'Menu' };
        },
        publish: (event, d) => { if (event === 'user:regionMove') R.move(d); },
    });
    const told = (d) => bot.onRegionMove({ sourceRegion: d.oldRegion, targetRegion: d.newRegion });
    eventBus.subscribe('gameState:regionChanged', told, 'test');
    offs.push(() => eventBus.unsubscribe('gameState:regionChanged', told, 'test'), () => bot.stop());
    if (reset) bot.reset();
    bot.setInstant(how === 'Instant');
    R.log.length = 0;
    const go = () => (how === 'Step' ? bot.step() : bot.play());
    const until = async (cond, ms) => { for (let i = 0; i < ms / 20 && !cond(); i++) { await R.run(20); if (!given && R.gs.getCurrentRegion() === START) early.push(everyone(R)[0]); } };
    void go();
    await until(() => given || (how === 'Step' && R.gs.getCurrentRegion() === (skip ? START : 'Menu')), 5000);
    if (how === 'Step') await R.run(1500);
    const home = everyone(R)[0];
    if (how === 'Step') {
        // the Restart was the step: the player has not moved since
        const { x, y } = R.p.world.sharedWorld.entrances[START];
        if (skip) expect(home).toBe(`${START} ${x},${y}`);
        expect(R.gs.getCurrentRegion()).toBe(skip ? START : 'Menu');
        for (let i = 0; i < 80 && !R.snap.checkedLocations.length; i++) { void go(); await R.run(900); }
    } else await until(() => R.snap.checkedLocations.length > 0, 20000);
    expect(new Set(early).size).toBeLessThanOrEqual(1);
    const way = R.log.filter((l) => /^(MOVE|CHECK)/.test(l)).map((l) => l.replace(/^MOVE (\S+?)>(\S+).*/, '$1>$2'));
    expect([way, R.errors]).toEqual([[`${STUCK}>Menu`, `Menu>${START}`, `${START}>${GOAL_ROOM}`, `CHECK ${GOAL}`], []]);
}, 60000);
