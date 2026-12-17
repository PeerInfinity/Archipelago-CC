/**
 * `tileGridApLocationNames` lists every AP location a maze room gives, its lock and button events included, and agrees
 * with the Region Map's `mazeLocationTiles` over every committed preset.
 * ⚖ the maintainer 2026-12-16T20:59:39Z (14503ae4-fbc1-460f-8a2b-9755d26cc179): "Yes, complete it". A room pasted
 * by hand into a region without the event's location then gets the true error pick-ups already got
 * (86e085d8-18c0-462a-a4cd-5016d491d684).
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { mazeLocationTiles } from './mazeRegionMapHooks.js';
import { tileGridApLocationNames } from './mazeSerializer.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const rooms = execFileSync('git', ['-C', ROOT, 'ls-files', '--', 'frontend/presets'], { encoding: 'utf8' })
    .split('\n').filter((f) => f.endsWith('_rules.json'))
    .flatMap((file) => Object.values(JSON.parse(readFileSync(join(ROOT, file), 'utf8')).preset_sidecars ?? {})
        .flatMap((slot) => Object.entries(slot ?? {}))
        .filter(([, e]) => e.substrate === 'maze' && e.playable_payload)
        .map(([region, e]) => ({ file, region, payload: e.playable_payload })));

describe('tileGridApLocationNames', () => {
    it('agrees with the Region Map over every committed maze room', () => {
        let events = 0;
        for (const { file, region, payload } of rooms) {
            const tiles = mazeLocationTiles({ region_id: region, playable_payload: payload });
            expect(new Set(tileGridApLocationNames(payload)), `${file} ${region}`).toEqual(new Set(tiles.map((t) => t.location)));
            events += tiles.filter((t) => t.kind === 'event').length;
        }
        expect(events).toBeGreaterThan(0);
    });

    it('no committed room holds an obstacle `event` the list would pass over (one without `activates`)', () => {
        const withEvent = rooms.flatMap(({ payload }) => (payload.obstacles ?? []).map((o) => payload.obstacleLib?.[o.id]))
            .filter((def) => def?.event);
        expect(withEvent.length).toBeGreaterThan(0);
        expect(withEvent.filter((def) => !def.activates)).toEqual([]);
    });

    it('lists pick-ups, ropes, locks and buttons once each; only what is PLACED; no `local` name, no other name a library entry carries', () => {
        const payload = {
            items: [{ x: 1, y: 1, id: 'Key', locationName: 'Chest' }, { x: 2, y: 1, id: 'Rock', locationName: null }],
            obstacles: [{ x: 0, y: 0, id: 'rope' }, { x: 0, y: 1, id: 'lock' }, { x: 0, y: 2, id: 'lock' }],
            obstacleLib: {
                rope: { activates: ['x'], event: 'Rope cut' },
                lock: { events: [{ name: 'Lock A' }, { name: 'Lock B' }, { name: 'Lock C (this visit)', local: true }], remembered: 'a remembered name' },
                unplaced: { events: [{ name: 'Not here' }] },
            },
            buttons: [{ x: 3, y: 3, id: 'b' }],
            buttonLib: { b: { latch: { event: 'Pressed' } }, spare: { latch: { event: 'Not here either' } } },
        };
        expect(tileGridApLocationNames(payload)).toEqual(['Chest', 'Rope cut', 'Lock A', 'Lock B', 'Pressed']);
        expect(tileGridApLocationNames({})).toBeNull();
    });
});
