/**
 * lab-maze-older-issues (g) — ATTEMPT never keeps a template on a place that makes the room impossible to open again (a wall
 * on a pulling trap's tile): the walk takes the next place, or keeps nothing. STEP and RUN-ALL never ask.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const asked = vi.hoisted(() => ({ rooms: [] }));
vi.mock('./mazePressRefusal.js', async (original) => {
    const real = await original();
    return { ...real, roomLoadError: (world) => { asked.rooms.push(world); return real.roomLoadError(world); } };
});

import { applyDirective, generateStep, generateWithDirectives, loadPayload } from './mazeLab.js';
import { editableCopy, handRoom, presetRooms, pullsOf } from './mazePressWalk.fixture.js';
import { roomLoadError } from './mazePressRefusal.js';
import { TILE_WALL } from './mazeRoomEngine.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';

const ROOMS = new Map(presetRooms());
const load = (id) => loadPayload(editableCopy(id, ROOMS.get(id)));
const WALL = (i) => ({ template: 'wall-segment', params: { ori: i % 2 ? 'v' : 'h', len: 1 + (i % 3) } });
const lastWalk = (state) => state.trace.filter((r) => r.directive !== undefined);
const opens = (record) => roomLoadError(record) === null;

beforeEach(() => { asked.rooms.length = 0; });

describe('ATTEMPT in a room with a trap that pulls', () => {
    it.each([...ROOMS.keys()].filter((id) => /^level_(77|78)__/.test(id)))('%s: every room it keeps opens again', (id) => {
        const state = load(id);
        expect(opens(state.record)).toBe(true);
        for (let i = 0; i < 12; i += 1) {
            const out = applyDirective(state, WALL(i), i);
            expect(opens(out.record), `attempt ${i}`).toBe(true);
        }
    });

    it('takes the next place when the first one would wall in the trap', () => {
        const state = load('level_78__r0c2');
        const walks = Array.from({ length: 12 }, (_, i) => applyDirective(state, WALL(i), i));
        const passedOver = walks.filter((w) => lastWalk(w).some((r) => r.outcome === 'ILLEGAL_PLACEMENT'));
        expect(passedOver.length).toBeGreaterThan(0);
        for (const w of passedOver) {
            const rows = lastWalk(w);
            const refused = rows.filter((r) => r.outcome === 'ILLEGAL_PLACEMENT');
            for (const r of refused) expect(r.reasonText).toMatch(/"pulls" trap at \(\d+,\d+\) is not on floor/);
            const kept = w.directives.at(-1);
            expect(kept).toMatchObject({ outcome: 'KEPT', anchorsWalked: rows.length });
            expect(kept.anchorsWalked).toBeLessThan(kept.anchorsOffered);
        }
    });

    it('no place passes: nothing is kept, in the words of any other refused place', () => {
        const state = load('level_78__r0c2');
        const [pull] = state.record.pulls;
        const out = applyDirective(state, { template: 'wall-segment', params: { ori: 'h', len: 1 }, anchor: { tx: pull.x, ty: pull.y }, bound: 1 }, 0);
        expect(out.directives.at(-1)).toMatchObject({ outcome: 'ILLEGAL_PLACEMENT', at: null });
        expect(out.record).toBe(state.record);
        expect(lastWalk(out).at(-1).classifiedBy).toBe('the level model refused the placement before any solve');
    });

    it('a room that already does not open takes the template as before', () => {
        const state = load('level_78__r0c2');
        const [pull] = state.record.pulls;
        const record = cloneWorld(state.record);
        record.tiles[pull.y * record.width + pull.x] = TILE_WALL;
        const broken = { ...state, record };
        expect(opens(record)).toBe(false);
        const out = applyDirective(broken, WALL(0), 0);
        expect(out.directives.at(-1)).toMatchObject({ outcome: 'KEPT', anchorsWalked: 1 });
        expect(opens(out.record)).toBe(false);
    });

    it('several refused places in one ATTEMPT: the room on screen is asked once', () => {
        const traps = [2, 4, 6].flatMap((x) => [[x, 2, [[x, 1]]], [x, 3, [[x, 4]]]]);
        const state = loadPayload(handRoom(['#########', '#P......#', '#.......#', '#.......#', '#.......X', '#########'], pullsOf(...traps)));
        let several = 0;
        for (let i = 0; i < 12; i += 1) {
            asked.rooms.length = 0;
            const out = applyDirective(state, WALL(i), i);
            const refused = lastWalk(out).filter((r) => r.outcome === 'ILLEGAL_PLACEMENT').length;
            expect(asked.rooms.filter((w) => w === state.record)).toHaveLength(refused > 0 ? 1 : 0);
            if (refused > 1) several += 1;
        }
        expect(several).toBeGreaterThan(0);
    });
});

describe('everything else', () => {
    const ROOM = { width: 9, height: 9 };

    it('STEP and RUN-ALL never ask; a generated room\'s ATTEMPT asks only about the rooms it tries', () => {
        const state = generateStep({ seed: 6, step: 3, ...ROOM });
        expect(asked.rooms).toEqual([]);
        applyDirective(state, WALL(0), 0);
        expect(asked.rooms.length).toBeGreaterThan(0);
        expect(asked.rooms).not.toContain(state.record);
    });

    it('a shared link replays to the bytes of the button\'s presses', () => {
        const directed = [WALL(0), { template: 'door-key', params: { dir: 'E', dist: 1 } }, WALL(4)];
        const replayed = generateWithDirectives({ seed: 6, step: 2, ...ROOM, directed });
        const pressed = directed.reduce((s, spec, i) => applyDirective(s, spec, i), generateStep({ seed: 6, step: 2, ...ROOM }));
        expect(serializeMazeLevel(replayed.record)).toEqual(serializeMazeLevel(pressed.record));
        expect(replayed.directives).toEqual(pressed.directives);
    });
});
