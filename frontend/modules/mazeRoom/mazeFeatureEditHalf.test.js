/**
 * mazeFeatureEditHalf — the maze's edit half, held to the contract, the engine, the committed rooms and the closure
 * (content sets C0).
 *
 *   contract   `assertEditHalf` passes over the real concept table, the REAL engine exports and tile library, the
 *              play-time `hazardRuntime`, and the derivation table's keys (design-11's condition 4: every named
 *              primitive resolves).
 *   census     the record keys the edit half + `MAZE_BASE_PAYLOAD_FIELDS` declare EQUAL the keys the 126 committed
 *              Seedling-derived rooms carry, both directions, measured from the presets at test time.
 *   cells      a feature that claims cells has every cell of its records off the free-cell list; one that does not
 *              names none.
 *   links      every presser / responder the link wires find in the corpus belongs to a feature declaring that role.
 *   closure    no engine-closure file is one of C0's modules or imports one (design-11's conditions 1–2).
 */

import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import * as ENGINE from './mazeRoomEngine.js';
import { MAZE_TILE_LIB } from './tileSpike/tileStep.js';
import * as HAZARD_RUNTIME from '../shared/procgen/contentModules/hazardRuntime.js';
import { allConcepts } from '../procgenCore/featureConcepts.js';
import { EditHalfContractError, assertEditHalf, containerOf, featuresOfRecord, recordsOf } from '../procgenCore/editHalf.js';
import { DERIVATION_FEATURES } from './mazeDerivationStatus.js';
import { MAZE_BASE_PAYLOAD_FIELDS, MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS, MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import { freeFloorCells } from './mazeThings.js';
import { linkGroups } from './mazeLinks.js';
import { seedlingDerivedRooms } from './mazeFeatureCensus.testkit.js';
import { ENGINE_ROOT, importClosure } from '../../../scripts/procgen/seedlingDerivedRuleTable.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');

export const MAZE_EDIT_CTX = Object.freeze({
    concepts: allConcepts(),
    engine: { tileLib: MAZE_TILE_LIB, exports: ENGINE, runtimes: { hazardRuntime: HAZARD_RUNTIME } },
    derivationKeys: DERIVATION_FEATURES,
});

const ROOMS = seedlingDerivedRooms();

/** The (container → record keys) a set of rooms carries, and the top-level fields that are not record containers. */
function measuredKeys(rooms) {
    const keys = new Map();
    const opaque = new Set();
    for (const pp of rooms) {
        for (const [name, v] of Object.entries(pp)) {
            const isList = Array.isArray(v) && v.every((e) => e && typeof e === 'object' && !Array.isArray(e));
            const isLib = /Lib$|_lib$/.test(name) && v && typeof v === 'object' && !Array.isArray(v);
            if (!isList && !isLib) { opaque.add(name); continue; }
            const kind = isList ? 'field' : 'lib';
            const id = `${kind}:${name}`;
            if (!keys.has(id)) keys.set(id, new Set());
            for (const r of isList ? v : Object.values(v)) for (const k of Object.keys(r)) keys.get(id).add(k);
        }
    }
    return { keys, opaque };
}

/** The (container → record keys) the edit half + the base fields declare. */
function declaredKeys(halves, base) {
    const keys = new Map();
    for (const c of [...base.records, ...Object.values(halves).flatMap((h) => h.fields)]) {
        const { kind, name } = containerOf(c);
        const id = `${kind}:${name}`;
        if (!keys.has(id)) keys.set(id, new Set());
        for (const k of c.keys) keys.get(id).add(k);
    }
    return keys;
}

/**
 * ⛓ The census diff, both directions: `undeclared` = carried by the rooms, declared by nobody; `unwritten` = declared,
 * carried by no room (the containers in `absent` excepted: declared from the engine, absent from the census).
 */
export function censusDiff(halves, base, rooms, absent) {
    const m = measuredKeys(rooms);
    const d = declaredKeys(halves, base);
    const undeclared = [];
    const unwritten = [];
    for (const [id, ks] of m.keys) for (const k of ks) if (!d.get(id)?.has(k)) undeclared.push(`${id}.${k}`);
    for (const [id, ks] of d) {
        if (absent.includes(id.split(':')[1])) {
            if (m.keys.has(id)) unwritten.push(`${id} is declared absent from the census and IS carried`);
            continue;
        }
        for (const k of ks) if (!m.keys.get(id)?.has(k)) unwritten.push(`${id}.${k}`);
    }
    for (const f of m.opaque) if (!base.opaque.includes(f)) undeclared.push(`opaque:${f}`);
    for (const f of base.opaque) if (!m.opaque.has(f)) unwritten.push(`opaque:${f}`);
    return { undeclared: undeclared.sort(), unwritten: unwritten.sort() };
}

