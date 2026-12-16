/**
 * ⛓ SEEDLING HAMMER-PHASE WBA VERB HOLD (`seedling-hammer-wba-verbhold`; ⚖ the maintainer 2026-12-13) — the train-tier
 * witness of `WALK_BLADE_ARM_VERB_HOLD`. Three solves, ~30 s each.
 *
 * The witness is the L40 pocket boot (`prox-l40-turret-volley`'s header, `fidelityL40Bk2.l40Bk2PocketBoot`), solving
 * Boss Key 2 with `weighHypothesisChain` ON. The corpse weigh selects the Fire at t133 and walks to bump 2's stance
 * with it selected at t247.
 *   - WALK_BLADE_ARM ON, the hold OFF: the walk arm selects the sword there (its only row, `{t:247, level:40,
 *     from:'fire'}`). The bump lands at t263 instead of t268, the plan runs early, and it skips the bait of
 *     `bob@192,480`. REFUSED at 3702 t (the run has fallen into L43), and the refused prefix replays 2 hits on
 *     `bob@192,480` (t3650, t3680).
 *   - WALK_BLADE_ARM ON, the hold ON: the walk keeps the Fire (the hold's only row, `{t:247, level:40, held:'fire'}`,
 *     no arm row). SOLVED in 4692 t, and the plan replays hitless with no death. Its keys and equips are those of
 *     WALK_BLADE_ARM OFF.
 */
import { describe, expect, it } from 'vitest';

import { l40Bk2PocketBoot, l40Bk2Solve, L40BK2_D1_SWITCHES } from './fidelityL40Bk2.js';
import { buildTape } from './botDriverV1.js';
import { runTape } from './tapeRunner.js';
import { parseTape } from './tapeFormat.js';
import { atlasLevelSource } from './levelSource.js';
import {
    WALK_BLADE_ARM_COUNTS, WALK_BLADE_ARM_VERB_HOLD_COUNTS, resetWalkBladeArmCounts, resetWalkBladeArmVerbHoldCounts,
    withWalkBladeArm, withWalkBladeArmVerbHold,
} from './walkBladeArm.js';

/** Solve from the pocket boot; the plan (or refused prefix) folded onto the boot and replayed on a fresh run. */
async function pocket(wba, hold) {
    resetWalkBladeArmCounts();
    resetWalkBladeArmVerbHoldCounts();
    const boot = await l40Bk2PocketBoot();
    const { out, refusal } = await withWalkBladeArm(wba, () => withWalkBladeArmVerbHold(hold,
        () => l40Bk2Solve(boot, L40BK2_D1_SWITCHES)));
    const r = out ?? refusal;
    const perTick = r.perTick.map((k) => new Set(k));
    const folded = buildTape(perTick, boot.boot, 'wba-verbhold', { noclip: false, noDamage: false, noHazards: [], grants: [] });
    const tape = { ...boot, equips: [...(boot.equips ?? []), ...(r.equips ?? [])], tick_count: perTick.length,
        inputs: folded.inputs };
    const rep = runTape(parseTape(JSON.stringify(tape)), { levelSource: atlasLevelSource() });
    return {
        solved: out !== null, ticks: perTick.length, refused: refusal?.message ?? null, inputs: folded.inputs,
        equips: r.equips ?? [], hits: rep.playerHits.map((h) => ({ t: h.t, id: h.id ?? h.source })),
        deaths: rep.playerDeaths.length, arm: [...WALK_BLADE_ARM_COUNTS.rows],
        held: WALK_BLADE_ARM_VERB_HOLD_COUNTS.rows.map(({ t, level, held }) => ({ t, level, held })),
    };
}

describe('WALK_BLADE_ARM_VERB_HOLD — the L40 pocket boot\'s Boss Key 2 (WALK_BLADE_ARM ON)', () => {
    let offWba = null;

    it('hold OFF: the walk arm takes the Fire away from the corpse weigh, and the solve refuses with two bob hits', async () => {
        const r = await pocket(true, false);
        expect(r.arm).toEqual([{ t: 247, level: 40, from: 'fire', slot: 0 }]);
        expect(r.held).toEqual([]);
        expect(r.solved).toBe(false);
        expect(r.ticks).toBe(3702);
        expect(r.refused).toMatch(/in level 43/);
        expect(r.hits).toEqual([{ t: 3650, id: 'bob@192,480' }, { t: 3680, id: 'bob@192,480' }]);
    }, 900_000);

    it('WALK_BLADE_ARM OFF (the control): SOLVED in 4692 t, hitless', async () => {
        offWba = await pocket(false, false);
        expect(offWba.solved).toBe(true);
        expect(offWba.ticks).toBe(4692);
        expect(offWba.hits).toEqual([]);
        expect(offWba.deaths).toBe(0);
        expect(offWba.arm).toEqual([]);
    }, 900_000);

    it('hold ON: the walk keeps the Fire, and the solve SOLVES Boss Key 2 hitless with the control\'s own plan', async () => {
        const r = await pocket(true, true);
        expect(r.held).toEqual([{ t: 247, level: 40, held: 'fire' }]);
        expect(r.arm).toEqual([]);
        expect(r.solved).toBe(true);
        expect(r.ticks).toBe(4692);
        expect(r.hits).toEqual([]);
        expect(r.deaths).toBe(0);
        expect(offWba).not.toBeNull();
        expect(r.inputs).toEqual(offWba.inputs);
        expect(r.equips).toEqual(offWba.equips);
    }, 900_000);
});
