/**
 * apworldEditor/regionRoundTrip — **THE HUB'S DOOR INTO A REGION'S ROOM**
 * (APWORLD EDITOR HUB slice H4b).
 *
 * ⛓⛓ **THE FIXTURE IS THE COMMITTED FOUR-PLAYER DOCUMENT, ON PURPOSE.** H4a
 * built `multiworld/AP_05594871498841892311` precisely because it is the ONLY
 * committed document with more than one populated sidecar slot, and every claim
 * this file makes is about mapping a ROOM onto a DOCUMENT — a hand-built
 * fixture would be a document whose shape I chose to make the mapping work.
 * Slots 1–2 are `Procgen Maze WorldGen` (3 regions each, the LAB door) and
 * slots 3–4 are `Bounce Demo WorldGen` (5 regions each, the PANEL door), so one
 * file exercises both kinds and the per-slot stamp at once.
 *
 * ⛔ The libraries are imported for their REGISTRATION side effect — see the
 * import block below for why that is a STATIC import.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * ⛓⛓ **THE LIBRARIES ARE IMPORTED AT THE TOP, NOT IN A `beforeAll`.** They are
 * imported for their REGISTRATION side effect — that is how a headless caller
 * gets a populated registry (`substrate-registry.md`'s own "that first bullet
 * is load-bearing"). ⛔ In a hook they were a FLAKE: `mazeRoomLibrary` pulls
 * `mazeRoomUI` and the whole panel graph behind it, which takes longer than
 * vitest's 10 s hook budget when the rest of the suite is competing for the
 * CPU — measured, this file passed alone and timed out its hook beside
 * `frontend/modules/mazeRoom/`. A static import is module loading, which no
 * hook timeout applies to.
 */
import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import '../flashPanel/flashSeedlingLibrary.js';
import '../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js';

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { rulesEditAdapter } from './rulesEditAdapter.js';
import { applyRulesDocOp } from './rulesDocOps.js';
import { rederiveRegionRules } from './regionRederive.js';
import {
    buildSidecarOp, inspectRegionRoom, JSON_BLOCK_INDENT, regionRoundTripOf, sameRule,
    sidecarEntryFacts, sidecarOf,
} from './regionRoundTrip.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PRESETS = join(HERE, '..', '..', 'presets');
const FIXTURE = join(PRESETS, 'multiworld', 'AP_05594871498841892311',
    'AP_05594871498841892311_rules.json');
/**
 * ⛓⛓ **THE OTHER LINEAGE, and the biggest class of regions this door serves.**
 * A `procgen_topdown` region carries a maze payload whose AP location names are
 * the SOURCE GAME's (`Inside Yellow Castle`), not anything
 * `makeLocationName(region, id, position)` could reconstruct — `compileRegion`
 * passes `global_name` through and `extractPathsAndObstacles` cannot recover it
 * from tiles. The payload BAKES them (`mazeSerializer.js:49-55`), which is the
 * only reason such a region is editable at all: measured, 978 of the 1,046
 * committed maze-payload sidecar regions are this lineage.
 */
const TOPDOWN = join(PRESETS, 'procgen_topdown', 'AP_1', 'AP_1_rules.json');
/**
 * ⛓ **THE DOCUMENT THAT STILL REFUSES CHECK (1)** — the ten
 * `seedling_atlas_maze` rooms, written by the ATLAS DERIVATION rather than by
 * `serializeMazeWorld`, so a round trip adds an `itemLib: {}` and a computed
 * `longestShortestPath` they do not carry. H6b took the door's other check-(1)
 * subject away (the bounce `exit_up` regions now round-trip, 15/25 → 25/25), so
 * without a row here the "an unedited save must not move a byte" refusal would
 * have no driver at all and a mutant deleting it would stay green. ⚖ These ten
 * are H6a's to fix, and this row is what will have to move when it does.
 */
const ATLAS_MAZE = join(PRESETS, 'seedling_atlas_maze', 'AP_1', 'AP_1_rules.json');

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const bytes = (o) => JSON.stringify(o);

const doc = read(FIXTURE);

