/**
 * seedlingDemo/hammerL107Reprobe.test — ⛓ SEEDLING HAMMER-PHASE L107: the crusher under `PARTIAL_DODGE_REPROBE`.
 * ⚖ The user approved the slice on 2026-12-10 ("(c) L107 fix (Recommended)"). Measure-first; NO switch: the defect is
 * the danger model's (a FIDELITY hand-over, `CC/docs/cloud-reports/seedling-hammer-l107-reprobe.md`), so these rows
 * pin the disagreement rather than a fix.
 *
 * The run is the page's own request (`seedling_bot_ap_p4h`, defaults) for the divergence-sweep leg
 * `level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48`. What the rows hold:
 *   1. OFF (defaults), the ladder's beam LANE walk is kept as a progress partial naming the crusher, driven, and the rest
 *      walked: a hitless plan into the goal room, and the run's own crusher never leaves its park.
 *   2. With `CONTACT_FIDELITY.partialDodgeReprobe`, the rest is re-probed from the stall's end and the crusher's TRIGGER
 *      LANE is the danger: the ladder refuses — not a budget refusal (far under the page's first 640 units).
 *   3. THE DISAGREEMENT (the hand-over): along that rest, the danger predicate (`dangerMap.crusherDanger`) prices the
 *      crusher's lane as a trigger on every tick the player is in it, while the run's own crusher step (`stepCrusher`
 *      with the run's solids) scans the same lane, charges, and does not move: its first 1 px step meets a Solid (a
 *      pushable block the room's pulser shoves under it, and which stays there).
 * Game witness of the OFF plan: the page's wasm play, `roomHits.max 0`, no divergence (the report's §6).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { CONTACT_FIDELITY, withContactFidelity } from './contactFidelity.js';
import { crusherRect, stepCrusher } from './crusher.js';
import { crusherDanger } from './dangerMap.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { rectsOverlap } from './levelWorld.js';
import { playerBoxAt } from './playerPhysicsV2.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l107-reprobe', 'l107-leg-request.json.gz')))
    .toString('utf8'));
const TIMEOUT = 120_000;
const PAGE_FIRST_BUDGET = 640;

/** The request solved as the page's first ask solves it (its own passes, the page's first budget). */
function solve() {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.budgetWork = PAGE_FIRST_BUDGET;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    return { a: solveAnytime({ ...tape, source, levelSource }, { passes }), tape, levelSource };
}

/** A fresh run at the request's arrival. */
function arrivalRun(tape, levelSource) {
    return replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null,
        scratchPersistence: tape.scratchPersistence === true });
}

/** The one crusher of the room, as the run has it (id + entity point). */
function theCrusher(run) {
    const live = [...(run.entities('crushers') ?? new Map())];
    expect(live).toHaveLength(1);
    const [id, c] = live[0];
    return { id, x: c.x, y: c.y };
}

/** Solved once at the module's default switches, for rows 1 and 3 (null when the environment turned the re-probe on). */
const OFF = CONTACT_FIDELITY.partialDodgeReprobe ? null : solve();

describe('L107 crusher — the leg OFF (defaults)', () => {
    it('is the leg the fixture says, and the re-probe is OFF by default', () => {
        expect(ROW.key).toBe('level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48');
        if (globalThis.process?.env?.SEEDLING_PARTIAL_DODGE_REPROBE === undefined) {
            expect(CONTACT_FIDELITY.partialDodgeReprobe).toBe(false);
        }
    });

    it.skipIf(OFF === null)('solves hitless inside the page\'s first budget, the run\'s crusher never moving', () => {
        const { a, tape, levelSource } = OFF;
        expect(a.ok).toBe(true);
        expect(a.work).toBeLessThan(PAGE_FIRST_BUDGET);
        expect(a.plan.verbs).toEqual(['dodge', 'walk']);
        const run = arrivalRun(tape, levelSource);
        const park = theCrusher(run);
        const h0 = run.playerHits.length;
        const d0 = run.playerDeaths.length;
        const parks = new Set();
        for (const [k, held] of a.plan.solution.entries()) {
            const s = a.plan.equipsAt?.get(k);
            if (s !== undefined) run.equipNow(s);
            run.advance(held);
            if (run.level === ROW.request.staging.boot.level) {
                const c = theCrusher(run);
                parks.add(`${c.x},${c.y}`);
            }
        }
        expect(run.playerHits.length - h0).toBe(0);
        expect(run.playerDeaths.length - d0).toBe(0);
        expect(run.level).not.toBe(ROW.request.staging.boot.level);
        expect([...parks]).toEqual([`${park.x},${park.y}`]);
        expect(run.crusherContacts).toEqual([]);
    }, TIMEOUT);
});

describe('L107 crusher — the leg with PARTIAL_DODGE_REPROBE', () => {
    it('refuses at the crusher\'s trigger lane, under the page\'s first budget (not a budget refusal)', () => {
        const { a } = withContactFidelity({ partialDodgeReprobe: true }, solve);
        expect(a.ok).toBe(false);
        expect(a.work).toBeLessThan(PAGE_FIRST_BUDGET);
        const m = String(a.message ?? '');
        expect(m).toMatch(/combat ladder is EXHAUSTED/);
        expect(m).toMatch(/crusher:crusher@32,0 \(trigger lane S with a clear sight line/);
    }, TIMEOUT);
});

describe('L107 crusher — THE DISAGREEMENT (fidelity hand-over)', () => {
    it.skipIf(OFF === null)('on the OFF plan\'s walk through the lane: the danger names lane S, the run\'s charge cannot step', () => {
        const { a, tape, levelSource } = OFF;
        const run = arrivalRun(tape, levelSource);
        const level = run.level;
        let priced = 0;
        let jammed = 0;
        const blockers = new Set();
        for (const held of a.plan.solution) {
            run.advance(held);
            if (run.level !== level) break;
            const box = playerBoxAt(run.state.x, run.state.y);
            const named = crusherDanger(run, box).filter((d) => d.kind === 'crusher');
            if (named.length === 0) continue;
            priced += 1;
            expect(named[0].why).toMatch(/^trigger lane S with a clear sight line/);
            // the run's own question, at its own inputs (`levelRun.crusherCtx`'s shape)
            const c = theCrusher(run);
            const boxes = run.world.solidBoxesForMover(run.liveGeometryOpts(), c.id);
            const r = stepCrusher({ id: c.id, x: c.x, y: c.y, t: -1 }, {
                solids: (rr) => boxes.find((b) => rectsOverlap(rr, b)) ?? null, lineSolids: boxes,
                playerBox: box, playerPoint: { x: run.state.x, y: run.state.y } });
            expect(r.scan.dir).toBe('S');
            if (r.stopped && r.moved === 0 && r.crusher.x === c.x && r.crusher.y === c.y) {
                jammed += 1;
                for (const b of boxes) {
                    if (rectsOverlap(crusherRect({ x: c.x, y: c.y + 1 }), b)) blockers.add(b.id ?? b.tag);
                }
            }
        }
        // MEASURED: 52 ticks of the walk are priced as lane-S triggers, and on every one the charge is jammed.
        expect(priced).toBeGreaterThan(40);
        expect(jammed).toBe(priced);
        expect([...blockers]).toEqual(['pushableblockfire@64,32']);
    }, TIMEOUT);
});
