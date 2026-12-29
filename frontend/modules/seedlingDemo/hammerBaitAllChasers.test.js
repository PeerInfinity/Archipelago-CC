/**
 * SEEDLING HAMMER-PHASE L6-BAIT — `BAIT_ALL_CHASERS`: a bait is read for every chaser in the room.
 *
 * The room is Level 6 as the atlas has it (two Bobs, three tiles of water in the middle row), and small edits of it:
 * lava for the water, another class for a Bob, a third Bob, a wall. Every expectation is a property of the run itself:
 * the stance the derivation offers is WALKED and WAITED at on a real run, and the bodies the run still holds and the
 * hits it billed are read there.
 */
import { describe, expect, it } from 'vitest';

import { atlasLevelSource } from './levelSource.js';
import { tileTypeForColumn } from '../flashPanel/seedlingSemantics.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { loadTape } from './fixtures/index.js';
import { ENEMY_CLASSES } from './combat.js';
import { DEFAULT_TOLERANCE, chooseHeld, hasArrived } from './botDriverV1.js';
import {
    BAIT_ALL_CHASERS, BAIT_ALL_CHASERS_DEFAULT, BAIT_FORECAST, deriveBaitStance, terrainKillsTag,
    withBaitAllChasers, withBaitForecast,
} from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { ANYTIME_PASSES, liveOf, replayTape, solveAnytime } from './jsRuntimeSolver.js';

const atlas = atlasLevelSource();
const WATER = 1;
const LAVA = 17;
const columnOf = (t) => { let c = 0; while (tileTypeForColumn(c) !== t) c += 1; return c; };
/** Level 6 with `edit` applied to a copy of its record; every other level as it is. */
const roomWith = (edit) => (n) => {
    if (n !== 6) return atlas(n);
    const r = structuredClone(atlas(n));
    edit(r);
    return r;
};
const plain = roomWith(() => {});
const lavaForWater = (r) => {
    for (const t of r.layers[0].tiles) if (tileTypeForColumn(t[2] / 16) === WATER) t[2] = columnOf(LAVA) * 16;
};
const bobs = (r) => r.entities.filter((e) => e.type === 'bob');
const NO_ITEMS = Object.fromEntries(['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasShield', 'hasDarkShield', 'hasFire',
    'hasWand', 'hasFireWand', 'canSwim', 'hasFeather', 'hasSpear', 'hasDarkSuit', 'hasTorch'].map((k) => [k, false]));
/** Level 6's own arrival from Level 7 (the east stairs); `EAST` below is the one from Level 5. */
const staging = (boot = { x: 208, y: 32 }) => ({ boot: { level: 6, ...boot }, noclip: false, noDamage: false, noHazards: [],
    grants: [], persistence: [], despawn: [], equips: [], pins: ['dead_frames', 'sound'],
    save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { seed: 0, split: false, cosmetic: 0, fp: 1 },
    seam: { items: { ...NO_ITEMS, hitsMax: 3 }, time: 4800, primary: 0 }, inventory_slots: [] });
const EAST = { x: 32, y: 16 };

const ask = (on, source, id) => withBaitAllChasers(on, () => {
    const run = createRunForStaging(staging(), source);
    return deriveBaitStance(run, run.entities('chasers').find((c) => c.id === id), new Set(), { tolerance: DEFAULT_TOLERANCE });
});

/** Walk a real run to `stance` and stand `ticks` there: the bodies left, the hits billed, each body's last tick. */
function stand(source, stance, ticks, st = staging()) {
    const run = createRunForStaging(st, source);
    const gone = new Map();
    const step = (keys) => {
        const before = run.entities('chasers').map((c) => c.id);
        run.advance(keys);
        const now = new Set(run.entities('chasers').map((c) => c.id));
        for (const id of before) if (!now.has(id)) gone.set(id, run.ticksCompleted);
    };
    for (let i = 0; i < 400 && !hasArrived(run.state, stance, DEFAULT_TOLERANCE); i += 1) {
        step(new Set(chooseHeld(run.state, stance, DEFAULT_TOLERANCE)));
    }
    const arrivedAt = run.ticksCompleted;
    for (let i = 0; i < ticks; i += 1) step(new Set());
    return { left: run.entities('chasers').map((c) => c.id), hits: run.playerHits.length, gone, arrivedAt };
}

