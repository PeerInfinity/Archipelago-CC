/**
 * ⛓ SEEDLING FIDELITY FREEZEGAPS — `rockFallPlayerHitTimer`, `pickupSpanDrillIceTurret` and `pickupTextClock` against the
 * game (⚖ the maintainer 2026-12-27: "Model them", then "Turn all 3 ON").
 *
 * GAME ROWS: `fixtures/freezegaps-witness/` and the freeze group's shapes that had a gap (p4g, two fresh pages per shape,
 * `probe-seedling-freezegroup.mjs`). Both arms are pinned under the seven freeze keys ON: all three ON is the game, and
 * with a shape's own key OFF the gap is back.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS } from './contactFidelity.js';
import { FREEZEGAPS_KEYS, FREEZEGAPS_SHAPES, FREEZEGAPS_WITNESSES, FREEZEGAPS_WITNESS_DIR, compareFreezeGap, freezeGapKeys } from './fidelityFreezeGaps.js';
import { FREEZEGROUP_PAGE, freezeSet, freezeShape, freezeSource, replayFreeze } from './fidelityFreezeGroup.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const { vanilla: VANILLA } = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const recording = (dir, name) => JSON.parse(readFileSync(join(HERE, 'fixtures', dir, `${name}.json`), 'utf8'));
const replay = (s, over) => replayFreeze(s, freezeSource(VANILLA, s), over);
const differs = (w, over) => {
    const c = compareFreezeGap(w.shape, recording(w.dir, w.name), replay(w.shape, over).rows);
    expect(c.compared).toBe(w.shape.tape().tick_count);
    return Object.keys(c).filter((k) => k !== 'compared').sort();
};

describe('FREEZEGAPS — the keys', () => {
    it('stand together, ON, and their env names are in the solver\'s table', () => {
        const at = CONTACT_FIDELITY_KEYS.indexOf(FREEZEGAPS_KEYS[0]);
        expect(CONTACT_FIDELITY_KEYS.slice(at, at + FREEZEGAPS_KEYS.length)).toEqual([...FREEZEGAPS_KEYS]);
        for (const k of FREEZEGAPS_KEYS) {
            expect(CONTACT_FIDELITY_DEFAULTS[k], k).toBe(true);
            expect(SOLVER_ENV_NAMES).toContain(`SEEDLING_${k.replace(/([A-Z])/g, '_$1').toUpperCase()}`);
        }
        expect(new Set(FREEZEGAPS_WITNESSES.map((w) => w.key))).toEqual(new Set(FREEZEGAPS_KEYS));
    });
});

describe('FREEZEGAPS — the recordings', () => {
    it.each(FREEZEGAPS_SHAPES.map((s) => [s.name, s]))('%s: this shape on this set, whole, and its runs agree', (_, s) => {
        const rec = recording(FREEZEGAPS_WITNESS_DIR, s.name);
        const tape = s.tape();
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(tape));
        expect([rec.page, rec.set_id, rec.runsAgree]).toEqual([FREEZEGROUP_PAGE, expectedId('vanilla', rec.set_id, rec.stream, (set) => freezeSet(set, s)), true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: tape.tick_count }, (_x, i) => i + 1));
    });
});

describe('FREEZEGAPS — both arms against the game', () => {
    it.each(FREEZEGAPS_WITNESSES.map((w) => [w.name, w.key, w]))('%s: ON is the game at every tick; without `%s` its gap is back', (_, key, w) => {
        expect(differs(w, freezeGapKeys(true))).toEqual(w.on);
        expect(differs(w, freezeGapKeys(true, key))).toEqual(w.off);
        expect(differs(w, freezeGapKeys(false))).toEqual(w.off);
    });
    it('the text clock moves no total: from the close on both arms read the same time', () => {
        const s = freezeShape('span-tower');
        const on = replay(s, freezeGapKeys(true));
        const off = replay(s, freezeGapKeys(true, 'pickupTextClock'));
        const [start, close] = [on.starts[0], on.collected[0]];
        const ahead = on.rows.map((r, t) => off.rows[t].time - r.time);
        expect(ahead.slice(0, start)).toEqual(Array(start).fill(0));
        expect(ahead.slice(start, close)).toEqual(Array(close - start).fill(1));
        expect(new Set(ahead.slice(close))).toEqual(new Set([0]));
    });
});
