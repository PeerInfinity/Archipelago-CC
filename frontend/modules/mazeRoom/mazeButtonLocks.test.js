/**
 * AUTOMATIC WALKS THROUGH A LOCK THAT A BUTTON OPENS (⚖ the maintainer 2026-12-26, cdfe0790): the Playback Bot, a Loops block and
 * Explore get through Seedling's Level 20 (a button that stays down) and out of Level 71's button corner (a lock that is open only
 * while the button is pressed). The real panel, walker and queue on the committed Seedling playthrough maze, in the JS view and in
 * the NES view with its ROM. In Level 82 a walk that went round such a lock goes through it now.
 *
 * Mutant, red here: `plansByStates` without the buttons.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { closeRigs, keepRowsInsideLevels, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import { playthroughRules } from '../nesRom/sharedWorld.harness.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { plansByStates } from './mazeAutopather.js';
import { latchCells } from './mazeRoomEngine.js';
import { WAREHOUSE } from './tileArrival.fixture.js';

keepRowsInsideLevels();

afterEach(closeRigs);

const rules = playthroughRules(), regions = rules.regions['1'];
const ITEMS = Object.fromEntries(Object.entries(rules.items['1']).filter(([n]) => n !== 'Goal').map(([n, i]) => [n, i.max_count ?? 9]));
const exitOf = (from, to) => regions[from].exits.find((e) => e.connected_region === to).name;

/** The player in `region` with every item; the latching buttons' events only when `pressedBefore`. */
async function rigIn(view, region, pressedBefore) {
    const events = [];
    const probe = await makeRig(rules, { view: 'js', start: region });
    await probe.enter(region);
    for (const { entry } of latchCells(probe.p.world)) if (entry.latch.event) events.push(entry.latch.event);
    probe.close();
    const held = Object.fromEntries(Object.entries(ITEMS).filter(([n]) => pressedBefore || !events.includes(n)));
    const R = await makeRig(rules, { view, start: region, held });
    // an exit into another part resolves through the world's own data
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => ({ locations: new Map(), regions: new Map(Object.entries(regions)) }));
    await R.enter(region);
    return Object.assign(R, { events });
}

const L20 = ['level_20__r1c4', 'level_20__r3c1'], L71 = ['level_71__r11c7', 'level_71__r0c6'];
/** [from, to, was the button pressed in an earlier visit] */
const WALKS = [[...L20, false], [...L20, true], [L20[1], L20[0], true], [...L71, false]];

describe.each(['js', 'nes'])('%s view', (view) => {
    describe.each(WALKS)('%s to %s, the button pressed in an earlier visit: %s', (from, to, before) => {
        it('the Playback Bot\'s walk', async () => {
            const R = await rigIn(view, from, before);
            const c = R.p.getPlaybackController();
            expect(c.walkTo({ kind: 'exit', name: exitOf(from, to) })).not.toBe(false);
            c.play(20);
            for (let i = 0; i < 100 && R.gs.getCurrentRegion() !== to; i++) await R.run(200);
            expect([R.gs.getCurrentRegion(), R.p.currentRegionId, R.where().split(' ')[0], R.errors]).toEqual([to, to, to, []]);
        }, 60000);

        it('a block of the Loops queue', async () => {
            const R = await rigIn(view, from, before);
            R.queue([[from, to, exitOf(from, to)]], 'bot');
            for (let i = 0; i < 100 && R.gs.getCurrentRegion() !== to; i++) await R.run(200);
            expect([R.gs.getCurrentRegion(), R.p.currentRegionId, R.where().split(' ')[0], R.errors]).toEqual([to, to, to, []]);
        }, 60000);
    });
});

/** Explore by its button in `region`, to its end; the cells seen. */
async function explore(R, region) {
    R.p.fogEnabled = true;
    await R.enter(region);
    R.p._onExploreButtonClick();
    expect(R.p._directExploreActive).toBe(true);
    for (let i = 0; i < 600 && R.p._directExploreActive; i++) await R.run(200);
    return R.p.seenTilesByRegion.get(R.p._seenSetKey());
}

