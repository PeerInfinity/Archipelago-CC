/**
 * ⛓ SPHERE ORDER (session tile-primitives-sphere-order-1, ⚖ 2026-10-25: "Start adding levels, and the features they
 * require, in the order of the other playthrough's sphere log") — sphere 0's levels L2–L11 + L94 each needed a feature
 * the maze lacked, shown here on the level compiled with its neighbours and held to the certifier (every witness
 * replayed on the engine):
 *   - L3: the GHOST ROCK refused the compile (a strike was one item; the fusion's is an And) — ⚖ "action_lib `rule`";
 *   - L8: L8 → L9 needed Swim — the lane block is shoved into the water, where the game's block SINKS — ⚖ "Sink from grid
 *     terrain";
 *   - L94: a strip's two cells were joined by a CLIFFSIDE the per-sub-region world walled — ⚖ "Entry gates in every world"
 *     (the strip is pruned since level94-one-level1, ⚖ the maintainer 2026-12-30; L91's ground shows the same lay below).
 * ⛓ PIXELMASK FOOTPRINTS (session tile-primitives-pixelmask-l86, ⚖ "Pixelmask fix, then L86") — L86, the last sphere-0 level:
 *   - L86: the game lands its return on L0 (10,18), under building1's SPRITE but outside its 48x32 Pixelmask; the grid boxed
 *     the sprite, so the maze world walled the landing. The playthrough grid now takes a building's footprint from its mask.
 * ⛓ SPHERE 0.1 (session tile-primitives-sphere-order-2):
 *   - L12: a per-sub-region world walled the event locks its component touches but no crossing uses — the doorway's second
 *     Red-Key lock (27,15) and the magical lock stacked on a boss lock at (2,54), whose crossing (to L83) is unwired —
 *     ⚖ "Lay touched event cells";
 *   - L67: the spear block was a static Ghost Spear gate; the game spears it onto the button that silences the key's lane,
 *     from two cells away across a wall — ⚖ "Reach-2 strike-push".
 * ⛓ SPHERES 3.5 + 3.7 (session tile-primitives-sphere-order-4):
 *   - L32: the atlas puts Times (the third BobBoss's kill) and Bob Boss (its Fire drop) on ONE tile, the boss rock's (5,8);
 *     the projection wrote the second over the first and Bob Boss had no cell — ⚖ "Spill to nearest floor". The fight is
 *     the rules' own weapon gate, laid static (⚖ "Keep static, name it").
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPlaythroughMaze } from '../../../../scripts/procgen/make-seedling-playthrough-maze.mjs';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import { pressLocations } from '../../procgenPipeline/regionAtlasMazeProjection.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { OPEN_ROWS } from './deriveLevelWorldLogic.fixture.js';
/** The rows pinned OPEN by name (the fixture's notes: walk-ins, freed staircase arrivals) that fall in these levels — reported, not excused. */
const openRows = (levels) => OPEN_ROWS.filter((row) => levels.some((l) => row.startsWith(`${l}__`) || row.startsWith(`${l} `)));

