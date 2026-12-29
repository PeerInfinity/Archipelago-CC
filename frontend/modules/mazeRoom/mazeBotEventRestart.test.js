/**
 * The Bot opens what the way needs, then plans again, with a Restart where needed (⚖ the maintainer 2026-12-29, 66902cd4): the real
 * Playback Bot, maze panel and NES view on the committed Seedling playthrough maze with two staircases swapped in the copy. The bounds
 * and the cases where nothing changes: `playbackBot/eventFirst.test.js`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { LOCK_FIRST, POCKET, swapDoors } from './swapDoors.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { doorInto, regions, rules } from './playthroughMaze.testkit.js';

const rigs = [];
afterEach(() => { for (const R of rigs.splice(0)) R.close(); closeRigs(); });

const START = regions.Menu.exits[0], LOCK = 'L20 flag 4: lock@32,80 cleared';
const GOAL = regions.level_17.locations.find((l) => l.event_kind !== 'game_state').name;
const restart = (R, go) => {
    go({ sourceRegion: R.gs.getCurrentRegion(), targetRegion: 'Menu', exitName: null, fromReset: true });
    R.p.endWalkForRestart();
    go({ sourceRegion: 'Menu', targetRegion: START.connected_region, exitName: START.name });
    return { mode: 'world', target: 'Menu' };
};
async function inThePocket(view, { menu = true, swapped = true } = {}) {
    const world = structuredClone(rules);
    if (swapped) swapDoors(world, ...LOCK_FIRST);
    if (!menu) delete world.exporter['1'].return_to_menu;
    const R = await botInMaze({ view, start: doorInto(POCKET).sourceRegion, world, held: allItems({ events: false }), goals: [GOAL], restart });
    rigs.push(R);
    await R.come(doorInto(POCKET));
    expect(R.gs.getCurrentRegion()).toBe(POCKET);
    return R;
}
const ended = (R) => R.has(GOAL) || /^(error|blocked|finished)/.test(R.bot.getStatus());

describe.each(['js', 'nes'])('%s view', (view) => {
    it.each(['the run', 'a click'])('%s: one Restart, Level 20\'s lock, and Level 17', async (how) => {
        const R = await inThePocket(view);
        if (how === 'the run') void R.bot.instant();
        else {
            R.bot.setInstant(true);
            expect(R.bot.sendByClick({ kind: 'location', name: GOAL, regionName: 'level_17' })).toEqual({ ok: true });
        }
        // ⚠ A click in the NES view gets into the location's room and not to the location, without this slice too: here it counts as there.
        const there = () => (how === 'a click' && view === 'nes' ? R.gs.getCurrentRegion() === 'level_17' : R.has(GOAL));
        await R.until(() => there() || ended(R), 400000);
        expect([R.has(LOCK), there(), R.bot.getRouteStats().restarts, R.errors]).toEqual([true, true, 1, []]);
        expect(R.way().slice(0, 2)).toEqual([`MOVE ${POCKET}>Menu reset`, `MOVE Menu>${START.connected_region}`]);
        expect(R.way().findIndex((l) => l.includes(LOCK))).toBeGreaterThan(1);
    }, 240000);
});

it('a world without a way back to the menu: today\'s stop, word for word, and the player has not moved', async () => {
    const R = await inThePocket('js', { menu: false });
    void R.bot.instant();
    await R.until(() => ended(R));
    expect([R.bot.getStatus(), R.way()]).toEqual([`error: no path from ${POCKET} to level_17`, []]);
}, 60000);

it('the committed staircases: the same goal, by one Restart as before', async () => {
    const R = await inThePocket('js', { swapped: false });
    void R.bot.instant();
    await R.until(() => ended(R), 400000);
    expect([R.has(GOAL), R.bot.getRouteStats().restarts]).toEqual([true, 1]);
}, 240000);