describe('Explore', () => {
    // one part of each level that has a button and is planned by states for nothing else
    const world = (region) => WAREHOUSE.get(region).world;
    const rooms = [...new Map(Object.keys(regions).filter((r) => WAREHOUSE.has(r)).reverse().map((r) => [world(r), r]))]
        .filter(([w]) => w.buttons.size > 0 && plansByStates(w) && !plansByStates({ ...w, buttons: new Map() })).map(([, r]) => [r]);
    it('there are such levels', () => expect(rooms.map(([r]) => r.split('__')[0])).toEqual(expect.arrayContaining(['level_20', 'level_71'])));
    it.each(rooms)('%s: ends, with nothing left to see', async (region) => {
        const R = await rigIn('js', region, false);
        await explore(R, region);
        expect([R.p._directExploreActive, R.p.message, R.errors]).toEqual([false, 'Explore complete: no reachable un-seen tiles.', []]);
    }, 60000);

    it.each([L20, L71])('%s: sees what lies behind the lock (%s), and ends', async (from, to) => {
        const R = await rigIn('js', from, false);
        const seen = await explore(R, from);
        const { x, y } = R.p.world.sharedWorld.entrances[to];
        expect([R.p._directExploreActive, R.p.message, seen.has(`${x},${y}`), R.errors]).toEqual([false, 'Explore complete: no reachable un-seen tiles.', true, []]);
    }, 60000);
});

describe.each(['js', 'nes'])('%s view: a walk that was possible before goes the short way now', (view) => {
    it('Level 82: over the button and through the lock beside it, which is open only from there', async () => {
        const R = await rigIn(view, 'level_82', false);
        const c = R.p.getPlaybackController(), path = [];
        expect(c.walkTo({ kind: 'tile', region: 'level_82', x: 12, y: 13 })).not.toBe(false);
        c.play(20);
        for (let i = 0; i < 1000 && path.at(-1) !== 'level_82 12,13'; i++) {
            await R.run(20);
            if (path.at(-1) !== R.where()) path.push(R.where());
        }
        await R.run(500); // the panel takes over the ROM's last step
        const { x, y } = R.p.state.player_pos;
        expect([path.slice(-3), `${x},${y}`, R.errors]).toEqual([['level_82 12,15', 'level_82 12,14', 'level_82 12,13'], '12,13', []]);
    }, 60000);
});

describe('what a Loops block pays for the walk that presses the button', () => {
    it.each(['js', 'nes'])('%s view: each step costs a step of the part it is made in, the one onto the button too; the button is told once', async (view) => {
        const [from, to] = L20;
        const paidBy = async (before) => {
            const R = await rigIn(view, from, before);
            vi.spyOn(R.gs, 'getRegionXP').mockImplementation(() => ({ level: 0, xp: 0, xpForNextLevel: 100 })); // XP makes later steps cheaper
            R.queue([[from, to, exitOf(from, to)]], 'bot');
            for (let i = 0; i < 100 && R.gs.getCurrentRegion() !== to; i++) await R.run(200);
            const costs = centralRegistry.getPublicFunction('loops', 'getCostDataManager')(), { sharedWorld, longestShortestPath } = R.p.world;
            const step = Object.fromEntries(sharedWorld.regions.map((r) => [r, costs.getRegionCost(r) / longestShortestPath]));
            expect(Object.values(step)).not.toContain(costs.getLocationCost());
            const out = { step, event: R.events[0], to: R.gs.getCurrentRegion(), pays: R.log.filter((l) => l.startsWith('PAY')).map((l) => l.split(' ')).map(([, mana, , region]) => [region, Number(mana)]), told: R.log.filter((l) => /^(OPEN|CHECK|AGAIN)/.test(l)) };
            R.close();
            return out;
        };
        const first = await paidBy(false), later = await paidBy(true);
        expect([first.to, later.to]).toEqual([to, to]);
        for (const { step, pays } of [first, later]) for (const [region, mana] of pays) expect([region, mana]).toEqual([region, step[region]]);
        expect([first.told, later.told]).toEqual([[`OPEN ${first.event}`], []]);
        expect(first.pays.length).toBeGreaterThan(later.pays.length);
    }, 60000);
});