describe('the fixture is what the rows think it is', () => {
    it('⛓ four slots, two games, maze 3 regions and bounce 5', () => {
        expect(Object.keys(doc.preset_sidecars)).toEqual(['1', '2', '3', '4']);
        for (const p of ['1', '2']) {
            expect(Object.keys(doc.preset_sidecars[p])).toHaveLength(3);
            expect(sidecarOf(doc, p, 'region_1_0').substrate).toBe('maze');
        }
        for (const p of ['3', '4']) {
            expect(Object.keys(doc.preset_sidecars[p])).toHaveLength(5);
            expect(sidecarOf(doc, p, 'region_1_0').substrate).toBe('bounce');
        }
    });
});

describe('sameRule — the equivalence the Python round trip forces', () => {
    const has = (n) => ({ rule: 'Has', args: { item_name: n } });

    it('⛓ byte-equal rules are the same rule', () => {
        expect(sameRule({ rule: 'True_' }, { rule: 'True_' })).toBe(true);
        expect(sameRule(has('Key'), has('Key'))).toBe(true);
    });

    it('⛓⛓ `HasAll([a,b])` IS `And(Has a, Has b)` — the exporter renormalizes it', () => {
        const hasAll = { rule: 'HasAll', args: { item_names: ['Left arrow', 'Right arrow'] } };
        const andOf = { rule: 'And', children: [has('Left arrow'), has('Right arrow')] };
        expect(sameRule(hasAll, andOf)).toBe(true);
        expect(bytes(hasAll)).not.toBe(bytes(andOf));
    });

    it('⛔ `True_` is NOT `False_` — the `exact` guard, and it is the whole guard', () => {
        expect(sameRule({ rule: 'True_' }, { rule: 'False_' })).toBe(false);
        expect(sameRule({ rule: 'False_' }, { rule: 'False_' })).toBe(true);   // byte-equal
    });

    it('⛔ an `Or` is not equivalent to either branch — the fragment is AND-of-items', () => {
        const or = { rule: 'Or', children: [has('a'), has('b')] };
        expect(sameRule(or, has('a'))).toBe(false);
        expect(sameRule(or, { rule: 'True_' })).toBe(false);
    });

    it('⛓ different item sets are different rules', () => {
        expect(sameRule(has('Left arrow'), has('Right arrow'))).toBe(false);
        expect(sameRule({ rule: 'HasAll', args: { item_names: ['a', 'b'] } }, has('a'))).toBe(false);
    });
});

describe('regionRoundTripOf — the declaration, resolved off the registry', () => {
    it('⛓ maze and bounce declare `{open, save}`', () => {
        for (const id of ['maze', 'bounce']) {
            const { rt, why } = regionRoundTripOf(id);
            expect(why, id).toBe(null);
            expect(typeof rt.open).toBe('function');
            expect(typeof rt.save).toBe('function');
        }
    });

    it('⛓⛓ Seedling declares `refused` — and the SENTENCE is the substrate\'s own', () => {
        const { rt, why } = regionRoundTripOf('flash_seedling');
        expect(rt).toBe(null);
        expect(why).toContain('ATLAS REFERENCE');
        expect(why).toContain('atlas_ref');
        // ⚖ region-editor-launch Q4: read-only BY RULING, and the sentence says why.
        expect(why).toContain('read-only');
        // ⛓ …and its ROOM EDITOR declaration is untouched (the lab page edits a
        //   real-game room standalone); it is the WORLD direction that refuses.
        expect(substrateRegistry.get('flash_seedling').roomEditor.kind).toBe('lab');
    });

    it('⛔ a substrate with no declaration is NAMED, not silently skipped', () => {
        const { rt, why } = regionRoundTripOf('jta');
        expect(rt).toBe(null);
        expect(why).toContain('jta');
        expect(why).toContain('regionRoundTrip');
    });

    it('⛔ a MALFORMED declaration says so, and says which member is wrong', () => {
        const id = '__h4b_malformed__';
        substrateRegistry.register({
            id, sharing: {}, regionRoundTrip: Object.freeze({ open: 1, save: null }),
        });
        const { rt, why } = regionRoundTripOf(id);
        expect(rt).toBe(null);
        expect(why).toContain('open=number');
        expect(why).toContain('save=object');
    });
});

