/**
 * ⛓⛓ tile-door-sink — DOOR SINKS (B1L) and STABLE SUB-REGION IDS (ii) (⚖ the maintainer 2026-12-10 via rules-17: the door fix,
 * "Yes, you can go with the stable names plan").
 *
 * The rules producer turns every `out_*` door tile that is not an arrival tile into an analyzer `sink` labelled `door`
 * (the game fires the jump the first tick the player overlaps it), except a door that is its binding's only cell (B1).
 * A piece's id is the id of the component it lies in with the door sinks counted OPEN (`stableComponentIds`), so a sink
 * renames nothing; a split keeps the parent id on its largest piece. A sink door binds to the piece holding its own
 * landing. Each real-data pin carries a MUTANT that must go red. The naming rule on synthetic grids is
 * `regionAtlasStableIds.test.js`; the projection's entrance pin (it needs a module mock) is `seedlingDoorSinkEntrance.test.js`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { analyzeRegion, findComponents, isDoorSink, stableComponentIds } from '../../frontend/modules/procgenPipeline/regionAtlasAnalyzer.js';
import {
    PLAYTHROUGH_MAP, doorSinkTilesFor, playthroughAnalyzerOptionsFor, playthroughDoorSinks, playthroughDoorsKeptOpen, playthroughGridFor,
    playthroughUnsunkGridFor,
} from './make-seedling-playthrough-rules.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));

describe('door sinks on the playthrough grids (every level)', () => {
    const levels = PLAYTHROUGH_MAP.levels;
    const sunk = new Map(levels.map((l) => [l.level, playthroughGridFor(l)]));
    const unsunk = new Map(levels.map((l) => [l.level, playthroughUnsunkGridFor(l)]));
    const comps = (g) => findComponents(g).components;

    it('every stamped sink is a labelled DOOR sink on an out_ door that is not an arrival tile', () => {
        let stamped = 0;
        for (const l of levels) {
            const g = sunk.get(l.level);
            const doors = new Set(doorSinkTilesFor(l.level).map((d) => `${d.tile[0]},${d.tile[1]}`));
            for (const s of playthroughDoorSinks.get(l.level) ?? []) {
                const [x, y] = s.tile;
                expect(isDoorSink(g.cells[(y - (g.origin?.y ?? 0)) * g.width + (x - (g.origin?.x ?? 0))])).toBe(true);
                expect(doors.has(`${x},${y}`)).toBe(true);
                stamped += 1;
            }
        }
        expect(stamped).toBeGreaterThan(0); // not vacuous
    });

    it('ids are unique per level', () => {
        for (const l of levels) {
            const all = comps(sunk.get(l.level)).map((c) => c.id);
            expect(new Set(all).size, `L${l.level}`).toBe(all.length);
        }
    });

    it('NO SILENT RENAME: every id of the unsunk grid is still an id with the door sinks in; mutant (ii) off goes red', () => {
        const missing = [];
        const mutantMissing = [];
        for (const l of levels) {
            const before = comps(unsunk.get(l.level)).map((c) => c.id);
            const now = new Set(comps(sunk.get(l.level)).map((c) => c.id));
            missing.push(...before.filter((id) => !now.has(id)).map((id) => `L${l.level} ${id}`));
            // the mutant: the same sinks, unlabelled (a plain sink is not counted open for naming)
            const g = sunk.get(l.level);
            const plain = { ...g, cells: g.cells.map((c) => (isDoorSink(c) ? { ...c, labels: [] } : c)) };
            const mut = new Set(comps(plain).map((c) => c.id));
            mutantMissing.push(...before.filter((id) => !mut.has(id)));
        }
        expect(missing).toEqual([]);
        expect(mutantMissing.length).toBeGreaterThan(0);
    });

    it('B1: a door that is its binding\'s only cell stays OPEN — no component vanishes; mutant "sink every door" goes red', () => {
        const vanished = [];
        const mutantVanished = [];
        for (const l of levels) {
            const u = unsunk.get(l.level);
            const g = sunk.get(l.level);
            const ox = u.origin?.x ?? 0;
            const oy = u.origin?.y ?? 0;
            const doors = new Set(doorSinkTilesFor(l.level).map((d) => `${d.tile[0] - ox},${d.tile[1] - oy}`));
            for (const c of comps(u)) {
                const open = (grid) => c.tiles.some(([x, y]) => grid.cells[y * grid.width + x].kind === 'open');
                if (!open(g)) vanished.push(`L${l.level} ${c.id}`);
                if (c.tiles.every(([x, y]) => doors.has(`${x},${y}`))) mutantVanished.push(`L${l.level} ${c.id}`);
            }
        }
        expect(vanished).toEqual([]);
        expect(mutantVanished.length).toBeGreaterThan(0);
        // and those are exactly the doors B1 kept open
        expect(new Set(mutantVanished.map((s) => s.split(' ')[0])))
            .toEqual(new Set([...playthroughDoorsKeptOpen.keys()].map((n) => `L${n}`)));
    });
});

describe('both naming callers agree (findComponents and the free-pair merge, through stableComponentIds)', () => {
    it('on every level: a piece the merge leaves alone keeps findComponents\' id, and every final id is stableComponentIds\' own', () => {
        const atlas = readJson('frontend/modules/flashPanel/atlases/seedling-playthrough.json');
        const key = (tiles) => tiles.map(([x, y]) => `${x},${y}`).sort().join(' ');
        let untouched = 0;
        let merged = 0;
        const mismatched = [];
        for (const l of PLAYTHROUGH_MAP.levels) {
            const region = atlas.regions.find((r) => r.map_ref === l.level);
            if (!region) continue;
            const grid = playthroughGridFor(l);
            const first = new Map(findComponents(grid).components.map((c) => [key(c.tiles), c.id]));
            const { components } = analyzeRegion(region, grid, playthroughAnalyzerOptionsFor(l));
            const recomputed = stableComponentIds(grid, components.map((c) => c.tiles));
            components.forEach((c, i) => {
                if (recomputed[i] !== c.id) mismatched.push(`L${l.level} ${c.id} != stable ${recomputed[i]}`);
                const before = first.get(key(c.tiles));
                if (before === undefined) { merged += 1; return; }
                untouched += 1;
                if (before !== c.id) mismatched.push(`L${l.level} findComponents ${before} -> after the merge ${c.id}`);
            });
        }
        expect(mismatched).toEqual([]);
        expect(untouched).toBeGreaterThan(0); // not vacuous on either side
        expect(merged).toBeGreaterThan(0);
    });
});

describe('the committed atlas and partition (regenerated with the door sinks)', () => {
    const atlas = readJson('frontend/modules/flashPanel/atlases/seedling-playthrough.json');
    const partition = readJson('frontend/modules/flashPanel/atlases/seedling-subregion-partition.json').atlases[atlas.atlas_id];

    it('LANDING-BIND: every SUNK door is owned by the sub-region holding its own landing', () => {
        const wrong = [];
        let checked = 0;
        for (const region of atlas.regions) {
            const byId = new Map(region.exits.map((e) => [e.exit_id, e]));
            const level = PLAYTHROUGH_MAP.levels.find((l) => l.level === region.map_ref);
            playthroughGridFor(level); // stamps (memo-free): fills playthroughDoorSinks for this level
            const stamped = new Set((playthroughDoorSinks.get(region.map_ref) ?? []).map((x) => x.exitId));
            // a door B1 kept OPEN is not a sink; its binding is the analyzer's own (exact, on its door-only piece)
            for (const d of doorSinkTilesFor(region.map_ref).filter((x) => stamped.has(x.exitId))) {
                if (!d.landing) continue;
                const door = byId.get(d.exitId);
                const landing = byId.get(d.landing.exitId);
                if (!door?.sub_region || !landing?.sub_region) continue;
                checked += 1;
                if (door.sub_region !== landing.sub_region) wrong.push(`${region.region_id}/${d.exitId}: ${door.sub_region} ≠ ${landing.sub_region}`);
            }
        }
        expect(checked).toBeGreaterThan(0);
        expect(wrong).toEqual([]);
    });

    it('LANDING-BIND is not vacuous: where a sink SPLITS a component, a door offered to a far piece is bound to its landing\'s', () => {
        // The choice is real: the analyzer offers such a door to several pieces (the far one is reachable only THROUGH the door,
        // tile-arrival-strict's stranded L31/L40 exits). The pin: some door has a far alternative (else this proves nothing),
        // and every such door is bound — after the producer's landing-bind — to the piece holding its landing.
        const quiet = new Map(atlas.regions.map((r) => [r.map_ref, r]));
        const offered = [];
        const wrong = [];
        for (const level of PLAYTHROUGH_MAP.levels) {
            const g = playthroughGridFor(level);
            const sunkComps = findComponents(g);
            const splits = findComponents(playthroughUnsunkGridFor(level)).components.some((c) => new Set(c.tiles
                .map(([x, y]) => sunkComps.indexOf[y * g.width + x]).filter((i) => i >= 0)).size > 1);
            if (!splits) continue;
            const region = quiet.get(level.level);
            const analysis = analyzeRegion(region, g, playthroughAnalyzerOptionsFor(level));
            const bindingOf = (id) => analysis.bindings.find((b) => b.kind === 'exit' && b.id === id);
            for (const d of (playthroughDoorSinks.get(level.level) ?? [])) {
                const landing = doorSinkTilesFor(level.level).find((x) => x.exitId === d.exitId)?.landing;
                const b = bindingOf(d.exitId);
                const home = landing ? bindingOf(landing.exitId)?.component?.id : null;
                if (!b?.component || !home || !(b.alternatives ?? []).some((a) => a.component?.id && a.component.id !== home)) continue;
                offered.push(`L${level.level} ${d.exitId}`);
                // a region pruned to ONE AP region (no subgraph) owns every exit itself: nothing to strand
                if (!region.subgraph?.sub_regions?.length) continue;
                const owner = region.exits.find((e) => e.exit_id === d.exitId)?.sub_region;
                if (owner !== home) wrong.push(`L${level.level} ${d.exitId}: ${owner} ≠ ${home}`);
            }
        }
        expect(offered.length).toBeGreaterThan(0);
        expect(wrong).toEqual([]);
    });

    it('every sub-region id resolves through the PARTITION (it owns cells there), never through its coordinates', () => {
        const alphabet = readJson('frontend/modules/flashPanel/atlases/seedling-subregion-partition.json').alphabet;
        const unresolved = [];
        let labels = 0;
        for (const region of atlas.regions) {
            const subs = region.subgraph?.sub_regions ?? [];
            if (!subs.length) continue;
            const part = partition.regions[region.region_id];
            for (const sub of subs) {
                const i = part?.sub_regions.indexOf(sub) ?? -1;
                const ch = alphabet[i];
                if (i < 0 || !part.rows.some((row) => row.includes(ch))) { unresolved.push(`${region.region_id}/${sub}`); continue; }
                // a LABEL: the id's own tile need not be one of the piece's cells (a door on its least tile)
                const [, y, x] = sub.match(/^r(\d+)c(\d+)$/).map(Number);
                if (part.rows[y - part.origin[1]]?.[x - part.origin[0]] !== ch) labels += 1;
            }
        }
        expect(unresolved).toEqual([]);
        expect(labels).toBeGreaterThan(0); // the rule is exercised: some id names a cell its piece does not own
    });
});
