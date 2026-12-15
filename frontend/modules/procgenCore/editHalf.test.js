/**
 * editHalf — the contract's refusals, each by name (content sets C0), over a small fake engine and table.
 */

import { describe, expect, it } from 'vitest';

import { ConceptContractError } from './concepts.js';
import {
    EDIT_SLOTS, EditHalfContractError, LINK_ROLES, MODULE_SLOTS, assertEditHalf, containerOf, featuresInPayload, featuresOfRecord, recordsOf,
} from './editHalf.js';

const CONCEPTS = { gate: { kind: 'obstacle' }, lift: { kind: 'passage' }, lever: { kind: 'mechanism' } };
const ENGINE = { tileLib: { cell: {}, lever: {} }, exports: { checkGates: () => {}, pullLever: () => {} }, runtimes: { clock: { tick: () => {} } } };
const CTX = { concepts: CONCEPTS, engine: ENGINE, derivationKeys: ['gate', 'lift', 'lever'], slotModules: { gateFormat: { writeGate: () => {} } } };
/** ⛓ A filled slot (C0-FMT): `{modules: {<module>: [<export>, …]}}` + the slot's own keys. */
const FILLED = { format: { modules: { gateFormat: ['writeGate'] }, schemaField: 'gates' }, pending: { tool: 'F3', ops: 'F3', draw: 'F2' } };

const half = (over = {}) => ({
    fields: [{ lib: 'obstacleLib', keys: ['opens'], match: (e) => e.kind === 'gate' }],
    primitive: { tile: 'cell', exports: ['checkGates'] },
    linkRole: null,
    claimsCells: false,
    tool: null, ops: [], draw: null, format: null,
    pending: { tool: 'F3', ops: 'F3', draw: 'F2', format: 'F1' },
    derivation: 'gate',
    ...over,
});
const GOOD = {
    gate: half(),
    lift: half({ fields: [{ field: 'lifts', keys: ['x', 'y', 'to'] }], claimsCells: true, derivation: 'lift' }),
    lever: half({ fields: [{ field: 'levers', keys: ['x', 'y'] }], primitive: { tile: 'lever', exports: ['pullLever'] }, linkRole: 'presser', claimsCells: true, derivation: 'lever' }),
};

