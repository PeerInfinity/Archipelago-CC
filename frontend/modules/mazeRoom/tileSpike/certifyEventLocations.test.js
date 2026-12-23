/**
 * EVENTS AS LOCATIONS (session tile-primitives-events-as-locations): the playthrough's OBSTACLE, LOCK, BUTTON and TALK
 * events reach the maze preset's AP layer, sourced from the rules producer (`playthroughEventLayer`), and the maze
 * WORLD models the ones it can — one minimal compile per kind. The maze maker used to omit them, so a maze world's AP
 * layer was looser than the game wherever a crossing or a location depends on an event (whole game: 24 event
 * locations, 18 gated exits, 10 latched-lock returns).
 * ⚖ user 2026-10-23: "All AP; world rocks+locks", "Carry + name", "Extract one producer fn".
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPlaythroughMaze, eventLayerFor, neededEvents } from '../../../../scripts/procgen/make-seedling-playthrough-maze.mjs';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { OPEN_WALK_INS } from './deriveLevelWorldLogic.fixture.js';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const ATLAS = readJson('../../flashPanel/atlases/seedling-playthrough.json');
const PLAYTHROUGH = readJson('../../../presets/seedling_playthrough/AP_1/AP_1_rules.json').regions['1'];

const exitRule = (regions, from, to) => regions[from].exits.find((e) => e.connected_region === to)?.access_rule;
const location = (regions, region, name) => regions[region].locations.find((l) => l.name === name);
const withExitRule = (rules, from, to, rule) => {
    const copy = structuredClone(rules);
    copy.regions['1'][from].exits.find((e) => e.connected_region === to).access_rule = rule;
    return copy;
};
const withLocationRule = (rules, region, name, rule) => {
    const copy = structuredClone(rules);
    copy.regions['1'][region].locations.find((l) => l.name === name).access_rule = rule;
    return copy;
};
const certify = (rules, regions) => certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS, regions });
const TRUE = { rule: 'True_' };
const has = (item) => ({ rule: 'Has', args: { item_name: item } });

describe('rock events: L0 breakablerock@80,112, gating L1 → L0 r6c5 (the house-door pocket the rock stands in)', () => {
    const LEVELS = ['level_0', 'level_1'];
    const E = 'L0 flag 4: breakablerock@80,112 cleared';
    const RULES = JSON.parse(buildPlaythroughMaze({ levels: LEVELS }).text);
    const REGIONS = RULES.regions['1'];

    it('the AP layer carries the producer\'s event and gate, equal to seedling_playthrough (never hand-coded)', () => {
        expect(eventLayerFor(ATLAS, LEVELS).exitGates).toContainEqual(
            { region_id: 'level_1', exit_id: 'out_teleporter_64_112', rule: has(E) });
        expect(exitRule(REGIONS, 'level_1', 'level_0__r6c5')).toEqual(has(E));
        expect(exitRule(REGIONS, 'level_1', 'level_0__r6c5')).toEqual(exitRule(PLAYTHROUGH, 'level_1', 'level_0__r6c5'));
        const own = location(REGIONS, 'level_0__r7c6', E);
        expect(own.access_rule).toEqual(location(PLAYTHROUGH, 'level_0__r7c6', E).access_rule);
    });

    it('the world\'s rock carries the event: carried, it is open (struck on an earlier visit)', () => {
        const payload = RULES.preset_sidecars['1'].level_0__r2c13.playable_payload;
        const id = payload.obstacles.find((o) => o.x === 5 && o.y === 7).id;
        expect(payload.obstacleLib[id]).toMatchObject({ kind: 'rock', clear_set: [[E]], events: [{ name: E, side: 'level_0__r7c6' }] });
    });

    it('certifies: L1 lands on the rock only once it is broken, and the event is priced by the strike', () => {
        const out = certify(RULES, ['level_1', 'level_0__r6c5', 'level_0__r7c6']);
        expect(out.problems.filter((p) => p.startsWith('level_1') || p.includes('breakablerock'))).toEqual([]);
        expect(out.lines.some((l) => l.startsWith(`level_0__r7c6@${E}=`))).toBe(true);
    });

    it('a mutant event rule (True_) is caught', () => {
        expect(certify(withLocationRule(RULES, 'level_0__r7c6', E, TRUE), ['level_0__r7c6']).problems
            .some((p) => p.startsWith(`level_0__r7c6 @ ${E}`))).toBe(true);
    });
});

describe('gated-cell events: L24\'s burnable tree, gating L12 r40c4 → L24', () => {
    const LEVELS = ['level_12', 'level_24', 'level_23'];
    const E = 'L24 flag 0: burnabletree@32,128 cleared';
    const RULES = JSON.parse(buildPlaythroughMaze({ levels: LEVELS }).text);
    const REGIONS = RULES.regions['1'];
    const SAMPLE = ['level_24', 'level_12__r40c4'];

    it('the AP layer equals seedling_playthrough on the gate and the event', () => {
        expect(exitRule(REGIONS, 'level_12__r40c4', 'level_24')).toEqual(has(E));
        expect(exitRule(REGIONS, 'level_12__r40c4', 'level_24')).toEqual(exitRule(PLAYTHROUGH, 'level_12__r40c4', 'level_24'));
        expect(location(REGIONS, 'level_24', E).access_rule).toEqual(location(PLAYTHROUGH, 'level_24', E).access_rule);
    });

    it('the tree\'s cells open on the Fire or the event', () => {
        const payload = RULES.preset_sidecars['1'].level_24.playable_payload;
        const id = payload.obstacles.find((o) => o.x === 2 && o.y === 8).id;
        expect(payload.obstacleLib[id].clear_rule).toEqual({ rule: 'Or', children: [has('Fire'), has(E)] });
    });

    it('certifies with no problem: the event priced from beside the tree, the landing in it only once burnt', () => {
        expect(certify(RULES, SAMPLE).problems).toEqual([]);
    });

    it('mutants are caught: the gate dropped (the game lands IN the tree), and the event made free', () => {
        expect(certify(withExitRule(RULES, 'level_12__r40c4', 'level_24', TRUE), SAMPLE).problems
            .some((p) => p.startsWith('level_12__r40c4 → level_24'))).toBe(true);
        // ⛓ The free event is caught by L24's DEPARTURES (session tile-primitives-sphere-order-8): the location itself is no longer
        // asked at a landing holding its own event (`why: own event`), and holding the event is no longer an impossible state once its
        // rule is True_, so L24 → L12 r40c4 holding only the event walks out free where the atlas says no.
        expect(certify(withLocationRule(RULES, 'level_24', E, TRUE), SAMPLE).problems)
            .toContain(`level_24 → level_12__r40c4 (landing 6,5) holding [${E}]: derived true, atlas false`);
    });
});

// ⛓ ONE ENTITY, ONE GATE (session tile-primitives-sphere-order-13, ⚖ user 2026-11-01 "Switch to (B) unified gate"). L113's FinalDoor
// is one 2×2 entity (7..8, 0..1), solid until `hasAllSealParts() && talkedToWatcher` (`FinalDoor.as`), then gone as a whole. The
// transcription gates its door row on the Watcher's talk and its lower row on the Seals alone, so the event was priced from beside
// the lower row at Seal×16 (and that row was passable without the talk). Every body cell of an event's entity now carries the And of
// its cells' gates. It needs L115 in the compile: only then is the lower row (L115's landing) in L113's world.
describe('an event entity whose body cells carry different gates: L113\'s FinalDoor', () => {
    const LEVELS = ['level_112', 'level_113', 'level_114', 'level_115'];
    const E = 'L113 flag 0: finaldoor@112,0 cleared';
    const W = 'L114 flag 0: watcher@72,72 cleared';
    const RULES = JSON.parse(buildPlaythroughMaze({ levels: LEVELS }).text);
    const SEALS = { rule: 'Has', args: { item_name: 'Seal', count: 16 } };

    it('all four body cells carry one gate: (Seal×16 and the talk) or the event', () => {
        const payload = RULES.preset_sidecars['1'].level_113.playable_payload;
        const cells = [[7, 0], [8, 0], [7, 1], [8, 1]].map(([x, y]) => payload.obstacles.find((o) => o.x === x && o.y === y));
        expect(cells.every(Boolean)).toBe(true);
        const libs = cells.map((o) => payload.obstacleLib[o.id]);
        expect(new Set(cells.map((o) => o.id)).size).toBe(1);
        expect(libs[0].clear_rule).toEqual({ rule: 'Or', children: [{ rule: 'And', children: [SEALS, has(W)] }, has(E)] });
        expect(libs[0].events).toEqual([{ name: E, side: 'level_113' }]);
    });

    it('certifies: the event is priced at Seal×16 and the talk, from every landing', () => {
        const out = certify(RULES, ['level_113']);
        expect(out.problems).toEqual([]);
        const priced = out.lines.filter((l) => l.startsWith(`level_113@${E}<`));
        expect(priced.length).toBeGreaterThan(0);
        for (const l of priced) expect(JSON.parse(l.slice(l.indexOf('=') + 1))).toEqual([[W, ...Array(16).fill('Seal')]]);
    });
});

describe('latched-lock events: L19\'s Red Key boss lock', () => {
    const LEVELS = ['level_19'];
    const E = 'L19 flag 1: bosslock@48,32 cleared';
    const RULES = JSON.parse(buildPlaythroughMaze({ levels: LEVELS }).text);
    const REGIONS = RULES.regions['1'];
    const SAMPLE = ['level_19__r1c1', 'level_19__r3c3'];

    it('the far side\'s return costs the event (internalExitRules), equal to seedling_playthrough', () => {
        expect(exitRule(REGIONS, 'level_19__r1c1', 'level_19__r3c3')).toEqual(exitRule(PLAYTHROUGH, 'level_19__r1c1', 'level_19__r3c3'));
        expect(exitRule(REGIONS, 'level_19__r1c1', 'level_19__r3c3')).toEqual({ rule: 'And', children: [has(E), has('Red Key')] });
        expect(location(REGIONS, 'level_19__r3c3', E).access_rule).toEqual(location(PLAYTHROUGH, 'level_19__r3c3', E).access_rule);
    });

    it('the world\'s crossing tile carries that rule, not the atlas row\'s CanReachRegion (which the search cannot price)', () => {
        expect(JSON.stringify(RULES.preset_sidecars)).not.toContain('CanReachRegion');
    });

    it('certifies: the return needs the event, the event is priced from beside the lock', () => {
        // On main this sample THREW (r1c1's crossing tile carried CanReachRegion). The one older row (r3c3's way to
        // the Shieldspire arena not priced: two crossings shared one tile) went with session tile-primitives-water-exits:
        // L19's colliding crossings make it a level world, whose latched lock's closed side costs the event.
        expect(certify(RULES, SAMPLE).problems).toEqual([]);
    });

    it('a mutant return without the event is caught', () => {
        expect(certify(withExitRule(RULES, 'level_19__r1c1', 'level_19__r3c3', has('Red Key')), SAMPLE).problems
            .some((p) => p.startsWith('level_19__r1c1'))).toBe(true);
    });
});

describe('L38\'s press opens L39: carried (⚖ "Carry + name"), produced on its button, its far side named', () => {
    // ⛓ rules-ap-chest-solid: + L37, and L38 is two sub-regions — its chest opens only from below, so the button's half r0c9
    //   (L39's door) is entered from r8c9 (L37's door) through the opened chest; without L37, r8c9 has no arrival at all
    const LEVELS = ['level_37', 'level_38', 'level_39'];
    const E = 'L39 flag 8: wandlock@144,592 cleared';
    const RULES = JSON.parse(buildPlaythroughMaze({ levels: LEVELS }).text);
    const REGIONS = RULES.regions['1'];

    it('the AP layer carries the event and both gates, equal to seedling_playthrough', () => {
        expect(location(REGIONS, 'level_38__r0c9', E).access_rule).toEqual(location(PLAYTHROUGH, 'level_38__r0c9', E).access_rule);
        for (const [from, to] of [['level_38__r0c9', 'level_39__r25c9'], ['level_39__r25c9', 'level_38__r0c9']]) {
            expect(exitRule(REGIONS, from, to), `${from} -> ${to}`).toEqual(has(E));
            expect(exitRule(REGIONS, from, to)).toEqual(exitRule(PLAYTHROUGH, from, to));
        }
    });

    // ⛓ session tile-primitives-sphere-order-5 (⚖ "Location on the cell"): L38's world produces the press on its button.
    // ⛓ session tile-primitives-sphere-order-6 (⚖ "Lock cell opened by event" + "Lay the producer's door gates"): L39's world
    // opens the wand lock by it, and both of the pocket's doors cost it, so every crossing that needs it certifies.
    it('the press is priced free in L38; L39\'s world opens its target by it, and both crossings cost it', () => {
        const out = certify(RULES, ['level_38__r8c9', 'level_38__r0c9', 'level_39__r25c9']);
        // ⛓ rules-ap-chest-solid: r0c9 is entered from r8c9 (the walk up through the opened chest, free) and from L39's landing
        //   (9,1), from which its press is priced
        expect(out.lines).toContain('level_38__r8c9>level_38__r0c9=[[]]');
        // ⛓ tile-door-sink: that landing (9,1) is r0c9's entrance now (its door (9,0) is sunk): no `<@9,1` tag
        expect(out.lines).toContain(`level_38__r0c9@${E}=[[]]`);
        // ⛓ rules-checker-fixes F3: r8c9's chest priced from r0c9's walk-in came back LOOSER (the maze opened it from r0c9's side);
        //   ⛓ rules-near-side-fixes: the maze opens it from the line UNDER it now (`APChest.as:75`), so no L38 row is left open.
        expect(out.problems).toEqual(OPEN_WALK_INS.filter((row) => row.startsWith('level_38__')));
        expect(out.lines).toContain(`level_38__r0c9->level_39__r25c9=${JSON.stringify([[E]])}`);
        expect(out.lines).toContain(`level_39__r25c9->level_38__r0c9=${JSON.stringify([[E]])}`);
    });

    it('a press NO world opens by is named on the rows that need it (its target and doors stripped from the worlds)', () => {
        const copy = structuredClone(RULES);
        for (const sc of Object.values(copy.preset_sidecars['1'])) {
            const p = sc.playable_payload;
            if (!p) continue;
            const names = new Set(Object.values(p.obstacleLib ?? {}).filter((x) => JSON.stringify(x.clear_rule ?? null).includes(E)).map((x) => x.id));
            p.obstacles = p.obstacles.filter((o) => !names.has(o.id));
            for (const id of names) delete p.obstacleLib[id].opened_by;
        }
        const rows = certify(copy, ['level_38__r8c9', 'level_38__r0c9', 'level_39__r25c9']).problems;
        expect(rows.filter((p) => p.endsWith(
            `needs "${E}", a press the maze world produces, but no world opens its target (wandlock@144,592 in L39) by it`)).length, JSON.stringify(rows)).toBe(3);
        // ⛓ rules-checker-fixes F3: 2 -> 3 — r0c9's way into the pocket is named from r8c9's walk-in too.
        // ⛓ rules-ap-chest-solid: 2 -> 1 — the way INTO the pocket is priced from L39's landing now (r0c9 has no fresh arrival of
        //   its own), a row the certifier does not judge; the way back (L39's pocket -> r0c9) is still named.
        // ⛓ tile-door-sink: 1 -> 2 — that landing (9,1) IS r0c9's entrance now, priced from its fresh arrival, where a LOOSER
        //   mismatch is never excused (N4): the way into the pocket is named again, as before rules-ap-chest-solid.
    });
});

describe('eventLayerFor', () => {
    // ⛓ session tile-primitives-sphere-order-6: the whole-game compile THREW on the cross-room LIGHTPOLE doors (L62/L64, gated
    // Or(event, Ghost Spear)). A press target is laid only when the press REMOVES it (`persistenceEffect` 'opens'): a lit pole stays.
    it('over the whole atlas, only a target the press removes is laid, with its pocket doors — no lightpole target', () => {
        const rows = eventLayerFor(ATLAS, ATLAS.regions.map((r) => r.region_id)).world.filter((w) => w.mode === 'target' || w.mode === 'door');
        expect(rows.map((w) => `${w.mode} ${w.name} ${w.door?.exit_id ?? ''}`.trim())).toEqual([
            // ⛓ RULES l20-button-latch: L20's in-room press opens its lock (a Lock handed activate = true); no pocket doors —
            // its gates are the lock's two internal crossings, which the target's cell carries itself
            'target L20 flag 4: lock@32,80 cleared',
            'target L39 flag 8: wandlock@144,592 cleared',
            // ⛓ tile-lay-l40-latches: L40's three in-room presses open their wand locks (the maze lays each as a LATCH instead:
            // `seedlingAtlasAnalysis.layableLatches`, so the projection drops these target rows for them)
            'target L40 flag 1: wandlock@176,80 cleared',
            'target L40 flag 7: wandlock@208,128 cleared',
            'target L40 flag 12: wandlock@480,560 cleared',
            'door L39 flag 8: wandlock@144,592 cleared out_teleporter_144_0',
            'door L39 flag 8: wandlock@144,592 cleared out_teleporter_144_624',
            // ⛓ session tile-primitives-sphere-order-8 (⚖ 2026-10-29 "World doors + framing", "Talk location + portal door"): the
            // producer's in-room-pole gates (the L63/L65 pocket landings) and talk gates (L58's portal, L113's
            // FinalDoor on the L114 Watcher) are laid as doors too, each carrying the producer's rule (`gate`)
            'door L63 flag 6: lightpole@48,272 cleared out_teleporter_32_304',
            'door L63 flag 7: lightpole@112,272 cleared out_teleporter_128_304',
            'door L65 flag 0: lightpole@128,168 cleared out_teleporter_128_304',
            'door L63 flag 6: lightpole@48,272 cleared out_teleporter_32_0',
            'door L63 flag 7: lightpole@112,272 cleared out_teleporter_128_0',
            'door L65 flag 0: lightpole@128,168 cleared out_teleporter_128_0',
            // ⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21 "All three"): L101's stairs carry no gate any more (the producer's
            // `pocketSeal`: the pole does not stand between the stairs' arrival and their door), so they lay no door
            'door L58 flag 1: yeti@56,56 cleared out_teleporter_80_16',
            'door L114 flag 0: watcher@72,72 cleared out_teleporter_112_0',
            'door L114 flag 0: watcher@72,72 cleared out_teleporter_128_0',
        ]);
    });

    // ⛓ session tile-primitives-sphere-order-7 (⚖ 2026-10-28 "5.6 now, footprints next, then poles"): an event no maze world can
    // produce (an in-room LIGHTPOLE: lit by a Spear thrust from a stance that is not the faced cell) is carried only while a kept
    // rule needs it. L63's two in-room poles kill the darktraps over its L65 landings, so with L65 unlisted they gate nothing.
    const L63_POLES = ['L63 flag 6: lightpole@48,272 cleared', 'L63 flag 7: lightpole@112,272 cleared'];
    // ⛓ session tile-primitives-lightpoles (⚖ 2026-10-28 "Rope-shaped, stances"): the maze now PRODUCES an in-room pole's event — a
    // Spear thrust from one of its stances (mode 'pole') — so the filter keeps it even with L65 unlisted (it was dropped here before);
    // ⛓ rules-pole-credits (⚖ the maintainer 2026-12-22 "Fix it"): so is the event of a pole a button in another level also lights:
    // the thrust earns it in the pole's own room (its CREDIT), at the credit's rule; no pole is only lit from elsewhere ('lit').
    it('a produced event is carried whether or not a kept rule names it (L63\'s in-room poles without L65)', () => {
        const layer = eventLayerFor(ATLAS, ['level_61', 'level_62', 'level_63']);
        expect(layer.events.map((e) => e.name)).toEqual(expect.arrayContaining([...L63_POLES,
            'L63 flag 1: lightpole@64,88 cleared', 'L62 flag 0: lightpole@120,200 cleared']));
        const PRESSED = { 'L62 flag 0: lightpole@120,200 cleared': 'level_62', 'L63 flag 1: lightpole@64,88 cleared': 'level_63__r0c1' };
        const struck = layer.world.filter((w) => w.mode === 'pole');
        expect(struck.map((w) => w.name).sort()).toEqual([...L63_POLES, ...Object.keys(PRESSED)].sort());
        for (const [name, side] of Object.entries(PRESSED)) {
            expect(struck.find((w) => w.name === name)).toMatchObject({ side, rule: { rule: 'Has', args: { item_name: 'Ghost Spear' } } });
            // the button still reports it too, from its own cell
            expect(layer.world.filter((w) => w.name === name).map((w) => w.mode).sort()).toEqual(['pole', 'press']);
        }
        expect(layer.world.filter((w) => w.mode === 'lit')).toEqual([]);
    });

    it('... and is carried, named, once a kept rule needs it (L65 listed: its doors cost the poles)', () => {
        // ⛓ RULES l63-pole-crossings: L63's struck block crossing r6c9 -> r0c1 costs L61's press (`L63 flag 1`), so a level
        // list holding L63 without L61 is refused by name (the gate's event is not minted there); L61 is listed.
        expect(() => eventLayerFor(ATLAS, ['level_63', 'level_65']))
            .toThrow(/level_63 r6c9 -> r0c1 \(gate\) needs L63 flag 1: lightpole@64,88 cleared, whose region is not in the levels/);
        const layer = eventLayerFor(ATLAS, ['level_61', 'level_63', 'level_65']);
        expect(layer.events.map((e) => e.name)).toEqual(expect.arrayContaining(L63_POLES));
        expect(layer.exitGates.some((g) => JSON.stringify(g.rule).includes(L63_POLES[0]))).toBe(true);
    });

    // ⛓ designer review (sphere-order-7): a multi-item node naming an event must keep it carried, and a kind whose items the
    // filter cannot read is refused by name — never read as naming none.
    describe('neededEvents', () => {
        const ev = (name, access_rule = null) => ({ name, access_rule });
        const gate = (rule) => ({ region_id: 'r', exit_id: 'x', rule });
        const none = () => false;
        it('keeps an event named only inside a HasAll, a HasAny list, or a count map; drops the unnamed', () => {
            const layer = { events: [ev('A'), ev('B'), ev('C'), ev('D')], internalExitRules: [], exitGates: [
                gate({ rule: 'And', children: [{ rule: 'HasAll', args: { item_names: ['Blue Key', 'A'] } }] }),
                gate({ rule: 'HasAny', args: { items: ['B'] } }),
                gate({ rule: 'HasAllCounts', args: { item_counts: { C: 1 } } }),
            ] };
            expect(neededEvents(layer, none).map((e) => e.name)).toEqual(['A', 'B', 'C']);
        });
        it('to a fixpoint: an event needed only by a dropped event goes too; a produced one stays', () => {
            const layer = { events: [ev('A', { rule: 'Has', args: { item_name: 'B' } }), ev('B'), ev('P')], internalExitRules: [], exitGates: [] };
            expect(neededEvents(layer, (n) => n === 'P').map((e) => e.name)).toEqual(['P']);
        });
        it('keeps an event named under Not\'s condition, args.rules or a Compare side (designer review: not only `children`)', () => {
            const layer = { events: [ev('E'), ev('F'), ev('G'), ev('X')], internalExitRules: [], exitGates: [
                gate({ rule: 'Not', args: { condition: { rule: 'Has', args: { item_name: 'E' } } } }),
                gate({ rule: 'And', args: { rules: [{ rule: 'Has', args: { item_name: 'F' } }] } }),
                gate({ rule: 'Compare', args: { left: { rule: 'CountItem', args: { item_name: 'G' } }, op: '>=', right: 1 } }),
            ] };
            expect(neededEvents(layer, none).map((e) => e.name)).toEqual(['E', 'F', 'G']);
        });
        it('refuses an unknown kind nested under a rule-valued arg too', () => {
            const layer = { events: [ev('A')], internalExitRules: [], exitGates: [gate({ rule: 'Not', args: { condition: { rule: 'HasGroup', args: { item_name_group: 'K' } } } })] };
            expect(() => neededEvents(layer, none)).toThrow(/"HasGroup" node/);
        });
        it('refuses a kind whose items it cannot read (HasGroup)', () => {
            const layer = { events: [ev('A')], internalExitRules: [], exitGates: [gate({ rule: 'HasGroup', args: { item_name_group: 'Keys' } })] };
            expect(() => neededEvents(layer, none)).toThrow(/"HasGroup" node, whose items this layer cannot read/);
        });
    });

    it('refuses BY NAME a kept event that needs an event of a level not in the compile', () => {
        // L113's final door opens only after the Watcher's talk, in L114.
        expect(() => eventLayerFor(ATLAS, ['level_113', 'level_112'])).toThrow(/L113 flag 0: finaldoor.*needs L114 flag 0: watcher.*not in the levels/);
    });
});
