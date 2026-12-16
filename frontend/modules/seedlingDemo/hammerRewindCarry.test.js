/**
 * ⛓ hammer-phase BULB REWIND CARRY — `REWIND_CARRY_DROP_KILL` (`SEEDLING_REWIND_CARRY_DROP_KILL`, OFF): `solveSegment`'s
 * rewind (`rewind.to`) carries `bulbPlacement`'s drop-kill needs to the fresh view, as it already carries `SKIRTED`.
 *
 * The witness is the END route survey's step 195 (level 74: collect the Darkshield, then `teleporter@16,144`), staged
 * from the survey's own 0-tick boot view (`fixtures/bulb-shove/survey-step-195-boot.json`, the bulb-shove slice's
 * fixture). OFF, the one rewind (t286) leaves the fresh view with no needs, so the KILL dwell's sword press kills
 * `bulb@48,112` at t353 unvetoed and its lava on (3,7) seals the exit. ON, every rewind carries the needs and the veto
 * holds the press until t395 — where the run's own shield bump has already knocked the Bulb west, beyond the veto's
 * walk-speed reach (`dropTileCandidates`), so the step still refuses (the bulb-shove report's §3c, measured again here).
 * With `BULB_SHOVE` ON the step solves and no rewind runs, so the carry is inert there.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { levelSourceFromAtlas } from './atlasSource.js';
import {
    REWIND_CARRY_COUNTS, REWIND_CARRY_DROP_KILL, REWIND_CARRY_DROP_KILL_DEFAULT, carryDropKillNeeds, dropKillNeedsOf,
    dropKillVetoFor, resetRewindCarryCounts, setDropKillNeeds, withRewindCarryDropKill,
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
const EXIT_NEED = 'the exit (16,144)';

/** Solve step 195; on a refusal, replay the refused keys. Returns the verdict and the Bulb's ledger. */
async function solveStep195() {
    const staging = solveStaging(stagingFromTape(parseTape(BOOT)));
    const makeRun = (persistence) => createRunForStaging({ ...staging, persistence }, SOURCE);
    let perTick;
    let equips;
    let persistence = staging.persistence;
    let solved = null;
    let refusal = null;
    try {
        const s = await twoPassSolve({ makeRun, goals: GOALS, name: 'rewind-carry-step-195', boot: staging.boot,
            persistence: staging.persistence, log: () => {} });
        ({ perTick, equips = [] } = s.out);
        persistence = s.persistence;
        solved = s;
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
        solved: solved !== null,
        refusal,
        ticks: perTick.length,
        hits: run.playerHits.length,
        level: run.level,
        kills: run.chaserKills.filter((k) => k.id === BULB).map((k) => ({ t: k.t, by: k.by })),
        lava: run.bulbEvents.filter((ev) => ev.id === BULB && ev.kind === 'lava').map((ev) => ev.tile),
    };
}

describe('REWIND_CARRY_DROP_KILL — the drop-kill needs survive solveSegment\'s rewind', () => {
    afterEach(() => { resetRewindCarryCounts(); });

    it('ships OFF; the env name is on the worker channel; the wrapper restores', () => {
        expect(REWIND_CARRY_DROP_KILL_DEFAULT).toBe(false);
        if (ENV.SEEDLING_REWIND_CARRY_DROP_KILL === undefined) expect(REWIND_CARRY_DROP_KILL.enabled).toBe(false);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_REWIND_CARRY_DROP_KILL');
        const was = REWIND_CARRY_DROP_KILL.enabled;
        expect(withRewindCarryDropKill(true, () => REWIND_CARRY_DROP_KILL.enabled)).toBe(true);
        expect(withRewindCarryDropKill(false, () => REWIND_CARRY_DROP_KILL.enabled)).toBe(false);
        expect(REWIND_CARRY_DROP_KILL.enabled).toBe(was);
    });

    it('carries the entry (needs and planOpts, a fresh cache) only ON, and only from a run that holds one', () => {
        const opts = () => ({});
        const from = {};
        setDropKillNeeds(from, [{ what: 'a need', aims: [{ x: 1, y: 2 }], allowTeleporter: null }], opts);
        const off = {};
        expect(withRewindCarryDropKill(false, () => carryDropKillNeeds(from, off, 5))).toBe(false);
        expect(dropKillNeedsOf(off)).toBeNull();
        expect(dropKillVetoFor(off)).toBeNull();
        const on = {};
        expect(withRewindCarryDropKill(true, () => carryDropKillNeeds(from, on, 6))).toBe(true);
        expect(dropKillNeedsOf(on)).toEqual(dropKillNeedsOf(from));
        expect(dropKillVetoFor(on)).not.toBeNull();
        const none = {};
        expect(withRewindCarryDropKill(true, () => carryDropKillNeeds({}, none, 7))).toBe(false);
        expect(dropKillNeedsOf(none)).toBeNull();
        expect(REWIND_CARRY_COUNTS).toMatchObject({ rewinds: 3, hadNeeds: 2, carried: 1 });
        expect(REWIND_CARRY_COUNTS.rows).toEqual([
            { t: 5, had: ['a need'], carried: false },
            { t: 6, had: ['a need'], carried: true },
        ]);
    });

    it('OFF: step 195\'s one rewind drops the needs; the press kills the Bulb unvetoed and its lava seals the exit', async () => {
        const r = await withWandChaserWindow(false, () => withRewindCarryDropKill(false, () => withBulbShove(false, solveStep195)));
        expect(REWIND_CARRY_COUNTS.rows).toEqual([{ t: 286, had: [EXIT_NEED], carried: false }]);
        expect(r.solved).toBe(false);
        expect(r.refusal).toContain('from tile (4,6) to (1,8)');
        expect(r.kills).toEqual([{ t: 353, by: 'press' }]);
        expect(r.lava).toEqual([{ tx: 3, ty: 7 }]);
    }, 120_000);

    it('ON: every rewind carries the needs and the veto holds the press until t395 (the knockback still lands it on (3,7))', async () => {
        const r = await withWandChaserWindow(false, () => withRewindCarryDropKill(true, () => withBulbShove(false, solveStep195)));
        expect(REWIND_CARRY_COUNTS.rows.length).toBe(6);
        expect(REWIND_CARRY_COUNTS.rows.every((row) => row.t === 286 && row.carried && row.had[0] === EXIT_NEED))
            .toBe(true);
        expect(r.solved).toBe(false);
        expect(r.refusal).toContain('from tile (4,7) to (1,8)');
        expect(r.kills).toEqual([{ t: 395, by: 'press' }]);
        expect(r.lava).toEqual([{ tx: 3, ty: 7 }]);
        expect(r.hits).toBe(0);
    }, 120_000);

    it('with BULB_SHOVE ON the step solves with no rewind, so the carry changes nothing', async () => {
        for (const carry of [false, true]) {
            resetRewindCarryCounts();
            const r = await withRewindCarryDropKill(carry, () => withBulbShove(true, solveStep195));
            expect(r).toMatchObject({ solved: true, ticks: 403, hits: 0, level: 75, kills: [], lava: [] });
            expect(REWIND_CARRY_COUNTS.rewinds).toBe(0);
        }
    }, 120_000);
});
