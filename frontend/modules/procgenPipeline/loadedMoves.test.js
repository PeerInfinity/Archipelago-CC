/**
 * Rooms moved by hand in a loaded world stay where they were put when it is saved as rules.json and opened again
 * (⚖ the maintainer 2026-12-23), and an ordinary world is saved as before.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { attachTickedPacks } from './appendPacks.js';
import { pushLayoutEdit } from './layoutEdits.js';
import { prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { isLibrarySourceId, rebuildEnvelopeFromRulesJson } from './procgenPipelineEngine.js';
import { ProcgenPipelineUI } from './procgenPipelineUI.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import { goalReachedByRules } from './spherePlanner.js';
import { appendSphere, invalidateSphereFrom, runStep, runToStep, serializeEnvelope, SPHERE_EDIT_BINDING } from './sphereSteps.js';

const PACK = parseRegionLibrary(readFileSync(new URL('../../region-libraries/demo-maze-pack.json', import.meta.url), 'utf8')).library;
const MOVED = "Rooms or exits were moved by hand, and the new sphere doesn't fit with that.";
const WORLDS = {
    maze: { quotas: { maze: 9 }, size: { regionWidth: 8, regionHeight: 6 } },
    'text adventure': { quotas: { text_adventure: 9 }, size: { regionWidth: 8, regionHeight: 6 } },
    'room pack': { quotas: { maze: 3 }, size: { regionWidth: 11, regionHeight: 11 }, packs: [PACK] },
};

const jsonOf = (env) => JSON.parse(JSON.stringify(env.compile.rulesJson));
const open = async (file) => {
    const env = rebuildEnvelopeFromRulesJson(JSON.parse(JSON.stringify(file)));
    await runStep('compile', env);
    return env;
};
const roomsOf = (env) => Object.fromEntries(env.grow.grid.allRegions().map((r) => [r.region_id, r.cell]));
const EDITS = {
    'two rooms swapped': (cells) => ({ op: 'swap-regions', a: cells[1], b: cells.at(-1) }),
    'a room moved': (cells, empty) => ({ op: 'move-region', from: cells.at(-1), to: empty }),
};
const edited = async (file, edit) => {
    const env = await open(file);
    const { grid } = env.grow;
    const empty = Array.from({ length: grid.width * grid.height },
        (_, i) => ({ gx: grid.minX + (i % grid.width), gy: grid.minY + Math.floor(i / grid.width) })).find((c) => !grid.hasRegion(c));
    expect(pushLayoutEdit(env, edit(env.nodes.map((n) => n.cell), empty), SPHERE_EDIT_BINDING).ok).toBe(true);
    invalidateSphereFrom(env, 'compile');
    return runToStep(env);
};

describe.each(Object.entries(WORLDS))('a loaded world: %s', (name, { quotas, size, packs = [] }) => {
    let file;
    beforeAll(async () => {
        ({ rulesJson: file } = await runPresetHeadless(await prepareRunFromState({
            mode: 'sphereGrowth', params: { seed: 1, fillerCount: 2, ...size },
            scenario: { items: { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 }, obstacles: {} },
            substrateQuotas: quotas, substrateMix: {}, substrateMode: 'quotas',
        }, { io: nodePackIo(), resolvedLibraries: packs.map((library) => ({ library, count: 2, source: 'adhoc' })) })));
    });

    it('is the kind of world it says', () => {
        const kinds = file.procgen_metadata['1'].sphere_tree.nodes.map((n) => n.substrate);
        expect(kinds.some((id) => (packs.length ? isLibrarySourceId(id) : id in quotas))).toBe(true);
    });

    it.each(Object.entries(EDITS))('%s, saved and opened again: every room is where it was put, in the room list and in the tree', async (_, edit) => {
        const env = await edited(file, edit);
        const put = roomsOf(env);
        const saved = jsonOf(env);
        expect(put).not.toEqual(roomsOf(await open(file)));
        const { nodes } = saved.procgen_metadata['1'].sphere_tree;
        const inTree = Object.fromEntries(nodes.filter((n) => n.cell)
            .map((n) => [n.region_id ?? `region_${n.cell.gx}_${n.cell.gy}`, n.cell]));
        const inList = Object.fromEntries(Object.entries(saved.preset_sidecars['1']).map(([id, { grid_cell }]) => [id, grid_cell]));
        expect(inTree).toEqual(put);
        expect(inList).toEqual(put);
        const again = await open(saved);
        expect(roomsOf(again)).toEqual(put);
        expect(again.compile.oracleErrors).toEqual([]);
        expect(jsonOf(again).regions).toEqual(saved.regions);
    });

    it('the start room swapped, saved and opened again: the start is where it was put, and the world can be won', async () => {
        const before = await open(file);
        const start = before.grow.grid.getRegion(before.grow.startCell).region_id;
        const env = await edited(file, (cells) => ({ op: 'swap-regions', a: cells[0], b: cells.at(-1) }));
        const put = roomsOf(env)[start];
        expect(put).not.toEqual(before.grow.startCell);
        for (const world of [env, await open(jsonOf(env))]) {
            expect(world.grow.startCell).toEqual(put);
            expect(roomsOf(world)[start]).toEqual(put);
            expect(jsonOf(world).start_regions).toEqual(file.start_regions);
            expect(world.compile.oracleErrors).toEqual([]);
            expect(goalReachedByRules(world.compile.rulesJson)).toBe(true);
        }
    });

    it('a room opened from the map can be saved, after a move too', async () => {
        const env = await edited(file, EDITS['two rooms swapped']);
        const p = Object.assign(Object.create(ProcgenPipelineUI.prototype), { mode: 'sphereGrowth', message: '', warning: '', _stepState: env, render() {} });
        for (const room of env.grow.grid.allRegions()) {
            const changed = { ...room, edited: true };
            p._onRegionEdited(room, changed, p._nodeForRegion(room));
            expect(p.warning).toBe('');
            expect(p.message).toContain(`Saved edits to "${room.region_id}"`);
            expect(env.grow.grid.getRegion(room.cell)).toMatchObject({ region_id: room.region_id, edited: true });
        }
    });

    it('saved again without a change: the same tree as in the file, and the same bytes every time after', async () => {
        const once = jsonOf(await open(file));
        expect(JSON.stringify(once.procgen_metadata['1'].sphere_tree)).toBe(JSON.stringify(file.procgen_metadata['1'].sphere_tree));
        // a room in the place its name says needs no name in the tree
        expect(once.procgen_metadata['1'].sphere_tree.nodes.filter((n) => 'region_id' in n)).toEqual([]);
        expect(JSON.stringify(jsonOf(await open(once)))).toBe(JSON.stringify(once));
    });

    it.each(Object.entries(EDITS))('%s, saved, opened again: an append is right, or refused with its line and nothing changed', async (_, edit) => {
        const env = await open(jsonOf(await edited(file, edit)));
        attachTickedPacks(env, packs.map((library) => ({ source: 'adhoc', library, count: 1 })), {});
        const [put, before] = [roomsOf(env), JSON.stringify([serializeEnvelope(env), env.compile])];
        const error = await appendSphere(env, { items: ['key_purple'] }).then(() => null, (e) => e);
        if (error) {
            expect(error.message).toBe(MOVED);
            expect(JSON.stringify([serializeEnvelope(env), env.compile])).toBe(before);
        } else {
            expect(env.compile.oracleErrors).toEqual([]);
            for (const [id, cell] of Object.entries(roomsOf(env))) if (put[id]) expect(cell).toEqual(put[id]);
        }
    });
});
