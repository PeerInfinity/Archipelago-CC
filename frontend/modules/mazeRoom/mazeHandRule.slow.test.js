/**
 * mazeRoom/mazeHandRule — the HEAVY rows of lab slice F7 (`lab-maze-hand-rules`), slow tier: each runs the engine's
 * analysis or the check on a large room for seconds.
 *
 *   · the export's BUDGET on a heavy hand-ruled room: unverified "time" under an injected clock, and on the real clock
 *     never a hang, wall ≤ budget + one call (js-39 binding; the synthetic priced room stands in for the L16 copy, whose
 *     hand rule goes unused — next rows). ⚠ No row reads the machine's speed against a verdict: whether a heavy room
 *     reaches its budget depends on the runner (DERIVATION_BUDGET_MS behaviour, the b′ precedent), so verdicts and
 *     refusals here are driven by an injected `now`;
 *   · the L16 r1c1 editable copy never exports through its hand rule: its interior exits refuse at the lab's door (E5);
 *     past the door, the derivation either exports it with the hand rule UNUSED (its traps now derive: derived replaces
 *     hand) or, on a machine slow enough, refuses by its own 10 s analysis budget — both driven by an injected clock,
 *     never by this machine's speed (CI's slow tier at 75cc19e4e7 finished inside 10 s, where the box did not); and
 *     the projection with its traps covered refuses by the engine's own 200,000-state block search (js-39 binding).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { DERIVATION_BUDGET_MS, deriveExportAtlasOf, emptyMazeOverlay, engineRulesOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { HAND_RULE_CAP_CALL_MS, projectHandRules } from './mazeHandRule.js';
import { oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { interiorExportRefusal } from './mazeSetLab.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const exportOf = (name, payload) => {
    const library = oneRoomLibrary(name, payload);
    return rulesJsonOf({ record: () => ({ library, overlay: emptyMazeOverlay() }) }, {}, { compileRegionAtlas });
};
const refusalOf = (fn) => {
    try {
        fn();
    } catch (e) {
        return e.message;
    }
    return null;
};

/**
 * A PRICED open room (one pushable block), W×H, nine vertical walls each with a one-cell gap holding a rule gate (gate 0
 * counted: `Has(Key 0, 2)`, refused in a priced room), every gate covered by its own hand rule: axis 9, 768 inventories.
 */
function heavyRoom(W = 24, H = 16) {
    const tiles = new Array(W * H).fill(0);
    const obstacles = [];
    const obstacleLib = {};
    for (let k = 0; k < 9; k++) {
        const x = Math.floor(((k + 1) * W) / 11);
        for (let y = 0; y < H; y++) tiles[y * W + x] = 1;
        const gy = (k * 3) % H;
        tiles[gy * W + x] = 0;
        const id = `gate_${k}`;
        obstacles.push({ x, y: gy, id });
        obstacleLib[id] = { id, name: id, color: '#888888', clear_set_type: 'rule',
            clear_rule: { rule: 'Has', args: k === 0 ? { item_name: 'Key 0', count: 2 } : { item_name: `Key ${k}` } } };
    }
    return {
        width: W, height: H, tiles, entrance: { x: 0, y: 0 }, exits: [{ exit_id: 'exit_0', x: W - 1, y: H - 1, side: 'S' }],
        obstacles, obstacleLib, items: [{ x: W - 2, y: 0, id: 'loc_0' }], blocks: [{ x: 1, y: H - 2 }],
        hand_rules: obstacles.map((o, k) => ({ id: `gate_rule_${k}`, at: { x: o.x, y: o.y }, opens_from: null,
            covers: [{ lib: 'obstacleLib', id: o.id }], rule: obstacleLib[o.id].clear_rule })),
    };
}

