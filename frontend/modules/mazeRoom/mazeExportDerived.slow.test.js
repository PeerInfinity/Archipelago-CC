/**
 * mazeRoom/mazeAtlasDerivation — THE DERIVED EXPORT OVER THE WHOLE CORPUS (slow tier; lab-maze-export-derived-rules,
 * step 2, ⚖ the maintainer 0a1abd90; on top of lab-maze-export-refuse-gates, ⚖ 5c184d5c / 5be4aa6b / a96041c3).
 *
 * The 38 presets' 1,192 maze payloads (the main rules files; the six multiworld `_P*` copies are not swept). A room
 * with a feature is judged by C0's table and, where it may export, exports with the engine's own rules.
 *   · The decision (`exportVerdictsOf`): 71 rooms refuse — `shared_world` (Seedling, 66), off-grid tile kinds (5); in
 *     those rooms counted rules in a priced room (7) and lava pulls (4) refuse too. 1,121 pass (Refuse-now: 446).
 *   · Through the REAL compile, each room a one-room library: 1,103 export (Refuse-now's 444 byte-equal, Phase 0 § 4;
 *     659 newly, with the engine's rules), 9 refuse with the sentence, 80 refuse earlier as at base (49 AP-separator
 *     region ids, 31 multi-component floors — all Seedling).
 *   · ⛓ NEVER WEAKER than the extractor: every derived room's exported rule implies the extractor's, every inventory.
 *   · (NEVER LOOSER than native `step()` over the corpus is the TRAIN tier's: `mazeExportDerived.train.test.js`.)
 *   · Saved as one-room libraries: 747 VERSIONS, 5 won't-play drafts naming the room (Refuse-now: 418), 440 drafts as
 *     at base for another reason.
 *   · Each preset saved as ONE whole set (`generatedMazeLibrary`): none is a draft naming a refused room (Refuse-now:
 *     26), and no exit is unreachable but under its room's own `False_` gate (design-11 S2 (i)).
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { evaluateRuleAgainstInventory, evaluateRuleWithInventory } from '../shared/procgen/library.js';
import { emptyMazeOverlay, exportVerdictsOf, inexpressibleFeaturesOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { librarySaveOf } from './mazeLibraryMembers.js';
import { generatedMazeLibrary } from './mazeSetMap.fixtures.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { axisOf, derive, inventories } from './mazeDerivationStatus.fixture.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));

function rulesFiles() {
    const out = [];
    for (const game of readdirSync(PRESETS).sort()) {
        const g = join(PRESETS, game);
        if (!statSync(g).isDirectory()) continue;
        for (const seed of readdirSync(g).sort()) {
            const f = join(g, seed, `${seed}_rules.json`);
            if (existsSync(f)) out.push([`${game}/${seed}`, f]);
        }
    }
    return out;
}

/** ⛓ The PIN — refused rooms per preset (every preset not named refuses none). Refuse-now refused 746 in 29. */
const REFUSED_PER_PRESET = Object.freeze({
    'seedling_playthrough_maze/AP_1': 70, 'tile_kinds_demo/AP_1': 5,
});
// ⛓ rules-l88-drill (⚖ the maintainer 2027-01-01): seedling_playthrough_maze 68 -> 70, shared_world 68 -> 70 — L88 and L91 are two parts of one level
//   world each, at their drills.
// ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): seedling_playthrough_maze 67 -> 68, L94 is one level world since its strip r3c4 is pruned, and
//   refuses as every level world does (shared_world); its two plain rooms had no feature the export refuses.
// ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates; ⚖ the maintainer 2026-12-08 "Accept, L98 refused (Recommended)"):
//   seedling_playthrough_maze 66 -> 67 — ALL OF L98 REFUSED (split level world, as L40): K-b′ splits L98 at its jellyfish
//   into r2c4 + r3c3, so its one payload (held by level_98__r2c4, entrance [4,2]) is a two-component level world the
//   single-room export refuses by name (16 tiles, r3c3's, beyond the gate); at 4ff463e955 `level_98` was a plain room.
/** Rooms carrying each refusal (a room may carry several). */
// Train 311 (rule T on every trap) moved the old per-feature pin obstacles 732→733: +1 = maze room level_108__r2c0, whose
// tongue gates cut the AP sub-region level_108__r14c8. That room already refused here (shared_world, lava_pull), so no pin below moved.
// ⛓ tile-k-bprime-lure: shared_world 66 -> 67, level_98__r2c4 (above).
// ⛓ tile-k-bprime-lure: rule_gate 7 → 8, measured at the K-b′ tip (base: L0, L53, L63, L65, L71, L73, L100; tip: those + L40).
// The cause is K-b′'s ×2 LURE GATE: L40 (level_40__r0c53, already refused for shared_world) now carries
// Has(Progressive Shield, count 2), a counted rule, and the priced search holds a SET inventory ("refuses a counted rule by name").
// ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): shared_world 67 -> 68, L94 (above).
const ROOMS_PER_REFUSAL = Object.freeze({ shared_world: 70, tileKinds: 5, rule_gate: 8, lava_pull: 4 });
/** The whole-preset saves that are won't-play drafts naming a refused room. Refuse-now: 26 presets. */
const WHOLE_SET_REFUSED = Object.freeze([]);

