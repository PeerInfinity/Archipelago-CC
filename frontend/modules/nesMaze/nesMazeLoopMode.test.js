/**
 * nes-maze-rom S24 (⚖ the maintainer 2026-12-22 68f00246, 2026-12-23 105c8f91): in Loop mode a step in the NES view costs what it costs
 * in the JS view, in the same room, whoever makes it, and ends in the same place. Each row plays the same inputs, or the same queue,
 * in both views (`loopModeRig.testkit.js`) and compares what was paid, told and where it ended.
 *
 * Not the same, on purpose: the order in which a step's opened obstacle and check are told beside its mana and its crossing, so those
 * are compared without their order.
 *
 * Mutants, each red here: an exit paid after its move; a crossing paid in the room left; a step paid before the gate is asked.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { WAYS } from '../nesRom/refusedExit.testkit.js';
import { playthroughRules } from '../nesRom/sharedWorld.harness.testkit.js';
import { both, byHand, byQueue, closeRigs, cross, HAND, keepRowsInsideLevels, makeRig, ON, opens, opensAcross, OUT, paid, plain, QUEUES, rooms, seq, way, withMana } from './loopModeRig.testkit.js';

keepRowsInsideLevels();

afterEach(closeRigs);

describe('the same mana in the same rooms, and the same end', () => {
    it.each(Object.entries(HAND))('by hand: %s', async (_n, [rules, inputs, path]) => {
        const [js, nes] = await both(rules, byHand(inputs, path));
        expect(nes).toEqual(js);
    });
    it.each(Object.entries(QUEUES))('a Bot block: %s', async (_n, [rules, path]) => {
        const [js, nes] = await both(rules, byQueue(path));
        expect(nes).toEqual(js);
        expect(js.end[0]).not.toBe('A');
    });
});

describe('a refused exit or crossing is free, and by hand nothing is told of it', () => {
    it.each([
        ['an exit', opens, way(WAYS[0], 2), 'Out'],
        ['a crossing onto an exit, by the exit', opensAcross, way(WAYS[1], 2), 'Out'],
        ['a crossing onto an exit, by the line', opensAcross, way(WAYS[1], 2), 'B'],
        ['a crossing', cross, seq('S S E E E E W'), 'B'],
    ])('%s', async (_n, rules, inputs, target) => {
        const [js, nes] = await both(rules, async (r) => { r.refuse = (d) => d.targetRegion === target; await byHand(inputs, OUT)(r); });
        expect(nes).toEqual(js);
        expect(js.way.filter((l) => l.includes(`>${target}`))).toEqual([]);
    });
});

describe('the Playback Bot in Loop mode', () => {
    const far = withMana(rooms({ at: 'D' }));
    /** Its run to the check in D, with too little mana for the first loops: XP makes the steps cheaper. */
    async function botRun(view, mana, during = null) {
        const R = await makeRig(far, { view, xp: true });
        await R.enter('A');
        R.gs.setLoopModeActive(true);
        R.setMana(mana);
        const bot = R.makeBot('Spot in D', 'D');
        await bot._playLoops();
        await during?.(R);
        for (let i = 0; i < 600 && /^loop|^waiting|^playing/.test(bot.getStatus()); i++) await R.run(100);
        const out = { ...R.outcome(), status: bot.getStatus() };
        R.close();
        return out;
    }
    it('several loops, until the check is given: the same as in the JS view', async () => {
        const js = await botRun('js', 250), nes = await botRun('nes', 250);
        expect(js.end.at(-1)).toEqual(['Spot in D']);
        expect(js.end[4]).toBeGreaterThan(2);
        expect([nes.way, nes.told, nes.status, nes.errors]).toEqual([js.way, js.told, js.status, []]);
    }, 60000);
    it('the console dies in the first room: the run stops with the reason, and the queue names it', async () => {
        const nes = await botRun('nes', 1e6, async (r) => { await r.run(700); r.session().emu.frame = () => {}; });
        const why = 'the NES game does not answer. Press Reset under NES ROM';
        expect([nes.told, nes.status]).toEqual([[`BANNER Move to B in A: ${why}`], `stopped — the Bot block in A: ${why}`]);
        expect(paid(nes).length).toBeGreaterThan(0);
    });
});

describe('the Playback Bot\'s Instant, in a block the player plays', () => {
    it.each([15, 40, 80, 1e6])('a pool of %s, three times: the same as in the JS view', async (mana) => {
        const [js, nes] = await both(plain, async (r) => {
            r.queue(ON, 'manual', { mana });
            await r.run(400);
            const c = r.p.getPlaybackController();
            for (let n = 0; n < 3; n++) {
                c.walkTo({ kind: 'exit', name: { A: 'A -> B', B: 'B -> D', D: 'D -> B' }[r.p.currentRegionId] });
                c.instant();
                await r.run(3000);
                if (r.ls.isProcessing || r.p.currentRegionId !== 'A') continue;
                r.ls.startProcessing();
                await r.run(400);
            }
        });
        expect(nes).toEqual(js);
    });
});

/** The committed Seedling playthrough world, with the field it has: mana in Loop mode only. */
describe('the Seedling world', () => {
    const rules = playthroughRules(), side = rules.preset_sidecars['1'];
    const held = Object.fromEntries(Object.keys(rules.items['1']).filter((n) => n !== 'Goal').map((n) => [n, 2]));
    const wayOut = (region) => rules.regions['1'][region].exits.filter((e) => side[e.connected_region]).map((e) => [region, e.connected_region, e.name])[0];
    async function views(region, play) {
        const out = [];
        for (const view of ['js', 'nes']) {
            const R = await makeRig(rules, { view, start: region, held });
            await R.enter(region);
            await play(R);
            out.push(R.outcome());
            expect(!!R.session()).toBe(view === 'nes');
            R.close();
        }
        expect(paid(out[0]).length).toBeGreaterThan(2);
        return out;
    }
    it('its rooms have `loopModeMana`, and no `manaEnabled`', () => {
        const mazes = Object.values(side).map((s) => s.playable_payload).filter((w) => w?.tiles);
        expect([mazes.length > 0, mazes.every((w) => w.loopModeMana === true && !w.manaEnabled)]).toEqual([true, true]);
    });
    it('by hand: a block is pushed, over a line of the level and back', async () => {
        const region = 'level_40__r32c36';
        const [js, nes] = await views(region, byHand(seq('S S S S S N N N N S W E'), [wayOut(region)]));
        expect(nes).toEqual(js);
        expect(js.way.some((l) => l.startsWith('MOVE'))).toBe(true);
    }, 60000);
    it('a Bot block walks to the exit', async () => {
        const region = 'level_8__r1c6';
        const [js, nes] = await views(region, byQueue([wayOut(region)]));
        expect(nes).toEqual(js);
        expect(js.end[0]).not.toBe(region);
    }, 60000);
});