describe('inspectRegionRoom — what the Edit button knows before it is pressed', () => {
    it('⛓ a maze region of slot 1 is EDITABLE, and every rule is movable', async () => {
        const r = await inspectRegionRoom(doc, '1', 'region_1_0');
        expect(r.ok, r.why).toBe(true);
        expect(r.substrate).toBe('maze');
        expect(r.movableExits.size).toBe(2);
        expect(r.movableLocations.size).toBe(2);
        expect(r.frozen).toEqual([]);
        // ⛓ the LAB door's two words, from the substrate's own declaration
        expect(r.session.room).toBe(0);
        expect(r.session.record.entries).toHaveLength(1);
        expect(r.session.record.entries[0].substrate).toBe('maze');
    });

    it('⛓ a bounce region of slot 3 is EDITABLE through the PANEL door', async () => {
        const r = await inspectRegionRoom(doc, '3', 'region_1_0');
        expect(r.ok, r.why).toBe(true);
        expect(r.substrate).toBe('bounce');
        // ⛓ the panel door's two words: a region descriptor and a contract
        expect(r.session.region.region_id).toBe('region_1_0');
        expect(r.session.contract.exitSpecs).toHaveLength(2);
        expect(r.session.contract.locationSpecs.map((l) => l.id)).toEqual(['loc_arrow']);
        // ⛓ …and the contract carries the DOCUMENT's item pool and start set
        expect(r.session.contract.itemPool).toContain('Right arrow');
        expect(r.session.contract.expectedItems).toEqual([]);
    });

    /**
     * ⛓⛓⛓ **H6b TURNED THIS ROW OVER.** `region_1_1` is the `spring_gap` zone:
     * its north portal is AUTHORED as `exit_up`, and until H6b
     * `assembleBounceRegionFromLevel` minted `side_exit_<side>` for every exit
     * regardless — so an unedited save already rewrote the payload's
     * `sidePortals` and this door refused the region BY NAME. The assembler now
     * reads the level's own portal ids, and the region opens. Measured over the
     * committed corpus, the bounce door went **15/25 → 25/25** and the ten
     * refusals it lost were all this one cause.
     */
    it('⛓ a bounce region whose portal is AUTHORED opens, under THAT id', async () => {
        const r = await inspectRegionRoom(doc, '3', 'region_1_1');
        expect(r.ok, r.why).toBe(true);
        // the premise, off the document rather than assumed
        const payload = sidecarOf(doc, '3', 'region_1_1').playable_payload;
        expect(payload.params.bounceLevel.portals.map((p) => p.id))
            .toEqual(['exit_up', 'side_exit_E', 'side_exit_W']);
        // ⛔ and the door's BASELINE — what an untouched save would carry —
        //    names the document's own portal, which is the whole of check (1).
        expect(r.unedited.playable_payload.params.sidePortals)
            .toEqual(payload.params.sidePortals);
        expect(r.unedited.playable_payload.params.sidePortals.N).toBe('exit_up');
    });

    /**
     * ⛓ F1 lab-maze-interior-exits (⚖ design-13 STOP B / b1; Phase 0 § 4 surface 1): an atlas-derived maze room has only
     * INTERIOR exits, so it opens VIEW-ONLY, and the maze round trip's view-only save hands back the ORIGINAL payload for
     * an unedited close — check (1) now PASSES on it (base: refused, the capture added `itemLib` /
     * `longestShortestPath`). Any edit is refused by the round trip by name (`mazeRegionRoundTrip.test.js`).
     */
    it('⛓ an atlas-derived maze room opens (view-only): its unedited baseline is the ORIGINAL payload, byte for byte', async () => {
        const atlas = read(ATLAS_MAZE);
        const r = await inspectRegionRoom(atlas, '1', 'starting_house');
        expect(r.ok, r.why).toBe(true);
        const saved = await r.rt.save(r.unedited, r.ctx);
        expect(JSON.stringify(saved.payload))
            .toBe(JSON.stringify(sidecarOf(atlas, '1', 'starting_house').playable_payload));
        // ⛓ and every endpoint maps (checks (2)/(3) run on the room's own derived rules, as for any room)
        expect([...r.movableExits]).toEqual(['starting_house -> overworld_start__r8c0']);
        expect([...r.movableLocations]).toEqual(['Starting House - Chest']);
        expect(r.frozen).toEqual([]);
    });

    /**
     * ⛓⛓ ⚖ design-13 b1 — on the hub surface a view-only close returns the ORIGINAL payload, never a re-serialisation
     * of the capture (which drops `shared_world`, `entry_gates`, `traps`, `level`, …). Pinned on the shared_world rooms.
     * MUTANT: the round trip's view-only save dropped → check (1) refuses each again (the capture adds `itemLib`).
     */
    it.each(['level_4', 'level_8', 'level_57', 'level_62'])('⛓ %s (shared_world): opens, and an unedited save IS the room', async (region) => {
        const doc = read(join(PRESETS, 'seedling_playthrough_maze', 'AP_1', 'AP_1_rules.json'));
        const payload = sidecarOf(doc, '1', region).playable_payload;
        expect(payload.shared_world, 'premise: a shared_world room').toBeTruthy();
        const r = await inspectRegionRoom(doc, '1', region);
        expect(r.ok, r.why).toBe(true);
        const saved = await r.rt.save(r.unedited, r.ctx);
        expect(JSON.stringify(saved.payload)).toBe(JSON.stringify(payload));
        expect(saved.payload).not.toBe(payload); // a copy: the document is never aliased
    });

    /** ⛓ rules-pole-credits: L62's document lists an event CREDIT, which no room emits an endpoint for. The door opens, the
     *  op keeps the credit's rule as the document has it, and a missing ORDINARY check still refuses by name. */
    it('an event credit is the document\'s own line: frozen, never "not in the room"', async () => {
        const doc = read(join(PRESETS, 'seedling_playthrough_maze', 'AP_1', 'AP_1_rules.json'));
        const credit = doc.regions['1'].level_62.locations.find((l) => l.credit_of !== undefined);
        for (const rule of [credit.access_rule, null]) {
            credit.access_rule = rule;
            const r = await inspectRegionRoom(doc, '1', 'level_62');
            expect(r.ok, r.why).toBe(true);
            expect(r.frozen).toContain(`location "${credit.name}"`);
            expect(r.movableLocations.has(credit.name)).toBe(false);
            const built = await buildSidecarOp({ saved: r.unedited, inspection: r });
            expect(built.moved).toBe(0);
            expect(built.op.rules.locations[credit.name]).toEqual(rule);
            expect(applyRulesDocOp(doc, built.op).ok).toBe(true);
            const again = await rederiveRegionRules({ base: doc, ops: [], doc }, '1', 'level_62');
            expect(again.error).toBeUndefined();
            expect(again.frozen).toContain(`location "${credit.name}"`);
            expect(again.op.rules.locations[credit.name]).toEqual(rule);
        }
        delete credit.credit_of;
        const plain = await inspectRegionRoom(doc, '1', 'level_62');
        expect(plain.ok).toBe(false);
        expect(plain.why).toContain(`the document's location "${credit.name}" is not in the room`);
    });

    /** ⛔ check (1) lives: the SAME room with its exits given an edge side is no longer view-only, and its capture
     *  rewrites the payload — refused by name, as every derived room was before F1. */
    it('⛔ the same room with SIDED exits IS refused by name — check (1) lives', async () => {
        const atlas = read(ATLAS_MAZE);
        const payload = sidecarOf(atlas, '1', 'starting_house').playable_payload;
        payload.exits = payload.exits.map((x) => ({ ...x, side: 'N' }));
        const r = await inspectRegionRoom(atlas, '1', 'starting_house');
        expect(r.ok).toBe(false);
        expect(r.why).toContain('UNCHANGED would already rewrite');
        expect(r.why).toContain('starting_house');
    });

    it('⛔ a jta region is disabled BY NAME — no `roomEditor` at all', async () => {
        const jta = read(jtaFixture());
        const p = Object.keys(jta.preset_sidecars)[0];
        const name = Object.keys(jta.preset_sidecars[p])[0];
        const r = await inspectRegionRoom(jta, p, name);
        expect(r.ok).toBe(false);
        expect(r.hidden).toBeUndefined();
        expect(r.why).toContain('no region editor for "jta"');
    });

    it('⛔ a region with NO sidecar is HIDDEN, not disabled — a classic AP region', async () => {
        const r = await inspectRegionRoom(doc, '1', 'Menu');
        expect(r.ok).toBe(false);
        expect(r.hidden).toBe(true);
    });

    it('⛓⛓ every slot of the fixture answers, and the two bounce slots agree', async () => {
        const verdicts = {};
        for (const p of Object.keys(doc.preset_sidecars)) {
            verdicts[p] = [];
            for (const name of Object.keys(doc.preset_sidecars[p])) {
                // eslint-disable-next-line no-await-in-loop
                const r = await inspectRegionRoom(doc, p, name);
                verdicts[p].push(`${name}:${r.ok ? 'edit' : 'no'}`);
            }
        }
        expect(verdicts['1']).toEqual(verdicts['2']);
        expect(verdicts['3']).toEqual(verdicts['4']);
        expect(verdicts['1'].filter((v) => v.endsWith(':edit'))).toHaveLength(3);
        // ⛓ H6b: 3 → 5. Both `exit_up` regions (`region_1_1`, `region_2_1`) now
        //   round-trip, so every bounce region of the slot offers its room.
        expect(verdicts['3'].filter((v) => v.endsWith(':edit'))).toHaveLength(5);
    });
});

