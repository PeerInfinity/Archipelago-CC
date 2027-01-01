/**
 * F2 lab-maze-derived-view-copy — a Seedling-derived room opens VIEW-ONLY; its editable copy is made from the ORIGINAL
 * payload, holds every field of it, drops the derived marker (`level`) and keeps `converted_from` as provenance only.
 * Driven over EVERY committed derived room (the 125 rooms whose `playable_payload.level` is an integer), through the
 * REAL loader (`parseRegionLibrary` with the registry's capability check) and the real set adapter.
 * (⚖ the maintainer R5; ⚖ design-13 D13-1..6 and Q2; ⚖ js-35 Q1/Q4 and items 1–9, 2026-12-07.)
 */
import { withoutMemory } from './mazeObstacleMemory.js';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import './mazeRoomLibrary.js'; // the registry's maze entry: the loader's capability check runs as in the app
import { createEditSession } from '../procgenCore/editCore.js';
import { parseRegionLibrary } from '../procgenPipeline/regionLibraryLoader.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import {
    ATLAS_PROVENANCE_FIELDS, COPY_CAPTURE_DEPS, COPY_MARKER, copyFiledSentence, copyInvalidSentence, copyLibraryOf,
    copyLosses, copyNotFiledSentence, copyOpenedHereSentence,
    derivationViewOf, derivedBannerOf, derivedRoomCopyOf, editableCopyPress, isEditableCopy, isLabCapture,
    noOriginalSentence, preF2PayloadOf, pullsSetEqual, unfaithfulCopySentence, viewOnlyKindOf, viewOnlySentence,
} from './mazeDerivedCopy.js';
import { createLibraryEngine } from './mazeLibraryEngine.js';
import { createMemoryBackend } from '../procgenCore/documentLibraryMemory.js';
import { setRecord } from './mazeSetAdapter.js';
import { deriveAtlasOf, deriveExportAtlasOf } from './mazeAtlasDerivation.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { LAB_CAPTURE_DEPS, captureSerialize, captureSerializeCore, namesOnlyExtraction } from './mazeLabCapture.js';
import { captureTileGridLibraryEntry, interiorExitCount } from './mazeLibraryEntry.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import {
    closeRoomSession, createMazeSetAdapter, createSetSession, emptyMazeOverlay, viewOnlyRefusal,
} from './mazeSetAdapter.js';
import { interiorExportRefusal } from './mazeSetLab.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

