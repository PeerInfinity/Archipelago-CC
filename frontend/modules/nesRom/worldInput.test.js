import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { withoutMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { packS11, playthroughRules } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';
import { readMazeRules } from './worldInput.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));

describe('nesRom worldInput', () => {
    it('reads every room through deserializeMazeWorld and the AP tables beside them', () => {
        const rules = JSON.parse(readFileSync(`${PRESETS}procgen_maze/AP_3/AP_3_rules.json`, 'utf8'));
        const input = readMazeRules(rules);
        expect(input.game).toBe('Procgen Maze');
        expect([...input.rooms.keys()].sort()).toEqual(Object.keys(rules.preset_sidecars['1']).sort());
        expect(input.rooms.get('region_1_1').tiles).toBeInstanceOf(Int8Array);
        expect(input.completion).toEqual({ type: 'item_check', item: 'victory' });
        expect(() => readMazeRules({}, '1')).toThrow(/no preset_sidecars/);
    });
    it('a room with the maze page\'s obstacle memory is read and packed as the same room without the marks', () => {
        const rules = playthroughRules();
        const marked = Object.entries(rules.preset_sidecars['1'])
            .filter(([, s]) => Object.values(s.playable_payload?.obstacleLib ?? {}).some((e) => e.memory === true));
        expect(marked.length).toBeGreaterThan(0);
        let packed = 0;
        for (const [name, sidecar] of marked) {
            const level = name.split('__')[0];
            const plainDoc = { ...rules, preset_sidecars: { 1: { ...rules.preset_sidecars['1'], [name]: { ...sidecar, playable_payload: withoutMemory(sidecar.playable_payload) } } } };
            const [a, b] = [levelRules(rules, level), levelRules(plainDoc, level)];
            expect(JSON.stringify(a.preset_sidecars)).toContain('"memory":true');
            const world = readMazeRules(a).rooms.get(name);
            expect(Object.values(world.obstacleLib).some((e) => 'memory' in e), name).toBe(false);
            expect(a.granted, name).toEqual(b.granted);
            const tryPack = (r) => { try { return packS11(r); } catch (e) { return e.message; } };
            const [pa, pb] = [tryPack(a), tryPack(b)];
            if (typeof pb === 'string') { expect(pa, name).toBe(pb); continue; }
            expect(Buffer.compare(Buffer.from(pa.bytes), Buffer.from(pb.bytes)), name).toBe(0);
            expect(pa.manifest, name).toEqual(pb.manifest);
            packed += 1;
        }
        expect(packed).toBeGreaterThan(0);
    });
});
