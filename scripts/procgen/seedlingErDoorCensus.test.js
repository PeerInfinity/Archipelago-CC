/**
 * ⛓ ER E1 — the ER door census, pinned to the COMMITTED playthrough atlas, AP_1 rules and the producer's
 * source. A restamped atlas, a new link reader in the producer or a moved gate moves these rows: re-measure
 * with `node scripts/procgen/census-seedling-er-doorways.mjs` and re-pin by name.
 */
import { describe, it, expect, beforeAll } from 'vitest';

import { loadCensusInputs } from './census-seedling-er-doorways.mjs';
import { censusErDoorways, classifyExit, doorwaysOf, pairDoorways, stairsProof } from './seedlingErDoorCensus.js';

describe('seedlingErDoorCensus — the rules themselves (synthetic)', () => {
    const level = (entities) => ({ level: 1, entities });
    const bounds = { w: 10, h: 10 };
    const conn = (to) => ({ from: ['level_1', 'x'], to: [`level_${to}`, 'in_L1_0_0'] });

    it('R-LINK classifies a link by its entity, and an edge teleporter by the outer tile ring', () => {
        const stairs = { exit_id: 'out_stairsdown_32_32', exit_tiles: [[2, 2]] };
        expect(classifyExit({ level: 1, exit: stairs, conn: conn(2), bounds, triggerKeys: {},
            mapLevel: level([{ type: 'stairsdown', x: 32, y: 32, attrs: { to: '2' } }]) })).toEqual({ cls: 'stairsdown', rule: 'R-LINK' });
        const edge = { exit_id: 'out_teleporter_0_32', exit_tiles: [[0, 2]] };
        expect(classifyExit({ level: 1, exit: edge, conn: conn(2), bounds, triggerKeys: {},
            mapLevel: level([{ type: 'teleporter', x: 0, y: 32, attrs: { to: '2' } }]) }).cls).toBe('teleporter/edge');
    });

    it('a link whose @to disagrees with its connection, or an exit with no entity, is UNCLASSIFIED (Q5)', () => {
        const stairs = { exit_id: 'out_stairsdown_32_32', exit_tiles: [[2, 2]] };
        expect(classifyExit({ level: 1, exit: stairs, conn: conn(3), bounds, triggerKeys: {},
            mapLevel: level([{ type: 'stairsdown', x: 32, y: 32, attrs: { to: '2' } }]) }).cls).toBeNull();
        expect(classifyExit({ level: 1, exit: stairs, conn: conn(2), bounds, triggerKeys: {}, mapLevel: level([]) }).cls).toBeNull();
        expect(classifyExit({ level: 1, exit: { exit_id: 'weird', exit_tiles: [[0, 0]] }, conn: conn(2), bounds, triggerKeys: {},
            mapLevel: level([]) }).cls).toBeNull();
    });

    it('a stair whose only reverse is a teleporter fails the proof by name', () => {
        const atlas = {
            regions: [
                { region_id: 'level_1', map_ref: 1, bounds, exits: [
                    { exit_id: 'out_stairsdown_32_32', exit_tiles: [[2, 2]], entrance_tile: [2, 2] },
                    { exit_id: 'in_L2_48_48', exit_tiles: [[2, 3]], entrance_tile: [2, 3] }] },
                { region_id: 'level_2', map_ref: 2, bounds, exits: [
                    { exit_id: 'out_teleporter_48_48', exit_tiles: [[3, 3]], entrance_tile: [3, 3] },
                    { exit_id: 'in_L1_32_32', exit_tiles: [[3, 4]], entrance_tile: [3, 4] }] },
            ],
            vanilla_layout: { connections: [
                { from: ['level_1', 'out_stairsdown_32_32'], to: ['level_2', 'in_L1_32_32'], one_way: true },
                { from: ['level_2', 'out_teleporter_48_48'], to: ['level_1', 'in_L2_48_48'], one_way: true },
            ] },
        };
        const mapDoc = { tile_size: 16, levels: [
            level([{ type: 'stairsdown', x: 32, y: 32, attrs: { to: '2', playerx: '48', playery: '64' } }]),
            { level: 2, entities: [{ type: 'teleporter', x: 48, y: 48, attrs: { to: '1', playerx: '32', playery: '48' } }] },
        ] };
        const { doorways, unclassified } = doorwaysOf(atlas, mapDoc, { triggerKeys: {} });
        expect(unclassified).toEqual([]);
        const key = (l, x, y) => `${l}|${x}|${y}`;
        const table = new Map([
            [key(1, 2, 2), { via: { level: 2, type: 'teleporter', x: 48, y: 48 } }],
            [key(2, 3, 3), { via: { level: 1, type: 'stairsdown', x: 32, y: 32 } }],
        ]);
        pairDoorways(doorways, table, mapDoc, key);
        const proof = stairsProof(doorways);
        expect(proof.failures).toEqual([{ id: 'L1:out_stairsdown_32_32', why: ['reverse L2:out_teleporter_48_48 is teleporter/door, not stairsup'] }]);
    });
});