const ATLAS = JSON.parse(readFileSync(new URL('../../flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
/** A region's played payload: its own, or (a member of a shared level world) its carrier's. */
const payloadOf = (sc, name) => sc[name].playable_payload
    ?? Object.values(sc).find((x) => x.playable_payload?.shared_world && x.shared_world === sc[name].shared_world)?.playable_payload;
const compiled = new Map();
const compile = (levels) => {
    const key = levels.join(',');
    if (!compiled.has(key)) compiled.set(key, JSON.parse(buildPlaythroughMaze({ levels }).text));
    return compiled.get(key);
};
const certify = (levels) => certifyPlaythroughMaze(compile(levels), HELPERS, { native: true, atlas: ATLAS });
const line = (out, prefix) => out.lines.find((l) => l.startsWith(prefix))?.slice(prefix.length);
const FREE = JSON.stringify([[]]);

describe('L3 — the ghost rock compiles, its strike the fusion', () => {
    it('L2 + L3 compile and certify clean; the ghost action needs Fusion, Spear and Sword', () => {
        const out = certify(['level_2', 'level_3', 'level_4']);
        expect(out.problems).toEqual([]);
        expect(line(out, 'level_2->level_3__r0c4=')).toBe(FREE);
        const lib = Object.values(compile(['level_2', 'level_3', 'level_4']).preset_sidecars['1'])
            .find((s) => s.playable_payload?.atlas_region === 'level_3').playable_payload.action_lib;
        expect(lib.ghostsword.rule.children.map((c) => c.args.item_name))
            .toEqual(['Ghost Sword Fusion', 'Ghost Spear', 'Progressive Sword']);
        expect(lib.ghostsword.item).toBeUndefined();
    }, 180_000);
});

describe('L8 — the lane block sinks', () => {
    it('L7 + L8 + L9: L8 → L9 is free in the world, as AP says; the levels certify clean but for the way back past the sand traps', () => {
        const out = certify(['level_7', 'level_8', 'level_9']);
        expect([...out.problems].sort()).toEqual([...openRows(['level_7', 'level_8', 'level_9'])].sort());
        expect(out.accepted).toEqual([]);
        expect(line(out, 'level_8__r6c6->level_9=')).toBe(FREE);
    });
});

describe('L111 — a world of its own region floors its directional cells', () => {
    // ⛓ rules-l88-drill (⚖ the maintainer 2027-01-01): L91 was the room here; it is a shared level world now (two parts at its drill), so the row stands on L111.
    it('L111 certifies clean; its ground is one piece, and only through the cells that carry entry gates', () => {
        const levels = ['level_111', 'level_112'];
        expect(certify(levels).problems).toEqual([]);
        const p = compile(levels).preset_sidecars['1'].level_111.playable_payload;
        expect(p.shared_world).toBeUndefined();   // not a shared level world: the per-region lay
        const gated = new Set(p.entry_gates.map((g) => `${g.x},${g.y}`));
        const floor = new Set(p.tiles.flatMap((t, i) => (t === 0 ? [`${i % p.width},${Math.floor(i / p.width)}`] : [])));
        for (const c of gated) expect(floor.has(c), c).toBe(true);
        const pieces = (cells) => {
            const left = new Set(cells);
            let n = 0;
            while (left.size > 0) {
                n += 1;
                const stack = [left.values().next().value];
                while (stack.length > 0) {
                    const c = stack.pop();
                    if (!left.delete(c)) continue;
                    const [x, y] = c.split(',').map(Number);
                    stack.push(`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`);
                }
            }
            return n;
        };
        expect(pieces(floor)).toBe(1);
        expect(pieces([...floor].filter((c) => !gated.has(c)))).toBeGreaterThan(1);
    });

    it('L94 is one level world since its strip was pruned, and certifies clean', () => {
        const out = certify(['level_94']);
        expect(out.problems).toEqual([]);
        const rooms = Object.values(compile(['level_94']).preset_sidecars['1']).filter((s) => s.playable_payload);
        expect(rooms.map((s) => s.playable_payload.shared_world?.key)).toEqual(['level_94']);
    });

    it('a per-sub-region world with no directional cell beside its ground carries no entry gates', () => {
        const rules = compile(['level_2', 'level_6', 'level_7', 'level_9', 'level_10', 'level_11']);
        for (const [name, sc] of Object.entries(rules.preset_sidecars['1'])) {
            if (!sc.playable_payload) continue;
            // ⛓ rules-ap-chest-solid: L11's AP chest (2,3) IS a directional cell now — the one-sided Solid, entered only by the
            //   step north from the cell below — so its shared world (carried by r0c2) holds exactly that cell's three walled entries.
            // ⛓ and, the LATCH: L3's side holds a landing, so those three entries cost the chest's lock event (one rule gate).
            if (sc.playable_payload.atlas_region === 'level_11') {
                const p = sc.playable_payload;
                expect(p.entry_gates.map(({ x, y, dir }) => `${x},${y},${dir}`), name).toEqual(['2,3,E', '2,3,S', '2,3,W']);
                expect([...new Set(p.entry_gates.map((g) => p.obstacleLib[g.gate]?.clear_rule))])
                    .toEqual([{ rule: 'Has', args: { item_name: 'L11 flag 0: chest@32,48 cleared' } }]);
                continue;
            }
            expect(sc.playable_payload.entry_gates, name).toBeUndefined();
        }
    });
});

describe('L86 — its landing under L0\'s building is floor', () => {
    it('L0 + L86 certify clean; L86 -> L0 is free and its Chest is reached empty-handed', () => {
        const out = certify(['level_0', 'level_86']);
        expect(out.problems).toEqual([]);
        expect(out.accepted).toEqual([]);
        // Priced from where the game lands L0's door (3,3) (session tile-primitives-pit-sinks-landings).
        expect(line(out, 'level_86->level_0__r7c6<@3,3=')).toBe(FREE);
        expect(line(out, 'level_86@Level 086 - Chest<@3,3=')).toBe(FREE);
    });

    it('L0\'s world floors building1\'s door (10,17) and the landing (10,18); the mask row above stays wall', () => {
        const p = Object.values(compile(['level_0', 'level_86']).preset_sidecars['1'])
            .find((s) => s.playable_payload?.atlas_region === 'level_0').playable_payload;
        expect([18, 17, 16].map((y) => p.tiles[y * p.width + 10])).toEqual([0, 0, 1]);
    });
});

describe('L12 — the event locks it touches are laid (per sub-region, and as one level world)', () => {
    it('L12 certifies clean; the doorway\'s second lock is Red Key from r0c19, the stacked locks each their own item', () => {
        const out = certify(['level_12']);
        expect(out.problems).toEqual([]);
        expect(out.accepted).toEqual([]);
        expect(line(out, 'level_12__r0c19@L12 flag 4: bosslock@416,240 cleared=')).toBe(JSON.stringify([['Red Key']]));
        expect(line(out, 'level_12__r0c19@L12 flag 5: bosslock@432,240 cleared=')).toBe(JSON.stringify([['Red Key']]));
        expect(line(out, 'level_12__r42c28@L12 flag 12: bosslock@32,864 cleared=')).toBe(JSON.stringify([['Yellow Key']]));
        expect(line(out, 'level_12__r42c28@L12 flag 7: magicallock@32,864 cleared=')).toBe(JSON.stringify([['Wand']]));
    });

    it('the touched lock is a dead-end gate in its world; the stacked cell carries both events', () => {
        // ⛓ Per sub-region (`plainLevelWorlds: false`, the regression row of that path): since session tile-l12-one-world L12 is
        // ONE level world in the preset, so the per-sub-region lay is held here on the switch that still takes it.
        const sc = JSON.parse(buildPlaythroughMaze({ levels: ['level_12'], plainLevelWorlds: false }).text).preset_sidecars['1'];
        const at = (name, x, y) => {
            const p = sc[name].playable_payload;
            const ob = p.obstacles.find((o) => o.x === x && o.y === y);
            return ob && p.obstacleLib[ob.id];
        };
        expect(at('level_12__r0c19', 27, 15).events.map((e) => e.name)).toEqual(['L12 flag 5: bosslock@432,240 cleared']);
        expect(at('level_12__r0c37', 26, 15).events.map((e) => e.name)).toEqual(['L12 flag 4: bosslock@416,240 cleared']);
        expect(at('level_12__r42c28', 2, 54).events.map((e) => e.name).sort())
            .toEqual(['L12 flag 12: bosslock@32,864 cleared', 'L12 flag 7: magicallock@32,864 cleared']);
    });
    it('as ONE level world (the preset since session tile-l12-one-world) its one payload lays the same three cells', () => {
        const sc = compile(['level_12']).preset_sidecars['1'];
        expect(sc.level_12__r0c37).toEqual({ substrate: 'maze', shared_world: 'level_12' });
        const p = sc.level_12__r0c19.playable_payload;
        const events = (x, y) => p.obstacles.filter((o) => o.x === x && o.y === y).flatMap((o) => p.obstacleLib[o.id].events.map((e) => e.name)).sort();
        expect(events(27, 15)).toEqual(['L12 flag 5: bosslock@432,240 cleared']);
        expect(events(26, 15)).toEqual(['L12 flag 4: bosslock@416,240 cleared']);
        expect(events(2, 54)).toEqual(['L12 flag 12: bosslock@32,864 cleared', 'L12 flag 7: magicallock@32,864 cleared']);
    });
});

describe('L67 — the spear block is speared onto the button', () => {
    it('L59 + L67 certify clean; the Boss Key, priced from r6c11 (its only way in), needs only the Ghost Spear', () => {
        const out = certify(['level_59', 'level_67']);
        expect(out.problems).toEqual([]);
        expect(out.accepted).toEqual([]);
        expect(line(out, 'level_67__r3c2@Level 067 - Boss Key 4<level_67__r6c11=')).toBe(JSON.stringify([['Ghost Spear']]));
    });
});

describe('L32 — two locations on the boss rock\'s tile', () => {
    it('L30 + L32 certify clean; Bob Boss spills to (5,7), each priced by the weapon from the landing', () => {
        const out = certify(['level_30', 'level_32']);
        expect(out.problems).toEqual([]);
        expect(out.accepted).toEqual([]);
        const WEAPON = JSON.stringify([['Ghost Spear'], ['Progressive Sword']]);
        expect(line(out, 'level_32@Level 032 - Bob Boss<@4,7=')).toBe(WEAPON);
        expect(line(out, 'level_32@Level 032 - Times<@4,7=')).toBe(WEAPON);
        const items = compile(['level_30', 'level_32']).preset_sidecars['1'].level_32.playable_payload.items;
        expect(items.map((i) => `${i.locationName}@${i.x},${i.y}`).sort())
            .toEqual(['Level 032 - Bob Boss@5,8', 'Level 032 - Times@5,7']);
    });
});

describe('L38 — a cross-room press is a location on its button', () => {
    const PRESS = 'L39 flag 8: wandlock@144,592 cleared';

    it('L37 + L38 certify clean; the press for L39\'s wand lock is reached empty-handed', () => {
        const out = certify(['level_37', 'level_38']);
        expect(out.problems).toEqual([]);
        expect(out.accepted).toEqual([]);
        // ⛓ rules-ap-chest-solid: L38 is two sub-regions (its chest opens only from below); the button is the upper one's, r0c9,
        //   reached from L37's landing (r8c9) through the opened chest
        expect(out.lines.filter((l) => l.startsWith(`level_38__r0c9@${PRESS}`))).not.toEqual([]);
        for (const l of out.lines.filter((x) => x.startsWith(`level_38__r0c9@${PRESS}`))) expect(l.slice(l.indexOf('=') + 1)).toBe(FREE);
    });

    it('a mutant AP rule on the press (Wand) is caught: the world reaches the button without it', () => {
        const rules = structuredClone(compile(['level_37', 'level_38']));
        rules.regions['1'].level_38__r0c9.locations.find((l) => l.name === PRESS).access_rule = { rule: 'Has', args: { item_name: 'Wand' } };
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS });
        expect(out.problems.some((p) => p.startsWith(`level_38__r0c9 @ ${PRESS}`) || (p.includes(PRESS) && p.includes('derived true, atlas false')))).toBe(true);
    });

    it('a button off the grid presses from the tile of its centre: L61\'s (176,40) → (11,3), one cell', () => {
        // Its 8x6 hitbox straddles tiles y 2 and 3; the whole-game compile threw on the two-tile footprint before this.
        const items = payloadOf(compile(['level_61']).preset_sidecars['1'], 'level_61__r0c10').items;
        const POLE = 'L63 flag 1: lightpole@64,88 cleared';
        expect(items.filter((i) => i.locationName === POLE)).toEqual([{ x: 11, y: 3, id: POLE, locationName: POLE }]);
    });

    it('a press whose own rule is not True_ is refused by name (its location carries no rule, so it would be looser)', () => {
        const region = { region_id: 'level_38' };
        const ev = (rule) => ({ name: PRESS, side: 'level_38', mode: 'press', tiles: [[2, 3]], ...(rule ? { rule } : {}) });
        const loc = { name: PRESS, tile: [2, 3], vanilla_item: PRESS };
        expect(pressLocations(region, [ev(null)])).toEqual([loc]);
        expect(pressLocations(region, [ev({ rule: 'True_' })])).toEqual([loc]);
        expect(() => pressLocations(region, [ev({ rule: 'Has', args: { item_name: 'Wand' } })])).toThrow(/its own rule .*Wand.* is not True_/);
    });

    it('the press sits on the ButtonRoom\'s own cell (32,48) → (2,3), granting the event', () => {
        const items = compile(['level_37', 'level_38']).preset_sidecars['1'].level_38__r0c9.playable_payload.items;
        expect(items.filter((i) => i.locationName === PRESS)).toEqual([{ x: 2, y: 3, id: PRESS, locationName: PRESS }]);
    });
});

/**
 * ⛓ SPHERE 5.3 (session tile-primitives-sphere-order-6, ⚖ 2026-10-28 "All 3"):
 *   - L39: the far side of L38's press. Its wand lock (9,37) is laid on its own cell, opened by the event (⚖ "Lock cell opened
 *     by event"), and the 2-tile pocket the L38 teleporter lands in has its doors gated on it from the rules' own
 *     cross-room-press `exitGates` (⚖ "Lay the producer's door gates"): the rules forbid the dead-end round trip on purpose;
 *   - L40: the IceTurret's corpse on the t2 button costs a kill, which the rules' `L40_EAST_RULE` adds to every Fire crossing;
 *     the maze's Fire cells carry it statically (⚖ "Static now, mechanism later");
 *   - L43: clean (its two locations need five Totem Shards).
 */
describe('L39 — the press opens its target; the pocket\'s doors cost it', () => {
    const PRESS = 'L39 flag 8: wandlock@144,592 cleared';
    // ⛓ rules-ap-chest-solid: + L37 — L38's lower half (its chest's open side) has no door but L37's, so without it the
    //   certifier prices L38's upper half from no arrival (a partial-world framing row, not a rule)
    const LV = ['level_37', 'level_38', 'level_39'];
    const payload = (rules, name) => rules.preset_sidecars['1'][name].playable_payload;
    const ruleAt = (p, x, y) => p.obstacleLib[p.obstacles.find((o) => o.x === x && o.y === y)?.id]?.clear_rule;
    const doorOf = (p, target) => p.exits.find((e) => e.targetRegion === target);

    it('the wand lock (9,37) is opened by the press alone; both doors are gated on it; L38 + L39 certify clean', () => {
        const rules = compile(LV);
        const l39 = payload(rules, 'level_39__r0c9');
        const lock = l39.obstacleLib[l39.obstacles.find((o) => o.x === 9 && o.y === 37).id];
        expect(lock).toMatchObject({ opened_by: PRESS, clear_rule: { rule: 'Has', args: { item_name: PRESS } } });
        const back = doorOf(l39, 'level_38__r0c9');
        expect(ruleAt(l39, back.x, back.y)).toEqual({ rule: 'Has', args: { item_name: PRESS } });
        const l38 = payload(rules, 'level_38__r0c9');
        const into = doorOf(l38, 'level_39__r25c9');
        expect(JSON.stringify(ruleAt(l38, into.x, into.y))).toContain(PRESS);
        const out = certify(LV);
        expect(out.problems).toEqual(openRows(LV));
        // ⛓ rules-ap-chest-solid: r0c9 is entered only from r8c9 (internal) and from L39's landing, so its door is priced from there
        // ⛓ tile-door-sink: that landing (9,1) IS r0c9's entrance now (its door (9,0) is sunk), so the line has no `<@9,1` tag
        expect(line(out, 'level_38__r0c9->level_39__r25c9=')).toBe(JSON.stringify([[PRESS]]));
        expect(line(out, 'level_39__r25c9->level_38__r0c9=')).toBe(JSON.stringify([[PRESS]]));
    }, 180_000);

    // ⛓ tile-door-sink — PIN: ENTRANCE PRICING NEVER SILENCES A LOOSER ROW (⚖ design-15 / rules-17 2026-12-10, "N4").
    //   L38 r0c9's and L39 r0c9's entrances are each the other side's landing (9,1) now, and each landing admits only with the
    //   press. A pricing that skipped unadmitted points at an entrance (as (N2) did) reported NEITHER loosened door, because
    //   each side's row is the other's source. The doctrine: an unadmitted point excuses a STRICTER mismatch only; a looser one
    //   stays a problem. Both doors must come back. (Before tile-door-sink one row was reported and the other caught only
    //   through its moved landing line; both are problems now, and the line still moves.)
    it('PIN: entrance pricing never silences a LOOSER row — strip both pocket door gates and BOTH come back as problems', () => {
        const rules = structuredClone(compile(LV));
        for (const [name, target] of [['level_39__r0c9', 'level_38__r0c9'], ['level_38__r0c9', 'level_39__r25c9']]) {
            const p = payload(rules, name);
            const d = doorOf(p, target);
            p.obstacles = p.obstacles.filter((o) => o.x !== d.x || o.y !== d.y);
        }
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS });
        // ⛓ rules-checker-fixes F3: the walk-in rows (`(walk-in from …)`) are counted apart; the two doors are the pin.
        expect(out.problems.filter((p) => p.endsWith('holding []: derived true, atlas false') && !p.includes('(walk-in from ')).sort()).toEqual([
            'level_38__r0c9 → level_39__r25c9 holding []: derived true, atlas false',
            'level_39__r25c9 → level_38__r0c9 holding []: derived true, atlas false',
        ]);
        expect(out.lines).toContain('level_38__r0c9->level_39__r25c9=[[]]');
        expect(certify(LV).lines).toContain(`level_38__r0c9->level_39__r25c9=${JSON.stringify([[PRESS]])}`);
    }, 180_000);
});

