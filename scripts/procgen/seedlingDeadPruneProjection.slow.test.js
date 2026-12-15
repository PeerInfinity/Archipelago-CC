/**
 * ⛓ tile-dead-prune — THE MAZE PROJECTION HOLDS (design-16 rulings (C) and (ii), 2026-12-12). The prune removes dead
 * sub-regions from the AP layer; the maze world projected from the atlas must not move, or the maze would allow (or stop)
 * a move the base did not. Both sides come from ONE producer build: the PRE-prune atlas the prune decided on
 * (`deadPruneInputs.atlas`, every member present, as the base had them) and the shipped atlas.
 *   (1) every level's projected payload equals the pre-prune projection, but for shared_world MEMBERSHIP (a pruned name
 *       leaves its member list, its rows, entrances and links); MUTANT: a member kept by the projection test, one of each
 *       kind of reason, pruned anyway, moves its level's payload (L58's seal member loses the entry gate it borders);
 *   (2) the members kept by the projection test are exactly the ones it names, each with its kind of reason, and without
 *       those keeps the dead test would prune exactly them on top of the pruned set.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { findDeadSubRegions } from './seedlingDeadSubRegions.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const ATLAS_FILE = 'frontend/modules/flashPanel/atlases/seedling-playthrough.json';

const P = await import('./make-seedling-playthrough-rules.mjs');
const M = await import('./make-seedling-playthrough-maze.mjs');
const { playthroughAtlasPartition } = await import('./make-seedling-subregion-partition.mjs');

const doc = P.buildPlaythroughAtlas();
const { apRegions, order, alsoOwned } = P.deadPruneInputs;
const pruned = new Set(P.deadSubRegions.map((d) => d.name));
const keptByProjection = P.deadKeptByProjection.map((line) => ({ name: line.split(': ')[0], why: line.slice(line.indexOf(': ') + 2) }));
// the pre-prune atlas under its own id (the maze producer caches its event layer per atlas id)
const pre = { ...structuredClone(P.deadPruneInputs.atlas), atlas_id: `${doc.atlas_id}-preprune` };
const committed = readJson(ATLAS_FILE);

const sidecarsOf = (built) => JSON.parse(built.text).preset_sidecars['1'];
// the shipped compile first (the committed atlas is its own source), then a source compile per changed atlas
const tipSidecars = (levels) => sidecarsOf(M.buildPlaythroughMaze({ levels, embedSphereLog: false }));
async function sourceSidecars(atlas, levels) {
    const { doc: partition } = await playthroughAtlasPartition(atlas);
    return sidecarsOf(M.buildPlaythroughMaze({ levels, embedSphereLog: false, source: { atlas, roomsAtlas: committed, roomsMayDiffer: true }, partition }));
}

/** A sidecar with shared_world MEMBERSHIP normalised: names in `gone` leave the member list, its rows, entrances, links. */
function normalised(sidecar, gone) {
    const s = structuredClone(sidecar);
    const sw = s.playable_payload?.shared_world;
    if (!sw) return s;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    sw.rows = sw.rows.map((row) => [...row].map((ch) => {
        const name = ch === '.' ? null : sw.regions[alphabet.indexOf(ch)];
        return name && !gone.has(name) ? name : '.';
    }));
    sw.regions = sw.regions.filter((n) => !gone.has(n));
    sw.entrances = Object.fromEntries(Object.entries(sw.entrances).filter(([n]) => !gone.has(n)));
    sw.links = Object.fromEntries(Object.entries(sw.links).filter(([k]) => !k.split('>').some((n) => gone.has(n))));
    return s;
}
/** The paths at which two values differ (leaf granularity). */
function diffPaths(a, b, path = '', out = []) {
    if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffPaths(a[k], b[k], `${path}.${k}`, out);
    } else if (JSON.stringify(a) !== JSON.stringify(b)) out.push(path);
    return out;
}
const levelOf = (name) => name.split('__')[0];
// the shipped compile of every level, made once (a seal can border a crossing that lands from another level, and a
// level's events can need another's, so a mutant is compiled whole too)
let tipAll = null;
const tipWhole = () => (tipAll ??= tipSidecars(M.LEVELS));
const withoutMember = (atlas, name) => {
    const [regionId, sub] = name.split('__');
    const out = { ...structuredClone(atlas), atlas_id: `${atlas.atlas_id}-without-${name}` };
    const region = out.regions.find((r) => r.region_id === regionId);
    region.subgraph.sub_regions = region.subgraph.sub_regions.filter((s) => s !== sub);
    region.subgraph.internal_exits = (region.subgraph.internal_exits ?? []).filter((r) => r.from !== sub && r.to !== sub);
    return out;
};