describe('census-seedling-er-doorways — the committed playthrough atlas', () => {
    let c;
    beforeAll(async () => {
        c = censusErDoorways(await loadCensusInputs());
    }, 180_000);

    it('320 one-way connections merge into 281 doorways, every one classified by a stated rule (Q5)', () => {
        expect(c.connections).toBe(320);
        expect(c.oneWayConnections).toBe(320);
        expect(c.doorways).toBe(281);
        expect(c.unclassified).toEqual([]);
        expect(c.byKind).toEqual({ death: 2, pit: 13, stairsdown: 26, stairsup: 26, teleporter: 214 });
        expect(c.byClass).toEqual({
            pit: 13, stairsdown: 26, stairsup: 26, 'teleporter/door': 23, 'teleporter/edge': 191, warp: 2,
        });
        expect(c.byRule).toEqual({ 'R-LINK': 266, 'R-PIT': 13, 'R-WARP': 2 });
    });

    it('game data pairs 258; the heuristic finds 260; the one-way doorways are named by rule', () => {
        expect(c.gamePaired).toBe(258);
        expect(c.heuristicPaired).toBe(260);
        expect(Object.values(c.pairingCounts).reduce((a, b) => a + b, 0)).toBe(281);
        const oneWayLinks = c.oneWay.filter((o) => o.cls.startsWith('teleporter')).map((o) => `${o.id}>L${o.to}`);
        expect(oneWayLinks).toEqual([
            'L34:out_teleporter_128_0>L12', 'L43:out_teleporter_144_64>L37', 'L58:out_teleporter_48_112+1>L57',
            'L58:out_teleporter_80_16>L46', 'L100:out_teleporter_288_96>L101', 'L101:out_teleporter_104_24>L110',
            'L106:out_teleporter_64_48>L101', 'L109:out_teleporter_160_48>L101',
        ]);
        expect(c.oneWay.filter((o) => o.cls === 'warp').map((o) => o.id))
            .toEqual(['L57:out_tentaclebeast_80_48', 'L69:out_lightbosscontroller_72_72']);
        // L58 -> L57 is the FALSE heuristic pair (with the tentacle beast's warp); the rest are L61-63's
        // double-door edges, where the heuristic sees both doors and game data names one.
        expect(c.disagreements).toHaveLength(14);
        expect(c.disagreements.filter((d) => d.game.length === 0).map((d) => d.id))
            .toEqual(['L57:out_tentaclebeast_80_48', 'L58:out_teleporter_48_112+1']);
    });

    it('every stair has exactly one game-data reverse, mutual, of the opposite direction: 26 pairs', () => {
        expect(c.proof).toMatchObject({ stairs: 52, down: 26, up: 26, failures: [] });
        expect(c.proof.pairs).toHaveLength(26);
    });

    it('(A) the producer\'s link readers are scanned, none unmeasured; the stairs-exposed ones are named', () => {
        // ⛓ rules-er-apworld-shuffle: + `censusErDoorways` (`staircaseShuffleEffect`: the pool the APWorld shuffles, on the vanilla compile only).
        // ⛓ tile-fire-breaks-rocks: + `buildRockFireSides` / `doorLandingTiles` (the flame-stance census, `rockFireSides`).
        expect(c.scan.readers).toEqual(['arrivalSolidCensus', 'buildLevelWorld', 'buildRockFireSides', 'censusErDoorways', 'censusFallsOntoDoors',
            'deriveAtlas', 'doorLandingTiles', 'gameLandings', 'poleKillsOf', 'returnSpawnTable',
            'turnRoundWalk']); // ⛓ rules-er-arrival-charges: the walk back out of a charged arrival's door
        expect(c.exposure.unmeasured).toEqual([]);
        const exposed = c.exposure.rows.filter((r) => r.stairsLandings.length).map((r) => `${r.fn}:${r.reads}`);
        // ⛓ tile-fire-breaks-rocks: `rockFireRaw` (the flame-stance census) reads every landing INTO a rock level (its isolated-landing arm: L3's L11
        // pocket), 12 of them through stairs — ARRIVAL-side, named here for the ER arc (a shuffle that moved where a level is
        // landed in would move a stance only where the landing tile is isolated).
        // ⛓ rules-lavatrap-neck: `playthroughTrapKillArms` (rule T's kill-arm walk) builds the trap level's world; its domain
        // is the room's own links (DEPARTURE side), its stairs rows the scanner's static all-landings scope, so a coupled
        // shuffle (which retargets where a door leads, never where it stands) recomputes nothing for it.
        // ⛓ tile-door-sink: `doorSinkTilesFor` pairs each `out_*` door with the landing its reverse link spawns the player on
        // (RETURN_SPAWNS, every door), within one level, as `doorwaysBesideLanding` does; named here for the ER arc (whether a
        // stairs shuffle moves that pairing is the arc's question: the sinks are recomputed from the map, never hand-listed).
        expect(exposed).toEqual([
            'rockFireRaw:buildRockFireSides', 'rockFireRaw:doorLandingTiles', 'rockFireSides:buildRockFireSides', 'rockFireSides:buildRockFireSides',
            'doorTilesOf:gameLandings', 'doorwaysBesideLanding:returnSpawnTable', 'doorSinkTilesFor:returnSpawnTable', 'playthroughTrapKillArms:buildLevelWorld',
            'derivePlaythroughLayer:deriveAtlas', // ⛓ rules-l110-fall: `pitChainsFor` is exposed to no stairs now: no fall of the delivered set chains
            'playthroughBlockStoppers:poleKillsOf', 'barrierAnalysis:poleKillsOf', 'barrierAnalysis:buildLevelWorld', 'barrierAnalysis:gameLandings',
            'playthroughRopeEvents:gameLandings', 'RETURN_SPAWNS:returnSpawnTable', 'arrivalSpawnFor:returnSpawnTable',
            // ⛓ rules-er-arrival-charges: the landing gates look up each arrival's own landing row for `arrivalTurnsRound` (ARRIVAL-side:
            // whatever staircase the doc connects to it), whose walk (`turnRoundWalk`) reads only the landed room.
            'playthroughLandingGates:gameLandings', 'playthroughLandingGates:returnSpawnTable',
            'staircaseShuffleEffect:censusErDoorways', 'staircaseShuffleEffect:returnSpawnTable', // the pool itself, asked of the vanilla atlas
        ]);
        // ⛓ RULES l16-l17-trap-transition: `doorwaysBesideLanding` pairs a rope-lane landing with the door of the SAME level
        // it stands beside (the map's return spawns). Its stairs rows are L16's own three stairs: departure side, so a
        // coupled shuffle (which retargets where a door leads, never where it stands) recomputes nothing for it.
        expect(c.exposure.rows.find((r) => r.fn === 'doorwaysBesideLanding').stairsLandings)
            .toEqual(['L16 stairsdown@128,112 -> L17', 'L16 stairsup@16,64 -> L15', 'L16 stairsup@352,80 -> L18']);
    });

    // History of `gated`: rules-certifier-tail charged L54 r1c8 -> L53 r14c9 and L91 -> L89 r1c10 with Swim (+2);
    // rules-l16-l17-trap-transition closed L16 r3c7 -> L17 until the rope is cut (+1, DEPARTURE-owned: the event is L16's own).
    // ⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21): L101's stairs are free both ways (-2), and the LANDING one,
    //   L102 r5c9 -> L101 r4c9, was the landing-event row that goes (gatedLandingEvent 17 -> 16).
    // ⛓ rules-er-arrival-charges: L12 -> L5 (terrain), L17 -> L16 (event) and L16 -> L17 are free (-3).
    // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): L12 -> L0 r11c18 lands beside the rock and is free, so its landing-event row goes (-1).
    it('(B) the gated cross-level AP exits are counted; the ones on a stairs doorway are named, each conjunct owned by rule', () => {
        // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): gated 60 -> 58, gatedLandingTerrain 14 -> 13 — L3's west exit is free both ways from its
        //   own region: L111's door lands on it dry, and its door to L111 no longer costs the rock and the Swim.
        expect(c.gates).toMatchObject({ crossLevel: 320, gated: 58, gatedLandingEvent: 14, gatedLandingTerrain: 13 });
        expect(c.gates.apExitsWithNoConnection).toEqual([]);
        expect(c.gates.stairsRows.map((r) => `${r.apExit} ${r.owners.map((o) => o.owner).join('+')}`)).toEqual([
            // ⛓ rules-er-arrival-charges (⚖ the maintainer 2026-12-21, L5 "No new tiles", L16 "Free both ways"): the two LANDING rows
            //   (L12 -> L5's water, L17 -> L16's armed lane) and the lane's way back down are gone: those arrivals turn round and
            //   cost nothing, so no staircase of the pool carries a rule that belongs to where it lands.
            // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates): L98 splits (r3c3 holds every door; r2c4 a door-less pocket),
            //   so its stairs leave from level_98__r3c3; the same rule, Or(Shield×2, Ghost Spear, Sword, Wand).
            'level_98__r3c3 -> level_99__r7c5 DEPARTURE',   // ⛓ rules-k-pursuit-resume: L99's stairs member re-keyed r2c7 -> r7c5
        ]);
        expect(c.gates.stairsRows.every((r) => r.owners.every((o) => o.owner !== 'UNATTRIBUTED'))).toBe(true);
    });

    it('(C)–(F) and the pins', () => {
        // ⛓ rules-l110-fall (⚖ the maintainer 2027-01-02): the L110 fall lands two tiles north of L0's stairs, so no pit chain is left. Those stairs stay out
        // of the shuffle by an explicit row (`HELD_STAIRS`), not by the chain.
        expect(c.chains).toEqual([]);
        // rules-certifier-tail's chargeNecessaryApproaches charges 16 of the 18 bindings, so 2 remain and none is at risk
        // (level_51/out_teleporter_144_0, the one at risk before, is now charged). ⛓ RULES l89-feather: 2 → 1, L89's Feather is
        // rebound to its cheapest way and charged it.
        // ⛓ tile-door-sink: 1 → 0, L66's out_teleporter_72_64 is whole once its door tile is a sink (its own cell's Yellow Key).
        expect(c.permissive.map((p) => p.binding)).toEqual([]);
        expect(c.permissive.filter((p) => p.atRisk)).toEqual([]);
        expect(c.start).toEqual({ level: 0, subRegion: 'r7c6',
            stairsInStartSubRegion: ['L0:out_stairsdown_256_272', 'L0:out_stairsdown_32_192'],
            stairsIntoStartSubRegion: ['L13:out_stairsup_64_144', 'L2:out_stairsup_48_16'] });
        expect(c.floors).toEqual({ levels: [50, 52], stairsDoorways: [] });
        expect(c.pins.map((p) => `${p.doorway} ${p.rule}`)).toEqual([
            'L0:out_stairsdown_256_272 PIN-HELD', 'L2:out_stairsup_48_16 PIN-HELD (coupled)',
        ]);
    });
});