// ⛓ Since session tile-mechanisms-m2-w1 (⚖ "Fallback, build here") the ruling rides on the LOCK its puzzle opens — the door (32,30),
// as `enter` gates both ways (`puzzleLocks.test.js`) — and on the piece cells that are crossings; the interior piece (30,30) is Fire alone.
describe('L40 — the corpse\'s kill rides on its annotated lock and the crossing cells, from the rules\' own ruling', () => {
    // ⛓ rules-ap-chest-solid: + L37 (L38's lower half is entered only from it; see L39 above)
    const LV = ['level_37', 'level_38', 'level_39', 'level_40'];
    const AND = { rule: 'And', children: [{ rule: 'Has', args: { item_name: 'Fire' } }, { rule: 'Or', children: [
        { rule: 'Has', args: { item_name: 'Progressive Sword' } }, { rule: 'Has', args: { item_name: 'Ghost Spear' } }] }] };
    const l40 = (rules) => rules.preset_sidecars['1'].level_40__r0c53.playable_payload;
    const fireCells = (p, rule) => p.obstacles.filter((o) => JSON.stringify(p.obstacleLib[o.id].clear_rule) === JSON.stringify(rule))
        .map((o) => `${o.x},${o.y}`).sort();

    it('the door (32,30) and every L40 crossing cell gated on Fire take Fire AND a weapon, the interior piece Fire alone; L38–L40 certify clean', () => {
        const p = l40(compile(LV));
        expect(fireCells(p, { rule: 'Has', args: { item_name: 'Fire' } })).toEqual(['30,30']);
        expect(fireCells(p, AND)).toEqual(['36,36', '55,49', '55,50']);
        expect(p.entry_gates.filter((g) => g.gate && JSON.stringify(p.obstacleLib[g.gate].clear_rule) === JSON.stringify(AND))
            .map((g) => `${g.x},${g.y},${g.dir}`).sort()).toEqual(['32,30,E', '32,30,W']);
        const out = certify(LV);
        expect(out.problems).toEqual(openRows(LV));
        expect(out.accepted.map((a) => `${a.label} | ${a.by}`).sort()).toEqual([
            `level_39__r25c9 → level_39__r0c9 | L39 flag 8: wandlock@144,592 cleared`,
            `level_39__r25c9 → level_39__r2c11 | L39 flag 8: wandlock@144,592 cleared`,
            // ⛓ rules-checker-fixes F3: r0c9's own rows priced from r25c9's walk-in, implied by the press as r25c9's pairs are
            `level_39__r0c9 @ Level 039 - Totem Part 72,40 (walk-in from level_39__r25c9) | L39 flag 8: wandlock@144,592 cleared`,
            `level_39__r0c9 → level_40__r35c20 (walk-in from level_39__r25c9) | L39 flag 8: wandlock@144,592 cleared`,
        ].sort());
    }, 300_000);

    // ⛓ tile-k-bprime-main (⚖ rules-16, "T"): the mutant (these cells back at Fire alone, caught LOOSER) moved to the train tier,
    // `sphereOrderLevels.train.test.js`: 84–86 s of CI under K-b′'s 12-region L40, the row that kept this file over 1.5× main.
});

