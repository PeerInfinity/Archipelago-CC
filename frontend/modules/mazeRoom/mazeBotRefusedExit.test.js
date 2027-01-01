/**
 * No way back to the exit the bot wants (⚖ the maintainer 2026-12-29, 5a2fafdc), with the real Playback Bot, maze panel and NES view
 * on the Seedling playthrough maze with two rules loosened ON PURPOSE: the ways back up Level 89's waterfall ask for one Progressive
 * Swim, and the room asks for two. From the Feather's place the bot wants a way that is not there. It
 * restarts and walks round, once. The bounds and the cases without a Restart: `playbackBot/refusedExit.test.js`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { doorInto, regions, rules, staysOnLanding } from './playthroughMaze.testkit.js';

const rigs = [];
afterEach(() => { for (const R of rigs.splice(0)) R.close(); closeRigs(); });

const FEATHER = 'Level 089 - Feather', BEYOND = 'Level 090 - Chest', TOP = 'level_89__r1c10', LEDGE = 'level_89__r6c10', FALL = 'level_89__r1c15', BEFORE = 'level_91__r4c1';
const START = regions.Menu.exits[0];
const door = (from, to) => ({ sourceRegion: from, targetRegion: to, exitName: regions[from].exits.find((e) => e.connected_region === to).name });
const BACK = door(LEDGE, FALL).exitName, ON = door(TOP, FALL).exitName;
/** The playthrough with those two rules loosened (`loose`), and its items shuffled as far as it matters here: the Feather is not the second Swim. */
function shuffled({ menu = true, loose = true } = {}) {
    const world = structuredClone(rules);
    const at = world.regions['1'][Object.keys(regions).find((r) => regions[r].locations.some((l) => l.name === FEATHER))].locations.find((l) => l.name === FEATHER);
    expect(at.item.name).toBe('Progressive Swim');
    at.item = { ...at.item, name: 'Seal' };
    const ups = world.regions['1'][LEDGE].exits.filter((e) => [TOP, FALL].includes(e.connected_region));
    expect(ups).toHaveLength(2);
    if (loose) for (const up of ups) {
        expect(up.access_rule).toEqual({ rule: 'Has', args: { item_name: 'Progressive Swim', count: 2 } });
        up.access_rule = { rule: 'Has', args: { item_name: 'Progressive Swim' } };
    }
    if (!menu) delete world.exporter['1'].return_to_menu;
    return world;
}
/** The Menu panel's Restart in a world that starts in a maze (`mazeMenuRestart.js`). */
const restart = (R, go) => {
    go({ sourceRegion: R.gs.getCurrentRegion(), targetRegion: 'Menu', exitName: null, fromReset: true });
    R.p.endWalkForRestart();
    go({ sourceRegion: 'Menu', targetRegion: START.connected_region, exitName: START.name });
    return { mode: 'world', target: 'Menu' };
};
async function atLevel89(view, { world = shuffled(), shut = false, loop = false } = {}) {
    const R = await botInMaze({ view, start: BEFORE, world, held: { ...allItems(), 'Progressive Swim': 1 }, goals: [FEATHER, BEYOND], restart, loop });
    rigs.push(R);
    await R.come(door(BEFORE, TOP));
    const { controller } = R;
    if (shut) R.bot._getActiveController = () => ({ ...controller, walkTo: (t) => (t.name === ON ? false : controller.walkTo(t)) });
    return R;
}
const ended = (R) => R.has(BEYOND) || /^(error|blocked|finished)/.test(R.bot.getStatus());

describe.each(['js', 'nes'])('%s view: below the waterfall with one Swim', (view) => {
    it.each(['Instant', 'Play', 'Step'])('%s: the Feather, one Restart, and round to the chest beyond', async (how) => {
        const R = await atLevel89(view);
        let held = null;
        const again = R.bot._restart;
        R.bot._restart = () => { held = structuredClone(R.snap); const out = again(); expect(R.snap).toEqual(held); return out; };
        if (how === 'Instant') void R.bot.instant(); else if (how === 'Play') void R.bot.play(60);
        for (let i = 0; how === 'Step' && i < 3000 && !ended(R); i += 1) { void R.bot.step(); await R.run(200); }
        await R.until(() => ended(R), 400000);
        expect([R.has(FEATHER), R.has(BEYOND), R.bot.getRouteStats().restarts, R.errors]).toEqual([true, true, 1, []]);
        expect(held.checkedLocations).toEqual([FEATHER]);
        expect(R.bot.getLog().filter((l) => /restarting/.test(l))).toEqual([expect.stringContaining(`restarting (no walk from ${LEDGE}) → `)]);
        const way = R.way(), from = way.findIndex((l) => l.includes('>Menu'));
        expect([way[from + 1], way.slice(from).includes(`MOVE ${TOP}>${FALL}`)]).toEqual([`MOVE Menu>${START.connected_region}`, true]);
    }, 240000);
});

