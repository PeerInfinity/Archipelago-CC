/**
 * The street musician, from the ticked box to the world: the content set's document, where it counts, what the panel says, and that a
 * world without a set doesn't change. Built through the panel's own headless door on the committed packs.
 *
 * Mutants (each red): the document isn't cut; a late task stays in the list; an unknown last place passes; the mark is not set, or not
 * dropped by an import; sphere growth reads the installed document; the item list reads the installed one; a number of the set is
 * dropped, or stands on another skill; the hook drops `numbers`, or takes the set's without being asked; a world takes numbers
 * without the names.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import '../mazeRoom/mazeRoomLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import * as jtaLib from './jtaSubstrateWrapperLibrary.js';
import { jtaContentDocument, jtaContentNotes } from './jtaContentSet.js';
import { validateJtaDataset } from './datasetValidator.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { documentWorldSettingsOf } from '../procgenPipeline/worldContent.js';
import { buildRunFromState, mergedItemLib, panelDefaultParams, prepareRunFromState, runPresetHeadless } from '../procgenPipeline/presetRun.js';
import { deserializeSpiralEnvelope, newSpiralEnvelope, runSpiralStep, runSpiralToStep, serializeSpiralEnvelope } from '../procgenPipeline/spiralSteps.js';
import { ProcgenPipelineUI } from '../procgenPipeline/procgenPipelineUI.js';
import { build, resolveConfig } from '../../../scripts/procgen/spiral-step.js';

const SET = 'street-musician';
const io = nodePackIo();
const jta = jtaLib.substrateRegistryEntry;
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const vanilla = json('datasets/vanilla.json');
const bundle = (jtaRegions, content, more = {}) => ({ mode: 'shuffledSpiral', substrateMode: 'quotas', scenario: { items: {}, obstacles: {} },
    substrateQuotas: { jta: jtaRegions }, ...more, params: { seed: 1, ...(content ? { content: [content] } : {}), ...more.params } });
const world = async (...a) => (await runPresetHeadless(await prepareRunFromState(bundle(...a), { io }))).rulesJson;
const text = async (...a) => JSON.stringify(await world(...a));
const documentsOf = (rules) => Object.values(rules.preset_sidecars['1']).map((e) => e.playable_payload.jta_dataset).filter(Boolean);
const setDocument = () => jtaContentDocument({ content: [SET], mode: 'shuffledSpiral' }, io);
/** An io whose pack.json of the set is changed. */
const withPack = (change) => ({ ...io, readJson: async (url) => {
    const doc = await io.readJson(url);
    return url.endsWith(`${SET}/pack.json`) ? { ...doc, ...change } : doc;
} });
afterEach(() => jta.applyPipelineConfig({}));

describe('the set\'s document', () => {
    it('is the original with other names, and ends after the place its pack names', async () => {
        const doc = await setDocument();
        expect(validateJtaDataset(doc).ok).toBe(true);
        expect(doc.dataset_id.startsWith(`${SET}-`)).toBe(true);
        expect(doc.zones.at(-1).key).toBe(json('../../packs/street-musician/pack.json').ends_after.split('/')[1]);
        const words = new Set(['name', 'name_plural', 'icon', 'tooltip', 'description', 'provenance', 'dataset_id']);
        const bare = (d) => JSON.parse(JSON.stringify(d, (k, v) => (words.has(k) ? undefined : v)));
        const ids = new Set(doc.zones.flatMap((z) => z.tasks.map((t) => t.id)));
        const late = vanilla.prestige.sbtv_unlock_task_ids.filter((id) => ids.has(id));
        expect(late.length).toBeLessThan(vanilla.prestige.sbtv_unlock_task_ids.length);
        expect(bare(doc)).toEqual(bare({ ...vanilla, zones: vanilla.zones.slice(0, doc.zones.length),
            prestige: { ...vanilla.prestige, sbtv_unlock_task_ids: late } }));
        for (const [i, z] of doc.zones.entries()) {
            expect(z.name).not.toBe(vanilla.zones[i].name);
            z.tasks.filter((t) => !late.includes(t.id)).forEach((t) => expect(t.name).not.toBe(vanilla.zones[i].tasks.find((v) => v.id === t.id).name));
        }
    });
    it('leaves the text the game writes with live values to the game, and holds every other one', async () => {
        const doc = await setDocument();
        const texts = (d) => [...d.perks.map((p) => p.tooltip), ...d.items.map((p) => p.tooltip),
            ...d.prestige.unlockables.map((p) => p.description), ...d.prestige.repeatables.map((p) => p.description)];
        const original = texts(vanilla);
        const missing = texts(doc).flatMap((t, i) => (!t && original[i] ? [i] : []));
        expect(missing.map((i) => doc.perks[i].name)).toEqual(['Well-worn Songbook']);
    });
    it('a pack that ends after an unknown place is refused by name', async () => {
        await expect(jtaContentDocument({ content: [SET], mode: 'shuffledSpiral' }, withPack({ ends_after: 'jta:place/nowhere' })))
            .rejects.toThrow(/"street-musician": ends_after names "jta:place\/nowhere"/);
    });
    it('there is none for a set without words for this game, in another layout, or without zone locations', async () => {
        expect(await jtaContentDocument({ content: ['meta'], mode: 'shuffledSpiral' }, io)).toBe(null);
        expect(await jtaContentDocument({ content: [SET], mode: 'topDown' }, io)).toBe(null);
        expect(await jtaContentDocument({ content: [SET], mode: 'shuffledSpiral', params: { jtaZoneLocations: false } }, io)).toBe(null);
    });
});