describe('L43 — clean; its locations wait for five Totem Shards', () => {
    it('L37 + L43 certify clean; Wand and Totem of Lacste each need Totem Shard ×5', () => {
        const out = certify(['level_37', 'level_43']);
        expect(out.problems).toEqual([]);
        const regions = compile(['level_37', 'level_43']).regions['1'];
        for (const [region, name] of [['level_43__r13c7', 'Level 043 - Wand'], ['level_43__r8c7', 'Level 043 - Totem of Lacste']]) {
            expect(JSON.stringify(regions[region].locations.find((l) => l.name === name).access_rule), name)
                .toContain('{"rule":"Has","args":{"item_name":"Totem Shard","count":5}}');
        }
    }, 180_000);
});

/**
 * ⛓ SPHERE 5.6 (session tile-primitives-sphere-order-7, ⚖ 2026-10-28 "All 13"): L50–L56 L61–L63 L90 L91 L93.
 *   - L61 / L63: their ButtonRooms light L63's and L62's poles — press locations, as L38's;
 *   - L91: L89 r1c10 → L91 was the one open row — the teleporter stands on a waterfall (the world: Feather; the rules: Swim), left to
 *     the rules arc's game probe (⚖ "Ask for a game probe"). The probe sided with the world and the rules now charge Swim×2
 *     (session rules-waterfall-door), which the whole preset certifies clean.
 * ⛓ SPHERE 6.1 (session tile-primitives-lightpoles, ⚖ 2026-10-28 "L64 + every pole", "Rope-shaped, stances"): L64, and every LightPole
 * whose light kills a DarkTrap is laid in its level's world — the DarkTraps one obstacle (their `hit()` is empty), opened by a Spear
 * thrust from one of the pole's STANCES (`struck_from`, the rules' own `poleThrustStances`: a pole's bob box is no cell) or by the event
 * that lights it. L62's is lit from L63's ButtonRoom too (⛓ rules-pole-credits: and earned by a thrust in L62, so it is its own `event`); L63's flags 6/7 are lit in their own room, so their events are now
 * produced and carried (⛔ overturns sphere-order-7's "the in-room poles are not carried"). L62 is ONE region, and the rules price its
 * pocket's doors (the L64 landing) on Or(the press, Ghost Spear): the certifier prices a landing only at inventories an AP crossing that
 * lands there admits.
 */