describe('the contract', () => {
    it('the maze edit half passes assertEditHalf against the real engine, runtime and tables', () => {
        expect(() => assertEditHalf(MAZE_FEATURE_REALISATIONS, MAZE_EDIT_CTX)).not.toThrow();
    });

    it('covers every feature concept, and nothing else', () => {
        const featureIds = Object.keys(allConcepts()).filter((id) => !['sword', 'swim', 'guardian', 'water', 'key', 'door'].includes(id));
        expect(Object.keys(MAZE_FEATURE_REALISATIONS).sort()).toEqual(featureIds.sort());
    });

    it('C0 declares and migrates nothing: every editor slot is empty and owned by a later slice', () => {
        for (const [id, h] of Object.entries(MAZE_FEATURE_REALISATIONS)) {
            expect([h.tool, h.ops, h.draw, h.format], id).toEqual([null, [], null, null]);
            expect(Object.keys(h.pending).sort(), id).toEqual(['draw', 'format', 'ops', 'tool']);
        }
    });

    it('a primitive that does not resolve is refused by name (mutation)', () => {
        const bad = { ...MAZE_FEATURE_REALISATIONS, pulser: { ...MAZE_FEATURE_REALISATIONS.pulser, primitive: { tile: 'pulser', exports: ['checkPulserz'] } } };
        expect(() => assertEditHalf(bad, MAZE_EDIT_CTX)).toThrow(/names the engine export "checkPulserz", which the engine does not export/);
        const badRt = { ...MAZE_FEATURE_REALISATIONS, moving_hazard: { ...MAZE_FEATURE_REALISATIONS.moving_hazard, primitive: { tile: null, exports: [], runtime: { module: 'hazardRuntime', exports: ['waitItOut'] } } } };
        expect(() => assertEditHalf(badRt, MAZE_EDIT_CTX)).toThrow(EditHalfContractError);
        expect(() => assertEditHalf(badRt, MAZE_EDIT_CTX)).toThrow(/"waitItOut" of the runtime "hazardRuntime"/);
    });
});

describe('the census: the record keys of the committed Seedling-derived rooms, exactly', () => {
    it('reads the Seedling-derived rooms from the committed presets', () => expect(ROOMS.length).toBe(126));

    it('declared == carried, both directions', () => {
        expect(censusDiff(MAZE_FEATURE_REALISATIONS, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS))
            .toEqual({ undeclared: [], unwritten: [] });
    });

    it('fails both ways under mutation', () => {
        const dropped = { ...MAZE_FEATURE_REALISATIONS, lava_pull: { ...MAZE_FEATURE_REALISATIONS.lava_pull, fields: [{ field: 'pulls', keys: ['x', 'y', 'from', 'gate', 'passes', 'range'] }, MAZE_FEATURE_REALISATIONS.lava_pull.fields[1]] } };
        expect(censusDiff(dropped, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS).undeclared).toEqual(['field:pulls.yields']);
        const added = { ...MAZE_FEATURE_REALISATIONS, block_sink: { ...MAZE_FEATURE_REALISATIONS.block_sink, fields: [{ field: 'block_sinks', keys: ['x', 'y', 'depth'] }] } };
        expect(censusDiff(added, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS).unwritten).toEqual(['field:block_sinks.depth']);
        expect(censusDiff(MAZE_FEATURE_REALISATIONS, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, []).unwritten)
            .toEqual(['field:hazards.cycleLength', 'field:hazards.length', 'field:hazards.shape', 'field:hazards.tiles',
                'field:pulsers.reach', 'field:pulsers.token', 'field:pulsers.x', 'field:pulsers.y']);
    });

    it('every edit half matches at least one record in the census, but for the two declared absent', () => {
        const unmatched = Object.entries(MAZE_FEATURE_REALISATIONS).filter(([, h]) => !ROOMS.some((pp) => h.fields
            .some((c) => recordsOf(pp, containerOf(c)).some((r) => !c.match || c.match(r))))).map(([id]) => id);
        expect(unmatched.sort()).toEqual(['moving_hazard', 'pulser']);
    });
});

