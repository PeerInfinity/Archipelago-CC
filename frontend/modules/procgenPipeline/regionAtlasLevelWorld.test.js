/**
 * The shared LEVEL WORLD projection (tile-primitives Stage 2, session tile-primitives-stage2-l15): Seedling
 * L15 from the playthrough atlas — its entity rows read off the semantics tables, its ownership off the
 * atlas's persisted partition — and the committed `seedling_playthrough_maze` preset still IS its compile.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    projectRegionToMaze, projectLevelWorld, levelHasInteraction, MAZE_TILE_FLOOR, SHARED_WORLD_ALPHABET,
} from './regionAtlasMazeProjection.js';
import { seedlingMazeProjectionDeps, seedlingLevelEntities } from '../flashPanel/seedlingAtlasAnalysis.js';
import { weaponFootprint } from '../flashPanel/seedlingWeaponFootprints.js';
import {
    buildPlaythroughMaze, OUT_FILE, LEVELS, restrictAtlas, completionItemFor, playthroughPermissiveLocations,
} from '../../../scripts/procgen/make-seedling-playthrough-maze.mjs';
import {
    PLAYTHROUGH_MAP, playthroughGridFor, playthroughAnalyzerOptions,
} from '../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { playthroughRockFireSides, playthroughLavaTrapPullMap } from '../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { compileRegionAtlas } from './regionAtlasCompiler.js';
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { nativeReachUnder } from '../mazeRoom/tileSpike/deriveLevelWorldLogic.js';
import { regionItems } from '../mazeRoom/tileSpike/deriveTileLogic.js';
import { certifyPlaythroughMaze } from '../mazeRoom/tileSpike/certifyPlaythroughMaze.js';
import HELPERS from '../mazeRoom/tileSpike/maze_tiles.helpers.json' with { type: 'json' };

// ⛓ WEAPON FOOTPRINTS (session tile-primitives-weapon-footprints): each strike carries its action's derived footprint.
const SWORD_STRIKE = { action: 'sword', item: 'Progressive Sword', footprint: weaponFootprint('sword') };
const SPEAR_STRIKE = { action: 'spear', item: 'Ghost Spear', footprint: weaponFootprint('spear') };
const J = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const ATLAS = J('../flashPanel/atlases/seedling-playthrough.json');
const MAP = J('../flashPanel/atlases/seedling-map.json');
// ⛓ tile-fire-breaks-rocks: a level-world compile takes the rocks' flame stances from the rules producer (one map).
const ROCK_FIRE = playthroughRockFireSides();
const LAVA_PULLS = playthroughLavaTrapPullMap();
const CONFIG = J('../flashPanel/games/seedling.json');
const PARTITION = J('../flashPanel/atlases/seedling-subregion-partition.json').atlases[ATLAS.atlas_id];
const L15 = ATLAS.regions.find((r) => r.region_id === 'level_15');
const LEVEL15 = MAP.levels.find((l) => l.level === 15);

const ctxFor = (deps) => ({
    ...deps,
    wiredExit: () => undefined,
    internalExitName: (r, f, t) => `${r}__${f} -> ${r}__${t}`,
    tileSize: 16,
});

describe('Seedling level-world entity rows — from the semantics tables', () => {
    it('L15: one block, one button and one lock of group 0, two rocks struck by sword or spear', () => {
        const deps = seedlingMazeProjectionDeps({ mapDoc: MAP, gameConfig: CONFIG });
        const rows = seedlingLevelEntities(LEVEL15, deps.resolveCondition);
        expect(rows.map(({ label, ...r }) => r)).toEqual([
            { kind: 'block', tiles: [[4, 4]] },
            { kind: 'rock', tiles: [[6, 5]], strike: [SWORD_STRIKE, SPEAR_STRIKE] },
            { kind: 'rock', tiles: [[6, 1]], strike: [SWORD_STRIKE, SPEAR_STRIKE] },
            { kind: 'button', tiles: [[7, 2]], group: '0' },
            { kind: 'lock', tiles: [[8, 3]], group: '0' },
        ]);
        expect(levelHasInteraction(rows)).toBe(true);
        expect(levelHasInteraction(rows.filter((r) => r.kind === 'lock'))).toBe(false);
        expect(levelHasInteraction(null)).toBe(false);
    });

    it('level worlds are OPT-IN: deps built without `levelWorlds` never ask for entity rows', () => {
        const plain = seedlingMazeProjectionDeps({ mapDoc: MAP, gameConfig: CONFIG });
        expect('levelEntitiesFor' in plain).toBe(false);
        expect('partitionFor' in plain).toBe(false);
    });
});

describe('projectLevelWorld — L15', () => {
    const deps = seedlingMazeProjectionDeps({ mapDoc: MAP, gameConfig: CONFIG, levelWorlds: { partition: PARTITION }, rockFire: ROCK_FIRE, lavaPulls: LAVA_PULLS });
    const grid = deps.gridFor(L15);
    const out = projectRegionToMaze(L15, grid, ctxFor(deps));
    const payload = out.sidecars.level_15__r1c5.playable_payload;
    const at = (x, y) => payload.tiles[y * payload.width + x];

    it('one carrier + two aliases, every AP region name kept', () => {
        expect(out.sharedWorld).toBe('level_15');
        expect(Object.keys(out.sidecars)).toEqual(['level_15__r1c5', 'level_15__r1c9', 'level_15__r6c8']);
        expect(out.sidecars.level_15__r1c9).toEqual({ substrate: 'maze', shared_world: 'level_15' });
    });

    it('every gated terrain cell is floor carrying its own rule; water = Has(Progressive Swim)', () => {
        const lib = payload.obstacleLib;
        const gated = [];
        for (let y = 0; y < grid.height; y += 1) {
            for (let x = 0; x < grid.width; x += 1) {
                if (grid.cells[y * grid.width + x].labels?.includes('water')) gated.push([x, y]);
            }
        }
        expect(gated.length).toBeGreaterThan(0);
        for (const [x, y] of gated) {
            expect(at(x, y)).toBe(MAZE_TILE_FLOOR);
            const o = payload.obstacles.find((p) => p.x === x && p.y === y);
            expect(lib[o.id].clear_rule).toEqual({ rule: 'Has', args: { item_name: 'Progressive Swim' } });
        }
    });

    it('the rocks are strike obstacles and the lock is held by the button\'s token', () => {
        const idAt = (x, y) => payload.obstacles.find((p) => p.x === x && p.y === y)?.id;
        // ⛓ tile-fire-breaks-rocks: each rock also breaks to Fire, from its OWN flame stances only (`struck_from.fire`; the
        // swing still strikes through the cell), so each is its own entry at its own cell.
        for (const [x, y] of [[6, 5], [6, 1]]) {
            const rock = payload.obstacleLib[idAt(x, y)];
            expect(rock).toMatchObject({ id: `rock_${x}_${y}`, clear_set: [], struck_by: ['sword', 'spear', 'fire'], at: `${x},${y}` });
            expect(Object.keys(rock.struck_from)).toEqual(['fire']);
            expect(rock.struck_from.fire.length > 0).toBe(true);
        }
        expect(idAt(6, 1)).not.toBe(idAt(6, 5));
        expect(payload.obstacleLib[idAt(8, 3)].clear_set).toEqual([['sw_0']]);
        expect(payload.buttonLib).toEqual({ button_0: { kind: 'button', holds: 'sw_0' } });
        expect(payload.action_lib.sword).toEqual({
            item: 'Progressive Sword', primitive: 'strike', condition: 'strikes', key: 'z', footprint: weaponFootprint('sword'),
        });
        expect(payload.action_lib.spear.key).toBe('x');
    });

    it('ownership = the partition on every floor cell, "no news" elsewhere', () => {
        const part = PARTITION.regions.level_15;
        // ⛓ rules-ap-chest-solid: a LOCATION on a cell the partition leaves unowned (the AP chest's one-sided crossing at
        // (9,6)) is owned by the sub-region its location is bound to (`projectLevelWorld`'s `boundAt`), as a rope's cells are.
        const boundLetter = (x, y) => {
            const item = payload.items.find((i) => i.x === x && i.y === y);
            const loc = item && L15.locations.find((l) => l.name === item.locationName);
            const i = loc ? payload.shared_world.regions.indexOf(`level_15__${loc.sub_region}`) : -1;
            return i === -1 ? '.' : SHARED_WORLD_ALPHABET[i];
        };
        const bound = [];
        for (let y = 0; y < payload.height; y += 1) {
            for (let x = 0; x < payload.width; x += 1) {
                const floor = at(x, y) === MAZE_TILE_FLOOR;
                const want = !floor ? '.' : part.rows[y][x] !== '.' ? part.rows[y][x] : boundLetter(x, y);
                if (floor && part.rows[y][x] === '.' && want !== '.') bound.push(`${x},${y}`);
                expect(payload.shared_world.rows[y][x], `(${x},${y})`).toBe(want);
            }
        }
        expect(bound).toEqual(['9,6']);
        // ⛓ tile-door-sink: r1c9's entrance moved off its sunk door (9,1) onto the game landing below it (9,2)
        expect(payload.shared_world.entrances).toEqual({
            level_15__r1c5: { x: 3, y: 4 }, level_15__r1c9: { x: 9, y: 2 }, level_15__r6c8: { x: 8, y: 6 },
        });
    });

    it('refuses by name: no partition, a stale partition, a rock nothing strikes', () => {
        const ctx = ctxFor(deps);
        const rows = seedlingLevelEntities(LEVEL15, deps.resolveCondition);
        expect(() => projectLevelWorld(L15, grid, { ...ctx, partitionFor: () => null }, rows))
            .toThrow(/no persisted partition/);
        expect(() => projectLevelWorld(L15, grid, {
            ...ctx, partitionFor: () => ({ ...PARTITION.regions.level_15, sub_regions: ['r1c5', 'r1c9', 'r3c1', 'r6c8'] }),
        }, rows)).toThrow(/partition holds \[r1c5, r1c9, r3c1, r6c8\].*stale/);
        expect(() => projectLevelWorld(L15, grid, ctx, [{ kind: 'rock', tiles: [[6, 5]], strike: [], label: 'r' }]))
            .toThrow(/names no item that strikes it/);
    });
});

/**
 * ⚖ "Atlas's own grid" (user, 2026-10-21; session tile-primitives-levels-gap3). The playthrough atlas was
 * analysed on its generator's OVERLAY grid over the DELIVERED rooms; the projection recomputes on exactly
 * that, so its stale check is a real one (measured at the slice: 45 regions refused on the raw transcription).
 */
