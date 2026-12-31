/**
 * seedlingDemo/fidelityCrusherJam.test — ⛓⛓ fidelity CRUSHERJAM (wave 76, `CONTACT_FIDELITY.crusherJamAware`; ON since the reprobe + jam flip):
 * a crusher charge whose FIRST step meets a Solid that nothing can move in the window is not a trigger.
 *
 * ⚖ the maintainer 2026-12-12 (planning-33): "Model the jam: W76 slice (Recommended)" — one OFF key, conservative on both open
 * questions (a pusher that can move the blocker keeps the lane; partial reach keeps the full lane — STOPPED, not
 * priced), game witnesses, the hammer's L107 leg request reused.
 *
 * The witnesses (`fixtures/crusherjam-witness/*.json`, recorded on `seedling_bot_ap_p4g` by
 * `scripts/procgen/probe-seedling-crusherjam.mjs --record`): L107 at the hammer leg's arrival, the defaults plan's
 * prefix replayed so the room's button arms `pulser@80,32`, which shoves `pushableblockfire@64,32` west under
 * `crusher@32,0`:
 *   · jam     — the player stands in the crusher's south lane: the game never hits it;
 *   · unjam   — then presses Fire beside the block: it glides back east, and the charge resumes and kills;
 *   · control — the pulser never armed, the block never moves: the crusher charges at once and kills.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import {
    CRUSHER_JAM_TAPES, JAM_ROOM, compareCrusherJamSample, crusherJamModelSamples, crusherJamTape,
} from '../../../scripts/procgen/probe-seedling-crusherjam.mjs';
import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { CONTACT_FIDELITY, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { crusherChargeJam, withCrusherBait } from './crusherBait.js';
import { crusherDanger } from './dangerMap.js';
import { ANYTIME_PASSES, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { withCrusherPass } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { createTapeStepper } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures', 'crusherjam-witness');
const witness = (name) => JSON.parse(readFileSync(join(FIX, `${name}.json`), 'utf8'));
const LEG = JSON.parse(gunzipSync(readFileSync(join(FIX, 'l107-leg-request.json.gz'))).toString('utf8'));
const TIMEOUT = 180_000;
const PAGE_FIRST_BUDGET = 640;
const ENV_SET = globalThis.process?.env?.SEEDLING_CRUSHER_JAM_AWARE !== undefined;

/** The tick runs of a per-tick boolean: `[[from, to], …]`. */
function runsOf(flags) {
    const out = [];
    let s = null;
    flags.forEach((v, i) => {
        if (v && s === null) s = i;
        if (!v && s !== null) { out.push([s, i - 1]); s = null; }
    });
    if (s !== null) out.push([s, flags.length - 1]);
    return out;
}

/** The model run of one witness tape, stopped AFTER tick `stop` (the stepper's own run object). */
function runAt(name, stop) {
    const tape = parseTape(JSON.stringify(crusherJamTape(name)));
    let run = null;
    const st = createTapeStepper(tape, { levelSource: atlasLevelSource(), onTick: (t, s, h, rn) => { run = rn; } });
    let r = st.next();
    while (!r.done && r.value.observation.t < stop) r = st.next();
    return run;
}

const SAMPLES = {};
async function samples(name) {
    SAMPLES[name] ??= await crusherJamModelSamples(parseTape(JSON.stringify(crusherJamTape(name))));
    return SAMPLES[name];
}

describe('CRUSHERJAM — the key', () => {
    it('ships ON, before `placedGrenadeLeavesCount`, with its env name in the solver channel (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_KEYS.at(-22)).toBe('crusherJamAware');
        if (!ENV_SET) expect(CONTACT_FIDELITY.crusherJamAware).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_CRUSHER_JAM_AWARE');
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });
});

