// Unit tests for the region-atlas → maze substrate projection
// (CC/docs/plans/region-atlas-plan.md, Phase 5b).
//
// Two independent strata, the same discipline the Phase-5a analyzer suite uses:
//
//   1. hand-built ASCII grids in a MADE-UP one-item game. They pin the geometry
//      rules (what becomes floor, what keeps its gate, what gets walled) and, by
//      knowing nothing about Seedling, prove the projection core is game-agnostic.
//   2. the real committed starter atlas, compiled through the real compiler and
//      then loaded through the REAL CONSUMER — mazeRoomEngine's
//      deserializeMazeWorld — so a payload that would not actually play is a red
//      test rather than a discovery at run time.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

import {
    deserializeMazeWorld,
    detectStepEvents,
    floorReachableSet,
    step,
    TILE_FLOOR,
    TILE_WALL,
} from '../mazeRoom/mazeRoomEngine.js';
import { findPath, stepsToInputs } from '../mazeRoom/mazeAutopather.js';
import { buildLevelSet } from '../seedlingDemo/levelSetExporter.js';
import { emptyLevel } from '../seedlingDemo/procgenLevel.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import * as seedSet from '../seedlingDemo/seedlingSetAdapter.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { isObstacleCleared } from '../shared/procgen/library.js';
import { stringifyRulesJson } from '../shared/rulesJsonBuilder.js';
import { rulesJsonSchemaErrors } from '../procgenCore/jsonSchemaCheck.js';
import { loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { seedlingMazeProjectionDeps } from '../flashPanel/seedlingAtlasAnalysis.js';
import { compileRegionAtlas } from './regionAtlasCompiler.js';
import {
    projectRegionToMaze,
    projectLevelWorld,
    projectAtlasToMaze,
    formatMazeProjectionNotes,
    MAZE_TILE_FLOOR,
    MAZE_TILE_WALL,
    MAZE_SUBSTRATE,
    ATLAS_LOCATION_SLOT_ITEM,
    unifyEntityGates,
    rebindToAtlas,
} from './regionAtlasMazeProjection.js';

const read = (relative) => JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

// ─── stratum 1: a made-up game ───────────────────────────────────────────────
//
// One item ("Master Key") behind one flag, one unexplainable blocker, one pit.
// Nothing in this half mentions Seedling.

const KEY = { flag: 'key' };
const MYSTERY = { flag: 'mystery' };
const HAS_KEY = { rule: 'Has', args: { item_name: 'Master Key' } };

const TOY = {
    conditionKey: (c) => (c.flag !== undefined ? `flag:${c.flag}` : JSON.stringify(c)),
    resolveCondition: (c) => (c.flag === 'key' ? HAS_KEY : null),
};

const CHARS = {
    '.': () => ({ kind: 'open' }),
    '#': () => ({ kind: 'wall', labels: ['bedrock'] }),
    K: () => ({ kind: 'gated', conditions: [KEY], labels: ['locked door'] }),
    '?': () => ({ kind: 'manual', manual: ['a puzzle nobody transcribed'] }),
    v: () => ({ kind: 'sink', labels: ['pit'] }),
    m: () => ({ kind: 'gated', conditions: [MYSTERY], labels: ['mystery mist'] }),
    // ⛓ ENTRY GATES (session tile-primitives-water-exits): a waterfall (climbing north needs the key) and a cliff
    // whose WEST face refuses both ways.
    w: () => ({ kind: 'directional', dirs: { N: [KEY] }, labels: ['waterfall'] }),
    c: () => ({ kind: 'directional', faces: { W: null }, labels: ['cliff'] }),
};

/**
 * Build an analyzer cell grid from ASCII rows. Mirrors the shape
 * buildSeedlingRegionGrid emits, so the projection cannot tell the difference.
 */
function gridFromAscii(rows, origin = { x: 0, y: 0 }) {
    const height = rows.length;
    const width = rows[0].length;
    const cells = [];
    for (const row of rows) {
        expect(row.length).toBe(width);
        for (const ch of row) {
            const make = CHARS[ch];
            if (!make) throw new Error(`gridFromAscii: no legend entry for "${ch}"`);
            cells.push({
                conditions: [], faces: {}, dirs: {}, manual: [], labels: [], ...make(),
            });
        }
    }
    return { width, height, cells, origin, unclassified: [], review: [], sinks: [] };
}

const noWiring = {
    wiredExit: () => undefined,
    internalExitName: () => null,
    tileSize: 16,
    ...TOY,
};

const project = (region, rows, ctx = {}) => projectRegionToMaze(
    region, gridFromAscii(rows), { ...noWiring, ...ctx },
);

const at = (payload, x, y) => payload.tiles[y * payload.width + x];
const exitOf = (payload, id) => payload.exits.find((e) => e.atlas_exit_id === id || e.exit_id === id);
const obstacleAt = (payload, x, y) => payload.obstacles.find((o) => o.x === x && o.y === y);
const noteKinds = (notes) => notes.map((n) => n.kind);

// A corridor region: one cell, a locked door, then a two-cell room.
//   row 1:  . K . .   (x=4 is wall)
// Components anchor at (0,1) -> "r1c0" and (2,1) -> "r1c2".
const CORRIDOR_ROWS = [
    '#####',
    '.K..#',
    '#####',
];

// The corridor plus a one-cell pocket behind its east wall, at (5,1) -> "r1c5".
const POCKET_ROWS = [
    '######',
    '.K..#.',
    '######',
];

const corridorRegion = (overrides = {}) => clone({
    region_id: 'vault',
    bounds: { x: 0, y: 0, w: 5, h: 3 },
    map_ref: 7,
    exits: [],
    locations: [],
    subgraph: {
        sub_regions: ['r1c0', 'r1c2'],
        internal_exits: [{
            from: 'r1c0', to: 'r1c2', bidirectional: true, source: 'analyzer', access_rule: HAS_KEY,
        }],
    },
    ...overrides,
});

describe('a sub-region becomes its own maze world', () => {
    const { sidecars } = project(corridorRegion(), CORRIDOR_ROWS);

    it('emits one sidecar per sub-region, bound to the maze substrate', () => {
        expect(Object.keys(sidecars)).toEqual(['vault__r1c0', 'vault__r1c2']);
        expect(sidecars.vault__r1c0.substrate).toBe(MAZE_SUBSTRATE);
    });

    it('uses the maze engine\'s own tile values', () => {
        expect(MAZE_TILE_FLOOR).toBe(TILE_FLOOR);
        expect(MAZE_TILE_WALL).toBe(TILE_WALL);
    });

    it('sizes the world to the atlas bounds, in region-LOCAL coordinates', () => {
        const p = sidecars.vault__r1c0.playable_payload;
        expect([p.width, p.height]).toEqual([5, 3]);
        expect(p.tiles.length).toBe(15);
        expect(p.origin).toEqual({ x: 0, y: 0 });
    });

    it('floors THIS sub-region and WALLS the others — a crossing is the only way out', () => {
        const p = sidecars.vault__r1c0.playable_payload;
        expect(at(p, 0, 1)).toBe(TILE_FLOOR); // own cell
        expect(at(p, 2, 1)).toBe(TILE_WALL); // the other sub-region
        expect(at(p, 3, 1)).toBe(TILE_WALL);
        expect(at(p, 0, 0)).toBe(TILE_WALL); // real wall
        const q = sidecars.vault__r1c2.playable_payload;
        expect(at(q, 2, 1)).toBe(TILE_FLOOR);
        expect(at(q, 0, 1)).toBe(TILE_WALL);
    });

    it('spawns at the sub-region\'s anchor tile', () => {
        expect(sidecars.vault__r1c0.playable_payload.entrance).toEqual({ x: 0, y: 1 });
        expect(sidecars.vault__r1c2.playable_payload.entrance).toEqual({ x: 2, y: 1 });
    });

    it('carries the atlas provenance the payload came from', () => {
        const p = sidecars.vault__r1c2.playable_payload;
        expect(p.atlas_region).toBe('vault');
        expect(p.atlas_sub_region).toBe('r1c2');
        expect(p.level).toBe(7);
        expect(p.tile_size).toBe(16);
    });
});

describe('a crossing', () => {
    const { sidecars, notes } = project(corridorRegion(), CORRIDOR_ROWS, {
        internalExitName: (region, from, to) => `${region}:${from}->${to}`,
    });
    const p = sidecars.vault__r1c0.playable_payload;
    const q = sidecars.vault__r1c2.playable_payload;

    it('opens the crossing material\'s first cell and puts the exit on it', () => {
        expect(at(p, 1, 1)).toBe(TILE_FLOOR);
        expect(exitOf(p, 'cross_r1c2')).toMatchObject({
            x: 1, y: 1, targetRegion: 'vault__r1c2', isTeleporter: false, side: null,
        });
    });

    it('gates it with a rule-typed obstacle carrying the ATLAS row\'s rule', () => {
        const id = obstacleAt(p, 1, 1).id;
        const def = p.obstacleLib[id];
        expect(def.clear_set_type).toBe('rule');
        expect(def.clear_rule).toEqual(HAS_KEY);
        // The real runtime clearance check is what has to agree.
        expect(isObstacleCleared(id, new Set(), p.obstacleLib)).toBe(false);
        expect(isObstacleCleared(id, new Set(['Master Key']), p.obstacleLib)).toBe(true);
    });

    it('takes the rule from the ATLAS, not from a recomputed analysis', () => {
        // Same terrain, but the atlas says the door needs a different item. The
        // atlas is the single source of truth for rules (two-truths, Phase 5b) —
        // it is where a hand-authored row lives, and the analyzer cannot write one.
        const HAND = { rule: 'Has', args: { item_name: 'Bolt Cutters' } };
        const region = corridorRegion();
        region.subgraph.internal_exits[0] = {
            from: 'r1c0', to: 'r1c2', bidirectional: true, source: 'manual', access_rule: HAND,
        };
        const only = project(region, CORRIDOR_ROWS).sidecars.vault__r1c0.playable_payload;
        expect(only.obstacleLib[obstacleAt(only, 1, 1).id].clear_rule).toEqual(HAND);
    });

    it('carries the AP exit NAME the graph minted — the registry keys exits on it', () => {
        expect(exitOf(p, 'cross_r1c2').exitName).toBe('vault:r1c0->r1c2');
        expect(exitOf(q, 'cross_r1c0').exitName).toBe('vault:r1c2->r1c0');
    });

    it('keys the exit BY that AP name — mazeRoomEngine keys world.exits on exit_id', () => {
        // The invariant every committed maze preset holds ({exit_id: 'exit_1',
        // exitName: 'exit_1'}), and it is load-bearing: procgenPlayer resolves an
        // arrival by asking the source world for exits.get(exitName). Key them
        // apart and every arrival falls back to the entrance tile instead.
        for (const payload of [p, q]) {
            for (const e of payload.exits) expect(e.exit_id).toBe(e.exitName);
        }
        expect(exitOf(p, 'cross_r1c2').atlas_exit_id).toBe('cross_r1c2');
    });

    it('links both halves so arriving lands ON the crossing, not at the entrance', () => {
        expect(exitOf(p, 'cross_r1c2').targetExitId).toBe('vault:r1c2->r1c0');
        expect(exitOf(q, 'cross_r1c0').targetExitId).toBe('vault:r1c0->r1c2');
        // Each side's targetExitId is a REAL exit of the other side, pointing back.
        expect(q.exits.find((e) => e.exit_id === 'vault:r1c2->r1c0').targetRegion).toBe('vault__r1c0');
        // A symmetric one-cell gate is the SAME tile on both sides.
        expect([exitOf(q, 'cross_r1c0').x, exitOf(q, 'cross_r1c0').y]).toEqual([1, 1]);
        expect(notes.filter((n) => n.kind === 'one_way_arrival')).toEqual([]);
    });

    it('shares one obstacleLib entry between crossings with the same rule', () => {
        // Two doors, one key: the lib gets one entry, both tiles point at it.
        const rows = ['#####', '.K.K.', '#####'];
        const region = corridorRegion({
            subgraph: {
                sub_regions: ['r1c0', 'r1c2', 'r1c4'],
                internal_exits: [
                    { from: 'r1c0', to: 'r1c2', bidirectional: true, source: 'analyzer', access_rule: HAS_KEY },
                    { from: 'r1c2', to: 'r1c4', bidirectional: true, source: 'analyzer', access_rule: HAS_KEY },
                ],
            },
        });
        const mid = project(region, rows).sidecars.vault__r1c2.playable_payload;
        expect(Object.keys(mid.obstacleLib)).toHaveLength(1);
        expect(obstacleAt(mid, 1, 1).id).toBe(obstacleAt(mid, 3, 1).id);
    });
});

describe('a crossing the projection must NOT walk', () => {
    it('WALLS a row with no rule that the analyzer did not write, and says so', () => {
        // `?` is a blocker with no derivable rule: the analyzer emits the row as
        // source:"manual" with no access_rule, the compiler makes it a FREE AP
        // exit — and a free AP exit must never become a free WALK.
        const rows = ['#####', '.?..#', '#####'];
        const region = corridorRegion({
            subgraph: {
                sub_regions: ['r1c0', 'r1c2'],
                internal_exits: [{ from: 'r1c0', to: 'r1c2', bidirectional: true, source: 'manual' }],
            },
        });
        const { sidecars, notes } = project(region, rows);
        const p = sidecars.vault__r1c0.playable_payload;
        expect(p.exits).toEqual([]);
        expect(at(p, 1, 1)).toBe(TILE_WALL);
        expect(noteKinds(notes)).toEqual(['walled_unlabelled', 'walled_unlabelled']);
        expect(notes[0].message).toContain('must not become a free walk');
    });

    it('WALLS a row the tile map shows no route for', () => {
        const rows = ['#####', '.#..#', '#####'];
        const region = corridorRegion();
        const { sidecars, notes } = project(region, rows);
        expect(sidecars.vault__r1c0.playable_payload.exits).toEqual([]);
        expect(noteKinds(notes)).toContain('no_geometry');
    });

    it('opens a row the analyzer wrote with NO rule — that one is genuinely free', () => {
        // A one-way drop: free going down, nothing coming back. The analyzer
        // writes it source:"analyzer" with no rule.
        const rows = ['#####', '.?..#', '#####'];
        const region = corridorRegion({
            subgraph: {
                sub_regions: ['r1c0', 'r1c2'],
                internal_exits: [{ from: 'r1c0', to: 'r1c2', bidirectional: false, source: 'analyzer' }],
            },
        });
        const { sidecars, notes } = project(region, rows);
        const p = sidecars.vault__r1c0.playable_payload;
        expect(exitOf(p, 'cross_r1c2')).toMatchObject({ x: 1, y: 1 });
        expect(p.obstacles).toEqual([]);
        expect(Object.keys(p.obstacleLib)).toEqual([]);
    });

    it('a one-way crossing has no reverse to link, and reports the arrival fallback', () => {
        const rows = ['#####', '.?..#', '#####'];
        const region = corridorRegion({
            subgraph: {
                sub_regions: ['r1c0', 'r1c2'],
                internal_exits: [{ from: 'r1c0', to: 'r1c2', bidirectional: false, source: 'analyzer' }],
            },
        });
        const { sidecars, notes } = project(region, rows);
        expect(exitOf(sidecars.vault__r1c0.playable_payload, 'cross_r1c2').targetExitId).toBeNull();
        expect(sidecars.vault__r1c2.playable_payload.exits).toEqual([]);
        expect(noteKinds(notes)).toContain('one_way_arrival');
    });

    it('WALLS a pit that leaves the region and names it as a boundary-exit candidate', () => {
        const rows = ['#####', '.v..#', '#####'];
        const region = corridorRegion({
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
        });
        const { sidecars, notes } = project(region, rows);
        expect(at(sidecars.vault__r1c0.playable_payload, 1, 1)).toBe(TILE_WALL);
        expect(noteKinds(notes)).toContain('sink_walled');
    });
});

describe('a boundary exit', () => {
    const wired = {
        wiredExit: (regionId, exitId) => ({
            apExitName: `AP:${regionId}/${exitId}`,
            targetApRegion: 'somewhere_else',
            targetExitId: 'way_back',
            returnApExitName: 'AP:back_here',
        }),
    };

    it('places an exit tile at the atlas entrance_tile, carrying the AP name and target', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'south_gate', kind: 'edge', side: 'S', exit_tiles: [[3, 1]], entrance_tile: [3, 1], sub_region: 'r1c2',
            }],
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
        });
        const p = project(region, CORRIDOR_ROWS, wired).sidecars.vault__r1c2.playable_payload;
        expect(exitOf(p, 'south_gate')).toEqual({
            exit_id: 'AP:vault/south_gate',
            x: 3,
            y: 1,
            side: 'S',
            exitName: 'AP:vault/south_gate',
            targetRegion: 'somewhere_else',
            // The edge coming BACK, by its own AP name — not the atlas's short id.
            targetExitId: 'AP:back_here',
            isTeleporter: false,
            atlas_exit_id: 'south_gate',
        });
    });

    it('carries the compiler\'s arrivalTile (maze-arrival-spawns) when wiredExit names one, and nothing when it does not', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'south_gate', kind: 'edge', side: 'S', exit_tiles: [[3, 1]], entrance_tile: [3, 1], sub_region: 'r1c2',
            }],
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
        });
        const withArrival = { wiredExit: (r, e) => ({ ...wired.wiredExit(r, e), arrivalTile: { x: 5, y: 0 } }) };
        expect(exitOf(project(region, CORRIDOR_ROWS, withArrival).sidecars.vault__r1c2.playable_payload, 'south_gate').arrivalTile)
            .toEqual({ x: 5, y: 0 });
        expect('arrivalTile' in exitOf(project(region, CORRIDOR_ROWS, wired).sidecars.vault__r1c2.playable_payload, 'south_gate')).toBe(false);
    });

    it('is OMITTED entirely when the vanilla layout does not wire it', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'nowhere', kind: 'edge', side: 'S', exit_tiles: [[3, 1]], entrance_tile: [3, 1], sub_region: 'r1c2',
            }],
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
        });
        // Default ctx wires nothing.
        expect(project(region, CORRIDOR_ROWS).sidecars.vault__r1c2.playable_payload.exits).toEqual([]);
    });

    it('marks a teleporter kind so the panel can draw it as one', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'stairs', kind: 'teleporter', exit_tiles: [[3, 1]], entrance_tile: [3, 1], sub_region: 'r1c2',
            }],
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
        });
        const p = project(region, CORRIDOR_ROWS, wired).sidecars.vault__r1c2.playable_payload;
        expect(exitOf(p, 'stairs')).toMatchObject({ isTeleporter: true, side: null });
    });

    it('collapses a multi-tile span to its entrance_tile, leaving the rest terrain', () => {
        // v1 fence: the maze crosses on ONE tile. The other span tiles stay what
        // the map says they are — here, ordinary floor of the sub-region.
        const region = corridorRegion({
            exits: [{
                exit_id: 'wide', kind: 'edge', side: 'S', exit_tiles: [[2, 1], [3, 1]], entrance_tile: [3, 1], sub_region: 'r1c2',
            }],
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
        });
        const p = project(region, CORRIDOR_ROWS, wired).sidecars.vault__r1c2.playable_payload;
        expect(p.exits.map((e) => [e.x, e.y])).toEqual([[3, 1]]);
        expect(at(p, 2, 1)).toBe(TILE_FLOOR);
    });

    it('gates an exit that carries its own access_rule', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'toll', kind: 'edge', side: 'S', exit_tiles: [[3, 1]], entrance_tile: [3, 1], sub_region: 'r1c2', access_rule: HAS_KEY,
            }],
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
        });
        const p = project(region, CORRIDOR_ROWS, wired).sidecars.vault__r1c2.playable_payload;
        expect(p.obstacleLib[obstacleAt(p, 3, 1).id].clear_rule).toEqual(HAS_KEY);
    });
});

