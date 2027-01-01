/**
 * ⛓⛓ SEEDLING SWIM S2 D1 — **THE ATLAS INSTALL KNOB** (`seedlingAtlasId`,
 * `flashSeedlingLibrary.js`). A bag key names an atlas by its served `atlas_id`;
 * absent = the starter. These rows drive the knob the way the panel does — the
 * picker writes the bag, `presetRun.buildRunFromState` builds the run, the
 * headless runner builds the world — and read the atlas off the WORLD
 * (`region_atlas.atlas_id`, every placed room's `atlas_ref`), so a knob that is
 * recorded but never reaches the install goes red here (mutant (a)).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, it, expect, afterEach, beforeAll } from 'vitest';

import {
    substrateRegistryEntry as entry,
    FLASH_SEEDLING_SUBSTRATE_ID,
    SEEDLING_STARTER_ATLAS,
    SEEDLING_PLAYTHROUGH_ATLAS,
    SEEDLING_INSTALLABLE_ATLASES,
    SEEDLING_ATLAS_ID_KEY,
    buildSeedlingAtlasRegionParams,
    seedlingAtlasDocById,
    renderSeedlingAtlasProcgenParams,
} from './flashSeedlingLibrary.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const readJson = (rel) => JSON.parse(readFileSync(ROOT + rel, 'utf8'));
const INDEX = readJson('frontend/modules/flashPanel/atlases/atlas_files.json');

let buildRunFromState;
let runPresetHeadless;
beforeAll(async () => {
    const { REGISTRY_LIBRARIES } = await import('../../../scripts/procgen/reference/registry.mjs');
    for (const rel of REGISTRY_LIBRARIES) {
        // eslint-disable-next-line no-await-in-loop
        await import(ROOT + rel);
    }
    ({ buildRunFromState, runPresetHeadless } = await import('../procgenPipeline/presetRun.js'));
});
afterEach(() => { entry.prepareSphereGrowth({}); entry.applyPipelineConfig({}); });

const STATES = Object.freeze({
    sphereGrowth: { seed: 1, startSubstrate: 'maze', sphereCount: 2, fillerCount: 0, maxItemsPerRegion: 1 },
    shuffledSpiral: { seed: 1, regionWidth: 8, regionHeight: 6 },
});
async function worldOf(mode, params, { swim = mode === 'shuffledSpiral' } = {}) {
    const state = {
        mode, params: { ...STATES[mode], ...params },
        // ⛓ BOUNCE-1: the spiral KEEPS a room's own gates, and the playthrough atlas's rooms gate on the conch — with no
        //   Progressive Swim in the pool its spiral world could not be finished (14/20 seeds), which its compile now refuses
        //   (pinned below).
        scenario: { items: { key_blue: 1, victory: 1, ...(swim ? { 'Progressive Swim': 1 } : {}) }, obstacles: {} },
        substrateQuotas: { maze: 2, [FLASH_SEEDLING_SUBSTRATE_ID]: 1 }, substrateMix: {}, substrateMode: 'quotas',
    };
    const { rulesJson } = await runPresetHeadless(buildRunFromState(structuredClone(state)));
    const refs = Object.values(rulesJson.preset_sidecars['1'])
        .filter((s) => s.substrate === FLASH_SEEDLING_SUBSTRATE_ID)
        .map((s) => s.playable_payload.atlas_ref);
    return { atlasId: rulesJson.region_atlas?.['1']?.atlas_id, refs };
}

/** The picker's DOM, just enough of it: `select`/`option`/`div`/`label` with their events. */
function withFakeDocument(fn) {
    const el = (tag) => ({
        tag, children: [], dataset: {}, listeners: {}, value: '', textContent: '',
        appendChild(c) { this.children.push(c); return c; },
        addEventListener(type, f) { this.listeners[type] = f; },
    });
    const prior = globalThis.document;
    globalThis.document = { createElement: el };
    try { return fn(); } finally { globalThis.document = prior; }
}
const findSelect = (node) => (node.tag === 'select' ? node : node.children.map(findSelect).find(Boolean) ?? null);