describe('the switch', () => {
    it('is named in the worker env channel, follows its default, and `withBaitAllChasers` restores it', () => {
        const env = globalThis.process?.env?.SEEDLING_BAIT_ALL_CHASERS;
        expect(BAIT_ALL_CHASERS_DEFAULT).toBe(true);
        expect(BAIT_ALL_CHASERS.enabled).toBe(env !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_BAIT_ALL_CHASERS');
        const before = BAIT_ALL_CHASERS.enabled;
        withBaitAllChasers(!before, () => expect(BAIT_ALL_CHASERS.enabled).toBe(!before));
        expect(BAIT_ALL_CHASERS.enabled).toBe(before);
    });
    it('OFF answers with none of the new fields, and with `BAIT_FORECAST` OFF it reads nothing', () => {
        expect(ask(false, plain, 'bob@96,16').forecast).not.toHaveProperty('left');
        const line = (on) => withBaitForecast(false, () => ask(on, plain, 'bob@96,16'));
        expect(line(true)).toEqual(line(false));
    });
});

describe('Level 6 going west, no weapon: two chasers, one of which gets round the water', () => {
    const off = ask(false, plain, 'bob@96,16');
    const on = ask(true, plain, 'bob@96,16');
    it('OFF: at its stance the other Bob is still alive when the bait is done, and reaches the player', () => {
        const at = stand(plain, off.stance, off.ticks + 120);
        expect(at.gone.has('bob@96,16')).toBe(true);
        expect(at.left).toEqual(['bob@112,48']);
        expect(at.hits).toBeGreaterThan(0);
    });
    it('ON: at its stance both drown inside the wait, unhit', () => {
        expect(on.stance).not.toEqual(off.stance);
        expect(on.forecast.left).toEqual([]);
        const at = stand(plain, on.stance, on.ticks);
        expect(at.left).toEqual([]);
        expect(at.hits).toBe(0);
    });
    it('the forecast\'s removal tick is the run\'s own, give or take the fade\'s fencepost', () => {
        const at = stand(plain, on.stance, on.ticks);
        expect(Math.abs(at.gone.get('bob@96,16') - at.arrivedAt - on.forecast.removedAt)).toBeLessThanOrEqual(1);
    });
    it('a chaser its class keeps alive on that ground is not drowned: no stance removes both, and today\'s stays', () => {
        const source = roomWith((r) => { lavaForWater(r); bobs(r)[1].type = 'lavarunner'; });
        expect(terrainKillsTag('lavarunner', LAVA)).toBe(false);
        const o = ask(false, source, 'bob@96,16');
        const n = ask(true, source, 'bob@96,16');
        expect(n.stance).toEqual(o.stance);
        expect(n.ticks).toBe(o.ticks);
        expect(n.forecast.left).toEqual(['lavarunner@112,48']);
    });
    it('…and with two Bobs the lava is the water', () => {
        const n = ask(true, roomWith(lavaForWater), 'bob@96,16');
        expect(n.stance).toEqual(on.stance);
        expect(stand(roomWith(lavaForWater), n.stance, n.ticks)).toMatchObject({ left: [], hits: 0 });
    });
});

describe('which chasers count as left', () => {
    it('one that drowns AFTER the baited body does not', () => {
        const source = roomWith((r) => { r.entities.push({ type: 'bob', x: 112, y: 16 }); });
        const n = ask(true, source, 'bob@112,48');
        const at = stand(source, n.stance, n.ticks + 200);
        expect(at.gone.get('bob@96,16')).toBeGreaterThan(at.gone.get('bob@112,48'));
        expect(n.forecast.left).toEqual([]);
        expect(n.stance).not.toEqual(ask(false, source, 'bob@112,48').stance);
        expect(at).toMatchObject({ left: [], hits: 0 });
    });
    it('one that stands on ground that kills only the others does', () => {
        const source = roomWith((r) => { lavaForWater(r); Object.assign(bobs(r)[1], { type: 'lavarunner', x: 112, y: 32 }); });
        const run = createRunForStaging(staging(), source);
        const runner = run.entities('chasers').find((c) => c.tag === 'lavarunner');
        expect(run.world.nearestWalkableTile(runner.x, runner.y).t).toBe(LAVA);
        for (let i = 0; i < 60; i += 1) run.advance(new Set());
        expect(run.entities('chasers').map((c) => c.id)).toContain(runner.id);
        expect(ask(true, source, 'bob@96,16').forecast.left).toEqual([runner.id]);
    });
    it('one outside its class\'s range, that never wakes, does not', () => {
        const source = roomWith((r) => { Object.assign(bobs(r)[1], { x: 48, y: 48 }); });
        const o = ask(false, source, 'bob@96,16');
        const n = ask(true, source, 'bob@96,16');
        expect(Math.hypot(56 - o.stance.x, 56 - o.stance.y)).toBeGreaterThan(ENEMY_CLASSES.bob.aggro.range);
        expect(n.forecast.left).toEqual([]);
        expect(n.stance).toEqual(o.stance);
    });
    it('one a wall pins inside its range does, and today\'s stance stays where no other removes it', () => {
        const source = roomWith((r) => {
            for (const t of r.layers[0].tiles) if (t[0] === 13) t[2] = 48;
            Object.assign(bobs(r)[1], { x: 224, y: 32 });
            r.entities = r.entities.filter((e) => e.type !== 'stairsup');
        });
        const boot = { x: 184, y: 32 };
        const pinned = (on) => withBaitAllChasers(on, () => {
            const run = createRunForStaging(staging(boot), source);
            return deriveBaitStance(run, run.entities('chasers').find((c) => c.id === 'bob@96,16'), new Set(), { tolerance: DEFAULT_TOLERANCE });
        });
        const o = pinned(false);
        const n = pinned(true);
        expect(o.stance).not.toBe(null);
        expect(n.forecast.left).toEqual(['bob@224,32']);
        expect(n.stance).toEqual(o.stance);
    });
    it('a stance whose own walk meets the bodies is not taken instead of the first one', () => {
        // a second Bob on the player's side of the water: only stances past the bodies remove it, and none is reached clear
        const source = roomWith((r) => { Object.assign(bobs(r)[1], { x: 208, y: 16 }); });
        const o = ask(false, source, 'bob@96,16');
        const n = ask(true, source, 'bob@96,16');
        expect(n.forecast.left).toEqual(['bob@208,16']);
        expect(n.stance).toEqual(o.stance);
    });
    it('the scan keeps its cap, and a lone chaser is offered the stance it was', () => {
        expect(BAIT_FORECAST.maxPreviews).toBe(32);
        const source = roomWith((r) => { r.entities = r.entities.filter((e) => !(e.type === 'bob' && e.x === 112)); });
        const { forecast: { left, ...f }, ...n } = ask(true, source, 'bob@96,16');
        expect(left).toEqual([]);
        expect({ ...n, forecast: f }).toEqual(ask(false, source, 'bob@96,16'));
    });
});

describe('Level 16, seven Bobs: it chooses between baits and never makes one', () => {
    const at16 = (boot, items) => {
        const st = staging();
        return { ...st, boot: { level: 16, ...boot }, seam: { ...st.seam, items: { ...st.seam.items, ...items } } };
    };
    it('where the baited-body reading offers no stance, the answer is its refusal, word for word', () => {
        const at = (on) => withBaitAllChasers(on, () => {
            const run = createRunForStaging(at16({ x: 32, y: 64 }, { hasFire: true }), atlas);
            return deriveBaitStance(run, run.entities('chasers').find((c) => c.id === 'bob@16,16'), new Set(),
                { tolerance: DEFAULT_TOLERANCE, dashMode: 'all' });
        });
        expect(at(false).stance).toBe(null);
        expect(at(false).forecastRejected.length).toBeGreaterThan(0);
        expect(at(true)).toEqual(at(false));
    });
    it('a stance taken instead of the first is waited at for the whole forecast, so a drive that dashes there and '
        + 'arrives early still sees the body go', () => {
        const st = { ...stagingFromTape(loadTape('r9-solve-15')), boot: { level: 16, x: 232, y: 88 } };
        const at = (on) => withBaitAllChasers(on, () => {
            const run = createRunForStaging(st, atlas);
            return deriveBaitStance(run, run.entities('chasers').find((c) => c.id === 'bob@208,32'), new Set(),
                { tolerance: DEFAULT_TOLERANCE, dashMode: 'all' });
        });
        const n = at(true);
        expect(n.stance).not.toEqual(at(false).stance);
        const walked = stand(atlas, n.stance, 200, st);
        expect(walked.arrivedAt).toBeGreaterThan(0);
        // the removal, from the walk's first tick: what the wait lasts if the arrival costs nothing
        expect(n.ticks).toBeGreaterThanOrEqual(walked.gone.get('bob@208,32'));
    });
});

describe('Level 6 solved, both ways, with nothing in hand', () => {
    const solve = (on, boot, exit) => withBaitAllChasers(on, () => {
        const st = staging(boot);
        const live = liveOf(replayTape({ staging: structuredClone(st), perTick: [], levelSource: atlas, scratchPersistence: true,
            equips: new Map(), capabilities: null }));
        return solveAnytime({ staging: st, perTick: [], live, solverGoal: { kind: 'reach-exit', exit }, name: 'l6-bait',
            scratchPersistence: true, equips: null, budgetWork: 640, levelSource: atlas }, { passes: ANYTIME_PASSES });
    });
    it('west: OFF refuses, ON crosses unhit', () => {
        expect(solve(false, undefined, { x: 32, y: 0 }).ok).toBe(false);
        const r = solve(true, undefined, { x: 32, y: 0 });
        expect(r.ok).toBe(true);
        expect(r.plan.modelHits).toMatchObject({ hits: 0, deaths: 0 });
    }, 60000);
    it('east: solved OFF and ON, unhit, and ON is no longer', () => {
        const [o, n] = [false, true].map((on) => solve(on, EAST, { x: 224, y: 32 }));
        expect([o.ok, n.ok]).toEqual([true, true]);
        expect(n.plan.modelHits).toMatchObject({ hits: 0, deaths: 0 });
        expect(n.plan.solution.length).toBeLessThanOrEqual(o.plan.solution.length);
    }, 60000);
});
