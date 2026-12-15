/**
 * ⛓⛓ CONTENT SETS HAZ-2 — **THE APWORLD EDITOR LOADS A WORLD'S "WHAT EXISTS" PACKS** (⚖ the maintainer 2026-12-06,
 * uuid ca7c5186, "Work like the pipeline": "The APWorld editor loads a world's 'what exists' packs, so the box places
 * hazards under the harmless rule there too, and every other 'what exists' pack works in the editor as well"; and
 * uuid c2bd8b47, "Yes, keep them": "The regenerated room keeps the world's packs (furniture, ledges, hazards)").
 *
 * Three paths, each with its pin and its mutation red:
 *   (1) a REGENERATE whose settings bag names `exists` (the hazards shortcut ticked in the editor's form);
 *   (2) an INITIALISE whose bag names `exists` — the job loads the set (`attachJobContent` → `args.contentSet`), the
 *       initialise composes with it and records the list in `procgen_metadata[p].exists`;
 *   (3) a regenerate whose bag names NOTHING in a document that records `procgen_metadata[p].exists` — the room keeps
 *       the world's packs (`worldContent.existsForRebuild`).
 * And byte-equality: a bag and a document that name no `exists` take exactly the path they took before.
 *
 * Measured at the base (HAZ-1 `44937556d4`, a git-archive of it) before this was built: the editor's old *Enable
 * hazards* box placed 3 per room through the old path; the new shortcut REFUSED both an initialise ("the world's
 * content stack [maze, hazards] was not loaded") and every regenerate ("a "maze" region needs the content pack(s)
 * [maze, hazards], and no loaded content set holds them"); and regenerating a scattered-biome room of the committed
 * `tile_kinds_demo` document REFUSED ("maze biome "scattered" places tile kinds, but the world names no pack under
 * "what exists"") in 5 of its 9 rooms — after: all 9 land, the 5 with their tile kinds, the other 4 byte-equal.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import {
    CONTENT_SET_KEY, RECORDED_EXISTS_KEY, existsForRebuild, isContentSet,
} from '../procgenPipeline/worldContent.js';
import { HAZARDS_PACK_ID } from '../mazeRoom/mazeHazardsGen.js';
import { hazardsNeutral } from '../mazeRoom/mazeHazardLaw.js';
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { composeRegenerateArgs } from './regionGenerationFlow.js';
import { regenerateRegionEntry } from './regionRegenerate.js';
import { INITIALISE_JOB, attachJobContent } from './regionGenerationRun.js';
import { initialiseSlot } from './slotInitialise.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const read = (rel) => JSON.parse(readFileSync(join(ROOT, 'frontend', 'presets', rel), 'utf8'));
const ADVENTURE = read('adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json');
const TILE_KINDS_DEMO = read('tile_kinds_demo/AP_1/AP_1_rules.json');
const bytes = (o) => JSON.stringify(o);
const io = nodePackIo();
const P = '1';
const TARGET = 'maze';
const EXISTS = Object.freeze([HAZARDS_PACK_ID]);
const defaults = () => ({ ...substrateRegistry.get(TARGET).defaultProcgenParams });
const hazardsOf = (entry) => entry?.playable_payload?.hazards ?? [];
/** A room with hazards is neutral under the law (a room the law skips — priced, an unreadable axis — has none). */
const neutral = (entry) => {
    const w = deserializeMazeWorld(entry.playable_payload);
    return !(w.hazards ?? []).length || hazardsNeutral(w, w.hazards).neutral;
};
/** An initialise result without its wall-clock `ms`. */
const timeless = (res) => bytes({ ...res, ms: undefined });

/** `doc` with an initialise's result written the way the op writes it (a COPY). */
function withResult(doc, res) {
    const copy = structuredClone(doc);
    copy.preset_sidecars = { ...(copy.preset_sidecars ?? {}), [P]: res.entries };
    copy.procgen_metadata = { ...(copy.procgen_metadata ?? {}), [P]: res.procgen_metadata };
    for (const { region, exit } of res.returnExits) copy.regions[P][region].exits.push(exit);
    return copy;
}
const initialiseJob = (bag) => ({ job: INITIALISE_JOB, doc: ADVENTURE, player: P, substrate: TARGET, bag });
const PLAIN = initialiseSlot({ doc: ADVENTURE, player: P, substrate: TARGET });
const PLAIN_DOC = withResult(ADVENTURE, PLAIN);
const REGIONS = Object.keys(PLAIN.entries);
const regenArgs = (doc, region, bag) => composeRegenerateArgs(doc, P, region, TARGET, { ...bag, seed: 7 });

describe('⛓ HAZ-2 (1) — a regenerate whose bag names "what exists" (the hazards shortcut) loads the pack', () => {
    it('premise: the plain initialise lands, and names no exists', () => {
        expect(PLAIN.ok, PLAIN.why).toBe(true);
        expect(RECORDED_EXISTS_KEY in PLAIN.procgen_metadata).toBe(false);
    });

    it('the job carries the set holding the pack; every region lands, some with hazards, every room neutral', async () => {
        let withHazards = 0;
        for (const region of REGIONS) {
            const args = regenArgs(PLAIN_DOC, region, { ...defaults(), exists: [...EXISTS] });
            // eslint-disable-next-line no-await-in-loop
            const job = await attachJobContent(args, io);
            expect(isContentSet(job.regionParams[CONTENT_SET_KEY]), region).toBe(true);
            expect(job.regionParams[CONTENT_SET_KEY].ids, region).toContain(HAZARDS_PACK_ID);
            const res = regenerateRegionEntry(job);
            expect(res.ok, `${region}: ${res.threw}`).toBe(true);
            if (hazardsOf(res.entry).length) withHazards += 1;
            expect(neutral(res.entry), region).toBe(true);
        }
        expect(withHazards, 'no region got a hazard').toBeGreaterThan(0);
    });

    it('MUTANT — the job not attached: the regenerate is REFUSED by name (what the editor did before HAZ-2)', () => {
        const res = regenerateRegionEntry(regenArgs(PLAIN_DOC, REGIONS[0], { ...defaults(), exists: [...EXISTS] }));
        expect(res.ok).toBe(false);
        expect(res.threw).toMatch(/needs the content pack\(s\) \[maze, hazards\]/);
    });
});

