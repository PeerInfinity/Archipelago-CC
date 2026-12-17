/**
 * tile-forced-push (⚖ the maintainer 2026-12-16) — **A BLOCK A STRIKE OR A PULSE KNOCKS THROUGH A DOOR THE PLAYER HAS OPENED.**
 *
 * Holding more can then lose the exit, which no exported rule can say, so the room is refused. ⛔ The truth is the engine's own
 * `step` over every item list, never the static test: the two are compared, on written rooms and on seeded changed copies.
 */
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { deriveExportAtlasOf, engineRulesOf, exportVerdictsOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { room, truthCells } from './mazeDerivationStatus.fixture.js';
import { forcedPushesOf, knockedBlocks } from './mazeForcedPush.js';
import { FORCED_PUSH_ROOMS, KEY, NAMED_ROOMS, RED, S } from './mazeForcedPush.fixture.js';
import { checkHandRuleRoom } from './mazeHandRule.js';
import { createState, deserializeMazeWorld, mazeVisitedKey, step, worldInputs } from './mazeRoomEngine.js';
import { emptyMazeOverlay } from './mazeSetAdapter.js';

const LINE = 'it could be knocked through a door the player has opened, and the exported rules cannot describe that';
const subsets = (names) => Array.from({ length: 2 ** names.length }, (_, m) => names.filter((__, i) => m & (1 << i)));
const byName = (name) => structuredClone(FORCED_PUSH_ROOMS.find(([n]) => n === name)[1]);

/** The item lists for which the engine has a way to the exit, and those for which the exported rule says so and it has none. */
function measure(payload, names) {
    const world = deserializeMazeWorld(payload);
    const [exit] = payload.exits;
    const reaches = subsets(names).map((list) => {
        const { cells, capped } = truthCells(world, new Set(list));
        expect(capped).toBeFalsy();
        return { list, reach: cells.has(`${exit.x},${exit.y}`) };
    });
    const looser = () => {
        const rule = engineRulesOf(payload).exits.get(exit.exit_id);
        return reaches.filter(({ list, reach }) => !reach && evaluateRuleAgainstInventory(rule, new Set(list))).map((r) => r.list);
    };
    return { world, reaches, looser };
}
const refusalsOf = (payload, gameItems) => exportVerdictsOf(payload, { gameItems }).refusals.map((r) => ({ feature: r.feature, detail: r.detail }));
const REFUSED = [{ feature: 'block_kind', detail: `priced room: refuse — ${LINE}` }];

describe('the written rooms: measured with step, then refused or exported', () => {
    it.each(FORCED_PUSH_ROOMS)('%s', (_, payload, { items, looser, knocked }) => {
        const names = [S, RED, ...items];
        const m = measure(payload, names);
        expect(m.looser().length > 0).toBe(looser);
        expect(knockedBlocks(m.world, { gameItems: names })).toEqual(knocked);
        expect(refusalsOf(payload, names)).toEqual(knocked.length ? REFUSED : []);
    });

    it.each(NAMED_ROOMS)('%s opens the passed door: refused only when the set places an item of that name', (_, payload, name) => {
        expect(measure(payload, [S, RED]).looser()).toEqual([]);
        expect(refusalsOf(payload, [S, RED])).toEqual([]);
        expect(measure(payload, [S, RED, name]).looser()).toContainEqual([S, name]);
        expect(refusalsOf(payload, [S, RED, name])).toEqual(REFUSED);
    });

    it('says which push, and which items open the way', () => {
        expect(forcedPushesOf(deserializeMazeWorld(byName('a key door')))).toContainEqual({ block: '2,2', from: '2,2', to: '3,2', how: 'strike', items: [KEY] });
        expect(forcedPushesOf(deserializeMazeWorld(byName('a pulse, key door')))).toEqual([{ block: '3,5', from: '3,5', to: '3,6', how: 'pulse', items: [KEY] }]);
    });

    it('a plain push room has nothing to ask', () => {
        expect(forcedPushesOf(deserializeMazeWorld(room(['P.B.X', '.....'])))).toEqual([]);
    });
});

describe('the engine facts the exceptions rest on', () => {
    it('a block that sinks is removed and fills nothing', () => {
        const payload = byName('water sinks it whatever is carried');
        const w = deserializeMazeWorld(payload);
        const run = (items) => ['TURN_E', `USE:${S}`].reduce((s, i) => step(w, s, i), Object.assign(createState(w), { inventory: new Set(items) }));
        // ⛓ with and without the item that opens the cell: `forcedPushesOf` skips sink cells because of this
        for (const items of [[S], [S, 'swim']]) expect(run(items).blocks).toEqual([]);
        expect(truthCells(w, new Set([S])).cells.has('3,2')).toBe(false);
        expect(truthCells(w, new Set([S, 'swim'])).cells.has('3,2')).toBe(true);
    });

    it('a block in an arrow lane stops no arrow', () => {
        // the trap is at the bottom and the cell asked about at the top; the block stands between them
        const lane = (rows) => deserializeMazeWorld({
            ...room(rows), trapLib: { t: { kind: 'arrow_trap', active: 'none', fires: 'unless_active' } }, traps: [{ x: 1, y: 3, id: 't', lane: [{ x: 1, y: 2 }, { x: 1, y: 1 }] }],
        });
        for (const rows of [['####', 'P..X', '#.##', '####'], ['####', 'P..X', '#B##', '####']]) expect(truthCells(lane(rows), new Set()).cells.has('1,1')).toBe(false);
    });

    it('a strike that breaks, wakes and pushes nothing leaves the room as it was', () => {
        let uses = 0;
        for (const [, payload, { items }] of FORCED_PUSH_ROOMS) {
            const w = deserializeMazeWorld(payload);
            const first = Object.assign(createState(w), { inventory: new Set([S, RED, ...items]) });
            const seen = new Set([mazeVisitedKey(first)]);
            const queue = [first];
            for (const s of queue) {
                for (const input of worldInputs(w)) {
                    const n = step(w, s, input);
                    if (!n) continue;
                    const key = mazeVisitedKey(n);
                    // the first step settles what was carried in, whatever the input: start from the second
                    if (s !== first && input.startsWith('USE:') && String(n.blocks) === String(s.blocks) && String(n.broken) === String(s.broken)
                        && JSON.stringify(n.blockKinds) === JSON.stringify(s.blockKinds)) {
                        uses++;
                        expect(key).toBe(mazeVisitedKey(s));
                    }
                    if (!seen.has(key)) { seen.add(key); queue.push(n); }
                }
            }
        }
        expect(uses).toBeGreaterThan(0);
    });
});

describe('seeded changed copies of the written rooms', () => {
    it('no room that loses its exit by carrying more is exported', () => {
        let seed = 20261216;
        const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
        const pick = (list) => list[Math.floor(rnd() * list.length)];
        let measured = 0, loses = 0, exported = 0;
        for (let n = 0; n < 260; n++) {
            const [, base, { items }] = pick(FORCED_PUSH_ROOMS);
            const p = structuredClone(base);
            const inner = () => ({ x: 1 + Math.floor(rnd() * (p.width - 2)), y: 1 + Math.floor(rnd() * (p.height - 2)) });
            for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) {
                const at = inner();
                const i = at.y * p.width + at.x;
                const taken = ['obstacles', 'blocks', 'buttons', 'exits'].some((f) => p[f]?.some((o) => o.x === at.x && o.y === at.y)) || (p.entrance.x === at.x && p.entrance.y === at.y);
                if (rnd() < 0.5 && !taken) p.tiles[i] = 1 - p.tiles[i];
                else if (!taken && !p.tiles[i]) pick([() => p.obstacles.push({ ...at, id: pick(['door_blue', 'door_red']) }), () => Object.assign(pick(p.blocks), at)])();
                else if (p.obstacles.length) p.obstacles.splice(Math.floor(rnd() * p.obstacles.length), 1);
            }
            const names = [...new Set([S, RED, KEY, ...items])];
            let m;
            try { deserializeMazeWorld(p); m = measure(p, names); } catch (e) { if (/deserializeMazeWorld|obstacleLib|action_lib|mazeRoom/.test(e.message)) continue; throw e; }
            measured++;
            const drops = m.reaches.some((a) => a.reach && m.reaches.some((b) => !b.reach && a.list.every((i) => b.list.includes(i))));
            const named = knockedBlocks(m.world, { gameItems: names }).length > 0;
            loses += drops; exported += !named;
            if (drops && !named) throw new Error(`exported, and it loses its exit: ${JSON.stringify(p)}`);
        }
        // ⛓ not vacuous: the copies hold both kinds
        expect(measured).toBeGreaterThan(150);
        expect(loses).toBeGreaterThan(20);
        expect(exported).toBeGreaterThan(20);
    });
});

