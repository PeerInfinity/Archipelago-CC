/**
 * ⛓ hammer-phase BULB KNOCKBACK REACH — `BULB_KNOCKBACK_REACH` (`SEEDLING_BULB_KNOCKBACK_REACH`, OFF): the drop-kill
 * veto's candidate tiles are stepped from the body's velocity, friction and the shield's shove, not grown by walk speed.
 *
 * The witness is the END route survey's step 195 (level 74: collect the Darkshield, then `teleporter@16,144`), staged
 * from the survey's own 0-tick boot view (`fixtures/bulb-shove/survey-step-195-boot.json`), with the rewind carry ON
 * (`REWIND_CARRY_DROP_KILL`, without which the veto is gone after the t286 rewind). Carry ON alone, the press decided at
 * t393 reads `bulb@48,112` at walk speed (tile (4,7) only); the shield shoves it twice inside the press window and the
 * kill drops it on (3,7). Reach ON, those presses are vetoed — and the walk's own dark-shield contact kills it on (1,7)
 * at t411 (`by: shield`, a kill no press decides), so the step still refuses: the veto is right, the step is not solved.
 * With `BULB_SHOVE` ON the step solves exactly as without this switch.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { levelSourceFromAtlas } from './atlasSource.js';
import { SHIELD_FORCE, enemyKnockbackV } from './bobBossFight.js';
import {
    BULB_KNOCKBACK_REACH, BULB_KNOCKBACK_REACH_COUNTS, BULB_KNOCKBACK_REACH_DEFAULT, dropTileCandidates,
    resetBulbKnockbackReachCounts, steppedDropTileCandidates, withBulbKnockbackReach, withRewindCarryDropKill,
} from './bulbPlacement.js';
import { withBulbShove } from './bulbShove.js';
import { patchedMapDocument } from './seedlingSetPatches.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';
import { twoPassSolve } from './twoPassSolve.js';
// The wand-shot group (⚖ the maintainer 2026-12-16) solves step 195 by the wand window: held OFF in the rows about the Bulb's kill.
import { withWandChaserWindow } from './wandChaserWindow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV = globalThis.process?.env ?? {};
const BOOT = readFileSync(join(HERE, 'fixtures', 'bulb-shove', 'survey-step-195-boot.json'), 'utf8');
const SOURCE = levelSourceFromAtlas(patchedMapDocument(JSON.parse(readFileSync(
    join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'))));
const GOALS = [
    { kind: 'collect-placement', placement: { x: 48, y: 32 } },
    { kind: 'reach-exit', exit: { x: 16, y: 144 } },
];
const BULB = 'bulb@48,112';
const keys = (tiles) => tiles.map((q) => `${q.tx},${q.ty}`);

/** Solve step 195; on a refusal, replay the refused keys. Returns the verdict and the Bulb's ledger. */
async function solveStep195() {
    const staging = solveStaging(stagingFromTape(parseTape(BOOT)));
    const makeRun = (persistence) => createRunForStaging({ ...staging, persistence }, SOURCE);
    let perTick;
    let equips;
    let persistence = staging.persistence;
    let refusal = null;
    try {
        const s = await twoPassSolve({ makeRun, goals: GOALS, name: 'knockback-reach-step-195', boot: staging.boot,
            persistence: staging.persistence, log: () => {} });
        ({ perTick, equips = [] } = s.out);
        persistence = s.persistence;
    } catch (e) {
        refusal = e.message;
        perTick = e.perTick;
        equips = e.equips ?? [];
    }
    const run = makeRun(persistence);
    const equipsAt = new Map(equips.map((e) => [e.t, e.slot]));
    perTick.forEach((held, t) => {
        if (equipsAt.has(t)) run.equipNow(equipsAt.get(t));
        run.advance(held);
    });
    return {
        refusal,
        ticks: perTick.length,
        hits: run.playerHits.length,
        level: run.level,
        kills: run.chaserKills.filter((k) => k.id === BULB).map((k) => ({ t: k.t, by: k.by })),
        lava: run.bulbEvents.filter((ev) => ev.id === BULB && ev.kind === 'lava').map((ev) => ev.tile),
    };
}

/** Both switches set for `fn` (the reach needs the carry to have a veto after step 195's rewind). */
const withSwitches = (reach, carry, fn) => withBulbKnockbackReach(reach, () => withRewindCarryDropKill(carry, fn));