describe('L61–L64 — the poles are laid; the press lights L62\'s, L63\'s in-room poles are their own events', () => {
    const LV = ['level_61', 'level_62', 'level_63', 'level_64'];
    const F1 = 'L63 flag 1: lightpole@64,88 cleared';
    const F0 = 'L62 flag 0: lightpole@120,200 cleared';
    const F6 = 'L63 flag 6: lightpole@48,272 cleared';
    const F7 = 'L63 flag 7: lightpole@112,272 cleared';
    const SPEAR = JSON.stringify([['Ghost Spear']]);
    const pole = (rules, region, id) => rules.preset_sidecars['1'][region].playable_payload.obstacleLib[id];

    it('L61–L64 certify clean; each press is reached empty-handed on its ButtonRoom\'s cell', () => {
        const out = certify(LV);
        expect(out.problems).toEqual([]);
        expect(out.accepted).toEqual([]);
        const sc = compile(LV).preset_sidecars['1'];
        expect(payloadOf(sc, 'level_61__r0c10').items.filter((i) => i.locationName === F1).map((i) => [i.x, i.y])).toEqual([[11, 3]]);
        expect(sc.level_63__r0c1.playable_payload.items.filter((i) => i.locationName === F0).map((i) => [i.x, i.y])).toEqual([[2, 4]]);
        // L61's press from its landing; L63's from its entrance — from the L62 door #2 landing (4,1), behind L63 flag 1's own trap,
        // it costs that pole's press or the Spear
        // ⛓ tile-door-sink: L61 r0c10's landing (10,1) is its entrance now (the door (10,0) is sunk): no `<@10,1` tag
        expect(line(out, `level_61__r0c10@${F1}=`)).toBe(FREE);
        expect(line(out, `level_63__r0c1@${F0}=`)).toBe(FREE);
        expect(line(out, `level_63__r0c1@${F0}<@4,1=`)).toBe(JSON.stringify([['Ghost Spear'], [F1]]));
    }, 180_000);

    it('L62\'s pole: its DarkTrap (7,13) is one obstacle, opened by the L63 press or a thrust from a stance on either side', () => {
        const rules = compile(LV);
        const e = pole(rules, 'level_62', 'pole_120_200');
        // ⛓ RULES l63-pole-crossings: and by a Ghost Sword swing from its own stances (`POLE_GHOST_ARM`).
        expect(e).toMatchObject({ kind: 'pole', at: '7,13', event: F0, side: 'level_62', struck_by: ['spear', 'ghostsword'], clear_set: [['lit_120_200']] });
        // ⛓ rules-pole-credits: the thrust earns the press's event here (its CREDIT), so the pole carries it as its own.
        expect(e.opened_by).toBeUndefined();
        expect(e.struck_from.spear).toEqual(['8,10,S', '8,11,S', '7,12,E', '7,12,N', '8,12,W', '8,12,S', '7,14,N']);
        expect(rules.preset_sidecars['1'].level_62.playable_payload.obstacles.filter((o) => o.id === 'pole_120_200')).toEqual([{ x: 7, y: 13, id: 'pole_120_200' }]);
        const out = certify(LV);
        // from L61's landings the trap stands between L62 and the L64 door: the press, or the Spear from (7,14)
        expect(line(out, 'level_62->level_64=')).toBe(JSON.stringify([['Ghost Spear'], [F0]]));
        // from the pocket (the L64 landing (7,5)) the way out costs the same; the L64 door beside it is free
        expect(line(out, 'level_62->level_61__r0c7<@7,5=')).toBe(JSON.stringify([['Ghost Spear'], [F0]]));
        expect(line(out, 'level_62->level_64<@7,5=')).toBe(FREE);
    }, 180_000);

    it('L63\'s in-room poles are produced and carried: each event is a thrust from its stances, priced Ghost Spear', () => {
        const rules = compile(LV);
        expect(pole(rules, 'level_63__r0c1', 'pole_48_272')).toMatchObject({ at: '2,17', event: F6 });
        expect(pole(rules, 'level_63__r0c1', 'pole_112_272')).toMatchObject({ at: '8,17', event: F7 });
        expect(pole(rules, 'level_63__r0c1', 'pole_64_88')).toMatchObject({ at: '4,6', event: F1, side: 'level_63__r0c1' });
        const out = certify(LV);
        expect(line(out, `level_63__r10c2@${F6}=`)).toBe(SPEAR);
        expect(line(out, `level_63__r6c9@${F7}<level_63__r0c1=`)).toBe(SPEAR);
        const names = Object.values(rules.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => l.name));
        expect(names.filter((n) => /lightpole/.test(n)).sort()).toEqual([F0, F1, F6, F7, `${F0} (from level_62)`, `${F1} (from level_63__r0c1)`].sort());
    }, 180_000);

    it('a mutant without the pole (its DarkTrap gone) is caught: the world walks L62 → L64 empty-handed', () => {
        const rules = structuredClone(compile(LV));
        const p = rules.preset_sidecars['1'].level_62.playable_payload;
        p.obstacles = p.obstacles.filter((o) => o.id !== 'pole_120_200');
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, regions: ['level_62'] });
        expect(out.problems).toContain('level_62 → level_64 holding []: derived true, atlas false');
    }, 180_000);

    it('a mutant L64 → L62 rule (free) is caught: the pocket landing is then an arrival holding nothing, and the trap seals it', () => {
        const rules = structuredClone(compile(LV));
        rules.regions['1'].level_64.exits.find((e) => e.connected_region === 'level_62').access_rule = { rule: 'True_' };
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, regions: ['level_62', 'level_64'] });
        expect(out.problems).toContain('level_62 → level_61__r0c7 (landing 7,5) holding []: derived false, atlas true');
    }, 180_000);
});

