/**
 * The SCRIPTED tile definition (`scriptedStep` + the helper bodies) on the fixed `SAMPLE` of `seedling_playthrough_maze`
 * regions, which must agree line for line with the NATIVE engine on the same regions.
 *
 * ⚖ the maintainer 2026-11-02 CI manual-only P3: TRAIN tier — moved out of `deriveLevelWorldLogic.slow.test.js`, which runs on
 * every push. This SUPERSEDES the 2026-10-21 ruling "Native all + scripted sample" for push: it runs on js-land/** train
 * pushes and on dispatch (`-f train=true`). design-2's rule: a slice that touches tileStep.js, maze_tiles.helpers.json,
 * maze_tiles.py or an engine primitive runs it (CI dispatch or cloud, not the box) before designer review, and reports it.
 * The full scripted pass over EVERY region stays the calib tier's (`deriveLevelWorldLogic.calib.test.js`).
 *
 *   npm run test:unit:train -- frontend/modules/mazeRoom/tileSpike/deriveLevelWorldLogic.train.test.js
 */
import { describe, it, expect } from 'vitest';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { RULES, ATLAS, SAMPLE, PERMISSIVE, OPEN_WALK_INS, OPEN_SAND_TRAPS, OPEN_DRILLS } from './deriveLevelWorldLogic.fixture.js';

describe('seedling_playthrough_maze — the scripted tile definition on the sample', () => {
    it('scripted tile definition on the sample — and it agrees with the native one', () => {
        for (const r of SAMPLE) expect(Object.keys(RULES.preset_sidecars['1'])).toContain(r);
        // ⛓ the native lines it is compared with — the same call the slow tier's native case makes for its own sample checks.
        const sampleLines = certifyPlaythroughMaze(RULES, HELPERS, { native: true, regions: SAMPLE, atlas: ATLAS, permissive: PERMISSIVE }).lines;
        const { problems, lines } = certifyPlaythroughMaze(RULES, HELPERS, { native: false, regions: SAMPLE, atlas: ATLAS, permissive: PERMISSIVE });
        // ⛓ tile-k-arm-prime added the L78 Wand-only reach ARM' (a row term) leaves in the tiles (the sample's level_78__r0c2
        //   certifies L78's whole level world); ⛓ tile-dead-prune: that row left with r8c8, a dead sub-region (pruned), so the
        //   L78 world has no problem now. ⛓ rules-checker-fixes F2: OPEN_L63 closed too (the fixture's note).
        // ⛓ rules-checker-fixes F3: the sample's two OPEN_WALK_INS rows (L38 r8c9's chest, L101 r4c2's pole; the fixture's note).
        // ⛓ rules-l8-weapon: and L8's sand trap rows, the sample's whole world of them.
        expect([...problems].sort()).toEqual([...OPEN_WALK_INS.filter((row) => SAMPLE.some((r) => row.startsWith(`${r} `))),
            ...OPEN_SAND_TRAPS.filter((row) => row.startsWith('level_8__')),
            // ⛓ rules-l88-drill: and L28's drill rows, likewise; a way out of r6c0, which the sample does not list, is not priced.
            ...OPEN_DRILLS.filter((row) => row.startsWith('level_28__') && (row.startsWith('level_28__r0c6 ') || !row.includes('(walk-in')))].sort());
        expect(lines).toEqual(sampleLines);
        // ⛓ RULES l63-pole-crossings: the poles' Ghost Sword arm grows L63's subset universe 4x; measured scripted on its two
        // sample regions, main's preset 18.6 + 17.8 s → 61.7 + 58.8 s (+84 s over the ~450 s pass), so 600 s left too thin a margin.
        // ⛓ tile-k-bprime-lure: 900 → 1,800 s — CI wall 1,103 s at fdcc3c58f5 (550 s at base 4ff463e955): the sample's
        // level_40__r23c29 certifies L40's world, whose item axis K-b′'s lure gates grow ×6 (512 → 3,072 points); ~1.6× headroom.
        // ⛓ rules-checker-fixes F3 (walk-ins): measured NATIVE on the sample 72 s → 107 s (+48%; L12's one world is most of it);
        // the scripted pass scales with it, so 1,800 → 2,700 s keeps the ~1.6× headroom over a ~1,650 s pass.
    }, 2_700_000);
});
