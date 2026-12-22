/**
 * ⛓⛓ F4 lab-maze-strike-family — **WHAT THE STRIKE FAMILY'S RULES SAY, AGAINST THE ENGINE, BY EXPLICIT ITEM LISTS** and
 * from every cell a player can arrive at: the exported rules are never LOOSER (⚖ the maintainer 9696ab76: stricter,
 * never looser), and a room where they would be refuses.
 *
 * ⛔ WHY NOT `census()`: its axis (`axisOf`) is worked out from the room, so a name it fails to think of is a name it never
 *   tries, and an item of another room is in no room's data. Here each item list is written out.
 */
import { describe, expect, it } from 'vitest';

import { applyEditOp } from './mazeRoomEditor.js';
import { TILE_WALL, createState, deserializeMazeWorld, mazeVisitedKey, step, worldInputs } from './mazeRoomEngine.js';
import { serializeMazeLevel } from './procgenMaze.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { engineRulesOf, exportVerdictsOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { emptyMazeOverlay } from './mazeSetAdapter.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { carriedEventArms, carriesUncredited, derivationStatus } from './mazeDerivationStatus.js';
import { ARMING, room, truthCells } from './mazeDerivationStatus.fixture.js';
import { seedlingDerivedRooms } from './mazeFeatureCensus.testkit.js';

const subsets = (names) => Array.from({ length: 2 ** names.length }, (_, m) => names.filter((__, i) => m & (1 << i)));
/** Rules against the engine for every list of `names`, from each start: `{looser, stricter}`, each "start target {items}". */
function compare(payload, names, starts = [payload.entrance]) {
    const looser = [];
    const stricter = [];
    for (const start of starts) {
        const at = { ...structuredClone(payload), entrance: { x: start.x, y: start.y } };
        const { exits } = engineRulesOf(at);
        const world = deserializeMazeWorld(at);
        for (const list of subsets(names)) {
            const inv = new Set(list);
            const { cells, capped } = truthCells(world, inv);
            expect(capped).toBeFalsy();
            for (const e of world.exits.values()) {
                if (e.x === start.x && e.y === start.y) continue;
                const says = evaluateRuleAgainstInventory(exits.get(e.exit_id), inv);
                const is = cells.has(`${e.x},${e.y}`);
                if (says && !is) looser.push(`${start.x},${start.y} ${e.exit_id} {${list.join('+')}}`);
                if (!says && is) stricter.push(`${start.x},${start.y} ${e.exit_id} {${list.join('+')}}`);
            }
        }
    }
    return { looser, stricter };
}
const SWORD = 'Progressive Sword';
const refuses = (payload) => exportVerdictsOf(payload).refusals.map((r) => r.feature);