describe('CRUSHERJAM — the game witnesses replay on the model', () => {
    for (const name of Object.keys(CRUSHER_JAM_TAPES)) {
        it(`${name}: every sampled tick's player, block and hits are the game's`, async () => {
            const w = witness(name);
            expect(w.page).toBe('seedling_bot_ap_p4g');
            expect(w.tape).toEqual(crusherJamTape(name));
            const m = await samples(name);
            expect(m.error).toBeNull();
            const dis = w.samples.flatMap((g) => compareCrusherJamSample(g.t, g, m.col[g.t]));
            expect(dis).toEqual([]);
            // The game's deaths: `dead_frames` steps on the sample AFTER the death tick.
            const gameDeaths = w.samples.filter((f, i) => i > 1 && f.deadFrames > w.samples[i - 1].deadFrames
                && w.samples[i - 1].deadFrames === w.samples[i - 2].deadFrames).map((f) => f.t - 1);
            expect((m.final?.deaths ?? []).map((d) => d.t)).toEqual(gameDeaths);
        }, TIMEOUT);
    }

    it('the jam witness: the player stands in the lane and is never hit, in the game and the model', async () => {
        const w = witness('jam');
        expect(w.samples.every((f) => f.hits === 0)).toBe(true);
        const m = await samples('jam');
        expect(m.final.deaths).toEqual([]);
        expect(m.final.contacts).toEqual([]);
        // the block settles under the crusher and stays: x 64 → 48 while the pulser pushes, then still
        const moves = runsOf(m.col.map((s, i) => i > 0 && !!s?.block && !!m.col[i - 1]?.block
            && s.block.x !== m.col[i - 1].block.x));
        expect(moves).toEqual([[3, 34]]);
        expect(m.col.at(-1).block).toEqual({ x: 48, y: 32 });
        expect(m.col.at(-1).crusher).toEqual({ x: 48, y: 16 });
    }, TIMEOUT);

    it('the unjam witness: the Fire press moves the block back east, and the charge kills when it clears', async () => {
        const m = await samples('unjam');
        expect(m.final.deaths.map((d) => d.t)).toEqual([423]);
        const w = witness('unjam');
        expect(w.samples.find((f) => f.t === 423).blocks[0].x).toBe(64);
    }, TIMEOUT);

    it('the control: an unjammed crusher in the same room charges at once and kills', async () => {
        const m = await samples('control');
        expect(m.final.deaths.map((d) => d.t)).toEqual([47, 94]);
        expect(m.col.at(-1).block).toEqual({ x: 64, y: 32 });
    }, TIMEOUT);
});

describe('CRUSHERJAM — the danger at the player, OFF vs ON, per witness', () => {
    const lanes = async (name) => {
        const m = await samples(name);
        return {
            off: runsOf(m.col.map((s) => (s?.dangerOff?.length ?? 0) > 0)),
            on: runsOf(m.col.map((s) => (s?.dangerOn?.length ?? 0) > 0)),
            why: m.col.find((s) => s?.dangerOff?.length)?.dangerOff[0],
        };
    };

    it('jam: OFF prices the lane as a trigger; ON prices nothing (the game: no hit)', async () => {
        const d = await lanes('jam');
        expect(d.why).toMatch(/^trigger lane S with a clear sight line/);
        expect(d.off).toEqual([[319, 520]]);
        expect(d.on).toEqual([]);
    }, TIMEOUT);

    it('unjam: ON names the lane once the block glides, through the killing tick', async () => {
        const d = await lanes('unjam');
        expect(d.off).toEqual([[319, 422]]);
        expect(d.on).toEqual([[392, 422]]);
    }, TIMEOUT);

    it('control: OFF and ON both name the lane (nothing jams it)', async () => {
        const d = await lanes('control');
        expect(d.off).toEqual([[0, 120]]);
        expect(d.on).toEqual(d.off);
    }, TIMEOUT);
});