describe('⛓ the export\'s budget holds on a heavy hand-ruled room (js-39 binding)', () => {
    it('unverified "time" by an injected clock (1 s a read), exported, tracked — never by this machine\'s speed', () => {
        let t = 0;
        const d = deriveExportAtlasOf({ library: oneRoomLibrary('heavy', heavyRoom()), overlay: emptyMazeOverlay() }, {}, { now: () => (t += 1000) });
        expect(d.derivation.refused ?? null).toBeNull();
        expect([...new Set(d.derivation.handRules.map((h) => `${h.verdict}:${h.reason ?? ''}`))]).toEqual(['unverified:time']);
        expect(d.derivation.handRules).toHaveLength(9);
    }, 120_000);
    it('on the REAL clock the whole export stays inside budget + one call (whatever the verdict a runner\'s speed reaches)', () => {
        const t0 = performance.now();
        const out = exportOf('heavy', heavyRoom());
        const wall = performance.now() - t0;
        // a fast runner may finish the full check inside the budget: verified (its full check reads verified, 15 s here)
        for (const h of out.derivation.handRules) expect(['verified:', 'unverified:time']).toContain(`${h.verdict}:${h.reason ?? ''}`);
        expect(out.rules.provenance['1'].hand_rules).toHaveLength(9);
        expect(wall, `export wall ${Math.round(wall)} ms`).toBeLessThanOrEqual(DERIVATION_BUDGET_MS + HAND_RULE_CAP_CALL_MS);
    }, 120_000);
});

describe('⛓ the L16 r1c1 editable copy never exports through its hand rule (js-39 binding)', () => {
    const rj = JSON.parse(readFileSync(join(HERE, '../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json'), 'utf8'));
    let original;
    for (const sc of Object.values(rj.preset_sidecars)) {
        for (const [region, e] of Object.entries(sc ?? {})) if (region.endsWith('level_16__r1c1') && e?.substrate === 'maze') original = e.playable_payload;
    }
    const copy = () => {
        const p = structuredClone(original);
        for (const k of ['level', 'shared_world', 'atlas_region', 'atlas_sub_region', 'tile_size', 'origin']) delete p[k];
        p.hand_rules = [{ id: 'trap_rule', at: { x: p.traps[0].lane[1].x, y: p.traps[0].lane[1].y }, opens_from: null,
            covers: [...p.traps.map((t) => ({ field: 'traps', x: t.x, y: t.y })), { lib: 'trapLib', id: p.traps[0].id }],
            rule: { rule: 'False_' } }];
        return p;
    };
    it('the room is the one the cost probe named (interior exits only, a block, arrow traps)', () => {
        expect(original).toBeDefined();
        expect(original.exits.every((e) => e.side === null || e.side === undefined)).toBe(true);
        expect(original.traps.length).toBeGreaterThan(0);
    });
    it('E5 at the lab\'s door (interior exits, hand rules or not)', () => {
        const p = copy();
        const entry = { ...oneRoomLibrary('l16', p).entries[0], interior_exits: p.exits.length, exit_sides: [] };
        expect(interiorExportRefusal([entry])).toMatch(/^the room "l16" cannot be exported: it carries interior exits \(10 — .*until interior-exit export lands\.$/s);
    });
    it('past the door: the hand rule is UNUSED (the traps derive) — and with a clock past 10 s the derivation refuses by name', () => {
        const record = { library: oneRoomLibrary('l16', copy()), overlay: emptyMazeOverlay() };
        // a FROZEN clock: the analysis is never "too slow" — the export goes through, and not through the hand rule
        const fast = deriveExportAtlasOf(record, {}, { now: () => 0 });
        expect(fast.derivation.refused ?? null).toBeNull();
        expect(fast.derivation.handRules).toEqual([]);
        expect(fast.derivation.notes.map((n) => n.kind)).toContain('hand_rule_unused');
        // a clock that jumps 20 s per read: the derivation's own budget refuses the room by name
        let t = 0;
        const slow = deriveExportAtlasOf(record, {}, { now: () => (t += 20_000) });
        expect(slow.derivation.refused?.message).toMatch(/^the room "l16" cannot be exported: it carries analysis \(1 — the analysis of the set exceeded 10 s at this room\)/);
    }, 180_000);
    it('and the export\'s own analysis of its projection (traps covered) refuses by the engine\'s 200,000-state sentence', () => {
        expect(refusalOf(() => engineRulesOf(projectHandRules(copy()).payload, { room: 'l16' })))
            .toMatch(/exceeded 200000 states/);
    }, 180_000);
});
