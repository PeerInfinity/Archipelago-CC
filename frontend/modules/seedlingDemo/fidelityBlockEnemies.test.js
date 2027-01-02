/**
 * ⛓ SEEDLING FIDELITY BLOCKENEMIES — `CONTACT_FIDELITY.blockStopsOnOtherEnemies`: a pushed block stops at a wallflyer, a
 * dark trap, a turret and a placed grenade, as in the game. The key ships ON; each row
 * names its arm.
 *
 * GAME ROWS: `fixtures/blockenemies-witness/<shape>.json` (p4g, two fresh pages per shape,
 * `probe-seedling-podtrap.mjs --table=blockenemies --record`); the shapes are `fidelityBlockEnemies.js`.
 * MUTANTS THIS FILE KILLS: an enemy dropped at the blow instead of at its removal; a flyer dropped on its removal tick; a
 * falling grenade that stops the block; a hanging one that does not; the dark trap asked by `blockStopsOnSandTrap`, or a
 * sand trap by this key.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { arrivalStaging } from './fidelityArrival.js';
import {
    BLOCKENEMIES_PAGE, BLOCKENEMIES_SHAPES, BLOCKENEMIES_WITNESS_DIR, blockEnemiesSet, blockEnemiesShape, blockEnemiesSource,
    bodiesIn, compareBlockEnemies, replayBlockEnemies,
} from './fidelityBlockEnemies.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { podTrapShape, replayPodTrap } from './fidelityPodTrap.js';
import { solveSegment } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { createRunForStaging } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const KEY = 'blockStopsOnOtherEnemies';
const SAND = 'blockStopsOnSandTrap';
const ENV = 'SEEDLING_BLOCK_STOPS_ON_OTHER_ENEMIES';
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', BLOCKENEMIES_WITNESS_DIR, `${name}.json`), 'utf8'));
const against = (name, over) => {
    const s = blockEnemiesShape(name);
    const rec = recording(name);
    const model = replayBlockEnemies(s, blockEnemiesSource(SETS.vanilla, s), over);
    return { s, rec, model, diff: compareBlockEnemies(rec, model.rows) };
};
/** The block of a shape, in a recorded sample. */
const blockIn = (r) => bodiesIn(r, 'PushableBlock', 'PushableBlockSpear')[0];
const SAME = { player: [], hits: [], blocks: [], flyers: [], grenades: [] };
/** The grenade a block holds down in the game, which the model lets bounce: this key's known difference. */
const HELD = 'grenade-lands';
const played = BLOCKENEMIES_SHAPES.filter((s) => !s.gameOnly).map((s) => s.name);
const matched = played.filter((n) => n !== HELD).map((n) => [n]);
/** The one shape where the block must NOT stop. */
const FALLS = 'grenade-falls';

describe('BLOCKENEMIES — the key and the recordings', () => {
    it('the key stands before `treeLeftMidBurn`, ON, and its env name is in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.at(-16)).toBe(KEY);
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(globalThis.process?.env?.[ENV] !== '0');
        expect(SOLVER_ENV_NAMES).toContain(ENV);
    });
    it.each(BLOCKENEMIES_SHAPES.map((s) => [s.name]))('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const s = blockEnemiesShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([BLOCKENEMIES_PAGE, expectedId('vanilla', rec.set_id, rec.stream, (set) => blockEnemiesSet(set, s)), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: s.tape().tick_count }, (_, i) => i + 1));
    });
});

