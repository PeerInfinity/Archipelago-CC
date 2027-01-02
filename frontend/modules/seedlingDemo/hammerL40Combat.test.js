/**
 * seedlingDemo/hammerL40Combat.test — ⛓ SEEDLING HAMMER-PHASE L40-COMBAT: the contracts of the fight rules 1 to 6 and the turret and
 * spinner rules 7 to 13 and the re-entry rules 14 to 16, 18 and 19, all OFF.
 * What they do to whole Level 40 solves is measured on recorded requests (`seedling-bot.md`, "Six rules for a fight").
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as BOT from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { arrivalStaging } from './fidelityArrival.js';
import { twoPassSolve } from './twoPassSolve.js';

const SWITCHES = {
    STRIKE_RELOOK: BOT.withStrikeRelook, STUN_LOOKAHEAD: BOT.withStunLookahead,
    STRIKE_UNSAFE_STOP: BOT.withStrikeUnsafeStop, CLOSE_IN: BOT.withCloseIn,
    CORPSE_IS_GONE: BOT.withCorpseIsGone, BAIT_AFTER_KILL: BOT.withBaitAfterKill,
    DEAD_TURRET_NO_RANGE: BOT.withDeadTurretNoRange, APPROACH_CIRCLE: BOT.withApproachCircle, SPINNER_LAST: BOT.withSpinnerLast,
    WALK_KILL_APPROACH: BOT.withWalkKillApproach, EDGE_WAIT: BOT.withEdgeWait, WALK_KILL_ROUTE: BOT.withWalkKillRoute,
    STAND_CELL: BOT.withStandCell, OPEN_NO_VOLUME: BOT.withOpenNoVolume, FINE_IF_TOUCHES: BOT.withFineIfTouches,
    OPEN_CHEST_NO_VOLUME: BOT.withOpenChestNoVolume, FORCED_HIT_LAST: BOT.withForcedHitLast,
};

describe.each(Object.entries(SWITCHES))('L40-COMBAT %s', (name, withIt) => {
    it('ships OFF, its own env name turns it on, and the page can send that name', () => {
        expect(BOT[`${name}_DEFAULT`]).toBe(false);
        expect(BOT[name].enabled).toBe(globalThis.process?.env?.[`SEEDLING_${name}`] === '1');
        expect(SOLVER_ENV_NAMES).toContain(`SEEDLING_${name}`);
    });

    it('its wrapper sets this switch alone and restores it, also on a throw', () => {
        const was = Object.keys(SWITCHES).map((k) => BOT[k].enabled);
        const now = () => Object.keys(SWITCHES).map((k) => BOT[k].enabled);
        const want = Object.keys(SWITCHES).map((k, i) => (k === name ? !was[i] : was[i]));
        expect(withIt(want[Object.keys(SWITCHES).indexOf(name)], now)).toEqual(want);
        expect(() => withIt(true, () => { throw new Error('x'); })).toThrow('x');
        expect(now()).toEqual(was);
    });
});

describe('L40-COMBAT: STRIKE_UNSAFE_STOP and STUN_LOOKAHEAD on a live room', () => {
    // Level 18: two spinners and a sword, the room the press kill was built on.
    const staging = arrivalStaging({ level: 18, x: 160, y: 120 }, { items: ['hasSword'] });
    const run = () => createRunForStaging(staging, atlasLevelSource());
    const strike = (r, on) => {
        const id = r.entities('spinnerBodies')[0].id;
        const s = BOT.withStrikeUnsafeStop(on, () => BOT.deriveStrike(r, id, new Set(), 0,
            { continuation: true, strikeFor: () => ({ strike: BOT.strikePolicyFor(r, {}) }) }));
        return s && { cell: s.cell && { x: s.cell.x, y: s.cell.y }, pressAt: s.pressAt, eta: s.eta, considered: s.considered };
    };

    it('a walk cut at its first danger gives the same strike as the whole walk', () => {
        const r = run();
        expect(r.entities('spinnerBodies').length).toBeGreaterThan(0);
        const whole = strike(r, false);
        expect(whole.considered).toBeGreaterThan(0);
        expect(strike(r, true)).toEqual(whole);
    }, 60000);

    it('ON, a swing owed or a body out of reach is not withheld', () => {
        const r = run();
        const far = [{ id: 'far', rect: { x: 9000, y: 9000, width: 8, height: 8, right: 9008, bottom: 9008 } }];
        BOT.withStunLookahead(true, () => {
            expect(BOT.oppAimClearOfChasers(r, { aimed: null }, far)).toEqual(far);
            expect(BOT.oppAimClearOfChasers(r, { aimed: 'x' }, far)).toBe(far);
        });
    });
});

describe('L40-COMBAT: CLOSE_IN\'s way back', () => {
    const source = readFileSync(new URL('./solverBot.js', import.meta.url), 'utf8');

    it('a refused kill is redone once with CLOSE_IN off, and a refused redo is undone with the first refusal kept', () => {
        const at = source.indexOf('function execKillByPressCloseInFallback(');
        const fn = source.slice(at, source.indexOf('\n}\n', at));
        expect(fn).toContain('return withCloseIn(false, () => {');
        expect(fn).toMatch(/undo\(\);\s+throw e;/);
        expect(source).toContain('if (CLOSE_IN.enabled && ctx.rewind && !closeInAsked) return execKillByPressCloseInFallback(run, perTick, resolved, ctx);');
    });
});

describe('L40-COMBAT: the second try without the rules', () => {
    const on = () => Object.keys(SWITCHES).map((k) => BOT[k].enabled);

    it('is open while a rule is ON and nobody owns the try; the try without them turns all six off and restores them', () => {
        BOT.withL40CombatTry(false, () => expect(BOT.l40CombatRetryOpen()).toBe(false));
        BOT.withCloseIn(true, () => BOT.withStunLookahead(true, () => {
            const was = on();
            expect(BOT.l40CombatRetryOpen()).toBe(true);
            expect(BOT.withL40CombatTry(false, on)).toEqual(was.map(() => false));
            expect(BOT.withL40CombatTry(true, on)).toEqual(was);
            expect(BOT.withL40CombatTry(true, () => BOT.l40CombatRetryOpen())).toBe(false);
            expect(() => BOT.withL40CombatTry(false, () => { throw new Error('x'); })).toThrow('x');
            expect(on()).toEqual(was);
            expect(BOT.l40CombatRetryOpen()).toBe(true);
        }));
    });

    it('a loop refused with a rule ON runs again without the rules', async () => {
        const asked = [];
        const makeRun = () => { asked.push(BOT.CLOSE_IN.enabled); throw new Error('refused'); };
        const was = BOT.CLOSE_IN.enabled;
        BOT.CLOSE_IN.enabled = true;
        try {
            await expect(twoPassSolve({ makeRun, goals: [], name: 't', boot: { level: 0, x: 0, y: 0 } })).rejects.toThrow('refused');
        } finally { BOT.CLOSE_IN.enabled = was; }
        expect(asked).toEqual([true, false]);
    });
});
