/**
 * mazeRoom/mazeAtlasDerivation — **THE EXPORT REFUSES, BY NAME, A ROOM THE WALL/OPEN MAP CANNOT EXPRESS**
 * (lab-maze-export-refuse-gates; ⚖ the maintainer 5c184d5c "Refuse now", 5be4aa6b "Won't-play draft", a96041c3 "Name room +
 * feature" / "Refuse until hazard-aware").
 *
 * `mazeGridFor` projects a payload onto wall-or-open. Every lock, gate, rock, trap, pull and hazard is dropped there,
 * so a rules file compiled from such a room is LOOSER than the room. The predicate is an ALLOWLIST (fail closed,
 * design-11): what IS expressible exports exactly as before; every other non-empty field refuses, naming the room, the
 * feature and its first cell. The whole-corpus counts are `mazeExportDerived.slow.test.js`'s; the derived export is `mazeExportDerivedRules.test.js`'s.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { ENVELOPE_SIDECAR_FIELDS } from '../procgenCore/sidecarFields.js';
import { ruleTargetsOver } from '../procgenCore/setEditorCore.js';
import { TILE_FLOOR, TILE_WALL } from '../shared/procgen/mazeAlgorithms/gridTiles.js';
import { TILE_GRID_SIDECAR_FIELDS } from './mazeSerializer.js';
import { librarySaveOf } from './mazeLibraryMembers.js';
import {
    EXPRESSIBLE_PAYLOAD_FIELDS, MAZE_CONDITION_DEPS, MazeAtlasDerivationError, NEVER_EXPRESSIBLE_PAYLOAD_FIELDS,
    deriveAtlasOf, emptyMazeOverlay, inexpressibleFeaturesOf, mazeGridFor, rulesJsonOf,
} from './mazeAtlasDerivation.js';
import * as derivation from './mazeAtlasDerivation.js';

const read = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const LIBRARY = read('../../region-libraries/demo-maze-pack.json');
const ENTRIES = LIBRARY.entries;
const RING = Object.freeze([
    { from: [0, 'exit_1'], to: [1, 'exit_3'] },
    { from: [1, 'exit_1'], to: [2, 'exit_3'] },
    { from: [2, 'exit_1'], to: [3, 'exit_3'] },
    { from: [3, 'exit_0'], to: [0, 'exit_2'] },
]);
const overlay = () => ({ ...emptyMazeOverlay(), links: RING });
const clone = (v) => JSON.parse(JSON.stringify(v));

/** The demo pack with `room`'s payload extended by `extra` (a gated library: real rooms, one feature added). */
function libraryWith(room, extra) {
    const lib = clone(LIBRARY);
    Object.assign(lib.entries[room].payload, extra);
    return lib;
}
const sessionOf = (library, ov = overlay()) => ({ record: () => ({ library, overlay: ov }), ops: () => [] });
const compile = (library) => rulesJsonOf(sessionOf(library), {}, { compileRegionAtlas });

/** A floor cell of entry 0 that is not its entrance, and a wall cell — where the hand-built features stand. */
const P0 = ENTRIES[0].payload;
const cellOf = (i) => ({ x: i % P0.width, y: Math.floor(i / P0.width) });
const FLOOR = cellOf(P0.tiles.findIndex((t, i) => t === TILE_FLOOR
    && !(i % P0.width === P0.entrance.x && Math.floor(i / P0.width) === P0.entrance.y)));
const WALL = cellOf(P0.tiles.indexOf(TILE_WALL));
const at = (c) => `[${c.x},${c.y}]`;

/** One hand-built room per refused feature kind: the field, the value, and the cell the sentence must name. */
const REFUSED = Object.freeze([
    ['obstacles', { obstacles: [{ ...FLOOR, id: 'door_red' }] }, at(FLOOR)],
    ['entry_gates', { entry_gates: [{ ...FLOOR, dir: 'N', gate: 'water_gate' }] }, at(FLOOR)],
    ['blocks', { blocks: [{ ...FLOOR }] }, at(FLOOR)],
    ['buttons', { buttons: [{ ...FLOOR, id: 'b0' }] }, at(FLOOR)],
    ['buttonLib', { buttonLib: { b0: { kind: 'hold', holds: 'gate_open' } } }, null],
    ['action_lib', { action_lib: { sword: { item: 'Sword', primitive: 'strike' } } }, null],
    ['block_lib', { block_lib: { spear: { walk: false } } }, null],
    ['block_sinks', { block_sinks: [{ ...FLOOR }] }, at(FLOOR)],
    // ⛔ the census's LOOSER #1: an arrow trap with NO silencer (no button, no rope) in the room
    ['traps', { traps: [{ ...FLOOR, id: 't0', label: 'arrow', lane: [{ ...FLOOR }] }] }, at(FLOOR)],
    ['trapLib', { trapLib: { t0: { kind: 'arrow', active: 'armed' } } }, null],
    // ⛔ the census's LOOSER #2: a lava pull (non-monotone — no rule can express it)
    ['pulls', { pulls: [{ ...FLOOR, from: [], gate: 'Dark Suit' }] }, at(FLOOR)],
    ['pulsers', { pulsers: [{ ...FLOOR, token: 'p', reach: [] }] }, at(FLOOR)],
    // ⚖ the maintainer a96041c3 "Refuse until hazard-aware": a moving hazard can block in play
    ['hazards', { hazards: [{ shape: 'loop', length: 4, cycleLength: 4, tiles: [{ ...FLOOR }] }] }, at(FLOOR)],
    ['shared_world', { shared_world: { regions: ['a', 'b'], rows: [], links: {} } }, null],
    // ⛔ FAIL CLOSED: a field nobody declared yet refuses too
    ['portals', { portals: [{ ...FLOOR }] }, at(FLOOR)],
]);

