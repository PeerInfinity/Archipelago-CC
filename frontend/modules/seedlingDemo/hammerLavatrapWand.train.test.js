/**
 * seedlingDemo/hammerLavatrapWand.train — ⛓ hammer-phase LAVATRAP-WAND (`LAVATRAP_WAND`, ON), the three-trap room from
 * the survey's own boot. OFF: refused at the first trap. ON with `placedGrenadeLeavesCount` OFF: every trap is shot dead from
 * outside every live trap's reach with no hit, and the ask then stops where the room's kill-lock is asked for, inside the
 * page's 640 units (the placed grenade is never counted out). Both ON, the shipped default: solved with the same budget,
 * and the plan played on a fresh run takes no hit and leaves by the lock. With no blade the runners reach the stands:
 * refused by name.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { withContactFidelity } from './contactFidelity.js';
import { askRoom, bootRun, playPlan } from './hammerLavatrapWandRows.js';
import { ENEMY_CLASSES } from './combat.js';
import { LAVATRAP_WAND_TRIES } from './solverBot.js';

describe('LAVATRAP_WAND — the three-trap room', () => {
    let on;
    const grenade = (count, fn) => withContactFidelity({ placedGrenadeLeavesCount: count }, fn);
    beforeAll(() => { on = grenade(false, () => askRoom(78)); }, 120000);

    it('OFF: refused at a lava trap', () => {
        expect(askRoom(78, { on: false }).answer.message).toMatch(/proximity-hazard:lavatrap .*No strategy row exists/);
    });

    it('ON, the grenade kept in the count: each pass kills every trap once, six presses each, and the refusal is the kill-lock\'s', () => {
        const ids = bootRun(78).world.combat.enemies.filter((e) => e.tag === 'lavatrap').map((e) => `${e.tag}@${e.x},${e.y}`);
        expect(ids.length).toBe(3);
        expect(on.rows.length % ids.length).toBe(0);
        for (let i = 0; i < on.rows.length; i += ids.length) {
            expect(on.rows.slice(i, i + ids.length).map((r) => r.trap).sort()).toEqual([...ids].sort());
        }
        for (const r of on.rows) expect([r.verdict, r.shots]).toEqual(['killed', ENEMY_CLASSES.lavatrap.kill.hits / 0.5]);
        expect(on.answer.ok).toBe(false);
        expect(on.answer.work).toBeLessThanOrEqual(640);
        expect(on.answer.message).toMatch(/kill work order/);
        expect(on.answer.message).not.toMatch(/lavatrap/);
    });

    it('both ON: solved with the page\'s budget, and the plan takes no hit, kills every trap and leaves by the lock', () => {
        const both = grenade(true, () => askRoom(78));
        expect(both.answer.message ?? null).toBe(null); // asked with 640 units: a later pass may be cut there, the plan in hand stands
        const played = grenade(true, () => playPlan(both));
        expect([played.hits, played.deaths]).toEqual([0, 0]);
        expect(played.crossed).not.toBe(null);
        expect([...played.traps.values()].every((t) => t.goneAt !== null)).toBe(true);
    }, 120000);

    it('ON with no blade: a stand a runner reaches or closes on is refused, rewound and the next one tried, to the bound', () => {
        const a = askRoom(78, { items: { hasSword: false, hasDarkSword: false, hasSpear: false } });
        expect(a.answer.ok).toBe(false);
        expect(a.answer.message).toMatch(/no safe stand to shoot a lava trap from/);
        expect(a.rows.length % LAVATRAP_WAND_TRIES).toBe(0);
        expect(new Set(a.rows.map((r) => r.verdict))).toEqual(new Set(['refused']));
        expect(new Set(a.rows.map((r) => r.t))).toEqual(new Set([0]));
        expect(a.rows.some((r) => /the player was HIT/.test(r.why))).toBe(true);
        expect(a.rows.some((r) => /has no strike for it/.test(r.why))).toBe(true);
    });
});