describe('⛓ HAZ-2 (2) — an initialise whose bag names "what exists" loads the pack, places, and records the list', () => {
    const bag = { ...defaults(), exists: [...EXISTS] };

    it('the job carries the loaded set; the initialise places neutral hazards and records `exists`', async () => {
        const job = await attachJobContent(initialiseJob(bag), io);
        expect(isContentSet(job[CONTENT_SET_KEY])).toBe(true);
        expect(job[CONTENT_SET_KEY].ids).toContain(HAZARDS_PACK_ID);
        const res = initialiseSlot(job);
        expect(res.ok, res.why).toBe(true);
        const entries = Object.values(res.entries);
        expect(entries.filter((e) => hazardsOf(e).length).length).toBeGreaterThan(0);
        for (const e of entries) expect(neutral(e)).toBe(true);
        expect(res.procgen_metadata[RECORDED_EXISTS_KEY]).toEqual([...EXISTS]);
    });

    it('MUTANT — the job not attached: the initialise is refused by name', () => {
        expect(() => initialiseSlot(initialiseJob(bag))).toThrow(/the world's content stack \[maze, hazards\] was not loaded/);
    });
});

describe('⛓ HAZ-2 (3) — a regenerate whose bag names nothing keeps the DOCUMENT\'s recorded "what exists"', () => {
    const recorded = structuredClone(PLAIN_DOC);
    recorded.procgen_metadata[P] = { ...recorded.procgen_metadata[P], [RECORDED_EXISTS_KEY]: [...EXISTS] };

    it('existsForRebuild: the params\' own list when they carry the key (even empty), else the document\'s', () => {
        expect(existsForRebuild({}, recorded, P)).toEqual([...EXISTS]);
        expect(existsForRebuild({ exists: [] }, recorded, P)).toEqual([]);
        expect(existsForRebuild({ exists: ['x'] }, recorded, P)).toEqual(['x']);
        expect(existsForRebuild({}, PLAIN_DOC, P)).toEqual([]);
    });

    it('every region lands exactly as with the list named in the bag (the same entry, byte for byte)', async () => {
        for (const region of REGIONS) {
            /* eslint-disable no-await-in-loop */
            const fromDoc = regenerateRegionEntry(await attachJobContent(regenArgs(recorded, region, defaults()), io));
            const fromBag = regenerateRegionEntry(await attachJobContent(
                regenArgs(recorded, region, { ...defaults(), exists: [...EXISTS] }), io));
            /* eslint-enable no-await-in-loop */
            expect(fromDoc.ok, `${region}: ${fromDoc.threw}`).toBe(true);
            expect(bytes(hazardsOf(fromDoc.entry)), region).toBe(bytes(hazardsOf(fromBag.entry)));
        }
    });

    it('MUTANT — the document\'s list not read by the job: the synchronous seam still names it, so the regenerate is REFUSED', () => {
        const res = regenerateRegionEntry(regenArgs(recorded, REGIONS[0], defaults()));
        expect(res.ok).toBe(false);
        expect(res.threw).toMatch(/needs the content pack\(s\) \[maze, hazards\]/);
    });

    it('the committed tile_kinds_demo: every room regenerates, and its scattered rooms keep their tile kinds', async () => {
        const rooms = Object.keys(TILE_KINDS_DEMO.preset_sidecars[P]);
        let kept = 0;
        for (const region of rooms) {
            const args = composeRegenerateArgs(TILE_KINDS_DEMO, P, region, TARGET, { ...defaults(), seed: 3 });
            // eslint-disable-next-line no-await-in-loop
            const res = regenerateRegionEntry(await attachJobContent(args, io));
            expect(res.ok, `${region}: ${res.threw}`).toBe(true);
            if (res.entry.playable_payload.tileKinds) kept += 1;
        }
        // Measured: 5 of the 9 rooms are scattered (they refused before HAZ-2), and each keeps its tile kinds.
        expect(kept).toBe(5);
    });
});

describe('⛓ HAZ-2 — byte-equality: a bag and a document that name no "what exists" take the path they took before', () => {
    it('attachJobContent answers the args THEMSELVES (no load) for a regenerate and an initialise that name none', async () => {
        const regen = regenArgs(PLAIN_DOC, REGIONS[0], defaults());
        expect(await attachJobContent(regen, io)).toBe(regen);
        const init = initialiseJob(defaults());
        expect(await attachJobContent(init, io)).toBe(init);
    });

    it('an initialise through the job is the bare initialise, byte for byte (no `exists` recorded)', async () => {
        const viaJob = initialiseSlot(await attachJobContent(initialiseJob(defaults()), io));
        const bare = initialiseSlot({ doc: ADVENTURE, player: P, substrate: TARGET, bag: defaults() });
        expect(timeless(viaJob)).toBe(timeless(bare));
        expect(RECORDED_EXISTS_KEY in viaJob.procgen_metadata).toBe(false);
    });
});