describe('the contract', () => {
    it('accepts a well-formed set', () => {
        expect(assertEditHalf(GOOD, CTX)).toBe(GOOD);
        expect(LINK_ROLES).toEqual(['presser', 'responder', 'both']);
        expect(Object.keys(EDIT_SLOTS)).toEqual(['tool', 'ops', 'draw', 'format']);
        expect(MODULE_SLOTS).toEqual(['tool', 'draw', 'format']);
    });

    it('accepts a filled slot whose modules and exports resolve in the injected slotModules', () => {
        const halves = { ...GOOD, gate: half(FILLED) };
        expect(assertEditHalf(halves, CTX)).toBe(halves);
    });

    it('its error is a ConceptContractError', () => {
        expect(new EditHalfContractError('x')).toBeInstanceOf(ConceptContractError);
    });

    /** ⛓ Mutation reds — one per refusal kind; each must name what is wrong. */
    it.each([
        ['an unknown concept', { ...GOOD, dragon: half() }, /the edit half of "dragon" names a concept no table holds/],
        ['no fields', { ...GOOD, gate: half({ fields: [] }) }, /declares no `fields`/],
        ['both field and lib', { ...GOOD, gate: half({ fields: [{ field: 'a', lib: 'b', keys: ['k'] }] }) }, /exactly one of `field` or `lib`/],
        ['a key named twice', { ...GOOD, gate: half({ fields: [{ lib: 'obstacleLib', keys: ['k', 'k'] }] }) }, /names a key twice/],
        ['a non-function match', { ...GOOD, gate: half({ fields: [{ lib: 'obstacleLib', keys: ['k'], match: 'gate' }] }) }, /`match` is not a function/],
        ['a tile primitive the engine lacks', { ...GOOD, gate: half({ primitive: { tile: 'conveyor', exports: [] } }) }, /the tile primitive "conveyor", which the engine's tile library does not hold/],
        ['an export the engine lacks', { ...GOOD, gate: half({ primitive: { tile: 'cell', exports: ['checkGatez'] } }) }, /the engine export "checkGatez", which the engine does not export/],
        ['a runtime not supplied', { ...GOOD, gate: half({ primitive: { tile: null, exports: [], runtime: { module: 'weather', exports: ['rain'] } } }) }, /the runtime module "weather", which was not supplied/],
        ['no primitive and no reason', { ...GOOD, gate: half({ primitive: { tile: null, exports: [] } }) }, /names no primitive and gives no `primitive.none` reason/],
        ['an unknown link role', { ...GOOD, gate: half({ linkRole: 'switch' }) }, /declares link role "switch"/],
        ['a non-boolean claimsCells', { ...GOOD, gate: half({ claimsCells: 'yes' }) }, /`claimsCells` is not a boolean/],
        ['an empty slot with no owner', { ...GOOD, gate: half({ pending: { tool: 'F3', ops: 'F3', draw: 'F2' } }) }, /`format` is empty and `pending.format` names no slice/],
        ['a slot declared and pending', { ...GOOD, gate: half({ tool: { id: 'gate' } }) }, /`tool` is declared AND pending/],
        ['a slot missing', { ...GOOD, gate: (() => { const h = half(); delete h.draw; return h; })() }, /does not declare its `draw` slot/],
        ['a pending non-slot', { ...GOOD, gate: half({ pending: { tool: 'F3', ops: 'F3', draw: 'F2', format: 'F1', sound: 'F9' } }) }, /`pending` names "sound", which is not an editor slot/],
        ['a filled slot with no modules', { ...GOOD, gate: half({ ...FILLED, format: { schemaField: 'gates' } }) }, /`format` is declared but names no `modules`/],
        ['a filled slot whose module lists no exports', { ...GOOD, gate: half({ ...FILLED, format: { modules: { gateFormat: [] } } }) }, /names the module "gateFormat" with no list of export names/],
        ['a filled slot whose module was not supplied', { ...GOOD, gate: half({ ...FILLED, format: { modules: { gateWriter: ['writeGate'] } } }) }, /names the module "gateWriter", which was not supplied/],
        ['a filled slot whose export does not resolve', { ...GOOD, gate: half({ ...FILLED, format: { modules: { gateFormat: ['writeGatez'] } } }) }, /names "writeGatez" of the module "gateFormat", which it does not export/],
        ['a filled draw slot that does not resolve', { ...GOOD, gate: half({ draw: { modules: { gateDraw: ['drawGate'] } }, pending: { tool: 'F3', ops: 'F3', format: 'F1' } }) }, /`draw` names the module "gateDraw", which was not supplied/],
        ['a derivation row the table lacks', { ...GOOD, gate: half({ derivation: 'portcullis' }) }, /derivation row "portcullis", which the derivation-status table does not hold/],
        ['two unconditional owners of one record key', { ...GOOD, lever: half({ fields: [{ field: 'lifts', keys: ['to'] }], derivation: 'lever' }) }, /"lift" and "lever" both claim field `lifts` key `to` with no `match`/],
    ])('refuses %s', (_what, halves, why) => {
        expect(() => assertEditHalf(halves, CTX)).toThrow(EditHalfContractError);
        expect(() => assertEditHalf(halves, CTX)).toThrow(why);
    });
});

describe('reading a payload through the halves', () => {
    const payload = {
        lifts: [{ x: 1, y: 1, to: 'r2' }],
        obstacleLib: { a: { kind: 'gate', opens: 'N' }, b: { kind: 'wall' } },
    };
    it('featuresInPayload finds a feature by its fields and match, in the halves\' order', () => {
        expect(featuresInPayload(GOOD, payload)).toEqual(['gate', 'lift']);
        expect(featuresInPayload(GOOD, { obstacleLib: { b: { kind: 'wall' } } })).toEqual([]);
    });
    it('featuresOfRecord names the features one record belongs to', () => {
        expect(featuresOfRecord(GOOD, { kind: 'lib', name: 'obstacleLib' }, { kind: 'gate' })).toEqual(['gate']);
        expect(featuresOfRecord(GOOD, { lib: 'obstacleLib' }, { kind: 'wall' })).toEqual([]);
        expect(featuresOfRecord(GOOD, { field: 'levers' }, { x: 0, y: 0 })).toEqual(['lever']);
    });
    it('containers: a list field or a library\'s values', () => {
        expect(containerOf({ field: 'lifts' })).toEqual({ kind: 'field', name: 'lifts' });
        expect(recordsOf(payload, { kind: 'lib', name: 'obstacleLib' }).length).toBe(2);
        expect(recordsOf(payload, { kind: 'field', name: 'nope' })).toEqual([]);
    });
});