describe('the top-down lineage — names the convention cannot reconstruct', () => {
    const tdDoc = read(TOPDOWN);

    it('⛓ its location names really are the SOURCE GAME\'s, not the convention\'s', () => {
        const region = tdDoc.regions['1'].YellowCastle;
        const names = region.locations.map((l) => l.name);
        expect(names).toContain('Inside Yellow Castle');
        // ⛔ the premise, asserted rather than assumed: NOTHING here looks like
        //    `Region__id__x_y`, so a matcher built on the convention alone
        //    cannot name a single one of them.
        for (const n of names) expect(n).not.toMatch(/__/);
        // …and the payload BAKES them, which is what makes the region editable.
        const items = tdDoc.preset_sidecars['1'].YellowCastle.playable_payload.items;
        expect(items.map((i) => i.locationName).sort()).toEqual([...names].sort());
    });

    it('⛓⛓ …and the door opens it, mapping every endpoint', async () => {
        const r = await inspectRegionRoom(tdDoc, '1', 'YellowCastle');
        expect(r.ok, r.why).toBe(true);
        expect(r.substrate).toBe('maze');
        expect(r.movableLocations.size + r.frozen.length)
            .toBe(tdDoc.regions['1'].YellowCastle.locations.length
                + tdDoc.regions['1'].YellowCastle.exits.length
                - r.movableExits.size);
        expect([...r.movableLocations]).toContain('Inside Yellow Castle');
    });

    it('⛔ an edit keeps those names and moves only the rule it explains', async () => {
        const ins = await inspectRegionRoom(tdDoc, '1', 'YellowCastle');
        const library = clone(ins.session.record);
        // ⛓ open every wall of the room: the geometry changes, the AP identity
        //   must not — every location keeps the source game's own name.
        library.entries[0].payload.obstacles = [];
        const { op } = await buildSidecarOp({
            saved: { library, overlay: {} }, inspection: ins,
        });
        expect(Object.keys(op.rules.locations).sort())
            .toEqual(tdDoc.regions['1'].YellowCastle.locations.map((l) => l.name).sort());
        const res = applyRulesDocOp(tdDoc, op);
        expect(res.ok, res.error).toBe(true);
        expect(res.doc.regions['1'].YellowCastle.locations.map((l) => l.name))
            .toEqual(tdDoc.regions['1'].YellowCastle.locations.map((l) => l.name));
        expect(res.doc.preset_sidecars['1'].YellowCastle.playable_payload.items
            .map((i) => i.locationName).sort())
            .toEqual(tdDoc.regions['1'].YellowCastle.locations.map((l) => l.name).sort());
    });
});