describe('opening a door the map draws on solid ground', () => {
    // A real game map puts its doors inside buildings and its stairs in walls;
    // Phase 5a already found four of seven starter-atlas exits sit on
    // non-walkable cells. The projection opens them and says what it did.
    const wired = {
        wiredExit: () => ({
            apExitName: 'AP:door', targetApRegion: 'elsewhere', targetExitId: 'back', returnApExitName: 'AP:back',
        }),
    };

    it('opens a solid exit tile that is already adjacent, and reports it', () => {
        const rows = ['##X##', '#...#', '#####'].map((r) => r.replace('X', '#'));
        const region = corridorRegion({
            exits: [{ exit_id: 'door', kind: 'teleporter', exit_tiles: [[2, 0]], entrance_tile: [2, 0] }],
            subgraph: undefined,
        });
        delete region.subgraph;
        const { sidecars, notes } = project(region, rows, wired);
        const p = sidecars.vault.playable_payload;
        expect(at(p, 2, 0)).toBe(TILE_FLOOR);
        expect(exitOf(p, 'door')).toMatchObject({ x: 2, y: 0 });
        expect(noteKinds(notes)).toEqual(['opened_solid']);
        expect(notes[0].message).toContain('solid terrain (bedrock)');
    });

    it('carves a corridor when the exit tile is not adjacent to its sub-region', () => {
        // The door sits two manual (un-transcribed) cells from the room.
        const rows = ['##?##', '##?##', '#...#'];
        const region = corridorRegion({
            exits: [{ exit_id: 'door', kind: 'teleporter', exit_tiles: [[2, 0]], entrance_tile: [2, 0] }],
        });
        delete region.subgraph;
        const { sidecars, notes } = project(region, rows, wired);
        const p = sidecars.vault.playable_payload;
        expect(at(p, 2, 0)).toBe(TILE_FLOOR);
        expect(at(p, 2, 1)).toBe(TILE_FLOOR); // carved
        const carved = notes.find((n) => n.kind === 'carved');
        expect(carved.cells).toEqual([{ tile: [2, 1], kind: 'manual', gated: false, unresolved: 0 }]);
        expect(noteKinds(notes)).toContain('carved_through_manual');
        // The whole world stays connected — the door is walkable to.
        const world = deserializeMazeWorld(p);
        expect(floorReachableSet(world).has('2,0')).toBe(true);
    });

    it('KEEPS the gate on a carved cell — a carve must never under-gate', () => {
        // The only way to the door is through a locked cell. Opening it free
        // would hand the player a route the real game charges for.
        const rows = ['##K##', '#...#', '#####'];
        const region = corridorRegion({
            exits: [{ exit_id: 'door', kind: 'teleporter', exit_tiles: [[2, 0]], entrance_tile: [2, 0] }],
        });
        delete region.subgraph;
        const p = project(region, rows, wired).sidecars.vault.playable_payload;
        expect(at(p, 2, 0)).toBe(TILE_FLOOR);
        expect(p.obstacleLib[obstacleAt(p, 2, 0).id].clear_rule).toEqual(HAS_KEY);
    });

    it('reports a gate it opened WITHOUT a rule because no item backs it', () => {
        const rows = ['##m##', '#...#', '#####'];
        const region = corridorRegion({
            exits: [{ exit_id: 'door', kind: 'teleporter', exit_tiles: [[2, 0]], entrance_tile: [2, 0] }],
        });
        delete region.subgraph;
        const { sidecars, notes } = project(region, rows, wired);
        expect(obstacleAt(sidecars.vault.playable_payload, 2, 0)).toBeUndefined();
        expect(noteKinds(notes)).toContain('opened_unconditional');
    });

    it('reports an exit no corridor can reach without breaking a wall', () => {
        const rows = ['##?##', '#####', '#...#'];
        const region = corridorRegion({
            exits: [{ exit_id: 'door', kind: 'teleporter', exit_tiles: [[2, 0]], entrance_tile: [2, 0] }],
        });
        delete region.subgraph;
        const { notes } = project(region, rows, wired);
        expect(noteKinds(notes)).toContain('unreachable');
    });
});