describe('the atlas\'s own grid — every playthrough region, compiled alone', () => {
    const ownGrid = {
        gridForLevel: (level) => playthroughGridFor(level),
        conditionKey: playthroughAnalyzerOptions.conditionKey,
        resolveCondition: playthroughAnalyzerOptions.resolveCondition,
    };
    const deps = seedlingMazeProjectionDeps({
        mapDoc: PLAYTHROUGH_MAP, gameConfig: CONFIG, levelWorlds: { partition: PARTITION }, rockFire: ROCK_FIRE, lavaPulls: LAVA_PULLS, analysis: ownGrid,
    });
    const compileAlone = (id) => compileRegionAtlas(restrictAtlas(ATLAS, [id]), {
        mapDoc: MAP, embedSphereLog: true, sidecarFlavor: 'maze', mazeProjection: deps,
    });

    // ⛓ The ghost rocks (L3, L101) once refused by name — a strike was one item. Since session
    // tile-primitives-sphere-order-1 (⚖ 2026-10-25 "action_lib `rule`") they bind the fusion's And.
    it('every region projects — the ghost rocks bind a rule strike (And of the fusion\'s items)', () => {
        const refused = {};
        const ghost = {};
        for (const r of ATLAS.regions) {
            try {
                const sc = compileAlone(r.region_id).rules.preset_sidecars['1'];
                for (const s of Object.values(sc)) {
                    const lib = s.playable_payload?.action_lib;
                    if (lib?.ghostsword) ghost[r.region_id] = lib.ghostsword.rule.children.map((c) => c.args.item_name);
                }
            } catch (e) { refused[r.region_id] = e.message; }
        }
        expect(refused).toEqual({});
        // ⛓ RULES l63-pole-crossings: and every pole a Ghost Sword swing reaches (`POLE_GHOST_ARM`) binds the same And.
        const FUSION = ['Ghost Sword Fusion', 'Ghost Spear', 'Progressive Sword'];
        expect(ghost).toEqual(Object.fromEntries(Object.keys(ghost).map((k) => [k, FUSION])));
        expect(Object.keys(ghost).sort()).toEqual(['level_101', 'level_3', 'level_62', 'level_63', 'level_65']);
    }, 120_000);

    // ⛓ RULES l55-waterfall: L50 and L52 are FLOORED by their entry gate now (Swim, charged at every door), so the
    // all-water level this row reads is L57 — its bindings stand on mixed gates (the tentacle beast), so no floor.
    it('an ALL-WATER level the entry gate does not floor (L57) is one level world, its water Swim', () => {
        const { rules } = compileAlone('level_57');
        const sc = rules.preset_sidecars['1'].level_57;
        expect(sc.shared_world).toBe('level_57');
        const p = sc.playable_payload;
        expect(p.shared_world.regions).toEqual(['level_57']);
        const floor = p.tiles.filter((t) => t === MAZE_TILE_FLOOR).length;
        expect(floor).toBeGreaterThan(0);
        const rules_ = new Set(p.obstacles.map((o) => JSON.stringify(p.obstacleLib[o.id].clear_rule ?? p.obstacleLib[o.id].clear_set)));
        expect([...rules_].some((r) => r.includes('Progressive Swim'))).toBe(true);
    });

    it('an all-water level FLOORED by its entry gate projects as plain regions: L50 one, L52 its three pools', () => {
        const fifty = compileAlone('level_50').rules.preset_sidecars['1'].level_50;
        expect(fifty.shared_world).toBeUndefined();
        expect(fifty.playable_payload.obstacles).toEqual([]);
        const pools = compileAlone('level_52').rules.preset_sidecars['1'];
        expect(Object.keys(pools).sort()).toEqual(['level_52__r0c7', 'level_52__r2c2', 'level_52__r5c10']);
        // The top pool climbs nothing; the middle and bottom pools climb a waterfall: the Feather.
        const climbs = (id) => [...new Set(pools[id].playable_payload.obstacles
            .map((o) => JSON.stringify(pools[id].playable_payload.obstacleLib[o.id].clear_rule)))];
        expect(climbs('level_52__r0c7')).toEqual([]);
        for (const id of ['level_52__r2c2', 'level_52__r5c10']) {
            expect(climbs(id)).toEqual([JSON.stringify({ rule: 'Has', args: { item_name: 'Progressive Swim', count: 2 } })]);
        }
    });

    it('a level world emits no ARRIVAL-ONLY exit: a landing spot is not a trigger (it would end a walk)', () => {
        const { rules, report } = compileRegionAtlas(restrictAtlas(ATLAS, ['level_15', 'level_16']), {
            mapDoc: MAP, embedSphereLog: true, sidecarFlavor: 'maze', mazeProjection: deps,
        });
        const p = rules.preset_sidecars['1'].level_15__r1c5.playable_payload;
        expect(p.exits.map((e) => e.atlas_exit_id)).toEqual(['out_stairsdown_144_16']);
        expect(p.exits.every((e) => e.exit_id && e.targetRegion)).toBe(true);
        expect(JSON.stringify(report)).toMatch(/arrival_only_not_emitted/);
    });

    /**
     * …nor does a PER-SUB-REGION world (session tile-primitives-grow-levels). L10 is no level world, and its
     * arrival from L9 (`in_L9_16_0`, (3,5)) sits in the only corridor to the Sword chest and the stairs back
     * to L9: emitted as an exit tile it was a dead end, and with L9 wired the engine's walk never passed it —
     * measured on the whole playthrough, 5 such seals (L1, L6, L9, L10, L11), here the Sword location too.
     */
    it('a per-sub-region world emits no ARRIVAL-ONLY exit either: L10\'s landing from L9 sealed the Sword', () => {
        const { rules, report } = compileRegionAtlas(restrictAtlas(ATLAS, ['level_9', 'level_10', 'level_11']), {
            mapDoc: MAP, embedSphereLog: true, sidecarFlavor: 'maze', mazeProjection: deps,
        });
        const p = rules.preset_sidecars['1'].level_10.playable_payload;
        expect(p.shared_world).toBeUndefined();
        expect(p.exits.every((e) => e.exit_id && e.targetRegion)).toBe(true);
        expect(report.maze_notes.filter((n) => n.region_id === 'level_10' && n.kind === 'arrival_only_not_emitted')
            .map((n) => n.tile)).toEqual([[3, 5], [3, 2]]);
        const world = deserializeMazeWorld(p);
        const reach = nativeReachUnder(world, regionItems(world));
        const sword = p.items.find((i) => i.locationName === 'Level 010 - Sword');
        const back = p.exits.find((e) => e.targetRegion === 'level_9');
        expect(reach.cells.has(`${sword.x},${sword.y}`)).toBe(true);
        expect(reach.cells.has(`${back.x},${back.y}`)).toBe(true);
    });

    /**
     * ⚖ "Own opened exit cells" (session tile-primitives-grow-levels). L16's seven pits to L17 stand on sink
     * cells the atlas's partition does not own; opened as exits they had NO owner, so no AP region held the
     * crossing (the certifier priced 1 of 8). Each now belongs to the sub-region the atlas binds it to.
     */
    it('a level-world exit on a cell the partition does not own belongs to its bound sub-region (L16\'s pits)', () => {
        const { rules } = compileRegionAtlas(restrictAtlas(ATLAS, ['level_16', 'level_17']), {
            mapDoc: MAP, embedSphereLog: true, sidecarFlavor: 'maze', mazeProjection: deps,
        });
        const p = rules.preset_sidecars['1'].level_16__r1c1.playable_payload;
        const pits = p.exits.filter((e) => e.atlas_exit_id.startsWith('out_pit_'));
        expect(pits).toHaveLength(7);
        // ⛓ rules-rope-events: the L16 rope lane splits the level, and the atlas binds the pits to r1c9 (past the lane).
        const r1c9 = SHARED_WORLD_ALPHABET[p.shared_world.regions.indexOf('level_16__r1c9')];
        for (const e of pits) expect(p.shared_world.rows[e.y][e.x], `pit ${e.atlas_exit_id}`).toBe(r1c9);
    });

    it('CONTROL: the raw transcription is refused for L12 (the overlay moves its chest, the Pixelmask its buildings)', () => {
        const raw = seedlingMazeProjectionDeps({ mapDoc: MAP, gameConfig: CONFIG, levelWorlds: { partition: PARTITION }, rockFire: ROCK_FIRE, lavaPulls: LAVA_PULLS });
        const l12 = ATLAS.regions.find((r) => r.region_id === 'level_12');
        // ⛓ tile-primitives-pixelmask-l86: refused one check EARLIER than the partition's tile count (r42c29 226 vs 227):
        //   without the building footprints the raw grid's sub-regions are not the atlas's at all.
        expect(() => projectRegionToMaze(l12, raw.gridFor(l12), ctxFor(raw)))
            .toThrow(/declares sub_regions \[r0c19, r0c37, r13c6, r40c4, r42c28, r43c21\] but its tile map computes/);
        expect(() => projectRegionToMaze(l12, deps.gridFor(l12), ctxFor(deps))).not.toThrow();
    });
});