describe('buildSidecarOp — the save, folded into ONE op', () => {
    const libraryOf = (inspection) => clone(inspection.session.record);
    const saveOf = (library) => ({ library, overlay: {} });

    it('⛓⛓ AN UNEDITED SAVE IS A NO-OP ON THE SESSION — the door\'s own law', async () => {
        const ins = await inspectRegionRoom(doc, '1', 'region_1_0');
        const { op, moved } = await buildSidecarOp({
            saved: saveOf(libraryOf(ins)), inspection: ins,
        });
        expect(moved).toBe(0);
        const session = createEditSession(rulesEditAdapter, doc);
        const res = session.apply(op);
        expect(res.ok).toBe(true);
        expect(res.applied, 'open-and-save-unchanged moved the document').toBe(false);
        expect(session.ops()).toHaveLength(0);
    });

    it('⛓⛓⛓ AN EDIT MOVES THE PAYLOAD **AND** THE RULE IT EXPLAINS', async () => {
        const ins = await inspectRegionRoom(doc, '1', 'region_1_0');
        const library = libraryOf(ins);
        // ⛓ Take the red door out of the room. The location behind it is
        //   `region_1_0__key_red_pickup__2_4`, gated `Has(key_red)` by that ONE
        //   obstacle — so removing it must open the location and nothing else.
        expect(library.entries[0].payload.obstacles).toEqual([{ x: 3, y: 4, id: 'door_red' }]);
        library.entries[0].payload.obstacles = [];

        const { op, moved } = await buildSidecarOp({ saved: saveOf(library), inspection: ins });
        expect(moved).toBe(1);
        const res = applyRulesDocOp(doc, op);
        expect(res.ok, res.error).toBe(true);

        const region = res.doc.regions['1'].region_1_0;
        expect(region.locations.map((l) => [l.name, l.access_rule])).toEqual([
            ['region_1_0__key_red_pickup__5_5', { rule: 'True_' }],
            ['region_1_0__key_red_pickup__2_4', { rule: 'True_' }],
        ]);
        expect(res.doc.preset_sidecars['1'].region_1_0.playable_payload.obstacles).toEqual([]);
        // ⛔ …and the AP identity the LIBRARY strips is back: the exit targets
        //    the map draws its connection lines from, and the baked names.
        const payload = res.doc.preset_sidecars['1'].region_1_0.playable_payload;
        expect(payload.exits.map((e) => e.targetRegion)).toEqual(['region_2_0', 'region_1_1']);
        expect(payload.items.map((i) => i.locationName)).toEqual([
            'region_1_0__key_red_pickup__5_5', 'region_1_0__key_red_pickup__2_4',
        ]);
        // ⛓ and the fill's placements are untouched.
        expect(region.locations[0].item.name).toBe('Left arrow');
        expect(region.locations[0].id).toBe(1000);
    });

    it('⛓ ONE undo folds the whole sub-edit away', async () => {
        const ins = await inspectRegionRoom(doc, '1', 'region_1_0');
        const library = libraryOf(ins);
        library.entries[0].payload.obstacles = [];
        const { op } = await buildSidecarOp({ saved: saveOf(library), inspection: ins });
        const session = createEditSession(rulesEditAdapter, doc);
        const before = bytes(session.record());
        expect(session.apply(op).applied).toBe(true);
        expect(session.ops()).toHaveLength(1);
        expect(session.undo()).toBe(true);
        expect(bytes(session.record())).toBe(before);
    });

    it('⛔ a location the edited room LOST is refused by the OP, naming the item on it', async () => {
        const ins = await inspectRegionRoom(doc, '1', 'region_1_0');
        const library = libraryOf(ins);
        library.entries[0].payload.items = library.entries[0].payload.items.slice(0, 1);
        const { op } = await buildSidecarOp({ saved: saveOf(library), inspection: ins });
        const res = applyRulesDocOp(doc, op);
        expect(res.ok).toBe(false);
        expect(res.error).toContain('no longer has');
        expect(res.error).toMatch(/region_1_0__key_red_pickup__\d_\d/);
        expect(res.error).toMatch(/the fill placed "(Left arrow|Blue platforms)" there/);
    });

    it('⛔ a location the edited room ADDED is refused by the HUB, before an op exists', async () => {
        const ins = await inspectRegionRoom(doc, '1', 'region_1_0');
        const library = libraryOf(ins);
        library.entries[0].payload.items.push({ x: 1, y: 1, id: 'slot_9', locationName: null });
        const out = await buildSidecarOp({ saved: saveOf(library), inspection: ins });
        expect(out.op).toBeUndefined();
        expect(out.error).toContain('a new location');
        expect(out.error).toContain('needs an');
    });

    it('⛓⛓ THE OP IS STAMPED WITH THE SLOT THE INSPECTION WAS OPENED ON', async () => {
        const ins = await inspectRegionRoom(doc, '2', 'region_1_0');
        const library = libraryOf(ins);
        library.entries[0].payload.obstacles = [];
        const { op } = await buildSidecarOp({ saved: saveOf(library), inspection: ins });
        expect(op.player).toBe('2');
        const res = applyRulesDocOp(doc, op);
        expect(res.ok, res.error).toBe(true);
        // ⛔ slot 1's same-named region is untouched — the mutant H4a's §16.6 #3
        //    caught in miniature, and this fixture is the only one that can.
        expect(bytes(res.doc.preset_sidecars['1'].region_1_0))
            .toBe(bytes(doc.preset_sidecars['1'].region_1_0));
        expect(bytes(res.doc.regions['1'].region_1_0))
            .toBe(bytes(doc.regions['1'].region_1_0));
        expect(res.doc.preset_sidecars['2'].region_1_0.playable_payload.obstacles).toEqual([]);
    });

    it('⛓⛓⛓ A FROZEN RULE IS NOT MOVED — the door only overwrites what it authored', async () => {
        // ⛓ slot 3's `region_0_1` carries two endpoints whose rule the bounce
        //   derivation does NOT reproduce from the document-recoverable
        //   contract, and one it does. Measured on the committed fixture.
        const ins = await inspectRegionRoom(doc, '3', 'region_0_1');
        expect(ins.ok, ins.why).toBe(true);
        expect(ins.frozen.length).toBeGreaterThan(0);
        const region = doc.regions['3'].region_0_1;
        const frozenNames = ins.frozen.map((f) => f.replace(/^\w+ "/, '').replace(/"$/, ''));
        for (const e of [...region.exits, ...region.locations]) {
            if (!frozenNames.includes(e.name)) continue;
            expect(ins.movableExits.has(e.name)).toBe(false);
            expect(ins.movableLocations.has(e.name)).toBe(false);
        }
        // ⛔ and an UNEDITED save leaves every one of them exactly as it was.
        const { op } = await buildSidecarOp({ saved: ins.unedited, inspection: ins });
        const res = applyRulesDocOp(doc, op);
        expect(res.ok, res.error).toBe(true);
        expect(bytes(res.doc.regions['3'].region_0_1)).toBe(bytes(region));
    });
});