describe('a location', () => {
    const locRegion = (loc) => {
        const region = corridorRegion({ locations: [loc] });
        delete region.subgraph;
        return region;
    };
    const ROOM = ['#####', '#...#', '#####'];

    it('becomes an item overlay carrying the AP location name', () => {
        const p = project(locRegion({ name: 'Vault - Chest', tile: [2, 1], vanilla_item: 'Ruby' }), ROOM)
            .sidecars.vault.playable_payload;
        expect(p.items).toEqual([{ x: 2, y: 1, id: 'Ruby', locationName: 'Vault - Chest' }]);
    });

    it('still gets an overlay when the atlas records no vanilla_item', () => {
        const p = project(locRegion({ name: 'Vault - Empty', tile: [2, 1] }), ROOM)
            .sidecars.vault.playable_payload;
        expect(p.items[0].id).toBe(ATLAS_LOCATION_SLOT_ITEM);
        expect(p.items[0].locationName).toBe('Vault - Empty');
    });

    it('is opened and carved to like an exit — a chest is solid in most games', () => {
        const rows = ['##?##', '##?##', '#...#'];
        const { sidecars, notes } = project(locRegion({ name: 'Vault - Chest', tile: [2, 0], vanilla_item: 'Ruby' }), rows);
        const p = sidecars.vault.playable_payload;
        expect(at(p, 2, 0)).toBe(TILE_FLOOR);
        expect(at(p, 2, 1)).toBe(TILE_FLOOR); // carved
        expect(notes.find((n) => n.kind === 'carved').label).toBe('location "Vault - Chest"');
        expect(floorReachableSet(deserializeMazeWorld(p)).has('2,0')).toBe(true);
    });

    it('carries its own access_rule as a gate on the pickup tile', () => {
        const p = project(locRegion({
            name: 'Vault - Chest', tile: [2, 1], vanilla_item: 'Ruby', access_rule: HAS_KEY,
        }), ROOM).sidecars.vault.playable_payload;
        expect(p.obstacleLib[obstacleAt(p, 2, 1).id].clear_rule).toEqual(HAS_KEY);
    });

    // ⛓ ONE CELL, ONE LOCATION (session tile-primitives-sphere-order-4, ⚖ 2026-10-27 "Spill to nearest floor"): L32's Times
    // and Bob Boss share the boss rock's tile, and the second write silently dropped the first.
    const stacked = (rule) => locRegion({ name: 'Vault - Kill', tile: [2, 1], vanilla_item: 'Seal', access_rule: rule });
    const withDrop = (region, rule) => {
        region.locations.push({ name: 'Vault - Drop', tile: [2, 1], vanilla_item: 'Fire', access_rule: rule });
        return region;
    };

    it('a second location on a taken cell SPILLS to the nearest free floor cell, gated by its own rule, by name', () => {
        const { sidecars, notes } = project(withDrop(stacked(HAS_KEY), HAS_KEY), ROOM);
        const p = sidecars.vault.playable_payload;
        expect(p.items).toEqual([
            { x: 3, y: 1, id: 'Fire', locationName: 'Vault - Drop' },
            { x: 2, y: 1, id: 'Seal', locationName: 'Vault - Kill' },
        ].sort((a, b) => a.x - b.x));
        expect(p.obstacleLib[obstacleAt(p, 3, 1).id].clear_rule).toEqual(HAS_KEY);
        const spill = notes.filter((n) => n.kind === 'location_stacked');
        expect(spill).toHaveLength(1);
        expect(spill[0].message).toMatch(/"Vault - Drop".*"Vault - Kill".*\[3,1\]/);
    });

    it('a spilled location with no rule of its own takes no gate', () => {
        const p = project(withDrop(stacked(HAS_KEY), undefined), ROOM).sidecars.vault.playable_payload;
        expect(obstacleAt(p, 3, 1)).toBeUndefined();
    });

    it('no free floor cell beside a stacked location THROWS — never a silent drop', () => {
        expect(() => project(withDrop(stacked(HAS_KEY), HAS_KEY), ['#####', '##.##', '#####']))
            .toThrow(/"Vault - Drop".*"Vault - Kill".*no free floor cell/);
    });

    it('a spill never crosses a gate: it takes the farther cell on the open side, or throws', () => {
        // A level world floors a gated cell (K) in the same world. (2,0) holds both; the gate (3,0) has a free cell (4,0)
        // behind it, nearer than the open side's (0,0) — two steps west, past (1,0), which a third location holds.
        const region = (rows) => ({ region_id: 'falls', bounds: { x: 0, y: 0, w: rows[0].length, h: 1 }, map_ref: 9, exits: [], locations: [
            ...(rows[0][1] === '.' ? [{ name: 'Falls - Chest', tile: [1, 0], vanilla_item: 'Ruby' }] : []),
            { name: 'Falls - Kill', tile: [2, 0], vanilla_item: 'Seal' },
            { name: 'Falls - Drop', tile: [2, 0], vanilla_item: 'Fire' },
        ] });
        const spilled = (rows) => projectLevelWorld(region(rows), gridFromAscii(rows), noWiring, []).sidecars.falls.playable_payload;
        const p = spilled(['...K.']);
        expect(obstacleAt(p, 3, 0)).toBeDefined();
        expect(p.items.find((i) => i.locationName === 'Falls - Drop')).toMatchObject({ x: 0, y: 0 });
        expect(() => spilled(['##.K.'])).toThrow(/no free floor cell/);
    });

    it('a level world spills the same way', () => {
        const region = { region_id: 'falls', bounds: { x: 0, y: 0, w: 3, h: 1 }, map_ref: 9, exits: [], locations: [
            { name: 'Falls - Kill', tile: [1, 0], vanilla_item: 'Seal' },
            { name: 'Falls - Drop', tile: [1, 0], vanilla_item: 'Fire' },
        ] };
        const out = projectLevelWorld(region, gridFromAscii(['#..']), noWiring, []);
        expect(out.sidecars.falls.playable_payload.items).toEqual([
            { x: 1, y: 0, id: 'Seal', locationName: 'Falls - Kill' },
            { x: 2, y: 0, id: 'Fire', locationName: 'Falls - Drop' },
        ]);
        expect(noteKinds(out.notes)).toContain('location_stacked');
    });
});

