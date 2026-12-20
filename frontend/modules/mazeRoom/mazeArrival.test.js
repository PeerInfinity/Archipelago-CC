/** mazeArrival (seedling-pipeline T2b, F1) — the three arms, in order. */
import { describe, expect, it } from 'vitest';

import { ARRIVAL_TILE_EXCEPTIONS, mazeSpawn, resolveMazeArrival, sharedWorldResetCell } from './mazeArrival.js';

const world = (exits) => ({ exits: new Map(exits.map((e) => [e.exit_id, e])) });
const W = world([
    { exit_id: 'exit_0', x: 6, y: 5, targetRegion: 'region_1_1' },
    { exit_id: 'exit_1', x: 0, y: 4, targetRegion: 'region_0_0' },
]);
/** The same room in a world that LINKS reverse exits (grid, sphere, top-down). */
const LINKED = world([
    { exit_id: 'exit_0', x: 6, y: 5, targetRegion: 'region_1_1', targetExitId: 'exit_3' },
    { exit_id: 'exit_1', x: 0, y: 4, targetRegion: 'region_0_0', targetExitId: 'exit_2' },
]);

describe('resolveMazeArrival', () => {
    /**
     * ⛓ T4 (finding 4): in a LINKED world `exit_id` is the source exit's
     * `targetExitId`, an authored answer — it wins over `source_region`.
     * (Until T4 this row ran on `W`, an unlinked world, where the same answer
     * was only a naming coincidence; see the T4 block below.)
     */
    it('arm 1 — in a linked world, exit_id names an exit here: that exit, even when source_region points elsewhere', () => {
        expect(resolveMazeArrival(LINKED, { exit_id: 'exit_0', source_region: 'region_0_0' }))
            .toEqual({ exitId: 'exit_0', x: 6, y: 5, by: 'exit_id' });
    });

    it('arm 2 — exit_id names nothing here: the exit whose targetRegion is source_region', () => {
        expect(resolveMazeArrival(W, { exit_id: 'exit_S', source_region: 'region_0_0' }))
            .toEqual({ exitId: 'exit_1', x: 0, y: 4, by: 'source_region' });
    });

    it('two exits back to the source → the first in the world\'s order', () => {
        const two = world([
            { exit_id: 'a', x: 1, y: 1, targetRegion: 'S' },
            { exit_id: 'b', x: 2, y: 2, targetRegion: 'S' },
        ]);
        expect(resolveMazeArrival(two, { exit_id: 'zz', source_region: 'S' }).exitId).toBe('a');
    });

    it('arm 3 — nothing matches (or no arrivedFrom): null, and the caller keeps the entrance', () => {
        expect(resolveMazeArrival(W, { exit_id: 'exit_S', source_region: 'nowhere' })).toBeNull();
        expect(resolveMazeArrival(W, { exit_id: 'exit_S' })).toBeNull();
        expect(resolveMazeArrival(W, null)).toBeNull();
        expect(resolveMazeArrival({}, { exit_id: 'x', source_region: 'y' })).toBeNull();
    });
});

/**
 * ⛓ seedling-pipeline T4 (finding 4, trap 1392) — **IN A WORLD THAT LINKS NO
 * REVERSE EXITS, `exit_id` IS THE SOURCE EXIT'S OWN NAME.** procgenPlayer falls
 * back to it when the source exit carries no `targetExitId`, the shuffled
 * spiral's signature. If the target happens to have an exit of that name, arm 1
 * took it, whatever it leads to. On `seedling_spiral_room` the coincidence
 * lands right (all 4 maze↔maze pairs lead back), but that is the preset's luck.
 * An unlinked world prefers `source_region`; `exit_id` is the fallback there.
 */
