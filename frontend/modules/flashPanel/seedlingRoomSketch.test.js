/** ⛓ FOLLOW THE SOLVER — the map's room for a level the bot is not in (`seedlingRoomSketch.js`), on the real model and map. */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import * as model from '../seedlingDemo/levelWorld.js';
import { createRoomSketch } from './seedlingRoomSketch.js';
import { roomOf } from './seedlingSolveWatch.js';

const settle = () => new Promise((r) => { setTimeout(r, 0); });

describe('⛓ the room sketch', () => {
    it('asks for the model once, on first use; answers null until it is here; builds each record once', async () => {
        const build = vi.fn(() => ({ built: true }));
        const load = vi.fn(async () => ({ buildLevelWorld: build, ROLES: ['blocking'] }));
        const onReady = vi.fn();
        const s = createRoomSketch({ load, onReady });
        const rec = { level: 1 };
        expect(s.get(null)).toBe(null);
        expect(load).not.toHaveBeenCalled();
        expect([s.get(rec), s.get(rec)]).toEqual([null, null]);
        await settle();
        expect(load).toHaveBeenCalledTimes(1);
        expect(onReady).toHaveBeenCalledTimes(1);
        expect(s.get(rec)).toBe(s.get(rec));
        expect(build).toHaveBeenCalledTimes(1);
    });

    it('a room the model refuses is null, not a throw; a failed load is asked again', async () => {
        const s = createRoomSketch({ load: async () => ({ ROLES: [], buildLevelWorld() { throw new Error('no'); } }) });
        const rec = {};
        s.get(rec);
        await settle();
        expect(s.get(rec)).toBe(null);
        const load = vi.fn(async () => { throw new Error('offline'); });
        const f = createRoomSketch({ load });
        f.get(rec);
        await settle();
        f.get(rec);
        await settle();
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('every vanilla level draws', async () => {
        const doc = JSON.parse(readFileSync(new URL('./atlases/seedling-map.json', import.meta.url), 'utf8'));
        const s = createRoomSketch({ load: async () => model });
        s.get({});
        await settle();
        const bad = doc.levels.filter((l) => !(roomOf(s.get(l))?.ops.length > 0)).map((l) => l.level);
        expect(doc.levels.length).toBeGreaterThan(50);
        expect(bad).toEqual([]);
    });
});