describe('a rope or pole already open on arrival, and a trap or pulser that waits for its name', () => {
    const NAMES = { none: {}, event: { event: 'ev' }, opened_by: { opened_by: 'ob' }, both: { event: 'ev', opened_by: 'ob' } };
    const CASES = ['rope', 'pole'].flatMap((kind) => Object.keys(NAMES).flatMap((carried) => ['T', 'ev', 'ob']
        .flatMap((active) => ['while_active', 'unless_active'].map((fires) => ({ kind, carried, active, fires })))));

    it.each(CASES)('$kind carrying $carried, trap $fires on $active: looser only where it refuses', ({ kind, carried, active, fires }) => {
        const pp = ARMING(kind, NAMES[carried], { active, fires });
        // ⛓ only names this record carries: a trap named after some OTHER carried thing is the arrow trap's own condition
        //   (`mazeCarriedArms.test.js`), not this one's.
        // ⛓ from the entrance, from inside the trap's lane, and from the far side, as linked exits would put the player there
        const starts = [pp.entrance, { x: 3, y: 1 }, { x: 4, y: 1 }, { x: 5, y: 1 }, { x: 6, y: 3 }];
        const { looser } = compare(pp, [SWORD, 'key_red', ...Object.values(NAMES[carried])], starts);
        const arms = carriedEventArms(pp, kind);
        expect(refuses(pp)).toEqual(arms ? [kind === 'pole' ? 'light_pole' : 'rope'] : []);
        if (!arms) expect(looser).toEqual([]);
    });

    it('the refusal is needed: those rooms ARE looser, spelled with either name, and with both', () => {
        for (const [names, active] of [[NAMES.event, 'T'], [NAMES.opened_by, 'T'], [NAMES.event, 'ev'], [NAMES.opened_by, 'ob'], [NAMES.both, 'ev'], [NAMES.both, 'ob']]) {
            for (const kind of ['rope', 'pole']) {
                const pp = ARMING(kind, names, { active, fires: 'while_active' });
                expect(carriedEventArms(pp, kind), `${kind} ${JSON.stringify(names)} ${active}`).toBe(true);
                expect(compare(pp, [SWORD, 'key_red', 'ev', 'ob']).looser.length, `${kind} ${JSON.stringify(names)} ${active}`).toBeGreaterThan(0);
            }
        }
    });

    // ⛓ the whole path, two LINKED rooms: a corridor, then the trap room, entered at either of its two exits
    const linkedExport = (trapRoom, arrival, item = 'Gem') => {
        const payloads = [room(['P.L.X', '#####']), trapRoom];
        const library = { library_id: 'f4', name: 'f4', entries: payloads.map((payload, i) => ({ entry_id: `r${i}`, substrate: 'maze', payload })) };
        const overlay = { ...emptyMazeOverlay(), start: 0, links: [{ from: [0, 'exit_0'], to: [1, arrival], one_way: false }],
            rooms: { 0: { locations: [{ item: 0, name: 'the only check', vanilla_item: item }] } } };
        return rulesJsonOf({ record: () => ({ library, overlay }), ops: () => [] }, {}, { compileRegionAtlas });
    };
    it.each(['rope', 'pole'].flatMap((kind) => ['exit_0', 'exit_1'].map((arrival) => ({ kind, arrival }))))(
        'linked through $arrival: a $kind with a name refuses the whole export; with none it exports, never looser', ({ kind, arrival }) => {
            const twoExits = (names) => {
                const pp = ARMING(kind, names);
                return { ...pp, exits: [...pp.exits, { ...pp.exits[0], exit_id: 'exit_1', x: pp.entrance.x, y: pp.entrance.y }] };
            };
            let said = null;
            try { linkedExport(twoExits({ event: 'ev' }), arrival); } catch (e) { said = e.message; }
            expect(said).toContain('it may already be open from an earlier visit, and would then set off an arrow trap or a pulser; the exported rules cannot describe that');

            const pp = twoExits({});
            const region = linkedExport(pp, arrival).atlas.regions.find((r) => r.region_id === 'r1');
            const from = pp.exits.find((e) => e.exit_id === arrival);
            const target = pp.exits.find((e) => e.exit_id !== arrival);
            const rule = region.exits.find((e) => e.exit_id === target.exit_id).access_rule ?? { rule: 'True_' };
            const at = { ...structuredClone(pp), entrance: { x: from.x, y: from.y } };
            const looser = (payload, names) => subsets(names).filter((list) => evaluateRuleAgainstInventory(rule, new Set(list))
                && !truthCells(deserializeMazeWorld(payload), new Set(list)).cells.has(`${target.x},${target.y}`));
            expect(looser(at, [SWORD, 'key_red'])).toEqual([]);
            // ⛓ tile-carried-arms: an ITEM called `T`, the name the trap waits for, placed in the OTHER room, is the trap's own
            //   cause, with or without the rope or pole: the export refuses by the trap's line.
            for (const trapRoom of [pp, { ...pp, obstacles: pp.obstacles.filter((o) => o.id !== 'o') }]) {
                let why = null;
                try { linkedExport(trapRoom, arrival, 'T'); } catch (e) { why = e.message; }
                expect(why).toContain('arrow_trap (1 — priced room: refuse — something the player brings into the room could set it off, and the exported rules cannot describe that)');
            }
            expect(looser(at, [SWORD, 'key_red', 'T'])).toEqual([['T'], [SWORD, 'T']]); // …and the refusal is needed
            // not empty by refusing everything: the rule can be met
            expect(evaluateRuleAgainstInventory(rule, new Set([SWORD, 'key_red']))).toBe(true);
        },
    );

    it('a pulser named after a carried name refuses too', () => {
        const base = ARMING('rope', NAMES.both);
        const { trapLib: _lib, traps: _traps, ...rest } = base;
        for (const token of ['ev', 'ob']) {
            const pp = { ...rest, pulsers: [{ x: 3, y: 0, token, reach: [{ x: 3, y: 1 }] }] };
            expect(carriedEventArms(pp, 'rope')).toBe(true);
            expect(refuses(pp)).toEqual(['rope']);
        }
    });

    it('each kind is read on its own: a rope\'s carried name is not the pole row\'s', () => {
        const pp = ARMING('rope', NAMES.event);
        expect(carriedEventArms(pp, 'pole')).toBe(false);
        expect(carriesUncredited(pp, 'pole')).toBe(false);
    });
});

