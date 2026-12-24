// Unit tests for the region-library validator + content-hash identity
// (region-library-plan.md F1, gate §5.4).
import { describe, it, expect } from 'vitest';
import {
    validateRegionLibrary,
    stampLibraryIdentity,
    computeLibraryContentHash,
    REGION_LIBRARY_SCHEMA_VERSION,
    uncarriedGateItems,
} from './regionLibraryValidator.js';
import { readFileSync } from 'node:fs';

// A minimal valid two-entry library (one procedural maze, one content bounce),
// stamped so identity checks pass. Deep-cloned per test so mutation is isolated.
function makeLibrary() {
    const lib = {
        schema_version: REGION_LIBRARY_SCHEMA_VERSION,
        library_id: 'demo',
        name: 'Demo Pack',
        description: 'test fixture',
        entries: [
            {
                entry_id: 'mz_cross_01',
                name: 'Crossroads',
                substrate: 'maze',
                region_size: { width: 9, height: 9 },
                exit_sides: ['N', 'E', 'S', 'W'],
                payload: { grid: [] },
                carried_rules: null,
                location_slots: 3,
            },
            {
                entry_id: 'bn_gate_01',
                substrate: 'bounce',
                exit_sides: ['E', 'W'],
                payload: { level: {}, params: { sidePortals: {} } },
                carried_rules: { exits: [], locations: [] },
                location_slots: 2,
            },
        ],
    };
    stampLibraryIdentity(lib);
    return JSON.parse(JSON.stringify(lib));
}

describe('validateRegionLibrary', () => {
    it('accepts a well-formed stamped library', () => {
        const r = validateRegionLibrary(makeLibrary());
        expect(r.errors).toEqual([]);
        expect(r.ok).toBe(true);
        expect(r.stats.entries).toBe(2);
        expect(r.stats.substrates).toEqual({ maze: 1, bounce: 1 });
    });

    it('rejects a stale library_id after an edit (no restamp)', () => {
        const lib = makeLibrary();
        lib.entries[0].location_slots = 99; // content change, id not restamped
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /content_hash .* does not match/.test(e))).toBe(true);
    });

    it('rejects a duplicate entry_id', () => {
        const lib = makeLibrary();
        lib.entries[1].entry_id = 'mz_cross_01';
        stampLibraryIdentity(lib); // keep identity honest so only the dup fires
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /duplicate entry_id "mz_cross_01"/.test(e))).toBe(true);
    });

    it('rejects an unknown substrate', () => {
        const lib = makeLibrary();
        lib.entries[0].substrate = 'nintendo64';
        stampLibraryIdentity(lib);
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /substrate "nintendo64" is not a library substrate/.test(e))).toBe(true);
    });

    it('enforces the procedural capture contract (carried_rules must be null)', () => {
        const lib = makeLibrary();
        lib.entries[0].carried_rules = { exits: [] }; // maze may not carry rules
        stampLibraryIdentity(lib);
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /carried_rules must be null for a procedural substrate/.test(e))).toBe(true);
    });

    it('enforces the content capture contract (carried_rules must be present)', () => {
        const lib = makeLibrary();
        lib.entries[1].carried_rules = null; // bounce must carry rules
        stampLibraryIdentity(lib);
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /carried_rules must be a non-null object for a content substrate/.test(e))).toBe(true);
    });

    it('requires region_size for procedural substrates', () => {
        const lib = makeLibrary();
        delete lib.entries[0].region_size;
        stampLibraryIdentity(lib);
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /region_size is required/.test(e))).toBe(true);
    });

    it('rejects invalid / duplicate exit sides', () => {
        const lib = makeLibrary();
        lib.entries[0].exit_sides = ['N', 'N', 'Z'];
        stampLibraryIdentity(lib);
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /exit_sides/.test(e))).toBe(true);
    });

    it('rejects an empty entries array', () => {
        const lib = makeLibrary();
        lib.entries = [];
        stampLibraryIdentity(lib);
        const r = validateRegionLibrary(lib);
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /entries must be a non-empty array/.test(e))).toBe(true);
    });

    it('invokes an injected entryCapabilityCheck and surfaces its errors', () => {
        const lib = makeLibrary();
        const r = validateRegionLibrary(lib, {
            entryCapabilityCheck: (entry) => (entry.substrate === 'bounce'
                ? { errors: ['exit_sides not present in payload sidePortals'] }
                : {}),
        });
        expect(r.ok).toBe(false);
        expect(r.errors.some((e) => /exit_sides not present in payload sidePortals/.test(e))).toBe(true);
    });
});

