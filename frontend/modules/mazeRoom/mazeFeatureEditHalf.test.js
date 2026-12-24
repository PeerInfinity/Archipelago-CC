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
import * as MAZE_LIBRARY_ENTRY from './mazeLibraryEntry.js';
import * as REGION_LIBRARY_VALIDATOR from '../procgenPipeline/regionLibraryValidator.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import * as MAZE_ROOM_RENDER from './mazeRoomRender.js';
import * as MAZE_HAZARD_FEATURES from './mazeHazardFeatures.js';
import * as MAZE_LAB_RULE_LOCK_TOOLS from './mazeLabRuleLockTools.js';
import * as MAZE_RULE_LOCKS from './mazeRuleLocks.js';
import * as MAZE_LAB_HAZARD_TOOLS from './mazeLabHazardTools.js';
import * as MAZE_PRESS_REFUSAL from './mazePressRefusal.js';
import * as MAZE_LAB_FEATURE_DRAW from './mazeLabFeatureDraw.js';
import * as MAZE_LAB_FEATURE_TOOLS from './mazeLabFeatureTools.js';
import * as MAZE_LAB_STRIKE_TOOLS from './mazeLabStrikeTools.js';
import * as MAZE_LAB_MECHANISM_TOOLS from './mazeLabMechanismTools.js';
import * as MAZE_LAB_MOVING_HAZARD_TOOL from './mazeLabMovingHazardTool.js';
import * as MAZE_HAZARD_RULE from './mazeHazardRule.js';
import { MOVING_HAZARD_OPS } from './mazeMovingHazards.js';
import * as MAZE_MECHANISMS from './mazeMechanisms.js';
import * as MAZE_STRIKE_FEATURES from './mazeStrikeFeatures.js';
import { EDIT_OPS } from './mazeRoomEditor.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');

export const MAZE_EDIT_CTX = Object.freeze({
    concepts: allConcepts(),
    engine: { tileLib: MAZE_TILE_LIB, exports: ENGINE, runtimes: { hazardRuntime: HAZARD_RUNTIME } },
    derivationKeys: DERIVATION_FEATURES,
    /* ⛓ C0-FMT: the code a filled editor slot names (F1's interior-exit format; DRAW-FILL-1's draws, from F2; F4's and F5's tools and formats). */
    slotModules: {
        mazeLibraryEntry: MAZE_LIBRARY_ENTRY, regionLibraryValidator: REGION_LIBRARY_VALIDATOR,
        mazeRoomRender: MAZE_ROOM_RENDER, mazeLabFeatureDraw: MAZE_LAB_FEATURE_DRAW,
        mazeRoomEngine: ENGINE, mazeStrikeFeatures: MAZE_STRIKE_FEATURES,
        mazeLabFeatureTools: MAZE_LAB_FEATURE_TOOLS, mazeLabStrikeTools: MAZE_LAB_STRIKE_TOOLS,
        mazeMechanisms: MAZE_MECHANISMS, mazeLabMechanismTools: MAZE_LAB_MECHANISM_TOOLS,
        mazeHazardFeatures: MAZE_HAZARD_FEATURES, mazeLabHazardTools: MAZE_LAB_HAZARD_TOOLS, mazePressRefusal: MAZE_PRESS_REFUSAL,
        mazeLabMovingHazardTool: MAZE_LAB_MOVING_HAZARD_TOOL, mazeHazardRule: MAZE_HAZARD_RULE,
        mazeRuleLocks: MAZE_RULE_LOCKS, mazeLabRuleLockTools: MAZE_LAB_RULE_LOCK_TOOLS,
    },
});

