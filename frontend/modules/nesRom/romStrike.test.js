/**
 * nes-maze-rom S7: item actions on the ROM (engine 0.7.0, data format 3). The strike fixtures
 * (itemActionWorld.testkit.js: a rock corridor and a room of footprint/stance rocks) are built into a ROM and
 * driven through the PAD LAYER (nesMazeDiff `rig.pad`: d-pad moves, B + d-pad turns, A uses the selected
 * action, Select picks the next usable one; ⚖ the maintainer 2026-12-14 4f7f35ae). After every press and every
 * grant the ROM (debug mirror + mailbox, the facing, the selection and the broken rocks included) must equal
 * the packed model, and the model must equal mazeRoom `step` (facing, broken, position, checks).
 * packedStrike.test.js holds the model against `step` exhaustively; this file holds the ROM against the model.
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig, mulberry32 } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { strikeFixtureRules } from './itemActionWorld.testkit.js';

const rel = loadEngineRelease();
const FIXTURES = strikeFixtureRules();

/** A seeded pad walk with grants: `steps` events; each item of the world granted at a random point. */
function padWalk(world, seed, steps, { vanilla = false } = {}) {
    const r = mulberry32(seed);
    const rig = createRig(world, { vanilla, exits: 'manual' });
    rig.boot();
    const items = world.built.packed.manifest.items.filter((it) => !it.retired).map((it) => it.id);
    const grantAt = new Map(items.map((id) => [Math.floor(r() * steps), id]));
    for (let i = 0; i < steps && rig.divergences.length === 0; i++) {
        if (!vanilla && grantAt.has(i)) rig.grant(grantAt.get(i));
        const p = r();
        if (rig.menuOpen) {
            // in the pause menu: the d-pad / Select move the marker (the selection); Start closes
            if (p < 0.3) rig.pad({ start: true });
            else if (p < 0.85) rig.pad({ dir: Math.floor(r() * 4) });
            else rig.pad({ select: true });
        } else if (p < 0.45) rig.pad({ dir: Math.floor(r() * 4) });
        else if (p < 0.6) rig.pad({ dir: Math.floor(r() * 4), bHeld: true });
        else if (p < 0.85) rig.pad({ a: true });
        else if (p < 0.93) rig.pad({ select: true });
        else rig.pad({ start: true });
    }
    return rig.result();
}

describe('the strike fixtures on the ROM: the pad layer, facing, TURN, USE, rocks (0 divergences vs the model and step)', () => {
    for (const [name, rules] of Object.entries(FIXTURES)) {
        it(`${name}: seeded pad walks with grants (hosted), and the vanilla walk`, () => {
            const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
            expect(world.built.packed.manifest.actions.length).toBeGreaterThan(0);
            let pad = 0, refused = 0, noInput = 0, menu = 0, waits = 0;
            for (const seed of [1, 2, 3]) {
                const res = padWalk(world, seed, 150);
                expect(res.divergences).toEqual([]);
                pad += res.pad_actions ?? 0; refused += res.refused; noInput += res.no_input ?? 0; menu += res.menu_presses ?? 0; waits += res.waits;
            }
            const v = padWalk(world, 7, 150, { vanilla: true });
            expect(v.divergences).toEqual([]);
            // the walk exercised what it is for: turns/uses taken, refusals (bumps) and presses that make no input
            expect(pad).toBeGreaterThan(0);
            expect(refused).toBeGreaterThan(0);
            expect(noInput).toBeGreaterThan(0);
            expect(menu).toBeGreaterThan(0); // the menu's marker moved the selection, and A then used it
            expect(waits).toBeGreaterThan(0); // the Wait entry was selected and used (turn + 1 only: compared each press)
        }, 60_000);
    }
});
