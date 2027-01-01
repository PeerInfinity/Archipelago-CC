/**
 * ⛓ tile-arrival-fix (⚖ the maintainer 2026-12-09 "Game's tile, 1 exception"): maze PLAY lands every cross-level crossing of
 * `seedling_playthrough_maze` on the GAME's tile (the source exit's `arrivalTile` = the certifier's `atlasLandings`).
 * The named `ARRIVAL_TILE_EXCEPTIONS` (which would keep landing on the exit back) is EMPTY since tile-door-sink (⚖ the maintainer
 * 2026-12-10): the one crossing it held, L73 → L72 r0c11, lands at G (11,1) now that the door it used to land on is an
 * exit sink and the rows out of r0c11 are priced from (11,1). `sharedWorldResetCell` is where Reset Player puts the player
 * when they came into the level by no door, and in loop mode; else it goes back to the door they came in by (⚖ the maintainer
 * 2026-12-20, `mazeRoomUI.resetEntrance.test.js`).
 *
 * Play is driven as the app drives it: `buildWarehouse` (the maze's own deserializer) → `arrivedFromFor` (procgenPlayer's
 * `user:regionMove`) → `mazeSpawn` (the panel's `_adoptLoadedRegion`). Nothing here re-implements a landing.
 *
 * The heavy pins (the whole-game certifier at play's landings; the exception set recomputed) are in
 * `tileSpike/tileArrival.train.test.js`; the certifier at the regions where play ≠ the game is in
 * `tileSpike/tileArrivalCertify.test.js`.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { ARRIVAL_TILE_EXCEPTIONS, arrivalTileException, sharedWorldResetCell } from './mazeArrival.js';
import { createState, getExitAt, getObstacle, isFloor, sharedWorldCrossing, sharedWorldOwnerAt, step } from './mazeRoomEngine.js';
import { ATLAS, CROSSINGS, G, REPO, RULES, SIDECARS, WAREHOUSE, landOf } from './tileArrival.fixture.js';

const same = (a, b) => a?.x === b?.x && a?.y === b?.y;
/**
 * The AP region a landing puts the player in: the cell's owner; on a "no news" cell ('.': a landing obstacle, the
 * partition's seam) the panel keeps the arrival region, so the pin asks the NEAREST owned floor cells (4-neighbour
 * walk through '.') — they must all be one region's. `null` when they disagree or none is reached.
 */
const owner = (c, at) => {
    const w = WAREHOUSE.get(c.target).world;
    if (!w.sharedWorld) return c.target;
    const own = sharedWorldOwnerAt(w, at.x, at.y);
    if (own !== null) return own;
    let frontier = [at];
    const seen = new Set([`${at.x},${at.y}`]);
    while (frontier.length > 0) {
        const found = new Set();
        const next = [];
        for (const p of frontier) {
            for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
                const q = { x: p.x + dx, y: p.y + dy };
                const k = `${q.x},${q.y}`;
                if (seen.has(k) || !isFloor(w, q.x, q.y)) continue;
                seen.add(k);
                const o = sharedWorldOwnerAt(w, q.x, q.y);
                if (o !== null) found.add(o); else next.push(q);
            }
        }
        if (found.size > 0) return found.size === 1 ? [...found][0] : null;
        frontier = next;
    }
    return null;
};

