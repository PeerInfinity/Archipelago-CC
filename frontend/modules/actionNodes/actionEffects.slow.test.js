/**
 * AN-EFFECTS-1 (slow tier): the exact search on every committed world is what it was before `shuts` existed.
 *
 * The model's shut rule reads each node's `shutBy` (actionModel.js `shutterOf`); a model with that field removed is the
 * model of before this slice. On every committed graph (none has `shuts`), `deriveActionLogic` over the model is
 * deep-equal to it over the same model with `shutBy` stripped: the rule is inert where no node shuts another. The
 * compiled presets' byte-identity (actionGraphCompiler.test.js) pins the rest of the output.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildActionModel } from './actionModel.js';
import { deriveActionLogic } from './actionSearch.js';
import { committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));

describe('every committed world: the search with the shut rule = the search without it', () => {
    const graphs = [...new Set(committedActionPresets().map((r) => r.graph))];
    it('there are committed worlds, and none has `shuts`', () => {
        expect(graphs.length).toBeGreaterThan(0);
        for (const g of graphs) expect(Object.values(read(g).nodes).filter((n) => n.shuts), g).toEqual([]);
    });
    it.each(graphs)('%s: deriveActionLogic deep-equal', (g) => {
        const model = buildActionModel(read(g));
        const before = { ...model, nodes: model.nodes.map(({ shutBy, ...n }) => { void shutBy; return n; }) };
        expect(model.nodes.every((n) => Array.isArray(n.shutBy) && n.shutBy.length === 0)).toBe(true);
        expect(deriveActionLogic(model)).toEqual(deriveActionLogic(before));
    }, 120_000);
});
