// TRAIN tier (⚖ the maintainer 2026-11-02, CI manual-only P5): each row is a whole L75 solve (tens of seconds). Runs on js-land/**
// train pushes and on dispatch (`-f train=true`), NOT on a slice push. `npm run test:unit:train`.
/**
 * seedlingDemo/hammerAxeHubHug.train.test — ⛓ SEEDLING HAMMER AXE-L75: the L75→L71 spinning-axe wall (`AXE_HUB_HUG`,
 * OFF). ⚖ The user queued the slice on 2026-12-06 ("L75→L71 spinning-axe wall (Recommended)").
 *
 * The state is the page's own request A1 40:2 (`goal wasm-exit-75`, boot L75 (64,16), budget 2560), captured on
 * `seedling_bot_ap_p4h` under env set A, unchanged; its level source is the request's own atlas records. The leg's
 * corridor crosses the reach of a clockwise axe that laps the player from behind: the walker's tile-centre corridor
 * spends 139 ticks in reach with a full stop at each bend, longer than any phase window the runners leave.
 *   - OFF: the AXE arm's doorstep stalls, detours and timing rung find no clean crossing; the leg is REFUSED
 *     (answer `c2ef30e8a5e6`).
 *   - ON: the corridor's interior bends are pulled toward the hub, walked pass-through, entered 4 px off the first
 *     in-reach bend, after a 22-tick stall at offset 46: SOLVED, 330 ticks, 0 hits, 0 deaths (answer `b4b4601eb777`),
 *     answered within the page's 2560 budget (work 2562: the meter's last step). The same plan, played on the wasm game twice, has 0 contact ticks (the slice's
 *     evidence directory, `game/solver-40-2-on-2560.*`).
 * ⛓ L72 SERIES STAND: those two rows were recorded with `PHASE_SERIES_PARTIAL` and `PHASE_DODGE_ASK_PER_PREVIEW` OFF (both
 * now ON by default) and keep their values under it. At the defaults the leg is still solved hitless by another plan
 * (365 t for 330, 1032 units for 2562): its own row.
 * Only `partialDodgeReprobe` of set A is needed (leave-one-out, the slice report); the rows set it alone.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { withContactFidelity } from './contactFidelity.js';
import { withPhaseDodgeAskPerPreview } from './phaseDodgeAskPerPreview.js';
import { withPhaseSeriesPartial } from './phaseSeriesPartial.js';
import { AXE_HUB_HUG_COUNTS, resetAxeHubHugCounts, withAxeHubHug } from './axeHubHug.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-axe-l75', 'a1-40-2-request.json.gz')))
    .toString('utf8'));
const TIMEOUT = 300_000;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

/** `phase`: the two L72 SERIES STAND switches (false = as the BEFORE rows were recorded, true = the defaults). */
function solve(on, phase = false) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(ROW.request);
    const levelSource = levelSourceFromAtlas(source.records);
    resetAxeHubHugCounts();
    const answer = withPhaseSeriesPartial(phase, () => withPhaseDodgeAskPerPreview(phase, () =>
        withContactFidelity({ partialDodgeReprobe: true }, () =>
            withAxeHubHug(on, () => solveAnytime({ ...tape, source, levelSource }, { passes })))));
    const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
    let play = null;
    if (answer.ok) {
        const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null,
            scratchPersistence: tape.scratchPersistence === true });
        const h0 = run.playerHits.length;
        const d0 = run.playerDeaths.length;
        for (const [k, held] of answer.plan.solution.entries()) {
            const slot = answer.plan.equipsAt?.get(k);
            if (slot !== undefined) run.equipNow(slot);
            run.advance(held);
        }
        play = { ticks: answer.plan.solution.length, hits: run.playerHits.length - h0,
            deaths: run.playerDeaths.length - d0, level: run.level };
    }
    return { answer, hash: sha(text), play, counts: { ...AXE_HUB_HUG_COUNTS, rows: [...AXE_HUB_HUG_COUNTS.rows] } };
}

describe('AXE_HUB_HUG — request A1 40:2 (L75 → exit 75, the spinning-axe wall)', () => {
    it('the fixture is the captured request (boot L75, budget 2560)', () => {
        expect(ROW.request.staging.boot).toEqual({ level: 75, x: 64, y: 16 });
        expect(ROW.request.budgetWork).toBe(2560);
        expect(ROW.goal).toBe('wasm-exit-75');
    });

    it('OFF: refused, the arm never asked', () => {
        const r = solve(false);
        expect(r.answer.ok).toBe(false);
        expect(r.hash).toBe('c2ef30e8a5e6');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON: solved hitless at the page budget (330 t, 0 hits, 0 deaths)', () => {
        const r = solve(true);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe('b4b4601eb777');
        // the anytime meter is checked between steps, so the answering step may overrun the 2560 by its own cost
        expect(r.answer.work).toBe(2562);
        expect(r.play).toMatchObject({ ticks: 330, hits: 0, deaths: 0 });
        expect(r.counts.crossed).toBeGreaterThanOrEqual(1);
        expect(r.counts.rows.find((x) => x.stall)?.stall).toEqual({ at: 46, ticks: 22 });
    }, TIMEOUT);

    it('ON at the phase switches\' defaults: solved hitless by another plan (365 t, 0 hits, 0 deaths)', () => {
        const r = solve(true, true);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe('c61c4192fd57');
        expect(r.answer.work).toBe(1032);
        expect(r.play).toMatchObject({ ticks: 365, hits: 0, deaths: 0, level: 71 });
    }, TIMEOUT);
});
