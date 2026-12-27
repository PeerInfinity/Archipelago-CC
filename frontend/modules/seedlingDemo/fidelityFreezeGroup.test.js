/**
 * ⛓ SEEDLING FIDELITY FREEZEGROUP — the freeze group's seven keys against the game (⚖ the maintainer 2026-12-27: all
 * seven ON by default).
 *
 * GAME ROWS: `fixtures/freeze-witness/` (p4g, two fresh pages per shape, `probe-seedling-freezegroup.mjs`). Both arms are
 * pinned: the group ON is the game at every tick (but for the shape's named `gap`), and with the shape's own key OFF
 * under the other six it is further from it.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FREEZEGROUP_PAGE, FREEZEGROUP_SHAPES, FREEZEGROUP_WITNESS_DIR, FREEZE_KEYS, compareFreeze, freezeKeys, freezeSet,
    freezeShape, freezeSource, replayFreeze } from './fidelityFreezeGroup.js';
import { l25Sets } from './fidelityL25ApItem.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const { vanilla: VANILLA } = l25Sets(join(HERE, '../../..'));
const recording = (s) => JSON.parse(readFileSync(join(HERE, 'fixtures', FREEZEGROUP_WITNESS_DIR, `${s.name}.json`), 'utf8'));
const against = (s, over) => compareFreeze(s, recording(s), replayFreeze(s, freezeSource(VANILLA, s), over).rows);

describe('FREEZEGROUP — the recordings', () => {
    it.each(FREEZEGROUP_SHAPES.map((s) => [s.name, s]))('%s: this shape on this set, whole, and its runs agree', (_, s) => {
        const rec = recording(s);
        const tape = s.tape();
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(tape));
        expect([rec.page, rec.set_id, rec.runsAgree]).toEqual([FREEZEGROUP_PAGE, freezeSet(VANILLA, s)?.set_id ?? null, true]);
        expect(rec.runs).toBeGreaterThan(1);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: tape.tick_count }, (_x, i) => i + 1));
    });
    it('every key of the group has a shape', () => {
        expect(new Set(FREEZEGROUP_SHAPES.map((s) => s.key))).toEqual(new Set(FREEZE_KEYS));
    });
});

describe('FREEZEGROUP — both arms against the game', () => {
    it.each(FREEZEGROUP_SHAPES.map((s) => [s.name, s.key, s]))('%s: the group ON is the game but for its gap; without `%s` more differs', (_, key, s) => {
        const known = ['compared', ...(s.gap ?? [])].sort();
        const on = against(s, freezeKeys(true));
        expect(on.compared).toBe(s.tape().tick_count);
        expect(Object.keys(on).sort()).toEqual(known);
        const without = Object.keys(against(s, { ...freezeKeys(true), [key]: false }));
        expect(without.filter((k) => !known.includes(k))).not.toEqual([]);
    });
    it('a shot in flight moves on the frame a pickup\'s text closes', () => {
        const s = freezeShape('nested-texted');
        const spits = (rows) => rows.map((r) => r.bodies.filter((b) => b.cls === 'TurretSpit').map((b) => b.x));
        const on = replayFreeze(s, freezeSource(VANILLA, s), freezeKeys(true));
        const without = replayFreeze(s, freezeSource(VANILLA, s), { ...freezeKeys(true), freezeReleaseTick: false });
        const close = on.collected[0];
        expect(spits(on.rows)[close - 1]).toEqual(spits(without.rows)[close - 1]);
        expect(spits(on.rows)[close]).not.toEqual(spits(on.rows)[close - 1]);
        expect(spits(without.rows)[close]).toEqual(spits(without.rows)[close - 1]);
    });
});