describe('refusals and collisions', () => {
    it('refuses an atlas whose declared sub_regions disagree with the tile map', () => {
        const region = corridorRegion({
            subgraph: { sub_regions: ['upstairs', 'downstairs'], internal_exits: [] },
        });
        expect(() => project(region, CORRIDOR_ROWS)).toThrow(/stale against the map document/);
    });

    it('refuses a region that declares no subgraph but whose exits and locations stand in two pieces', () => {
        const region = corridorRegion({
            locations: [{ name: 'west', tile: [0, 1] }, { name: 'east', tile: [3, 1] }],
        });
        delete region.subgraph;
        expect(() => project(region, CORRIDOR_ROWS)).toThrow(/declares no subgraph, but its exits and locations stand in 2 components/);
    });

    /**
     * ⛓ AGREEMENT IS NOT EQUALITY (session tile-primitives-levels-gap3). A producer may PRUNE a
     * component nothing enters and nothing stands in (the playthrough generator's
     * `pruneUnreachableSubRegions` — 29 of the 115 playthrough regions). The atlas then declares a
     * subset, or nothing; the check survives as "every declared piece is computed AND no undeclared
     * piece binds an exit or a location".
     */
    it('an UNSPLIT region whose map has a door-less pocket projects its one bound piece; the pocket is walled and named', () => {
        const region = corridorRegion({ locations: [{ name: 'east', tile: [3, 1] }] });
        delete region.subgraph;
        const { sidecars, notes } = project(region, CORRIDOR_ROWS);
        const p = sidecars.vault.playable_payload;
        expect(at(p, 2, 1)).toBe(MAZE_TILE_FLOOR);
        expect(at(p, 0, 1)).toBe(MAZE_TILE_WALL);
        expect(notes.find((n) => n.kind === 'pruned_pocket').message).toMatch(/"r1c0".*WALLED/);
    });

    it('a SPLIT region that declares a subset: the undeclared door-less pocket is walled and named', () => {
        // a third piece at (5,1), behind the wall, that no exit and no location uses
        const region = corridorRegion({ subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] } });
        const { sidecars, notes } = project(region, POCKET_ROWS);
        expect(Object.keys(sidecars)).toEqual(['vault__r1c0', 'vault__r1c2']);
        expect(notes.filter((n) => n.kind === 'pruned_pocket').map((n) => n.message)).toEqual([
            expect.stringMatching(/"r1c5" \(1 tile\(s\)\)/),
        ]);
    });

    it('refuses a region whose UNDECLARED piece holds a location — that one is stale, not pruned', () => {
        const region = corridorRegion({
            subgraph: { sub_regions: ['r1c0', 'r1c2'], internal_exits: [] },
            locations: [{ name: 'stranded', tile: [5, 1] }],
        });
        expect(() => project(region, POCKET_ROWS)).toThrow(/does not declare \[r1c5\], but an exit or a location stands in it/);
    });

    it('with the persisted partition, a declared piece must hold EXACTLY the partition\'s tiles', () => {
        const region = corridorRegion();
        const partitionFor = () => ({ origin: [0, 0], sub_regions: ['r1c0', 'r1c2'], rows: ['.....', 'A.B..', '.....'] });
        expect(() => project(region, CORRIDOR_ROWS, { partitionFor })).toThrow(/"r1c2" computes 2 tile\(s\) but the persisted partition holds 1/);
        const agrees = () => ({ origin: [0, 0], sub_regions: ['r1c0', 'r1c2'], rows: ['.....', 'A.BB.', '.....'] });
        expect(() => project(region, CORRIDOR_ROWS, { partitionFor: agrees })).not.toThrow();
    });

    it('a region with no dry piece holding anything is refused by name without a level-world builder', () => {
        // Seedling's all-water levels: every cell gated, so the analyzer finds NO component at all
        const region = corridorRegion({ locations: [{ name: 'in the water', tile: [1, 1] }] });
        delete region.subgraph;
        expect(() => project(region, ['#####', '#KKK#', '#####'])).toThrow(/none of its 0 walkable component\(s\) holds an exit or a location/);
    });

    it('drops a second exit that wants an already-taken tile, loudly', () => {
        // A boundary exit authored right on top of a crossing's entry cell.
        const region = corridorRegion({
            exits: [{
                exit_id: 'on_the_door', kind: 'teleporter', exit_tiles: [[1, 1]], entrance_tile: [1, 1], sub_region: 'r1c0',
            }],
        });
        const { sidecars, notes } = project(region, CORRIDOR_ROWS, {
            wiredExit: () => ({ apExitName: 'AP:x', targetApRegion: 'elsewhere', targetExitId: 'back' }),
        });
        const p = sidecars.vault__r1c0.playable_payload;
        expect(p.exits.map((e) => e.atlas_exit_id)).toEqual(['on_the_door']);
        expect(noteKinds(notes)).toContain('exit_tile_collision');
    });

    /**
     * ⛓⛓⛓ **THE SURVIVOR IS THE ONE THAT CROSSES** (EDITOR INTEGRATION W6, M2;
     * plan §11.1 A6 / §11.5). The row above is the case where BOTH contenders
     * name a target region — a real collision, first-wins, named. These two are
     * the case that was silently wrong: one of the pair is ARRIVAL-ONLY
     * (`targetRegion: null`, the far end of a `one_way` link), and first-wins
     * kept whichever the exit order happened to list first.
     */
    it('an ARRIVAL-ONLY exit is EVICTED by a real crossing that wants its tile', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'arrival_only', kind: 'teleporter', exit_tiles: [[1, 1]], entrance_tile: [1, 1], sub_region: 'r1c0',
            }],
        });
        // ⛓ exactly what the compiler's `wiredInfo` writes for the far end of a
        // one_way connection: no AP exit name, no target region.
        const { sidecars, notes } = project(region, CORRIDOR_ROWS, {
            wiredExit: () => ({ apExitName: null, targetApRegion: null, targetExitId: 'back' }),
            internalExitName: (regionId, from, to) => `${regionId}: ${from} -> ${to}`,
        });
        const p = sidecars.vault__r1c0.playable_payload;
        // the boundary exit is planned FIRST and still never takes the tile
        expect(p.exits).toHaveLength(1);
        expect(p.exits[0].targetRegion).toBe('vault__r1c2');
        // ⛓ since session tile-primitives-grow-levels an arrival-only exit is not
        // emitted at all (an exit tile is a dead end), so there is no collision
        // to evict from — and the omission is NAMED instead.
        expect(noteKinds(notes)).not.toContain('exit_tile_collision');
        const omitted = notes.find((n) => n.kind === 'arrival_only_not_emitted');
        expect(omitted.message).toMatch(/arrival-only exit "arrival_only" at \[1,1\]/);
    });

    /**
     * ⛔⛔ **AND THE OTHER ORDER IS THE CONTROL** — a real crossing already on
     * the tile is NOT evicted by an arrival-only exit arriving after it. Without
     * this row an "always replace" mutant is green.
     */
    it('…but an arrival-only exit does NOT evict a real crossing already there', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'arrival_only', kind: 'teleporter', exit_tiles: [[1, 1]], entrance_tile: [1, 1], sub_region: 'r1c0',
            }],
        });
        // Reverse the plan order by making the BOUNDARY exit the crossing one
        // and the internal crossing the arrival-only one is impossible (an
        // internal crossing always names a target), so instead: two boundary
        // exits on one tile, the real one first.
        region.exits = [
            { exit_id: 'real_door', kind: 'teleporter', exit_tiles: [[1, 1]], entrance_tile: [1, 1], sub_region: 'r1c0' },
            { exit_id: 'arrival_only', kind: 'teleporter', exit_tiles: [[1, 1]], entrance_tile: [1, 1], sub_region: 'r1c0' },
        ];
        const { sidecars, notes } = project(region, CORRIDOR_ROWS, {
            wiredExit: (regionId, exitId) => (exitId === 'real_door'
                ? { apExitName: 'AP:real', targetApRegion: 'elsewhere', targetExitId: 'back' }
                : { apExitName: null, targetApRegion: null, targetExitId: 'back' }),
            internalExitName: () => null,
        });
        const p = sidecars.vault__r1c0.playable_payload;
        const onTile = p.exits.filter((e) => e.x === 1 && e.y === 1);
        expect(onTile).toHaveLength(1);
        expect(onTile[0].atlas_exit_id).toBe('real_door');
        // ⛓ still NAMED — the survivor rule never makes a drop silent.
        expect(noteKinds(notes)).toContain('exit_tile_collision');
    });
});

