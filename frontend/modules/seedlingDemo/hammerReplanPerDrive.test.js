/**
 * SEEDLING HAMMER-PHASE SECOND-TRY — `REPLAN_PER_DRIVE`: a walk's one re-plan is counted in drives.
 *
 * The rooms are L12 asked for its way north (the survey's step 182) and L16 asked for its stairs (step 151), with every item:
 * the walk opens doors on its way and then loses its first drive — in L12 to a guard, in L16 to a stall.
 * `fixtures/second-try-witness/` holds the original game's plays of the L12 plan and of an L40 chest plan.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { REPLAN_PER_DRIVE, REPLAN_PER_DRIVE_DEFAULT, guardAllowsSecondTry, withReplanPerDrive } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, createTapeStepper } from './tapeRunner.js';
import { twoPassSolve } from './twoPassSolve.js';
import { atlasLevelSource } from './levelSource.js';
import { landingStaging } from '../../../scripts/procgen/probe-seedling-er-landings.mjs';

describe('the switch', () => {
    it('ships ON, is named in the worker env channel, and `withReplanPerDrive` restores it', () => {
        const before = REPLAN_PER_DRIVE.enabled;
        expect(REPLAN_PER_DRIVE_DEFAULT).toBe(true);
        expect(before).toBe(globalThis.process?.env?.SEEDLING_REPLAN_PER_DRIVE !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_REPLAN_PER_DRIVE');
        withReplanPerDrive(!before, () => expect(REPLAN_PER_DRIVE.enabled).toBe(!before));
        expect(() => withReplanPerDrive(!before, () => { throw new Error('x'); })).toThrow('x');
        expect(REPLAN_PER_DRIVE.enabled).toBe(before);
    });
});

describe('a walk that opened doors and then lost its first drive', () => {
    const ITEMS = ['hasFire', 'hasShield', 'canSwim', 'hasFeather', 'hasSpear', 'hasWand', 'hasFireWand', 'hasGhostSword',
        'hasDarkShield', 'hasDarkSuit', 'hasDarkSword'];
    const L12 = { boot: { level: 12, x: 16, y: 80 }, exit: { x: 592, y: 0 } };
    const L16 = { boot: { level: 16, x: 32, y: 64 }, exit: { x: 352, y: 80 }, cleared: [{ level: 16, tag: 0 }] };
    const ask = async (on, { boot, exit, cleared = [] } = L12, src = atlasLevelSource()) => {
        const st = await landingStaging({ base: 'r8-solve-11', boot, items: ITEMS, keys: [0, 1, 2, 3, 4] });
        st.persistence = [...st.persistence, ...cleared];
        // `twoPassSolve` settles without a real wait, but it is async: the switch is set for the whole await
        const before = REPLAN_PER_DRIVE.enabled;
        REPLAN_PER_DRIVE.enabled = on;
        try {
            return { st, solved: await twoPassSolve({
                makeRun: (persistence) => createRunForStaging({ ...st, persistence }, src), goals: [{ kind: 'reach-exit', exit }],
                name: 'second-try', boot, dashMode: 'all', persistence: st.persistence, log: () => {} }) };
        } catch (refusal) {
            return { refusal };
        } finally {
            REPLAN_PER_DRIVE.enabled = before;
        }
    };
    it('OFF: refused without a second try; ON: re-planned once and solved without a hit', async () => {
        expect(String((await ask(false)).refusal?.message)).toMatch(/the re-planned corridor failed too/);
        const { st, solved, refusal } = await ask(true);
        expect(refusal).toBeUndefined();
        expect(solved.out.replans).toBe(1);
        expect(solved.out.transitions.at(-1)).toMatchObject({ to_level: 37 });
        // its keys on a fresh run: the same arrival, nothing hit on the way
        expect(solved.out.equips ?? []).toEqual([]);
        const run = createRunForStaging({ ...st, persistence: solved.persistence }, atlasLevelSource());
        for (const held of solved.out.perTick) run.advance(new Set(held));
        expect(run.level).toBe(37);
        expect([run.playerHits.length, run.playerDeaths.length]).toEqual([0, 0]);
        // the walk is for bosslock@432,240 ({12,5}); on its way it opens the lock beside it, {12,4}, too
        expect(run.earnedClears.map((c) => c.by)).toEqual(['bosslock@416,240', 'bosslock@432,240']);
        expect(run.earnedClears.map((c) => `${c.level},${c.tag}`)).toEqual(['12,4', '12,5']);
    }, 120_000);

    it('a drive lost to a stall, not to a guard (L16, step 151): OFF refused, ON solved without a hit', async () => {
        expect((await ask(false, L16)).refusal).toBeDefined();
        const { st, solved, refusal } = await ask(true, L16);
        expect(refusal).toBeUndefined();
        const run = createRunForStaging({ ...st, persistence: solved.persistence }, atlasLevelSource());
        for (const held of solved.out.perTick) run.advance(new Set(held));
        expect(run.level).toBe(18);
        expect([run.playerHits.length, run.playerDeaths.length]).toEqual([0, 0]);
    }, 120_000);

    it('ON, another guard on the same spot (a chest that is not the goal, in the lock\'s place): no second try', async () => {
        const base = atlasLevelSource();
        const withChest = (level) => {
            const room = base(level);
            return level !== 12 ? room : { ...room, entities: room.entities.map((e) => (e.type === 'bosslock' && e.x === 416 && e.y === 240
                ? { ...e, type: 'chest', attrs: { tag: '4' } } : e)) };
        };
        const text = async (on) => String((await ask(on, L12, withChest)).refusal?.message);
        expect(await text(true)).toMatch(/the re-planned corridor failed too/);
        expect(await text(true)).toContain('the route entered a proximity-hazard — chest at (416,240)');
        expect(await text(true)).toBe(await text(false));
    }, 120_000);
});

describe('which guard leaves a walk its second try', () => {
    const chest = { kind: 'proximity-hazard', tag: 'chest', x: 64, y: 48 };
    const collect = (x, y) => ({ kind: 'collect-placement', placement: { x, y } });
    it('none, a boss lock, or the goal\'s own chest', () => {
        expect(guardAllowsSecondTry(null, collect(64, 48))).toBe(true);
        expect(guardAllowsSecondTry(undefined, { kind: 'reach-exit' })).toBe(true);
        expect(guardAllowsSecondTry({ ...chest, tag: 'bosslock' }, { kind: 'reach-exit' })).toBe(true);
        expect(guardAllowsSecondTry(chest, collect(64, 48))).toBe(true);
    });
    it('no other chest, pickup, extra volume or hazard kind', () => {
        expect(guardAllowsSecondTry(chest, collect(64, 64))).toBe(false);
        expect(guardAllowsSecondTry(chest, { kind: 'reach-exit', exit: { x: 64, y: 48 } })).toBe(false);
        expect(guardAllowsSecondTry({ kind: 'pickup', tag: 'wand', x: 64, y: 48 }, collect(64, 48))).toBe(false);
        expect(guardAllowsSecondTry({ kind: 'extra-volume', tag: 'chest', x: 64, y: 48 }, collect(64, 48))).toBe(false);
        for (const tag of ['watcher', 'lavatrap', 'shieldlock', 'iceturret', 'whirlpool']) {
            expect(guardAllowsSecondTry({ ...chest, tag }, collect(64, 48))).toBe(false);
        }
    });
});

describe('the original game played both kinds of allowed volume', () => {
    for (const [name, opened] of [['l12-two-locks', ['12,4', '12,5']], ['l40-bk2-chest', ['40,13']]]) {
        it(`${name}: the model stands where the game does at every tick, no hit; ${opened.join(' and ')} opened`, () => {
            const w = JSON.parse(readFileSync(new URL(`./fixtures/second-try-witness/${name}.json`, import.meta.url), 'utf8'));
            let run = null;
            const model = [];
            const st = createTapeStepper(parseTape(JSON.stringify(w.tape)), { levelSource: atlasLevelSource(), onTick: (t, s, h, r) => { run = r; } });
            for (let r = st.next(); !r.done; r = st.next()) {
                const o = r.value.observation;
                model.push([o.t, o.x, o.y, o.level]);
            }
            expect(model).toEqual(w.gameTicks);
            expect(w.end.hits).toBe(0);
            expect(run.playerHits).toEqual([]);
            expect(w.clears.map(([, flag]) => flag)).toEqual(opened);
            // the game keeps every key: a boss lock does not use its own up
            expect(w.end.keys.filter(Boolean).length).toBe(w.tape.save.keys.length);
        }, 60_000);
    }
});