/** The maze set: this room, and one before it that holds the set's only item. */
const setOf = (payload, item) => {
    const payloads = [room(['P.L.X', '#####']), { ...payload, exits: [...payload.exits, { exit_id: 'back', ...payload.entrance }] }];
    return {
        library: { library_id: 'fp', name: 'fp', entries: payloads.map((p, i) => ({ entry_id: `r${i}`, substrate: 'maze', payload: p })) },
        overlay: { ...emptyMazeOverlay(), start: 0, links: [{ from: [0, 'exit_0'], to: [1, 'back'], one_way: false }], rooms: { 0: { locations: [{ item: 0, name: 'the only check', vanilla_item: item }] } } },
    };
};
const compile = (record) => rulesJsonOf({ record: () => record, ops: () => [] }, {}, { compileRegionAtlas });

describe('the whole export', () => {
    it('refuses with the approved line, word for word', () => {
        expect(() => compile(setOf(byName('a key door'), KEY))).toThrow(LINE);
    });

    it.each(NAMED_ROOMS)('%s: exported without an item of that name, and the file holds no event item and no event location', (_, payload, name) => {
        // ⛓ THIS is why an event name counts only as an item (`mazeForcedPush.openersOf`): `rulesJsonOf` gives the compiler no
        //   events. If a maze set ever exports them, the refusal must cover them too.
        const { rules } = compile(setOf(payload, 'Gem'));
        expect(Object.keys(rules.items['1'])).toEqual(['Gem']);
        const locations = Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []);
        expect(locations.map((l) => l.item?.name)).toEqual(['Gem']);
        expect(() => compile(setOf(payload, name))).toThrow(LINE);
    });
});

describe('the hand-rule check tries the items that open the passed door', () => {
    const check = (payload, gameItems) => checkHandRuleRoom(payload, payload.exits.map((e) => [`${e.x},${e.y}`, engineRulesOf(payload).exits.get(e.exit_id), `exit "${e.exit_id}"`]), { starts: [payload.entrance], gameItems });
    // ⛓ before, an item named like a signal the room makes was left out, and the looser rule was called verified
    it.each(NAMED_ROOMS)('%s', (_, payload, name) => {
        expect(check(payload, [name])).toMatchObject({ verdict: 'looser', reason: 'reach', items: `{${name}, ${S}}` });
    });
});
