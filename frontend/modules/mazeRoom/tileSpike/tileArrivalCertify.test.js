/**
 * ⛓ tile-arrival-fix — PLAY SOUNDNESS, the fast row: the certifier judged at maze PLAY's landings (`landings`, test-only)
 * instead of the game's (`atlasLandings`). Play lands on the game's tile everywhere but the named
 * `ARRIVAL_TILE_EXCEPTIONS` (EMPTY since tile-door-sink), so only the regions those land in can differ from the committed
 * verdicts: certify those, plus the old exception's region L72 r0c11, at play's landings, and they must raise no problem beyond the named `EXPLAINED_PROBLEMS`. The whole game at
 * play's landings (exactly the 3 explained) is the train row, `tileArrival.train.test.js`.
 *
 * ⛔ The mutant (play back to the first-exit pick, the measure's (A): 14 rows from 6 crossings landing in another
 * sub-region) must go RED here, or this row proves nothing.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import { CROSSINGS, G, ATLAS, REPO, RULES, landOf, playLandings } from '../tileArrival.fixture.js';
import { ARRIVAL_TILE_EXCEPTIONS } from '../mazeArrival.js';
import { EXPLAINED_PROBLEMS } from '../../../../scripts/procgen/probe-seedling-derived-rules.mjs';

const HELPERS = JSON.parse(readFileSync(join(REPO, 'frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
const explained = (p) => EXPLAINED_PROBLEMS.some((x) => p.startsWith(`${x.label} holding`));
// No `permissive` list (the producer's, ~80 s to build): both arms are judged alike, and the row's claim is that play's
// landings give the GAME's landings' verdicts — the same problems, row for row.
const certify = (regions, landings) => certifyPlaythroughMaze(RULES, HELPERS, { native: true, regions, atlas: ATLAS, landings });
const targetOf = new Map(CROSSINGS.map((c) => [c.exitName, c.target]));

describe('tile-arrival-fix — the certifier at PLAY\'s landings', () => {
    const play = playLandings();
    const differ = [...play].filter(([k, at]) => at.x !== G.get(k).x || at.y !== G.get(k).y).map(([k]) => k);

    it('play differs from the game\'s landing on exactly the named exceptions (EMPTY since tile-door-sink)', () => {
        expect(play.size).toBe(G.size);
        expect(differ).toEqual(ARRIVAL_TILE_EXCEPTIONS.map((x) => x.sourceExit));
    });

    it('those regions, certified at play\'s landings, raise nothing beyond the explained problems', () => {
        // ⛓ tile-door-sink: with no exception play = G everywhere, so `differ` is empty; the old exception's region (L72
        // r0c11, pin (g) in tileArrival.test.js) is certified anyway so this row keeps measuring something.
        const regions = [...new Set([...differ.map((k) => targetOf.get(k)), targetOf.get('level_73__r8c2 -> level_72__r0c11')])];
        expect(regions).toContain('level_72__r0c11');
        const atPlay = certify(regions, play);
        const atGame = certify(regions, null);
        expect(atPlay.problems).toEqual(atGame.problems);
        expect(atPlay.problems.filter((p) => !explained(p))).toEqual([]);
    }, 120_000);

    it('mutant: the first-exit pick (today\'s play) raises LOOSER problems the game\'s landing does not', () => {
        const mutant = new Map(CROSSINGS.filter((c) => G.has(c.exitName)).map((c) => [c.exitName, landOf(c, { mutant: true })]));
        // the measure's (A) crossings: L62→L61 r0c10 (3 rows) is the cheapest of the 6
        const regions = ['level_61__r0c10'];
        const atGame = certify(regions, null).problems;
        const atMutant = certify(regions, mutant).problems.filter((p) => !atGame.includes(p));
        expect(atMutant.length).toBeGreaterThan(0);
        expect(certify(regions, play).problems).toEqual(atGame);
    }, 120_000);
});