/**
 * ⛓⛓ F1 lab-maze-interior-exits (⚖ the maintainer R3 "Allow interior exits"; ⚖ js-32 edit 1). An exit is an EDGE exit
 * (`exit_sides`, N/E/S/W) or an INTERIOR exit (side null: a teleporter, door or seam), counted in `interior_exits` on a
 * tile (procedural) entry. ≥ 1 exit of either kind. The relaxation is keyed ONLY on interior exits: `exit_sides: []`
 * with none still refuses with TODAY's sentence, for every substrate.
 */
describe('F1 — interior exits', () => {
    const TODAY = '.exit_sides must be a non-empty array';
    const withEntry = (i, patch) => {
        const lib = makeLibrary();
        Object.assign(lib.entries[i], patch);
        for (const [k, v] of Object.entries(patch)) if (v === undefined) delete lib.entries[i][k];
        stampLibraryIdentity(lib);
        return validateRegionLibrary(lib);
    };

    it('a maze entry with interior exits and NO edge side is accepted (`exit_sides: []` + `interior_exits`)', () => {
        const r = withEntry(0, { exit_sides: [], interior_exits: 3 });
        expect(r.errors).toEqual([]);
        expect(r.ok).toBe(true);
    });

    it('a maze entry with BOTH kinds is accepted', () => {
        expect(withEntry(0, { exit_sides: ['N'], interior_exits: 1 }).errors).toEqual([]);
    });

    /** ⛔ MUTANT: the ≥1-exit check dropped → `[]` alone passes. Each substrate, today's sentence, byte-identical. */
    it.each([
        ['maze', 0],
        ['bounce', 1],
    ])('⛔ %s: `exit_sides: []` with NO interior exit is refused with today\'s sentence', (_, i) => {
        const r = withEntry(i, { exit_sides: [] });
        expect(r.ok).toBe(false);
        expect(r.errors).toContain(`entries[${i}]${TODAY}`);
    });
    it('⛔ cloudberry: `exit_sides: []` with NO interior exit is refused with today\'s sentence', () => {
        const lib = makeLibrary();
        lib.entries[1] = { ...lib.entries[1], entry_id: 'cb_01', substrate: 'cloudberry', exit_sides: [] };
        stampLibraryIdentity(lib);
        expect(validateRegionLibrary(lib).errors).toContain(`entries[1]${TODAY}`);
    });

    it('⛔ a content substrate (bounce, cloudberry) may not declare interior exits, even with sides', () => {
        for (const substrate of ['bounce', 'cloudberry']) {
            const lib = makeLibrary();
            lib.entries[1] = { ...lib.entries[1], substrate, interior_exits: 1 };
            stampLibraryIdentity(lib);
            const r = validateRegionLibrary(lib);
            expect(r.errors, substrate).toContain(`entries[1].interior_exits is a tile (procedural) substrate's field; '${substrate}' declares exits by side only`);
        }
        // …and `[]` with it is refused with today's sentence as well (the relaxation is the procedural kind's only)
        expect(withEntry(1, { exit_sides: [], interior_exits: 1 }).errors).toContain(`entries[1]${TODAY}`);
    });

    it.each([0, -1, 1.5, '2', null])('⛔ interior_exits %j is refused (a positive integer when present)', (n) => {
        const r = withEntry(0, { exit_sides: [], interior_exits: n });
        expect(r.errors).toContain('entries[0].interior_exits must be a positive integer when present');
        expect(r.errors).toContain(`entries[0]${TODAY}`);
    });

    /** ⛔ MUTANT: `exit_sides` includes null (an interior exit listed as a side) — still refused, by today's sentence. */
    it.each([[['Q']], [[null]], [['N', null]]])('⛔ exit_sides %j is still refused, interior exits or not', (sides) => {
        for (const interior of [undefined, 2]) {
            const r = withEntry(0, { exit_sides: sides, interior_exits: interior });
            expect(r.ok).toBe(false);
            expect(r.errors.some((e) => /entries\[0\]\.exit_sides\[\d\] must be one of N\/E\/S\/W, got/.test(e))).toBe(true);
        }
    });
});

