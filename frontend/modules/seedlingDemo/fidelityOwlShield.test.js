/**
 * ⛓ fidelity OWLSHIELD (⚖ the maintainer 2027-01-02, "A") — THE SHIELD PUSHES THE OWL (`CONTACT_FIDELITY.owlShieldBump`).
 *
 * The recording is the original game's: two tries in L112 with the Dark Shield held, the Owl and the player read about every
 * third tick. ON the model is that game at every sample; OFF it leaves it at the first shove. The plain Shield and the
 * capped push have no recording here: their rows are the AS3's arithmetic (`Player.as:1691-1711`, `Enemy.as:141-181`, `:247-255`).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { CONTACT_FIDELITY_DEFAULTS, withContactFidelity } from './contactFidelity.js';
import { createFinalBoss, finalBossShieldBump } from './finalBossFight.js';
import { atlasLevelSource } from './levelSource.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { createRunForStaging } from './tapeRunner.js';

const KEY = 'owlShieldBump';
const SRC = atlasLevelSource();
const W = JSON.parse(readFileSync(new URL('./fixtures/owlshield-witness/app-dark-shield.json', import.meta.url), 'utf8'));
const keysOf = (t) => t.keys.flatMap(([k, n]) => Array.from({ length: n }, () => new Set(k ? k.split('+') : [])));

/** Play a try's keys; the samples' distance to the model, and the run. */
function play(tri, { on = true, items = {} } = {}) {
    return withContactFidelity({ [KEY]: on }, () => {
        const staging = structuredClone(tri.staging);
        Object.assign(staging.seam.items, items);
        const run = createRunForStaging(staging, SRC, { capabilities: W.capabilities, scratchPersistence: true });
        const at = new Map(tri.samples.map((s) => [s[0], s]));
        const last = Math.max(...at.keys());
        let worst = 0;
        let first = null;
        keysOf(tri).slice(0, last).forEach((held, i) => {
            run.advance(held);
            const s = at.get(i + 1);
            if (!s) return;
            const o = run.finalBosses[0];
            const d = Math.max(Math.abs(o.x - s[1]), Math.abs(o.y - s[2]), Math.abs(run.state.x - s[4]), Math.abs(run.state.y - s[5]));
            if (d > 1e-6) first ??= i + 1;
            worst = Math.max(worst, d);
        });
        return { worst, first, rows: run.ledger('shieldBumps').filter((r) => r.family === 'owl') };
    });
}

describe('OWLSHIELD — the switch', () => {
    it('ships ON and reaches the worker', () => {
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_OWL_SHIELD_BUMP');
    });
});

describe('OWLSHIELD — the recorded game, the Dark Shield', () => {
    it.each(W.tries.map((t, i) => [i + 1, t]))('try %i: ON the model is the game at every sample; OFF it leaves it at the first shove', (_, tri) => {
        const on = play(tri);
        expect(on.worst).toBeLessThan(1e-6);
        expect(on.rows.some((r) => r.hit && r.shoved)).toBe(true);
        const off = play(tri, { on: false });
        expect(off.rows).toEqual([]);
        // the next sample after the first shove
        expect(off.first).toBe(tri.samples.map((s) => s[0]).find((t) => t >= on.rows.find((r) => r.shoved).t + 1));
    }, 60000);

    it('with no Shield the key is never read: the same run ON and OFF', () => {
        const none = { hasShield: false, hasDarkShield: false };
        const [on, off] = [true, false].map((v) => play(W.tries[0], { on: v, items: none }));
        expect(on.rows).toEqual([]);
        expect(on).toEqual(off);
    }, 60000);
});

describe('OWLSHIELD — the two arms, from the source', () => {
    const owl = (over = {}) => Object.assign(createFinalBoss({ x: 100, y: 100 }), { vx: 0, vy: 0, canHit: true, hitsTimer: 0, maxForce: -1 }, over);
    const from = { force: 5, fromX: 90, fromY: 100, frozen: false };
    it('the plain Shield pushes him whole: in a barrage, a freeze, his i-frame and after the cap', () => {
        const b = owl({ canHit: false, hitsTimer: 9, maxForce: 2 });
        expect(finalBossShieldBump(b, { ...from, dark: false, frozen: true })).toEqual({ hit: false, shoved: true, force: 5 });
        expect([b.vx, b.vy]).toEqual([5, 0]);
    });
    it('the Dark Shield hits: capped by maxForce, no damage and no i-frame', () => {
        const b = owl({ maxForce: 2 });
        expect(finalBossShieldBump(b, { ...from, dark: true })).toEqual({ hit: true, shoved: true, force: 2 });
        expect([b.vx, b.hits, b.hitsTimer]).toEqual([2, 0, 0]);
    });
    it('a barrage and a freeze swallow the dark hit; inside his i-frame the dark shield is the plain one', () => {
        for (const [b, frozen] of [[owl({ canHit: false }), false], [owl(), true]]) {
            expect(finalBossShieldBump(b, { ...from, dark: true, frozen }).shoved).toBe(false);
            expect(b.vx).toBe(0);
        }
        const b = owl({ hitsTimer: 5, maxForce: 2 });
        expect(finalBossShieldBump(b, { ...from, dark: true })).toEqual({ hit: false, shoved: true, force: 5 });
    });
    it('dying, he is a Solid: nothing', () => {
        const b = owl({ destroy: true });
        expect(finalBossShieldBump(b, { ...from, dark: false }).shoved).toBe(false);
        expect(b.vx).toBe(0);
    });
});