describe('⛔⛔ the predicate: every refused feature kind refuses BY NAME, with its cell', () => {
    it.each(REFUSED)('%s refuses, naming the room, the feature and the first cell', (feature, extra, cell) => {
        const payload = { ...clone(P0), ...extra };
        let thrown = null;
        try { mazeGridFor(payload, { room: 'room_x' }); } catch (e) { thrown = e; }
        expect(thrown).toBeInstanceOf(MazeAtlasDerivationError);
        expect(thrown.message).toContain('the room "room_x" cannot be exported');
        expect(thrown.message).toContain(`${feature} (`);
        if (cell) expect(thrown.message).toContain(`at ${cell}`);
        expect(thrown.message).toMatch(/LOOSER than the room/);
    });

    it('⛔ a tile value other than floor/wall refuses as `tiles`, at its cell (the engine\'s own enum)', () => {
        const payload = clone(P0);
        payload.tiles[FLOOR.y * P0.width + FLOOR.x] = 2;
        expect(() => mazeGridFor(payload, { room: 'r' })).toThrow(`tiles (1, first tile value 2 at ${at(FLOOR)})`);
    });

    it('⛓ the sentence lists EVERY offending feature of the room, not only the first', () => {
        const why = inexpressibleFeaturesOf({ ...clone(P0), obstacles: [{ ...FLOOR, id: 'rock_1' }], pulls: [{ ...FLOOR }] });
        expect(why.map((f) => f.feature)).toEqual(['obstacles', 'pulls']);
        expect(why[0]).toEqual({ feature: 'obstacles', count: 1, cell: at(FLOOR), detail: '"rock_1"' });
    });
});

