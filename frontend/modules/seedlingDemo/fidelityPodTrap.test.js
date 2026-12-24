/**
 * ⛓ SEEDLING FIDELITY PODTRAP — `CONTACT_FIDELITY.blockStopsOnSandTrap`: a live sand trap stops a pushed block, as in the
 * game. The key ships OFF.
 *
 * GAME ROWS: `fixtures/podtrap-witness/<shape>.json` (p4g, vanilla set, two fresh pages per shape,
 * `probe-seedling-podtrap.mjs --record`); the shapes are `fidelityPodTrap.js`.
 * MUTANTS THIS FILE KILLS: the trap dropped at the blow instead of at the end of "die"; the trap kept after its removal;
 * the row asked of the trap's damage state alone (an untouched trap has none).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS } from './contactFidelity.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { BLOCK_SWEEP_UNSEEN, PODTRAP_PAGE, PODTRAP_SHAPES, comparePodTrap, podTrapShape, replayPodTrap } from './fidelityPodTrap.js';
import { createLevelRun } from './levelRun.js';
import { ROLES } from './levelWorld.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETS = l25Sets(join(HERE, '../../..'));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures/podtrap-witness', `${name}.json`), 'utf8'));
const against = (name, on) => {
    const s = podTrapShape(name);
    const rec = recording(name);
    const model = replayPodTrap(s, SETS.vanillaSource, { [s.key]: on });
    return { s, rec, model, diff: comparePodTrap(rec, model.rows) };
};
const shapesOf = (key) => PODTRAP_SHAPES.filter((s) => s.key === key).map((s) => [s.name]);
const SAME = { player: [], hits: [], blocks: [], pods: [], owl: [] };
const KEYS = { blockStopsOnSandTrap: 'SEEDLING_BLOCK_STOPS_ON_SAND_TRAP' };

describe('PODTRAP — the keys and the recordings', () => {
    it('the keys are the last ones, OFF, and their env names are in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.slice(-Object.keys(KEYS).length)).toEqual(Object.keys(KEYS));
        for (const [key, env] of Object.entries(KEYS)) {
            expect([key, CONTACT_FIDELITY_DEFAULTS[key]]).toEqual([key, globalThis.process?.env?.[env] === '1']);
            expect(SOLVER_ENV_NAMES).toContain(env);
        }
    });
    it.each(PODTRAP_SHAPES.map((s) => [s.name]))('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const s = podTrapShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([PODTRAP_PAGE, SETS.vanilla.set_id, 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: s.tape().tick_count }, (_, i) => i + 1));
    });
    it.each(PODTRAP_SHAPES.map((s) => [s.name]))('%s, ON: the game at every tick', (name) => {
        const { rec, model, diff } = against(name, true);
        expect(model.error).toBe(null);
        expect(diff).toEqual({ compared: rec.tape.tick_count, ...SAME });
    });
});

describe('PODTRAP — `blockStopsOnSandTrap`', () => {
    /** The game's block of a shape, by the column it never leaves, per tick. */
    const blockY = (s, rec) => {
        const x = Number(s.block.slice(s.block.indexOf('@') + 1).split(',')[0]);
        return rec.samples.map((r) => ({ t: r.t, y: r.bodies.find((b) => b.cls === 'PushableBlock' && b.x === x).y }));
    };
    const trapAt = (s, r) => r.bodies.find((b) => b.cls === 'SandTrap'
        && `sandtrap@${b.x - 8},${b.y - 8}` === s.trap) ?? null;

    it.each(shapesOf('blockStopsOnSandTrap'))('%s, OFF: right up to the first pixel into the trap, then the block goes on', (name) => {
        const { s, model, diff } = against(name, false);
        expect(model.error).toBe(null);
        const [tx, ty] = s.trap.slice(s.trap.indexOf('@') + 1).split(',').map(Number);
        const into = model.rows.findIndex((r) => r.blocks.some((b) => b.id === s.block
            && b.x < tx + 16 && b.x + 16 > tx && b.y < ty + 16 && b.y + 16 > ty));
        expect(into).toBeGreaterThan(0);
        expect(diff.blocks[0]).toBe(into);
        expect(Math.min(diff.player[0], into)).toBe(into);
    });
    it.each([['trap-below', 'above', 16], ['trap-above', 'below', -16]])('%s: the block ends against the trap, on its %s side', (name, _side, gap) => {
        const { s, rec } = against(name, true);
        const trap = trapAt(s, rec.samples.at(-1));
        expect(trap.y - 8 - blockY(s, rec).at(-1).y).toBe(gap);
    });
    it('a dying trap still stops the block, and the block starts on the tick after the trap is gone', () => {
        const { s, rec } = against('trap-dies', true);
        const dying = rec.samples.filter((r) => trapAt(s, r)?.anim === 'die').map((r) => r.t);
        const gone = rec.samples.find((r) => trapAt(s, r) === null).t;
        const ys = blockY(s, rec);
        expect(dying.length).toBeGreaterThan(0);
        expect(gone).toBe(dying.at(-1) + 1);
        const moved = ys.find((r) => r.y !== ys[0].y).t;
        expect([gone, gone + 1]).toContain(moved);
    });
    it('at rest against a trap that dies, the block stays until the player leans on it again', () => {
        const { s, rec } = against('trap-dies-at-rest', true);
        const gone = rec.samples.find((r) => trapAt(s, r) === null).t;
        const ys = blockY(s, rec);
        expect(ys.find((r) => r.y !== ys[0].y).t).toBeGreaterThan(gone + 1);
    });
    it('the other enemies a block goes through are the listed ones, room by room', () => {
        const found = {};
        for (let n = 0; n < SETS.vanilla.rooms.length; n += 1) {
            if (!SETS.vanillaSource(n).entities.some((e) => e.type.startsWith('pushableblock'))) continue;
            const run = createLevelRun({ levelSource: SETS.vanillaSource, boot: { level: n, x: 16, y: 16 }, noclip: false,
                noDamage: false, roles: ROLES });
            const seen = run.blockSweepBodyIds('block');
            const names = run.world.combat.enemies.filter((e) => !['Spinner', 'SandTrap'].includes(e.as3)
                && !seen.has(`${e.tag}@${e.x},${e.y}`)).map((e) => e.as3);
            if (names.length) found[n] = [...new Set(names)].sort();
        }
        expect(found).toEqual(BLOCK_SWEEP_UNSEEN);
    });
});
