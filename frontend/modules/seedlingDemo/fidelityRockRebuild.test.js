/**
 * ⛓ SEEDLING FIDELITY ROCKREBUILD — an untagged breakable rock is back after the room is left and re-entered.
 *
 * THE GAME. `BreakableRock.check()` (`Puzzlements/BreakableRock.as`) removes a rock at build time only when
 * `tag >= 0 && !Game.checkPersistence(tag)`. L92's two rocks carry tag -1, so every `new Game(92, …)` builds them
 * whole. MEASURED on p4h (`fixtures/rock-rebuild-witness/game-rows.json`): L92's rock at tile (16,7) stops the player
 * at x 274.5, breaks, and after L92 → L87 → L92 stops the player at x 274.4 again; the control, L16's rock at (6,4)
 * (tag 3), stays gone and the player walks into its cell.
 *
 * The model kept every broken rock for the whole run. It now drops the untagged ones when the room is rebuilt
 * (`levelRun.freshVisitState`), and `rocksBroken`, the run's history, keeps them.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WAIT_AFTER_PRESS_TICKS } from './breakableRocks.js';
import { createLevelRun } from './levelRun.js';
import { atlasLevelSource } from './levelSource.js';
import { solveSegment } from './solverBot.js';
import { createRunForStaging } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = JSON.parse(readFileSync(join(HERE, 'fixtures', 'rock-rebuild-witness', 'game-rows.json'), 'utf8')).rows;
const SOURCE = atlasLevelSource();

const start = (boot) => createLevelRun({ levelSource: SOURCE, boot, noclip: false, noDamage: true,
    grants: [{ level: boot.level, items: ['sword'] }] });
const hold = (run, keys, n) => { for (let i = 0; i < n; i += 1) run.advance(new Set(keys)); };
/** One tick toward the point, each axis past `tol`; false once there. */
const toward = (run, p, tol = 1.5) => {
    const keys = [];
    if (run.state.x < p.x - tol) keys.push('right'); else if (run.state.x > p.x + tol) keys.push('left');
    if (run.state.y < p.y - tol) keys.push('down'); else if (run.state.y > p.y + tol) keys.push('up');
    if (keys.length === 0) return false;
    run.advance(new Set(keys));
    return true;
};
const goTo = (run, p) => {
    for (let i = 0; i < 300; i += 1) if (!toward(run, p)) return;
    throw new Error(`goTo (${p.x},${p.y}) in L${run.level}: stopped at (${run.state.x},${run.state.y})`);
};
/** Walk straight into the nearest teleporter that leads to `to`. */
const through = (run, to) => {
    const from = run.level;
    const d = (t) => Math.hypot(t.x + 8 - run.state.x, t.y + 8 - run.state.y);
    const door = run.world.teleporters.filter((t) => t.to === to).sort((a, b) => d(a) - d(b))[0];
    for (let i = 0; i < 300 && run.level === from; i += 1) if (!toward(run, { x: door.x + 8, y: door.y + 8 }, 0.5)) hold(run, [], 1);
    expect(run.level).toBe(to);
    hold(run, [], 40);
};
const strike = (run) => { run.advance(new Set(['primary'])); hold(run, [], WAIT_AFTER_PRESS_TICKS); };

describe('fidelity ROCKREBUILD', () => {
    it('L92\'s rock at (16,7), tag -1: broken, it opens; after L87 and back it stops the player where the game does', () => {
        const id = 'breakablerock@256,112';
        const run = start({ level: 92, x: 272, y: 112 });
        hold(run, ['left'], 40);
        expect(run.state.x).toBeCloseTo(GAME['L92-rock-16-7'].before.x, 0);
        strike(run);
        expect(run.brokenRocks.has(id)).toBe(true);
        through(run, 87);
        through(run, 92);
        expect(run.brokenRocks.has(id)).toBe(false);
        goTo(run, { x: 280, y: 120 });
        hold(run, ['left'], 60);
        expect(GAME['L92-rock-16-7'].cross.inside).toBe(false);
        expect(run.state.x).toBeGreaterThan(272);
        expect(Math.abs(run.state.x - GAME['L92-rock-16-7'].cross.x)).toBeLessThan(1);
        // the history keeps the first break, and the rock can be broken again
        expect(run.rocksBroken.map((r) => [r.level, r.id])).toEqual([[92, id]]);
        strike(run);
        expect(run.brokenRocks.has(id)).toBe(true);
        expect(run.rocksBroken.map((r) => [r.level, r.id])).toEqual([[92, id], [92, id]]);
        hold(run, ['left'], 12);
        expect(run.state.x).toBeLessThan(272);
    });

    it('control, L16\'s rock at (6,4), tag 3: after L17 and back it is still gone, as in the game', () => {
        const id = 'breakablerock@96,64';
        const run = start({ level: 16, x: 96, y: 48 });
        hold(run, ['down'], 40);
        expect(run.state.y).toBeCloseTo(GAME['L16-rock-6-4'].before.y, 0);
        strike(run);
        expect(run.brokenRocks.has(id)).toBe(true);
        goTo(run, { x: 120, y: 56 });
        through(run, 17);
        through(run, 16);
        goTo(run, { x: 104, y: 56 });
        hold(run, ['down'], 20);
        expect(GAME['L16-rock-6-4'].cross.inside).toBe(true);
        expect(run.state.y).toBeGreaterThan(66);
        expect(run.rocksBroken.map((r) => [r.level, r.id])).toEqual([[16, id]]);
    });

    it('the solver, L92 → L91 → L92 → L87 as one segment, breaks both rocks on EACH visit', () => {
        // `noDamage`: with damage on, the way back from the L91 door is refused at the spinner on the clocks tried, on
        // a FRESH visit too (no rock broken before), so that refusal is not about the rocks.
        const boot = { level: 92, x: 272, y: 128 };
        const run = createRunForStaging({
            boot, noclip: false, noDamage: true, noHazards: [], grants: [], persistence: [], despawn: [], equips: [],
            pins: ['sound', 'dead_frames'], save: { totem_parts: [], keys: [], seal_parts: [] },
            rng: { seed: 1515193484, split: true, cosmetic: 0 },
            seam: {
                items: { hasSword: true, hasGhostSword: false, hasShield: true, hasFire: true, hasWand: false,
                    hasFireWand: false, canSwim: true, hasSpear: false, hasDarkShield: false, hasDarkSuit: false,
                    hasDarkSword: false, hasFeather: true, hasTorch: true },
                beam: false, rock_set: false, hits_max: 3, time: 5259, primary: 0, secondary: 0,
                cutscene: [false, false, false, false], menu_state: 0,
            },
            inventory_slots: [0, 1],
        }, SOURCE);
        solveSegment({ run, name: 'rock-rebuild-round-trip', boot, goals: [{ x: 32, y: 144 }, { x: 240, y: 48 },
            { x: 272, y: 144 }].map((exit) => ({ kind: 'reach-exit', exit })) });
        expect(run.level).toBe(87);
        const back = run.transitions.filter((t) => (t.to_level ?? t.to) === 92).map((t) => t.t);
        expect(back.length).toBe(1);
        const ids = (rows) => rows.map((r) => r.id).sort();
        const both = ['breakablerock@176,48', 'breakablerock@256,112'];
        expect(ids(run.rocksBroken.filter((r) => r.hitTick < back[0]))).toEqual(both);
        expect(ids(run.rocksBroken.filter((r) => r.hitTick > back[0]))).toEqual(both);
    }, 60000);
});