describe('CRUSHERJAM — crusherChargeJam at the jam state', () => {
    const run = runAt('jam', 360);
    const id = JAM_ROOM.crusher;
    const c = run.entities('crushers').get(id);
    const solids = run.world.solidBoxesForMover(run.liveGeometryOpts(), id);

    it('the room is as the witness has it: the crusher parked, the block settled under it', () => {
        expect({ x: c.x, y: c.y }).toEqual({ x: 48, y: 16 });
        expect(run.entities('pushables').get(JAM_ROOM.block).rect).toMatchObject({ x: 48, y: 32 });
        expect(run.entities('crushersParked')).toBe(true);
        expect(run.entities('pushesSettled')).toBe(true);
    });

    it('south is jammed by the block while the pulser cannot clear it inside the window', () => {
        for (const w of [1, 7, 63]) {
            const r = crusherChargeJam(run, c, 'S', solids, w);
            expect(r.jammed).toBe(true);
            expect(r.blockers.map((b) => b.id)).toContain(JAM_ROOM.block);
        }
    });

    it('the window bound: once the pulser could glide it clear, the jam does not hold', () => {
        const r = crusherChargeJam(run, c, 'S', solids, 64);
        expect(r.jammed).toBe(false);
        expect(r.why).toMatch(/can be pushed W by pulser@80,32/);
    });

    it('PARTIAL REACH is not priced: a blocker the first step does not meet leaves the full lane (stricter)', () => {
        const shifted = solids.map((s) => (s.id === JAM_ROOM.block
            ? { ...s, y: s.y + 1, bottom: s.bottom + 1 } : s));
        const r = crusherChargeJam(run, c, 'S', shifted, 1);
        expect(r).toMatchObject({ jammed: false, why: 'the first step is clear' });
    });

    it('a fixed tile jams for any window; an off-snap crusher is never jammed', () => {
        expect(crusherChargeJam(run, c, 'E', solids, 10_000).jammed).toBe(true);
        expect(crusherChargeJam(run, { x: c.x + 1, y: c.y }, 'S', solids, 1).jammed).toBe(false);
        expect(() => crusherChargeJam(run, c, 'S', solids, 0)).toThrow(/window/);
    });

    it('the rects arm (CRUSHER_BAIT off) reads the same jam', () => {
        const box = playerBoxAt(48, 72);
        withCrusherBait(false, () => {
            const off = withContactFidelity({ crusherJamAware: false }, () => crusherDanger(run, box));
            const on = withContactFidelity({ crusherJamAware: true }, () => crusherDanger(run, box));
            expect(off.length).toBeGreaterThan(on.length);
            expect(on.filter((d) => /lane/.test(d.why))).toEqual([]);
            const far = withContactFidelity({ crusherJamAware: true }, () => crusherDanger(run, box, 200));
            expect(far.length).toBe(off.length);
        });
    });
});

/** The leg request solved as the page's first ask solves it. */
function solveLeg() {
    const req = JSON.parse(JSON.stringify(LEG.request));
    req.budgetWork = PAGE_FIRST_BUDGET;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    return solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) }, { passes });
}

describe('CRUSHERJAM — the hammer L107 leg under PARTIAL_DODGE_REPROBE', () => {
    it('is the hammer\'s leg', () => {
        expect(LEG.key).toBe('level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48');
    });

    it('the key OFF: the re-probe refuses at the crusher\'s trigger lane (not a budget refusal)', () => {
        // CRUSHER_PASS (ON by default) runs past this very crusher: what the re-probe alone says is asked without it
        const alone = () => withContactFidelity({ partialDodgeReprobe: true, crusherJamAware: false }, solveLeg);
        expect(alone().ok).toBe(true);
        const a = withCrusherPass(false, alone);
        expect(a.ok).toBe(false);
        expect(a.work).toBeLessThan(PAGE_FIRST_BUDGET);
        expect(String(a.message)).toMatch(/crusher:crusher@32,0 \(trigger lane S with a clear sight line/);
    }, TIMEOUT);

    it('the key ON: the re-probe solves, the same plan as the defaults', () => {
        const on = withContactFidelity({ partialDodgeReprobe: true, crusherJamAware: true }, solveLeg);
        const base = withContactFidelity({ partialDodgeReprobe: false, crusherJamAware: false }, solveLeg);
        expect(on.ok).toBe(true);
        expect(on.work).toBeLessThan(PAGE_FIRST_BUDGET);
        expect(base.ok).toBe(true);
        expect(on.plan.solution).toEqual(base.plan.solution);
    }, TIMEOUT);

    it('the key ON alone leaves the defaults plan as it was', () => {
        const on = withContactFidelity({ partialDodgeReprobe: false, crusherJamAware: true }, solveLeg);
        const off = withContactFidelity({ partialDodgeReprobe: false, crusherJamAware: false }, solveLeg);
        expect(on.ok).toBe(true);
        expect(on.plan.solution).toEqual(off.plan.solution);
        expect(on.work).toBe(off.work);
    }, TIMEOUT);
});