describe('`uncredited`: what the rules do not count on', () => {
    const lane = (names, extra = {}) => room(['#######', '#P.s..X', '#######'], { s: { obstacle: 'o' } }, {
        action_lib: { sword: { item: SWORD, primitive: 'strike', condition: 'strikes' } },
        obstacleLib: { o: { id: 'o', kind: 'pole', clear_set: [['T']], struck_by: ['sword'], activates: 'T', at: '3,1', ...names } }, ...extra,
    });
    it('an authored `opened_by` made elsewhere is asked for: exact', () => {
        const pp = lane({ opened_by: 'ob' });
        expect(carriesUncredited(pp, 'pole')).toBe(false);
        expect(compare(pp, [SWORD, 'ob'])).toEqual({ looser: [], stricter: [] });
    });
    it('an own `event`, or an `opened_by` that is a signal of this room, is not: stricter, never looser', () => {
        const held = { buttonLib: { b: { kind: 'button', holds: 'ob' } } };
        for (const pp of [lane({ event: 'ev' }), lane({ opened_by: 'ob' }, held)]) {
            expect(carriesUncredited(pp, 'pole')).toBe(true);
            const { looser, stricter } = compare(pp, [SWORD, 'ob', 'ev']);
            expect(looser).toEqual([]);
            expect(stricter.length).toBeGreaterThan(0);
        }
    });
    it('…and neither is an `opened_by` that is another RECORD\'s signal', () => {
        const strike = (item) => ({ item, primitive: 'strike', condition: 'strikes' });
        const pole = (id, at, by, more) => ({ id, kind: 'pole', clear_set: [[more.activates]], struck_by: [by], at, ...more });
        const pp = room(['#######', '#P.s..X', '#q#####', '#######'], { s: { obstacle: 'o' }, q: { obstacle: 'q' } }, {
            action_lib: { sword: strike(SWORD), spear: strike('Spear') },
            obstacleLib: { o: pole('o', '3,1', 'sword', { activates: 'T', opened_by: 'U' }), q: pole('q', '1,2', 'spear', { activates: 'U' }) },
        });
        expect(carriesUncredited(pp, 'pole')).toBe(true);
        const { looser, stricter } = compare(pp, [SWORD, 'Spear', 'U']);
        expect(looser).toEqual([]);
        expect(stricter).toContain('1,1 exit_0 {U}');
    });
    it('the two conditions are read from the table in order, and a missing one is refused at each level', () => {
        expect(() => derivationStatus('rope', { priced: true })).toThrow(/depends on `arms`; pass it as a boolean/);
        expect(() => derivationStatus('rope', { priced: true, arms: false })).toThrow(/depends on `uncredited`; pass it as a boolean/);
        expect(derivationStatus('rope', { priced: true, arms: true }).verdict).toBe('refuse');
        expect(derivationStatus('light_pole', { priced: true, arms: false, uncredited: true }).verdict).toBe('stricter');
        expect(derivationStatus('light_pole', { priced: true, arms: false, uncredited: false }).verdict).toBe('derives');
    });
});