describe('content-hash identity', () => {
    it('stamping is idempotent and produces a matching suffix', () => {
        const lib = makeLibrary();
        const id1 = lib.library_id;
        stampLibraryIdentity(lib);
        expect(lib.library_id).toBe(id1);
        expect(lib.library_id.endsWith(`-${lib.provenance.content_hash}`)).toBe(true);
        expect(computeLibraryContentHash(lib)).toBe(lib.provenance.content_hash);
    });

    it('a content edit changes the hash but a restamp keeps the base id', () => {
        const lib = makeLibrary();
        const base = lib.library_id.replace(/-[0-9a-f]{8}$/, '');
        lib.entries[0].location_slots = 7;
        stampLibraryIdentity(lib);
        expect(lib.library_id.startsWith(`${base}-`)).toBe(true);
        expect(validateRegionLibrary(lib).ok).toBe(true);
    });
});

// ⛓ BOUNCE-1 (⚖ the maintainer 2026-12-07) — a gate item no entry of the same pack carries is a WARNING, never an error:
// sphere growth reassigns captured items; a shuffled spiral keeps them (and its compile refuses the world).
describe('gate items no entry of the pack carries (a warning)', () => {
    const served = (file) => JSON.parse(readFileSync(new URL(`../../region-libraries/${file}`, import.meta.url), 'utf8'));

    it('the demo Cloudberry pack warns on its two Jetpack entries, and still validates', () => {
        const lib = served('demo-cloudberry-pack.json');
        expect(uncarriedGateItems(lib)).toEqual([
            { entry_id: 'cb_jetpack', items: ['Jetpack'] },
            { entry_id: 'cb_jetpack_flyblob', items: ['Jetpack'] },
        ]);
        const v = validateRegionLibrary(lib);
        expect(v.ok).toBe(true);
        expect(v.warnings.filter((w) => /no entry of this pack carries/.test(w))).toEqual([
            expect.stringMatching(/^entry "cb_jetpack" gates on "Jetpack", which no entry of this pack carries/),
            expect.stringMatching(/^entry "cb_jetpack_flyblob" gates on "Jetpack", which no entry of this pack carries/),
        ]);
    });

    it.each(['HasAllCounts', 'HasAnyCount'])('an item a %s rule asks for is a gate item like a `Has` one', (rule) => {
        const lib = { entries: [{ entry_id: 'e', carried_rules: {
            locations: [{ name: 'L', item: 'Carried', access_rule: { rule, args: { item_counts: { Carried: 1, Missing: 2 } } } }],
            exitRules: { E: { rule, args: { item_counts: { Absent: 3 } } } },
        } }] };
        expect(uncarriedGateItems(lib)).toEqual([{ entry_id: 'e', items: ['Missing', 'Absent'] }]);
    });

    it('the demo Bounce pack carries every item it gates on (bn_stack carries Right arrow); without bn_stack it warns', () => {
        const lib = served('demo-bounce-pack.json');
        expect(uncarriedGateItems(lib)).toEqual([]);
        const without = { ...lib, entries: lib.entries.filter((e) => e.entry_id !== 'bn_stack') };
        stampLibraryIdentity(without);
        expect(uncarriedGateItems(without)).toEqual([
            { entry_id: 'bn_tower', items: ['Right arrow'] },
            { entry_id: 'bn_fork', items: ['Right arrow'] },
        ]);
        expect(validateRegionLibrary(without).ok).toBe(true);
    });

    it('a procedural entry (carried_rules null) contributes nothing', () => {
        expect(uncarriedGateItems(served('demo-maze-pack.json'))).toEqual([]);
    });
});