describe('whole-atlas projection', () => {
    it('leaves a region with no map_ref graph-only, and NAMES it', () => {
        const graphOnly = { region_id: 'legend', bounds: { x: 0, y: 0, w: 2, h: 2 }, exits: [], locations: [] };
        const { sidecars, regions_without_map_ref: unbound } = projectAtlasToMaze(
            { regions: [graphOnly], tile_space: { tile_size: 16 } },
            { ...noWiring, gridFor: () => gridFromAscii(['..', '..']) },
        );
        expect(sidecars).toEqual({});
        expect(unbound).toEqual(['legend']);
    });

    it('formats its notes one per line, headlined by the severe kinds', () => {
        const lines = formatMazeProjectionNotes([
            { kind: 'walled_unlabelled', region_id: 'a', message: 'm1' },
            { kind: 'carved', region_id: 'a', sub_region: 's', message: 'm2' },
        ]);
        expect(lines[0]).toContain('1 walled_unlabelled');
        expect(lines[1]).toContain('[walled_unlabelled] a: m1');
        expect(lines[2]).toContain('[carved] a/s: m2');
    });
});

// ─── stratum 2: the real committed atlas, through the real consumer ──────────

const STARTER = read('../flashPanel/atlases/seedling.json');
const MAP_DOC = read('../flashPanel/atlases/seedling-map.json');
const GAME_CONFIG = read('../flashPanel/games/seedling.json');
const PRESET_PATH = fileURLToPath(new URL('../../presets/seedling_atlas_maze/AP_1/AP_1_rules.json', import.meta.url));

const compileMaze = (atlas = STARTER, options = {}) => compileRegionAtlas(clone(atlas), {
    mapDoc: MAP_DOC,
    sidecarFlavor: 'maze',
    mazeProjection: seedlingMazeProjectionDeps({ mapDoc: MAP_DOC, gameConfig: GAME_CONFIG }),
    ...options,
});

