/**
 * "Append sphere" on a world that was LOADED (a compiled rules.json, or a saved envelope): it works as it does on the
 * world just generated, with or without what the world's `exists` packs place in its rooms.
 */
import { describe, it, expect } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { prepareRunFromState } from './presetRun.js';
import { appendSphere, importSphereEnvelope, newEnvelope, runToStep, serializeEnvelope } from './sphereSteps.js';
import { sphereWorldProblem } from './spherePlanner.js';
import {
    CONTENT_SET_KEY, attachContentSet, attachEnvelopeContent, envelopeSubstrateIds, loadContentSet,
} from './worldContent.js';

const OPTS = { itemLib: DEFAULT_ITEMS, obstacleLib: DEFAULT_OBSTACLES };
const FURNITURE = { exists: ['furniture'], mazeBiome: 'scattered' };
const HAZARDS = { exists: ['hazards'], hazardCount: 3 };
const SEARCH = 24; // seeds a row may look through for the property it needs

const stateOf = ({ params = {}, quotas = { maze: 99 }, items = null } = {}) => ({
    mode: 'sphereGrowth',
    params: { seed: 1, startSubstrate: 'maze', sphereCount: 5, fillerCount: 2, revisitPercent: 25, ...params },
    scenario: {
        items: items ?? { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 }, obstacles: {},
    },
    substrateQuotas: quotas, substrateMix: {}, substrateMode: 'quotas',
});
const grow = async (spec) => {
    const { run } = await prepareRunFromState(stateOf(spec), { io: nodePackIo() });
    return runToStep(newEnvelope(run.config), 'compile');
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const fileOf = (env) => clone(env.compile.rulesJson);
const open = (json, opts = {}) => importSphereEnvelope(clone(json), { ...OPTS, ...opts }).env;
const load = async (json, opts) => attachEnvelopeContent(open(json, opts), nodePackIo());
const roomsOf = (env) => env.compile.rulesJson.preset_sidecars['1'];
const newRooms = (env) => env.nodes.filter((n) => n.wave === env.plan.spheres.length - 1)
    .map((n) => roomsOf(env)[n.region_id].playable_payload);
/** Append; returns the indices of the rooms it built (new ones and ones built again), in order. */
const append = async (env, items) => {
    const built = [];
    await appendSphere(env, { items }, { onProgress: (e) => { if (e.type === 'region') built.push(e.index); } });
    return built;
};
/** The first seed's world for which `accept` answers something; fails when no seed has the property. */
const findWorld = async (what, spec, accept) => {
    for (let seed = 1; seed <= SEARCH; seed++) {
        // eslint-disable-next-line no-await-in-loop
        const env = await grow({ ...spec, params: { ...spec.params, seed } });
        // eslint-disable-next-line no-await-in-loop
        const found = await accept(env);
        if (found) return found;
    }
    throw new Error(`no world among seeds 1-${SEARCH} where ${what}`);
};

describe('a loaded world\'s content set holds its `exists` packs', () => {
    const both = { params: { ...FURNITURE, content: ['meta'] } };

    it('the stack is attachContentSet\'s: the substrate\'s own pack, then `exists`, then `content`', async () => {
        const env = open(fileOf(await grow(both)));
        const { contentSet: _none, ...recorded } = env.config.regionParams;
        const want = await attachContentSet(recorded, { substrateIds: envelopeSubstrateIds(env), ...nodePackIo() });
        await attachEnvelopeContent(env, nodePackIo());
        const set = env.config.regionParams[CONTENT_SET_KEY];
        expect(set.ids).toEqual(want[CONTENT_SET_KEY].ids);
        expect(set.ids.indexOf('furniture')).toBeGreaterThan(0);
        expect(set.ids.indexOf('meta')).toBeGreaterThan(set.ids.indexOf('furniture'));
    });

    it('the packs\' `structure` is loaded with them', async () => {
        const env = await load(fileOf(await grow(both)));
        const set = env.config.regionParams[CONTENT_SET_KEY];
        expect(set.structureIds).toEqual(['furniture']);
        expect(set.structure).not.toBeNull();
    });

    it('a held set that was read without `exists` is read again; one read with it is kept', async () => {
        const env = await load(fileOf(await grow(both)));
        const right = env.config.regionParams[CONTENT_SET_KEY];
        await attachEnvelopeContent(env, nodePackIo());
        expect(env.config.regionParams[CONTENT_SET_KEY]).toBe(right);
        const wordsOnly = await loadContentSet([...right.ids], nodePackIo());
        expect(wordsOnly.structureIds).toEqual([]);
        env.config.regionParams[CONTENT_SET_KEY] = wordsOnly;
        await attachEnvelopeContent(env, nodePackIo());
        expect(env.config.regionParams[CONTENT_SET_KEY].structureIds).toEqual(['furniture']);
    });

    it('opening a second file starts with no set: the first file\'s is not carried over', async () => {
        const plain = fileOf(await grow());
        const first = await load(plain);
        expect(first.config.regionParams[CONTENT_SET_KEY]).toBeDefined();
        const second = open(fileOf(await grow(both)));
        expect(CONTENT_SET_KEY in second.config.regionParams).toBe(false);
    });

    it('a pack that is not installed stops with an error that names it', async () => {
        const file = fileOf(await grow({ params: FURNITURE }));
        file.procgen_metadata['1'].exists = ['no-such-pack'];
        await expect(load(file)).rejects.toThrow(/no-such-pack/);
    });

    for (const [name, params, parts] of [['furniture', FURNITURE, 'tileKinds'], ['hazards', HAZARDS, 'hazards']]) {
        it(`a saved envelope with ${name}: the append runs, its new room holds some, the record stays`, async () => {
            const { env } = await findWorld(`an appended room holds ${name}`, { params }, async (live) => {
                const e = await load(serializeEnvelope(live));
                await append(e, ['key_purple']);
                return newRooms(e).some((r) => (r[parts] ?? []).length) ? { env: e } : null;
            });
            expect(sphereWorldProblem(env.compile)).toBeNull();
            expect(env.compile.rulesJson.procgen_metadata['1'].exists).toEqual(params.exists);
        });
    }
});