describe('L91 — the waterfall teleporter row, priced Swim×2 on both sides', () => {
    // ⛓ This three-level cut has no start of its own and no level that leads into r1c10's landings, so its one arrival is the region's
    // first tile, (13,0): the teleporter itself. From there the world crosses free while the rules (rightly) charge Swim×2, so the row
    // reads "derived true, atlas false" here and only here; the whole preset, where r1c10 is entered from below, certifies clean.
    it('L89 + L91 + L92: the world climbs the fall on Swim×2, as the rules now charge; the cut\'s door-tile arrival is the one row', () => {
        const LV = ['level_89', 'level_91', 'level_92'];
        const out = certify(LV);
        // ⛓ rules-l88-drill: and L91's own open rows at its drill, pinned by name in the fixture.
        expect([...out.problems].sort()).toEqual(['level_89__r1c10 → level_91__r4c1 holding [Progressive Swim]: derived true, atlas false', ...openRows(['level_91'])].sort());
        expect(line(out, 'level_89__r1c10->level_91__r4c1<@13,1=')).toBe(JSON.stringify([['Progressive Swim', 'Progressive Swim']]));
        const p = compile(LV).preset_sidecars['1'].level_89__r1c10.playable_payload;
        expect(p.exits.find((e) => e.targetRegion === 'level_91__r4c1')).toMatchObject({ x: 13, y: 0 });
        const fall = p.obstacleLib[p.entry_gates.find((g) => g.x === 13 && g.y === 0 && g.dir === 'N').gate].clear_rule;
        expect(fall).toEqual({ rule: 'Has', args: { item_name: 'Progressive Swim', count: 2 } });
    }, 180_000);
});