/**
 * ⛓⛓ ARROW TRAPS + ROPES (session tile-primitives-arrow-rope, ⚖ 2026-10-22 "New `traps` primitive", "Strike the
 * facing rope"). The rows come from the game's own tables and lane function; the projected lane must be the
 * atlas's — every cell the atlas charged with the rope's event, plus only the door tiles the analyzer leaves open.
 */
describe('arrow traps and ropes — the game\'s rows, the atlas\'s lane', () => {
    const ROPE = 'L16 flag 0: rope@32,16 cleared';
    const levelOf = (n) => PLAYTHROUGH_MAP.levels.find((l) => l.level === n);
    const rowsOf = (n) => seedlingLevelEntities(levelOf(n), playthroughAnalyzerOptions.resolveCondition,
        { grid: playthroughGridFor(levelOf(n)) });

    it('L16: the minted rope (sword | spear | fire, its event) and three shoot=1 traps silenced by it', () => {
        const rows = rowsOf(16);
        const rope = rows.find((r) => r.kind === 'rope');
        expect(rope).toMatchObject({ tiles: [[2, 1]], group: '0', event: ROPE, label: 'rope@32,16' });
        expect(rope.strike.map((s) => s.item)).toEqual(['Progressive Sword', 'Ghost Spear', 'Fire']);
        const traps = rows.filter((r) => r.kind === 'trap');
        expect(traps.map((t) => [t.label, t.fires, t.group])).toEqual([
            ['arrowtrap@96,32', 'unless_active', '0'], ['arrowtrap@112,32', 'unless_active', '0'], ['arrowtrap@128,32', 'unless_active', '0'],
        ]);
        for (const t of traps) expect(t.charges).toEqual([{ event: ROPE }]);
    });

    it('the CLASS beyond the preset: shoot=0 traps arm while pressed (L4), L67\'s shoot=1 trap has no rope, L39\'s refused rope is no row', () => {
        expect(rowsOf(4).filter((r) => r.kind === 'trap').map((t) => [t.fires, t.charges])).toEqual([['while_active', []], ['while_active', []]]);
        expect(rowsOf(67).filter((r) => r.kind === 'trap').map((t) => [t.fires, t.charges])).toEqual([['unless_active', []]]);
        expect(rowsOf(39).some((r) => r.kind === 'rope')).toBe(false);
    });

    it('the projected L16 lane = the cells the atlas charged with the rope\'s event (no door stands in it)', () => {
        const p = buildPlaythroughMaze({ levels: ['level_15', 'level_16', 'level_17'] }).text;
        const payload = JSON.parse(p).preset_sidecars['1'].level_16__r1c1.playable_payload;
        const lane = new Set(payload.traps.flatMap((t) => t.lane.map((c) => `${c.x},${c.y}`)));
        const grid = playthroughGridFor(levelOf(16));
        const charged = new Set();
        grid.cells.forEach((c, i) => {
            if ((c.conditions ?? []).some((k) => k?.event === ROPE)) charged.add(`${i % grid.width},${Math.floor(i / grid.width)}`);
        });
        expect(charged.size).toBeGreaterThan(0);
        for (const k of charged) expect(lane.has(k), k).toBe(true);
        const doors = new Set(ATLAS.regions.find((r) => r.region_id === 'level_16').exits.map((e) => `${e.entrance_tile[0]},${e.entrance_tile[1]}`));
        const extra = [...lane].filter((k) => !charged.has(k));
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): no door stands in the lane any more (the stairs did), so the
        //   lane is exactly the charged cells; a door the lane reached again would show here.
        expect(extra.filter((k) => !doors.has(k)), 'in the lane but neither charged nor a door').toEqual([]);
        expect(extra).toEqual([]);
        // The trap MODELS the charge: no obstacle of the world names the rope's event; the rope is struck.
        for (const o of payload.obstacles) expect(JSON.stringify(payload.obstacleLib[o.id].clear_rule ?? null)).not.toContain(ROPE);
        expect(payload.obstacleLib.rope_2_1).toMatchObject({ kind: 'rope', struck_by: ['sword', 'spear', 'fire'], activates: 'sw_0', event: ROPE });
        expect(payload.action_lib.fire).toMatchObject({ item: 'Fire', primitive: 'strike', key: 'c' });
        // …and the rope's cell is r1c1's, the one sub-region it borders (the rules' PLACE rule).
        expect(payload.shared_world.rows[1][2]).toBe(SHARED_WORLD_ALPHABET[payload.shared_world.regions.indexOf('level_16__r1c1')]);
    }, 120_000);
});