const SAYS = /cannot be exported: it carries .* LOOSER than the room/s;
const TRUE = { rule: 'True_' };
/** Does `exit` ask that the very room it leads to is in logic (a way back; `procgenPipeline/waysBack.js`)? */
const asksForItsTarget = (exit) => [exit?.access_rule, ...(exit?.access_rule?.children ?? [])]
    .some((c) => c?.rule === 'CanReachRegion' && c.args.region_name === exit.connected_region);
/** `rule` with every "that room is in logic" answered from `reached`. */
const regionsAnswered = (rule, reached) => {
    if (rule?.rule === 'CanReachRegion') return { rule: reached.has(rule.args.region_name) ? 'True_' : 'False_' };
    return rule?.children ? { ...rule, children: rule.children.map((c) => regionsAnswered(c, reached)) } : rule;
};
/** What a rule says to a player with every item of `full` and every region they can reach: true, false (nobody can ever meet it), or undefined (a helper). */
const judgeOf = (rules, full) => {
    const says = (rule, reached) => evaluateRuleWithInventory(regionsAnswered(rule ?? TRUE, reached), full);
    const starts = rules.start_regions?.['1'];
    const reached = new Set(Array.isArray(starts) ? starts : starts?.default ?? []);
    for (let before = -1; before !== reached.size;) {
        before = reached.size;
        for (const name of [...reached]) for (const e of rules.regions['1'][name]?.exits ?? []) if (says(e.access_rule, reached) !== false) reached.add(e.connected_region);
    }
    return (rule) => says(rule, reached);
};

/** A one-room region library holding `payload`, with the library fields a save validates. */
const oneRoomLibrary = (region, payload) => ({
    schema_version: 1, library_id: 'corpus', name: 'corpus', description: 'corpus', provenance: { generator: 'corpus' },
    entries: [{
        entry_id: region.replace(/[^A-Za-z0-9_]/g, '_'), name: region, substrate: 'maze',
        region_size: { width: payload.width, height: payload.height },
        exit_sides: [...new Set((payload.exits ?? []).map((x) => x.side).filter(Boolean))],
        payload, carried_rules: null, location_slots: (payload.items ?? []).length,
    }],
});

