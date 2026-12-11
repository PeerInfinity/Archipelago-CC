/**
 * ⛓ tile-dead-prune (PROTOTYPE) — the dead prune on the DELIVERED set. One producer build; every pin re-derives its subject
 * from the build's own dead-test inputs (`deadPruneInputs`), so no level literal decides anything. Each pin has a MUTANT.
 *   - the dead set recomputed from data equals the set the producer pruned, and the committed atlas is a fixed point;
 *   - the order (B, fewest tiles first) is invariant under a shuffled input; the sorted-id mutant prunes a different set;
 *   - the keep-cases: every member kept as "a way through" carries a witness that really is one (re-walked here);
 *   - the "harmless alone" mutant (each member whose removal ALONE moves nothing, removed together) loses seed-1 reach;
 *   - 0 renames: every surviving member keeps its stable id, and no level's subgraph collapsed.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { findDeadSubRegions } from './seedlingDeadSubRegions.js';
import { evalRule, sphereSweep } from './seedlingDarkTrapGateCensus.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));

const P = await import('./make-seedling-playthrough-rules.mjs');
const doc = P.buildPlaythroughAtlas();
const { apRegions, atlas: pre, order, alsoOwned } = P.deadPruneInputs;
const pruned = P.deadSubRegions.map((d) => d.name).sort();
const run = (opts = {}) => findDeadSubRegions(apRegions, pre, { order, alsoOwned, ...opts });

// seed-1 sphere sweep over AP regions with a set dropped
const START = 'Menu';
function sweep(drop) {
    const regions = new Map();
    const locations = [];
    for (const [name, reg] of Object.entries(apRegions)) {
        if (drop.has(name)) continue;
        regions.set(name, { exits: (reg.exits ?? []).filter((e) => !drop.has(e.connected_region)).map((e) => ({ to: e.connected_region, rule: e.access_rule ?? { rule: 'True_' } })) });
        for (const l of reg.locations ?? []) locations.push({ name: l.name, item: l.item?.name ?? null, sources: [{ region: name, rule: l.access_rule ?? { rule: 'True_' } }] });
    }
    return sphereSweep({ regions, locations, start: START });
}
function moves(base, s, drop) {
    const loc = [...base.sphereOf.keys()].filter((k) => s.sphereOf.get(k) !== base.sphereOf.get(k));
    const reg = [...base.regionSphere.keys()].filter((k) => !drop.has(k) && s.regionSphere.get(k) !== base.regionSphere.get(k));
    return loc.length + reg.length;
}

describe('dead prune on the delivered set', () => {
    it('the dead set recomputed from data equals the pruned set, and the committed atlas holds none of it', () => {
        expect(pruned.length).toBeGreaterThan(0);
        expect(run().dead.map((d) => d.name).sort()).toEqual(pruned);
        const committed = readJson('frontend/modules/flashPanel/atlases/seedling-playthrough.json');
        const members = new Set(committed.regions.flatMap((r) => (r.subgraph?.sub_regions ?? []).map((s) => `${r.region_id}__${s}`)));
        expect(pruned.filter((n) => members.has(n))).toEqual([]);
        expect(committed.atlas_id).toBe(doc.atlas_id);
    });

    it('a fixed point: the test on the pruned build finds nothing more to prune', () => {
        const compiled = P.compilePlaythroughRules(structuredClone(doc));
        expect(findDeadSubRegions(compiled.rules.regions['1'], doc, { order, alsoOwned }).dead).toEqual([]);
        // mutant: without the plain binder's owned set, the maze-arm member(s) it protects come back as dead
        expect(findDeadSubRegions(compiled.rules.regions['1'], doc, { order }).dead.map((d) => d.name).sort()).toEqual([...alsoOwned].sort());
    });

    it('ORDER (B): a shuffled input gives the same set; the sorted-id mutant gives a different one', () => {
        let seed = 7;
        const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
        for (let k = 0; k < 3; k++) {
            const shuffled = (xs) => order([...xs].sort(() => rnd() - 0.5));
            expect(run({ order: shuffled }).dead.map((d) => d.name).sort()).toEqual(pruned);
        }
        const sortedId = run({ order: (xs) => [...xs].sort() }).dead.map((d) => d.name).sort();
        expect(sortedId).not.toEqual(pruned);
    });

    it('every "way through" keep carries a witness the walk confirms (no hand-kept list)', () => {
        const kept = run().kept.filter((k) => k.why === 'a way through');
        expect(kept.length).toBeGreaterThan(0);
        expect(run().kept.filter((k) => k.why !== 'a way through')).toEqual([]); // no non-monotone, no overflow keep
        const dead = new Set(pruned);
        for (const k of kept) {
            const inv = new Map(Object.entries(k.term));
            const lvl = `${k.name.split('__')[0]}__`;
            const walk = (without) => {
                const seen = new Set([k.P]);
                const stack = [k.P];
                while (stack.length) {
                    const r = stack.pop();
                    if (r === k.Q) return true;
                    for (const e of apRegions[r]?.exits ?? []) {
                        const t = e.connected_region;
                        if (t === without || dead.has(t) || seen.has(t) || !t.startsWith(lvl) || !evalRule(e.access_rule, inv)) continue;
                        seen.add(t);
                        stack.push(t);
                    }
                }
                return false;
            };
            expect(walk(null), `${k.name}: with it, ${k.P} reaches ${k.Q} under ${JSON.stringify(k.term)}`).toBe(true);
            expect(walk(k.name), `${k.name}: without it, ${k.P} must NOT reach ${k.Q}`).toBe(false);
        }
    });

    it('the "harmless alone" mutant: each empty member that moves nothing alone, removed TOGETHER, loses seed-1 reach', () => {
        const base = sweep(new Set());
        const { empty } = run();
        const alone = empty.filter((x) => moves(base, sweep(new Set([x])), new Set([x])) === 0);
        expect(alone.length).toBeGreaterThan(pruned.length);
        const all = new Set(alone);
        expect(moves(base, sweep(all), all)).toBeGreaterThan(0);
        const deadSet = new Set(pruned);
        expect(moves(base, sweep(deadSet), deadSet)).toBe(0);
    });

    it('0 renames: survivors keep their stable ids, and no subgraph collapsed', () => {
        const preSubs = new Map(pre.regions.filter((r) => r.subgraph).map((r) => [r.region_id, r.subgraph.sub_regions]));
        for (const r of doc.regions) {
            if (!preSubs.has(r.region_id)) continue;
            expect(r.subgraph, `${r.region_id} keeps a subgraph`).toBeTruthy();
            const gone = new Set(pruned.filter((n) => n.startsWith(`${r.region_id}__`)).map((n) => n.split('__')[1]));
            expect(r.subgraph.sub_regions).toEqual(preSubs.get(r.region_id).filter((s) => !gone.has(s)));
        }
    });
});