describe('T4 — an unlinked world prefers the exit leading back over a name coincidence', () => {
    it('⛔ the source exit\'s own name exists here but leads ELSEWHERE → the exit back to the source', () => {
        // region A left through ITS `exit_0`; the target B also has an `exit_0`,
        // which leads to C. The exit leading back to A is B's `exit_1`.
        const B = world([
            { exit_id: 'exit_0', x: 3, y: 0, targetRegion: 'C', targetExitId: null },
            { exit_id: 'exit_1', x: 0, y: 2, targetRegion: 'A', targetExitId: null },
        ]);
        expect(resolveMazeArrival(B, { exit_id: 'exit_0', source_region: 'A' }))
            .toEqual({ exitId: 'exit_1', x: 0, y: 2, by: 'source_region' });
    });

    it('with no exit leading back, the coincidence is still the fallback (today\'s answer)', () => {
        expect(resolveMazeArrival(W, { exit_id: 'exit_0', source_region: 'nowhere' }))
            .toEqual({ exitId: 'exit_0', x: 6, y: 5, by: 'exit_id' });
    });

    it('with no source_region, arm 1 as before', () => {
        expect(resolveMazeArrival(W, { exit_id: 'exit_1' }))
            .toEqual({ exitId: 'exit_1', x: 0, y: 4, by: 'exit_id' });
    });

    it('ONE linked exit makes the world linked: exit_id wins', () => {
        const mixed = world([
            { exit_id: 'exit_0', x: 3, y: 0, targetRegion: 'C', targetExitId: 'exit_9' },
            { exit_id: 'exit_1', x: 0, y: 2, targetRegion: 'A', targetExitId: null },
        ]);
        expect(resolveMazeArrival(mixed, { exit_id: 'exit_0', source_region: 'A' }).by).toBe('exit_id');
    });
});


/**
 * ⛓ tutorial-bugs (⚖ the user, 2026-10-10: maze regions can work like zones) —
 * `arrival: 'zone'` lands on the entrance (null) whatever the arms would say;
 * 'region' and absent keep the arms. And the flag rides the payload both ways.
 */
describe('resolveMazeArrival — zone or region', () => {
    it('a zone room is always entered at its entrance, in an unlinked or a linked world', () => {
        expect(resolveMazeArrival({ ...W, arrival: 'zone' }, { exit_id: 'exit_S', source_region: 'region_0_0' })).toBeNull();
        expect(resolveMazeArrival({ ...LINKED, arrival: 'zone' }, { exit_id: 'exit_0', source_region: 'region_0_0' })).toBeNull();
    });

    it('a region room (or one that does not say) keeps the arms', () => {
        const from = { exit_id: 'exit_S', source_region: 'region_0_0' };
        expect(resolveMazeArrival({ ...W, arrival: 'region' }, from)).toEqual(resolveMazeArrival(W, from));
        expect(resolveMazeArrival(W, from).by).toBe('source_region');
    });

    it('the payload carries it through deserializeMazeWorld and serializeMazeWorld', async () => {
        const { deserializeMazeWorld } = await import('./mazeRoomEngine.js');
        const { serializeMazeWorld } = await import('./mazeSerializer.js');
        const payload = {
            width: 3, height: 2, tiles: [0, 0, 0, 0, 0, 0], entrance: { x: 0, y: 0 },
            exits: [{ exit_id: 'e', x: 2, y: 0, side: 'E', targetRegion: 'B' }],
            obstacles: [], items: [], obstacleLib: {},
        };
        const zone = deserializeMazeWorld({ ...payload, arrival: 'zone' });
        expect(zone.arrival).toBe('zone');
        expect(serializeMazeWorld(zone, null).arrival).toBe('zone');
        expect(deserializeMazeWorld(payload).arrival).toBeUndefined();
        expect('arrival' in serializeMazeWorld(deserializeMazeWorld(payload), null)).toBe(false);
    });
});

/**
 * ⛓ tile-arrival-fix (⚖ the maintainer 2026-12-09 "Game's tile, 1 exception"): the game's tile first; in a shared world the exit
 * back the ENTERED sub-region owns; the named exception keeps the exit back. The committed preset's pins are in
 * `tileArrival.test.js`; these are the arms on a toy world.
 */