it('the way on from the top is shut for good (the rules as they are): one Restart, then the stop, and Play tries once more', async () => {
    const R = await atLevel89('js', { world: shuffled({ loose: false }), shut: true });
    for (const restarts of [1, 2]) {
        void R.bot.instant();
        await R.run(100); // the last run's end is still on the line
        await R.until(() => ended(R) && R.gs.getCurrentRegion() === TOP, 200000);
        expect([R.bot.getRouteStats().restarts, R.has(BEYOND), R.bot.getStatus()]).toEqual([restarts, false,
            `error: ${TOP}: the bot cannot walk to exit "${ON}" — no way there from here`]);
    }
}, 240000);

it('a world without a way back to the menu: today\'s stop, word for word', async () => {
    const R = await atLevel89('js', { world: shuffled({ menu: false }) });
    void R.bot.instant();
    await R.until(() => ended(R));
    expect([R.bot.getRouteStats().restarts, R.bot.getStatus()]).toEqual([0,
        `error: ${LEDGE} has no tile for exit "${BACK}" — the router picked a target the substrate cannot reach`]);
}, 60000);

it.each([['the bot sent there', false], ['a Bot block of the queue', true]])('Loop mode, %s: refused as ever, no Restart and no new loop', async (_name, queued) => {
    const R = await atLevel89('js', { loop: true });
    R.controller.walkTo({ kind: 'location', name: FEATHER });
    R.controller.instant();
    await R.until(() => R.has(FEATHER));
    const restarted = vi.spyOn(R.bot, '_restart'), loops = R.gs.loopResetCount;
    if (queued) R.queue([[LEDGE, FALL, BACK]], 'bot');
    else {
        R.gs.setLoopModeActive(true);
        R.bot._syncCurrentRegion();
        R.bot.walkToLocation(BEYOND);
    }
    await R.run(20000);
    expect([R.gs.isLoopModeActive, restarted.mock.calls.length, R.gs.loopResetCount, R.gs.getCurrentRegion()]).toEqual([true, 0, loops, LEDGE]);
    if (!queued) expect(R.bot.getStatus()).toMatch(/has no tile for exit/);
}, 60000);

it.each(['js', 'nes'])('%s view: a gate that refuses the exit keeps its own word, and there is no Restart', async (view) => {
    const FROM = 'level_92__r4c2', R = await botInMaze({ view, start: FROM, held: allItems(), goals: [FEATHER], restart });
    rigs.push(R);
    await R.come(door(FROM, 'level_91__r1c9')); // Level 91 is two parts at its drill: in from here, out from BEFORE
    R.p._exitGate = () => () => 'the gate is shut';
    const failed = vi.spyOn(R.bot, 'onWalkFailed');
    void R.bot.play(60);
    await R.until(() => ended(R));
    expect([R.bot.getRouteStats().restarts, R.gs.getCurrentRegion(), R.bot.getStatus()]).toEqual([0, BEFORE, expect.stringMatching(/^error: .*the gate is shut/)]);
    expect(failed.mock.calls.map(([d]) => d.noPath)).toEqual([undefined]);
}, 60000);

/** Level 84 is a hole of exits, and the player stands on its middle (`staysOnLanding`): with the rules of the others unmet there is no way to the one the bot wants. */
it.each(['js', 'nes'])('%s view: the walker takes the exit and finds no way to it: one Restart, and the stop', async (view) => {
    const HOLE = 'level_84__r2c4', DOOR = doorInto(HOLE), world = staysOnLanding(rules, HOLE), below = regions[HOLE].exits.find((e) => e.connected_region === 'level_85').name;
    for (const e of world.regions['1'][HOLE].exits) if (e.name !== below) e.access_rule = { rule: 'Has', args: { item_name: 'Goal' } };
    const GOAL = Object.values(regions).flatMap((r) => r.locations).map((l) => l.name).find((n) => /^Level 071 - /.test(n) && !/flag/.test(n));
    const R = await botInMaze({ view, world, start: DOOR.sourceRegion, goals: [GOAL], held: allItems(), restart });
    rigs.push(R);
    await R.come(DOOR);
    const failed = vi.spyOn(R.bot, 'onWalkFailed');
    void R.bot.instant();
    await R.until(() => ended(R) || R.has(GOAL), 200000);
    expect([R.bot.getRouteStats().restarts, R.bot.getStatus(), R.errors]).toEqual([1, `error: ${HOLE}: the bot cannot walk to exit "${below}" — no way there from here`, []]);
    expect(failed.mock.calls.every(([d]) => d.noPath === true)).toBe(true);
}, 240000);