// ⛓ rules-pole-credits (⚖ the maintainer 2026-12-22 "Fix it"): L62's pole reports its own event now, like every other pole of
//   the game, so its verdict is `stricter` like theirs: a copy's rules ask for the strike, also of a player who holds the event
//   from an earlier visit (or from the button). The pole that only another place's event opens is exact, as before.
describe('L62, whose light pole a button elsewhere also lights', () => {
    const corpus = seedlingDerivedRooms();
    const l62 = corpus.find((pp) => pp.level === 62);
    const arrivals = corpus.flatMap((pp) => pp.exits).filter((e) => e.targetRegion === 'level_62' && e.arrivalTile).map((e) => e.arrivalTile);
    const EVENT = 'L62 flag 0: lightpole@120,200 cleared';
    const names = ['Ghost Spear', 'Ghost Sword Fusion', SWORD, EVENT];
    it('from each real arrival, over every list of its items: never looser, and stricter only for the event held without the Spear', () => {
        expect(new Set(arrivals.map((a) => `${a.x},${a.y}`)).size).toBe(5);
        const { looser, stricter } = compare(l62, names, arrivals);
        expect(looser).toEqual([]);
        expect(stricter.length).toBeGreaterThan(0);
        expect(stricter.filter((row) => !row.includes(EVENT) || row.includes('Ghost Spear'))).toEqual([]);
        expect(carriesUncredited(l62, 'pole')).toBe(true);
    });
    it('were its pole only `opened_by` the other place\'s event, its rules would be exact', () => {
        const lit = structuredClone(l62);
        const pole = Object.values(lit.obstacleLib).find((o) => o.kind === 'pole');
        expect(pole.event).toBe(EVENT);
        pole.opened_by = pole.event;
        delete pole.event;
        expect(compare(lit, names, arrivals)).toEqual({ looser: [], stricter: [] });
        expect(carriesUncredited(lit, 'pole')).toBe(false);
    });
});

describe('what the lab authors, entered from either end', () => {
    const ROWS = ['#######', 'X.P.A.X', '#.....#', '###.###', '###X###'];
    const author = (ops) => {
        const w = deserializeMazeWorld(room(ROWS, {}, {}));
        for (const op of ops) { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); }
        return JSON.parse(JSON.stringify(serializeMazeLevel(w)));
    };
    const strike = { action: 'strike_1', item: 'Sword', key: null };
    const CASES = {
        rock: [{ op: 'setStruck', x: 3, y: 3, feature: 'rock', ...strike }],
        'rock struck from one side': [{ op: 'setStruck', x: 3, y: 3, feature: 'rock', ...strike }, { op: 'setStance', x: 3, y: 2, dir: 'S', of: '3,3', action: 'strike_1' }],
        pole: [{ op: 'setStruck', x: 3, y: 3, feature: 'pole', ...strike }],
        rope: [{ op: 'setStruck', x: 3, y: 1, feature: 'rope', ...strike }, { op: 'setStruck', x: 3, y: 2, feature: 'rope', id: 'rope_1' }],
        'struck block': [{ op: 'setBlockKind', x: 3, y: 3, kind: 'struck_1', ...strike }],
        'walked and struck blocks': [{ op: 'setBlock', x: 3, y: 2 }, { op: 'setBlockKind', x: 4, y: 2, kind: 'struck_1', ...strike }],
    };
    it.each(Object.keys(CASES))('%s: never looser', (name) => {
        const pp = author(CASES[name]);
        expect(refuses(pp)).toEqual([]);
        const starts = [pp.entrance, ...pp.exits.map((e) => ({ x: e.x === 0 ? 1 : e.x === 6 ? 5 : e.x, y: e.y === 4 ? 3 : e.y }))]
            .filter((s) => !(pp.obstacles ?? []).concat(pp.blocks ?? []).some((o) => o.x === s.x && o.y === s.y));
        expect(compare(pp, ['Sword'], starts).looser).toEqual([]);
    });
});