describe('the committed seedling_playthrough_maze preset', () => {
    it('is byte-identical to its compile (make-seedling-playthrough-maze.mjs --check)', () => {
        expect(LEVELS).toContain('level_15');
        expect(readFileSync(OUT_FILE, 'utf8')).toBe(buildPlaythroughMaze().text);
    }, 60_000);

    // ⛓ THE GOAL (session tile-primitives-completion, ⚖ the user 2026-11-02: "Derived Seed goal"): the maze preset's goal is
    // the RULES preset's own, derived off the atlas row that places it, never typed here.
    it('has the rules preset\'s goal (item_check The Seed), and its sphere log ends on collecting it', () => {
        const maze = JSON.parse(readFileSync(OUT_FILE, 'utf8'));
        const rules = JSON.parse(readFileSync(OUT_FILE.replace('seedling_playthrough_maze', 'seedling_playthrough'), 'utf8'));
        const goal = rules.game_info['1'].completion_condition;
        expect(goal.type).toBe('item_check');
        expect(maze.game_info['1'].completion_condition).toEqual(goal);
        const last = maze.sphere_log.at(-1).player_data['1'].new_inventory_details.base_items;
        expect(Object.keys(last)).toContain(goal.item);
    });

    it('a restriction that leaves the ending out keeps the constant goal (no unplaceable goal item)', () => {
        expect(completionItemFor(restrictAtlas(ATLAS, LEVELS, { start: 'level_14' }))).toBe('The Seed');
        const partial = restrictAtlas(ATLAS, ['level_15', 'level_16', 'level_17'], { start: 'level_15' });
        expect(completionItemFor(partial)).toBeUndefined();
    });
});

