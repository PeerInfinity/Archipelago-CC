/**
 * seedlingDemo/hammerLavatrapWand.test — ⛓ hammer-phase LAVATRAP-WAND (`LAVATRAP_WAND`, ON): a lava trap that bars the
 * way is shot dead from outside its reach.
 *   - the switch ships ON, is read from `SEEDLING_LAVATRAP_WAND`, rides the solver-env channel, and its with-wrapper
 *     restores it; its functions hold no level and no coordinate;
 *   - OFF: the survey's own ask for the one-trap room refuses with the table's sentence; ON: it is solved inside the
 *     page's 640 units, and the plan played on a fresh run takes no hit, never enters the trap's reach, and lands exactly
 *     the hits the trap has;
 *   - ON with no wand, and with a wall on every line to the trap: refused, the reason named; with the Dark Suit the
 *     answer is the OFF one (the tongue is a ferry), also where the planner names the trap.
 * The three-trap room is `hammerLavatrapWand.train.test.js`.
 */
import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import {
    LAVATRAP_WAND, LAVATRAP_WAND_COUNTS, LAVATRAP_WAND_DEFAULT, lavaTrapStands, resetLavaTrapWandCounts, withLavaTrapWand,
} from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { ENEMY_CLASSES } from './combat.js';
import { withLavaTrapFerry } from './lavaTrapFerry.js';
import { WALL, askRoom, bootRun, playPlan } from './hammerLavatrapWandRows.js';

const SOURCE = readFileSync(new URL('./solverBot.js', import.meta.url), 'utf8');
const REACH = ENEMY_CLASSES.lavatrap ? bootRun(77).world.proximityHazards.find((h) => h.tag === 'lavatrap').disc.r : null;
const answerOf = ({ answer }) => JSON.stringify([answer.ok, answer.work, answer.message ?? null,
    answer.ok ? answer.plan.solution.map((k) => [...k]) : null, answer.ok ? [...answer.plan.equipsAt] : null]);

