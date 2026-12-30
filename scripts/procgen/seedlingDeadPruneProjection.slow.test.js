/**
 * ⛓ tile-dead-prune — THE MAZE PROJECTION HOLDS (design-16 rulings (C) and (ii), 2026-12-12). The prune removes dead
 * sub-regions from the AP layer; the maze world projected from the atlas must not move (but for the one level named in (1)), or
 * the maze would allow (or stop) a move the base did not. Both sides come from ONE producer build: the PRE-prune atlas the prune decided on
 * (`deadPruneInputs.atlas`, every member present, as the base had them) and the shipped atlas.
 *   (1) every level's projected rooms equal the pre-prune projection, but for shared_world MEMBERSHIP (a pruned name
 *       leaves its member list, its rows, entrances and links) and for WHICH member holds a level world's room (the first
 *       one left). ⛓ tile-dead-kept-cleanup: the projection reads the atlas's record of what was pruned. MUTANT (a): that
 *       record forgotten moves the rooms it holds still, L58's seal among them;
 *       ⛓ ONE LEVEL DIFFERS, and is named: Level 94 (level94-one-level1, ⚖ the maintainer 2026-12-30 "I choose B.", uuid 8edfc492,
 *       and "Draw whole level (Recommended)", uuid 851c82da). Its strip r3c4 stood behind material only the physics model
 *       walks, so the level was projected per sub-region, two rooms; with the strip pruned it is ONE level world, which
 *       draws the whole level. Its doors out of the level and its checks are the ones it had;
 *   (2) what the maze projection makes of a member keeps none: only the plain binder's own members are held back;
 *   (3) the record names exactly the pruned set, each member at its old place, and the partition carries its tiles.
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
const keptByBinder = P.deadKeptByPlainBinder.map((line) => line.split(': ')[0]);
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
let preAll = null;
const preWhole = async () => (preAll ??= await sourceSidecars(pre, M.LEVELS));
/** The levels a compile projects per sub-region (more than one room) that another projects as one level world. */
const becameOneWorld = (was, is) => {
    const rooms = (sc, level) => Object.entries(sc).filter(([r, s]) => levelOf(r) === level && s.playable_payload).map(([, s]) => s.playable_payload);
    return [...new Set(Object.keys(is).map(levelOf))]
        .filter((l) => rooms(was, l).length > 1 && rooms(is, l).length === 1 && rooms(is, l)[0].shared_world).sort();
};
const withoutLevels = (sc, levels) => Object.fromEntries(Object.entries(sc).filter(([r]) => !levels.includes(levelOf(r))));

/** The rooms of a compile by what they are: a level world under its key (whichever member holds it), any other by region. */
function roomsOf(sidecars, gone) {
    const out = {};
    for (const [region, sidecar] of Object.entries(sidecars)) {
        const s = normalised(sidecar, gone);
        if (!s.playable_payload) continue;
        const key = s.playable_payload.shared_world?.key ?? region;
        expect(out[key], `one room for ${key}`).toBeUndefined();
        out[key] = s;
    }
    return out;
}
const gatesOf = (room) => (room.playable_payload.entry_gates ?? []).map((g) => `{${g.x},${g.y},${g.dir}}`);

