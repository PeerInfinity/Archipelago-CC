/**
 * The Loops queue as a list of blocks says the same as today's walk through the path (`resolveQueueBlocks`), for every queue that was
 * only added to: blocks, names, what fits, rooms, ways in. Queues by the real GameState; worlds with plain rooms, with levels of
 * several regions, and the Action Nodes worlds with the moves their game asks to be paid.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { queueWorld } from '../actionNodes/fixtures/queueWorld.testkit.js';
import { GameState } from '../gameState/state.js';
import { QueueBlocks } from '../gameState/queueBlocks.js';
import { substrateRegistryEntry as MAZE } from '../mazeRoom/mazeRoomLibrary.js';
import { resolveQueueBlocks } from './blockIdentity.js';
import { levelBlocksOf } from './levelBlocks.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const PRESETS = join(REPO, 'frontend/presets');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
function presetOf(game) {
    const seed = readdirSync(join(PRESETS, game)).find((name) => name.startsWith('AP_'));
    return read(join(PRESETS, game, seed, `${seed}_rules.json`));
}
const random = (seed) => (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };

/** An answer without what the flat walk does not say, and without what nobody asks of it: of each part a level was entered by, only the last number counts. */
const plain = ({ visits, byKey, indexToBlock, fitting, rooms, after }) => ({
    visits: visits.map(({ anchors, place, region, ...visit }) => ({ ...visit, ...(anchors ? { anchors: [...new Map(anchors.map((a) => [a.region, a.instance]))], last: anchors.at(-1) } : {}) })),
    keys: [...byKey.keys()], blocks: [...indexToBlock], fitting: [...fitting], rooms, after,
});
function expectSame(path, start, levels, seen) {
    const list = QueueBlocks.of(path, start, levels);
    list.path().forEach((entry, i) => expect(entry).toBe(path[i]));
    const today = resolveQueueBlocks(path, levels, start);
    expect(plain(list.resolved())).toEqual(plain(today));
    seen.returns += today.visits.some((v) => v.instance > 1) ? 1 : 0;
    seen.entries += path.length;
}

describe.each([['adventure', null], ['procgen_maze', null], ['seedling_playthrough_maze', MAZE]])('%s', (game, substrate) => {
    const rules = presetOf(game), regions = rules.regions['1'];
    const levels = levelBlocksOf({ rules, playerId: '1', registry: substrate ? { get: (id) => (id === substrate.id ? substrate : null) } : null });
    const isInner = (e) => levels.keyOf(e.sourceRegion) === levels.keyOf(e.destinationRegion);

    it.each(['Menu', 'the room behind it'])('a queue that begins in %s', (begin) => {
        const start = begin === 'Menu' ? 'Menu' : regions.Menu.exits[0].connected_region;
        const rnd = random(7), seen = { returns: 0, entries: 0 };
        for (let q = 0; q < 25; q += 1) {
            const gs = new GameState({ publish: () => {}, subscribe: () => () => {} });
            gs.setStartRegions(['Menu']);
            gs.setLoopModeActive(true);
            gs.setQueueStartRule({ start: () => start, levels: () => levels, inner: isInner, refused: () => {} });
            let at = start;
            for (let k = 0; k < 25; k += 1) {
                const what = rnd(4);
                const exits = levels.partsOf(levels.keyOf(at)).flatMap((part) => regions[part].exits.map((e) => ({ ...e, part })))
                    .filter((e) => regions[e.connected_region] && !isInner({ sourceRegion: e.part, destinationRegion: e.connected_region }));
                if (what === 0) gs.addLocationCheck(`c${k}`, at);
                else if (what === 1) gs.addCustomAction('explore', { regionName: at });
                else if (exits.length > 0) {
                    const exit = exits[rnd(exits.length)];
                    gs.updatePath(exit.connected_region, exit.name, exit.part);
                    at = exit.connected_region;
                }
                expectSame(gs.getPath(), start, levels, seen);
            }
        }
        expect(seen.returns).toBeGreaterThan(0);
        expect(seen.entries).toBeGreaterThan(1000);
    });
});

const paid = { alone: 0, withPlain: 0 }; // over all the worlds

describe.each(committedActionPresets().map((r) => [r.graph.split('/').pop().replace('.json', ''), r.out]))('%s', (_id, out) => {
    it('a queue of its acts and of its moves, paid ones too', () => {
        const w = queueWorld(read(join(REPO, out))), { gs, ls } = w, levels = ls.levels();
        const rnd = random(11), seen = { returns: 0, entries: 0 };
        const acts = [...levels.groups.values()].flat();
        for (let q = 0; q < 12; q += 1) {
            gs.clearPath();
            for (let k = 0; k < 20; k += 1) {
                const at = gs.getLastRegionInPath() ?? 'Menu', here = w.placeOf(at);
                const exits = here.flatMap((part) => w.exitsOf(part).filter((e) => !here.includes(e.connected_region)).map((e) => ({ ...e, part })));
                const own = here.filter((part) => acts.includes(part));
                if (exits.length > 0 && (own.length === 0 || rnd(2))) {
                    const exit = exits[rnd(exits.length)];
                    gs.updatePath(exit.connected_region, exit.name, exit.part);
                } else if (own.length > 0) w.act(own[rnd(own.length)]);
                const path = gs.getPath();
                expectSame(path, 'Menu', levels, seen);
                path.forEach((e, i) => { if (levels.endsBlock(e)) paid[path[i + 1]?.type === 'regionMove' ? 'withPlain' : 'alone'] += 1; });
            }
        }
        expect(seen.entries).toBeGreaterThan(100);
    });
});

it('the worlds have paid moves with a plain one behind them, and without', () => {
    expect(paid.alone).toBeGreaterThan(0);
    expect(paid.withPlain).toBeGreaterThan(0);
});

it('a paid move that only its game knows the end of: whatever follows fits', () => {
    const levels = { groups: new Map([['P', ['P.1', 'P.2']]]), keyOf: (region) => region.split('.')[0], startsIn: (e) => e.sourceRegion,
        endsBlock: (e) => e.actionName === 'go', leadsTo: () => null };
    const act = (sourceRegion, actionName) => ({ type: 'customAction', actionName, params: {}, sourceRegion, instanceNumber: 1 });
    const path = [act('P.1', 'look'), act('P.2', 'go'), act('O', 'look')];
    for (let n = 1; n <= path.length; n += 1) expectSame(path.slice(0, n), 'P.1', levels, { returns: 0, entries: 0 });
});