describe('a plain block that became a walked one (⚖ 3e17f274 Q4) is the same block', () => {
    /** Every state reachable by walking, in both rooms side by side: same moves, same tiles, same blocks. A push that shuts
     *  the way shuts it in both, so a conversion adds no way to get stuck and opens none. */
    it('in a corridor a wrong push shuts, step for step', () => {
        const rows = ['########', '#P.....X', '#.##.###', '#....###', '########'];
        const make = (kinds) => {
            const w = deserializeMazeWorld(room(rows, {}, {}));
            const ops = [{ op: 'setBlock', x: 3, y: 1 }, { op: 'setBlock', x: 2, y: 3 },
                ...(kinds ? [{ op: 'setBlockKind', x: 4, y: 2, kind: 'struck_1', action: 'strike_1', item: 'Sword', key: null }] : [{ op: 'setBlock', x: 4, y: 2 }])];
            for (const op of ops) expect(applyEditOp(w, op).ok).toBe(true);
            return w;
        };
        const kinded = make(true);
        expect([...kinded.blocks.values()]).toEqual(['walk', 'walk', 'struck_1']);
        // the struck block stands in for a wall in both: in the plain room it is one
        const plain = make(false);
        plain.blocks.delete('4,2');
        const closed = deserializeMazeWorld({ ...serializeMazeLevel(plain), tiles: serializeMazeLevel(plain).tiles.map((t, i) => (i === 2 * 8 + 4 ? TILE_WALL : t)) });
        const moves = worldInputs(kinded).filter((i) => /^[NESW]$/.test(i));
        const queue = [[createState(closed), createState(kinded)]];
        const seen = new Set();
        for (let h = 0; h < queue.length; h += 1) {
            for (const i of moves) {
                const [a, b] = queue[h].map((s, n) => step(n === 0 ? closed : kinded, s, i, new Set()));
                expect(a === null, `${mazeVisitedKey(queue[h][0])} ${i}`).toBe(b === null);
                if (a === null) continue;
                expect(b.player_pos).toEqual(a.player_pos);
                expect(b.blocks.filter((k) => k !== '4,2')).toEqual(a.blocks);
                const key = mazeVisitedKey(a);
                if (!seen.has(key)) { seen.add(key); queue.push([a, b]); }
            }
        }
        expect(seen.size).toBeGreaterThan(10);
    });
});

describe('two strike items on one thing (⚖ the maintainer 0a8311ba, 2026-12-16): either opens it, never looser', () => {
    // ⛓ the thing at (3,3) stands between the hall and the south exit, struck from (3,2) or (3,3)'s far side (3,4)
    const ROWS = ['#######', 'X.P...X', '#.....#', '###.###', '#.....#', '###X###'];
    const author = (feature, ops = []) => {
        const w = deserializeMazeWorld(room(ROWS, {}, {}));
        for (const op of [
            { op: 'setStruck', x: 3, y: 3, feature, action: 'strike_1', item: 'Sword', key: null },
            { op: 'setStruckBy', x: 3, y: 3, action: 'strike_2', on: true, item: 'Fire', key: null }, ...ops,
        ]) { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); }
        return JSON.parse(JSON.stringify(serializeMazeLevel(w)));
    };
    const stance = (x, y, dir) => ({ op: 'setStance', x, y, dir, of: '3,3', action: 'strike_2' });
    const everywhere = (pp) => pp.tiles.flatMap((t, i) => (t === TILE_WALL ? [] : [{ x: i % pp.width, y: Math.floor(i / pp.width) }]))
        .filter((s) => !(s.x === 3 && s.y === 3));
    const south = (pp, from) => {
        const at = { ...structuredClone(pp), entrance: from };
        const rule = engineRulesOf(at).exits.get(pp.exits.find((e) => e.y === 5).exit_id);
        return subsets(['Sword', 'Fire']).filter((list) => evaluateRuleAgainstInventory(rule, new Set(list)));
    };
    const EITHER = [['Sword'], ['Fire'], ['Sword', 'Fire']];

    it.each(['rock', 'pole', 'rope'])('%s, from any side: exact from every tile', (feature) => {
        const pp = author(feature);
        expect(refuses(pp)).toEqual([]);
        expect(compare(pp, ['Sword', 'Fire'], everywhere(pp))).toEqual({ looser: [], stricter: [] });
        expect(south(pp, pp.entrance)).toEqual(EITHER);
    });
    it.each(['rock', 'pole'])('%s, the second item from one stance only: exact from every tile', (feature) => {
        const near = author(feature, [stance(3, 2, 'S')]);
        expect(compare(near, ['Sword', 'Fire'], everywhere(near))).toEqual({ looser: [], stricter: [] });
        expect(south(near, near.entrance)).toEqual(EITHER);
        // ⛓ the far side: from the entrance the second item cannot be used, so the rules ask for the first
        const far = author(feature, [stance(3, 4, 'N')]);
        expect(compare(far, ['Sword', 'Fire'], everywhere(far))).toEqual({ looser: [], stricter: [] });
        expect(south(far, far.entrance)).toEqual([['Sword'], ['Sword', 'Fire']]);
    });
});
