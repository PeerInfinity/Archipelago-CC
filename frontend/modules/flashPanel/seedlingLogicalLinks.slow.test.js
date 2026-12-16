/**
 * ⛓⛓ LOGICAL SUB-REGION LINKS — the partition REBUILD check (⚖ the maintainer 2026-12-04: moved here from
 * `seedlingLogicalLinks.test.js`, block unchanged but for the per-test 30 s limit, which yields to this tier's 120 s).
 *
 * It rebuilds `atlases/seedling-subregion-partition.json` from the atlases and compares it byte for byte. That is
 * synchronous, CPU-bound work: on busy CI shards it timed out under the default tier's parallelism (4× on
 * 2026-12-04) and passed on rerun. The slow tier runs one file at a time with a whole CPU.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const abs = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const readJson = (rel) => JSON.parse(readFileSync(abs(rel), 'utf8'));
const PARTITION = readJson('./atlases/seedling-subregion-partition.json');

describe('the committed partition is the atlases\' own analysis (the generator\'s --check, in the suite)', () => {
    it('a fresh build is byte-identical, and a partition that disagrees with its atlas is refused by name', async () => {
        const gen = await import('../../../scripts/procgen/make-seedling-subregion-partition.mjs');
        const { compactJsonFile } = await import('../procgenPipeline/compactJson.js');
        const { doc } = await gen.buildSubRegionPartition();
        expect(compactJsonFile(doc)).toBe(readFileSync(abs('./atlases/seedling-subregion-partition.json'), 'utf8'));
        // Every region checked: a location's tile moved into another sub-region is a named problem.
        const atlas = readJson('./atlases/seedling-playthrough.json');
        const region = atlas.regions.find((r) => r.region_id === 'level_0');
        const entry = PARTITION.atlases[atlas.atlas_id].regions.level_0;
        expect(gen.partitionProblems(region, entry)).toEqual([]);
        // An exit standing on a walkable tile, re-bound to a sub-region it is not in.
        const exit = region.exits.find((e) => entry.rows[e.entrance_tile[1]][e.entrance_tile[0]] !== '.'
            && e.sub_region !== 'r14c0');
        const wrong = { ...region, exits: region.exits.map((e) => (e === exit ? { ...e, sub_region: 'r14c0' } : e)) };
        expect(gen.partitionProblems(wrong, entry).join('\n')).toContain(`"${exit.exit_id}"`);
    });
});