describe('a world with the set', () => {
    it('is the same world under other names, with one document; a 16th region is refused', async () => {
        const named = await world(15, SET);
        const plain = await world(15);
        const [doc, ...others] = documentsOf(named);
        expect([doc.dataset_id, others.length]).toEqual([(await setDocument()).dataset_id, 0]);
        expect(documentsOf(plain)).toEqual([]);
        const original = new Map(doc.perks.map((p, i) => [p.name, vanilla.perks[i].name]));
        const back = (k, v) => (typeof v === 'string' ? original.get(v) ?? v : Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.map((x) => original.get(x) ?? x).sort() : v);
        const rulesOf = (r) => JSON.parse(JSON.stringify(r.regions, back));
        expect(rulesOf(named)).toEqual(rulesOf(plain));
        await expect(world(16, SET)).rejects.toThrow(/exceeds substrate zoneCount \(15\)/);
    });
    it('counts its zones from the set\'s document', async () => {
        expect(jta.pipelineConfigFromParams({ quota: 20, document: await setDocument() }).goalZone).toBe(14);
    });
    it('built without asking for the document is refused, not built under the original names', () => {
        expect(() => buildRunFromState(bundle(5, SET))).toThrow(/"jta" takes a document from the content set \[street-musician\]/);
    });
    it('spiral-step --param content= builds with the same document, and refuses a second one', async () => {
        const config = { quotas: { jta: 4 }, seed: 1, jtaEmitLocations: true, params: { content: SET } };
        const parsed = { ...resolveConfig({}), ...config };
        const { rulesJson } = await build(parsed);
        expect(documentsOf(rulesJson).map((d) => d.dataset_id)).toEqual([(await setDocument()).dataset_id]);
        await expect(build({ ...parsed, jtaGenerate: true })).rejects.toThrow(/--jta-dataset-file and --jta-generate/);
    });
});

