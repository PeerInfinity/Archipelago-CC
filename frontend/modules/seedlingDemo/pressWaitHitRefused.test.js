/**
 * ⛓ SEEDLING HAMMER-PHASE L63 WAND-FIRED HIT (⚖ the user 2026-12-06, *"L63 wand-fired hit"*) — the default-tier rows of
 * `PRESS_WAIT_HIT_REFUSED`: the switch, the pure refusal, the one call site, and the L63 witness on committed fixtures
 * (`spearPressGateWait.test.js`' staging, with fidelity's W74 key `wandShotChaserHit` on).
 *
 * The witness's rows are the slice's measurements (report §3, §5): OFF the solve ships one model hit inside the spear
 * press's glide wait; the walk's WandShot is not what causes it (removed, the contact comes earlier); ON the press
 * refuses by name; with `PRESS_GLIDE_FOLLOW` the plan is hitless, and with `STRIKE_SLOT` too it fires no wand.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    PRESS_WAIT_HIT_REFUSED, PRESS_WAIT_HIT_REFUSED_COUNTS, PRESS_WAIT_HIT_REFUSED_DEFAULT,
    pressWaitHitRefusal, resetPressWaitHitRefusedCounts, withPressWaitHitRefused,
} from './pressWaitHitRefused.js';
import { withSpearPressGateWait } from './spearPressGateWait.js';
import { withPressGlideFollow } from './pressGlideFollow.js';
import { withStrikeSlot } from './strikeSlot.js';
import { withWalkBladeArm } from './walkBladeArm.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { withContactFidelity } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { parseTape } from './tapeFormat.js';
import { solveStaging, stagingFromTape } from './tapeRunner.js';
import { liveOf, replayTape, solveFromTape } from './jsRuntimeSolver.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = readFileSync(join(HERE, 'solverBot.js'), 'utf8');
const FAMILY = readFileSync(join(HERE, 'pressWaitHitRefused.js'), 'utf8');

describe('PRESS_WAIT_HIT_REFUSED — the switch', () => {
    it('ships OFF, reads its env name, and the name is in the worker\'s table', () => {
        expect(PRESS_WAIT_HIT_REFUSED_DEFAULT).toBe(false);
        expect(PRESS_WAIT_HIT_REFUSED.enabled).toBe(process.env.SEEDLING_PRESS_WAIT_HIT_REFUSED === '1');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_PRESS_WAIT_HIT_REFUSED');
    });

    it('its with-wrapper sets the switch inside and restores it after, also on a throw', () => {
        const was = PRESS_WAIT_HIT_REFUSED.enabled;
        expect(withPressWaitHitRefused(true, () => PRESS_WAIT_HIT_REFUSED.enabled)).toBe(true);
        expect(withPressWaitHitRefused(false, () => PRESS_WAIT_HIT_REFUSED.enabled)).toBe(false);
        expect(PRESS_WAIT_HIT_REFUSED.enabled).toBe(was);
        expect(() => withPressWaitHitRefused(!was, () => { throw new Error('x'); })).toThrow('x');
        expect(PRESS_WAIT_HIT_REFUSED.enabled).toBe(was);
    });
});

describe('pressWaitHitRefusal — pure over the hit rows it is handed', () => {
    it('no hit: no refusal, and the ask is counted', () => {
        resetPressWaitHitRefusedCounts();
        expect(pressWaitHitRefusal([], { from: 3, pressTick: 9 })).toBeNull();
        expect(pressWaitHitRefusal(undefined, { from: 3, pressTick: 9 })).toBeNull();
        expect(PRESS_WAIT_HIT_REFUSED_COUNTS).toEqual({ asked: 2, refused: [] });
    });

    it('a hit: the refusal names the count, the first hit and its distance from the thrust', () => {
        resetPressWaitHitRefusedCounts();
        const why = pressWaitHitRefusal([{ t: 20, source: 'chaser', id: 'a@1,2' }, { t: 40, source: 'arrow', id: 'b' }],
            { from: 3, pressTick: 9 });
        expect(why).toBe('the press\'s own waits were billed 2 model hit(s) (first chaser:a@1,2@t20 11 tick(s) after '
            + 'the thrust); the verb\'s idle ticks are certified by no danger reader, and a plan that tanks a hit does '
            + 'not ship');
        expect(PRESS_WAIT_HIT_REFUSED_COUNTS.refused).toEqual([{ from: 3, pressTick: 9, hits: 2, first: 'chaser:a@1,2@t20' }]);
        expect(pressWaitHitRefusal([{ t: 5, source: 's', id: 'i' }], { from: 3, pressTick: 9 })).toContain('before the thrust');
    });
});

describe('PRESS_WAIT_HIT_REFUSED — the one reader', () => {
    it('one call site, in `execSpearPress` after the glide wait\'s settle refusal and before the slot restore', () => {
        expect(SOURCE.match(/pressWaitHitRefusal\(/g) ?? []).toHaveLength(1);
        const at = SOURCE.indexOf('function execSpearPress(');
        const body = SOURCE.slice(at, SOURCE.indexOf('\n}\n', at));
        const before = body.indexOf('const hits0 = PRESS_WAIT_HIT_REFUSED.enabled ? hitRows().length : null;');
        const thrust = body.indexOf("step(new Set(['primary']), 'the thrust');");
        const settled = body.indexOf('if (settledAt === null) {');
        const call = body.indexOf('const why = pressWaitHitRefusal(hitRows().slice(hits0), { from, pressTick });');
        const restore = body.indexOf('if (prior !== p.slot) ctx.equip(prior);');
        expect(before).toBeGreaterThan(-1);
        expect(thrust).toBeGreaterThan(before);
        expect(settled).toBeGreaterThan(thrust);
        expect(call).toBeGreaterThan(settled);
        expect(restore).toBeGreaterThan(call);
    });

    it('the family file carries no single-game constant and reads no run getter', () => {
        const code = FAMILY.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*\*)/.test(l)).join('\n');
        expect(code).not.toMatch(/level\s*===\s*\d|@\d+,\d+|\b(?:jellyfish|pushableblockspear|wand|spear)\b/i);
        expect(code).not.toMatch(/\.progress\(|\.entities\(|\.ledger\(/);
    });
});

describe('the witness: L63 with the W74 key on (spearPressGateWait.test.js staging, SPEAR_PRESS_GATE_WAIT on)', () => {
    const levelSource = atlasLevelSource();
    // ⛓ `blockStopsOnOtherEnemies` pinned OFF (⚖ the maintainer 2026-12-26): this staging keeps a live dark trap in the block's
    // way; the game stops the block there (fixtures/blockenemies-witness/trap-stops.json), and the rules never use this push
    // (lightpole@64,88 must be lit).
    const KEYS = { wandShotTrapBodies: true, wandShotEnemyBodies: true, wandShotChaserHit: true, blockStopsOnOtherEnemies: false };
    const fixture = () => {
        const tape = parseTape(JSON.parse(readFileSync(join(HERE, 'fixtures', 'tapes', 'r8-solve-11.json'), 'utf8')));
        const staging = solveStaging(stagingFromTape(tape));
        staging.boot = { level: 63, x: 144, y: 104 };
        staging.persistence = (staging.persistence ?? []).filter((r) => r.at === undefined);
        staging.seam = { ...staging.seam, items: { ...(staging.seam?.items ?? {}), hasSpear: true, hasWand: true } };
        return staging;
    };
    // the prefix: select the wand (slot 1 of [sword, wand, spear]) and press it once
    const perTick = [new Set(['primary'])];
    const equips = new Map([[0, 1]]);
    // ⛓ BEFORE pin: recorded with WALK_BLADE_ARM OFF (ON by default since the WBA-arm flip). ON, the walk selects the
    // held sword before it walks, so no walk fires the wand at the jellyfish: OFF 411 t with the one hit (t164), ON the
    // same press refusal (t164, 30 ticks after), ON + PRESS_GLIDE_FOLLOW (+ STRIKE_SLOT) 390 t hitless.
    const solve = ({ refused = false, glide = false, slot = false } = {}) => withWalkBladeArm(false, () => withContactFidelity(KEYS,
        () => withSpearPressGateWait(true, () => withPressWaitHitRefused(refused, () => withPressGlideFollow(glide,
            () => withStrikeSlot(slot, () => {
                const staging = fixture();
                const run = replayTape({ staging, perTick, levelSource, equips, scratchPersistence: true });
                try {
                    const plan = solveFromTape({ staging, perTick, live: liveOf(run), levelSource, scratchPersistence: true,
                        equips, solverGoal: { kind: 'reach-exit', exit: { x: 0, y: 96 } } });
                    const all = [...perTick, ...plan.solution];
                    const allEquips = new Map([...equips, ...plan.equipsAt]);
                    const played = replayTape({ staging, perTick: all, levelSource, equips: allEquips, scratchPersistence: true });
                    return { error: null, plan, all, allEquips, staging,
                        hits: played.ledger('playerHits').map((h) => `${h.source}:${h.id}@t${h.t}`),
                        wandChaserHits: played.wandChaserHits.map((h) => `${h.shot}->${h.id}@t${h.t}`) };
                } catch (e) {
                    return { error: String(e.message) };
                }
            }))))));

    it('OFF: 497 ticks, one model hit (jellyfish@160,64 at t168), opened by the walk\'s WandShot at t138', () => {
        const r = solve();
        expect(r.error).toBeNull();
        expect(r.plan.solution).toHaveLength(497);
        expect(r.plan.modelHits).toEqual({ hits: 1, deaths: 0 });
        expect(r.hits).toEqual(['chaser:jellyfish@160,64@t168']);
        expect(r.wandChaserHits[0]).toBe('wand@63#130->jellyfish@160,64@t138');
        // the premise, measured: the walk's WandShot does not cause the hit. Without that one press the contact
        // comes six ticks EARLIER (its knockback had pushed the jellyfish back); the window only overlaps the stand.
        const pressAt = r.all.findIndex((s, i) => i > 120 && s.has('primary'));
        expect(pressAt).toBe(130);
        const cut = r.all.map((s, i) => (i === pressAt ? new Set() : s)).slice(0, 200);
        const counterfactual = withContactFidelity(KEYS, () => replayTape({ staging: r.staging, perTick: cut,
            levelSource, equips: r.allEquips, scratchPersistence: true }));
        expect(counterfactual.ledger('playerHits').map((h) => `${h.source}:${h.id}@t${h.t}`))
            .toEqual(['chaser:jellyfish@160,64@t162']);
    });

    it('ON: the press whose glide wait took the hit refuses by name (no plan ships the hit)', () => {
        resetPressWaitHitRefusedCounts();
        const r = solve({ refused: true });
        expect(r.error).toBe('solverBot(js-runtime-solve) reach-exit (0,96)->L61 -> shove (route step 2/4: press): '
            + 'the press\'s own waits were billed 1 model hit(s) (first chaser:jellyfish@160,64@t168 18 tick(s) after '
            + 'the thrust); the verb\'s idle ticks are certified by no danger reader, and a plan that tanks a hit does '
            + 'not ship');
    });

    it('ON + PRESS_GLIDE_FOLLOW: hitless, 483 ticks', () => {
        const r = solve({ refused: true, glide: true });
        expect(r.error).toBeNull();
        expect(r.plan.solution).toHaveLength(483);
        expect(r.plan.modelHits).toEqual({ hits: 0, deaths: 0 });
        expect(r.hits).toEqual([]);
    });

    it('ON + PRESS_GLIDE_FOLLOW + STRIKE_SLOT: hitless, 443 ticks, and no walk fires the selected wand', () => {
        const r = solve({ refused: true, glide: true, slot: true });
        expect(r.error).toBeNull();
        expect(r.plan.solution).toHaveLength(443);
        expect(r.plan.modelHits).toEqual({ hits: 0, deaths: 0 });
        expect(r.hits).toEqual([]);
        expect(r.wandChaserHits).toEqual([]);
    });
});
