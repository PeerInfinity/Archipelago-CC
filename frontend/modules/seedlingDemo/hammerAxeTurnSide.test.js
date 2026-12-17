/**
 * seedlingDemo/hammerAxeTurnSide.test — ⛓ SEEDLING HAMMER L101: the L101 spinning-axe wall (`AXE_TURN_SIDE`, OFF).
 * ⚖ The user approved the slice on 2026-12-06 ("L101 axe wall (Recommended)").
 *
 * The state is the page's own request for the divergence-sweep leg `level_101__r4c2 <- in_L100_288_96 ->
 * exit:out_stairsup_48_96` (goal `wasm-exit-101`, boot L101 (288,240), budget 2560, its second ask), captured on
 * `seedling_bot_ap_p4h` under env set A, unchanged; its level source is the request's own atlas records. The planner's
 * corridor goes round `spinningaxe@80,224`'s hub against the blade's turn, so no stall of it is clean.
 *   - OFF (no switch set): the combat ladder is EXHAUSTED on the axe; REFUSED (answer `71073139da78`), the arm not asked.
 *   - ON: the corridor through a via on the other side of the hub (88,248) turns with the blade; after a 4-tick stall
 *     at sample 150 it is SOLVED: 318 ticks, 0 hits, 0 deaths, in L102 (answer `587f06255c5c`), work 22. The same plan,
 *     played on the wasm game twice, has 0 contact ticks (the slice's evidence, `game/solver-l101-turnside-on.*`).
 * No switch of set A is needed (the request alone refuses OFF and solves ON); the rows set none. Default tier: each
 * solve takes about a second.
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
import { AXE_TURN_SIDE_COUNTS, resetAxeTurnSideCounts, withAxeTurnSide } from './axeTurnSide.js';
import { withAxeHubHug } from './axeHubHug.js';
import { withBulbShove } from './bulbShove.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l101-axe', 'l101-leg-request.json.gz')))
    .toString('utf8'));
const TIMEOUT = 120_000;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function solve(on, pairOff = false) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(ROW.request);
    const levelSource = levelSourceFromAtlas(source.records);
    resetAxeTurnSideCounts();
    const ask = () => withAxeTurnSide(on, () => solveAnytime({ ...tape, source, levelSource }, { passes }));
    const answer = pairOff ? withBulbShove(false, () => withAxeHubHug(false, ask)) : ask();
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
    return { answer, hash: sha(text), play, counts: { ...AXE_TURN_SIDE_COUNTS, rows: [...AXE_TURN_SIDE_COUNTS.rows] } };
}

describe('AXE_TURN_SIDE — the L101 leg (in_L100 -> stairs up, the spinning-axe wall)', () => {
    it('the fixture is the captured request (boot L101, budget 2560)', () => {
        expect(ROW.key).toBe('level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96');
        expect(ROW.request.staging.boot).toEqual({ level: 101, x: 288, y: 240 });
        expect(ROW.request.budgetWork).toBe(2560);
        expect(ROW.goal).toBe('wasm-exit-101');
    });

    it('OFF: refused on the axe, the arm never asked', () => {
        // recorded before the L74/L75 pair went ON (2026-12-16): both pinned OFF, the BEFORE values kept (ON, both
        // still refuse on the axe, with another text: report `seedling-hammer-l74-l75.md`)
        const r = solve(false, true);
        expect(r.answer.ok).toBe(false);
        expect(r.hash).toBe('71073139da78');
        expect(String(r.answer.message)).toContain('spinningaxe@80,224');
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('ON: solved hitless round the other side of the hub (318 t, 0 hits, 0 deaths, L102)', () => {
        const r = solve(true);
        expect(r.answer.ok).toBe(true);
        expect(r.hash).toBe('587f06255c5c');
        expect(r.answer.work).toBeLessThanOrEqual(ROW.request.budgetWork);
        expect(r.play).toEqual({ ticks: 318, hits: 0, deaths: 0, level: 102 });
        expect(r.counts.asked).toBe(1);
        expect(r.counts.crossed).toBe(1);
        expect(r.counts.rows[0]).toMatchObject({ via: { x: 88, y: 248 }, stall: { at: 150, ticks: 4 }, why: null });
    }, TIMEOUT);
});
