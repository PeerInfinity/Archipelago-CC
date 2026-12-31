/**
 * seedlingDemo/hammerL40Chest.test — ⛓⛓ SEEDLING HAMMER-PHASE L40-CHEST (`CHASER_ORBIT_FIRST`): the kill rung's chaser
 * arm asks the orbit kill BEFORE the staged hunt, for a body that carries a sword.
 *
 * The workload is L40BK2B's corridor boot (`fixtures/l40bk2b-witness/corridor-boot.json`): the player in L40's one-tile
 * corridor west of the notch `bobsoldier@880,832` stands in, asked for the chest above it. No still stance prices, and
 * there are staging cells, so both askers are asked. There the projected orbit (`orbitFreeAim`) kills the soldier, and
 * the unprojected one refuses on all its candidates while the staged hunt solves: one boot holds both outcomes.
 */
import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import { CHASERS, chaserHasSword } from './chasers.js';
import { withContactFidelity } from './contactFidelity.js';
import { L40BK2B_BODY, L40BK2B_GOAL, l40Bk2bBoot } from './fidelityL40Bk2b.js';
import { atlasLevelSource } from './levelSource.js';
import {
    CHASER_ORBIT_FIRST, CHASER_ORBIT_FIRST_COUNTS, CHASER_ORBIT_FIRST_DEFAULT, CHASER_STAGED_HUNT_COUNTS,
    ORBIT_KILL_CANDIDATES, SolverRefusal, resetChaserOrbitFirstCounts, resetChaserStagedHuntCounts, solveSegment, withChaserOrbitFirst,
} from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { withStrategySwitch } from './strategySwitch.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';

const SRC = readFileSync(new URL('./solverBot.js', import.meta.url), 'utf8');

const levelSource = atlasLevelSource();
let staging = null;
beforeAll(async () => {
    staging = solveStaging(stagingFromTape(parseTape(JSON.stringify(await l40Bk2bBoot()))));
});

/** The chest from the corridor boot: the plan's keys (or the refusal), its hits, and what each asker was asked. */
function solve({ first, free, fork = true, disable = null, shouldStop = null }) {
    resetChaserOrbitFirstCounts();
    resetChaserStagedHuntCounts();
    return withContactFidelity({ orbitFreeAim: free }, () => withChaserOrbitFirst(first, () => {
        const fresh = () => createRunForStaging(staging, levelSource);
        const run = fresh();
        let forks = 0;
        const forkRun = () => { forks += 1; return fresh(); };
        const keysOf = (perTick) => perTick.map((k) => [...k].sort());
        const asked = () => ({ orbitFirst: CHASER_ORBIT_FIRST_COUNTS.asks, staged: CHASER_STAGED_HUNT_COUNTS.asks });
        try {
            const out = solveSegment({ run, goals: [L40BK2B_GOAL], name: 'l40chest', boot: staging.boot, dashMode: 'all',
                ...(fork ? { forkRun } : {}), ...(shouldStop ? { shouldStop } : {}), ...(disable ? { disable } : {}) });
            const played = fresh();
            for (const held of out.perTick) played.advance(new Set(held));
            return { solved: true, keys: keysOf(out.perTick), hits: played.playerHits.length,
                deaths: played.playerDeaths.length, chest: [...played.openChests], ...asked() };
        } catch (e) {
            if (!(e instanceof SolverRefusal)) throw e;
            return { solved: false, message: e.message, keys: keysOf(e.perTick ?? []), forks, ...asked() };
        }
    }));
}