const ROOMS = seedlingDerivedRooms();
/** The features the lab has a tool for: F3's two, F4's five, F5's six, F6's two, F8's one, and the moving hazard. */
const TOOLED = ['interior_exit', 'entry_gate', 'breakable_rock', 'light_pole', 'rope', 'strike_action', 'block_kind',
    'button', 'latching_button', 'held_door', 'one_sided_lock', 'arrow_trap', 'pulser', 'block_sink', 'lava_pull', 'rule_gate', 'moving_hazard'];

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

    it('the filled slots: interior_exit.format (F1), every draw (DRAW-FILL-1, from F2), and the tool, ops and format of the features in TOOLED; every other slot is empty and owned by a later slice', () => {
        const filled = [];
        for (const [id, h] of Object.entries(MAZE_FEATURE_REALISATIONS)) {
            for (const slot of ['tool', 'ops', 'draw', 'format']) {
                const empty = slot === 'ops' ? h[slot].length === 0 : h[slot] === null;
                if (!empty) { filled.push(`${id}.${slot}`); continue; }
                expect(h.pending[slot], `${id}.pending.${slot}`).toMatch(/^F\d+$/);
            }
            expect(h.pending, id).not.toHaveProperty('draw');
            expect(h.pending.tool, id).toBe(h.pending.ops);
        }
        expect(filled.sort()).toEqual([...TOOLED.flatMap((id) => [`${id}.tool`, `${id}.ops`, `${id}.format`]), ...Object.keys(MAZE_LAB_FEATURE_DRAW.FEATURE_DRAW).map((id) => `${id}.draw`)].sort());
        expect(MAZE_FEATURE_REALISATIONS.interior_exit.pending).not.toHaveProperty('format');
    });

    it('⛓ every feature without a tool yet has its format pending on its own tool slice', () => {
        for (const [id, h] of Object.entries(MAZE_FEATURE_REALISATIONS)) {
            if (TOOLED.includes(id)) continue;
            expect(h.pending.format, id).toBe(h.pending.tool);
            expect(h.pending.format, id).not.toBe('F1');
        }
    });

    it('⛓ F4: a half\'s ops are the editor\'s, and every op the lab\'s feature tools build is some half\'s', () => {
        const claimed = new Set(Object.values(MAZE_FEATURE_REALISATIONS).flatMap((h) => h.ops));
        expect([...claimed].filter((op) => !EDIT_OPS.includes(op))).toEqual([]);
        expect([...claimed].sort()).toEqual([...MAZE_LAB_FEATURE_TOOLS.FEATURE_OPS, ...MAZE_STRIKE_FEATURES.STRIKE_OPS, ...MAZE_MECHANISMS.MECHANISM_OPS, ...MAZE_HAZARD_FEATURES.HAZARD_OPS, ...MAZE_RULE_LOCKS.RULE_LOCK_OPS, ...MOVING_HAZARD_OPS].sort());
    });

    it('a primitive that does not resolve is refused by name (mutation)', () => {
        const bad = { ...MAZE_FEATURE_REALISATIONS, pulser: { ...MAZE_FEATURE_REALISATIONS.pulser, primitive: { tile: 'pulser', exports: ['checkPulserz'] } } };
        expect(() => assertEditHalf(bad, MAZE_EDIT_CTX)).toThrow(/names the engine export "checkPulserz", which the engine does not export/);
        const badRt = { ...MAZE_FEATURE_REALISATIONS, moving_hazard: { ...MAZE_FEATURE_REALISATIONS.moving_hazard, primitive: { tile: null, exports: [], runtime: { module: 'hazardRuntime', exports: ['waitItOut'] } } } };
        expect(() => assertEditHalf(badRt, MAZE_EDIT_CTX)).toThrow(EditHalfContractError);
        expect(() => assertEditHalf(badRt, MAZE_EDIT_CTX)).toThrow(/"waitItOut" of the runtime "hazardRuntime"/);
    });
});

/** ⛓ Declared, absent from the census: the features' two (C0) + the base's `hand_rules` (F7). */
const ABSENT = [...MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS, ...MAZE_BASE_PAYLOAD_FIELDS.absentFromCensus];

