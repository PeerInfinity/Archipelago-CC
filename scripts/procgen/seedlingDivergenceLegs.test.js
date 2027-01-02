/**
 * The divergence sweep's LEG LIST (`seedling-divergence-legs.mjs`): an arrival whose door edge needs a `game_state`
 * event STAGES that event's flag (`stagedEvents`: the obstacle already broken — ⚖ a test-harness staging choice; a
 * player using that arrival broke it earlier in the run). Unstaged, the jump lands inside the obstacle (the model's
 * `arrivalInsideSolid`, by name — the MUTANT rows below). A gate that maps to no flag, or a goal that IS its gating
 * event, stays SKIPPED by name. A leg's identity across SHAs is its KEY (region, arrival door, goal), never its id.
 * A leg whose GOAL rule needs a `game_state` event stages it too (`goalEvents`): the cheapest branch the AP route holds.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { arrivalEventNeeds, eventGate, eventStaging, goalEventsHeld, goalEventStaging, legKey, linkArrivals, linkUnreachableWhy,
    otherEventsOf, pickLegs, requiredEvents, stagedFlagOf }
    from './seedling-divergence-legs.mjs';
import { stagingFromWasmArrival } from '../../frontend/modules/seedlingDemo/wasmArrival.js';
import { createRunForStaging } from '../../frontend/modules/seedlingDemo/tapeRunner.js';
import { arrivalInsideSolid } from '../../frontend/modules/seedlingDemo/arrivalSolid.js';
import { indexLevels, levelSourceFromAtlas } from '../../frontend/modules/seedlingDemo/atlasSource.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const has = (item) => ({ rule: 'Has', args: { item_name: item } });
const E1 = { item: 'L9 flag 1: rock cleared', eventId: 'flag:L9:1' };
const E2 = { item: 'L9 flag 2: rock cleared', eventId: 'flag:L9:2' };
const byItem = new Map([[E1.item, E1], [E2.item, E2]]);
const ids = (list) => list.map((e) => e.eventId);

describe('requiredEvents — the game_state events a door edge cannot hold without', () => {
    it('Has / HasAll of an event; an ordinary item is not an event', () => {
        expect(ids(requiredEvents(has(E1.item), byItem))).toEqual(['flag:L9:1']);
        expect(ids(requiredEvents({ rule: 'HasAll', args: { item_names: ['Sword', E2.item] } }, byItem))).toEqual(['flag:L9:2']);
        expect(requiredEvents(has('Sword'), byItem)).toEqual([]);
        expect(requiredEvents(null, byItem)).toEqual([]);
        expect(requiredEvents({ rule: 'True_' }, byItem)).toEqual([]);
    });
    it('And = the union; Or = none when one branch needs none, else every branch\'s (fail-closed)', () => {
        expect(ids(requiredEvents({ rule: 'And', children: [has('Sword'), has(E1.item), has(E2.item)] }, byItem)))
            .toEqual(['flag:L9:1', 'flag:L9:2']);
        expect(requiredEvents({ rule: 'Or', children: [has(E1.item), has('Wand')] }, byItem)).toEqual([]);
        expect(ids(requiredEvents({ rule: 'Or', children: [has(E1.item), { rule: 'And', children: [has('Red'), has(E2.item)] }] }, byItem)))
            .toEqual(['flag:L9:1', 'flag:L9:2']);
    });
    it('⚖ D3: another kind needs none only when it names no event item; one that does is refused by name', () => {
        expect(requiredEvents({ rule: 'HasAny', args: { item_names: ['Sword', 'Wand'] } }, byItem)).toEqual([]);
        const gated = { rule: 'Not', child: { rule: 'HasAny', args: { item_names: ['Sword', E1.item] } } };
        expect(() => requiredEvents(gated, byItem)).toThrow('rule kind "Not" names event item(s) ["L9 flag 1: rock cleared"]');
        expect(() => goalEventsHeld(gated, byItem, () => true)).toThrow(/goalEventsHeld: rule kind "Not"/);
        expect(goalEventsHeld({ rule: 'True_' }, byItem, () => true)).toEqual([]);
    });
});

describe('arrivalEventNeeds — an arrival needs an event only when EVERY door into its spawn does', () => {
    it('one ungated door → none; all gated → the union; no door → none', () => {
        expect(arrivalEventNeeds([[E1], []])).toEqual([]);
        expect(arrivalEventNeeds([[], [E1]])).toEqual([]);
        expect(ids(arrivalEventNeeds([[E1], [E2], [E1]]))).toEqual(['flag:L9:1', 'flag:L9:2']);
        expect(arrivalEventNeeds([])).toEqual([]);
    });
});

const GS = (level, tag, extra = {}) => ({ kind: 'game_state', item: `L${level} flag ${tag}: x cleared`, name: `L${level} flag ${tag}: x cleared`,
    eventId: `flag:L${level}:${tag}`, level, tag, ...extra });

describe('stagedFlagOf / eventStaging / eventGate — which gates STAGE, which stay skipped by name', () => {
    it('a game_state event with an integer {level, tag} and its own flag id stages that flag', () => {
        expect(stagedFlagOf(GS(0, 1))).toEqual({ eventId: 'flag:L0:1', level: 0, tag: 1 });
    });
    it('UNMAPPABLE: not game_state, no integer obstacle, or an id that is not the obstacle\'s flag', () => {
        expect(stagedFlagOf({ ...GS(0, 1), kind: 'victory' }).why).toMatch(/not a game_state event/);
        expect(stagedFlagOf({ ...GS(0, 1), level: null }).why).toMatch(/no integer obstacle/);
        expect(stagedFlagOf({ ...GS(0, 1), eventId: 'flag:L0:2' }).why).toMatch(/not its obstacle's flag:L0:1/);
    });
    it('a flag in ANOTHER level than the arrival stages too (persistence is game-global), marked otherLevel', () => {
        expect(eventStaging([GS(12, 7), GS(83, 0)], 12).staged).toEqual([
            { eventId: 'flag:L12:7', level: 12, tag: 7, otherLevel: false },
            { eventId: 'flag:L83:0', level: 83, tag: 0, otherLevel: true }]);
    });
    it('eventGate: ungated → {}; mappable → stagedEvents; ANY unmappable gate → skipped by name', () => {
        const arrive = (events) => ({ x: 32, y: 864, via: 'in_L83_32_64', events });
        const goal = { kind: 'exit', exit_id: 'out_teleporter_32_848' };
        expect(eventGate({ arrive: { x: 0, y: 0 }, level: 12, goal })).toEqual({});
        expect(eventGate({ arrive: arrive([GS(12, 7), GS(12, 12)]), level: 12, goal }).stagedEvents.map((e) => e.eventId))
            .toEqual(['flag:L12:7', 'flag:L12:12']);
        const g = eventGate({ arrive: arrive([GS(12, 7), { name: 'Victory', item: 'Victory', kind: 'victory' }]), level: 12, goal });
        expect(g.stagedEvents).toBeUndefined();
        expect(g.skip).toMatch(/^arrival-needs-unmappable-event: .*Victory: not a game_state event/);
    });
    it('eventGate: a location goal that IS a gating event is skipped by name (staged, nothing left to clear)', () => {
        const e = GS(71, 2);
        const g = eventGate({ arrive: { x: 288, y: 256, events: [e] }, level: 71, goal: { kind: 'location', name: e.name } });
        expect(g.skip).toMatch(/^goal-is-a-staged-event: /);
    });
    it('otherEventsOf: event locations whose event_kind is not game_state — a door needing one is a gate (unmappable)', () => {
        const rules = { regions: { 1: { r: { locations: [
            { name: 'Win', event_kind: 'victory', item: { name: 'Victory' } },
            { name: 'L0 flag 1', event_kind: 'game_state', event_id: 'flag:L0:1', obstacle: { level: 0, tag: 1 }, item: { name: 'L0 flag 1' } },
            { name: 'Chest', item: { name: 'Seal' } }] } } } };
        const other = otherEventsOf(rules, '1');
        expect(other.map((e) => [e.item, e.kind])).toEqual([['Victory', 'victory']]);
        const byItemAll = new Map(other.map((e) => [e.item, e]));
        expect(requiredEvents(has('Victory'), byItemAll).map((e) => e.kind)).toEqual(['victory']);
    });
});

describe('goalEventsHeld / goalEventStaging — the GOAL rule\'s events, by the cheapest branch the AP inventory holds', () => {
    const SPEAR = has('Ghost Spear');
    const holding = (...items) => (r) => (r.rule === 'Has' ? items.includes(r.args.item_name)
        : r.rule === 'HasAll' ? r.args.item_names.every((n) => items.includes(n)) : r.rule === 'True_');
    const darktrap = { rule: 'Or', children: [has(E1.item), SPEAR] };
    it('Or: the held branch — the event when only it is held, NONE when the Ghost Spear is', () => {
        expect(ids(goalEventsHeld(darktrap, byItem, holding(E1.item)))).toEqual(['flag:L9:1']);
        expect(goalEventsHeld(darktrap, byItem, holding('Ghost Spear'))).toEqual([]);
    });
    it('⛓ Or: BOTH held → the branch with the FEWEST events, wherever it sits (the wrong-branch mutant)', () => {
        expect(goalEventsHeld(darktrap, byItem, holding(E1.item, 'Ghost Spear'))).toEqual([]);
        const two = { rule: 'Or', children: [{ rule: 'And', children: [has(E1.item), has(E2.item)] }, has(E2.item)] };
        expect(ids(goalEventsHeld(two, byItem, holding(E1.item, E2.item)))).toEqual(['flag:L9:2']);
        const tie = { rule: 'Or', children: [has(E2.item), has(E1.item)] };
        expect(ids(goalEventsHeld(tie, byItem, holding(E1.item, E2.item)))).toEqual(['flag:L9:2']); // a tie: rule order
    });
    it('And = every child\'s; an unheld child (or no held Or branch) → null; ordinary items stage nothing', () => {
        const door = { rule: 'And', children: [{ rule: 'Has', args: { item_name: 'Seal', count: 16 } }, has(E1.item), has('Swim')] };
        expect(ids(goalEventsHeld(door, byItem, holding('Seal', E1.item, 'Swim')))).toEqual(['flag:L9:1']);
        expect(goalEventsHeld(door, byItem, holding('Seal', 'Swim'))).toBeNull();
        expect(goalEventsHeld(darktrap, byItem, holding())).toBeNull();
        expect(goalEventsHeld({ rule: 'True_' }, byItem, holding())).toEqual([]);
        expect(goalEventsHeld(null, byItem, holding())).toEqual([]);
    });
    it('goalEventStaging / eventGate: goal events stage AFTER the arrival\'s (deduplicated), named in goalEvents; none = {}', () => {
        const arrive = { x: 64, y: 128, events: [GS(113, 0)] };
        expect(goalEventStaging([], arrive, 113)).toEqual({});
        expect(goalEventStaging([GS(113, 0)], arrive, 113)).toEqual({});
        const goal = { kind: 'exit', exit_id: 'out_teleporter_112_0' };
        expect(eventGate({ arrive: { x: 0, y: 0 }, level: 113, goal, goalEvents: [GS(114, 0)] })).toEqual({
            stagedEvents: [{ eventId: 'flag:L114:0', level: 114, tag: 0, otherLevel: true }], goalEvents: ['flag:L114:0'] });
        expect(eventGate({ arrive, level: 113, goal, goalEvents: [GS(113, 0), GS(114, 0)] })).toEqual({
            stagedEvents: [{ eventId: 'flag:L113:0', level: 113, tag: 0, otherLevel: false },
                { eventId: 'flag:L114:0', level: 114, tag: 0, otherLevel: true }], goalEvents: ['flag:L114:0'] });
        expect(eventGate({ arrive: { x: 0, y: 0 }, level: 113, goal })).toEqual({});
        expect(eventGate({ arrive: { x: 0, y: 0 }, level: 113, goal, goalEvents: [{ name: 'Victory', item: 'Victory', kind: 'victory' }] }).skip)
            .toMatch(/^goal-needs-unmappable-event: .*Victory: not a game_state event/);
    });
});

describe('legKey / pickLegs', () => {
    const exitLeg = { id: 7, region: 'level_71__r0c6', arrive: { via: 'in_L76_0_80' }, goal: { kind: 'exit', exit_id: 'out_teleporter_96_0' } };
    const locLeg = { id: 8, region: 'level_71__r0c6', arrive: { via: 'start' }, goal: { kind: 'location', name: 'L71 flag 2: shieldlock@288,256 cleared' } };
    const legs = [exitLeg, locLeg].map((l) => ({ ...l, key: legKey(l) }));
    it('the key is (region, arrival door, goal) — no list position in it', () => {
        expect(legs[0].key).toBe('level_71__r0c6 <- in_L76_0_80 -> exit:out_teleporter_96_0');
        expect(legKey({ ...exitLeg, id: 99 })).toBe(legs[0].key);
        expect(legs[1].key).toBe('level_71__r0c6 <- start -> location:L71 flag 2: shieldlock@288,256 cleared');
    });
    it('selects by id or by key (a key may hold a comma); an unknown key THROWS by name', () => {
        expect(pickLegs(legs, {})).toBe(legs);
        expect(pickLegs(legs, { ids: [8] }).map((l) => l.id)).toEqual([8]);
        expect(pickLegs(legs, { keys: [legs[1].key] }).map((l) => l.id)).toEqual([8]);
        expect(() => pickLegs(legs, { keys: ['nowhere <- x -> exit:y'] })).toThrow(/no leg has the key/);
    });
});

describe('the committed playthrough\'s leg list', () => {
    let dir;
    let all;
    // ⛓ §5.126: the rows below read the DOOR legs (the door-less sub-regions' link legs come after them, their own rows)
    let legs;
    beforeAll(() => {
        dir = mkdtempSync(join(tmpdir(), 'div-legs-'));
        execFileSync(process.execPath, [join(REPO, 'scripts/procgen/seedling-divergence-legs.mjs'), `--out=${join(dir, 'legs.jsonl')}`,
            '--presets=seedling_playthrough'], { cwd: REPO, stdio: 'pipe' });
        all = readFileSync(join(dir, 'legs.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
        legs = all.filter((l) => l.arrive.entry !== 'link');
    }, 60000);
    afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

    it('every leg has a distinct key; ids are the list positions', () => {
        expect(new Set(all.map((l) => l.key)).size).toBe(all.length);
        expect(all.every((l, i) => l.id === i)).toBe(true);
    });

    // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): L0's east rock stands one tile off this landing now (r11c19 -> r11c18),
    //   so the arrival stages nothing; until then it staged flag:L0:1.
    it('rank 1 (`level_0__r11c18 -> level_12__r0c19`, 51): its arrival beside L0\'s rock stages NOTHING — a plain leg', () => {
        const l = legs.find((x) => x.key === 'level_0__r11c18 <- in_L12_0_80 -> exit:out_teleporter_304_176');
        expect(l.skip).toBeUndefined();
        expect(l.stagedEvents).toBeUndefined();
        expect([l.arrive.x, l.arrive.y, l.targetRegion]).toEqual([288, 176, 'level_12__r0c19']);
    });

    it('L1 → L0\'s arrival into the west rock STAGES flag:L0:4 — a normal leg', () => {
        const l = legs.find((x) => x.key === 'level_0__r6c5 <- in_L1_64_112 -> exit:out_teleporter_80_96');
        expect(l.skip).toBeUndefined();
        expect(l.stagedEvents).toEqual([{ eventId: 'flag:L0:4', level: 0, tag: 4, otherLevel: false }]);
        expect([l.arrive.x, l.arrive.y, l.targetRegion]).toEqual([80, 112, 'level_1']);
    });

    it('rank 6 (`level_12__r42c28 -> level_83`, 12): L83 → L12\'s arrival stages BOTH its flags (the magical lock and the boss lock)', () => {
        const l = legs.find((x) => x.key === 'level_12__r42c28 <- in_L83_32_64 -> exit:out_teleporter_32_848');
        expect(l.skip).toBeUndefined();
        expect(l.stagedEvents.map((e) => [e.eventId, e.level, e.tag, e.otherLevel]))
            .toEqual([['flag:L12:7', 12, 7, false], ['flag:L12:12', 12, 12, false]]);
        expect(l.targetRegion).toBe('level_83');
    });

    it('L71\'s arrival through in_L76_0_80 (edge Has(flag:L71:2)) stages the flag; its own event goal stays SKIPPED by name', () => {
        const l71 = legs.filter((l) => l.region === 'level_71__r0c6' && l.arrive.via === 'in_L76_0_80');
        // ⛓ rules-axe-arc-build: 5 -> 4 (staged 4 -> 3): its leg to the L72 door (out_teleporter_304_96) goes — the door now
        //   stands in level_71__r6c16, the axe-arc pocket, entered by a crossing.
        expect(l71.length).toBe(4);
        for (const l of l71) expect(l.arrive.events).toEqual([expect.objectContaining({ eventId: 'flag:L71:2', level: 71, tag: 2 })]);
        expect(l71.filter((l) => l.stagedEvents).length).toBe(3);
        expect(l71.filter((l) => l.skip).map((l) => l.goal.name)).toEqual(['L71 flag 2: shieldlock@288,256 cleared']);
        expect(l71.find((l) => l.skip).skip).toMatch(/^goal-is-a-staged-event: /);
    });

    it('every event-gated leg stages OR is skipped by name; non-gated legs carry neither (unchanged)', () => {
        const gated = legs.filter((l) => l.arrive.events);
        // ⛓ RULES l38-button-event added 5 (flag:L39:8: 4 staged, 1 skipped — the event's own goal);
        //   RULES watcher-event 4 (flag:L114:0, staged `otherLevel` on L115's four return legs through the FinalDoor)
        //   R4b boss-locations 1 (the Owl's location reached back through L113, gated by flag:L112:1, staged)
        //   RULES rope-events 1 (flag:L16:0: L17's stairs land in L16's armed lane, staged)
        // ⛓ tile-primitives-pixelmask-l86: 50 -> 43 — the L1 arrival (gated by flag:L0:4) binds to the house-door pocket
        //   level_0__r6c5, so its 8 hub legs go (7 staged, 1 skipped) and the pocket's one leg to the door arrives (staged).
        // ⛓ RULES l63-darktrap: 43 -> 50 — L65's landings in L63 (r6c9 <- in_L65_128_0, r10c2 <- in_L65_32_0) and L101's
        //   in L102 (r5c9 <- in_L101_144_96) cost their pole's event: 5 staged, and 2 skipped (the L63 poles' own location
        //   legs from those landings).
        // ⛓ RULES l63-pole-crossings: 50 -> 45 — L63's two L65 landings open on Or(the pole's event, hasGhostSword) now (the
        //   swing lights the pole from the landing), so their legs are no longer gated on the event alone.
        // ⛓ rules-l112-owl-rocklock: 45 -> 42 — L112 splits at its rock, so the L113 arrival lands in r0c7 and its legs to
        //   the L111 door, the Owl and the rock's own flag are crossings of the rock now, not legs (2 staged, 1 skipped).
        // ⛓ rules-l16-l17-trap-transition: 42 -> 44 — L16's stairs down stand beside the landing in the armed lane, so
        //   their departure costs the cut (⚖ user 2026-11-10: closed in either direction) and L17's arrival through
        //   in_L16_112_64 is gated by flag:L16:0: its two legs (the stairs back up, the chest) stage it.
        // ⛓ rules-ap-chest-solid: 44 -> 42 — L38 splits at its one-sided chest, so of the L39 arrival's four legs (gated by
        //   flag:L39:8) only r0c9's two stay door legs (its L39 door, staged; the press, skipped): the chest and L37's door
        //   are behind the chest now (a crossing).
        // ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): 42 -> 41 (staged
        //   35 -> 34) — L71's in_L76_0_80 leg to the L72 door goes (above).
        // ⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three"): 41 -> 39 (staged 34 -> 32) — L101's stairs are
        //   free both ways, so L102's arrival through in_L101_144_96 is no longer gated by flag:L101:0: its two legs go.
        // ⛓ rules-er-arrival-charges (⚖ the maintainer 2026-12-21, L16 "Free both ways"): 39 -> 36 (staged 32 -> 29) — the L16 ↔ L17
        //   stairs are free both ways, so neither L16 r3c7's arrival (one leg) nor L17's through in_L16_112_64 (two) is gated by flag:L16:0.
        // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): 36 -> 35 (staged 29 -> 28) — L12's landing in L0 is free, so r11c18's
        //   one leg (back to L12) is no longer gated by flag:L0:1.
        expect(gated.length).toBe(35);
        expect(gated.every((l) => (l.stagedEvents?.length > 0) !== Boolean(l.skip))).toBe(true);
        expect(gated.filter((l) => l.stagedEvents).length).toBe(28); // er-arrival-charges: 32 -> 29; l63-pole-crossings: 40 -> 37 (+ 2 skips gone); l112-owl-rocklock: 37 -> 35; l16-l17-trap-transition: 35 -> 37; ap-chest-solid: 37 -> 35; remerge-axe: 35 -> 34; near-side-fixes: 34 -> 32
        expect(gated.filter((l) => l.skip).every((l) => /^goal-is-a-staged-event: /.test(l.skip))).toBe(true);
        const plain = legs.filter((l) => !l.arrive.events && !l.goalEvents);
        expect(plain.every((l) => !('stagedEvents' in l) && !('skip' in l))).toBe(true);
        expect(legs.filter((l) => l.arrive.via === 'start').every((l) => !l.arrive.events)).toBe(true);
    });

    it('⛓ GOAL EVENTS: exactly these legs stage their goal rule\'s events (the Watcher, the darktraps, …); every other leg as before', () => {
        const goal = legs.filter((l) => l.goalEvents);
        const by = {};
        for (const l of goal) (by[l.goalEvents.join('+')] ??= []).push(l.id);
        // ⛓ R4b (rules-boss-locations): the SAME legs by key, every id from 352 on shifted by the 12 new boss/L69 legs
        //   ([[feedback_divergence_leg_ids_shift]]); no leg gained or lost a goal event.
        // ⛓ RULES rope-events: the SAME legs by key again, every id from 201 on shifted by -13 — L16's r1c1 legs
        //   (17) go, its split adds r3c7's one leg from the L17 arrival and the three rope-event location legs (4). And
        //   L17's eight legs to its stairs up (they land in L16's armed lane) stage the cut, flag:L16:0.
        // ⛓ rules-l55-waterfall: the SAME legs by key, every id from 471 on shifted by -10 — all-water L52 splits into
        //   its three pools, so its 16 one-region legs become 6 within-pool legs (465-470).
        // ⛓ tile-primitives-pixelmask-l86: the SAME legs by key, every id from 38 on shifted by -12 — L0's 13 hub legs that
        //   touched the L1 arrival or the house door go (both bind to the new pocket level_0__r6c5) and its one leg arrives.
        // ⛓ RULES l63-darktrap: the SAME legs by key, every id from 559 on shifted by +3 (L63's three pole location legs),
        //   from 613 by +4 (L65's) and from 785 by +6 (L101's two); and the doors the pole events gate stage them: L65's
        //   two teleporters into L63 (flag:L63:6 ×2, flag:L63:7) and L101's stairs up (flag:L101:0).
        // ⛓ rules-start-in-front: the SAME legs by key, every id from 37 on shifted by +7 — the start arrival is the game's
        //   boot position (80, 128) (`seedlingStartSpawn`), no longer merged into in_L94_304_160's (16, 128) landing, so
        //   level_0__r7c6 gains its seven `<- start` legs (37-43, no goal events).
        // ⛓ rules-l112-owl-rocklock: the SAME legs by key, every id from 792 on shifted by -4 — L112 splits at its rock
        //   (r0c7 the L113 landing, r2c2 the arena), so the L113 arrival's three legs into the arena and the L111 arrival's
        //   one leg to the L113 door go (each a crossing of the rock now).
        // ⛓ rules-sided-openers: the SAME legs by key, every id from 107 on shifted — the two new ShieldLock events are
        //   locations, so L12 r0c19's seven arrivals each gain a leg to `L12 flag 10` (+1 at 107, 118, 129, 140, 151, 162,
        //   173) and L20 r1c4's L19 arrival one to `L20 flag 0` (+1 at 229): +7 from 107…, +8 from 229 on.
        // ⛓ tile-lay-l40-latches: the SAME legs by key, every id from 374 on shifted by +2 and from 379 by +4 — L40 r0c53's
        //   two arrivals (in_L41_0_160, in_L42_240_336) each gain a leg to its two in-room presses (L40 flag 1, flag 7; legs
        //   372-373, 377-378). L40 flag 12's press stands in r48c54, which no AP exit lands in: no door leg.
        // ⛓ tile-l89-feather-swim: the SAME legs by key, every id from 710 on shifted by +1 — L89's Feather is bound to its
        //   cheapest way, level_89__r1c10, so r1c10's L91 arrival gains a door leg to it (leg 710).
        // ⛓ rules-l26-rocklock-pocket: the SAME legs by key, every id from 223 on shifted by +1 and from 287 by +3 — the three
        //   encounter-lock events are locations on their rooms' sides, so L18 r1c1's L16 arrival gains a leg to `L18 flag 0`
        //   (223) and L26 r2c4's two arrivals (in_L25_0_96, in_L27_32_0) one each to `L26 flag 0` (286, 289). L53's event
        //   stands in r9c10, which no AP exit lands in: link legs only. No leg gained or lost a goal event.
        // ⛓ rules-l60-l71-killlock: the SAME legs by key, every id from 514 on shifted by +1 — L60's kill-lock event is a
        //   location on its room's side, so L60 r5c0's L59 arrival gains a leg to `L60 flag 0` (514). No leg gained or lost a
        //   goal event (L60's pocket return stages nothing: the route holds the Ghost Spear, the Or's other arm).
        // ⛓ rules-l16-l17-trap-transition: the SAME legs by key and id; leg 220 (L17's stairs arrival back up its own
        //   stairs) leaves `flag:L16:0`'s goal list — its ARRIVAL stages the cut now, so the goal has nothing left to stage.
        // ⛓ tile-rules-automation-r-a5: the SAME legs by key (measured: 68 goal-event legs, the same keys and events as before),
        //   every id from 528 on shifted by -6 — L40's wand locks cost their presses, so L40 splits: of its 38 door keys that
        //   re-key, 32 stay door legs (the body r23c29 -> r26c13) and 6 become link legs (into r4c4, and the flag-8 legs). No leg
        //   gained or lost a goal event.
        // ⛓ rules-no-hit-directional: the SAME legs by key (66 goal-event legs, the same keys and events as before), every id
        //   from 260 on shifted by -8 and from 284 by -13 — L22 and L25 split at their directional no-hit gates, so L22's 16
        //   one-region door legs are 8 within-side legs (244-251) and L25's 12 are 7 (264-270); the cross-side pairs are internal crossings. No
        //   leg gained or lost a goal event.
        // ⛓ rules-l99-sided-killlock: the SAME legs by key (66 goal-event legs, the same keys and events as before), every id
        //   from 743 on shifted by +1 — L99's kill-lock event is a location on the lower floor (level_99__r2c7), so r2c7's
        //   L98 arrival gains a leg to `L99 flag 0` (743). No leg gained or lost a goal event.
        // ⛓ rules-lavatrap-neck: the SAME legs by key (no leg gained or lost a goal event), every id from 627 on shifted by
        //   -2 — rule T splits L77 at its lava trap's sealing disc, so of its four door legs two re-key (r2c0 <- the L76
        //   arrival, r15c6 <- the L78 arrival, each to its own door) and two go (each now a crossing of the trap neck).
        // ⛓ rules-k-pursuit-resume: the SAME legs by key (67 goal-event legs, the same keys and events), every id from 609 on
        //   shifted by -2 and from 621 by -7 — rule K (a lavarunner that outruns the player gates its leash cut) splits L72, L74
        //   and L75 into walk-in members and re-keys L73 r3c7 -> r8c2 and L99 r2c7 -> r7c5: 17 one-region door legs go, 10 re-keyed
        //   ones come (fixtures/divergence-door-leg-keys.json, re-recorded by its `rerecord` recipe).
        // ⛓ rules-k-exempt-fix: the SAME legs by key (67 goal-event legs, the same keys and events), ids 611-908 shifted by
        //   -1 and the link legs from 909 by +1 — the step off an exempt cell into a leash splits the doorways:
        //   3 door legs re-key to their landing members (L72 r11c6 -> r16c0, L74 r2c2 -> r8c1, L77 r15c6 -> r18c6), the L74
        //   Darkshield door leg from the L75 landing goes, and two Darkshield link legs come (from r8c1 and r8c18; fixture by its
        //   `rerecord` recipe).
        // ⛓ rules-ap-chest-solid: 66 -> 65 goal-event legs, every id from 47 on shifted — L11, L38 and L25 split at their
        //   one-sided AP chests: 19 one-region door legs go, 9 within-sub-region ones come (fixtures/divergence-door-leg-keys.json,
        //   re-recorded by its `rerecord` recipe). The one goal-event leg that goes is flag:L39:8's (L38's L37 arrival to the L39
        //   door, a crossing of the chest now); L39's own arrival into r0c9 STAGES that flag on its arrival instead.
        // ⛓ rules-ap-chest-solid, the LATCH: the SAME 65 goal-event legs by key, every id from 46 on shifted (+1 at 46, +3 by
        //   the end) — the three chest latch events are locations on their probe sides, so L11 r4c2's L10 arrival, L25 r7c6's L28
        //   arrival and L38 r8c9's L37 arrival each gain a door leg to their event. No leg gained or lost a goal event.
        // ⛓ rules-remerge-chest (the chest re-merged onto main e2403ea6b4): the chest's delta on main's list, measured — 66 -> 65
        //   goal-event legs (flag:L39:8's one leg goes, as above), ids shifted by -2 at 45…, -7 at 606…, -7 at 815…; every other
        //   key and event as on main.
        // ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): the SAME 65 goal-event
        //   legs by key, ids shifted by -4 from 504 and -11 from 595 — the spin-direction gates split L61 at its L63 door (r6c12)
        //   and L71 at its L72 door (r6c16): 13 door legs go and 2 come (fixtures/divergence-door-leg-keys.json, 819 -> 808, by
        //   its `rerecord` recipe). No leg gained or lost a goal event.
        // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates split L40 and L98): the SAME goal-event legs by key, every
        //   id from L40's on shifted by -26 (measured at the tip) — L39's and L43's arrivals now land in level_40__r35c20, so no
        //   door enters r26c13: its 12 pits and the Chest (x 2 arrivals) become link legs (~> r35c20), 26 door legs go; the
        //   stair, teleporter and Totem 160,640 legs and L98's six re-key (r26c13 -> r35c20, level_98 -> level_98__r3c3).
        //   No leg gained or lost a goal event.
        // ⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three"): 65 -> 64 goal-event legs. flag:L101:0's one leg
        //   (r4c9 -> its L102 stairs) goes: the stairs are free now. Ids shift by +1 from 464 (L60 r5c9's L61 arrival gains a leg
        //   to the L60 lock's CREDIT) and by +2 from 697 (L101 r4c9's L102 arrival, to the L101 pole's credit). No other leg
        //   gained or lost a goal event.
        // ⛓ rules-er-arrival-charges (⚖ the maintainer 2026-12-21, L16 "Free both ways"): the SAME legs by key and id, 64 -> 57
        //   goal-event legs — flag:L16:0's seven (L17's pit arrivals back up its own stairs) go: the stairs are free now.
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): the SAME legs by key, every id from 479 on shifted by +3 —
        //   L16's stairs stand in r1c1 now, so its two arrivals share the room and its three goals (3 legs more; r3c7 is gone).
        // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): 57 -> 50 goal-event legs — flag:L0:1's seven (L12 r0c19's arrivals to
        //   the L0 door) go: that landing is free now. The others are the SAME legs by key, every id shifted by -6: L0 r7c6's
        //   six location legs to `L0 flag 1` go with the event.
        // ⛓ rules-pole-credits (⚖ the maintainer 2026-12-22, "Fix it"): the SAME 57 goal-event legs by key, ids shifted — each
        //   arrival of L62 (five) and of L63 r0c1 (four) gains a leg to its room's pole CREDIT, +1 after each. No leg goes.
        // Both together: the 50 goal-event legs of the pair by key; each pole credit's leg shifts the ids after it by +1.
        // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): the SAME goal-event legs by key, every id from 168 on shifted by -4: L3's five legs
        //   through the L111 door go and one of its new region r4c0 comes.
        // ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): the SAME legs by key, every id from 645 on shifted by -1 — L89's Feather lies on a place no
        //   door enters, so its door leg (644) is a link leg now. No leg gained or lost a goal event.
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): the SAME legs by key, every id after L8's shifted by -2 — L8 is two parts, so its two
        //   legs across the sand trap go. No leg gained or lost a goal event.
        // ⛓ rules-l88-drill (⚖ the maintainer 2027-01-01): the SAME legs by key, ids shifted by -3 after L28's and by -9 after L91's — L28's top
        //   left part, L88 and L91 are two parts each, so their nine legs past a drill go. No leg gained or lost a goal event.
        // ⛓ rules-l110-fall (⚖ the maintainer 2027-01-02): the SAME legs by key, every id shifted by +6 — the Level 110 fall lands in L0's start part now, a new
        //   arrival with six legs of its own (and L110's fall leg names its new landing). No leg gained or lost a goal event.
        expect(by).toEqual({
            'flag:L0:4': [45], 'flag:L24:0': [172],
            'flag:L62:0': [473, 479, 485, 491, 497, 533], 'flag:L63:1': [475, 481, 487, 493, 499, 504, 510, 516, 522],
            'flag:L63:6': [536, 538], 'flag:L63:7': [539],
            'flag:L71:2': [573, 575], 'flag:L12:7+flag:L12:12': [591],
            'flag:L112:1': [737, 738, 744, 745, 751, 752, 758, 759, 765, 766],
            'flag:L114:0': [739, 740, 741, 746, 747, 748, 753, 754, 755, 760, 761, 767, 768],
            'flag:L113:0': [776, 777, 778, 779],
        });
        // staged through the arrival's own channel: every goal event is in stagedEvents, after the arrival's
        for (const l of goal) expect(l.stagedEvents.slice(-l.goalEvents.length).map((e) => e.eventId), l.key).toEqual(l.goalEvents);
        // the Watcher's talk (`flag:L114:0`) is in another level than the FinalDoor's L113: otherLevel
        expect(legs[755].stagedEvents).toEqual([{ eventId: 'flag:L114:0', level: 114, tag: 0, otherLevel: true }]);
        // the Or: no Ghost Spear at sphere 5.x, so the lit pole stages; L63's pole for an L62 exit is otherLevel
        expect(legs[473].sphere.inventory).not.toContain('Ghost Spear');
        expect(legs[475].stagedEvents).toEqual([{ eventId: 'flag:L63:1', level: 63, tag: 1, otherLevel: true }]);
        // a goal that needs no event keeps no goalEvents key at all (its row is byte-identical)
        expect(legs.filter((l) => !l.goalEvents).every((l) => !('goalEvents' in l))).toBe(true);
    });

    it('⛓ the MUTANT, in the model: every staged arrival lands CLEAR with its flags, and INSIDE its obstacle (named) without', () => {
        const SRC = levelSourceFromAtlas(indexLevels(JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'))));
        const fix = JSON.parse(readFileSync(join(REPO, 'frontend/modules/seedlingDemo/fixtures/wasm-arrival-p4g.json'), 'utf8'))
            .arrivals.find((a) => a.status.level === 0);
        const staging = (cleared) => stagingFromWasmArrival({ seam: fix.seam, status: { ...fix.status, persistence_cleared: cleared },
            state: fix.state }).staging;
        const inside = (l, cleared) => arrivalInsideSolid(createRunForStaging({ ...staging(cleared),
            boot: { level: l.level, x: l.arrive.x, y: l.arrive.y } }, SRC));
        // ⛓ RULES l38-button-event — a cross-room PRESS event (`action.presser`) seals a POCKET, not the landing: its
        //   arrivals land BESIDE the target (L39's plug) or in another level (L38, `otherLevel`), never inside it.
        //   RULES watcher-event — so does a TALK (`action.gates`): the Watcher is no solid, and the arrivals it is staged
        //   for are L115's (`otherLevel`), the FinalDoor's far side.
        const RULES = JSON.parse(readFileSync(join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'), 'utf8'));
        // ⛓ RULES rope-events — and a rope CUT (`action.opens`): its barrier is an arrow lane, never a solid.
        // ⛓ RULES l63-darktrap — and a POLE however it is lit (`obstacle.class` 'lightpole': the cross-room presses and the
        //   in-room thrusts alike): its barrier is the darktraps it kills, never a solid.
        const PRESS = new Set(Object.values(RULES.regions['1']).flatMap((r) => r.locations)
            .filter((x) => x.action?.presser || x.action?.gates || x.action?.opens || x.obstacle?.class === 'lightpole')
            .map((x) => x.event_id));
        // ⛓ RULES darktrap-events: + the two presses that light Dungeon 6's poles (their barrier is a darktrap's
        //   contact, never a solid, so their arrivals are never inside one either)
        // ⛓ RULES yeti-event: + the L58 Yeti's talk (`action.gates`: the portal to L46, never a solid)
        // ⛓ RULES l63-darktrap: + the four in-room poles (L63:6, L63:7, L65:0, L101:0)
        // ⛓ RULES l20-button-latch: + L20's in-room press (L20:4: its barrier is an internal lock, no landing is inside it)
        // ⛓ tile-lay-l40-latches: + L40's three in-room presses (L40:1, L40:7, L40:12: their wand locks wall no crossing)
        expect([...PRESS].sort()).toEqual(['flag:L101:0', 'flag:L114:0', 'flag:L16:0', 'flag:L20:4', 'flag:L28:0', 'flag:L39:8',
            'flag:L40:1', 'flag:L40:12', 'flag:L40:7', 'flag:L58:1',
            'flag:L62:0', 'flag:L63:1', 'flag:L63:6', 'flag:L63:7', 'flag:L65:0']);
        // the ARRIVAL's staging only (a goal event stages for the goal, never for the landing)
        const arrivalStaged = legs.filter((l) => l.arrive.events && l.stagedEvents)
            .map((l) => ({ ...l, stagedEvents: l.stagedEvents.filter((e) => !l.goalEvents?.includes(e.eventId)) }));
        const pressed = arrivalStaged.filter((l) => l.stagedEvents.some((e) => PRESS.has(e.eventId)));
        expect([...new Set(pressed.map((l) => `${l.level},${l.arrive.x},${l.arrive.y}`))].sort())
            .toEqual(['115,64,128', '115,80,128', '38,144,16', '39,144,608']); // - L16 (112,48) and L17 (48,48): er-arrival-charges (the stairs are free both ways); - L102 (176,96): rules-near-side-fixes (L101's stairs are free)
        for (const l of pressed) expect(inside(l, []), l.key).toBeNull();
        const byArrival = new Map(arrivalStaged.filter((l) => !pressed.includes(l))
            .map((l) => [`${l.level},${l.arrive.x},${l.arrive.y}`, l]));
        expect(byArrival.size).toBe(7); // rules-l0-rock-west: - L0 (288,176), beside the rock now
        const dropped = {};
        for (const [k, l] of byArrival) {
            expect(inside(l, l.stagedEvents.map(({ level, tag }) => ({ level, tag }))), k).toBeNull();
            dropped[k] = inside(l, [])?.solids.map((s) => s.id) ?? null;
        }
        expect(dropped).toEqual({
            '0,80,112': ['breakablerock@80,112'],
            '12,32,864': ['magicallock@32,864', 'bosslock@32,864'], '24,48,128': ['burnabletree@32,128'],
            '71,288,256': ['shieldlock@288,256'], '112,112,16': ['rocklock@112,16'],
            '113,112,16': ['finaldoor@112,0'], '113,128,16': ['finaldoor@112,0'],
        });
    });
});

describe('⛓ linkArrivals (§5.126) — a door-less room is entered by WALKING a logical link from a sibling room\'s door arrival', () => {
    const ROPE = { item: 'L1 flag 0: rope cleared', eventId: 'flag:L1:0', level: 1, tag: 0, name: 'L1 flag 0: rope cleared', kind: 'game_state' };
    const ev = new Map([[ROPE.item, ROPE]]);
    const door = { x: 16, y: 32, exitId: 'in_L0_0_0', landing: 'return', via: 'in_L0_0_0' };
    const rooms = [['A', 1], ['B', 1], ['C', 1], ['D', 2], ['E', 1]];
    const doors = () => new Map([['A', [door]], ['B', []], ['C', []], ['D', [{ ...door, via: 'in_L3_0_0' }]], ['E', []]]);
    const T = { rule: 'True_' };
    it('depth 1: the source\'s own spawn, via `<door> ~> <source>`; a chain walks on (depth 2); another level never enters', () => {
        const rr = { A: { exits: [{ name: 'A -> B', connected_region: 'B', access_rule: T }] },
            B: { exits: [{ name: 'B -> C', connected_region: 'C', access_rule: T }] },
            D: { exits: [{ name: 'D -> C', connected_region: 'C', access_rule: T }, { name: 'D -> E', connected_region: 'E', access_rule: T }] } };
        const out = linkArrivals({ rooms, arrivalsOf: doors(), rulesRegions: rr, byItem: ev });
        expect(out.get('B')).toEqual([{ x: 16, y: 32, exitId: 'in_L0_0_0', landing: 'return', via: 'in_L0_0_0 ~> A', entry: 'link',
            through: ['A'], links: ['A -> B'] }]);
        expect(out.get('C')).toEqual([{ x: 16, y: 32, exitId: 'in_L0_0_0', landing: 'return', via: 'in_L0_0_0 ~> A ~> B', entry: 'link',
            through: ['A', 'B'], links: ['A -> B', 'B -> C'] }]);
        expect(out.has('E')).toBe(false);
        expect(out.has('A')).toBe(false);
    });
    it('the SHORTEST chain wins: a direct link beats the two-hop one', () => {
        const rr = { A: { exits: [{ name: 'A -> B', connected_region: 'B', access_rule: T }, { name: 'A -> C', connected_region: 'C', access_rule: T }] },
            B: { exits: [{ name: 'B -> C', connected_region: 'C', access_rule: T }] } };
        expect(linkArrivals({ rooms, arrivalsOf: doors(), rulesRegions: rr, byItem: ev }).get('C')[0].via).toBe('in_L0_0_0 ~> A');
    });
    it('events: a link that needs a game_state event stages it (the crosser broke it); any ungated path → none; the source\'s carry', () => {
        const gated = { A: { exits: [{ name: 'A -> B', connected_region: 'B', access_rule: has(ROPE.item) }] } };
        expect(linkArrivals({ rooms, arrivalsOf: doors(), rulesRegions: gated, byItem: ev }).get('B')[0].events)
            .toEqual([{ eventId: 'flag:L1:0', level: 1, tag: 0, name: ROPE.name, kind: 'game_state' }]);
        const both = { A: { exits: [...gated.A.exits, { name: 'A -> B #2', connected_region: 'B', access_rule: T }] } };
        const b = linkArrivals({ rooms, arrivalsOf: doors(), rulesRegions: both, byItem: ev }).get('B');
        expect(b.length).toBe(1);
        expect(b[0].events).toBeUndefined();
        expect(b[0].links).toEqual(['A -> B']);
        const carried = { eventId: 'flag:L1:5', level: 1, tag: 5, name: 'L1 flag 5', kind: 'game_state' };
        const src = new Map([...doors(), ['A', [{ ...door, events: [carried] }]]]);
        const plain = { A: { exits: [{ name: 'A -> B', connected_region: 'B', access_rule: T }] } };
        expect(linkArrivals({ rooms, arrivalsOf: src, rulesRegions: plain, byItem: ev }).get('B')[0].events).toEqual([carried]);
    });
    it('UNREACHABLE-AS-LEG is named: no entrant at all, or entrants with no walkable arrival', () => {
        expect(linkUnreachableWhy('E', { rooms, rulesRegions: {} })).toMatch(/^no rules exit enters it/);
        const rr = { Menu: { exits: [{ name: 'x', connected_region: 'E' }] }, D: { exits: [{ name: 'y', connected_region: 'E' }] } };
        expect(linkUnreachableWhy('E', { rooms, rulesRegions: rr }))
            .toBe('its only entrants have no walkable arrival: Menu (not an atlas room of this preset: no arrival spawn); D (another level, and no door)');
    });
});

describe('⛓ the committed leg list\'s DOOR-LESS sub-region legs (§5.126) — they only ADD', () => {
    let dir;
    let legs;
    let stdout;
    beforeAll(() => {
        dir = mkdtempSync(join(tmpdir(), 'div-legs-'));
        stdout = execFileSync(process.execPath, [join(REPO, 'scripts/procgen/seedling-divergence-legs.mjs'), `--out=${join(dir, 'legs.jsonl')}`],
            { cwd: REPO, stdio: 'pipe' }).toString();
        legs = readFileSync(join(dir, 'legs.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    }, 60000);
    afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
    const isLink = (l) => l.arrive.entry === 'link';

    it('⛔ THE PIN: every pre-existing (door) key is still emitted, in order, by a door leg; every link leg comes after them', () => {
        const { keys } = JSON.parse(readFileSync(join(REPO, 'scripts/procgen/fixtures/divergence-door-leg-keys.json'), 'utf8'));
        expect(legs.filter((l) => !isLink(l)).map((l) => l.key)).toEqual(keys);
        const firstLink = legs.findIndex(isLink);
        expect(firstLink).toBe(keys.length);
        expect(legs.slice(firstLink).every(isLink)).toBe(true);
    });

    it('every link leg jumps to a DOOR arrival of its level (a spawn the game produces), never an invented one, into a room no door enters', () => {
        const doorLegs = legs.filter((l) => !isLink(l));
        const doorRegions = new Set(doorLegs.map((l) => l.region));
        const spawns = new Map(doorLegs.map((l) => [`${l.region}|${l.arrive.via}`, l.arrive]));
        const links = legs.filter(isLink);
        expect(links.length).toBeGreaterThan(0);
        // the doors INTO each room: another room's sidecar exit naming it (`targetRegion` + `targetExitId`), as the door legs read them
        const doorsInto = new Map();
        for (const preset of new Set(links.map((l) => l.preset))) {
            const sc = JSON.parse(readFileSync(join(REPO, `frontend/presets/${preset}/AP_1/AP_1_rules.json`), 'utf8')).preset_sidecars['1'];
            for (const s of Object.values(sc)) {
                for (const e of s.playable_payload?.exits ?? []) if (e.targetRegion && e.targetExitId) doorsInto.set(`${e.targetRegion}|${e.targetExitId}`, true);
            }
        }
        let compared = 0;
        for (const l of links) {
            expect(doorRegions.has(l.region), l.key).toBe(false);
            const [door] = l.arrive.via.split(' ~> ');
            expect(door === 'start' || doorsInto.has(`${l.arrive.through[0]}|${door}`), l.key).toBe(true);
            // where the source room has door legs of its own, the spawn is theirs exactly
            const src = spawns.get(`${l.arrive.through[0]}|${door}`);
            if (src) { compared += 1; expect([l.arrive.x, l.arrive.y, l.arrive.exitId], l.key).toEqual([src.x, src.y, src.exitId]); }
            expect(l.arrive.via, l.key).toBe([l.arrive.via.split(' ~> ')[0], ...l.arrive.through].join(' ~> '));
            expect(l.key, l.key).toMatch(new RegExp(`^${l.region} <- \\S+( ~> \\S+)+ -> (exit|location):`));
        }
        expect(compared).toBeGreaterThan(links.length / 2);
    });

    it('L16\'s r1c9 (the seven pits into L17) is walked from BOTH arrivals across the rope link, its cut staged', () => {
        const l16 = legs.filter((l) => l.region === 'level_16__r1c9');
        expect(l16.map((l) => l.goal.exit_id).filter((x, i, a) => a.indexOf(x) === i).length).toBe(7);
        expect([...new Set(l16.map((l) => l.arrive.via))]).toEqual(['in_L15_144_16 ~> level_16__r1c1', 'in_L17_32_48 ~> level_16__r1c1']);
        for (const l of l16) expect(l.stagedEvents, l.key).toEqual([{ eventId: 'flag:L16:0', level: 16, tag: 0, otherLevel: false }]);
    });

    it('a link gated on the goal\'s OWN event is skipped by name (L19\'s bosslock); the ungated arrival still runs', () => {
        const l19 = legs.filter((l) => l.region === 'level_19__r3c3');
        expect(l19.map((l) => [l.arrive.via, l.skip ? l.skip.split(':')[0] : 'run']))
            .toEqual([['in_L20_192_48 ~> level_19__r1c1', 'goal-is-a-staged-event'], ['in_L18_176_112 ~> level_19__r5c5', 'run']]);
    });

    it('UNREACHABLE-AS-LEG is listed BY NAME, never dropped silently; the goal-less rooms are named too', () => {
        expect(stdout.split('\n').filter((l) => l.startsWith('INFO: UNREACHABLE-AS-LEG: '))).toEqual([
            'INFO: UNREACHABLE-AS-LEG: seedling_playthrough:level_84__r0c0 — no rules exit enters it (no door and no logical link: a pocket the route never enters)',
            'INFO: UNREACHABLE-AS-LEG: seedling_playthrough:level_84__r3c0 — no rules exit enters it (no door and no logical link: a pocket the route never enters)',
            'INFO: UNREACHABLE-AS-LEG: seedling_atlas_host:region_3_2 — its only entrants have no walkable arrival: region_3_1 (not an atlas room of this preset: no arrival spawn); region_2_2 (not an atlas room of this preset: no arrival spawn)',
        ]);
        expect(stdout).toMatch(/INFO: \d+ door-less sub-region\(s\) hold NO goal/);
    });
});