const bytes = (o) => JSON.stringify(o);
const sidecarsOf = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../presets/${rel}`, import.meta.url)), 'utf8'))
    .preset_sidecars;
/** Every committed derived room, `{preset, region, payload}`, from the two presets that hold them. */
const DERIVED = [
    ['seedling_playthrough_maze', 'seedling_playthrough_maze/AP_1/AP_1_rules.json'],
    ['seedling_atlas_maze', 'seedling_atlas_maze/AP_1/AP_1_rules.json'],
].flatMap(([preset, rel]) => Object.values(sidecarsOf(rel)).flatMap((sc) => Object.entries(sc)
    .filter(([, s]) => s?.substrate === 'maze' && Number.isInteger(s.playable_payload?.level))
    .map(([region, s]) => ({ preset, region, payload: s.playable_payload }))));
const byRegion = (region) => DERIVED.find((r) => r.region === region);

/** ⚖ design-13 Q2 — the rooms whose pull `passes` the engine's emitter writes in canonical order (set-equal). */
const PASSES_REORDERED = ['level_77__r2c0', 'level_78__r0c2', 'level_80__r0c2'];

const labCaptureOf = ({ region, payload }) => mazeRegionRoundTrip.open({ regionId: region, payload },
    { captureDeps: LAB_CAPTURE_DEPS }).session.record.entries[0];
const oneEntryLibrary = (entry, id = 'f2') => stampLibraryIdentity(
    { schema_version: 1, library_id: id, name: `${entry.entry_id} (editable copy)`, entries: [entry] }, id);

describe('⛓⛓ F2 — every committed derived room: view-only, and an editable copy that holds the whole room', () => {
    it('the census: 125 derived rooms (115 + 10; 116 until level94-one-level1 pruned L94\'s strip), every one with interior exits', () => {
        const by = {};
        for (const r of DERIVED) by[r.preset] = (by[r.preset] ?? 0) + 1;
        expect(by).toEqual({ seedling_playthrough_maze: 115, seedling_atlas_maze: 10 });
        expect(DERIVED.every((r) => interiorExitCount(r.payload.exits) > 0)).toBe(true);
    });

    it('a derived room\'s lab capture keeps `level` (view-only as DERIVED); the copy\'s payload IS that capture, minus provenance', () => {
        // a sample through the REAL opener (the block-world search runs here; the whole corpus is `mazeLoadedRoomDoor.slow`)
        for (const region of ['level_4', 'level_62', 'level_67__r3c2', 'level_90', 'level_108__r2c0', 'level_53__r2c2']) {
            const r = byRegion(region);
            const captured = labCaptureOf(r);
            expect(captured.payload.level, region).toBe(r.payload.level);
            expect(viewOnlyKindOf(captured)?.kind, region).toBe('derived');
            const { entry } = derivedRoomCopyOf(r.payload, { regionId: r.region });
            const minus = Object.fromEntries(Object.entries(captured.payload).filter(([k]) => !ATLAS_PROVENANCE_FIELDS.includes(k)));
            expect(bytes(entry.payload), region).toBe(bytes(minus));
        }
    });

    it('every derived room\'s copy is editable, faithful, a fixed point, and loads through the REAL loader', () => {
        const reordered = [];
        const problems = [];
        for (const r of DERIVED) {
            const made = derivedRoomCopyOf(r.payload, { regionId: r.region, mapDocument: 'seedling-map.json' });
            if (!made.ok) { problems.push(`${r.region}: ${made.why} ${bytes(made.losses ?? [])}`); continue; }
            const copy = made.entry;
            // no derived marker; provenance byte-equal; editable
            if ('level' in copy.payload) problems.push(`${r.region}: copy keeps level`);
            if (copy[COPY_MARKER].level !== r.payload.level || copy[COPY_MARKER].region !== r.region) {
                problems.push(`${r.region}: converted_from`);
            }
            for (const k of ATLAS_PROVENANCE_FIELDS.filter((f) => f !== 'level' && f in r.payload)) {
                if (bytes(copy[COPY_MARKER][k]) !== bytes(r.payload[k])) problems.push(`${r.region}: ${k}`);
            }
            if (viewOnlyKindOf(copy) !== null || !isEditableCopy(copy)) problems.push(`${r.region}: copy not editable`);
            if (viewOnlyRefusal(copy, 0) !== null) problems.push(`${r.region}: set adapter holds the copy view-only`);
            // D13-3: every interior exit stays side-null, byte-equal geometry
            if (copy.interior_exits !== interiorExitCount(r.payload.exits) || copy.exit_sides.length !== 0) {
                problems.push(`${r.region}: exits`);
            }
            // faithful to the room without its obstacle-memory marks, which a copy never carries
            if (copyLosses(withoutMemory(r.payload), copy).length !== 0) problems.push(`${r.region}: losses`);
            if (r.payload.pulls && bytes(r.payload.pulls) !== bytes(copy.payload.pulls)) {
                reordered.push(r.region);
                if (!pullsSetEqual(r.payload.pulls, copy.payload.pulls)) problems.push(`${r.region}: pulls`);
            }
            // the REAL loader takes it
            const loaded = parseRegionLibrary(JSON.stringify(oneEntryLibrary(copy)));
            if (loaded.errors.length) problems.push(`${r.region}: ${loaded.errors.join(' | ')}`);
            else if (bytes(loaded.library.entries[0]) !== bytes(copy)) problems.push(`${r.region}: loader moved bytes`);
        }
        expect(problems).toEqual([]);
        expect(reordered.sort()).toEqual(PASSES_REORDERED);
    });

    it('⛔ the view-only key (⚖ design-13 D13-5): a copy marker counts only at ENTRY level, and only without `level`', () => {
        const r = byRegion('level_4');
        const captured = labCaptureOf(r);
        expect(viewOnlyKindOf(captured)).toEqual({ kind: 'derived', level: 4, interiorExits: 2 });
        // a capture made before F2 (no `level`): still view-only, by its interior exits
        const before = { ...captured, payload: Object.fromEntries(Object.entries(captured.payload)
            .filter(([k]) => !ATLAS_PROVENANCE_FIELDS.includes(k))) };
        expect(viewOnlyKindOf(before)?.kind).toBe('interior');
        // the EDIT arm's spelling (`converted_from` inside the PAYLOAD) is not a copy marker
        const payloadLevel = { ...before, payload: { ...before.payload, converted_from: { map_document: 'x', level: 4 } } };
        expect(viewOnlyKindOf(payloadLevel)?.kind).toBe('interior');
        // a malformed marker is not one either
        expect(viewOnlyKindOf({ ...before, [COPY_MARKER]: { level: 'four' } })?.kind).toBe('interior');
        // ⛔ `level` WINS: a forged, well-formed copy marker on a derived payload does not make it editable (⚖ js-35 (3))
        const forged = { ...captured, [COPY_MARKER]: { map_document: 'seedling-map.json', level: 4, edits: 0, region: 'level_4' } };
        expect(isEditableCopy(forged)).toBe(false);
        expect(viewOnlyKindOf(forged)?.kind).toBe('derived');
        expect(viewOnlyRefusal(forged, 0)).toMatch(/VIEW-ONLY/);
        // a room with neither interior exits nor `level`: exactly as before (null)
        const plain = { entry_id: 'p', payload: { exits: [{ exit_id: 'e', x: 0, y: 0, side: 'N' }] } };
        expect(viewOnlyKindOf(plain)).toBe(null);
    });

    it('⛔ the copy refuses rather than drops (⚖ js-35 item 4; ⚖ design-13 Q2 (q2))', () => {
        const r = byRegion('level_67__r3c2');
        const { entry } = derivedRoomCopyOf(r.payload, { regionId: r.region });
        const without = (k) => ({ ...entry, payload: Object.fromEntries(Object.entries(entry.payload).filter(([f]) => f !== k)) });
        expect(copyLosses(r.payload, without('shared_world'))).toEqual(['shared_world']);
        expect(copyLosses(r.payload, without('block_sinks'))).toEqual(['block_sinks']);
        // ⛔ ONLY pull `passes` compare as a set: another list in another order is a byte difference
        const reversed = { ...entry, payload: { ...entry.payload, block_sinks: [...entry.payload.block_sinks].reverse() } };
        expect(copyLosses(r.payload, reversed)).toEqual(['block_sinks≠']);
        // a copy that keeps the derived marker is named
        expect(copyLosses(r.payload, { ...entry, payload: { ...entry.payload, level: 67 } }))
            .toEqual(['level (kept in the payload)']);
        // the provenance must be byte-equal
        expect(copyLosses(r.payload, { ...entry, [COPY_MARKER]: { ...entry[COPY_MARKER], origin: { x: 1, y: 1 } } }))
            .toEqual(['origin≠']);
        // a pull whose passes LOSE a step (a duplicate collapsed / a step dropped) is not set-equal
        const p = byRegion('level_77__r2c0');
        const made = derivedRoomCopyOf(p.payload, { regionId: p.region }).entry;
        const short = made.payload.pulls.map((q, i) => (i === 0 ? { ...q, passes: q.passes.slice(1) } : q));
        expect(pullsSetEqual(p.payload.pulls, short)).toBe(false);
        // only a derived room has a copy
        expect(derivedRoomCopyOf({ ...r.payload, level: undefined }, { regionId: r.region })).toEqual({ ok: false, why: 'not-derived' });
    });

    it('a copy edits with today\'s tools; `converted_from` rides two closes byte-equal; every feature rides too', () => {
        const r = byRegion('level_67__r3c2');
        const { entry } = derivedRoomCopyOf(r.payload, { regionId: r.region });
        const set = createSetSession(createMazeSetAdapter(), { library: oneEntryLibrary(entry), overlay: emptyMazeOverlay() });
        // a floor cell no feature, item, exit or entrance names
        const p = entry.payload;
        const taken = new Set([...p.exits, p.entrance, ...(p.items ?? []), ...(p.blocks ?? []), ...(p.buttons ?? []),
            ...(p.traps ?? []), ...(p.obstacles ?? []), ...(p.block_sinks ?? []), ...(p.entry_gates ?? [])]
            .map((c) => `${c.x},${c.y}`));
        const at = p.tiles.findIndex((t, i) => t === 0 && !taken.has(`${i % p.width},${Math.floor(i / p.width)}`));
        expect(at).toBeGreaterThanOrEqual(0);
        const cell = { x: at % p.width, y: Math.floor(at / p.width) };
        const room = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(set.record().library.entries[0].payload));
        expect(room.apply({ op: 'setTile', ...cell, tile: 'wall' }).ok).toBe(true);
        expect(closeRoomSession(set, room, 0).ok).toBe(true);
        const once = set.record().library.entries[0];
        expect(once.payload.tiles[at]).not.toBe(p.tiles[at]);
        // an unedited close changes nothing
        const again = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(once.payload));
        closeRoomSession(set, again, 0);
        const twice = set.record().library.entries[0];
        expect(bytes(twice)).toBe(bytes(once));
        expect(bytes(twice[COPY_MARKER])).toBe(bytes(entry[COPY_MARKER]));
        expect('level' in twice.payload).toBe(false);
        expect(viewOnlyRefusal(twice, 0)).toBe(null);
        for (const k of ['shared_world', 'entry_gates', 'traps', 'trapLib', 'buttons', 'buttonLib', 'blocks', 'block_lib',
            'block_sinks', 'action_lib'].filter((f) => f in r.payload)) {
            expect(bytes(twice.payload[k]), k).toBe(bytes(r.payload[k]));
        }
        // D13-3: the interior exits are still interior, byte-equal
        expect(bytes(twice.payload.exits.map((e) => [e.exit_id, e.x, e.y, e.side])))
            .toBe(bytes(r.payload.exits.map((e) => [e.exit_id, e.x, e.y, e.side])));
    });

    it('⛔ the ORIGINAL derived room stays view-only in the set adapter: a changing replace-room is refused by name', () => {
        const r = byRegion('level_67__r3c2');
        const captured = labCaptureOf(r);
        const set = createSetSession(createMazeSetAdapter(), { library: oneEntryLibrary(captured), overlay: emptyMazeOverlay() });
        const edited = { ...captured.payload, tiles: captured.payload.tiles.map((t, i) => (i === 0 ? 1 - t : t)) };
        const res = set.apply({ op: 'replace-room', room: 0, payload: edited });
        expect(res.ok).toBe(false);
        expect(res.description).toMatch(/VIEW-ONLY/);
    });

    it('⛔ D13-2: a copy\'s export is refused by F1\'s sentence, unchanged', () => {
        const r = byRegion('level_4');
        const { entry } = derivedRoomCopyOf(r.payload, { regionId: r.region });
        expect(interiorExportRefusal([entry])).toMatch(/cannot be exported: it carries interior exits/);
    });
});

/**
 * ⛓⛓ THE DERIVATION SEES A VIEW-ONLY ROOM AS THE PRE-F2 CAPTURE WROTE IT (⚖ js-35, 2026-12-07). F2's capture keeps a
 * derived room's features for the DRAW; `mazeAtlasDerivation`'s entry points read `derivationViewOf(record)`, so the set
 * REPORT's atlas, the rule targets, the exit-rule check, a world's parts and the export do not move (the base-vs-tip
 * sweeps in the as-built). MUTANT: `derivationViewOf = (r) => r` → the subject row below reds (level_62's export atlas
 * is REFUSED for its shared_world), and so does every byte-equal row.
 */
describe('⛔ F2 — the derivation\'s input for a VIEW-ONLY room is the pre-F2 capture, byte-equal', () => {
    const PRE_F2 = Object.freeze({ serialize: captureSerializeCore, extract: namesOnlyExtraction, substrate: 'maze' });
    const captureWith = (deps, { region, payload }) => captureTileGridLibraryEntry(
        { region_id: region, playable_payload: deserializeMazeWorldWithKinds(JSON.parse(bytes(payload))) },
        { entry_id: region }, deps);
    const recordOf = (entries) => createSetSession(createMazeSetAdapter(), {
        library: { schema_version: 1, library_id: 'f2-view', entries }, overlay: emptyMazeOverlay() }).record();

    it('all 125: the view of the F2 capture = the pre-F2 capture of the ORIGINAL (names-only triple)', () => {
        const moved = [];
        for (const r of DERIVED) {
            const f2 = captureWith(COPY_CAPTURE_DEPS, r);
            const view = derivationViewOf(recordOf([f2])).library.entries[0].payload;
            if (bytes(view) !== bytes(captureWith(PRE_F2, r).payload)) moved.push(r.region);
        }
        expect(moved).toEqual([]);
    });

    it('a sample through the REAL opener (block-world search): the view = the pre-F2 lab capture', () => {
        for (const region of ['level_4', 'level_62', 'level_90', 'level_53__r2c2']) {
            const r = byRegion(region);
            const f2 = labCaptureOf(r);
            const pre = mazeRegionRoundTrip.open({ regionId: region, payload: r.payload },
                { captureDeps: { ...LAB_CAPTURE_DEPS, serialize: captureSerializeCore } }).session.record.entries[0];
            expect(bytes(derivationViewOf(recordOf([f2])).library.entries[0].payload), region).toBe(bytes(pre.payload));
        }
    });

    it('the subject: level_62\'s F2 capture carries shared_world; its export atlas derives as before (not refused)', () => {
        const f2 = labCaptureOf(byRegion('level_62'));
        expect(Object.hasOwn(f2.payload, 'shared_world')).toBe(true);
        const record = recordOf([f2]);
        expect(deriveExportAtlasOf(record).derivation.refused).toBe(null);
        expect(bytes(deriveAtlasOf(record).atlas)).toBe(bytes(deriveAtlasOf(recordOf([{ ...f2,
            payload: preF2PayloadOf(f2.payload, f2.entry_id) }])).atlas));
    });

    it('only VIEW-ONLY rooms are viewed: an editable copy and a record without one pass through AS IS', () => {
        const { entry: copy } = derivedRoomCopyOf(byRegion('level_4').payload, { regionId: 'level_4' });
        const withCopy = recordOf([copy]);
        expect(derivationViewOf(withCopy)).toBe(withCopy);
        const forged = { ...captureWith(COPY_CAPTURE_DEPS, byRegion('level_4')), [COPY_MARKER]: { level: 4 } };
        expect(derivationViewOf(recordOf([forged])).library.entries[0].payload).not.toBe(forged.payload);
    });

    it('⛔ the cache is never served stale: a payload mutated in place after a derivation is viewed afresh (⚖ js-35 (2))', () => {
        const f2 = captureWith(COPY_CAPTURE_DEPS, byRegion('level_4'));
        const payload = JSON.parse(bytes(f2.payload));
        const first = preF2PayloadOf(payload, 'level_4');
        expect(first).not.toBe(payload); // viewed: an F2 capture
        payload.mutated_after_derivation = true; // ⛔ no longer an F2 capture
        expect(preF2PayloadOf(payload, 'level_4')).toBe(payload);
    });

    /** ⛔ MUTANT: drop the fixed-point test in `preF2PayloadOf` → a raw sidecar payload is re-captured, its shared_world
     *  stripped, and level_62 COMPILES through the raw derivation (`mazeExportRefusal.test.js`'s row reds too). */
    it('all 125: a RAW sidecar payload (not an F2 capture) is derived AS IS — the same object', () => {
        const viewed = DERIVED.filter((r) => preF2PayloadOf(r.payload, r.region) !== r.payload).map((r) => r.region);
        expect(viewed).toEqual([]);
    });
});

/**
 * ⛔ THE CAPTURE WRITES NO LAB FIELD INTO A ROOM THAT IS NOT DERIVED (⚖ lab-16, 2026-12-07, the condition on § 1.2's OK): every
 * committed maze room WITHOUT a `level`, each captured into a hub-shaped one-entry library. A property of every room, not a
 * digest of their ids, so a new or re-recorded preset is judged by itself:
 *   · the captured room has no field the room lacks, and every field except `exits` and `items` has the room's own value
 *     (but `WORLDS_OWN`, which no capture holds);
 *   · each exit (by `exit_id`) is the room's own, except the four fields a room connected to nothing has blank;
 *   · each item (by tile) is the room's own, except `locationName` (null) and `id` (`slot_0`, `slot_1`, … by position), and the
 *     list is in row order;
 *   · captured and stamped a second time, it has the same bytes and the same `library_id`.
 * ⚠ Not seen here: the order of the fields inside a room, and what the entry says around it (`exit_sides`, `region_size`, …).
 * MUTANT: `levelWorldFields` writing a field on a non-derived room (`level: null`) → this row reds.
 */
describe('⛔ F2 — a room that is not derived is captured as it is: nothing added, only what ties it to its world blanked', () => {
    const BLANK = { exits: { targetRegion: null, targetExitId: null, isTeleporter: false, isBackExit: false }, items: { locationName: null } };
    /** Not captured: the document keeps them, and `mazeRegionRoundTrip`'s save puts them back. */
    const WORLDS_OWN = new Set(['fogEnabled', 'manaEnabled', 'things']);
    const tile = (o) => `${o.x},${o.y}`;
    const keyOf = { exits: (e) => e.exit_id, items: tile };
    /** What of the property the capture `got` of `room` breaks. */
    const broken = (room, got) => {
        const bad = new Set(Object.keys(got).filter((k) => !(k in room)).map((k) => `${k} added`));
        for (const k of Object.keys(room)) if (!(k in BLANK) && !WORLDS_OWN.has(k) && bytes(got[k]) !== bytes(room[k])) bad.add(k);
        for (const list of ['exits', 'items']) {
            const [was, is] = [room[list] ?? [], got[list] ?? []];
            const own = new Map(was.map((o) => [keyOf[list](o), o]));
            if (own.size !== was.length || is.length !== was.length) bad.add(`${list} count`);
            for (const o of is) {
                const from = own.get(keyOf[list](o));
                if (!from) { bad.add(`${list} unmatched`); continue; }
                for (const k of new Set([...Object.keys(from), ...Object.keys(o)])) {
                    if (list === 'items' && k === 'id') continue;
                    if (k in BLANK[list] ? k in from && bytes(o[k]) !== bytes(BLANK[list][k]) : bytes(o[k]) !== bytes(from[k])) bad.add(`${list}.${k}`);
                }
            }
        }
        const items = got.items ?? [];
        if (items.some((o, i) => o.id !== `slot_${i}`)) bad.add('items.id');
        if (items.some((o, i) => i > 0 && (items[i - 1].y - o.y || items[i - 1].x - o.x) >= 0)) bad.add('items order');
        return [...bad];
    };
    /** ⛔ The controls: each changes a capture, and the property must name every capture it changes. */
    const WRONG = {
        'a field added': (got) => { got.level = null; },
        'a field lost': (got) => { delete got.tiles; },
        'an exit loses its side': (got) => { for (const e of got.exits) delete e.side; },
        'a new field on an exit': (got) => { for (const e of got.exits) e.lab = true; },
        'a target is kept': (got, room) => { got.exits.forEach((e, i) => { e.targetRegion = room.exits[i].targetRegion ?? null; }); },
        'an item keeps its name': (got, room) => { got.items?.forEach((o, i) => { o.id = room.items[i].id; }); },
        'the items keep their old order': (got, room) => {
            const at = new Map((room.items ?? []).map((o, i) => [tile(o), i]));
            got.items?.sort((a, b) => at.get(tile(a)) - at.get(tile(b)));
        },
    };

    it('every committed room without a `level`, and each control is caught in every room it changes', () => {
        const P = fileURLToPath(new URL('../../presets/', import.meta.url));
        const deps = { serialize: captureSerialize, extract: namesOnlyExtraction, substrate: 'maze' };
        const stamped = (region, payload) => stampLibraryIdentity({ schema_version: 1, library_id: `hub-${region}`, name: region,
            entries: [captureTileGridLibraryEntry({ region_id: region, playable_payload: deserializeMazeWorldWithKinds(JSON.parse(bytes(payload))) },
                { entry_id: region, name: region }, deps)] }, `hub-${region}`);
        const wrong = [];
        const changed = Object.fromEntries(Object.keys(WRONG).map((k) => [k, 0]));
        let rooms = 0;
        for (const game of readdirSync(P).sort()) {
            if (!statSync(join(P, game)).isDirectory()) continue;
            for (const seed of readdirSync(join(P, game)).sort()) {
                const f = join(P, game, seed, `${seed}_rules.json`);
                if (!existsSync(f)) continue;
                for (const sidecars of Object.values(JSON.parse(readFileSync(f, 'utf8')).preset_sidecars ?? {})) {
                    for (const [region, { substrate, playable_payload: room } = {}] of Object.entries(sidecars ?? {})) {
                        if (substrate !== 'maze' || room === undefined || Number.isInteger(room?.level)) continue;
                        rooms += 1;
                        const library = stamped(region, room);
                        const got = JSON.parse(bytes(library.entries[0].payload));
                        const bad = broken(room, got);
                        const again = stamped(region, got);
                        if (bytes(again.entries[0].payload) !== bytes(got)) bad.push('captured twice');
                        if (again.library_id !== library.library_id) bad.push('library_id');
                        if (bad.length) wrong.push(`${game}/${seed} ${region}: ${bad.join(', ')}`);
                        for (const [name, change] of Object.entries(WRONG)) {
                            const c = JSON.parse(bytes(got));
                            change(c, room);
                            if (bytes(c) === bytes(got)) continue;
                            changed[name] += 1;
                            if (broken(room, c).length === 0) wrong.push(`${game}/${seed} ${region}: not caught: ${name}`);
                        }
                    }
                }
            }
        }
        expect(wrong).toEqual([]);
        expect(rooms).toBeGreaterThan(0);
        for (const [name, n] of Object.entries(changed)) expect(n, name).toBeGreaterThan(0);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ F2 — THE SENTENCES, THE BANNER AND THE PRESS (⚖ the maintainer Q1–Q4, 2026-12-07; ⚖ js-35 (a)–(f))
 * ══════════════════════════════════════════════════════════════════════ */
describe('⛓⛓ F2 — the press: a copy from the ORIGINAL the host sent beside the document, else refused by name', () => {
    const SPM_RULES = JSON.parse(readFileSync(fileURLToPath(new URL(
        '../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
    const MAP = SPM_RULES.region_atlas['1'].map_document;
    /** The hub's open (the APWorld editor's Edit ▸ and the pipeline's go through it), with the document's map. */
    const hubOpen = (region, mapDocument = MAP) => mazeRegionRoundTrip.open(
        { regionId: region, payload: byRegion(region).payload, mapDocument });

    /** ⛔ MUTANT: any word of a ruled sentence changes — its exact-text pin reds. */
    it('the ruled sentences, by EXACT text (§ 5.4 #2, #3, #4; the interior residual; Q2 "say where")', () => {
        const entry = hubOpen('level_4').session.record.entries[0];
        expect(viewOnlySentence(entry, 0)).toBe('room 0 ("level_4") is derived from Seedling level 4: the lab opens it '
            + 'VIEW-ONLY (edit the level in the Seedling editor, or press \'Make an editable copy\'). Nothing was changed.');
        const { level: _l, ...f1Era } = entry.payload;
        expect(viewOnlySentence({ ...entry, payload: f1Era }, 0)).toBe('room 0 ("level_4") has 2 interior exit(s) '
            + '(teleporters / doors / seams) and names no Seedling level: it is the lab\'s capture of a Seedling-derived '
            + 'room, so the lab opens it VIEW-ONLY. To copy the room, open it from its preset (APWorld editor → Edit ▸). '
            + 'Nothing was changed.');
        expect(noOriginalSentence(entry, 0)).toBe('\'Make an editable copy\' REFUSED for room 0 (\'level_4\'): this '
            + 'document holds the lab\'s capture of the room, not the room itself, so a copy cannot be shown to hold every '
            + 'field of it. Open the room from its preset (APWorld editor → Edit ▸) and copy it there. Nothing was copied.');
        expect(unfaithfulCopySentence(entry, 0, ['shared_world', 'traps≠'])).toBe('\'Make an editable copy\' REFUSED for '
            + 'room 0 (\'level_4\'): the copy would not hold shared_world, traps≠ of the room, and a copy is never looser '
            + 'than the room. Nothing was copied.');
        expect(copyFiledSentence('level_4 (editable copy)')).toBe('Filed an editable copy in Lab sets as '
            + '\'level_4 (editable copy)\': open it from Recent sets.');
        expect(viewOnlyRefusal(entry, 0)).toBe(viewOnlySentence(entry, 0));
        // ⛓ lab-16's OK'd texts (1)–(4), 2026-12-07
        expect(copyOpenedHereSentence('level_4 (editable copy)')).toBe('Filed an editable copy in Lab sets as '
            + '\'level_4 (editable copy)\': open it from Recent sets. It is open here.');
        const copy = editableCopyPress({ entry, room: 0, original: hubOpen('level_4').session.original }).entry;
        expect(editableCopyPress({ entry: copy, room: 0 }).sentence).toBe('\'Make an editable copy\' REFUSED for room 0 '
            + '(\'level_4 (editable copy)\'): the room is not view-only, so it is edited as it is. Nothing was copied.');
        expect(copyInvalidSentence(entry, 0, ['a', 'b'])).toBe('\'Make an editable copy\' REFUSED for room 0 (\'level_4\'): '
            + 'the copy does not validate (a · b). Nothing was copied.');
        expect(copyNotFiledSentence(entry, 0, 'quota')).toBe('\'Make an editable copy\' for room 0 (\'level_4\'): the copy '
            + 'could not be filed in Lab sets (quota). Nothing was copied.');
        expect(copyLibraryOf({ entry: copy, name: copy.name }).description).toBe('An editable maze copy of Seedling level 4 '
            + '(room \'level_4\'), made by "Make an editable copy". The Seedling level is not changed by edits here.');
    });

    it('the banners (Q4), by EXACT text: derived (link + press), copy (link only), none for any other room', () => {
        const opened = hubOpen('level_4');
        const entry = opened.session.record.entries[0];
        expect(derivedBannerOf(entry, opened.session.original)).toEqual({
            kind: 'derived', level: 4, room: 'level_4', press: true,
            convertedFrom: { level: 4, map_document: MAP },
            text: 'Seedling level 4 (room \'level_4\'): derived from the Seedling game, VIEW-ONLY. Change it in the '
                + 'Seedling editor, or make an editable maze copy.',
        });
        // ⛓ no host original: no map, so the link is decided as for a paste (its reason)
        expect(derivedBannerOf(entry).convertedFrom).toEqual({ level: 4 });
        const copy = editableCopyPress({ entry, room: 0, original: opened.session.original }).entry;
        expect(derivedBannerOf(copy)).toMatchObject({
            kind: 'copy', level: 4, room: 'level_4', press: false,
            text: 'Editable maze copy of Seedling level 4 (room \'level_4\'). The Seedling level is not changed by edits '
                + 'here.',
        });
        expect(derivedBannerOf(copy).convertedFrom.map_document).toBe(MAP);
        const { level: _l, ...f1Era } = entry.payload;
        expect(derivedBannerOf({ ...entry, payload: f1Era })).toBeNull();
        expect(derivedBannerOf({ entry_id: 'r', payload: { width: 1, height: 1, tiles: [0] } })).toBeNull();
    });

    /** ⚖ js-35 (a): `original` on the session for a VIEW-ONLY room only; every other room's session has no such key. */
    it('the round trip sends `original` ONLY for a view-only room; an editable room\'s session has no `original` key', () => {
        const opened = hubOpen('level_4');
        expect(opened.session.original).toEqual({ region_id: 'level_4', playable_payload: byRegion('level_4').payload,
            map_document: MAP });
        // ⚖ js-35 (1): the room's bytes, in a DEEP COPY — never the document's own object (MUTANT: pass `payload` → red)
        const objs = new Set();
        const walk = (o) => { if (o && typeof o === 'object') { objs.add(o); Object.values(o).forEach(walk); } };
        walk(byRegion('level_4').payload);
        const shared = [];
        const scan = (o) => { if (o && typeof o === 'object') { if (objs.has(o)) shared.push(o); Object.values(o).forEach(scan); } };
        scan(opened.session.original);
        expect(shared).toEqual([]);
        // ⛓ no map on the context: the key is left out, never null
        expect(Object.hasOwn(mazeRegionRoundTrip.open({ regionId: 'level_4', payload: byRegion('level_4').payload })
            .session.original, 'map_document')).toBe(false);
        const demo = JSON.parse(readFileSync(fileURLToPath(new URL('../../region-libraries/demo-maze-pack.json',
            import.meta.url)), 'utf8')).entries[0];
        const s = mazeRegionRoundTrip.open({ regionId: demo.entry_id, payload: demo.payload, mapDocument: MAP }).session;
        expect(Object.keys(s)).toEqual(['record', 'room', 'oneRoom']);
    });

    it('with the host\'s original: every one of the 125 copies, named, faithful, maze-native (and 0 refused)', () => {
        let n = 0;
        // ⛓ the held entry by the names-only triple (byte-equal to the lab opener's: `mazeLoadedRoomDoor.slow` pins
        //   names-only = the extractor's names; the real opener runs on level_4 above) — the 125 in seconds, not 30 s
        for (const r of DERIVED) {
            const entry = captureTileGridLibraryEntry({ region_id: r.region,
                playable_payload: deserializeMazeWorldWithKinds(JSON.parse(bytes(r.payload))) },
            { entry_id: r.region, name: r.region }, COPY_CAPTURE_DEPS);
            const original = { region_id: r.region, playable_payload: r.payload, map_document: MAP };
            const made = editableCopyPress({ entry, room: 0, original });
            expect(made.ok, `${r.region}: ${made.sentence}`).toBe(true);
            expect(made.name).toBe(`${r.region} (editable copy)`);
            expect(made.entry.name).toBe(made.name);
            expect(isEditableCopy(made.entry)).toBe(true);
            expect(made.entry[COPY_MARKER]).toMatchObject({ level: r.payload.level, map_document: MAP, region: r.region });
            n += 1;
        }
        expect(n).toBe(125);
    });

    /** ⚖ js-35 (e): a document that holds only the capture — a Lab sets draft, a paste of it — refuses with #2. */
    it('⛔ no original, the held payload a CAPTURE (F2 or F1-era): refused with #2, nothing copied', () => {
        const entry = hubOpen('level_4').session.record.entries[0];
        expect(isLabCapture(entry.payload, 'level_4')).toBe(true);
        expect(editableCopyPress({ entry, room: 0 })).toEqual({ ok: false, sentence: noOriginalSentence(entry, 0) });
        const { level: _l, ...f1Era } = entry.payload;
        const old = { ...entry, payload: f1Era };
        expect(editableCopyPress({ entry: old, room: 0 })).toEqual({ ok: false, sentence: noOriginalSentence(old, 0) });
    });

    it('no original, the held payload IS the room (a pasted sidecar, not a capture): copied from it', () => {
        const entry = { ...hubOpen('level_62').session.record.entries[0], payload: byRegion('level_62').payload };
        expect(isLabCapture(entry.payload, 'level_62')).toBe(false);
        const made = editableCopyPress({ entry, room: 0 });
        expect(made.ok, made.sentence).toBe(true);
        expect(Object.hasOwn(made.entry[COPY_MARKER], 'map_document')).toBe(false); // a paste names no map
    });

    /**
     * ⚖ js-35 (d) — THE IDENTITY CHECK: an original that is not THIS room's is refused with #3, never copied.
     * MUTANT: drop the check in `editableCopyPress` (copy from whatever original is held) — the level_8__r1c6 original then
     * copies level_8__r1c6 under level_4's name, and this reds.
     */
    it('⛔ an original that is another room\'s (or an edited room\'s) is REFUSED with #3 — never a cross-room copy', () => {
        const entry = hubOpen('level_4').session.record.entries[0];
        const other = hubOpen('level_8__r1c6').session.original;
        const r = editableCopyPress({ entry, room: 0, original: other });
        expect(r).toEqual({ ok: false, sentence: unfaithfulCopySentence(entry, 0,
            ['its region (the original is "level_8__r1c6")', 'level≠']) });
        // same id, another room's payload
        const swapped = editableCopyPress({ entry, room: 0, original: { ...other, region_id: 'level_4' } });
        expect(swapped.ok).toBe(false);
        expect(swapped.sentence).toMatch(/would not hold level≠ of the room/);
        // same id and level, the held room differs from the original's capture (a painted tile)
        const tiles = [...entry.payload.tiles];
        tiles[tiles.indexOf(0)] = 1;
        const edited = { ...entry, payload: { ...entry.payload, tiles } };
        expect(editableCopyPress({ entry: edited, room: 0, original: hubOpen('level_4').session.original }))
            .toEqual({ ok: false, sentence: unfaithfulCopySentence(edited, 0, ['the held room≠']) });
    });

    /**
     * ⚖ js-35 (1) ALIASING — the host's `original` is the APWorld document's OWN payload object (by reference on a
     * same-window path). The press never writes to it: a DEEP-FROZEN original copies (ES modules are strict, so any
     * write to it throws), and the copy shares no object with it. MUTANT: a press that writes into its input (e.g.
     * `delete original.playable_payload.level`) throws here.
     */
    it('⛔ the press never mutates the host\'s original: a deep-frozen original copies, and the copy shares no object', () => {
        const deepFreeze = (o) => {
            if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); }
            return o;
        };
        const opened = hubOpen('level_4');
        const original = deepFreeze(JSON.parse(JSON.stringify(opened.session.original)));
        const before = JSON.stringify(original);
        const made = editableCopyPress({ entry: opened.session.record.entries[0], room: 0, original });
        expect(made.ok, made.sentence).toBe(true);
        expect(JSON.stringify(original)).toBe(before);
        const objs = new Set();
        const walk = (o) => { if (o && typeof o === 'object') { objs.add(o); Object.values(o).forEach(walk); } };
        walk(original);
        const shared = [];
        const scan = (o) => { if (o && typeof o === 'object') { if (objs.has(o)) shared.push(o); Object.values(o).forEach(scan); } };
        scan(made.entry);
        expect(shared).toEqual([]);
    });

    it('an editable room is not pressed: it is edited as it is', () => {
        const entry = hubOpen('level_4').session.record.entries[0];
        const copy = editableCopyPress({ entry, room: 0, original: hubOpen('level_4').session.original }).entry;
        const r = editableCopyPress({ entry: copy, room: 0 });
        expect(r.ok).toBe(false);
        expect(r.sentence).toMatch(/the room is not view-only, so it is edited as it is/);
    });

    /**
     * ⚖ js-35 (c) — THE ORIGINAL IS NEVER PERSISTED: the filed library holds the copy entry alone — no `original`, and
     * none of the instance identity only the original carries (exit `targetRegion` / `targetExitId`). MUTANT: put the
     * original in the library (an entry field or a library field) — this reds.
     */
    it('⛔ the copy library holds the copy alone: never the host\'s original, never its instance identity', () => {
        const opened = hubOpen('level_4');
        const made = editableCopyPress({ entry: opened.session.record.entries[0], room: 0, original: opened.session.original });
        const lib = copyLibraryOf(made);
        expect(lib.entries).toEqual([made.entry]);
        expect(Object.keys(lib).filter((k) => !['description', 'entries', 'library_id', 'name', 'schema_version']
            .includes(k)).every((k) => !/original|payload/.test(k))).toBe(true);
        const text = JSON.stringify(lib);
        // ⛓ the capture nulls the instance identity (`targetRegion: null`); the original holds the real names
        for (const k of ['"original"', '"playable_payload"', '"targetRegion":"', '"targetExitId":"', '"region_id"']) {
            expect(text.includes(k), k).toBe(false);
        }
        expect(JSON.stringify(opened.session.original).includes('"targetRegion":"')).toBe(true); // the pin can see one
        expect(parseRegionLibrary(text).ok).toBe(true);
        expect(lib.name).toBe('level_4 (editable copy)');
    });

    /** ⚖ js-35 item 3 — two presses are two Lab sets (two lineages), and each is a WON'T-PLAY draft (export refused). */
    it('two presses file two NEW lineages, each a won\'t-play draft, through the writer\'s own member builder', async () => {
        const backend = createMemoryBackend();
        const opened = hubOpen('level_4');
        const made = editableCopyPress({ entry: opened.session.record.entries[0], room: 0, original: opened.session.original });
        const answers = [];
        for (let i = 0; i < 2; i += 1) {
            const engine = createLibraryEngine({ backend, schemas: {}, source: { page: 'mazeRoom/lab.html', tab_id: `t${i}` } });
            await engine.start({ lineageId: null, parent: null });
            answers.push(await engine.save({ record: setRecord(copyLibraryOf(made), emptyMazeOverlay()), kind: 'version',
                savedBecause: 'room-close' }));
        }
        expect(answers.map((a) => a.status)).toEqual(['saved', 'saved']);
        expect(answers[0].lineage_id).not.toBe(answers[1].lineage_id);
        expect(answers.every((a) => a.draft === true && /cannot be exported: it carries interior exits/.test(a.wontPlay)))
            .toBe(true);
    });
});