describe('the dead prune leaves the maze projection as it was', () => {
    it('(1) every level: the shipped payloads equal the pre-prune projection but for shared_world membership', async () => {
        expect(committed.atlas_id).toBe(doc.atlas_id);
        expect(pruned.size).toBeGreaterThan(0);
        const tip = tipWhole();
        const base = await sourceSidecars(pre, M.LEVELS);
        // the pre-prune projection holds exactly the shipped regions plus the pruned ones
        expect(Object.keys(base).filter((r) => !(r in tip)).sort()).toEqual([...pruned].filter((n) => n in base).sort());
        expect(Object.keys(tip).filter((r) => !(r in base))).toEqual([]);
        const moved = Object.keys(tip).flatMap((r) => diffPaths(normalised(base[r], pruned), normalised(tip[r], pruned)).map((p) => `${r}${p}`));
        expect(moved).toEqual([]);
    }, 900_000);

    it('(1) MUTANT: a member the projection test keeps, pruned anyway, moves its level\'s payload (one per kind of reason)', async () => {
        expect(keptByProjection.length).toBeGreaterThan(0);
        const kindOf = (why) => why.split(':')[0];
        const firstOfKind = [...new Map(keptByProjection.map((k) => [kindOf(k.why), k])).values()];
        expect(firstOfKind.length).toBeGreaterThan(1);
        const tip = tipWhole();
        for (const { name } of firstOfKind) {
            const level = levelOf(name);
            const mutant = await sourceSidecars(withoutMember(committed, name), M.LEVELS);
            const gone = new Set([name]);
            const moved = Object.keys(mutant).filter((r) => levelOf(r) === level)
                .flatMap((r) => diffPaths(normalised(tip[r], gone), normalised(mutant[r], gone)).map((p) => `${r}${p}`));
            expect(moved.length, `${name}: pruning it must move ${level}'s projection`).toBeGreaterThan(0);
            if (/^seal/.test(keptByProjection.find((k) => k.name === name).why)) {
                // the seal it borders: an entry gate of the level world that the mutant drops
                const gates = (sc) => Object.entries(sc).filter(([r]) => levelOf(r) === level).flatMap(([, s]) => s.playable_payload?.entry_gates ?? []).map((g) => `{${g.x},${g.y},${g.dir}}`);
                const lost = gates(tip).filter((g) => !gates(mutant).includes(g));
                expect(lost.length, `${name}: the seal's entry gate`).toBeGreaterThan(0);
                if (name === 'level_58__r2c5') expect(lost).toEqual(['{5,1,N}']);
            }
        }
    }, 900_000);
});

describe('the members the projection test keeps', () => {
    it('(2) exactly these, each with its kind of reason', () => {
        const kind = (why) => why.split(':')[0];
        expect(keptByProjection.map(({ name, why }) => `${name} ${kind(why)}`).sort()).toEqual([
            'level_0__r1c6 carrier', 'level_115__r2c2 carrier', 'level_47__r1c21 carrier', 'level_51__r2c6 carrier',
            'level_58__r1c2 carrier', 'level_58__r2c5 seal', 'level_94__r3c4 physics-only crossing', 'level_98__r2c4 carrier',
        ]);
        // every carrier is its level's FIRST sub-region in the shipped atlas, as rule (c) says
        for (const { name, why } of keptByProjection.filter((k) => kind(k.why) === 'carrier')) {
            const [regionId, sub] = name.split('__');
            expect(committed.regions.find((r) => r.region_id === regionId).subgraph.sub_regions[0], `${name}: ${why}`).toBe(sub);
        }
    });

    it('(2) re-derived: without the projection keeps, the dead test prunes exactly the pruned set plus them', () => {
        const projection = new Set(keptByProjection.map((k) => k.name));
        const { dead } = findDeadSubRegions(apRegions, P.deadPruneInputs.atlas, { order, alsoOwned: alsoOwned.filter((n) => !projection.has(n)) });
        expect(dead.map((d) => d.name).sort()).toEqual([...pruned, ...projection].sort());
    });
});