/** Every item a rule names (`Has`, `HasAll`, `HasAllCounts`, …), at its highest count — a set's "full inventory". */
function itemsOf(rule, out = new Map()) {
    if (!rule || typeof rule !== 'object') return out;
    const put = (n, c) => out.set(n, Math.max(out.get(n) ?? 0, c));
    const a = rule.args ?? {};
    if (typeof a.item_name === 'string') put(a.item_name, a.count ?? 1);
    for (const n of a.item_names ?? []) put(n, a.count ?? 1);
    for (const [n, c] of Object.entries(a.item_counts ?? {})) put(n, c);
    for (const c of rule.children ?? []) itemsOf(c, out);
    for (const v of Object.values(a)) if (v && typeof v === 'object') itemsOf(v, out);
    return out;
}

describe('⛓⛓ every committed maze payload: it exports with the engine\'s rules, or the export refuses it BY NAME', () => {
    it('the corpus, swept', { timeout: 900_000 }, () => {
        const presets = new Set();
        let rooms = 0;
        const refusedPer = {};
        const perRefusal = {};
        const compiled = { ok: 0, refused: 0, other: 0 };
        const saved = { version: 0, refusedDraft: 0, otherDraft: 0 };
        const wholeRefused = [];
        const wholeCompiled = [];
        const whole = { ungated: [], undecidable: [], wantUndecidable: [], waysBack: 0, notAsEntrance: [], never: [], wantNever: [] };
        const weaker = [];
        let derivedRooms = 0;
        const notDerived = []; // compiled and holds a feature, yet exported without the engine's rules
        let featured = 0;
        for (const [name, file] of rulesFiles()) {
            const rules = JSON.parse(readFileSync(file, 'utf8'));
            let any = false;
            for (const sidecars of Object.values(rules.preset_sidecars ?? {})) {
                for (const [region, entry] of Object.entries(sidecars ?? {})) {
                    if (entry?.substrate !== 'maze' || entry.playable_payload === undefined) continue;
                    any = true;
                    rooms += 1;
                    presets.add(name);
                    const payload = entry.playable_payload;
                    const judged = inexpressibleFeaturesOf(payload).length > 0;
                    const { refusals } = judged ? exportVerdictsOf(payload) : { refusals: [] };
                    if (refusals.length > 0) {
                        refusedPer[name] = (refusedPer[name] ?? 0) + 1;
                        for (const f of new Set(refusals.map((r) => r.feature))) perRefusal[f] = (perRefusal[f] ?? 0) + 1;
                    }
                    const library = { library_id: 'corpus', entries: [{ entry_id: region, substrate: 'maze', payload }] };
                    let out = null;
                    try {
                        out = rulesJsonOf({ record: () => ({ library, overlay: emptyMazeOverlay() }) }, {}, { compileRegionAtlas });
                        compiled.ok += 1;
                        expect(refusals, `${name} ${region} compiled though the decision refuses it`).toEqual([]);
                    } catch (e) {
                        if (SAYS.test(e.message)) {
                            compiled.refused += 1;
                            expect(e.message, `${name} ${region}`).toContain(`the room "${region}"`);
                        } else {
                            compiled.other += 1;
                        }
                    }
                    if (out && judged) {
                        featured += 1;
                        if (out.derivation.rooms.length === 0) notDerived.push(`${name} ${region}`);
                    }
                    if (out && out.derivation.rooms.length > 0) {
                        derivedRooms += 1;
                        // ⛓ NEVER WEAKER THAN THE EXTRACTOR: the exported rule implies the extractor's, every inventory
                        const world = deserializeMazeWorld(structuredClone(payload));
                        const d = derive(world);
                        expect(d.ok, `${name} ${region}`).toBe(true);
                        const want = Object.fromEntries(d.compiled.exits.map((x) => [x.id, x.rule]));
                        const { list } = inventories(axisOf(world, d.compiled));
                        for (const exit of out.atlas.regions[0].exits) {
                            for (const inv of list) {
                                const items = new Set(inv.keys());
                                if (evaluateRuleAgainstInventory(exit.access_rule ?? TRUE, items)
                                    && !evaluateRuleAgainstInventory(want[exit.exit_id], items)) weaker.push(`${name} ${region} ${exit.exit_id}`);
                            }
                        }
                    }
                    const save = librarySaveOf({ library: oneRoomLibrary(region, payload), overlay: emptyMazeOverlay() }, 'version');
                    if (!save.draft) saved.version += 1;
                    else if (SAYS.test(save.wontPlay)) saved.refusedDraft += 1;
                    else saved.otherDraft += 1;
                }
            }
            if (!any) continue;
            // ⛓ `seedling_playthrough_maze` cannot become one library at all (its 3 counted-Shield rooms refuse capture,
            //   `mazeLabCapture.js`) — that is the capture's refusal, not the export's, and the same at base.
            let gen = null;
            try { gen = generatedMazeLibrary(rules); } catch { /* not a library */ }
            if (!gen) continue;
            const wholeSave = librarySaveOf({ library: gen.library, overlay: gen.overlay }, 'version');
            if (wholeSave?.draft && SAYS.test(wholeSave.wontPlay)) wholeRefused.push(name);
            // ⛓ design-11 S2 (i): NO TARGET IS UNREACHABLE BUT BY ITS ROOM'S OWN GATE. Under the set's full inventory, a
            //   derived room's exit that is decidably unreachable must stand under a gate nobody can ever meet (the
            //   procgen_topdown generator lowers a source-world "never" to such a logic gate on the exit tile), never
            //   an arrival cell priced as a dead end. Helper rules (`can_lift_rocks` …) are undecidable here; counted.
            //   The atlas is the version's own member (the save compiled it; no second compile here).
            const atlas = wholeSave.draft ? null : wholeSave.members.find((m) => m.role === 'atlas')?.doc;
            if (!atlas) continue;
            wholeCompiled.push(name);
            const full = new Map();
            for (const r of atlas.regions) for (const t of [...r.exits, ...r.locations]) itemsOf(t.access_rule, full);
            for (const r of Object.values(rules.regions['1'])) for (const e of r.exits ?? []) itemsOf(e.access_rule, full); // the document's rules may name others
            const says = judgeOf(rules, full);
            for (const r of atlas.regions) {
                if (inexpressibleFeaturesOf(gen.library.entries[r.map_ref].payload).length === 0) continue;
                const payload = gen.library.entries[r.map_ref].payload;
                const room = gen.library.entries[r.map_ref].name;
                const documentExit = (region, id) => rules.regions['1'][region]?.exits.find((e) => e.name === id);
                // Which entrance an exit answers: a library's entry has no wiring, the preset's room has.
                const answers = new Map(rules.preset_sidecars['1'][room].playable_payload.exits.map((x) => [x.exit_id, x.targetExitId]));
                for (const exit of r.exits) {
                    const id = `${name} ${room} ${exit.exit_id}`;
                    const cell = payload.exits.find((x) => x.exit_id === exit.exit_id);
                    const own = documentExit(room, exit.exit_id);
                    const v = says(exit.access_rule);
                    // ⛓ topdown-way-back: a way back asks that the room it leads to is in logic. It opens exactly when the
                    //   entrance it answers can be used, so what it should say is read off that ENTRANCE's rule.
                    const entrance = asksForItsTarget(own) ? documentExit(own.connected_region, answers.get(exit.exit_id)) : null;
                    const want = says((entrance ?? own)?.access_rule);
                    if (entrance) {
                        whole.waysBack += 1;
                        if (v !== want) whole.notAsEntrance.push(id);
                    } else if (v === undefined) whole.undecidable.push(id);
                    // A room's only door is where you arrive: its own lock keeps nobody in.
                    const onlyDoor = payload.exits.length === 1 && cell.x === payload.entrance.x && cell.y === payload.entrance.y;
                    if (!entrance && want === undefined && !onlyDoor) whole.wantUndecidable.push(id);
                    if (want === false) whole.wantNever.push(id);
                    if (v !== false) continue;
                    whole.never.push(id);
                    const gated = (payload.obstacles ?? []).some((o) => o.x === cell?.x && o.y === cell?.y
                        && says(payload.obstacleLib?.[o.id]?.clear_rule) === false);
                    if (!gated) whole.ungated.push(id);
                }
            }
        }
        // ⛔ non-vacuity: the sweep really read the corpus
        // ⛓ nes-maze-rom S4 concept_maze (2026-12-10): +1 preset, its 5 rooms all export: 38 -> 39 presets, 1,192 -> 1,197 rooms; compile ok 1102 -> 1107, derived 658 -> 662 (its four
        //   gated rooms), one-room saves version 747 -> 752; no refusal moved
        expect(presets.size).toBe(39);
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): 1,197 -> 1,196 rooms, L94's strip is pruned.
        expect(rooms).toBe(1196);
        // ⛓ the decision
        expect(refusedPer).toEqual(REFUSED_PER_PRESET);
        expect(Object.values(refusedPer).reduce((a, b) => a + b, 0)).toBe(75); // ⛓ rules-l88-drill: 73 -> 75, L88 and L91; ⛓ tile-k-bprime-lure: 71 -> 72, L98; level94-one-level1: 72 -> 73, L94
        expect(perRefusal).toEqual(ROOMS_PER_REFUSAL);
        // ⛓ the REAL compile. ⛓ tile-k-bprime-lure: ok 1103 -> 1102, other 80 -> 81 — L98's split (K-b′): the one-room
        //   level_98 compiled (and derived); its sidecar is level_98__r2c4 now, a floor of two components (shared_world), which
        //   the compile refuses by its own sentence, not SAYS. Measured per room, base 4ff463e955 vs tip: the only compile move.
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): other 81 -> 80, the strip's own room is gone (L94's room keeps refusing by its name's "__").
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): refused 9 -> 8, other 80 -> 81, L8's room is named level_8__r1c6 now and the compile refuses the "__" first.
        // ⛓ rules-l88-drill (⚖ the maintainer 2027-01-01): ok 1107 -> 1105, other 81 -> 83, L88's and L91's rooms are named by their first part now and the
        //   compile refuses the "__" first.
        expect(compiled).toEqual({ ok: 1105, refused: 8, other: 83 });
        // ⛓ never weaker than the extractor (never looser than native step(): `mazeExportDerived.train.test.js`)
        // ⛓ maze-door-locks: counted from the presets, not a number. 662 -> 664: seedling_atlas_sphere/AP_1's starting_house
        //   and owls_nest_entrance got their first locks.
        expect(notDerived).toEqual([]);
        expect(derivedRooms).toBe(featured);
        expect(featured).toBeGreaterThan(0);
        expect(weaker).toEqual([]);
        // ⛓ ⚖ 5be4aa6b: one-room saves
        // level94-one-level1: otherDraft 440 -> 439, the strip's own room.
        expect(saved).toEqual({ version: 752, refusedDraft: 5, otherDraft: 439 });
        // ⛓ ⚖ a96041c3: the whole-preset saves whose draft names a refused room
        expect(wholeRefused.sort()).toEqual([...WHOLE_SET_REFUSED].sort());
        expect(wholeCompiled.length).toBeGreaterThanOrEqual(20);
        expect(whole.ungated).toEqual([]);
        // ⛓ topdown-way-back: which exits nobody can ever use is counted from the presets, not a number.
        expect(whole.waysBack).toBeGreaterThan(0);
        expect(whole.notAsEntrance).toEqual([]);
        expect(whole.never.length).toBeGreaterThan(0);
        expect(whole.never).toEqual(whole.wantNever);
        // …and which ones a helper leaves open: 192 before the exits back had locks, 228 with them (12 more in each of AP_7 to 9).
        expect(whole.undecidable.length).toBeGreaterThan(0);
        expect(whole.undecidable).toEqual(whole.wantUndecidable);
    });
});
