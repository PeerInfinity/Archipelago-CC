/**
 * ⛓ BOUNCE-1 — **A SHUFFLED SPIRAL NOBODY CAN FINISH IS REFUSED AT COMPILE** (⚖ the maintainer 2026-12-07).
 *
 * `shipped:library-spiral-demo` shipped (2026-09-16) with a Demo Bounce Pack of two entries whose rules gate on
 * "Right arrow", which neither carries: the spiral keeps a library entry's captured items as its pool, so the item
 * never existed and `loc_right` could never be reached (Generate.py's full accessibility refused it, 50/50 seeds).
 * Nothing in the pipeline said so. The pack now carries zone 0 (`bn_stack`, Right arrow); `stepCompile` runs the
 * all-state reach (`unreachableSentence`) and throws on a location nobody can reach.
 *
 * Red control: the served pack WITHOUT `bn_stack` (today's entries otherwise, restamped) — the 2026-09-16 pack.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import { SHIPPED_PRESETS } from './presetDefs.js';
import { prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { stampLibraryIdentity } from './regionLibraryValidator.js';
import { unreachableSentence } from './spiralSteps.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';

const served = (file) => JSON.parse(readFileSync(new URL(`../../region-libraries/${file}`, import.meta.url), 'utf8'));
const PRESET = SHIPPED_PRESETS.find((p) => p.id === 'shipped:library-spiral-demo');

/** The preset's world at `seed`, its bounce pack replaced by `bouncePack` (count = its entry count). */
async function build(bouncePack, seed = 1) {
    const resolvedLibraries = PRESET.state.libraries.map((ref) => {
        const library = ref.file === 'demo-bounce-pack.json' ? bouncePack : served(ref.file);
        const count = ref.file === 'demo-bounce-pack.json' ? bouncePack.entries.length : ref.count;
        return { library, count, source: 'served', file: ref.file };
    });
    const state = { ...structuredClone(PRESET.state), params: { ...PRESET.state.params, seed } };
    return runPresetHeadless(await prepareRunFromState(state, { resolvedLibraries, io: nodePackIo() }));
}

describe('the shuffled spiral refuses a world with a location nobody can reach', () => {
    it('⛔ red control: the bounce pack without bn_stack (no Right arrow) is refused, naming the item', async () => {
        const pack = served('demo-bounce-pack.json');
        const old = { ...pack, entries: pack.entries.filter((e) => e.entry_id !== 'bn_stack') };
        stampLibraryIdentity(old);
        await expect(build(old)).rejects.toThrow(
            /shuffled spiral: \d+ location\(s\) can never be reached.*loc_right.*no region of the world carries: Right arrow/);
    });

    it('the served pack (bn_stack carries Right arrow) builds a world where every location is reachable', async () => {
        for (const seed of [1, 2, 3]) {
            // eslint-disable-next-line no-await-in-loop
            const { rulesJson } = await build(served('demo-bounce-pack.json'), seed);
            expect(rulesJson.itempool_counts['1']['Right arrow']).toBe(1);
            expect(unreachableSentence(rulesJson)).toBeNull();
        }
    });
});
