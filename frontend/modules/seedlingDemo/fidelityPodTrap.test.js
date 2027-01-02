/**
 * ⛓ SEEDLING FIDELITY PODTRAP — `CONTACT_FIDELITY.blockStopsOnSandTrap`: a live sand trap stops a pushed block, as in the
 * game; `podHoldsPlayer`: a pod closes on the player, holds them and hurts them. Both keys ship ON (⚖ the maintainer 2026-12-25).
 *
 * GAME ROWS: `fixtures/podtrap-witness/<shape>.json` (p4g, vanilla set, two fresh pages per shape,
 * `probe-seedling-podtrap.mjs --record`); the shapes are `fidelityPodTrap.js`.
 * MUTANTS THIS FILE KILLS: the trap dropped at the blow instead of at the end of "die"; the trap kept after its removal;
 * the row asked of the trap's damage state alone (an untouched trap has none); the pod's hit without its hold; the
 * hold or the hit dropped while the Owl's intro is up; the pods asked only while the Owl is there.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { BLOCK_STOP_CLASSES, BLOCK_SWEEP_UNSEEN, PODTRAP_PAGE, PODTRAP_SHAPES, comparePodTrap, podTrapShape, replayPodTrap } from './fidelityPodTrap.js';
import { createLevelRun } from './levelRun.js';
import { ROLES } from './levelWorld.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures/podtrap-witness', `${name}.json`), 'utf8'));
const against = (name, on) => {
    const s = podTrapShape(name);
    const rec = recording(name);
    const model = replayPodTrap(s, SETS.vanillaSource, { [s.key]: on });
    return { s, rec, model, diff: comparePodTrap(rec, model.rows) };
};
const shapesOf = (key) => PODTRAP_SHAPES.filter((s) => s.key === key).map((s) => [s.name]);
const SAME = { player: [], hits: [], blocks: [], pods: [], owl: [] };
const KEYS = { blockStopsOnSandTrap: 'SEEDLING_BLOCK_STOPS_ON_SAND_TRAP', podHoldsPlayer: 'SEEDLING_POD_HOLDS_PLAYER' };

describe('PODTRAP — the keys and the recordings', () => {
    it('the keys are in their place, ON, and their env names are in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.slice(CONTACT_FIDELITY_KEYS.indexOf('blockStopsOnSandTrap'))).toEqual([...Object.keys(KEYS), 'blockStopsOnOtherEnemies', 'treeLeftMidBurn', 'lockFlagsEarned', 'rockFallPlayerHitTimer', 'pickupSpanDrillIceTurret', 'pickupTextClock', 'lavaTrapTongue', 'pickupTextlessHitTimer', 'freezeIceTimer', 'freezeSwordWindow', 'arrowTrapBlockLag', 'fireWandUse', 'plainFirePush', 'plainWeaponFreeze', 'plainWeaponRoomEnd', 'pickupTouchRelease']);
        for (const [key, env] of Object.entries(KEYS)) {
            expect([key, CONTACT_FIDELITY_DEFAULTS[key]]).toEqual([key, true]);
            expect(SOLVER_ENV_NAMES).toContain(env);
        }
    });
    it.each(PODTRAP_SHAPES.map((s) => [s.name]))('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const s = podTrapShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([PODTRAP_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: s.tape().tick_count }, (_, i) => i + 1));
    });
    it.each(PODTRAP_SHAPES.map((s) => [s.name]))('%s, ON: the game at every tick', (name) => {
        const { rec, model, diff } = against(name, true);
        expect(model.error).toBe(null);
        // A room built again after a death lists the Owl for its first tick, before his own `check()` removes him.
        const rebuilt = rec.samples.filter((r, i) => i > 0 && r.hits < rec.samples[i - 1].hits
            && r.bodies.some((b) => b.cls === 'FinalBoss' && b.anim === '')).map((r) => r.t);
        expect(diff).toEqual({ compared: rec.tape.tick_count, ...SAME, owl: rebuilt });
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
        expect(moved).toBe(gone + 1);
    });
    it('at rest against a trap that dies, the block stays until the player leans on it again', () => {
        const { s, rec } = against('trap-dies-at-rest', true);
        const gone = rec.samples.find((r) => trapAt(s, r) === null).t;
        const ys = blockY(s, rec);
        expect(ys.find((r) => r.y !== ys[0].y).t).toBeGreaterThan(gone + 1);
    });
    it('with every key on, the enemies a block still goes through are the listed ones, room by room', () => {
        const found = {};
        for (let n = 0; n < SETS.vanilla.rooms.length; n += 1) {
            if (!SETS.vanillaSource(n).entities.some((e) => e.type.startsWith('pushableblock'))) continue;
            const run = createLevelRun({ levelSource: SETS.vanillaSource, boot: { level: n, x: 16, y: 16 }, noclip: false,
                noDamage: false, roles: ROLES });
            const seen = run.blockSweepBodyIds('block');
            const names = run.world.combat.enemies.filter((e) => !Object.hasOwn(BLOCK_STOP_CLASSES, e.as3)
                && !seen.has(`${e.tag}@${e.x},${e.y}`)).map((e) => e.as3);
            if (names.length) found[n] = [...new Set(names)].sort();
        }
        expect(found).toEqual(BLOCK_SWEEP_UNSEEN);
    });
});

describe('PODTRAP — `podHoldsPlayer`', () => {
    /** The recorded ticks a pod shut on the player: closed on the tick before, and the player at its own point. */
    const heldTicks = (rec) => {
        const at = new Map(rec.stream.map(([t, , x, y]) => [t, { x, y }]));
        return rec.samples.filter((r, i) => i > 0 && rec.samples[i - 1].pods.some((p) => p.anim === 'closed'
            && p.x === at.get(r.t).x && p.y === at.get(r.t).y)).map((r) => r.t);
    };
    const hitTicks = (rec) => rec.samples.filter((r, i) => r.hits > (rec.samples[i - 1]?.hits ?? 0)).map((r) => r.t);

    it.each(shapesOf('podHoldsPlayer'))('%s, OFF: the model leaves the game', (name) => {
        const { model, diff } = against(name, false);
        expect(diff.pods.length + diff.player.length).toBeGreaterThan(0);
        if (model.error) expect(model.error.message).toContain('pod');
    });
    it('the level data has pods in one room only', () => {
        const rooms = SETS.vanilla.rooms.map((_, n) => n).filter((n) => SETS.vanillaSource(n).entities.some((e) => e.type === 'pod'));
        expect(rooms).toEqual([...new Set(PODTRAP_SHAPES.filter((s) => s.key === 'podHoldsPlayer').map((s) => s.boot.level))]);
    });
    it('pod-held: held keys move nobody out, and a heart goes each time the i-frames end', () => {
        const { rec } = against('pod-held', true);
        const held = heldTicks(rec);
        const hits = hitTicks(rec);
        expect(held).toEqual(Array.from({ length: rec.tape.tick_count - held[0] + 1 }, (_, i) => held[0] + i));
        expect(hits[0]).toBe(held[0]);
        expect(hits.length).toBeGreaterThan(2);
        expect(new Set(hits.slice(1).map((t, i) => t - hits[i])).size).toBe(1);
    });
    it('pod-intro: the player is held and hurt while his intro is up', () => {
        const { s, rec } = against('pod-intro', true);
        const tap = s.runs.slice(0, 2).reduce((n, [, k]) => n + k, 0);
        const held = heldTicks(rec);
        expect(held[0]).toBeLessThan(tap);
        expect(hitTicks(rec)[0]).toBe(held[0]);
        expect(rec.samples[tap - 1].bodies.find((b) => b.cls === 'FinalBoss').anim).toBe('');
    });
    it('the pods the solver must not walk into are the same hazards on both arms', () => {
        const hazards = [true, false].map((on) => withContactFidelity({ podHoldsPlayer: on }, () => {
            const run = createLevelRun({ levelSource: SETS.vanillaSource, boot: { level: 112, x: 112, y: 160 }, noclip: false,
                noDamage: false, roles: ROLES });
            return JSON.stringify(run.world.proximityHazards.filter((h) => h.cls.type === 'Pod'));
        }));
        expect(JSON.parse(hazards[0]).length).toBe(SETS.vanillaSource(112).entities.filter((e) => e.type === 'pod').length);
        expect(hazards[0]).toBe(hazards[1]);
    });
});