describe('BULB_KNOCKBACK_REACH — the switch and the stepped candidates', () => {
    afterEach(() => resetBulbKnockbackReachCounts());

    it('ships OFF, `SEEDLING_BULB_KNOCKBACK_REACH=1` turns it on, and the channel carries the name', () => {
        expect(BULB_KNOCKBACK_REACH_DEFAULT).toBe(false);
        expect(BULB_KNOCKBACK_REACH.enabled).toBe(ENV.SEEDLING_BULB_KNOCKBACK_REACH === '1');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_BULB_KNOCKBACK_REACH');
        const was = BULB_KNOCKBACK_REACH.enabled;
        expect(withBulbKnockbackReach(true, () => BULB_KNOCKBACK_REACH.enabled)).toBe(true);
        expect(withBulbKnockbackReach(false, () => BULB_KNOCKBACK_REACH.enabled)).toBe(false);
        expect(BULB_KNOCKBACK_REACH.enabled).toBe(was);
    });

    it('a body at rest with no shield asks exactly today\'s walk-speed tiles', () => {
        for (const [x, y] of [[40, 40], [47.5, 56.2], [8.1, 120.4]]) {
            const { tiles, path } = steppedDropTileCandidates('bulb', x, y);
            expect(keys(tiles)).toEqual(keys(dropTileCandidates('bulb', x, y)));
            expect(path.every((p) => p.x === x && p.y === y && !p.shoved)).toBe(true);
        }
    });

    it('a shielded player touching the body shoves it away (enemyKnockbackV), and the far tiles join the set', () => {
        const body = { x: 40, y: 40 };
        const player = { x: 42, y: 40 };
        const walk = keys(dropTileCandidates('bulb', body.x, body.y));
        const { tiles, path } = steppedDropTileCandidates('bulb', body.x, body.y, { player, shielded: true });
        // the first tick: no velocity to rub off, one shove of SHIELD_FORCE straight away from the player
        const v1 = enemyKnockbackV(body, { x: 0, y: 0 }, SHIELD_FORCE, player);
        expect(path[0]).toMatchObject({ k: 1, shoved: true });
        expect(path[0].x).toBeCloseTo(body.x + v1.x, 9);
        expect(path.at(-1).x).toBeLessThan(body.x - 2 * 16);
        expect(path.every((p, i) => i === 0 || p.x < path[i - 1].x)).toBe(true);
        const got = keys(tiles);
        expect(walk.every((k) => got.includes(k))).toBe(true);
        expect(got.length).toBeGreaterThan(walk.length);
        // the same body with no shield (or no player) is today's set
        expect(keys(steppedDropTileCandidates('bulb', body.x, body.y, { player, shielded: false }).tiles)).toEqual(walk);
    });

    it('a body already moving coasts along its velocity under friction', () => {
        const { path } = steppedDropTileCandidates('bulb', 40, 40, { v: { x: 0, y: 4 } });
        expect(path[0].y).toBeGreaterThan(40);
        expect(path.at(-1).y - path.at(-2).y).toBeLessThan(path[1].y - path[0].y);
        expect(path.every((p) => p.x === 40)).toBe(true);
    });
});

describe('BULB_KNOCKBACK_REACH — survey step 195 (L74), the rewind carry ON, BULB_SHOVE OFF', () => {
    afterEach(() => resetBulbKnockbackReachCounts());

    it('control (reach OFF): the press decided at walk speed kills the Bulb at t395 on (3,7); refused from (4,7)', async () => {
        const out = await withWandChaserWindow(false, () => withBulbShove(false, () => withSwitches(false, true, solveStep195)));
        expect(out.refusal).toMatch(/no walkable tile path in level 74 from tile \(4,7\) to \(1,8\)/);
        expect(out.kills).toEqual([{ t: 395, by: 'press' }]);
        expect(out.lava).toEqual([{ tx: 3, ty: 7 }]);
        expect(out.hits).toBe(0);
        expect(BULB_KNOCKBACK_REACH_COUNTS.asks).toBe(0);
    });

    it('ON: no press kills the Bulb; the walk\'s dark-shield contact does, at t411 on (1,7); refused from (2,7), 0 hits', async () => {
        const out = await withWandChaserWindow(false, () => withBulbShove(false, () => withSwitches(true, true, solveStep195)));
        expect(out.refusal).toMatch(/no walkable tile path in level 74 from tile \(2,7\) to \(1,8\)/);
        expect(out.kills).toEqual([{ t: 411, by: 'shield' }]);
        expect(out.lava).toEqual([{ tx: 1, ty: 7 }]);
        expect(out.hits).toBe(0);
        expect(BULB_KNOCKBACK_REACH_COUNTS).toMatchObject({ asks: 8956, flipped: 338 });
        expect(BULB_KNOCKBACK_REACH_COUNTS.rows.every((r) => r.id === BULB && r.need === 'the exit (16,144)')).toBe(true);
    });

    it('carry OFF: the rewind drops the veto, so the reach is inert after it (press at t353, refused from (4,6))', async () => {
        const out = await withWandChaserWindow(false, () => withBulbShove(false, () => withSwitches(true, false, solveStep195)));
        expect(out.refusal).toMatch(/no walkable tile path in level 74 from tile \(4,6\) to \(1,8\)/);
        expect(out.kills).toEqual([{ t: 353, by: 'press' }]);
        expect(out.hits).toBe(0);
    });

    it('BULB_SHOVE ON: solved 403 t hitless into L75 with the reach ON, as without it', async () => {
        const out = await withBulbShove(true, () => withSwitches(true, true, solveStep195));
        expect(out).toMatchObject({ refusal: null, ticks: 403, hits: 0, level: 75, kills: [], lava: [] });
        expect(BULB_KNOCKBACK_REACH_COUNTS.flipped).toBe(0);
    });
});