describe('the real Seedling starter atlas as a maze world', () => {
    const { rules, report } = compileMaze();
    const sidecars = rules.preset_sidecars['1'];
    const apRegions = rules.regions['1'];

    it('binds every AP region of every levelled atlas region', () => {
        // 10 AP regions (6 + 1 + 1 + 2 sub-regions), all four naming a level.
        expect(Object.keys(sidecars).sort()).toEqual(Object.keys(apRegions).filter((n) => n !== 'Menu').sort());
        expect(report.sidecar_flavor).toBe('maze');
        expect(report.regions_without_map_ref).toEqual([]);
    });

    it('boots NO original engine — the maze flavour carries no flash_panel wiring', () => {
        expect(rules.flash_panel).toBeUndefined();
        for (const sc of Object.values(sidecars)) expect(sc.substrate).toBe(MAZE_SUBSTRATE);
    });

    it('every payload loads through the REAL deserializeMazeWorld', () => {
        for (const [name, sc] of Object.entries(sidecars)) {
            const world = deserializeMazeWorld(sc.playable_payload);
            expect(world.width, name).toBe(sc.playable_payload.width);
            expect(world.exits.size, name).toBe(sc.playable_payload.exits.length);
            expect(world.tiles[world.entrance.y * world.width + world.entrance.x], name).toBe(TILE_FLOOR);
        }
    });

    it('every exit and item tile is floor, and walkable to from the spawn', () => {
        for (const [name, sc] of Object.entries(sidecars)) {
            const world = deserializeMazeWorld(sc.playable_payload);
            const reachable = floorReachableSet(world);
            for (const e of world.exits.values()) {
                expect(reachable.has(`${e.x},${e.y}`), `${name}/${e.exit_id}`).toBe(true);
            }
            for (const key of world.items.keys()) expect(reachable.has(key), `${name} item ${key}`).toBe(true);
        }
    });

    it('every exitName is a real AP exit of that AP region, and every target a real AP region', () => {
        for (const [name, sc] of Object.entries(sidecars)) {
            const names = new Set(apRegions[name].exits.map((e) => e.name));
            for (const e of sc.playable_payload.exits) {
                expect(names.has(e.exitName), `${name}/${e.exit_id} -> ${e.exitName}`).toBe(true);
                expect(apRegions[e.targetRegion], `${name}/${e.exit_id} -> ${e.targetRegion}`).toBeDefined();
            }
        }
    });

    it('every targetExitId resolves to an exit of the target payload, pointing back', () => {
        for (const [name, sc] of Object.entries(sidecars)) {
            for (const e of sc.playable_payload.exits) {
                if (!e.targetExitId) continue;
                const target = sidecars[e.targetRegion].playable_payload;
                const back = target.exits.find((t) => t.exit_id === e.targetExitId);
                expect(back, `${name}/${e.exit_id} -> ${e.targetRegion}/${e.targetExitId}`).toBeDefined();
                expect(back.targetRegion).toBe(name);
            }
        }
    });

    it('every boundary exit\'s arrivalTile is the flash compile\'s target_spawn in tiles (maze-arrival-spawns)', () => {
        const flash = compileRegionAtlas(clone(STARTER), { mapDoc: MAP_DOC }).rules.preset_sidecars['1'];
        const spawn = new Map();
        for (const sc of Object.values(flash)) {
            const p = sc.playable_payload;
            for (const e of p?.exits ?? []) if (e.target_spawn) spawn.set(`${p.atlas_region}/${e.exit_id}`, [e.target_spawn, p.tile_size]);
        }
        let n = 0;
        for (const [name, sc] of Object.entries(sidecars)) {
            const p = sc.playable_payload;
            for (const e of p.exits) {
                if (e.atlas_exit_id.startsWith('cross_')) { expect(e.arrivalTile, `${name}/${e.exit_id}`).toBeUndefined(); continue; }
                const [s, ts] = spawn.get(`${p.atlas_region}/${e.atlas_exit_id}`);
                expect(e.arrivalTile, `${name}/${e.exit_id}`).toEqual({ x: s.x / ts, y: s.y / ts });
                n += 1;
            }
        }
        expect(n).toBeGreaterThan(0);
    });

    it('every obstacle id resolves in its own payload\'s obstacleLib', () => {
        for (const [name, sc] of Object.entries(sidecars)) {
            const p = sc.playable_payload;
            for (const o of p.obstacles) expect(p.obstacleLib[o.id], `${name} ${o.id}`).toBeDefined();
            for (const def of Object.values(p.obstacleLib)) {
                expect(def.clear_set_type).toBe('rule');
                expect(def.clear_rule).toBeTruthy();
            }
        }
    });

    it('gates the analyzer-computed crossings with the items the atlas names', () => {
        // The rock between the first dungeon room and its stairs down.
        const p = sidecars.dungeon1_room1__r0c4.playable_payload;
        const cross = exitOf(p, 'cross_r8c6');
        const def = p.obstacleLib[p.obstacles.find((o) => o.x === cross.x && o.y === cross.y).id];
        expect(isObstacleCleared(def.id, new Set(), p.obstacleLib)).toBe(false);
        expect(isObstacleCleared(def.id, new Set(['Progressive Sword']), p.obstacleLib)).toBe(true);
        expect(isObstacleCleared(def.id, new Set(['Ghost Spear']), p.obstacleLib)).toBe(true);
    });

    it('carries the one location the starter atlas records, with its AP name', () => {
        expect(sidecars.starting_house.playable_payload.items).toEqual([
            { x: 3, y: 1, id: 'Seal', locationName: 'Starting House - Chest' },
        ]);
        const names = new Set(rules.regions['1'].starting_house.locations.map((l) => l.name));
        expect(names.has('Starting House - Chest')).toBe(true);
    });

    it('has no unlabelled crossing left to wall: the house\'s r1c6 <-> r8c0 is model-sealed, not a row', () => {
        // RULES starter-atlas-links: the producer's physics-model oracle settles the one
        // crossing the transcription could not label (it used to be walled here, both ways).
        const walled = report.maze_notes.filter((n) => n.kind === 'walled_unlabelled');
        expect(walled).toEqual([]);
        const p = sidecars.overworld_start__r1c6.playable_payload;
        expect(p.exits.map((e) => e.atlas_exit_id)).toEqual(['cross_r2c13']);
    });

    it('records every carve it made through the house walls', () => {
        const carved = report.maze_notes.filter((n) => n.kind === 'carved');
        expect(carved.map((n) => n.label)).toEqual(['exit "house_door"', 'exit "owls_nest_stairs"']);
        for (const n of carved) expect(n.cells.every((c) => c.kind === 'manual')).toBe(true);
    });

    it('the start sub-region can leave through both its wired doors, ungated', () => {
        const p = sidecars.overworld_start__r8c0.playable_payload;
        const ungated = p.exits.filter((e) => !p.obstacles.some((o) => o.x === e.x && o.y === e.y));
        expect(ungated.map((e) => e.atlas_exit_id).sort()).toEqual(['house_door', 'owls_nest_stairs']);
    });

    it('keeps each direction of an asymmetric crossing at its own cost', () => {
        // The waterfall/water column: one Progressive Swim down, two back up.
        const down = sidecars.overworld_start__r2c13.playable_payload;
        const up = sidecars.overworld_start__r8c0.playable_payload;
        const ruleAt = (p, id) => {
            const e = exitOf(p, id);
            return p.obstacleLib[p.obstacles.find((o) => o.x === e.x && o.y === e.y).id].clear_rule;
        };
        expect(ruleAt(down, 'cross_r8c0')).toEqual({ rule: 'Has', args: { item_name: 'Progressive Swim' } });
        expect(ruleAt(up, 'cross_r2c13')).toEqual({ rule: 'Has', args: { item_name: 'Progressive Swim', count: 2 } });
    });

    it('compiles deterministically — the same atlas, the same bytes', () => {
        expect(JSON.stringify(compileMaze().rules)).toBe(JSON.stringify(compileMaze().rules));
    });

    it('compiles to a schema-valid rules.json', () => {
        expect(rulesJsonSchemaErrors(rules, loadRulesSchema())).toEqual([]);
    });

    it('the COMMITTED seedling_atlas_maze preset is exactly what the atlas compiles to', () => {
        // The same gate the flash preset carries: a semantics-table or atlas edit
        // that changes the projection shows up red here rather than leaving the
        // committed preset quietly disagreeing with the map it describes. The
        // preset is compiled WITH its sphere log (`--embed-sphere-log`), the
        // same as seedling_atlas; the log is generateSphereLog's, never written.
        expect(`${stringifyRulesJson(compileMaze(STARTER, { embedSphereLog: true }).rules)}\n`)
            .toBe(readFileSync(PRESET_PATH, 'utf8'));
    });

    it('projects the SAME graph as the flash flavour — only the sidecars differ', () => {
        const flash = compileRegionAtlas(clone(STARTER), { mapDoc: MAP_DOC });
        expect(rules.regions).toEqual(flash.rules.regions);
        expect(rules.items).toEqual(flash.rules.items);
        expect(rules.preset_sidecars).not.toEqual(flash.rules.preset_sidecars);
    });

    it('refuses the maze flavour without the game\'s grid + condition vocabulary', () => {
        expect(() => compileRegionAtlas(clone(STARTER), { mapDoc: MAP_DOC, sidecarFlavor: 'maze' }))
            .toThrow(/needs options\.mazeProjection/);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ M2 — A GENERATED, LINKED 2-ROOM SEEDLING SET, PROJECTED AND WALKED
 * ══════════════════════════════════════════════════════════════════════
 *
 * EDITOR INTEGRATION W6 (plan §11.1 A6, §11.5, §11.6 item 3).
 *
 * ⛔ **THE DEFECT THIS FIXES, AND WHY NOTHING ELSE SAW IT.** `levelSetExits`
 * lands each arrival ON the destination's return door — which is what vanilla
 * itself does four times, and safe in the real engine because `Game.update()`'s
 * `!checked` latch fires one entity per entry (`Game.as:826-834`). A maze tile
 * has no latch: one tile is one crossing. So the generated pair below put BOTH
 * of each room's exits on tile [8,8], and first-wins kept whichever
 * `region.exits` listed first — measured pre-fix as:
 *
 *     level_0 -> keeps "level_0 -> level_1"  (a real crossing)
 *     level_1 -> keeps "in_L0_128_128"       (targetRegion NULL — a dead end)
 *
 * ⇒ a ONE-WAY TRAP. And AP could not see it: `report.connections: 2`,
 * `unwired_exits: []` — reachability analysis says the world is fine and the
 * player is stuck. The compiler NAMED both drops the whole time; nothing read
 * the note.
 *
 * ⛓ Every document here is GENERATED, none typed: `buildLevelSet({link:true})`
 * over two `emptyLevel` rooms, the exporter's own linker, the set adapter's own
 * derivation, and the BUILT-IN maze row with the compiler's real ctx.
 */
describe('⛓⛓⛓ M2 — the generated 2-room ring survives its own tile collision', () => {
    const RING = (() => {
        const set = buildLevelSet(
            [0, 1].map((level) => emptyLevel({ level })), { setId: 'w6-m2', link: true },
        ).set;
        const deps = {
            parseOel: parseOelLevel,
            tileSize: 16,
            tileTypeForPlacement,
            rulesSchema: loadRulesSchema(),
            atlas: { game: 'seedling', mapDocument: 'w6-m2.json' },
        };
        const atlas = seedSet.deriveAtlasOf(seedSet.setRecord(set, emptyOverlay()), deps).atlas;
        // ⛓ every region relabelled to the MAZE, so the BUILT-IN maze row runs
        //   with the compiler's own (module-private) ctx rather than a hand-rolled one.
        for (const r of atlas.regions) r.substrate = MAZE_SUBSTRATE;
        const mapDoc = { levels: seedSet.roomsOfSet(set, parseOelLevel) };
        return compileRegionAtlas(clone(atlas), {
            mapDoc,
            sidecarFlavor: 'maze',
            mazeProjection: seedlingMazeProjectionDeps({ mapDoc, gameConfig: GAME_CONFIG }),
        });
    })();

    const payload = (name) => RING.rules.preset_sidecars['1'][name].playable_payload;

    /**
     * ⛓ Since session tile-primitives-grow-levels the arrival-only twin is not EMITTED (an exit tile is a dead
     * end), so the tile is never contested: the omission is named instead of a collision.
     */
    it('the arrival-only twin is NOT EMITTED and NAMED — both rooms, one tile, one door', () => {
        const notes = RING.report.maze_notes ?? [];
        expect(notes.filter((n) => n.kind === 'exit_tile_collision')).toEqual([]);
        const omitted = notes.filter((n) => n.kind === 'arrival_only_not_emitted');
        expect(omitted.map((n) => n.region_id).sort()).toEqual(['level_0', 'level_1']);
        // ⛔ NOT VACUOUS — the twin really does stand on the door's tile.
        for (const name of ['level_0', 'level_1']) {
            expect(payload(name).exits).toHaveLength(1);
            expect(payload(name).exits[0]).toMatchObject({ x: 8, y: 8 });
        }
    });

    /**
     * ⛔⛔ **THE RED ROW.** Pre-fix, `level_1`'s single surviving exit had
     * `targetRegion: null`. The survivor predicate is what makes both rooms
     * carry a real crossing.
     */
    it('BOTH rooms\' survivors carry a targetRegion — the trap is gone', () => {
        expect(payload('level_0').exits[0].targetRegion).toBe('level_1');
        expect(payload('level_1').exits[0].targetRegion).toBe('level_0');
    });

    /**
     * ⛓ …and the ring WALKS BOTH WAYS through the real engine — the §11.5
     * control number, `len 14` in each direction, with the last step firing the
     * `exit_cross` the in-app crossing rides on (atlasMazeBot's own style of
     * completion: an exit-tile step IS a crossing).
     */
    it('walks entrance -> exit in BOTH rooms, and each last step fires exit_cross', () => {
        const lengths = [];
        for (const [name, other] of [['level_0', 'level_1'], ['level_1', 'level_0']]) {
            const p = payload(name);
            const world = deserializeMazeWorld(p);
            const exit = p.exits[0];
            const plan = findPath(world, p.entrance, { kind: 'tile', x: exit.x, y: exit.y });
            expect(plan, `${name}: no route from its entrance to its own exit`).toBeTruthy();
            lengths.push(plan.length);   // MOVES, not tiles — §11.5's own number
            const inputs = stepsToInputs(plan.steps);
            let state = { player_pos: { ...p.entrance }, turn: 0, inventory: new Set() };
            let crossed = null;
            for (const input of inputs) {
                // ⛓ detectStepEvents takes POSITIONS, not states — and `step`
                //   may return the same object, so the before is copied.
                const before = { ...state.player_pos };
                state = step(world, state, input);
                for (const ev of detectStepEvents(world, before, state.player_pos)) {
                    if (ev.type === 'exit_cross') crossed = ev.exit_id;
                }
            }
            expect(state.player_pos).toEqual({ x: exit.x, y: exit.y });
            expect(crossed).toBe(exit.exit_id);
            expect(exit.targetRegion).toBe(other);
        }
        // ⛓ the measured control: the geometry is the projection's, not the walk's.
        expect(lengths).toEqual([14, 14]);
    });

    it('AP could not have seen it — the graph was complete either way', () => {
        expect(RING.report.connections).toBe(2);
        expect(RING.report.unwired_exits).toEqual([]);
        expect(RING.report.substrates).toEqual({ [MAZE_SUBSTRATE]: 2 });
    });
});

// ─── ⛓ session tile-primitives-water-exits ──────────────────────────────────
const HAS_LANTERN = { rule: 'Has', args: { item_name: 'Lantern' } };
// A key door every way out of r1c0 starts on: east to r1c2, south to r2c1 — two crossings, ONE first cell (1,1).
const FORK_ROWS = [
    '#####',
    '.K.##',
    '#.###',
];
const forkRegion = (rows = {}) => clone({
    region_id: 'fork',
    bounds: { x: 0, y: 0, w: 5, h: 3 },
    map_ref: 8,
    exits: [],
    locations: [],
    subgraph: {
        sub_regions: ['r1c0', 'r1c2', 'r2c1'],
        internal_exits: [
            { from: 'r1c0', to: 'r1c2', source: 'analyzer', access_rule: HAS_KEY },
            { from: 'r1c0', to: 'r2c1', source: 'analyzer', access_rule: { rule: 'And', children: [HAS_KEY, HAS_LANTERN] } },
            ...(rows.extra ?? []),
        ],
    },
});
const FORK_PARTITION = () => ({ origin: [0, 0], sub_regions: ['r1c0', 'r1c2', 'r2c1'], rows: ['.....', 'A.B..', '.C...'] });
const crossings = { internalExitName: (r, f, t) => `${r}__${f} -> ${r}__${t}` };

describe('colliding crossings (session tile-primitives-water-exits)', () => {
    it('LOOSER first: the survivor\'s tile carries its OWN rule, never the dropped crossing\'s', () => {
        // Was: the first exit name kept the tile, the LAST crossing's gate overwrote it (L89 r11c12's tile named r1c10,
        // Swim×2, and carried r6c16's Swim). Here the dropped crossing's rule is the STRICTER one, so the wrong gate
        // shows as a lantern on a door the key alone opens.
        const { sidecars, notes } = project(forkRegion(), FORK_ROWS, crossings);
        const p = sidecars.fork__r1c0.playable_payload;
        expect(p.exits.map((e) => [e.x, e.y, e.targetRegion])).toEqual([[1, 1, 'fork__r1c2']]);
        expect(p.obstacleLib[obstacleAt(p, 1, 1).id].clear_rule).toEqual(HAS_KEY);
        expect(noteKinds(notes)).toContain('exit_tile_collision');
    });

    it('a dropped BOUNDARY exit leaves the tile as it found it', () => {
        const region = corridorRegion({
            exits: [{
                exit_id: 'on_the_door', kind: 'teleporter', exit_tiles: [[1, 1]], entrance_tile: [1, 1], sub_region: 'r1c0',
                access_rule: HAS_LANTERN,
            }],
        });
        const { sidecars } = project(region, CORRIDOR_ROWS, {
            wiredExit: () => ({ apExitName: 'AP:x', targetApRegion: 'elsewhere', targetExitId: 'back' }),
        });
        const p = sidecars.vault__r1c0.playable_payload;
        expect(p.exits.map((e) => e.atlas_exit_id)).toEqual(['on_the_door']);
        // ⛓ Since session tile-rules-automation-r-a2 (fix 2) the door's rule JOINS its cell's own TERRAIN gate: the door is
        // drawn on K, a key-gated cell, so standing on it costs the key AND the lantern (L56's pit inside bosslock@96,16).
        // The key is the GRID cell's own condition, laid by the opener — not the dropped crossing's obstacle, which the
        // exit's gate replaces.
        expect(p.obstacleLib[obstacleAt(p, 1, 1).id].clear_rule).toEqual({ rule: 'And', children: [HAS_KEY, HAS_LANTERN] });
    });

    it('with a level-world builder, the level is ONE level world (the walk is the crossing)', () => {
        const out = project(forkRegion(), FORK_ROWS, { ...crossings, levelEntitiesFor: () => [], partitionFor: FORK_PARTITION });
        expect(out.sharedWorld).toBe('fork');
        expect(noteKinds(out.notes)[0]).toBe('colliding_crossings');
        const p = out.sidecars.fork__r1c0.playable_payload;
        expect(p.obstacleLib[obstacleAt(p, 1, 1).id].clear_rule).toEqual(HAS_KEY);
    });

    it('…unless a crossing row is hand- or model-priced: the level world would have nothing to walk (L80)', () => {
        const region = forkRegion({ extra: [{ from: 'r2c1', to: 'r1c2', source: 'manual', access_rule: HAS_KEY }] });
        const out = project(region, FORK_ROWS, { ...crossings, levelEntitiesFor: () => [], partitionFor: FORK_PARTITION });
        expect(out.sharedWorld).toBeUndefined();
        expect(noteKinds(out.notes)).not.toContain('colliding_crossings');
    });
});

describe('a level world lays the terrain\'s direction physics as ENTRY GATES (session tile-primitives-water-exits)', () => {
    // (1,1) a waterfall: climbing it north needs the key. (1,0) a cliff whose west face refuses both ways.
    const ROWS = ['.c.', '#w#', '#.#'];
    const region = () => ({ region_id: 'falls', bounds: { x: 0, y: 0, w: 3, h: 3 }, map_ref: 9, exits: [], locations: [] });
    const out = projectLevelWorld(region(), gridFromAscii(ROWS), { ...noWiring, levelEntitiesFor: () => [] }, []);
    const p = out.sidecars.falls.playable_payload;

    it('the directional cells are floor; their gates are folded into the cell each step enters', () => {
        expect(at(p, 1, 0)).toBe(TILE_FLOOR);
        expect(at(p, 1, 1)).toBe(TILE_FLOOR);
        const gate = 'atlas_gate_0';
        expect(p.obstacleLib[gate].clear_rule).toEqual(HAS_KEY);
        expect(p.entry_gates).toEqual([
            { x: 0, y: 0, dir: 'W', gate: null },
            { x: 1, y: 0, dir: 'N', gate },
            { x: 1, y: 0, dir: 'E', gate: null },
            { x: 1, y: 1, dir: 'N', gate },
        ]);
    });

    it('the world plays it: up the fall with the key only, down it free', () => {
        const world = deserializeMazeWorld(p);
        const from = (x, y, inv) => ({ player_pos: { x, y }, turn: 0, inventory: new Set(inv) });
        expect(step(world, from(1, 2, []), 'N')).toBeNull();
        expect(step(world, from(1, 2, ['Master Key']), 'N')?.player_pos).toEqual({ x: 1, y: 1 });
        expect(step(world, from(1, 0, []), 'S')?.player_pos).toEqual({ x: 1, y: 1 });
        expect(step(world, from(0, 0, ['Master Key']), 'E')).toBeNull();
    });

    it('a room-clear lock (no button in the level) is laid as the grid has its cell, not walled', () => {
        // Seedling's kill-locks (tset -1): ⚖ enemies are not holders, and the grid already gates the cell.
        const lock = [{ kind: 'lock', tiles: [[1, 1]], group: '-1', label: 'lock@16,16' }];
        const world = projectLevelWorld(region(), gridFromAscii(['...', '.K.', '...']), noWiring, lock).sidecars.falls.playable_payload;
        expect(at(world, 1, 1)).toBe(TILE_FLOOR);
        expect(world.obstacleLib[obstacleAt(world, 1, 1).id].clear_rule).toEqual(HAS_KEY);
    });
});


// ⛓ ONE ENTITY, ONE GATE (session tile-primitives-sphere-order-13; designer review): an event's body cells share the And of their
// gates, but a cell carrying two events is two STACKED entities (L12's magical lock on its boss lock), so it never welds them.
describe('unifyEntityGates', () => {
    const has = (item) => ({ rule: 'Has', args: { item_name: item } });
    const gate = (id, item) => ({ id, name: id, clear_set_type: 'rule', clear_rule: has(item) });
    const builderOf = (cells, lib) => ({ obstacles: new Map(Object.entries(cells)), obstacleLib: { ...lib } });
    const ev = (name) => ({ name, mode: 'open' });

    it('one event over cells with different gates: every cell takes the And', () => {
        const b = builderOf({ '0,0': 'a', '1,0': 'b' }, { a: gate('a', 'X'), b: gate('b', 'Y') });
        unifyEntityGates(b, new Map([['0,0', [ev('E')]], ['1,0', [ev('E')]]]));
        expect(b.obstacles.get('0,0')).toBe('a&b');
        expect(b.obstacles.get('1,0')).toBe('a&b');
        expect(b.obstacleLib['a&b'].clear_rule).toEqual({ rule: 'And', children: [has('X'), has('Y')] });
    });

    it('a stacked cell (two events) joins neither body: the other entity\'s cells keep their gates', () => {
        // E1 = cells (0,0) [gate X] + (1,0) [stacked, gate Z]; E2 = (1,0) + (2,0) [gate Y]. Welding would And X, Y and Z everywhere.
        const b = builderOf({ '0,0': 'a', '1,0': 'z', '2,0': 'c' }, { a: gate('a', 'X'), z: gate('z', 'Z'), c: gate('c', 'Y') });
        unifyEntityGates(b, new Map([['0,0', [ev('E1')]], ['1,0', [ev('E1'), ev('E2')]], ['2,0', [ev('E2')]]]));
        expect([...b.obstacles.values()]).toEqual(['a', 'z', 'c']);
    });

    it('a struck body is left alone', () => {
        const rock = { id: 'r', name: 'r', struck_by: ['Sword'], clear_set: [['Sword']] };
        const b = builderOf({ '0,0': 'r', '1,0': 'a' }, { r: rock, a: gate('a', 'X') });
        unifyEntityGates(b, new Map([['0,0', [ev('E')]], ['1,0', [ev('E')]]]));
        expect([...b.obstacles.values()]).toEqual(['r', 'a']);
    });
});

describe('rebindToAtlas — a binding with several ways follows the atlas\'s own sub_region', () => {
    const way = (id, n) => ({ component: { id }, free: false, manual: false, conditionSets: [{ conditions: [n] }] });
    const region = { exits: [{ exit_id: 'door', sub_region: 'b' }], locations: [{ name: 'Feather', sub_region: 'b' }] };
    const binding = (over) => ({ id: 'Feather', kind: 'location', exact: false, ...way('a', 1), alternatives: [way('c', 3), way('b', 2)], ...over });
    const after = (b, r = region) => { rebindToAtlas(r, { bindings: [b] }); return b; };

    it.each([['an exit', { id: 'door', kind: 'exit' }], ['a location', {}]])('%s moves to the atlas\'s piece, and its old way stays an alternative', (_, over) => {
        const b = after(binding(over));
        expect([b.component.id, b.conditionSets]).toEqual(['b', way('b', 2).conditionSets]);
        expect(b.alternatives.map((a) => a.component.id)).toEqual(['a', 'c']);
    });

    it('left alone: an exact binding, one already there, a piece that does not reach it, one the atlas does not place', () => {
        const kept = (b, r) => { const was = structuredClone(b); expect(after(b, r)).toEqual(was); };
        kept(binding({ exact: true }));
        kept(binding({ ...way('b', 2), alternatives: [way('a', 1)] }));
        kept(binding({ alternatives: [way('c', 3)] }));
        kept(binding({}), { exits: [], locations: [{ name: 'Feather' }] });
    });
});