/**
 * From `mazeRoom/tileSpike/certifyInternalOnly.test.js` (its L67 and L19 rows stayed there). These need the producer's own
 * build and a compile of these three levels alone, and this file pays the first compile's whole-atlas analysis anyway. L89's
 * Feather is entered only from ABOVE (`r5Swim.FEATHER_BLOCKER`). The rules once left it at Swim from below, listed in the
 * producer's `permissiveBindings`, so its STRICTER row was accepted by that name (⚖ 2026-10-26). Since RULES l89-feather the
 * producer binds it to its cheapest way (level_89__r1c10, Swim, `cheapestLocationBinding`), and since feather-ledge1 to a
 * place of its own (level_89__r6c10, free, one Swim down from r1c10): the row AGREES, no location is
 * permissive, and the old binding (r9c6, True_) is the mutant that brings the row back. The `permissive` mechanism itself
 * stays pinned on a synthetic list: STRICTER accepted by name, LOOSER never.
 */
describe('the rules producer\'s permissive bound', () => {
    let text = null;
    /** A fresh copy of the compiled rules per call (the mutants edit theirs); one compile. */
    const compile = (levels) => JSON.parse(text ??= buildPlaythroughMaze({ levels }).text);
    const certify = (rules, opts = {}) => certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, ...opts });
    const L89 = ['level_0', 'level_87', 'level_89'];
    const FEATHER = 'Level 089 - Feather';
    const KEY_89 = `level_89/${FEATHER}`;
    /** A STRICTER world: the bottom room r11c12 → r1c10 lowered to one Swim (the world still climbs the fall on the Feather). */
    const stricter = () => {
        const rules = compile(L89);
        rules.regions['1'].level_89__r11c12.exits.find((e) => e.connected_region === 'level_89__r1c10').access_rule = SWIM;
        return rules;
    };
    const SWIM = { rule: 'Has', args: { item_name: 'Progressive Swim' } };

    it('L89\'s Feather (free on its own ledge, r6c10) AGREES: no problem, nothing accepted, no permissive location', () => {
        // ⛓ tile-door-sink: EMPTY. Its one entry, `level_66/out_teleporter_72_64` (an exit), left: the door (4,4) is a door sink
        // now, entered from r5c4 at its own cell's condition, so its approach is known to cost exactly that cell (the same
        // Yellow Key rule); before, the analyzer found no priced way onto the manual cell and the rest stayed "uncharged".
        expect(playthroughPermissiveLocations()).toEqual([]);
        const out = certify(compile(L89));
        expect(out.problems).toEqual([]);
        expect(out.accepted.filter((a) => a.label.startsWith('level_89'))).toEqual([]);
    });

    // ⛓ rules-checker-fixes F2: the foothold anchors on the cells a member is PRICED from (its game landings), not its
    // `shared_world` entrance: with L91 wired, r1c10's entrance (13,0) is the L91 exit tile itself, which a walk-in pays that exit's
    // Swim×2 to step onto (the game lands L91's crossing on (13,1)). MUTANT (anchor on the entrance alone): the r1c15 walk-in with
    // one Swim reads as not in r1c10.
    it('the foothold rule anchors L89 r1c10 on its L91 landing, not on the exit tile its entrance sits on', () => {
        const rules = JSON.parse(buildPlaythroughMaze({ levels: [...L89, 'level_90', 'level_91'] }).text);
        const regions = Object.keys(rules.preset_sidecars['1']).filter((n) => n.startsWith('level_89'));
        expect(certify(rules, { regions }).problems).toEqual([]);
        expect(certify(rules, { regions, footholdRule: 'entrance' }).problems)
            .toEqual(['level_89__r1c15 → level_89__r1c10 holding [Progressive Swim]: derived false, atlas true']);
    }, 300_000);

    // ⛓ FENCED (slice rules-checker-fixes, F1; ⚖ the maintainer 2026-12-20): an entry excuses only the derived rule it STATES.
    it('a STRICTER Feather row is a problem, accepted only by an entry that states the measured derived rule', () => {
        const row = `level_89__r6c10 @ ${FEATHER} (from level_89__r11c12)`;
        const exits = [
            'level_89__r11c12 → level_89__r1c10 holding [Progressive Swim]: derived false, atlas true',
            'level_89__r11c12 → level_89__r1c15 holding [Progressive Swim]: derived false, atlas true',
            'level_89__r11c12 → level_89__r6c10 holding [Progressive Swim]: derived false, atlas true',
        ];
        const bare = certify(stricter(), { rows: true });
        expect(bare.problems).toEqual([...exits, `${row} holding [Progressive Swim]: derived false, atlas true`]);
        const measured = bare.rows.find((r) => r.label === row).derived;
        const base = `the rules producer leaves ${KEY_89} uncharged (permissiveBindings)`;
        // A bare NAME (the producer's form) states no difference: it excuses nothing, and the problem says so.
        const named = certify(stricter(), { permissive: [KEY_89] });
        expect(named.problems).toEqual([...exits,
            `${row} holding [Progressive Swim]: derived false, atlas true — ${base}, but its entry states no expected derived rule, so it excuses nothing`]);
        expect(named.accepted).toEqual([]);
        // The entry that states the measured rule: the list names LOCATIONS only, the lowered exits stay problems.
        const out = certify(stricter(), { permissive: [{ location: KEY_89, derived: measured, why: 'pin' }] });
        expect(out.problems).toEqual(exits);
        const why = `${base}; derived ${JSON.stringify(measured)} as stated (pin)`;
        expect(out.accepted).toContainEqual({ label: row, source: 'level_89__r11c12', by: why });
        expect(out.lines).toContain(`accepted: ${row} — ${why}`);
        // MUTANT: an entry stating ANOTHER derived rule (the cause moved) excuses nothing; the problem names both rules.
        const other = { rule: 'Has', args: { item_name: 'Fire' } };
        const fenced = certify(stricter(), { permissive: [{ location: KEY_89, derived: other }] });
        expect(fenced.problems).toEqual([...exits,
            `${row} holding [Progressive Swim]: derived false, atlas true — ${base}, but its entry states derived ${JSON.stringify(other)}, measured ${JSON.stringify(measured)}`]);
    });

    it('a LOOSER row on a permissive location is still a problem', () => {
        const rules = compile(L89);
        rules.regions['1'].level_89__r6c10.locations.find((l) => l.name === FEATHER).access_rule = { rule: 'Has', args: { item_name: 'Fire' } };
        const out = certify(rules, { permissive: [KEY_89] });
        expect(out.problems.some((p) => p.startsWith(`level_89__r6c10 @ ${FEATHER}`) && p.includes('derived true, atlas false'))).toBe(true);
    });
});