describe('hammer-phase L40-CHEST: CHASER_ORBIT_FIRST', () => {
    it('the switch, its env name and its wrapper', () => {
        expect(CHASER_ORBIT_FIRST_DEFAULT).toBe(true);
        const env = globalThis.process?.env?.SEEDLING_CHASER_ORBIT_FIRST;
        expect(CHASER_ORBIT_FIRST.enabled).toBe(env === undefined ? CHASER_ORBIT_FIRST_DEFAULT : env !== '0');
        const was = CHASER_ORBIT_FIRST.enabled;
        expect(withChaserOrbitFirst(true, () => CHASER_ORBIT_FIRST.enabled)).toBe(true);
        expect(withChaserOrbitFirst(false, () => CHASER_ORBIT_FIRST.enabled)).toBe(false);
        expect(CHASER_ORBIT_FIRST.enabled).toBe(was);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_CHASER_ORBIT_FIRST');
    });

    it('the condition is the sword the body carries, read once for both places the orbit is asked', () => {
        const sworded = Object.keys(CHASERS).filter((tag) => CHASERS[tag].sword);
        expect(sworded.length).toBeGreaterThan(0);
        expect(Object.keys(CHASERS).filter(chaserHasSword)).toEqual(sworded);
        expect(chaserHasSword(undefined)).toBe(false); // a body without a tag is not circled
        expect(sworded).toContain(L40BK2B_BODY.split('@')[0]);
        // the arm names no enemy, no level and no coordinate
        const arm = SRC.slice(SRC.indexOf('const firstHunt = swordless'), SRC.indexOf('if (!killWhy) killWhy = kill.why;'));
        expect(arm).toMatch(/const orbitAsked = CONTACT_FIDELITY\.chaserOrbitKill && !swordless && chaserHasSword\(hunted\.tag\);/);
        expect(arm).not.toMatch(/startsWith\(/);
        expect(arm.split('orbitKillChaser(run, ').length).toBe(2); // one asker
        // inside the kill rung's own gate, before the staged hunt
        const gate = SRC.indexOf('if (killRungArmRuns(run, target, hit) && rungGate(\'kill\')) {');
        const first = SRC.indexOf('orbitFirst = askOrbit()');
        expect(gate).toBeGreaterThan(0);
        expect(first).toBeGreaterThan(gate);
        expect(SRC.indexOf('stagedChaserHunt(hunted, firstHunt, ')).toBeGreaterThan(first);
        expect(SRC.slice(gate, first)).not.toMatch(/progressRung\(/);
    });

    it('OFF: the staged hunt kills the soldier and the orbit is never asked; ON: the orbit kills it and the staged '
        + 'hunt is never asked, hitless both', () => {
        const off = solve({ first: false, free: true });
        const on = solve({ first: true, free: true });
        for (const r of [off, on]) {
            expect([r.solved, r.hits, r.deaths, r.chest]).toEqual([true, 0, 0, ['chest@880,816']]);
        }
        expect(off.orbitFirst).toEqual([]);
        expect(off.staged.map((s) => [s.id, s.verdict])).toEqual([[L40BK2B_BODY, 'staged']]);
        expect(on.orbitFirst).toEqual([{ id: L40BK2B_BODY, t: 0, killed: true }]);
        expect(on.staged).toEqual([]);
    }, 180_000);

    it('ON, the orbit refuses: the staged hunt is asked from the same tick and gives OFF\'s plan, key for key', () => {
        const off = solve({ first: false, free: false });
        const on = solve({ first: true, free: false });
        expect(on.orbitFirst).toEqual([{ id: L40BK2B_BODY, t: 0, killed: false }]);
        expect(on.staged).toEqual(off.staged);
        expect(on.staged.map((s) => s.verdict)).toEqual(['staged']);
        expect([on.solved, on.hits, on.deaths]).toEqual([true, 0, 0]);
        expect(on.keys).toEqual(off.keys);
    }, 180_000);

    it('ON, both refuse: the refusal names both, and the orbit was asked once', () => {
        // the caller's deadline trips as soon as the staged hunt is at work, so it stages nowhere
        const r = solve({ first: true, free: false, shouldStop: () => CHASER_STAGED_HUNT_COUNTS.asks.length > 0 });
        expect(r.solved).toBe(false);
        expect(r.keys).toEqual([]);
        expect(r.orbitFirst).toEqual([{ id: L40BK2B_BODY, t: 0, killed: false }]);
        expect(r.staged.length).toBeGreaterThan(0);
        // one fork per candidate and ask: a second ask would fork for every candidate again
        expect(r.forks).toBeGreaterThanOrEqual(ORBIT_KILL_CANDIDATES.length);
        expect(r.forks).toBeLessThan(2 * ORBIT_KILL_CANDIDATES.length);
        expect(r.message).toContain('STAGED HUNT');
        expect(r.message.split('orbit arm: ').length).toBe(2);
        expect(r.message).toContain(`orbit arm: no orbit kill of ${L40BK2B_BODY} is hitless`);
    }, 180_000);

    it('ON without a `forkRun`: the orbit refuses before a tick, and the refusal is OFF\'s, word for word', () => {
        const off = solve({ first: false, free: true, fork: false });
        const on = solve({ first: true, free: true, fork: false });
        expect(on.orbitFirst).toEqual([{ id: L40BK2B_BODY, t: 0, killed: false }]);
        expect(on.solved).toBe(false);
        expect(on.keys).toEqual([]);
        expect(on.message).toContain('orbit arm: no fork to try the orbit on');
        expect(on.message).toBe(off.message);
    }, 60_000);

    it('ON with the kill rung switched off: neither asker is asked', () => withStrategySwitch(true, () => {
        const r = solve({ first: true, free: true, disable: ['kill'] });
        expect(r.orbitFirst).toEqual([]);
        expect(r.staged).toEqual([]);
        expect(r.solved).toBe(false);
        expect(r.message).not.toContain('orbit arm');
    }), 60_000);
});
