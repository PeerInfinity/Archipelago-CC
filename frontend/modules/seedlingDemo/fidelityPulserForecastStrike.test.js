/**
 * ⛓ fidelity PULSERFORECAST — A STRIKE WHOSE WALK STOPS OUT OF REACH IS NO STRIKE (`STRIKE_WALK_REACH`, OFF).
 * `deriveStrike` asked the sword's reach of the cell's CENTRE; the walk counts as arrived anywhere within
 * `DEFAULT_TOLERANCE` of it, and the live press asks the player's own point. On L39, from the solver witness's tick 300
 * with `pulserForecastPulse` ON, the player stopped 16.0044 px from `spinner@224,112` (the reach is 16) and the same
 * strike was planned again until the schedule's bound: 455 strikes, 0 landings, a refusal where a plan exists.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withContactFidelity } from './contactFidelity.js';
import { L39SHAFT_SOLVER_WITNESS, L39SHAFT_WITNESS_DIR, l39LevelSource } from './fidelityL39Shaft.js';
import { SLASH_REACH, distanceRectPoint } from './presses.js';
import {
    STRIKE_WALK_REACH, STRIKE_WALK_REACH_DEFAULT, deriveStrike, solveSegment, withStrikeWalkReach,
} from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const BODY = 'spinner@224,112';
const FROM = 300;
const tape = parseTape(JSON.stringify(
    JSON.parse(readFileSync(join(L39SHAFT_WITNESS_DIR, `${L39SHAFT_SOLVER_WITNESS}.json`), 'utf8')).tape));

/** The witness's run at its first block home, and the solve to L40 from there: `{ run, out }`, or `{ run, error }`. */
const solveFromWitness = async () => {
    const staging = stagingFromTape(tape);
    const run = createRunForStaging({ ...staging, equips: staging.equips.filter((e) => e.t < FROM) },
        await l39LevelSource('delivered'));
    const prefix = Array.from({ length: FROM }, (_, t) => new Set(heldKeysAt(tape, t)));
    for (const held of prefix) run.advance(held);
    try {
        return { run, out: solveSegment({ run, prefix, goals: [{ kind: 'reach-exit', exit: { x: 144, y: 0 } }],
            name: 'pulserforecast-t300', boot: tape.boot }) };
    } catch (error) {
        return { run, error };
    }
};
const withPulses = (reach, fn) => withContactFidelity({ pulserForecastPulse: true }, () => withStrikeWalkReach(reach, fn));

describe('PULSERFORECAST — the strike switch', () => {
    it.skipIf(!!process.env.SEEDLING_STRIKE_WALK_REACH)('ships OFF, and the solve worker carries its env name', () => {
        expect(STRIKE_WALK_REACH_DEFAULT).toBe(false);
        expect(STRIKE_WALK_REACH.enabled).toBe(STRIKE_WALK_REACH_DEFAULT);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_STRIKE_WALK_REACH');
    });
});

describe('PULSERFORECAST — the kill on L39 with the pulses in the forecast', () => {
    it('CONTROL, OFF: the schedule plans strikes to its bound and lands none; ON, the same standing player is refused '
        + 'that strike by name, in both passes', async () => {
        const { run, error } = await withPulses(false, solveFromWitness);
        expect(error?.code).toBe('STRIKE_BOUND_EXHAUSTED');
        expect(error.message).toContain(`strike schedule against ${BODY}`);
        expect(error.message).toContain(', 0 landing(s)');
        // the player it left behind: inside the walk's tolerance of a cell in reach, itself out of reach
        const index = run.entities('spinnerBodies').findIndex((b) => b.id === BODY);
        const endOf = (strike) => {
            const mine = run.spinnerForecast(strike.pressAt - run.ticksCompleted + 2).at(-1)[index];
            return { cell: distanceRectPoint(strike.cell.x, strike.cell.y, mine), stands: strike.eta === 0
                ? distanceRectPoint(run.state.x, run.state.y, mine) : null };
        };
        await withPulses(false, () => {
            const off = deriveStrike(run, BODY, new Set());
            expect(endOf(off).cell).toBeLessThanOrEqual(SLASH_REACH);
            if (off.eta === 0) expect(endOf(off).stands).toBeGreaterThan(SLASH_REACH);
        });
        for (const continuation of [false, true]) {
            await withPulses(true, () => {
                const on = deriveStrike(run, BODY, new Set(), 0, { continuation });
                expect(on.rejected.some((r) => /ENDS out of reach/.test(r.why))).toBe(true);
                if (on.cell && on.eta === 0) expect(endOf(on).stands).toBeLessThanOrEqual(SLASH_REACH);
            });
        }
    }, 240_000);

    it('ON: the same solve kills the spinner with the sword and reaches L40 without a hit', async () => {
        const { run, out, error } = await withPulses(true, solveFromWitness);
        expect(error).toBeUndefined();
        expect(run.level).toBe(40);
        expect(out.trace.rows.filter((r) => r.strategy?.verb === 'kill').map((r) => r.obstacle?.id)).toContain(BODY);
        expect(run.ledger('spinnerPressHits').filter((h) => h.id === BODY && h.landed).at(-1).killed).toBe(true);
        expect(run.ledger('playerHits') ?? []).toEqual([]);
    }, 240_000);
});
