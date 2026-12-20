/**
 * ⛓ lab-maze-small-fixes — A REFUSED GROUP'S WORDS, PER EDITOR (⚖ the maintainer 2026-12-17, 618b202f, question 4: the
 * maze lab only). `editCore.applyOne` asks an adapter's optional `groupRefusalText`; every other editor's text stays
 * byte-equal. The roster is READ OFF THE SOURCE (every module that builds an `apply`-bearing adapter over `editCore`),
 * so a new editor lands in it or reds it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { applyOne, group } from './editCore.js';
import { createWorldSetAdapter } from './worldSetAdapter.js';
import { rulesEditAdapter } from '../apworldEditor/rulesEditAdapter.js';
import { bounceEditAdapter } from '../bounceRegionEditor/bounceEditAdapter.js';
import { createMazeEditAdapter, mazeEditAdapter } from '../mazeRoom/mazeEditAdapter.js';
import { createMazeSetAdapter } from '../mazeRoom/mazeSetAdapter.js';
import { createAtlasEditAdapter } from '../regionMarkingTool/atlasEditAdapter.js';
import { createSeedlingEditAdapter } from '../seedlingDemo/seedlingEditAdapter.js';
import { createSeedlingSetAdapter } from '../seedlingDemo/seedlingSetAdapter.js';

const MODULES = fileURLToPath(new URL('..', import.meta.url));
const OTHERS = {
    'apworldEditor/rulesEditAdapter.js': rulesEditAdapter,
    'bounceRegionEditor/bounceEditAdapter.js': bounceEditAdapter,
    'mazeRoom/mazeSetAdapter.js': createMazeSetAdapter(),
    'procgenCore/worldSetAdapter.js': null, // needs two parts; read by name below
    'regionMarkingTool/atlasEditAdapter.js': createAtlasEditAdapter({ levelView: () => null }),
    'seedlingDemo/seedlingEditAdapter.js': createSeedlingEditAdapter(),
    'seedlingDemo/seedlingSetAdapter.js': createSeedlingSetAdapter(),
};
/** The refusal a paste of two ops gives when its second member is refused with `said`. */
const refusal = (adapter, said) => {
    let n = 0;
    const apply = (record, op) => ((n += 1) === 1 ? { ok: true, op, record, description: 'done' } : { ok: false, reason: 'why', description: said });
    return applyOne({ ...adapter, apply }, {}, group('paste 1x1 at (6,2)', [{ op: 'a' }, { op: 'b' }]));
};

describe('a refused group, per editor', () => {
    it('the roster is every module that exports an edit adapter', () => {
        const found = [];
        const walk = (rel) => {
            for (const d of readdirSync(join(MODULES, rel), { withFileTypes: true })) {
                const r = rel ? `${rel}/${d.name}` : d.name;
                if (d.isDirectory()) {
                    if (d.name !== 'node_modules') walk(r);
                } else if (/Adapter\.js$/.test(d.name)
                    && /^export (function create\w*Adapter\(|const \w*Adapter = Object\.freeze\()/m.test(readFileSync(join(MODULES, r), 'utf8'))
                    && /^\s+apply(\(|: )/m.test(readFileSync(join(MODULES, r), 'utf8'))) found.push(r);
            }
        };
        walk('');
        expect(found.sort()).toEqual([...Object.keys(OTHERS), 'mazeRoom/mazeEditAdapter.js'].sort());
        expect(createWorldSetAdapter.toString()).not.toContain('groupRefusalText');
    });
    /** ⛔ MUTANT: the maze words used for every adapter — red. */
    it.each(Object.entries(OTHERS).filter(([, a]) => a))('%s keeps today\'s text, byte for byte', (_, adapter) => {
        expect(refusal(adapter, 'its own sentence.')).toEqual({
            ok: false,
            reason: 'why',
            description: 'editCore: member #2 of group "paste 1x1 at (6,2)" (2 ops) was REFUSED, so the WHOLE group is refused and '
                + 'the record is unchanged — its own sentence.',
        });
    });
    it('the maze room editor: the sentence, and that nothing was changed', () => {
        for (const adapter of [mazeEditAdapter, createMazeEditAdapter({ tileKinds: {} })]) {
            expect(refusal(adapter, 'Cannot place wall on an exit tile.')).toEqual({
                ok: false, reason: 'why', description: 'Cannot place wall on an exit tile. Nothing was changed.',
            });
        }
    });
});