describe('BLOCKENEMIES — the model against the game', () => {
    it.each(matched)('%s, ON: the game at every tick', (name) => {
        const { rec, model, diff } = against(name, { [KEY]: true });
        expect(model.error).toBe(null);
        expect(diff).toEqual({ compared: rec.tape.tick_count, ...SAME });
    });
    it.each(matched.filter(([n]) => n !== FALLS))('%s, OFF: the block goes on where the game\'s has stopped', (name) => {
        const { rec, model, diff } = against(name, { [KEY]: false });
        expect(model.error).toBe(null);
        const first = diff.blocks[0];
        const before = rec.samples[first - 2];
        expect(blockIn(rec.samples[first - 1])).toMatchObject({ x: blockIn(before).x, y: blockIn(before).y });
        for (const k of ['player', 'hits', 'flyers', 'grenades']) expect([k, (diff[k][0] ?? Infinity) >= first]).toEqual([k, true]);
    });
    it('a falling grenade never stops the block, on either arm', () => {
        for (const on of [true, false]) expect(against(FALLS, { [KEY]: on }).diff.blocks).toEqual([]);
        const fell = recording(FALLS).samples.filter((r) => bodiesIn(r, 'Grenade').some((g) => !g.collidable));
        expect(fell.some((r) => {
            const [g] = bodiesIn(r, 'Grenade');
            const b = blockIn(r);
            return g.x + 3 > b.x && g.x - 3 < b.x + 16 && g.y + 3 > b.y && g.y - 3 < b.y + 16;
        })).toBe(true);
    });
    it.each([['flyer-dies', 'WallFlyer'], ['trap-dies', 'DarkTrap'], ['turret-dies', 'Turret']])('%s: the dying enemy still stops the block, which moves on the tick after it is gone', (name, cls) => {
        const { rec } = against(name, { [KEY]: true });
        const start = bodiesIn(rec.samples[0], cls).length;
        const gone = rec.samples.find((r) => bodiesIn(r, cls).length < start).t;
        const at = blockIn(rec.samples[gone - 1]);
        const next = blockIn(rec.samples[gone]);
        expect(blockIn(rec.samples[gone - 2])).toMatchObject({ x: at.x, y: at.y });
        expect(Math.abs(next.x - at.x) + Math.abs(next.y - at.y)).toBeGreaterThan(0);
    });
    it('known difference: a block stops the last bounce of a grenade that lands inside it in the game only; the rest is the game\'s', () => {
        const { rec, diff } = against(HELD, { [KEY]: true });
        const landed = rec.samples.findIndex((r, i) => i > 0 && bodiesIn(r, 'Grenade')[0]?.collidable && !bodiesIn(rec.samples[i - 1], 'Grenade')[0]?.collidable) + 1;
        const gone = rec.samples.find((r) => bodiesIn(r, 'Grenade').length === 0).t;
        // from the landing to the removal, by its resting place alone; the block, the player and the hits are the game's
        expect([diff.grenades[0], diff.grenades.length]).toEqual([landed, gone - landed]);
        expect({ ...diff, grenades: [] }).toEqual({ compared: rec.tape.tick_count, ...SAME });
    });
    it('L63 as shipped, by the Ghost Sword: the landed grenade turns the block back, and the model refuses the swing by name', () => {
        const { rec, model } = against('grenade-shipped', { [KEY]: true });
        const xs = rec.samples.map((r) => blockIn(r).x);
        const furthest = Math.max(...xs);
        const turn = rec.samples[xs.lastIndexOf(furthest)];
        const [g] = bodiesIn(turn, 'Grenade');
        expect(furthest).toBeGreaterThan(xs[0]);
        expect([g.collidable, furthest + 16]).toEqual([true, g.x - 3]);
        expect(xs.at(-1)).toBe(xs[0]);
        expect(model.error.message).toContain('does not carry for a ghost swing');
    });
});

describe('BLOCKENEMIES — neither block key does the other\'s work', () => {
    const blocksOf = (rows) => JSON.stringify(rows.map((r) => r.blocks));
    it.each(matched)('%s: `blockStopsOnSandTrap` changes nothing, alone or beside this key', (name) => {
        const run = (over) => blocksOf(against(name, over).model.rows);
        expect(run({ [SAND]: true, [KEY]: false })).toBe(run({ [SAND]: false, [KEY]: false }));
        expect(run({ [SAND]: true, [KEY]: true })).toBe(run({ [SAND]: false, [KEY]: true }));
    });
    it.each([['trap-below'], ['trap-dies']])('a sand trap (%s): this key changes nothing, alone or beside `blockStopsOnSandTrap`', (name) => {
        const run = (over) => blocksOf(replayPodTrap(podTrapShape(name), SETS.vanillaSource, over).rows);
        expect(run({ [SAND]: false, [KEY]: true })).toBe(run({ [SAND]: false, [KEY]: false }));
        expect(run({ [SAND]: true, [KEY]: true })).toBe(run({ [SAND]: true, [KEY]: false }));
        expect(run({ [SAND]: true, [KEY]: false })).not.toBe(run({ [SAND]: false, [KEY]: false }));
    });
});

describe('BLOCKENEMIES — a solve whose push meets a flyer', () => {
    /** L22 with a button at `at` and its lock in the east corridor: the solver parks the block on the button. */
    const solve = (at, on) => withContactFidelity({ [KEY]: on }, () => {
        const V = SETS.vanillaSource;
        const add = [{ type: 'button', ...at, attrs: { tset: '0' } }, { type: 'lock', x: 160, y: 64, attrs: { tset: '0', tag: '0' } }];
        const room = { ...V(22), entities: [...V(22).entities.filter((e) => e.type !== 'bob'), ...add] };
        const levelSource = (n) => (n === 22 ? room : V(n));
        const staging = arrivalStaging({ level: 22, x: 96, y: 32 });
        const run = createRunForStaging(staging, levelSource);
        try {
            const out = solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { x: 192, y: 64 } }], name: 'blockenemies', boot: staging.boot,
                forkRun: () => createRunForStaging(staging, levelSource) });
            return { level: run.level, keys: out.perTick.map((h) => [...h].join('+')), refusal: null };
        } catch (e) {
            return { level: run.level, keys: null, refusal: e.message };
        }
    });
    it('OFF the plan parks the block in the flyer; ON the shove refuses by name, never a silent plan', () => {
        const at = { x: 64, y: 80 };
        expect(solve(at, false)).toMatchObject({ level: 29, refusal: null });
        const on = solve(at, true);
        expect([on.level, on.keys]).toEqual([22, null]);
        expect(on.refusal).toContain('something stopped it in the last tile');
    });
    it('a push that meets no flyer has the same plan on both arms', () => {
        const at = { x: 64, y: 64 };
        const off = solve(at, false);
        expect(off).toMatchObject({ level: 29, refusal: null });
        expect(solve(at, true)).toEqual(off);
    });
});