describe('tile-arrival-fix — play lands on the game\'s tile', () => {
    it('the warehouse and the crossings are the committed preset\'s (not vacuous)', () => {
        expect(WAREHOUSE.size()).toBe(Object.keys(SIDECARS).length);
        expect(WAREHOUSE.refused.size).toBe(0);
        expect(G.size).toBeGreaterThanOrEqual(300);
        // every game landing is a crossing the app can make
        const names = new Set(CROSSINGS.map((c) => c.exitName));
        expect([...G.keys()].filter((k) => !names.has(k))).toEqual([]);
    });

    it('(a) every crossing the atlas lands lands on the game\'s tile G (the named exception list is EMPTY)', () => {
        const off = [];
        let onG = 0;
        for (const c of CROSSINGS) {
            const g = G.get(c.exitName);
            if (!g) continue;
            const at = landOf(c);
            if (arrivalTileException(c.exitName, c.target)) continue;
            if (same(at, g)) onG += 1; else off.push(`${c.exitName}: (${at.x},${at.y}) ≠ G (${g.x},${g.y})`);
        }
        expect(off).toEqual([]);
        expect(onG).toBe(G.size - ARRIVAL_TILE_EXCEPTIONS.length);
    });

    it('(g) L73 → L72 r0c11 lands on G (11,1), like every other crossing — not on its door (11,0)', () => {
        expect(ARRIVAL_TILE_EXCEPTIONS).toEqual([]);
        const c = CROSSINGS.find((k) => k.exitName === 'level_73__r8c2 -> level_72__r0c11');
        expect(c).toBeTruthy();
        expect(G.get(c.exitName)).toEqual({ x: 11, y: 1 });
        expect(landOf(c)).toEqual({ x: 11, y: 1 });
        const w = WAREHOUSE.get(c.target).world;
        expect(getExitAt(w, 11, 0)?.targetRegion).toBe('level_73__r8c2');
        expect(arrivalTileException('level_73__r8c2 -> level_72__r0c11', 'level_72__r0c11')).toBe(false);
    });

    it('(d) region pin: every transition\'s play landing is owned by the arrival region, on the maze\'s floor', () => {
        const bad = [];
        let seam = 0;
        for (const c of CROSSINGS) {
            const at = landOf(c);
            const w = WAREHOUSE.get(c.target).world;
            // On an unowned seam cell the nearest owned cells may be two regions': there the landing must be the
            // landing OBSTACLE the game puts the crossing on (L0's west rock, L71's shield lock, L112's rock lock), and the
            // panel's region is the arrival's until a step onto an owned cell crosses.
            const o = owner(c, at);
            if (o === null && w.sharedWorld && sharedWorldOwnerAt(w, at.x, at.y) === null && getObstacle(w, at.x, at.y)) seam += 1;
            else if (o !== c.target) bad.push(`${c.exitName}: (${at.x},${at.y}) owned by ${o}`);
            else if (!isFloor(w, at.x, at.y)) bad.push(`${c.exitName}: (${at.x},${at.y}) is not floor`);
        }
        expect(bad).toEqual([]);
        // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): 5 -> 4, L12's door lands on open floor beside L0's east rock.
        expect(seam).toBe(4);
    });

    it('mutant: play back to the first-exit pick (no tile, no region) misses G and the arrival region', () => {
        const offG = CROSSINGS.filter((c) => G.has(c.exitName) && !same(landOf(c, { mutant: true }), G.get(c.exitName)));
        const wrongRegion = CROSSINGS.filter((c) => owner(c, landOf(c, { mutant: true })) !== c.target);
        expect(offG.length).toBeGreaterThan(300);
        // the measure's (A): 6 crossings landed in another sub-region
        expect(wrongRegion.length).toBeGreaterThanOrEqual(6);
    });

    /**
     * ⛓ The arrivals that land ON an exit tile. The fix's own (the named exception's door) walk off in one move; the
     * one that does not is the GAME's landing and today's alike (`PAD_LANDINGS`): L84 r2c4 lands inside Seedling's 3×3
     * teleporter grid, where every neighbour is another teleporter. It is not moved by this fix (the mutant lands there too).
     * L3 r8c6's pad was a second one, until the L3 level tile (`seedlingSetPatches.js`) gave it a tile to step to.
     */
    it('(f) an arrival ON an exit tile walks off in one move, without re-triggering it (or is a named pad, as today)', () => {
        const PAD_LANDINGS = ['level_83 -> level_84__r2c4'];
        const everyItem = new Set();
        const walk = (r) => { if (r?.rule === 'Has') everyItem.add(r.args.item_name); for (const k of r?.children ?? []) walk(k); };
        for (const r of Object.values(RULES.regions['1'])) for (const e of r.exits ?? []) walk(e.access_rule);
        const walksOff = (w, at) => {
            const s = createState(w);
            s.player_pos = { ...at };
            s.inventory = new Set(everyItem);
            return ['N', 'S', 'E', 'W'].map((d) => step(w, s, d)?.player_pos)
                .some((p) => p && !(p.x === at.x && p.y === at.y) && !getExitAt(w, p.x, p.y));
        };
        const onDoor = [];
        for (const c of CROSSINGS) {
            const at = landOf(c);
            const w = WAREHOUSE.get(c.target).world;
            if (!getExitAt(w, at.x, at.y)) continue;
            const today = landOf(c, { mutant: true });
            onDoor.push({ name: c.exitName, target: c.target, off: walksOff(w, at),
                todayStuck: Boolean(getExitAt(w, today.x, today.y)) && !walksOff(w, today) });
        }
        expect(onDoor.filter((d) => !d.off).map((d) => d.name).sort()).toEqual(PAD_LANDINGS);
        // ⛓ not made worse: today's landing for each is an exit tile with no walk off too
        expect(onDoor.filter((d) => !d.off).map((d) => [d.name, d.todayStuck])).toEqual(PAD_LANDINGS.map((n) => [n, true]));
    });

    it('(e) Reset Player\'s fallback (no door came in by, or loop mode) lands in the CURRENT sub-region, for every non-carrier member', () => {
        const members = [];
        for (const region of WAREHOUSE.keys()) {
            const w = WAREHOUSE.get(region).world;
            if (!w.sharedWorld || SIDECARS[region]?.playable_payload) continue; // a carrier's entrance is its own
            members.push(region);
        }
        const bad = [];
        let wasElsewhere = 0;
        for (const m of members) {
            const w = WAREHOUSE.get(m).world;
            if (sharedWorldOwnerAt(w, w.entrance.x, w.entrance.y) !== m) wasElsewhere += 1; // the carrier's entrance
            // with no arrival, and with every arrival a crossing into it gives
            const arrivals = [null, ...CROSSINGS.filter((c) => c.target === m).map((c) => landOf(c))];
            for (const a of arrivals) {
                const cell = sharedWorldResetCell(w, m, a);
                if (!cell || sharedWorldOwnerAt(w, cell.x, cell.y) !== m) bad.push(`${m} from ${JSON.stringify(a)} → ${JSON.stringify(cell)}`);
            }
        }
        expect(bad).toEqual([]);
        // ⛓ tile-dead-prune (59 dead sub-regions pruned: empty, and they add no path; STRICTER, reach-equal; 8 dead members kept because the maze would project differently without them):
        //   every pruned one was a room-less shared-world member (was 203).
        // ⛓ tile-base-walls (the LavaChain and BombPusher BASES are walls): 144 -> 146 — L40 + r8c10, r8c12 (the pusher plugs the corridor).
        // ⛓ tile-dead-kept-cleanup (⚖ the maintainer 2026-12-16 "Remove all 8", uuid 516f339f): 146 -> 138, every one still lands in its own region.
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): 138 -> 137, L16's r3c7 is gone.
        // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): 137 -> 138, L3's west exit is its own region (r4c0).
        // ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): 138 -> 139, L89's Feather is its own region (r6c10).
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): 139 -> 140, L8 is two parts.
        expect(members.length).toBe(143); // ⛓ rules-l88-drill: 140 -> 143, one part more in L28, L88 and L91
        // ⛓ tile-dead-prune (59 dead sub-regions pruned; 8 dead members kept because the maze would project differently without them): measured 144, every member (was >= 199 of 203); tile-base-walls: 146, every member.
        expect(wasElsewhere).toBeGreaterThanOrEqual(138);
        // a plain world keeps createState's entrance
        const plain = WAREHOUSE.keys().find((r) => !WAREHOUSE.get(r).world.sharedWorld);
        expect(sharedWorldResetCell(WAREHOUSE.get(plain).world, plain, { x: 0, y: 0 })).toBeNull();
    });

    // ⛓ tile-dead-kept-cleanup (⚖ the maintainer 2026-12-16 "Remove all 8", uuid 516f339f): the ground of a pruned dead sub-region is still floor.
    it('(f) on the ground of a pruned sub-region the player keeps the region they came from, and Reset Player\'s fallback goes there', () => {
        const PARTITION = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json'), 'utf8'));
        const levels = PARTITION.atlases[ATLAS.atlas_id].regions;
        let cells = 0;
        for (const [level, entry] of Object.entries(levels)) {
            const region = [...WAREHOUSE.keys()].find((r) => r.split('__')[0] === level);
            const w = WAREHOUSE.get(region).world;
            if (!w.sharedWorld) continue; // a plain world holds one region's ground alone
            for (const { sub_region, tiles } of entry.pruned ?? []) {
                expect(w.sharedWorld.regions).not.toContain(`${level}__${sub_region}`);
                for (const [x, y] of tiles) {
                    if (!isFloor(w, x, y)) continue;
                    cells += 1;
                    expect(sharedWorldOwnerAt(w, x, y), `${level}__${sub_region} (${x},${y})`).toBeNull();
                    for (const from of w.sharedWorld.regions) {
                        expect(sharedWorldCrossing(w, from, x, y)).toBeNull();
                        // an arrival cell on that ground is nobody's, so it is never the Reset cell
                        const cell = sharedWorldResetCell(w, from, { x, y });
                        expect(sharedWorldOwnerAt(w, cell.x, cell.y)).toBe(from);
                    }
                }
            }
        }
        expect(cells).toBeGreaterThan(0);
    });
});