describe('resolveMazeArrival — the game\'s tile (tile-arrival-fix)', () => {
    // A shared world of two sub-regions: P owns columns 0–2, Q owns 3–5; each has an exit back to S.
    const SHARED = {
        width: 6, height: 2,
        exits: new Map([
            ['p_back', { exit_id: 'p_back', x: 0, y: 0, targetRegion: 'S' }],
            ['q_back', { exit_id: 'q_back', x: 5, y: 0, targetRegion: 'S' }],
        ]),
        sharedWorld: { regions: ['P', 'Q'], rows: ['AAABBB', 'AAABBB'], entrances: { P: { x: 1, y: 1 }, Q: { x: 4, y: 1 } } },
    };

    it('arrival_tile goes first: the cell, with the exit back as exitId', () => {
        expect(resolveMazeArrival(SHARED, { exit_id: 'x', source_region: 'S', arrival_tile: { x: 4, y: 1 } }, { region: 'Q' }))
            .toEqual({ exitId: 'q_back', x: 4, y: 1, by: 'arrival_tile' });
    });

    it('an arrival_tile outside the world is ignored', () => {
        expect(resolveMazeArrival(SHARED, { source_region: 'S', arrival_tile: { x: 9, y: 0 } }, { region: 'Q' }).by).toBe('own_sub_region');
    });

    it('no tile, shared world, region named: the exit back the ENTERED sub-region owns (not the first one)', () => {
        expect(resolveMazeArrival(SHARED, { source_region: 'S' }, { region: 'Q' }))
            .toEqual({ exitId: 'q_back', x: 5, y: 0, by: 'own_sub_region' });
        // then any region of the source's world
        expect(resolveMazeArrival(SHARED, { source_region: 'S2', source_regions: ['S2', 'S'] }, { region: 'Q' }).exitId).toBe('q_back');
    });

    it('no region named (the certifier\'s in-world call): exactly the arms before — the FIRST exit back', () => {
        expect(resolveMazeArrival(SHARED, { source_region: 'S' }))
            .toEqual({ exitId: 'p_back', x: 0, y: 0, by: 'source_region' });
    });

    it('a zone room still keeps its entrance, tile or no tile', () => {
        expect(resolveMazeArrival({ ...SHARED, arrival: 'zone' }, { source_region: 'S', arrival_tile: { x: 4, y: 1 } }, { region: 'Q' })).toBeNull();
    });

    it('no named exception (the list is EMPTY since tile-door-sink): every tile-carrying arrival lands on its tile', () => {
        expect(ARRIVAL_TILE_EXCEPTIONS).toEqual([]);
        const from = { source_region: 'S', source_exit: 'level_73__r8c2 -> level_72__r0c11', arrival_tile: { x: 4, y: 1 } };
        expect(resolveMazeArrival(SHARED, from, { region: 'Q' }).by).toBe('arrival_tile');
    });

    it('mazeSpawn: the arrival, else the entered sub-region\'s entrance, else null (the world\'s entrance)', () => {
        expect(mazeSpawn(SHARED, { source_region: 'S', arrival_tile: { x: 4, y: 1 } }, 'Q').spawnAt).toEqual({ x: 4, y: 1 });
        expect(mazeSpawn(SHARED, null, 'Q')).toEqual({ arrival: null, spawnAt: { x: 4, y: 1 } });
        expect(mazeSpawn(W, null, 'region_0_0')).toEqual({ arrival: null, spawnAt: null });
    });

    it('sharedWorldResetCell (Reset Player with no door come in by, and in loop mode; ⚖ the maintainer 2026-12-20): the visit\'s arrival when the current sub-region owns it, else its entrance; null for a plain world', () => {
        expect(sharedWorldResetCell(SHARED, 'Q', { x: 5, y: 0 })).toEqual({ x: 5, y: 0 });
        expect(sharedWorldResetCell(SHARED, 'P', { x: 5, y: 0 })).toEqual({ x: 1, y: 1 }); // walked into P since
        expect(sharedWorldResetCell(SHARED, 'P', null)).toEqual({ x: 1, y: 1 });
        expect(sharedWorldResetCell(SHARED, 'nowhere', null)).toBeNull();
        expect(sharedWorldResetCell(W, 'region_0_0', { x: 0, y: 4 })).toBeNull();
    });
});
