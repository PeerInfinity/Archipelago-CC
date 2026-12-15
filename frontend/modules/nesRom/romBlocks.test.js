/**
 * nes-maze-rom S8: blocks, sinks and buttons on the ROM (engine 0.8.0, data format 4). The block fixtures
 * (blockWorld.testkit.js) are built into a ROM and driven through the PAD LAYER (nesMazeDiff `rig.pad`). After every
 * press and every grant the ROM (debug mirror + mailbox: the room's block cells, the latched buttons and the tokens in
 * the inventory included) must equal the packed model, and the model must equal mazeRoom `step` (blocks, latches,
 * position, facing, checks). packedBlocks.test.js holds the model against `step` exhaustively; this file holds the ROM
 * against the model.
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig, mulberry32 } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { blockFixtureRules } from './blockWorld.testkit.js';

const rel = loadEngineRelease();
const FIXTURES = blockFixtureRules();

/** A seeded pad walk with grants: `steps` events; each item granted at a random point. Moves dominate (pushes). */
export function blockPadWalk(world, seed, steps, { vanilla = false, gateMode = 0 } = {}) {
    const r = mulberry32(seed);
    const rig = createRig(world, { vanilla, gateMode, exits: 'cycle' });
    rig.boot();
    const items = world.built.packed.manifest.items.filter((it) => !it.retired).map((it) => it.id);
    const grantAt = new Map(items.map((id) => [Math.floor(r() * steps), id]));
    const actions = world.built.packed.manifest.actions?.length ?? 0;
    for (let i = 0; i < steps && rig.divergences.length === 0; i++) {
        if (!vanilla && grantAt.has(i)) rig.grant(grantAt.get(i));
        const p = r();
        if (rig.menuOpen) rig.pad({ start: true });
        else if (!actions || p < 0.7) rig.pad({ dir: Math.floor(r() * 4) });
        else if (p < 0.8) rig.pad({ dir: Math.floor(r() * 4), bHeld: true });
        else if (p < 0.95) rig.pad({ a: true });
        else rig.pad({ select: true });
    }
    return rig.result();
}

describe('the block fixtures on the ROM: pushes, sinks, hold and latch buttons, token gates (0 divergences vs the model and step)', () => {
    for (const [name, rules] of Object.entries(FIXTURES)) {
        it(`${name}: seeded pad walks with grants (both gate modes), and the vanilla walk`, () => {
            const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
            const n = { pushes: 0, sinks: 0, latches: 0, refused: 0 };
            for (const [seed, gateMode] of [[1, 0], [2, 1], [3, 0]]) {
                const res = blockPadWalk(world, seed, 160, { gateMode });
                expect(res.divergences).toEqual([]);
                for (const k of Object.keys(n)) n[k] += res[k] ?? 0;
            }
            const v = blockPadWalk(world, 7, 160, { vanilla: true });
            expect(v.divergences).toEqual([]);
            expect(n.refused).toBeGreaterThan(0);
            console.log(`romBlocks ${name}: ${JSON.stringify(n)}`);
        }, 60_000);
    }
});
