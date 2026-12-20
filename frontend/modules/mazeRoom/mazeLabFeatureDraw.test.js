/**
 * F2 lab-maze-derived-view-copy — the lab's feature draw: the table answers for EVERY C0 realisation (⚖ content-11,
 * 2026-12-07: "every realisation id either has a draw entry or a named reason"), and the lab-only pass draws what the
 * room carries, counted off the world, on real derived rooms.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { MAZE_BASE_PAYLOAD_FIELDS, MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import * as draw from './mazeLabFeatureDraw.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

const { BASE_FIELD_DRAW, FEATURE_DRAW, drawLabFeatures, featureCellsOf, strikeLegendOf } = draw;
const SC = JSON.parse(readFileSync(fileURLToPath(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json',
    import.meta.url)), 'utf8')).preset_sidecars['1'];
const worldOf = (region) => deserializeMazeWorldWithKinds(JSON.parse(JSON.stringify(SC[region].playable_payload)));

/** A 2D context that only counts what is asked of it. */
function countingCtx() {
    const calls = { fillRect: 0, strokeRect: 0, moveTo: 0 };
    return {
        calls,
        fillRect: () => { calls.fillRect++; },
        strokeRect: () => { calls.strokeRect++; },
        moveTo: () => { calls.moveTo++; },
        lineTo: () => {},
        beginPath: () => {},
        stroke: () => {},
        save: () => {},
        restore: () => {},
        setLineDash: () => {},
    };
}

describe('⛓ FEATURE_DRAW — one row per C0 realisation, both ways', () => {
    it('the ids are the realisations\' ids, exactly', () => {
        expect(Object.keys(FEATURE_DRAW).sort()).toEqual(Object.keys(MAZE_FEATURE_REALISATIONS).sort());
    });

    it('each row names a draw that exists, or a reason', () => {
        for (const [id, row] of Object.entries({ ...FEATURE_DRAW, ...BASE_FIELD_DRAW })) {
            if (row.reason !== undefined) {
                expect(typeof row.reason, id).toBe('string');
                expect(row.reason.length, id).toBeGreaterThan(0);
                continue;
            }
            expect(row.by === 'drawWorld' || typeof draw[row.by] === 'function', `${id} → ${row.by}`).toBe(true);
        }
    });

    it('the base field it draws is one C0 names as the room\'s own', () => {
        for (const f of Object.keys(BASE_FIELD_DRAW)) expect(MAZE_BASE_PAYLOAD_FIELDS.opaque).toContain(f);
    });
});

describe('⛓ drawLabFeatures — draws what the world carries', () => {
    it('level_67__r3c2: its 47 block sinks are drawWorld\'s, its shared world\'s owner edges; level_90: its 3 entry gates', () => {
        const w67 = worldOf('level_67__r3c2');
        const ctx = countingCtx();
        const drawn = drawLabFeatures(ctx, w67, { tilePx: 20 });
        expect(featureCellsOf(w67).block_sink).toBe(47);
        expect(FEATURE_DRAW.block_sink).toEqual({ by: 'drawWorld' });
        expect(drawn).not.toHaveProperty('block_sink');
        expect(ctx.calls.strokeRect).toBe(0);
        expect(drawn.entry_gate).toBe(0);
        expect(drawn.shared_world).toBe(ctx.calls.moveTo);
        expect(drawn.shared_world).toBeGreaterThan(0); // its owned cells are outlined
        const w90 = worldOf('level_90');
        const drawn90 = drawLabFeatures(countingCtx(), w90, { tilePx: 20 });
        expect(drawn90.entry_gate).toBe(3);
        expect(drawn90.entry_gate).toBe(featureCellsOf(w90).entry_gate);
    });

    it('a room with none of them draws nothing; the strike legend lists the room\'s rows', () => {
        const plain = { width: 3, height: 3, entryGates: new Map(), blockSinks: new Set(), sharedWorld: undefined };
        const ctx = countingCtx();
        expect(drawLabFeatures(ctx, plain, { tilePx: 20 })).toEqual({ shared_world: 0, entry_gate: 0 });
        expect(ctx.calls).toEqual({ fillRect: 0, strokeRect: 0, moveTo: 0 });
        expect(strikeLegendOf(worldOf('level_67__r3c2')).length).toBe(Object.keys(SC.level_67__r3c2.playable_payload.action_lib).length);
    });
});
