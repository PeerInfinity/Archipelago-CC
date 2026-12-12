/**
 * nes-maze-rom S3b: the engine features on the ROM, default tier. The world's ROM (engine
 * release + romImage) runs in jsnes, driven by the host harness (apnesHost); after every
 * input and grant the ROM must equal the engine model in packedStepper.js, and the model
 * must equal mazeRoom `step` (nesMazeDiff.mjs says what is compared):
 *   (a) the sphere walk to goal = 1 on procgen_maze AP_3 and procgen_topdown AP_1, each
 *       check echoed back through the item ring (S4's concept_maze AP_1: romConceptMaze.test.js);
 *   (b) seeded random walks with random grants (bounded here; full size in the slow tier);
 *   the vanilla walk (no host) to the goal; exits answered ARRIVE / STAY / PARK+ARRIVE;
 *   an input during EXIT_PENDING ignored and a save-state reload mid-EXIT_PENDING;
 *   the committed sphere-walk tapes replay exactly (tapes/, record-nes-tapes.mjs).
 * Properties only: no count measured from a preset is pinned as a literal.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    buildWorld, runRandomWalks, runSaveStateLeg, runSphereWalk, runStayParkWalk, runTape, runVanillaWalk, TAPE_GAME,
} from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { serializeTape, tapeFile, TAPE_WORLDS } from '../../../scripts/nesrom/record-nes-tapes.mjs';
import { readEnvelope } from '../seedlingDemo/tapeEnvelope.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const worlds = new Map();
const world = (p) => {
    if (!worlds.has(p)) worlds.set(p, buildWorld({ engine: rel.engine, layout: rel.layout, rules: readPresetRules(join(REPO, 'frontend/presets', p)) }));
    return worlds.get(p);
};
const GOAL_WORLDS = ['procgen_maze/AP_3', 'procgen_topdown/AP_1'];
const clean = (r) => { expect(r.error).toBeUndefined(); expect(r.divergences).toEqual([]); };

describe('(a) sphere walks: every sphere_log location in order, checks echoed through the ring', () => {
    for (const p of GOAL_WORLDS) {
        it(`${p}: goal = 1, 0 divergences vs the model and step; the end mailbox equals the model's`, () => {
            const r = runSphereWalk({ world: world(p) });
            clean(r);
            expect(r.goal).toBe(1);
            expect(r.goal_frame).toBeGreaterThan(0);
            expect(r.checks).toBeGreaterThanOrEqual(r.locations);
            expect(r.grants).toBe(r.checks); // the server echoes every check as its item
            expect(r.host.ring_writes).toBe(r.grants);
            expect(r.exits).toBeGreaterThan(0);
            expect(r.refused).toBe(0); // the planner's steps are all accepted
            expect(r.transitions).toEqual(expect.arrayContaining([expect.stringMatching(/^BOOT_WAIT@/), expect.stringMatching(/^PLAYING@/)]));
            const env = readEnvelope(JSON.stringify(r.tape));
            expect(env.game).toBe(TAPE_GAME);
            expect(env.inputs.length).toBe(r.moves);
        });
    }
});

describe('(b) random walks with random grant schedules (bounded; the slow tier runs ≥ 1,000)', () => {
    for (const [p, walks] of [['procgen_maze/AP_3', 12], ['procgen_topdown/AP_1', 8]]) {
        it(`${p}: ${walks} walks × 80 inputs, exits answered with the vanilla ARRIVE, 0 divergences`, () => {
            const r = runRandomWalks({ world: world(p), walks, moves: 80, seed: 3, grantRate: 0.08 });
            expect(r.runs.flatMap((x) => x.divergences)).toEqual([]);
            expect(r.total.moves).toBe(walks * 80);
            expect(r.total.step_refusal_agree).toBe(r.total.moves);
            for (const f of ['accepted', 'refused', 'grants', 'unknown_grants']) expect(r.total[f], f).toBeGreaterThan(0);
            expect(r.runs.every((x) => x.tape === undefined)).toBe(true); // tapes are kept for failing walks only
        });
    }
});

describe('vanilla: no host attaches; the ROM plays the world itself (spec §8)', () => {
    for (const p of GOAL_WORLDS) {
        it(`${p}: BOOT_WAIT times out into VANILLA; a scripted walk reaches goal = 1; each check granted its own item once`, () => {
            const r = runVanillaWalk({ world: world(p) });
            clean(r);
            expect(r.vanilla).toBe(true);
            expect(r.transitions).toEqual(expect.arrayContaining([expect.stringMatching(/^VANILLA@/)]));
            expect(r.transitions.some((s) => /^PLAYING@|^AWAIT_ARRIVAL@/.test(s))).toBe(false);
            expect(r.goal).toBe(1);
            expect(r.vanilla_grants).toBe(r.checks);
            expect(r.model_vanilla_grants).toBe(r.checks);
            expect(r.host).toBeNull();
        });
    }
});

describe('exits answered with ARRIVE, STAY and PARK then ARRIVE; save states', () => {
    // topdown AP_1's rooms are large: 300 random moves reach 2 exits, and PARK is the cycle's third answer
    const STAY_PARK_MOVES = { 'procgen_topdown/AP_1': 600 };
    for (const p of GOAL_WORLDS) {
        it(`${p}: STAY puts the player back, PARK parks until ARRIVE; 0 divergences`, () => {
            const r = runStayParkWalk({ world: world(p), moves: STAY_PARK_MOVES[p] ?? 300 });
            clean(r);
            expect(r.stays).toBeGreaterThan(0);
            expect(r.parks).toBeGreaterThan(0);
            expect(r.arrives).toBeGreaterThan(1);
        });
    }

    for (const p of GOAL_WORLDS) {
        it(`${p}: an input during EXIT_PENDING is ignored; a save-state reload mid-EXIT_PENDING resends the answer and refills the ring`, () => {
            // A walk's play-on after the answer may cross another exit, so the host's last answer is no longer the
            // saved exit's: it must then NOT resend (the caller answers anew). Both ways are pinned; seeds are tried
            // until one keeps the answer (S4: concept_maze seed 1 does not, nor AP_3 seed 3, measured).
            let kept = null;
            for (let seed = 1; seed <= 4 && !kept; seed++) {
                const r = runSaveStateLeg({ world: world(p), seed });
                clean(r);
                expect(r.ignored).toBe(1);
                expect(r.refilled).toBeGreaterThan(0);
                expect(r.resent, `seed ${seed}`).toBe(r.answer_kept ? 1 : 0);
                if (r.answer_kept) kept = r;
            }
            expect(kept, 'no seed kept the answer across the play-on').not.toBeNull();
        });
    }
});

describe('the committed sphere-walk tapes (tapes/, scripts/nesrom/record-nes-tapes.mjs)', () => {
    for (const p of TAPE_WORLDS) {
        it(`${p}: the tape replays with 0 divergences to goal = 1, and a fresh recording is the same text`, () => {
            const text = readFileSync(tapeFile(p), 'utf8');
            const tape = JSON.parse(text);
            readEnvelope(text);
            const w = world(p);
            const ident = `world ${w.built.packed.manifest.rom_id} on ${rel.layout.engine} ${rel.layout.engine_version}`;
            expect(`world ${tape.world.rom_id} on ${tape.engine}`, `the tape was recorded on another world or engine: re-record with node scripts/nesrom/record-nes-tapes.mjs --write (now: ${ident})`).toBe(ident);
            const r = runTape(tape, { world: w });
            clean(r);
            expect(r.goal).toBe(1);
            expect(r.frames).toBe(tape.tick_count);
            const fresh = runSphereWalk({ world: w });
            expect(r.mailbox_digest).toBe(fresh.mailbox_digest);
            expect(serializeTape({ ...fresh.tape, name: tape.name, description: tape.description, engine: tape.engine })).toBe(text);
        });
    }
});