describe('cells: the free-cell list (structural) agrees with `claimsCells`', () => {
    const cellsIn = (v, out = new Set()) => {
        if (Array.isArray(v)) { v.forEach((x) => cellsIn(x, out)); return out; }
        if (typeof v === 'string') { if (/^\d+,\d+$/.test(v)) out.add(v); return out; }
        if (!v || typeof v !== 'object') return out;
        if (Number.isInteger(v.x) && Number.isInteger(v.y)) out.add(`${v.x},${v.y}`);
        for (const x of Object.values(v)) cellsIn(x, out);
        return out;
    };
    it('a cell-claiming feature\'s cells are never free; a non-claiming feature\'s records name none', () => {
        for (const [id, h] of Object.entries(MAZE_FEATURE_REALISATIONS)) {
            for (const pp of ROOMS) {
                const recs = h.fields.flatMap((c) => recordsOf(pp, containerOf(c)).filter((r) => !c.match || c.match(r))
                    .map((r) => Object.fromEntries(c.keys.filter((k) => k in r).map((k) => [k, r[k]]))));
                if (!recs.length) continue;
                const cells = cellsIn(recs);
                if (!h.claimsCells) { expect([...cells], `${id} in L${pp.level}`).toEqual([]); continue; }
                const free = new Set(freeFloorCells(pp).map((c) => `${c.x},${c.y}`));
                expect([...cells].filter((c) => free.has(c)), `${id} in L${pp.level}`).toEqual([]);
            }
        }
    });
});

describe('link wires: every presser and responder belongs to a feature declaring that role', () => {
    it('declared roles: who presses, who responds, and the two that do both', () => {
        const byRole = {};
        for (const [id, h] of Object.entries(MAZE_FEATURE_REALISATIONS)) if (h.linkRole) (byRole[h.linkRole] ??= []).push(id);
        expect(byRole).toEqual({
            responder: ['held_door', 'arrow_trap', 'pulser'], both: ['light_pole', 'rope'], presser: ['button', 'latching_button'],
        });
    });

    it('over the corpus', () => {
        const wrong = [];
        let seen = 0;
        for (const pp of ROOMS) {
            const world = ENGINE.deserializeMazeWorld(pp);
            for (const g of linkGroups(world)) {
                for (const [role, list] of [['presser', g.pressers], ['responder', g.responders]]) {
                    for (const p of list) {
                        seen++;
                        const candidates = [
                            [{ kind: 'lib', name: 'buttonLib' }, pp.buttonLib?.[p.id]],
                            [{ kind: 'lib', name: 'obstacleLib' }, pp.obstacleLib?.[p.id]],
                            [{ kind: 'lib', name: 'trapLib' }, pp.trapLib?.[p.id]],
                            [{ kind: 'field', name: 'traps' }, (pp.traps ?? []).find((t) => t.id === p.id)],
                            [{ kind: 'field', name: 'pulsers' }, (pp.pulsers ?? []).find((t) => t.x === p.x && t.y === p.y)],
                        ].filter(([, r]) => r);
                        const roles = candidates.flatMap(([c, r]) => featuresOfRecord(MAZE_FEATURE_REALISATIONS, c, r))
                            .map((f) => MAZE_FEATURE_REALISATIONS[f].linkRole);
                        if (!roles.includes(role) && !roles.includes('both')) wrong.push(`L${pp.level} ${role} ${p.kind} ${p.id}`);
                    }
                }
            }
        }
        expect(seen).toBeGreaterThan(0);
        expect(wrong).toEqual([]);
    });
});

describe('the closure (design-11: no reverse import, no side effects into closure state)', () => {
    const C0_MODULES = [
        'frontend/modules/procgenCore/featureConcepts.js',
        'frontend/modules/procgenCore/editHalf.js',
        'frontend/modules/mazeRoom/mazeFeatureEditHalf.js',
        'frontend/modules/mazeRoom/mazeDerivationStatus.js',
        'frontend/modules/seedlingDemo/featureLabels.js',
    ];
    it('no C0 module is in the engine closure', () => {
        const closure = importClosure(ENGINE_ROOT);
        // ⛓ tile-k-bprime-lure: 42 -> 43 — mazeRoom/tileSpike/gateQuotient.js (M2, the gate-quotient memo key) joins the
        //   engine closure through deriveLevelWorldLogic.js; it is not a C0 module (the filter below still reads []).
        expect(closure.length).toBe(43);
        expect(closure.filter((f) => C0_MODULES.includes(f))).toEqual([]);
    });

    it('the edit half is plain data: it imports nothing', () => {
        const src = readFileSync(join(HERE, 'mazeFeatureEditHalf.js'), 'utf8');
        expect(src).not.toMatch(/^\s*import\s/m);
    });

    it('the registry entry carries it as `featureRealisations`', () => {
        expect(substrateRegistryEntry.featureRealisations).toBe(MAZE_FEATURE_REALISATIONS);
        expect(relative(REPO, join(HERE, 'mazeRoomLibrary.js'))).not.toBe('');
        expect(importClosure(ENGINE_ROOT)).not.toContain('frontend/modules/mazeRoom/mazeRoomLibrary.js');
    });
});