/** ⛓ The jta control document — a committed preset with a jta sidecar. */
function jtaFixture() {
    const base = join(PRESETS, 'jta_substrate_test');
    const seed = readdirSync(base)[0];
    const file = readdirSync(join(base, seed)).find((f) => f.endsWith('_rules.json'));
    return join(base, seed, file);
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ S0 — `sidecarEntryFacts`, what the per-region block draws
 * ══════════════════════════════════════════════════════════════════════ */

describe('sidecarEntryFacts — the block\'s facts, read off the entry in hand', () => {
    /**
     * ⛓ Every entry of every slot of the committed fixture, and the population
     * is the DOCUMENT's (`preset_sidecars[p]`), never a list of regions typed
     * here. ⛔ Non-vacuity: the fixture's slots must hold more than one
     * substrate, or a badge that read one slot for all of them would agree.
     */
    it('⛓ facts are the ENTRY\'s own, for every entry of every slot of the fixture', () => {
        const seen = new Set();
        let n = 0;
        for (const [p, regions] of Object.entries(doc.preset_sidecars)) {
            for (const [name, entry] of Object.entries(regions)) {
                const f = sidecarEntryFacts(sidecarOf(doc, p, name));
                expect(f.substrate, `${p}/${name}`).toBe(entry.substrate);
                expect(f.payloadKeys, `${p}/${name}`).toEqual(Object.keys(entry.playable_payload));
                expect(f.payloadBytes, `${p}/${name}`).toBe(Buffer.byteLength(
                    JSON.stringify(entry.playable_payload, null, JSON_BLOCK_INDENT), 'utf8'));
                expect(f.gridCell, `${p}/${name}`).toEqual(
                    entry.grid_cell ? { gx: entry.grid_cell.gx, gy: entry.grid_cell.gy } : null);
                expect(f.biome, `${p}/${name}`).toBe(entry.biome?.name ?? entry.biome?.id ?? null);
                seen.add(entry.substrate);
                n += 1;
            }
        }
        expect(n).toBeGreaterThan(0);
        expect(seen.size).toBeGreaterThan(1);
    });

    /**
     * ⛓⛓ **THE BADGE IS `substrate`, NEVER `render_hint`** — the play-time host
     * reads `substrate` and ignores the hint. ⛔ The corpus CANNOT tell the two
     * apart where both are present: measured over every committed entry, the
     * hint equals the substrate on all 1,122 that carry one (and 270 carry
     * none). So the discriminating case is synthetic by necessity — a hint that
     * DISAGREES — and it is the only row that reds a badge reading the hint.
     */
    it('⛔ the badge is `substrate`, never `render_hint`, and the hint is a fact only '
        + 'where it DIFFERS', () => {
        const base = clone(sidecarOf(doc, '1', 'region_1_0'));
        const differs = sidecarEntryFacts({ ...base, render_hint: 'a_different_renderer' });
        expect(differs.substrate).toBe(base.substrate);
        expect(differs.renderHint).toBe('a_different_renderer');
        expect(sidecarEntryFacts({ ...base, render_hint: base.substrate }).renderHint).toBeNull();
        const { render_hint: _drop, ...noHint } = base;
        const f = sidecarEntryFacts(noHint);
        expect(f.substrate).toBe(base.substrate);
        expect(f.renderHint).toBeNull();
    });

    it('⛔ no entry, no facts — a region with no sidecar has no room to describe', () => {
        const regionsWithout = Object.keys(doc.regions['1'])
            .filter((r) => !sidecarOf(doc, '1', r));
        expect(regionsWithout.length).toBeGreaterThan(0);
        for (const r of regionsWithout) {
            expect(sidecarEntryFacts(sidecarOf(doc, '1', r)), r).toBeNull();
        }
        expect(sidecarEntryFacts([])).toBeNull();
        expect(sidecarEntryFacts('maze')).toBeNull();
    });

    /**
     * ⛓ The size is memoised on the payload OBJECT — the record is
     * copy-on-write, so an op that writes a payload hands out a NEW object and
     * the block must measure that one, not answer from the old.
     */
    it('⛓ an edited payload is re-measured — the size memo is keyed on identity', () => {
        const entry = sidecarOf(doc, '3', 'region_1_0');
        const before = sidecarEntryFacts(entry).payloadBytes;
        const edited = { ...entry, playable_payload: { ...entry.playable_payload, s0: 'x' } };
        const after = sidecarEntryFacts(edited).payloadBytes;
        expect(after).toBe(Buffer.byteLength(
            JSON.stringify(edited.playable_payload, null, JSON_BLOCK_INDENT), 'utf8'));
        expect(after).toBeGreaterThan(before);
        expect(sidecarEntryFacts(entry).payloadBytes).toBe(before);
    });
});