describe('flash_seedling — the atlas install knob (S2 D1)', () => {
    it('the installable atlases are the bundled starter and playthrough, each served under its own id', () => {
        expect(SEEDLING_INSTALLABLE_ATLASES.map((a) => a.atlas_id))
            .toEqual([SEEDLING_STARTER_ATLAS.atlas_id, SEEDLING_PLAYTHROUGH_ATLAS.atlas_id]);
        for (const atlas of SEEDLING_INSTALLABLE_ATLASES) {
            const row = INDEX.atlases.find((a) => a.atlas_id === atlas.atlas_id);
            expect(row, `atlas_files.json lists ${atlas.atlas_id}`).toBeTruthy();
            expect(readJson(`frontend/modules/flashPanel/atlases/${row.file}`)).toEqual(atlas);
        }
    });

    it('an id outside them is refused by name, never swapped for the starter', () => {
        expect(() => seedlingAtlasDocById('seedling-00000000'))
            .toThrow(/seedlingAtlasId "seedling-00000000" names no installable atlas/);
        expect(() => entry.applyPipelineConfig({ atlasId: 'seedling-00000000' })).toThrow(/names no installable/);
        expect(() => entry.applyPipelineConfig({ atlasDoc: SEEDLING_STARTER_ATLAS,
            atlasId: SEEDLING_PLAYTHROUGH_ATLAS.atlas_id })).toThrow(/one config installs one atlas/);
    });

    it('absent, the bag builds the regionParams and the spiral config it always built', () => {
        expect(buildSeedlingAtlasRegionParams({ params: {} })).toEqual({ seedlingAtlas: { hostChildren: true } });
        expect(entry.pipelineConfigFromParams({ params: {} })).toBe(null);
        expect(entry.pipelineConfigFromParams({ params: { [SEEDLING_ATLAS_ID_KEY]: SEEDLING_STARTER_ATLAS.atlas_id } }))
            .toBe(null);
        expect(entry.pipelineConfigFromParams({ params: { [SEEDLING_ATLAS_ID_KEY]: SEEDLING_PLAYTHROUGH_ATLAS.atlas_id } }))
            .toEqual({ atlasId: SEEDLING_PLAYTHROUGH_ATLAS.atlas_id });
    });

    it.each(Object.keys(STATES))('%s: no knob → the starter; the picker set to the playthrough → every placed room '
        + 'is a playthrough room (mutant (a): the knob recorded but never installed)', async (mode) => {
        const plain = await worldOf(mode, {});
        expect(plain.atlasId).toBe(SEEDLING_STARTER_ATLAS.atlas_id);
        expect(plain.refs.length).toBeGreaterThan(0);
        expect(new Set(plain.refs)).toEqual(new Set([SEEDLING_STARTER_ATLAS.atlas_id]));

        const bag = {};
        const node = withFakeDocument(() => renderSeedlingAtlasProcgenParams({ params: bag }));
        const select = findSelect(node);
        expect(select.children.map((o) => o.value)).toEqual(SEEDLING_INSTALLABLE_ATLASES.map((a) => a.atlas_id));
        expect(select.value).toBe(SEEDLING_STARTER_ATLAS.atlas_id);
        select.value = SEEDLING_PLAYTHROUGH_ATLAS.atlas_id;
        select.listeners.change();
        expect(bag).toEqual({ [SEEDLING_ATLAS_ID_KEY]: SEEDLING_PLAYTHROUGH_ATLAS.atlas_id });

        const picked = await worldOf(mode, bag);
        expect(picked.atlasId).toBe(SEEDLING_PLAYTHROUGH_ATLAS.atlas_id);
        expect(picked.refs.length).toBeGreaterThan(0);
        expect(new Set(picked.refs)).toEqual(new Set([SEEDLING_PLAYTHROUGH_ATLAS.atlas_id]));
    });

    it('⛔ BOUNCE-1 (⚖ the maintainer 2026-12-07, "Keep refusing"): the playthrough atlas in a shuffled spiral WITHOUT Progressive '
        + 'Swim in the pool cannot be finished, and its compile refuses it by name (seed 1, measured refused)', async () => {
        await expect(worldOf('shuffledSpiral', { [SEEDLING_ATLAS_ID_KEY]: SEEDLING_PLAYTHROUGH_ATLAS.atlas_id }, { swim: false }))
            .rejects.toThrow(/^shuffled spiral: \d+ location\(s\) can never be reached.*Victory_pickup.*no region of the world carries: Progressive Swim\b/);
    });

    it('BOUNCE-1, the other side: the STARTER atlas in a shuffled spiral without Progressive Swim compiles — not refused '
        + '(seed 1; measured 0/20 refused)', async () => {
        const { atlasId, refs } = await worldOf('shuffledSpiral', {}, { swim: false });
        expect(atlasId).toBe(SEEDLING_STARTER_ATLAS.atlas_id);
        expect(refs.length).toBeGreaterThan(0);
    });

    it('sphere growth installs the named atlas in prepareSphereGrowth — BEFORE any room is realised, where the '
        + 'tree\'s gate veto (`canHostExitGates`) reads it', () => {
        entry.prepareSphereGrowth({ params: { [SEEDLING_ATLAS_ID_KEY]: SEEDLING_PLAYTHROUGH_ATLAS.atlas_id } });
        expect(entry.rulesJsonBlocks().region_atlas.atlas_id).toBe(SEEDLING_PLAYTHROUGH_ATLAS.atlas_id);
        // ⛓ RULES (B): 168 -> 169 — `level_71__r14c12` gains its first door, the pit into L82.
        // ⛓ RULES logical-links: 169 -> 168 — `level_0__r1c6` loses its only doors: the L2 stairs and the
        //   L110 pit arrival bind to r8c0, the component the physics model's flood reaches from them.
        // ⛓ RULES burnable-trees: 168 -> 171 — the sub-regions split off along the trees that hold doors:
        //   L12 r42c29, L37 r12c6, L44 r6c4 (L40's r48c54 holds none).
        // ⛓ RULES re-closing locks: 171 -> 175 — the levels split at a button-only lock add zones with doors
        //   (L15's L16 arrival column, L16's L18-side pocket, L39's L40-side pocket and one more).
        // ⛓ RULES game-truth-gaps: 175 -> 178 — L57 is lifted from never-enter (⚖ 2026-10-06): `level_57` itself, and
        //   L58's two sub-regions whose doors back into L57 are now wired (r4c1, r6c5).
        // ⛓ R4b (rules-boss-locations): 178 -> 179 — L69 is lifted from never-enter (⚖ 2026-10-19): `level_69` itself.
        // ⛓ RULES rope-events: 179 -> 181 — L16 splits at its rope-silenced arrow lanes: r1c9 (the seven pits into L17)
        //   and r3c7 (the L17 arrival's pocket, with the stairs back down) hold doors; r6c8 holds none.
        // ⛓ RULES l55-waterfall: 181 -> 183 — all-water L52 is floored by its entry gate and splits into its three
        //   pools, each holding doors (r0c7 the L54 door, r2c2 the L55 door, r5c10 the L51/L56 doors).
        // ⛓ tile-primitives-pixelmask-l86: 183 -> 184 — a building's footprint is its Pixelmask: L0's house door (r6c5,
        //   the L1 door) and L93's door into L98 (r5c7) are zones of their own, and L93's r10c7 loses its only doors to r5c7.
        // ⛓ rules-l112-owl-rocklock: 184 -> 185 — L112 splits at its rock (the Owl's kill): r0c7 (the L113 doors) and r2c2
        //   (the L111 door) each hold doors.
        // ⛓ rules-no-hit-directional: 185 -> 187 — the witnessed no-hit gates split L22 (r0c6 the L21/L29 doors, r8c0 the
        //   L25/L30 doors) and L25 (r2c7 the L22/L28 doors, r3c2 the L26 door) at their wallflyer bands.
        // ⛓ rules-lavatrap-neck: 187 -> 188 — rule T splits L77 between its two doors: r2c0 (the L76 door) and r15c6
        //   (the L78 door) each hold one; L78's new sub-regions hold none (its doors stay in r0c2 / r0c16).
        // ⛓ rules-k-pursuit-resume: 188 -> 191 — rule K + (b) splits L72, L74 and L75 at their lavarunners' leash cuts, so
        //   each one's two doors fall in two zones (L72 r0c11 / r11c6, L74 r2c2 / r8c18, L75 r0c4 / r13c3).
        // ⛓ rules-ap-chest-solid: 191 -> 194 — a one-sided AP chest splits L11 (r0c2 the L3 door, r4c2 the L10 stairs) and L38
        //   (r0c9 the L39 door, r8c9 the L37 door), and L25's chest pocket r7c6 takes the L28 door from r2c7.
        // ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): 194 -> 196 — L61's L63 door (r6c12) and L71's
        //   L72 door (r6c16) fall in one-way pockets, so each level's doors fall in one more zone.
        // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates; measured at the tip): 196 -> 197 (measured per room) — L40's L39/L43 doors and stair stand in r35c20, a
        //   zone of its own (r26c13 keeps the pits); L98's one zone re-keys level_98 -> level_98__r3c3. Six new door-less
        //   sub-regions (L40 r30c10/r31c8/r48c46/r51c46, L54 r20c6, L98 r2c4) are no zones.
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): 197 -> 196, L16's r3c7 is gone.
        // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): 196 -> 197, L3's west exit is its own region (r4c0).
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): 197 -> 198, L8 is two parts.
        // ⛓ rules-l88-drill (⚖ the maintainer 2027-01-01): 198 -> 201, L28, L88 and L91 have one part more each.
        expect(entry.zoneCount).toBe(201);
        entry.prepareSphereGrowth({ params: {} });
        expect(entry.rulesJsonBlocks().region_atlas.atlas_id).toBe(SEEDLING_STARTER_ATLAS.atlas_id);
    });

    it('a zone realised from regionParams naming the playthrough installs it (the top-down / initialise path)', () => {
        const specs = entry.buildZoneSpecs({ region_id: 'r', exitSpecs: [{ side: 'north' }], locationSpecs: [] },
            buildSeedlingAtlasRegionParams({ params: { [SEEDLING_ATLAS_ID_KEY]: SEEDLING_PLAYTHROUGH_ATLAS.atlas_id } }));
        expect(specs.atlasId).toBe(SEEDLING_PLAYTHROUGH_ATLAS.atlas_id);
        const zone = entry.generateZoneForSpecs(specs);
        expect(zone.payload.atlas_ref).toBe(SEEDLING_PLAYTHROUGH_ATLAS.atlas_id);
        expect(entry.rulesJsonBlocks().region_atlas.atlas_id).toBe(SEEDLING_PLAYTHROUGH_ATLAS.atlas_id);
    });
});