describe('the dead prune leaves the maze projection as it was, but for one level', () => {
    it('(1) every level: the shipped rooms equal the pre-prune projection but for shared_world membership, the holder and the level that became one world', async () => {
        expect(committed.atlas_id).toBe(doc.atlas_id);
        expect(pruned.size).toBeGreaterThan(0);
        const tip = tipWhole();
        const base = await preWhole();
        // the pre-prune projection holds exactly the shipped regions plus the pruned ones
        expect(Object.keys(base).filter((r) => !(r in tip)).sort()).toEqual([...pruned].filter((n) => n in base).sort());
        expect(Object.keys(tip).filter((r) => !(r in base))).toEqual([]);
        // the one level the prune turns from rooms per sub-region into one level world (its own row below)
        const one = becameOneWorld(base, tip);
        expect(one).toEqual(['level_94']);
        const [was, is] = [roomsOf(withoutLevels(base, one), pruned), roomsOf(withoutLevels(tip, one), pruned)];
        expect(Object.keys(is).sort()).toEqual(Object.keys(was).sort());
        expect(Object.keys(is).flatMap((k) => diffPaths(was[k], is[k]).map((p) => `${k}${p}`))).toEqual([]);
        // a room-less region names the same room on both sides
        const aliases = (sc) => Object.entries(sc).filter(([r, s]) => !s.playable_payload && r in tip && !tip[r].playable_payload);
        expect(Object.fromEntries(aliases(base).filter(([r]) => r in tip))).toEqual(Object.fromEntries(aliases(tip)));
        // the holder is the first member left
        for (const [r, s] of Object.entries(tip)) {
            const sw = s.playable_payload?.shared_world;
            if (sw) expect(sw.regions[0], sw.key).toBe(r);
        }
    }, 900_000);

    it('(1) MUTANT (a): the atlas\'s record of what was pruned, forgotten, moves the rooms it holds still', async () => {
        const forgetful = { ...structuredClone(committed), atlas_id: `${committed.atlas_id}-forgetful` };
        // the levels the record can hold still: a pruned FIRST member (the entrance), and any seal
        const first = forgetful.regions.filter((r) => r.subgraph?.pruned_sub_regions?.some((p) => p.index === 0)).map((r) => r.region_id);
        for (const r of forgetful.regions) delete r.subgraph?.pruned_sub_regions;
        const [is, mutant] = [roomsOf(tipWhole(), new Set()), roomsOf(await sourceSidecars(forgetful, M.LEVELS), new Set())];
        const moved = new Map();
        for (const k of Object.keys(is)) {
            const at = diffPaths(is[k], mutant[k]).map((p) => p.split('.')[2]);
            if (at.length) moved.set(k, new Set(at));
        }
        const entrances = [...moved].filter(([, f]) => f.has('entrance')).map(([k]) => k);
        expect(entrances.length).toBeGreaterThan(0);
        expect(entrances.filter((k) => !first.includes(k))).toEqual([]);
        const sealed = [...moved].filter(([, f]) => f.has('entry_gates')).map(([k]) => k);
        expect(sealed).toEqual(['level_58']);
        expect(gatesOf(is.level_58).filter((g) => !gatesOf(mutant.level_58).includes(g))).toEqual(['{5,1,N}']);
        // seedling-maze-mana1: a room's step count counts the entrance as an exit, so it moves where the entrance moved, and only there
        expect([...moved].filter(([, f]) => f.has('longestShortestPath') && !f.has('entrance')).map(([k]) => k)).toEqual([]);
        expect([...moved.values()].flatMap((f) => [...f]).filter((f) => !['entrance', 'entry_gates', 'longestShortestPath'].includes(f))).toEqual([]);
    }, 900_000);

    it('(1) the level that became one world keeps its doors out of the level and its checks, and loses only the way to the pruned member', async () => {
        const [tip, base] = [tipWhole(), await preWhole()];
        for (const level of becameOneWorld(base, tip)) {
            const of = (sc) => Object.entries(sc).filter(([r, s]) => levelOf(r) === level && s.playable_payload);
            const doors = (sc) => of(sc).flatMap(([r, s]) => s.playable_payload.exits.map((e) => ({ from: r, to: e.targetRegion, at: `${e.x},${e.y}` })));
            const key = (d) => `${d.from} -> ${d.to} @${d.at}`;
            const gone = doors(base).filter((d) => !doors(tip).some((t) => key(t) === key(d)));
            expect(doors(tip).filter((d) => !doors(base).some((t) => key(t) === key(d)))).toEqual([]);
            expect(gone.length).toBeGreaterThan(0);
            for (const d of gone) expect([d.from, d.to].some((n) => pruned.has(n)), key(d)).toBe(true);
            expect(of(tip).flatMap(([, s]) => s.playable_payload.items)).toEqual(of(base).flatMap(([, s]) => s.playable_payload.items));
            // the pruned member's ground is still drawn, and no region owns it
            const { shared_world: sw, tiles, width } = of(tip)[0][1].playable_payload;
            const entry = readJson('frontend/modules/flashPanel/atlases/seedling-subregion-partition.json').atlases[committed.atlas_id].regions[level];
            for (const [x, y] of entry.pruned.flatMap((p) => p.tiles)) {
                expect(tiles[y * width + x], `(${x},${y})`).toBe(0);
                expect(sw.rows[y][x]).toBe('.');
            }
        }
    }, 900_000);
});

describe('the members kept', () => {
    it('(2) the dead test, held back only by the plain binder\'s own members, prunes exactly the pruned set', () => {
        expect([...new Set(keptByBinder)].sort()).toEqual([...alsoOwned].sort());
        const { dead } = findDeadSubRegions(apRegions, P.deadPruneInputs.atlas, { order, alsoOwned: keptByBinder });
        expect(dead.map((d) => d.name).sort()).toEqual([...pruned].sort());
    });
});

describe('the record of what was pruned', () => {
    const recorded = committed.regions.flatMap((r) => (r.subgraph?.pruned_sub_regions ?? []).map((p) => ({ region: r, ...p })));

    it('(3) names exactly the pruned set, each member at its old place, none of them still a sub-region', () => {
        expect(recorded.map((p) => `${p.region.region_id}__${p.sub_region}`).sort()).toEqual([...pruned].sort());
        for (const { region, sub_region, index } of recorded) {
            const was = P.deadPruneInputs.atlas.regions.find((r) => r.region_id === region.region_id).subgraph.sub_regions;
            expect(was[index], region.region_id).toBe(sub_region);
            expect(region.subgraph.sub_regions).not.toContain(sub_region);
        }
    });

    it('(3) the committed partition carries each one\'s tiles, and no other region owns them', () => {
        const { atlases, alphabet } = readJson('frontend/modules/flashPanel/atlases/seedling-subregion-partition.json');
        const entries = atlases[committed.atlas_id].regions;
        for (const { region, sub_region, index } of recorded) {
            const entry = entries[region.region_id];
            const at = entry.pruned.find((p) => p.sub_region === sub_region);
            expect(at.index).toBe(index);
            expect(at.tiles.length, `${region.region_id}__${sub_region}`).toBeGreaterThan(0);
            for (const [x, y] of at.tiles) expect(alphabet.includes(entry.rows[y][x]), `${region.region_id} (${x},${y})`).toBe(false);
        }
        expect(Object.values(entries).flatMap((e) => e.pruned ?? []).length).toBe(recorded.length);
    });
});
