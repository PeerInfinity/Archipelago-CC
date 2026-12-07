/**
 * F2 lab-maze-derived-view-copy — a Seedling-derived room opens VIEW-ONLY; its editable copy is made from the ORIGINAL
 * payload, holds every field of it, drops the derived marker (`level`) and keeps `converted_from` as provenance only.
 * Driven over EVERY committed derived room (the 126 rooms whose `playable_payload.level` is an integer), through the
 * REAL loader (`parseRegionLibrary` with the registry's capability check) and the real set adapter.
 * (⚖ Robert R5; ⚖ design-13 D13-1..6 and Q2; ⚖ js-35 Q1/Q4 and items 1–9, 2026-12-07.)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import './mazeRoomLibrary.js'; // the registry's maze entry: the loader's capability check runs as in the app
import { createEditSession } from '../procgenCore/editCore.js';
import { parseRegionLibrary } from '../procgenPipeline/regionLibraryLoader.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import {
    ATLAS_PROVENANCE_FIELDS, COPY_MARKER, copyLosses, derivedRoomCopyOf, isEditableCopy, pullsSetEqual, viewOnlyKindOf,
} from './mazeDerivedCopy.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';
import { interiorExitCount } from './mazeLibraryEntry.js';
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
    it('the census: 126 derived rooms (116 + 10), every one with interior exits', () => {
        const by = {};
        for (const r of DERIVED) by[r.preset] = (by[r.preset] ?? 0) + 1;
        expect(by).toEqual({ seedling_playthrough_maze: 116, seedling_atlas_maze: 10 });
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
            if (copyLosses(r.payload, copy).length !== 0) problems.push(`${r.region}: losses`);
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
