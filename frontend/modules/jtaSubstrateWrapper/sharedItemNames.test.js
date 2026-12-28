/**
 * Which item names other games may give to Journey to Ascension: those of the loaded world, read at each call, and those of an
 * installed dataset (⚖ the maintainer 2026-12-27, fbb00432). The real module, its registry entry and the real warehouse of a
 * committed world; the grant goes through the real resourceChannels library.
 *
 * Mutants (each red): the loaded world isn't read; it is read once and kept; it replaces the installed dataset; the vanilla names are
 * added to a dataset world's; a normal world after a dataset world gives no names; names twice; another substrate's world is read.
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./jtaSubstrateWrapperPanel.js', () => ({ JtaSubstrateWrapperPanel: class {} }));
vi.mock('../jtaQueueEngine/index.js', () => ({ getEngine: () => null }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: {} }));

const { initialize } = await import('./index.js');
const lib = await import('./jtaSubstrateWrapperLibrary.js');
const { buildWarehouse } = await import('../procgenPlayer/procgenPlayerEngine.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
const { stampDatasetIdentity } = await import('./datasetValidator.js');
const channels = await import('../resourceChannels/resourceChannelsLibrary.js');
const { JTA_VANILLA_DATASET } = await import('./vanillaDataset.js');

const rulesOf = (path) => JSON.parse(readFileSync(new URL(`../../presets/${path}_rules.json`, import.meta.url), 'utf8'));
const OWN = rulesOf('jta_dataset_test/AP_14089154938208861744/AP_14089154938208861744');
const NORMAL = rulesOf('jta_substrate_test/AP_14089154938208861744/AP_14089154938208861744');
const DATASET = Object.values(OWN.preset_sidecars['1']).map((e) => e.playable_payload.jta_dataset).find(Boolean);
const worldOf = (rules) => buildWarehouse(rules, '1', substrateRegistry, { logger: {} });
const namesOf = (doc) => doc.items.filter((it) => it.behavior == null).map((it) => it.name);
const names = () => substrateRegistry.get('jta').sharing.items.getTypes();

let warehouse = null;
const start = (getModuleFunction) => initialize('jtaSubstrateWrapper', 0, { getEventBus: () => ({ subscribe() {}, publish() {} }), getModuleFunction });
const withPlayer = () => start((module, name) => (module === 'procgenPlayer' && name === 'getWarehouse' ? () => warehouse : null));

afterEach(() => { warehouse = null; channels._testOnly_resetResourceChannelsLibrary(); lib.setJtaDataset(null); lib.setLoadedWorldReader(null); });

describe('the item names others may give', () => {
    it('are the loaded world\'s own, each once with several zones, and only those', () => {
        withPlayer();
        warehouse = worldOf(OWN);
        expect([...warehouse.regions.values()].filter((e) => e.substrate === 'jta').length).toBeGreaterThan(1);
        expect(names()).toEqual([...new Set(namesOf(DATASET))]);
        expect(lib.getJtaDataset()).toBe(null); // the generator's dataset is untouched
        expect(substrateRegistry.get('jta').zoneCount).toBe(JTA_VANILLA_DATASET.zones.length);
    });
    it('are the normal ones again when a normal world, or none, comes after it', () => {
        withPlayer();
        const normal = names();
        warehouse = worldOf(OWN);
        expect(names()).not.toEqual(normal);
        warehouse = worldOf(NORMAL);
        expect(names()).toEqual(normal);
        warehouse = null;
        expect(names()).toEqual(normal);
        expect(normal).toEqual([...new Set(namesOf(JTA_VANILLA_DATASET))]);
    });
    it('are also those of a dataset imported by hand, with either world, none twice', () => {
        withPlayer();
        const doc = structuredClone(DATASET);
        doc.items.find((it) => it.behavior == null).name = 'Space Rations';
        stampDatasetIdentity(doc);
        lib.setJtaDataset(doc);
        for (const rules of [OWN, NORMAL]) {
            warehouse = worldOf(rules);
            expect(names()).toEqual(expect.arrayContaining([...namesOf(doc), ...(rules === OWN ? namesOf(DATASET) : ['Food'])]));
            expect(new Set(names()).size).toBe(names().length);
        }
    });
    it('do not come from a world without a zone of the game', () => {
        withPlayer();
        const normal = names();
        warehouse = { regions: new Map([['Room', { substrate: 'maze', world: { jta_dataset: DATASET } }]]) };
        expect(names()).toEqual(normal);
    });
    it('are the normal ones when procgenPlayer is not loaded, and when the app gives no way to ask', () => {
        for (const ask of [() => null, () => undefined, undefined]) {
            start(ask);
            expect(names()).toEqual(namesOf(JTA_VANILLA_DATASET));
        }
    });
    it('are the normal ones in Node, where the module never starts', () => {
        const url = new URL('./jtaSubstrateWrapperLibrary.js', import.meta.url).href;
        const out = execFileSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(url)}); process.stdout.write(JSON.stringify(m.substrateRegistryEntry.sharing.items.getTypes()));`], { encoding: 'utf8' });
        expect(JSON.parse(out.slice(out.indexOf('["')))).toEqual(namesOf(JTA_VANILLA_DATASET));
    });
    it('a gift passes the shared channel in the dataset world; an unknown name does not', () => {
        withPlayer();
        const sent = [];
        channels.initResourceChannelsLibrary({ eventBus: { publish: (name, data) => sent.push([name, data.itemType, data.count]) } });
        warehouse = worldOf(OWN);
        const [item] = namesOf(DATASET);
        expect(channels.grantItem({ to: 'jta', from: 'host', itemType: item, count: 3 })).toBe(true);
        expect(channels.grantItem({ to: 'jta', from: 'host', itemType: 'No Such Item' })).toBe(false);
        expect(sent.map(([, name, count]) => [name, count])).toEqual([[item, 3]]);
    });
});