describe('LAVATRAP_WAND — the switch', () => {
    it('ships ON, read from SEEDLING_LAVATRAP_WAND, and is a name the solver-env channel carries', () => {
        expect(LAVATRAP_WAND_DEFAULT).toBe(true);
        expect(LAVATRAP_WAND.enabled).toBe(globalThis.process?.env?.SEEDLING_LAVATRAP_WAND !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_LAVATRAP_WAND');
    });

    it('its with-wrapper sets it inside and restores it after, also on a throw; the counts reset', () => {
        const was = LAVATRAP_WAND.enabled;
        expect(withLavaTrapWand(!was, () => LAVATRAP_WAND.enabled)).toBe(!was);
        expect(() => withLavaTrapWand(!was, () => { throw new Error('x'); })).toThrow('x');
        expect(LAVATRAP_WAND.enabled).toBe(was);
        LAVATRAP_WAND_COUNTS.rows.push({});
        resetLavaTrapWandCounts();
        expect(LAVATRAP_WAND_COUNTS).toEqual({ rows: [] });
    });

    it('its functions name no level and no placement', () => {
        const from = SOURCE.indexOf('const lavaTrapBars');
        const body = SOURCE.slice(from, SOURCE.indexOf('\n}\n', SOURCE.indexOf('function execLavaTrap(', from)));
        expect(body.length).toBeGreaterThan(2000);
        expect(body).not.toMatch(/level\s*===\s*\d|@\d+,\d+|\b(77|78)\b/);
    });
});

describe('LAVATRAP_WAND — the one-trap room, the survey\'s own boot', () => {
    let off;
    let on;
    beforeAll(() => {
        off = askRoom(77, { on: false });
        on = askRoom(77);
    }, 60000);

    it('OFF: refused with the table\'s own sentence, and nothing of the verb ran', () => {
        expect(off.answer.ok).toBe(false);
        expect(off.answer.message).toMatch(/proximity-hazard:lavatrap .*No strategy row exists for this obstacle\./);
        expect(off.rows).toEqual([]);
    });

    it('ON: solved inside 640 units; played fresh, 0 hits, never inside a live trap\'s reach', () => {
        expect(on.answer.ok, on.answer.message).toBe(true);
        expect(on.answer.work).toBeLessThanOrEqual(640);
        const p = playPlan(on);
        expect([p.hits, p.deaths]).toEqual([0, 0]);
        expect(p.crossed).toBe(78);
        expect(p.near).toBeGreaterThanOrEqual(REACH);
        for (const t of p.traps.values()) expect(t.goneAt).not.toBeNull();
    });

    it('ON: a dead trap is not shot again: the presses are the hits it has, and it offers no stand once gone', () => {
        const need = ENEMY_CLASSES.lavatrap.kill.hits / 0.5;
        for (const r of on.rows) expect([r.verdict, r.shots]).toEqual(['killed', need]);
        const p = playPlan(on);
        expect(p.shots.filter((s) => p.traps.has(s.id)).length).toBe(need);
    });

    it('the stands are in line, outside the reach, and shoot at the trap', () => {
        const run = bootRun(77);
        const stands = lavaTrapStands(run);
        expect(stands.length).toBeGreaterThan(0);
        const [disc] = run.world.proximityHazards.filter((h) => h.tag === 'lavatrap').map((h) => h.disc);
        for (const s of stands) {
            expect(Math.hypot(s.x - disc.x, s.y - disc.y)).toBeGreaterThan(REACH);
            expect(Math.min(Math.abs(s.x - disc.x), Math.abs(s.y - disc.y))).toBeLessThanOrEqual(10);
        }
    });

    it('ON without the wand: today\'s refusal, naming the item', () => {
        const a = askRoom(77, { items: { hasWand: false } });
        expect(a.answer.ok).toBe(false);
        expect(a.answer.message).toMatch(/proximity-hazard:lavatrap .*ITEM-GATE .*does not hold the wand/);
        expect(a.rows).toEqual([]);
    });

    it('OFF without the wand: the table\'s sentence too, no gate', () => {
        const a = askRoom(77, { on: false, items: { hasWand: false } });
        expect(a.answer.message).toBe(off.answer.message);
    });

    it('ON with a wall on every line to the trap: today\'s refusal, naming the missing stand', () => {
        const tiles = [[5, 12], [7, 12], [6, 11], [6, 13]].map(([x, y]) => [x, y, WALL]);
        const a = askRoom(77, { tiles });
        expect(a.answer.ok).toBe(false);
        expect(a.answer.message).toMatch(/proximity-hazard:lavatrap .*STAND-GATE .*no reachable cell outside/);
        expect(a.rows).toEqual([]);
    });

    it('with the Dark Suit the answer is the OFF one, byte for byte', () => {
        const items = { hasDarkSuit: true };
        const a = askRoom(77, { items });
        expect(a.rows).toEqual([]);
        expect(answerOf(a)).toBe(answerOf(askRoom(77, { on: false, items })));
    });

    it('with the suit in a room whose traps the planner names (the ferry room), ON is OFF: no trap is shot', () => {
        const items = { hasDarkSuit: true, hasGhostSword: true };
        // LAVATRAP_FERRY (ON by default) rides through this room: the table's own sentence is asked without it
        const a = withLavaTrapFerry(false, () => askRoom(108, { items }));
        expect(a.rows).toEqual([]);
        expect(a.answer.message).toMatch(/proximity-hazard:lavatrap .*No strategy row exists for this obstacle\./);
        expect(answerOf(a)).toBe(answerOf(withLavaTrapFerry(false, () => askRoom(108, { on: false, items }))));
        const rides = askRoom(108, { items });
        expect(rides.rows).toEqual([]);
        expect(rides.answer.ok, rides.answer.message).toBe(true);
        const p = playPlan(rides);
        expect([p.hits, p.deaths, p.crossed]).toEqual([0, 0, 109]);
        expect(answerOf(rides)).toBe(answerOf(askRoom(108, { on: false, items })));
    });
});