describe('the set\'s own numbers', () => {
    const own = json('../../packs/street-musician/numbers/manifest.json').sets.jta;
    const withNumbers = { params: { numbers: [SET] } };
    const differences = (a, b, at = '') => (a && b && typeof a === 'object' && typeof b === 'object'
        ? [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => differences(a[k], b[k], `${at}/${k}`))
        : a === b ? [] : [[at, a, b]]);
    const slot = (list, name) => list.findIndex((e) => e.name === name);
    it('change six values of the document, the approved ones, and none besides', async () => {
        const names = await setDocument();
        const both = await jtaContentDocument({ content: [SET], mode: 'shuffledSpiral', ...withNumbers }, io);
        expect(validateJtaDataset(both).ok).toBe(true);
        // The approved list, by hand: [the set's name, the original's number, the set's].
        const xp = [['Practice', 1, 1.5], ['Presence', 5, 4], ['Melody', 3, 2]].map(([n, a, b]) => [`/skills/${slot(names.skills, n)}/xp_needed_mult`, a, b]);
        const energy = [['Sandwich', 5, 4], ['Bowl of Soup', 10, 12], ['Captain\'s Dinner', 50, 60]].map(([n, a, b]) => [`/items/${slot(names.items, n)}/effects/0/base_amount`, a, b]);
        const identity = [['/dataset_id', names.dataset_id, both.dataset_id], ['/provenance/content_hash', names.provenance.content_hash, both.provenance.content_hash]];
        const sorted = (rows) => [...rows].sort((a, b) => (a[0] < b[0] ? -1 : 1));
        expect(sorted(differences(names, both))).toEqual(sorted([...xp, ...energy, ...identity]));
        expect(both.dataset_id).not.toBe(names.dataset_id);
        expect(Object.keys(own.economy).length + Object.keys(own.values).length).toBe(6);
    });
    it('a world with the names alone is what it was before the pack had numbers', async () => {
        const before = { ...io, readJson: async (url) => {
            const doc = await io.readJson(url);
            if (!url.endsWith(`${SET}/pack.json`)) return doc;
            const { numbers: _numbers, ...layers } = doc.layers;
            return { ...doc, layers };
        } };
        const old = (await runPresetHeadless(await prepareRunFromState(bundle(15, SET), { io: before }))).rulesJson;
        expect(await text(15, SET)).toBe(JSON.stringify(old));
    });
    it('a world with both records them, and differs from one with the names in its document alone', async () => {
        const [names, both] = [await world(15, SET), await world(15, SET, withNumbers)];
        expect(documentWorldSettingsOf(both, 1).numbers).toEqual([SET]);
        expect(documentWorldSettingsOf(names, 1).numbers).toEqual([]);
        const outside = differences(names, both).map(([at]) => at).filter((at) => !/\/jta_dataset(_ref)?\//.test(at));
        expect(outside).toEqual(['/procgen_metadata/1/numbers']);
    });
    it('without the names they are refused, also where the world says what exists; in a world without this game they do nothing', async () => {
        const refused = 'numbers names "street-musician", whose numbers go with its names: name it under content too';
        await expect(world(5, null, withNumbers)).rejects.toThrow(refused);
        await expect(world(5, null, { params: { numbers: [SET], exists: ['jta'] } })).rejects.toThrow(refused);
        const maze = (more) => world(0, SET, { substrateQuotas: { maze: 3 }, ...more });
        const [plain, chosen] = [await maze({}), await maze(withNumbers)];
        expect(documentsOf(chosen)).toEqual([]);
        expect(differences(plain, chosen)).toEqual([['/procgen_metadata/1/numbers', undefined, [SET]]]);
    });
    it('spiral-step --param numbers= builds the same document, records it, and refuses numbers without the names', async () => {
        const parsed = (params) => ({ ...resolveConfig({}), quotas: { jta: 4 }, seed: 1, jtaEmitLocations: true, params });
        const { rulesJson } = await build(parsed({ content: SET, numbers: SET }));
        const both = await jtaContentDocument({ content: [SET], mode: 'shuffledSpiral', ...withNumbers }, io);
        expect(documentsOf(rulesJson).map((d) => d.dataset_id)).toEqual([both.dataset_id]);
        expect(documentWorldSettingsOf(rulesJson, 1).numbers).toEqual([SET]);
        await expect(build(parsed({ numbers: SET }))).rejects.toThrow(/name it under content too/);
    });
});

describe('the document that stays installed after such a world', () => {
    it('a world of 20 zones without a set is byte for byte the one built before', async () => {
        const before = await text(20);
        await world(15, SET);
        expect(Object.keys(mergedItemLib({ mode: 'shuffledSpiral', substrateMode: 'quotas', substrateQuotas: { jta: 1 } }))).not.toContain('Note Reading');
        expect(await text(20)).toBe(before);
    });
    it('top-down and sphere growth carry none', async () => {
        const source = json('../../presets/apquest/AP_14089154938208861744/AP_14089154938208861744_rules.json');
        await world(15, SET);
        const run = await prepareRunFromState(bundle(3, SET, { mode: 'topDown', substrateMix: { jta: 1 } }), { io, topDownSource: source });
        const { rulesJson } = await runPresetHeadless(run);
        expect(Object.values(rulesJson.preset_sidecars['1']).some((e) => 'jtaZone' in e.playable_payload)).toBe(true);
        expect(documentsOf(rulesJson)).toEqual([]);
        expect(jta.generateZoneForSpecs({ region_id: 'r' }, { ordinal: 19 }).payload).toEqual({ jtaZone: 19, ap_locations: {}, task_patches: [] });
    });
    it('a document imported by hand counts there, also one that came from a set', async () => {
        await world(15, SET);
        const doc = await setDocument();
        jtaLib.setJtaDataset(doc);
        expect(jta.generateZoneForSpecs({ region_id: 'r' }, { ordinal: 0 }).payload.jta_dataset).toBe(doc);
        expect(jta.pipelineConfigFromParams({ quota: 20 }).goalZone).toBe(14);
        expect(mergedItemLib({ mode: 'shuffledSpiral', substrateMode: 'quotas', substrateQuotas: { jta: 1 } })).toHaveProperty(['Note Reading']);
    });
    it('a spiral stopped in the middle, saved and loaded, keeps its document while another world is built; an import after it is no set\'s', async () => {
        const whole = await text(5, SET);
        const env = newSpiralEnvelope((await prepareRunFromState(bundle(5, SET), { io })).run);
        await runSpiralStep('arrange', env);
        await runSpiralStep('content', env);
        jta.generateZoneForSpecs({ region_id: 'r' }, { ordinal: 0 });
        const saved = JSON.parse(JSON.stringify(serializeSpiralEnvelope(env)));
        for (const e of [env, deserializeSpiralEnvelope(saved)]) {
            expect(jta.generateZoneForSpecs({ region_id: 'r' }, { ordinal: 0 }).payload.jta_dataset).toBe(undefined);
            // eslint-disable-next-line no-await-in-loop
            expect(JSON.stringify((await runSpiralToStep(e, 'compile')).compile.rulesJson)).toBe(whole);
        }
        deserializeSpiralEnvelope(saved);
        jtaLib.setJtaDataset(await setDocument());
        expect(jta.generateZoneForSpecs({ region_id: 'r' }, { ordinal: 0 }).payload.jta_dataset).toBeTruthy();
    });
});

describe('the panel', () => {
    const notes = (settings) => jtaContentNotes({ content: [SET], mode: 'shuffledSpiral', count: 15, ...settings }, io);
    it('says where the set ends early or has no effect, and nothing else', async () => {
        expect(await notes({})).toEqual([]);
        expect(await notes({ content: ['meta'], count: 5 })).toEqual([]);
        expect(await notes({ count: 5 })).toEqual(['The Street Musician ends in zone 15. This world has 5 Journey to Ascension zones, so it ends earlier.']);
        expect(await notes({ mode: 'sphereGrowth' })).toEqual(['The Street Musician works only with the Shuffled spiral layout. In this one, Journey to Ascension keeps its original names.']);
        expect(await notes({ params: { jtaZoneLocations: false } })).toEqual(['The Street Musician needs Zone locations. Without them, Journey to Ascension keeps its original names.']);
    });
    it('follows the choice: the sentences and the item list, before anything is built', async () => {
        const panel = Object.create(ProcgenPipelineUI.prototype);
        let renders = 0;
        Object.assign(panel, { ...bundle(5), params: { ...panelDefaultParams(), content: [] }, regionLibraries: [], contentDocuments: null, _contentIo: io,
            _contentNotesEl: { textContent: '' }, render: () => { renders += 1; } });
        const names = () => Object.keys(panel._mergedItemLib());
        const after = async (change) => { change(); await panel._followContentChoice(); return [names().includes('Note Reading'), names().includes('How to Read'), panel._contentNotesEl.textContent]; };
        expect(await after(() => {})).toEqual([false, true, '']);
        const early = 'The Street Musician ends in zone 15. This world has 5 Journey to Ascension zones, so it ends earlier.';
        expect(await after(() => { panel.params.content = [SET]; })).toEqual([true, false, early]);
        expect(renders).toBe(1);
        expect(await after(() => { panel.substrateQuotas = { jta: 15 }; })).toEqual([true, false, '']);
        expect((await after(() => { panel.mode = 'sphereGrowth'; }))[2]).toMatch(/only with the Shuffled spiral/);
        expect(await after(() => { panel.mode = 'shuffledSpiral'; panel.params.jtaZoneLocations = false; }))
            .toEqual([false, true, expect.stringMatching(/needs Zone locations/)]);
        expect(await after(() => { panel.params.content = []; })).toEqual([false, true, '']);
    });
});