describe('tile-arrival-fix — the `landings` and `fromOnly` options are test-only', () => {
    /** Every non-test `.js` / `.mjs` under frontend/modules and scripts (fixtures count as production here: they are not run alone). */
    const productionFiles = () => {
        const files = [];
        const walkDir = (d) => {
            for (const n of readdirSync(d)) {
                if (n === 'node_modules' || n.startsWith('.')) continue;
                const p = join(d, n);
                const st = statSync(p);
                if (st.isDirectory()) walkDir(p);
                else if (/\.(m?js)$/.test(n) && !/\.(test|slow\.test|train\.test|calib\.test)\.m?js$/.test(n)) files.push(p);
            }
        };
        for (const d of ['frontend/modules', 'scripts']) walkDir(join(REPO, d));
        return files;
    };

    it('no production file passes `landings` to certifyPlaythroughMaze', () => {
        const callers = productionFiles().filter((f) => readFileSync(f, 'latin1').includes('certifyPlaythroughMaze('));
        expect(callers.length).toBeGreaterThan(1); // not vacuous: the probe and the certifier itself
        const passing = callers.filter((f) => {
            const src = readFileSync(f, 'latin1').replace(/export function certifyPlaythroughMaze\(/g, '');
            return [...src.matchAll(/certifyPlaythroughMaze\(([^;]*?)\)\s*[;,)]/gs)].some((m) => /\blandings\s*[:,}]/.test(m[1]));
        }).map((f) => relative(REPO, f));
        expect(passing).toEqual([]);
    });

    it('no production file passes `fromOnly` to deriveLevelWorldLogic (only its definition names it)', () => {
        const files = productionFiles();
        expect(files.some((f) => readFileSync(f, 'latin1').includes('deriveLevelWorldLogic('))).toBe(true); // not vacuous
        const naming = files.filter((f) => /\bfromOnly\b/.test(readFileSync(f, 'latin1'))).map((f) => relative(REPO, f));
        expect(naming).toEqual(['frontend/modules/mazeRoom/tileSpike/deriveLevelWorldLogic.js']);
    });
});
