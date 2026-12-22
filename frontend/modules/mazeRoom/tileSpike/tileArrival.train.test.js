/**
 * ⛓ tile-arrival-fix — the TRAIN pins (⚖ the maintainer 2026-12-09 "Game's tile, 1 exception"; the exception dropped by
 * tile-door-sink, ⚖ the maintainer 2026-12-10).
 *
 * (b) PLAY SOUNDNESS, whole game: the certifier over every region, judged at maze PLAY's landings (`landings`,
 *     test-only), raises exactly the 3 named `EXPLAINED_PROBLEMS` — none of the 14 rows the first-exit pick raised.
 * (c) THE EXCEPTION SET, RECOMPUTED: a crossing that lands on the game's tile G (≠ its sub-region's measuring point M,
 *     `shared_world.entrances`) is COVERED when, at every lattice point, (its inbound AP rule ∧ an in-world pair rule
 *     priced from M) ⇒ that pair rule priced from G — the rules (priced from M) never grant what play at G cannot do.
 *     The crossings NOT covered must be exactly `ARRIVAL_TILE_EXCEPTIONS`, which is EMPTY: a change that grows the set
 *     turns this red. (Until tile-door-sink the set was the tile-arrival-measure's `strict5`, L72 r0c11 → r6c17 / → r9c14
 *     holding Dark Suit, priced from the door tile (11,0); the door is an exit sink now, so they are priced from (11,1).)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import { deriveLevelWorldLogic } from './deriveLevelWorldLogic.js';
import { inventoryOf, latticeAxis, ruleLevels } from './deriveTileLogic.js';
import { ARRIVAL_TILE_EXCEPTIONS } from '../mazeArrival.js';
import { deserializeMazeWorld } from '../mazeRoomEngine.js';
import { ATLAS, G, REPO, RULES, SIDECARS, playLandings } from '../tileArrival.fixture.js';
import { evaluateRuleAgainstInventory } from '../../shared/procgen/library.js';
import { EXPLAINED_PROBLEMS } from '../../../../scripts/procgen/probe-seedling-derived-rules.mjs';
import { playthroughPermissiveLocations } from '../../../../scripts/procgen/make-seedling-playthrough-maze.mjs';
import { OPEN_ROWS } from './deriveLevelWorldLogic.fixture.js';

const HELPERS = JSON.parse(readFileSync(join(REPO, 'frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
const REGIONS = RULES.regions['1'];

describe('tile-arrival-fix — train pins', () => {
    it(`(b) the whole game certified at PLAY's landings raises exactly the ${EXPLAINED_PROBLEMS.length} explained problems`, () => {
        const { problems } = certifyPlaythroughMaze(RULES, HELPERS, {
            native: true, atlas: ATLAS, permissive: playthroughPermissiveLocations(), landings: playLandings(),
        });
        // ⛓ rules-checker-fixes F3: the walk-in rows are the fixture's (reported, not excused), counted apart.
        // ⛓ rules-er-arrival-charges: so are the freed staircase arrivals the certifier does not count (OPEN_TURN_ROUNDS).
        const open = problems.filter((p) => OPEN_ROWS.includes(p));
        expect([...open].sort()).toEqual([...OPEN_ROWS].sort());
        expect(problems.length - open.length).toBe(EXPLAINED_PROBLEMS.length);
        for (const x of EXPLAINED_PROBLEMS) expect(problems.some((p) => p.startsWith(`${x.label} holding`)), x.label).toBe(true);
    }, 3_600_000);

    it('(c) the crossings whose game tile the rules do not cover are exactly ARRIVAL_TILE_EXCEPTIONS (EMPTY)', () => {
        const ruleOf = (minimal, unreachable) => ({
            rule: 'Or',
            children: unreachable ? [] : minimal.map((m) => {
                const n = new Map();
                for (const i of m) n.set(i, (n.get(i) ?? 0) + 1);
                return { rule: 'And', children: [...n].map(([item_name, count]) => ({ rule: 'Has', args: { item_name, count } })) };
            }),
        });
        const itemsOf = (r, o = new Set()) => {
            if (r?.rule === 'Has') o.add(r.args.item_name);
            for (const c of r?.children ?? []) itemsOf(c, o);
            return o;
        };
        function* points(ax, i = 0, acc = []) {
            if (i === ax.length) { yield acc.slice(); return; }
            for (const n of [0, ...ax[i].levels]) {
                for (let c = 0; c < n; c += 1) acc.push(ax[i].item);
                yield* points(ax, i + 1, acc);
                acc.length -= n;
            }
        }
        const holds = (r, p) => evaluateRuleAgainstInventory(r, inventoryOf(p));
        const notCovered = new Set();
        let landingsChecked = 0;
        for (const sc of Object.values(SIDECARS)) {
            const payload = sc.playable_payload;
            if (!payload?.shared_world) continue;
            const w = deserializeMazeWorld(payload);
            const sw = w.sharedWorld;
            const members = new Set(sw.regions);
            for (const X of sw.regions) {
                const M = sw.entrances[X];
                // the crossings into X from outside its world, grouped by the game tile they land on
                const byCell = new Map();
                for (const [from, r] of Object.entries(REGIONS)) {
                    if (members.has(from)) continue;
                    for (const e of r.exits ?? []) {
                        const g = e.connected_region === X ? G.get(e.name) : null;
                        if (!g || (g.x === M.x && g.y === M.y)) continue;
                        const k = `${g.x},${g.y}`;
                        if (!byCell.has(k)) byCell.set(k, { g, inbound: [] });
                        byCell.get(k).inbound.push(e);
                    }
                }
                if (byCell.size === 0) continue;
                const atM = deriveLevelWorldLogic(w, HELPERS, { native: true, fromOnly: X }).pairs;
                for (const { g, inbound } of byCell.values()) {
                    landingsChecked += 1;
                    const wG = { ...w, sharedWorld: { ...sw, entrances: { ...sw.entrances, [X]: { x: g.x, y: g.y } } } };
                    const atG = deriveLevelWorldLogic(wG, HELPERS, { native: true, fromOnly: X }).pairs;
                    for (const pm of atM) {
                        const pg = atG.find((q) => q.to === pm.to);
                        const rM = ruleOf(pm.minimal, pm.unreachable);
                        const rG = ruleOf(pg.minimal, pg.unreachable);
                        for (const e of inbound) {
                            const inR = e.access_rule ?? { rule: 'True_' };
                            const all = [inR, rG, rM];
                            const ax = latticeAxis([...new Set(all.flatMap((r) => [...itemsOf(r)]))],
                                all.reduce((m, r) => ruleLevels(r, m), new Map()));
                            for (const p of points(ax)) {
                                if (holds(inR, p) && holds(rM, p) && !holds(rG, p)) { notCovered.add(`${e.name}|${X}`); break; }
                            }
                        }
                    }
                }
            }
        }
        // not vacuous. The measure was 148 landings ≠ M; since tile-door-sink 87: door sinks moved 44 entrances onto the
        // game landing beside them, and a landing equal to M is not a crossing this test needs to check.
        expect(landingsChecked).toBeGreaterThan(60);
        expect([...notCovered].sort()).toEqual(ARRIVAL_TILE_EXCEPTIONS.map((x) => `${x.sourceExit}|${x.target}`).sort());
    }, 3_600_000);
});