/**
 * ⛓ SPHERE 10.2 (session tile-primitives-sphere-order-11, ⚖ 2026-10-30 "All 12", "Producer's side, all poles"): L82 L96–L106.
 *   - L101: the rules light its pole through a wall, a Spear thrust from (7,4) in r4c2 — a stance on neither side of its DarkTrap
 *     (10,5) — and PLACE its event there (`playthroughInRoomPoleEvents`). The pole entry carried no side, so its event was owned
 *     by the DarkTrap's cell (r4c9): r4c2's location went unpriced and r4c9 priced one AP does not have. Every in-room pole entry
 *     now carries the producer's place as `side` (L63's and L65's name the region their cell already gave them).
 */
describe('L100–L102 — L101\'s pole event is priced where the rules place it', () => {
    const LV = ['level_100', 'level_101', 'level_102'];
    const F0 = 'L101 flag 0: lightpole@144,64 cleared';

    it('L100–L102 certify clean; the event is r4c2\'s, a thrust from its stance (Ghost Spear)', () => {
        const rules = compile(LV);
        const e = rules.preset_sidecars['1'].level_101__r0c6.playable_payload.obstacleLib.pole_144_64; // the shared world's holder
        expect(e).toMatchObject({ kind: 'pole', at: '10,5', event: F0, side: 'level_101__r4c2' });
        const out = certify(LV);
        expect(out.problems).toEqual(openRows(LV));
        expect(line(out, `level_101__r4c2@${F0}=`)).toBe(JSON.stringify([['Ghost Spear']]));
        expect(out.lines.some((l) => l.startsWith(`level_101__r4c9@${F0}`))).toBe(false);
    }, 180_000);

    it('a mutant pole entry with no side is caught: the event goes back to the DarkTrap\'s sub-region', () => {
        const rules = structuredClone(compile(LV));
        for (const sc of Object.values(rules.preset_sidecars['1'])) delete sc.playable_payload?.obstacleLib?.pole_144_64?.side;
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, regions: ['level_101__r4c2', 'level_101__r4c9'] });
        expect(out.problems).toContain(`level_101__r4c2: location ${F0} is not priced`);
    }, 180_000);
});

/**
 * ⛓ SPHERE 11.6 (session tile-primitives-sphere-order-12, ⚖ 2026-10-31 "All 7"): L107–L109 L111–L114, no new feature.
 *   - L107 plays as the rules have it (⚖ "As the rules have it"): its fire block (4,2) and pulser (5,2) sit in walled cells, lit by
 *     an in-level LATCHING ButtonRoom (18,11), and the shove only tames the Crusher (2,0), a hazard neither model carries. So no
 *     piece is laid and both crossings are free.
 *   - L3 r0c4 → L111 is STRICTER in the world: the teleporter (0,4) is reached only through the water at (1,4), so it needs Swim (a game
 *     probe agrees: dry 0/3, wet 3/3). ⚖ the user: "Going from L3 to L111 requires swim, and the rules should model that". It was
 *     pinned OPEN by name here until ⛓ RULES rules-certifier-tail (⚖ 2026-11-02 "Yes, land it"): a door now costs what EVERY way
 *     onto its tile pays (`chargeNecessaryApproaches`), so the rules charge the Swim too and the row closes. The mutant below is now the
 *     control: drop that Swim and the row reopens. ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): the exit stands on two floor tiles of
 *     its own now (level_3__r4c0), free to and from L111; the ghost rock and the water are the way INTO them, so the row and its
 *     mutant are r0c4 → r4c0's.
 */