describe('the census: the record keys of the committed Seedling-derived rooms, exactly', () => {
    it('reads the Seedling-derived rooms from the committed presets', () => expect(ROOMS.length).toBe(126));

    it('declared == carried, both directions', () => {
        expect(censusDiff(MAZE_FEATURE_REALISATIONS, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, ABSENT))
            .toEqual({ undeclared: [], unwritten: [] });
    });

    it('⛓ F7: `hand_rules` is declared and absent from every preset; a preset carrying one is named (mutation)', () => {
        expect(MAZE_BASE_PAYLOAD_FIELDS.absentFromCensus).toEqual(['hand_rules']);
        expect(MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS).not.toContain('hand_rules');
        const carrying = [{ ...ROOMS[0], hand_rules: [{ id: 'h', at: { x: 0, y: 0 }, opens_from: null, covers: [], rule: { rule: 'True_' } }] }, ...ROOMS.slice(1)];
        expect(censusDiff(MAZE_FEATURE_REALISATIONS, MAZE_BASE_PAYLOAD_FIELDS, carrying, ABSENT).unwritten)
            .toEqual(['field:hand_rules is declared absent from the census and IS carried']);
    });

    it('fails both ways under mutation', () => {
        const dropped = { ...MAZE_FEATURE_REALISATIONS, lava_pull: { ...MAZE_FEATURE_REALISATIONS.lava_pull, fields: [{ field: 'pulls', keys: ['x', 'y', 'from', 'gate', 'passes', 'range'] }, MAZE_FEATURE_REALISATIONS.lava_pull.fields[1]] } };
        expect(censusDiff(dropped, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, ABSENT).undeclared).toEqual(['field:pulls.yields']);
        const added = { ...MAZE_FEATURE_REALISATIONS, block_sink: { ...MAZE_FEATURE_REALISATIONS.block_sink, fields: [{ field: 'block_sinks', keys: ['x', 'y', 'depth'] }] } };
        expect(censusDiff(added, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, ABSENT).unwritten).toEqual(['field:block_sinks.depth']);
        expect(censusDiff(MAZE_FEATURE_REALISATIONS, MAZE_BASE_PAYLOAD_FIELDS, ROOMS, []).unwritten)
            .toEqual(['field:hand_rules.at', 'field:hand_rules.checked', 'field:hand_rules.covers', 'field:hand_rules.id',
                'field:hand_rules.opens_from', 'field:hand_rules.rule',
                'field:hazards.cycleLength', 'field:hazards.length', 'field:hazards.shape', 'field:hazards.tiles',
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

/**
 * ⛓⛓ C0-FMT — `interior_exit.format` names what lab slice F1 built, and the names are the real thing: the contract
 * resolves the modules/exports (above); here the `schemaField` is a region-library entry property of the schema, and
 * it is the key the CAPTURE writes for a room with one interior exit (the writer round trip), which the entry's
 * content check then accepts.
 */
describe('⛓⛓ the interior-exit format (F1) is what F1 writes', () => {
    const FORMAT = MAZE_FEATURE_REALISATIONS.interior_exit.format;
    const SCHEMA = JSON.parse(readFileSync(join(REPO, 'frontend/schema/region-library.schema.json'), 'utf8'));
    const ENTRY_PROPS = SCHEMA.properties.entries.items.properties;
    const captureOneInterior = () => {
        const payload = {
            ...MAZE_LIBRARY_ENTRY.blankTileGridLibraryEntry({ width: 6, height: 6 }, { createWorld: ENGINE.createWorld, serialize: serializeMazeWorld, extract: ENGINE.extractPathsAndObstacles }),
            exits: [{ exit_id: 'tp', x: 2, y: 2, side: null, exitName: 'tp', targetRegion: null, targetExitId: null, isBackExit: false, isTeleporter: true }],
        };
        const region = { region_id: 'c0fmt', playable_payload: ENGINE.deserializeMazeWorld(payload) };
        return MAZE_LIBRARY_ENTRY.captureTileGridLibraryEntry(region, {}, {
            serialize: serializeMazeWorld, extract: ENGINE.extractPathsAndObstacles, substrate: 'maze',
        });
    };
    const formatRed = (format, entry, props) => {
        const why = [];
        if (!Object.prototype.hasOwnProperty.call(props, format.schemaField)) why.push(`schema lacks ${format.schemaField}`);
        if (entry[format.schemaField] !== 1) why.push(`capture does not write ${format.schemaField}`);
        return why;
    };

    it('declares the schema field, and the capture of a one-interior-exit room writes it (=1), accepted by the content check', () => {
        expect(FORMAT.schemaField).toBe('interior_exits');
        const entry = captureOneInterior();
        expect(entry.exit_sides).toEqual([]);
        expect(formatRed(FORMAT, entry, ENTRY_PROPS)).toEqual([]);
        expect(MAZE_LIBRARY_ENTRY.validateTileGridLibraryEntry(entry, { deserialize: ENGINE.deserializeMazeWorld }).errors).toEqual([]);
    });

    it('a format naming a field F1 does not write, or the schema lacks, is red (mutation)', () => {
        const entry = captureOneInterior();
        expect(formatRed({ ...FORMAT, schemaField: 'interior_exitz' }, entry, ENTRY_PROPS))
            .toEqual(['schema lacks interior_exitz', 'capture does not write interior_exitz']);
        expect(formatRed({ ...FORMAT, schemaField: 'exit_sides' }, entry, ENTRY_PROPS)).toEqual(['capture does not write exit_sides']);
    });

    it('a format export or module that does not resolve, or a filled format left pending, is refused by name (mutation)', () => {
        const ie = MAZE_FEATURE_REALISATIONS.interior_exit;
        const withFormat = (format, pending = ie.pending) => ({ ...MAZE_FEATURE_REALISATIONS, interior_exit: { ...ie, format, pending } });
        expect(() => assertEditHalf(withFormat({ ...FORMAT, modules: { ...FORMAT.modules, mazeLibraryEntry: ['captureTileGridLibraryEntryz'] } }), MAZE_EDIT_CTX))
            .toThrow(/names "captureTileGridLibraryEntryz" of the module "mazeLibraryEntry", which it does not export/);
        expect(() => assertEditHalf(withFormat({ ...FORMAT, modules: { regionLibraryWriter: ['write'] } }), MAZE_EDIT_CTX))
            .toThrow(/names the module "regionLibraryWriter", which was not supplied/);
        expect(() => assertEditHalf(withFormat(FORMAT, { ...ie.pending, format: 'F1' }), MAZE_EDIT_CTX))
            .toThrow(/`format` is declared AND pending/);
        expect(() => assertEditHalf(withFormat({ schemaField: 'interior_exits' }), MAZE_EDIT_CTX))
            .toThrow(/`format` is declared but names no `modules`/);
    });
});

/**
 * ⛓⛓ DRAW-FILL-1 — **EVERY `draw` SLOT IS F2's `FEATURE_DRAW` ROW, BOTH WAYS** (same ids, same function), so the two
 * tables cannot drift. A row `{by: 'drawWorld'}` is `mazeRoomRender.drawWorld`; `{by: '<export>'}` is that export of
 * `mazeLabFeatureDraw`, drawn by the lab-only pass `drawLabFeatures` (whose readout names the feature); `{reason}` is a
 * feature drawn on no cell: its slot says `onCell: false` and names the export the reason says shows it instead.
 * Reads FEATURE_DRAW's ids and functions only (never the module's colours or export list).
 */
const LAB_PASS = 'drawLabFeatures';
const DRAW_NS = { mazeRoomRender: MAZE_ROOM_RENDER, mazeLabFeatureDraw: MAZE_LAB_FEATURE_DRAW };

/** The reds between the halves' `draw` slots and a FEATURE_DRAW table; `[]` when they agree. */
function drawSlotReds(halves, featureDraw, ns = DRAW_NS) {
    const reds = [];
    const filled = Object.keys(halves).filter((id) => halves[id].draw !== null);
    for (const id of filled) if (!Object.prototype.hasOwnProperty.call(featureDraw, id)) reds.push(`${id}: a draw slot with no FEATURE_DRAW row`);
    for (const id of Object.keys(featureDraw)) if (!filled.includes(id)) reds.push(`${id}: a FEATURE_DRAW row with no draw slot`);
    const labReadout = Object.keys(ns.mazeLabFeatureDraw[LAB_PASS]({ save() {}, restore() {}, beginPath() {}, stroke() {} },
        { width: 0, height: 0 }, { tilePx: 8 }));
    for (const id of filled.filter((i) => Object.prototype.hasOwnProperty.call(featureDraw, i))) {
        const row = featureDraw[id];
        const slot = halves[id].draw;
        const [[mod, names], ...more] = Object.entries(slot.modules);
        if (more.length) reds.push(`${id}: the draw slot names more than one module`);
        const fn = ns[mod]?.[names[0]];
        if (row.reason !== undefined) {
            if (slot.onCell !== false) reds.push(`${id}: FEATURE_DRAW draws it on no cell, the slot does not say onCell: false`);
            if (!row.reason.includes(names[0]) || names.length !== 1) reds.push(`${id}: the slot's ${names.join(', ')} is not the export the reason names`);
            continue;
        }
        if (slot.onCell !== undefined) reds.push(`${id}: FEATURE_DRAW draws it, the slot says onCell: ${slot.onCell}`);
        const want = row.by === 'drawWorld' ? ns.mazeRoomRender.drawWorld : ns.mazeLabFeatureDraw[row.by];
        if (typeof want !== 'function' || fn !== want) reds.push(`${id}: the slot draws with ${mod}.${names[0]}, FEATURE_DRAW with ${row.by}`);
        const lab = mod === 'mazeLabFeatureDraw';
        if (lab && (names.length !== 2 || names[1] !== LAB_PASS || !labReadout.includes(id))) {
            reds.push(`${id}: a lab draw must name [${row.by}, ${LAB_PASS}] and ${LAB_PASS}'s readout must carry it`);
        }
        if (!lab && names.length !== 1) reds.push(`${id}: a drawWorld slot names more than drawWorld`);
    }
    return reds;
}

describe('⛓⛓ the draw slots are F2\'s FEATURE_DRAW, both ways (DRAW-FILL-1)', () => {
    const { FEATURE_DRAW } = MAZE_LAB_FEATURE_DRAW;

    it('every half\'s draw slot is its FEATURE_DRAW row: same ids, same function', () => {
        expect(drawSlotReds(MAZE_FEATURE_REALISATIONS, FEATURE_DRAW)).toEqual([]);
        const counts = {};
        for (const row of Object.values(FEATURE_DRAW)) {
            const k = row.reason !== undefined ? 'reason' : row.by === 'drawWorld' ? 'drawWorld' : 'lab';
            counts[k] = (counts[k] ?? 0) + 1;
        }
        expect(counts.drawWorld + counts.lab + counts.reason).toBe(Object.keys(MAZE_FEATURE_REALISATIONS).length);
    });

    it('a slot pointing at the wrong export is red (mutation)', () => {
        const [id] = Object.entries(FEATURE_DRAW).find(([, r]) => r.by && r.by !== 'drawWorld');
        const h = MAZE_FEATURE_REALISATIONS[id];
        const wrong = { ...MAZE_FEATURE_REALISATIONS, [id]: { ...h, draw: { modules: { mazeLabFeatureDraw: ['drawSharedWorld', LAB_PASS] } } } };
        expect(drawSlotReds(wrong, FEATURE_DRAW)).toEqual([`${id}: the slot draws with mazeLabFeatureDraw.drawSharedWorld, FEATURE_DRAW with ${FEATURE_DRAW[id].by}`]);
    });

    it('a FEATURE_DRAW row with no slot, and a slot with no row, are red (mutation)', () => {
        expect(drawSlotReds(MAZE_FEATURE_REALISATIONS, { ...FEATURE_DRAW, ghost_feature: { by: 'drawWorld' } }))
            .toEqual(['ghost_feature: a FEATURE_DRAW row with no draw slot']);
        const [id] = Object.keys(FEATURE_DRAW);
        const { [id]: _dropped, ...rest } = FEATURE_DRAW;
        expect(drawSlotReds(MAZE_FEATURE_REALISATIONS, rest)).toEqual([`${id}: a draw slot with no FEATURE_DRAW row`]);
    });

    it('pending.draw left on a filled half is refused by the contract (mutation)', () => {
        const [id] = Object.keys(FEATURE_DRAW);
        const h = MAZE_FEATURE_REALISATIONS[id];
        expect(() => assertEditHalf({ ...MAZE_FEATURE_REALISATIONS, [id]: { ...h, pending: { ...h.pending, draw: 'F2' } } }, MAZE_EDIT_CTX))
            .toThrow(/`draw` is declared AND pending/);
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