describe('⛓⛓ design-11 condition 1: a placed tile kind exports only when its baked pass IS in the grid', () => {
    const kinds = (list) => ({ ...clone(P0), tileKinds: list });
    it('⛓ a walkable kind on floor and a blocked kind on a wall export', () => {
        expect(inexpressibleFeaturesOf(kinds([{ ...FLOOR, kind: 'furniture:terrain/rug' },
            { ...WALL, kind: 'furniture:terrain/pillar', pass: 'blocked' }]))).toEqual([]);
    });
    /** ⛔ MUTANT: `tileKinds` allowed without the per-entry check — a hand-edited blocked kind exports as open floor. */
    it('⛔ a hand-edited `pass: "blocked"` standing on FLOOR refuses by name', () => {
        expect(() => mazeGridFor(kinds([{ ...FLOOR, kind: 'furniture:terrain/pillar', pass: 'blocked' }]), { room: 'r' }))
            .toThrow(`tileKinds (1, first "furniture:terrain/pillar" pass "blocked" at ${at(FLOOR)})`);
    });
    it('⛔ a `needs` or `one-way` kind IS a gate, and refuses even with its lowering missing', () => {
        for (const extra of [{ pass: 'needs', needs: 'swim' }, { pass: 'one-way', dirs: ['N'] }]) {
            expect(() => mazeGridFor(kinds([{ ...FLOOR, kind: 'water:terrain/water', ...extra }]), { room: 'r' }))
                .toThrow(/tileKinds \(1, first "water:terrain\/water"/);
        }
    });
});

describe('⛓⛓ the allowlist: fail closed, declared, and never the census\'s two LOOSER kinds', () => {
    const declared = new Set([...Object.keys(TILE_GRID_SIDECAR_FIELDS), ...Object.keys(ENVELOPE_SIDECAR_FIELDS)]);

    /** ⛔ MUTANT: a misspelt allowlist key (`fogEnable`) — it allows nothing and the real field refuses everywhere. */
    it('⛓ every allowed key is a field the maze DECLARES (serializer table or sidecar envelope)', () => {
        expect(Object.keys(EXPRESSIBLE_PAYLOAD_FIELDS).filter((k) => !declared.has(k))).toEqual([]);
    });

    /** ⛔ MUTANT: a declared access field quietly allowed (e.g. `entry_gates` added to the allowlist). */
    it('⛔ every declared field NOT on the allowlist refuses when it carries a value', () => {
        const refused = [...declared].filter((k) => !Object.hasOwn(EXPRESSIBLE_PAYLOAD_FIELDS, k)).sort();
        expect(refused).toEqual(['action_lib', 'block_lib', 'block_sinks', 'blocks', 'buttonLib', 'buttons',
            'entry_gates', 'hazards', 'obstacles', 'pulls', 'pulsers', 'shared_world', 'trapLib', 'traps']);
        for (const k of refused) {
            expect(inexpressibleFeaturesOf({ ...clone(P0), [k]: [{ ...FLOOR }] }).map((f) => f.feature), k).toEqual([k]);
        }
    });

    it('⛔ traps and pulls are never expressible — not allowed, and asserted at module load', () => {
        expect(NEVER_EXPRESSIBLE_PAYLOAD_FIELDS).toEqual(['traps', 'pulls']);
        for (const f of NEVER_EXPRESSIBLE_PAYLOAD_FIELDS) expect(Object.hasOwn(EXPRESSIBLE_PAYLOAD_FIELDS, f), f).toBe(false);
    });

    /** ⚖ the maintainer a96041c3: the "allowed pending the maintainer" list is DELETED, not kept empty. */
    it('⛓ there is no pending-the maintainer list any more — `hazards` refuses like the rest', () => {
        expect(Object.keys(derivation).filter((k) => /PENDING/.test(k))).toEqual([]);
    });
});

describe('⛓⛓ what EXPRESSES exports exactly as before', () => {
    /** The grid as `mazeGridFor` builds it: wall stays wall, everything else opens, and play starts at the room's entrance. */
    const baseGridFor = (payload) => ({
        width: payload.width, height: payload.height,
        cells: payload.tiles.map((t) => ({
            kind: t === TILE_WALL ? 'wall' : 'open', conditions: [], faces: {}, dirs: {}, manual: [], labels: [],
        })),
        origin: { x: 0, y: 0 }, entrance: { x: payload.entrance.x, y: payload.entrance.y }, unclassified: [], review: [], sinks: [],
    });

    /** ⛔ MUTANT: a plain room refused (the predicate inverted, or `>= 0` for `> 0`). */
    it('⛓ every committed demo-pack room passes, and its grid is the base grid byte for byte', () => {
        for (const e of ENTRIES) {
            expect(inexpressibleFeaturesOf(e.payload), e.entry_id).toEqual([]);
            expect(JSON.stringify(mazeGridFor(e.payload, { room: e.entry_id }))).toBe(JSON.stringify(baseGridFor(e.payload)));
        }
    });

    it('⛓ the demo ring\'s rules.json is byte-equal to the compile over the base grid', () => {
        const tip = compile(LIBRARY);
        const base = compileRegionAtlas(deriveAtlasOf({ library: LIBRARY, overlay: overlay() }).atlas, {
            gameName: 'Maze Library', sidecarFlavor: 'maze',
            mazeProjection: { ...MAZE_CONDITION_DEPS, gridFor: (r) => baseGridFor(ENTRIES[r.map_ref].payload) },
        });
        expect(JSON.stringify(tip.rules)).toBe(JSON.stringify(base.rules));
    });
});

/**
 * ⛓ step 2 (lab-maze-export-derived-rules): a door is DERIVED now, so the door set below exports with the door's rule;
 * the whole-set refusal is carried by a path-mode arrow trap, which C0's table still refuses. Room 2's door/trap cell:
 * the first floor cell that is no entrance, exit or item (the in-app row's choice).
 */
const P2 = ENTRIES[2].payload;
const TAKEN2 = new Set([[P2.entrance.x, P2.entrance.y], ...P2.exits.map((e) => [e.x, e.y]), ...(P2.items ?? []).map((i) => [i.x, i.y])]
    .map(([x, y]) => `${x},${y}`));
const FREE2 = cellOf2(P2.tiles.findIndex((t, i) => t === TILE_FLOOR && !TAKEN2.has(`${i % P2.width},${Math.floor(i / P2.width)}`)));
function cellOf2(i) { return { x: i % P2.width, y: Math.floor(i / P2.width) }; }

describe('⛔⛔ a whole set with ONE refused room refuses as a whole, through the REAL compile', () => {
    const TRAPPED = libraryWith(2, {
        trapLib: { t0: { kind: 'arrow_trap', active: 'sw_T', fires: 'unless_active' } },
        traps: [{ ...FREE2, id: 't0', lane: [{ ...FREE2 }] }],
    });
    const ROOM2 = ENTRIES[2].entry_id;
    const SAYS = `the room "${ROOM2}" cannot be exported: it carries arrow_trap (1 — unpriced room: refuse — the room has no button, block or strike item, and the exported rules cannot describe an arrow trap without one`;

    /** ⛔ MUTANTS: a partial export (the refused region's grid answered `null` — the rest compiles) and the refusal
     *  swallowed (the structural grid returned) both reach `rules` here. */
    it('⛔ `rulesJsonOf` throws the sentence naming the refused room — no rules object comes back at all', () => {
        let out = null;
        let thrown = null;
        try { out = compile(TRAPPED); } catch (e) { thrown = e; }
        expect(out).toBeNull();
        expect(thrown?.message).toContain(SAYS);
    });

    it('⛓ the derived atlas still derives — authoring (exit rules, the target picker) keeps working (Phase 0 § 3)', () => {
        const record = { library: TRAPPED, overlay: overlay() };
        expect(deriveAtlasOf(record).atlas.regions).toHaveLength(ENTRIES.length);
        const targets = ruleTargetsOver(record, 2, {}, { deriveAtlasOf });
        expect(targets.why).toBeNull();
        expect(targets.exits.length).toBeGreaterThan(0);
    });

    /** ⚖ the maintainer 5be4aa6b "Won't-play draft" + a96041c3 "Name room + feature". */
    it('⛓ a library SAVE of it is a won\'t-play DRAFT whose note is the sentence; the plain ring saves a VERSION', () => {
        const save = librarySaveOf({ library: TRAPPED, overlay: overlay() }, 'version');
        expect(save.draft).toBe(true);
        expect(save.wontPlay).toContain(`no rules.json compiles: compileRegionAtlas REFUSED — ${SAYS}`);
        const plain = librarySaveOf({ library: LIBRARY, overlay: overlay() }, 'version');
        expect(plain.draft).toBe(false);
        expect(plain.wontPlay).toBeNull();
    });
});

describe('⛓⛓ step 2: the same set with ONE key door exports WITH the door\'s rule, and saves a VERSION', () => {
    const DOORED = libraryWith(2, { obstacles: [{ ...FREE2, id: 'door_red' }] });

    /** ⛔ MUTANT: the engine rule replaced by `True_` — every exit of room 2 would export free, as before Refuse-now. */
    it('⛓ the compile succeeds and some target of room 2 needs `key_red`', () => {
        const out = compile(DOORED);
        const r2 = out.atlas.regions.find((r) => r.map_ref === 2);
        expect([...r2.exits, ...r2.locations].map((t) => JSON.stringify(t.access_rule ?? null)).join()).toContain('"item_name":"key_red"');
        expect(out.derivation.rooms).toEqual([{ room: ENTRIES[2].entry_id, mode: 'path', stricter: [] }]);
        expect(librarySaveOf({ library: DOORED, overlay: overlay() }, 'version').draft).toBe(false);
    });
});

describe('⛔ level_62 — the room that compiled with 0 gates — still refuses by name through the REAL compile', () => {
    /** ⛓ step 2 (lab-15 S1): its pole is derived now (priced: stricter); only `shared_world` refuses, which no
     *  derivation licenses. ⛔ MUTANT: `shared_world` judged inert — level_62 would export. */
    it('⛔ only `shared_world` is named now, and nothing compiles', () => {
        const rules = read('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const payload = rules.preset_sidecars['1'].level_62.playable_payload;
        const lib = { library_id: 'l62', name: 'l62', entries: [{ entry_id: 'level_62', substrate: 'maze', payload }] };
        let msg = null;
        try { rulesJsonOf(sessionOf(lib, emptyMazeOverlay()), {}, { compileRegionAtlas }); } catch (e) { msg = e.message; }
        expect(msg).toMatch(/^the room "level_62" cannot be exported: it carries shared_world \(5\), which the wall\/open map cannot express/);
    });
});

describe('⛓ the Seedling lab\'s drafts are untouched (⚖ js-33 / lab-15)', () => {
    /** The Seedling writer keeps the report's generic `why`; only the MAZE writer quotes the compile row. */
    it('⛓ `watchLibraryMembers.js` still writes the generic why, and never reads a compile row', () => {
        const src = readFileSync(fileURLToPath(new URL('../seedlingDemo/watchLibraryMembers.js', import.meta.url)), 'utf8');
        expect(src).toContain("wontPlay: `no rules.json compiles: ${rep.download.rules.why ?? 'the report refused the export'}`");
        expect(src).not.toMatch(/kind === 'compile'/);
        expect(src).not.toMatch(/mazeAtlasDerivation/);
    });
});
