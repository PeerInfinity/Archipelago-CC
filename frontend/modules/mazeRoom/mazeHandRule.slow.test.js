/**
 * mazeRoom/mazeHandRule — the HEAVY rows of lab slice F7 (`lab-maze-hand-rules`), slow tier: each runs the engine's
 * analysis or the check on a large room for seconds.
 *
 *   · a heavy hand-ruled room checked with NO CLOCK (lab-maze-export-worker, ⚖ the maintainer 49d38b7b): its 9 hand
 *     rules are VERIFIED on every machine (they were "unverified: time" on a slow one), and the check's output is
 *     byte-equal to base 6e7b2f3f62 (design-16 C2 (b), the heavy-room twin of the default tier's fixture row);
 *   · the L16 r1c1 editable copy never exports through its hand rule: its interior exits refuse at the lab's door (E5);
 *     past the door, the derivation exports it with the hand rule UNUSED (its traps now derive: derived replaces hand)
 *     on every machine — it was refused by the 10 s budget on a slow one, and there is no budget now; and the
 *     projection with its traps covered refuses by the engine's own 200,000-state block search (js-39 binding).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { deriveExportAtlasOf, emptyMazeOverlay, engineRulesOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { checkHandRuleRoom, handRuleStartsOf, projectHandRules, substituteTokens } from './mazeHandRule.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { heavyHandRuleRoom, oneRoomLibrary } from './mazeHandRule.fixtures.js';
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

/** ⛓ The heavy room is the fixtures' (`heavyHandRuleRoom`), so the in-app export-worker row drives the same one. */
const heavyRoom = () => heavyHandRuleRoom();

describe('⛓ a heavy hand-ruled room, NO CLOCK (lab-maze-export-worker)', () => {
    it('its 9 hand rules are VERIFIED by the export, whatever the machine (no "time" any more)', () => {
        const out = exportOf('heavy', heavyRoom());
        expect(out.derivation.handRules).toHaveLength(9);
        expect([...new Set(out.derivation.handRules.map((h) => `${h.verdict}:${h.reason ?? ''}`))]).toEqual(['verified:']);
        expect(out.rules.provenance['1'].hand_rules).toHaveLength(9);
    }, 180_000);
    /** ⛓ design-16 C2 (b), the heavy room: the check with no budget, byte-equal to base 6e7b2f3f62. */
    it('⛓ C2: checkHandRuleRoom with no budget is byte-equal to base 6e7b2f3f62 on the heavy room', () => {
        const payload = heavyRoom();
        const { payload: P, tokens } = projectHandRules(payload);
        const rules = engineRulesOf(P, { room: 'r' });
        const world = deserializeMazeWorld(payload);
        const exitTile = new Map([...world.exits.values()].map((e) => [e.exit_id, `${e.x},${e.y}`]));
        const exported = [
            ...[...rules.exits].map(([id, r]) => [exitTile.get(id), substituteTokens(r, tokens), `exit "${id}"`]),
            ...[...rules.locations].map(([k, r]) => [k, substituteTokens(r, tokens), `location [${k}]`]),
        ];
        const { starts, unknown } = handRuleStartsOf(world, []);
        expect(checkHandRuleRoom(payload, exported, { starts, unknownArrival: unknown }))
            .toEqual({ verdict: 'verified', detail: '768 inventories × 1 start(s)', states: 3801, inventories: 768 });
    }, 180_000);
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
    it('past the door: the export goes through with the hand rule UNUSED (the traps derive), on every machine', () => {
        const record = { library: oneRoomLibrary('l16', copy()), overlay: emptyMazeOverlay() };
        // ⛓ no clock (lab-maze-export-worker): on a slow machine this room was refused by the 10 s budget; never now
        const out = deriveExportAtlasOf(record, {}, {});
        expect(out.derivation.refused ?? null).toBeNull();
        expect(out.derivation.handRules).toEqual([]);
        expect(out.derivation.notes.map((n) => n.kind)).toContain('hand_rule_unused');
    }, 180_000);
    it('and the export\'s own analysis of its projection (traps covered) refuses by the engine\'s 200,000-state sentence', () => {
        expect(refusalOf(() => engineRulesOf(projectHandRules(copy()).payload, { room: 'l16' })))
            .toMatch(/exceeded 200000 states/);
    }, 180_000);
});
