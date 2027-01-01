/**
 * seedlingDemo/hammerDrillPassChaserKill.slow.test — ⛓ SEEDLING HAMMER-PHASE: a chaser that bars a drill pass is killed first
 * (`DRILL_PASS_CHASER_KILL`, ON).
 *
 * L91 from the L92 arrival to the L89 door with a sword and NO shield: the pass past `drill@64,80` is found, and a Bob
 * hits its certificate (with a shield the same leg passes: `hammerDrillExitPass.test.js`, leg 719). Two recorded games
 * stopped there. ON, the KILL rung's chaser arm kills each Bob that hits the certificate, and the pass is asked again.
 */
import { describe, expect, it } from 'vitest';

import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { arrivalStaging } from './fidelityArrival.js';
import {
    DRILL_PASS_CHASER_KILL, DRILL_PASS_CHASER_KILL_DEFAULT, solveSegment, SolverRefusal, withDrillPassChaserKill,
} from './solverBot.js';

const SRC = atlasLevelSource();
const BOOT = { level: 91, x: 240, y: 64 };
const solve = (items) => {
    const staging = arrivalStaging(BOOT, { items });
    const run = createRunForStaging(staging, SRC);
    const fresh = () => createRunForStaging(staging, SRC);
    try {
        const out = solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { x: 16, y: 144 } }], name: 'pass-chaser',
            boot: BOOT, forkRun: fresh });
        return { run, out, fresh, refusal: null };
    } catch (e) {
        if (!(e instanceof SolverRefusal)) throw e;
        return { run, out: null, fresh, refusal: e };
    }
};
const hits = (run) => (run.ledger('playerHits') ?? []).length;

describe('hammer-phase DRILL_PASS_CHASER_KILL', () => {
    it('ships ON, and the env alone (=0) turns it off', () => {
        expect(DRILL_PASS_CHASER_KILL_DEFAULT).toBe(true);
        expect(DRILL_PASS_CHASER_KILL.enabled).toBe(globalThis.process?.env?.SEEDLING_DRILL_PASS_CHASER_KILL !== '0');
    });

    it('OFF: the exit refuses before a tick, on the certificate\'s chaser hit', () => {
        const { run, refusal } = withDrillPassChaserKill(false, () => solve(['hasSword', 'canSwim']));
        expect(refusal?.message).toMatch(/is not certified on the fork: the player was hit .*source chaser bob@/);
        expect(run.ticksCompleted).toBe(0);
    }, 120000);

    it('ON: the chasers in the way are killed, the pass crosses to L89 with no hit, and a fresh run replays it', () => {
        const { run, out, refusal, fresh } = withDrillPassChaserKill(true, () => solve(['hasSword', 'canSwim']));
        expect(refusal).toBeNull();
        expect(run.level).toBe(89);
        expect(hits(run)).toBe(0);
        const kills = out.records.filter((r) => r.strategy === 'kill');
        expect(kills.length).toBeGreaterThan(0);
        for (const k of kills) expect(k).toMatchObject({ arm: 'chaser', forPass: true, target: expect.stringMatching(/^bob@/) });
        expect(new Set(kills.map((k) => k.target)).size).toBe(kills.length);
        expect(out.records.at(-1).drillPass).toMatchObject({ verb: 'drill-pass-exit', to: 89, certified: true });
        const again = fresh();
        for (const k of out.perTick) again.advance(new Set(k));
        expect(again.level).toBe(89);
        expect(hits(again)).toBe(0);
    }, 180000);

    it('without a blade there is nothing to kill with: ON answers what OFF answers', () => {
        const off = withDrillPassChaserKill(false, () => solve(['canSwim']));
        const on = withDrillPassChaserKill(true, () => solve(['canSwim']));
        expect(on.refusal?.message).toBe(off.refusal?.message);
        expect(on.run.ticksCompleted).toBe(off.run.ticksCompleted);
    }, 180000);
});