describe('L107–L114 — sphere 11.6 certifies, the water before L3\'s west exit charged its Swim', () => {
    const LV = ['level_3', 'level_101', 'level_102', 'level_107', 'level_108', 'level_109', 'level_111', 'level_112', 'level_113', 'level_114'];
    const INTO_POCKET = 'level_3__r0c4 → level_3__r4c0 holding [Ghost Spear,Ghost Sword Fusion,Progressive Sword]: derived false, atlas true';

    it('the cut certifies with no problem; the world prices the way to the exit And(rock, Swim), as the rules do, and the exit itself free', () => {
        const out = certify(LV);
        expect(out.problems).toEqual(openRows(LV));
        expect(out.accepted).toEqual([]);
        const cost = JSON.stringify([['Ghost Spear', 'Ghost Sword Fusion', 'Progressive Swim', 'Progressive Sword']]);
        expect(line(out, 'level_3__r0c4>level_3__r4c0=')).toBe(cost);
        expect(line(out, 'level_3__r4c0>level_3__r0c4=')).toBe(cost);
        expect(line(out, 'level_3__r4c0->level_111=')).toBe(FREE);
        expect(line(out, 'level_111->level_3__r4c0<@18,11=')).toBe(FREE);
    }, 300_000);

    it('L107 lays no piece and both its crossings are free', () => {
        const rules = compile(LV);
        const p = rules.preset_sidecars['1'].level_107.playable_payload;
        for (const k of ['blocks', 'block_lib', 'pulsers', 'buttons', 'buttonLib']) expect(p[k], k).toBeUndefined();
        expect(p.obstacles).toEqual([]);
        expect(rules.regions['1'].level_107.exits.map((e) => e.access_rule)).toEqual([{ rule: 'True_' }, { rule: 'True_' }]);
    }, 180_000);

    it('the rules charge the Swim on the way to the exit; a mutant that drops it reopens the row (the world stays right)', () => {
        const rules = structuredClone(compile(LV));
        const exit = rules.regions['1'].level_3__r0c4.exits.find((e) => e.connected_region === 'level_3__r4c0');
        const isSwim = (c) => c.args.item_name === 'Progressive Swim';
        expect(exit.access_rule.children.filter(isSwim)).toHaveLength(1);
        exit.access_rule.children = exit.access_rule.children.filter((c) => !isSwim(c));
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, regions: ['level_3__r0c4'] });
        expect(out.problems).toEqual([INTO_POCKET]);
    }, 180_000);
});

/**
 * ⛓ SPHERES 12.2 + 12.3 (session tile-primitives-sphere-order-13, ⚖ 2026-11-01 "L115 + L110"): L115 and L110, the last levels the
 * seed-1 sphere log reaches. L110 needs nothing new: it is wired from L101 r0c6 and its fall leads to L0 (`rules-l110-fall`; L2 before). L115 brings L113's FinalDoor
 * lower row (7..8, 1), its landing, into L113's world. That row's transcribed gate was the Seals alone, while the door row's was
 * the Seals and the Watcher's talk, so the event was priced at Seal×16. The projection now gives one entity's body cells one gate
 * (⚖ "Switch to (B) unified gate"), and the cut certifies.
 */
describe('L110 + L115 — spheres 12.2 and 12.3 certify, the FinalDoor body one gate', () => {
    const LV = ['level_2', 'level_101', 'level_102', 'level_110', 'level_112', 'level_113', 'level_114', 'level_115'];
    const E = 'L113 flag 0: finaldoor@112,0 cleared';

    it('the cut certifies with no problem; the finaldoor event costs the Watcher\'s talk', () => {
        const out = certify(LV);
        expect(out.problems).toEqual(openRows(LV));
        expect(out.accepted).toEqual([]);
        const seals = Array(16).fill('Seal');
        // ⛓ tile-door-sink: the landing (1,1) is L113's entrance now (its door is sunk): that line has no `<@1,1` tag
        for (const tag of ['', '<@7,1', '<@8,1']) {
            expect(line(out, `level_113@${E}${tag}=`)).toBe(JSON.stringify([['L114 flag 0: watcher@72,72 cleared', ...seals]]));
        }
    }, 300_000);

    it('L110 is wired both ways the atlas has it: from L101 r0c6, and down to L0', () => {
        const rules = compile([...LV, 'level_0']);
        expect(rules.regions['1'].level_110.exits.map((e) => e.connected_region)).toEqual(['level_0__r7c6']);
        expect(rules.regions['1'].level_101__r0c6.exits.map((e) => e.connected_region)).toContain('level_110');
    }, 180_000);

    it('a mutant lower row gated on the Seals alone reopens the row: the event priced without the talk', () => {
        const rules = structuredClone(compile(LV));
        const p = rules.preset_sidecars['1'].level_113.playable_payload;
        const lower = p.obstacles.find((o) => o.x === 7 && o.y === 1).id;
        const weak = { ...p.obstacleLib[lower], id: 'weak' };
        weak.clear_rule = { rule: 'Or', children: [{ rule: 'Has', args: { item_name: 'Seal', count: 16 } }, { rule: 'Has', args: { item_name: E } }] };
        p.obstacleLib.weak = weak;
        for (const o of p.obstacles) if (o.y === 1 && (o.x === 7 || o.x === 8)) o.id = 'weak';
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, regions: ['level_113'] });
        expect(out.problems.some((pr) => pr.startsWith(`level_113 @ ${E}`) && pr.includes('derived true, atlas false'))).toBe(true);
    }, 180_000);
});
