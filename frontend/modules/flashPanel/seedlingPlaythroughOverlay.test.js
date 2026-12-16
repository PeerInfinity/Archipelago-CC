/**
 * The honest-playthrough overlay — R7 slice 4's G1 stratum.
 *
 * Two things are asserted here that no other test in the tree can:
 *
 *   1. THE TWO LAWS (§12.9 item 3) as TESTS. A grouped `Lock`'s persistence
 *      write is inert, so a grouped lock must never produce a rules row that
 *      depends on it; a `ButtonRoom` re-publishes at `check()`, so a
 *      room-latched opening is permanent. A row that broke either would be an
 *      invisible defect in a generated artifact nobody reads by hand.
 *   2. THAT THE OVERLAY ONLY EVER SPEAKS WHERE THE TRANSCRIPTION REFUSED.
 *      `seedlingSemantics` is the transcription and this is opinion; opinion
 *      that overwrote a transcribed rule would be a silent fork of the source.
 *
 * Every count is derived from a table, never typed.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ENTITY_SEMANTICS, conditionKey } from './seedlingSemantics.js';
import {
    A_WEAPON,
    L40_EAST_RULE,
    NEVER_ENTER_CITE,
    NEVER_ENTER_LEVELS,
    OVERRULES_TRANSCRIPTION,
    PIXEL_MASK_TAGS,
    PLAYTHROUGH_ENTITY_OVERLAY,
    REFUTATION_FIELDS,
    REFUTATION_LOG,
    WANDLOCK_IS_A_LOCK,
    CHARGED_DOORS,
    COMPLETION,
    CROSS_ROOM_PREREQUISITES,
    IGNEOUS_IS_FREE,
    LAVATRAP_PULL,
    LAVABOSS_ARENA,
    TENTACLE_ARENA,
    LIGHTS_ARENA,
    DEATH_EXIT_ARENAS,
    LOCATION_GUARDS,
    PLAYTHROUGH_TILE_OVERLAY,
    isRefutation,
    lavaTrapPulls,
    locationGuard,
    overlayEntitySemantics,
    overlayTileSemantics,
    resolveOverlayCondition,
    buildGroupOpeners,
    IN_ROOM_PRESS_LOCK,
    inRoomPressOf,
} from './seedlingPlaythroughOverlay.js';
import * as OVERLAY from './seedlingPlaythroughOverlay.js';
import { playthroughLavaTrapPulls } from '../../../scripts/procgen/make-seedling-playthrough-rules.mjs';

const lock = (tag, tset, persistTag = '3') => ({
    type: tag, x: 0, y: 0, attrs: { tset: String(tset), tag: persistTag },
});
const base = (tag) => ENTITY_SEMANTICS[tag] ?? null;

describe('the overlay speaks only where the transcription refused', () => {
    it('every overlay row fills a `manual` refusal — except the ONE on the allowlist', () => {
        for (const tag of Object.keys(PLAYTHROUGH_ENTITY_OVERLAY)) {
            const b = base(tag);
            expect(b, `"${tag}" is not an entity the transcription knows`).toBeTruthy();
            if (OVERRULES_TRANSCRIPTION[tag]) continue;
            expect(b.kind, `"${tag}" already has a transcribed ruling and is not on the `
                + 'allowlist — overruling the transcription must be enumerated, never silent')
                .toBe('manual');
        }
    });

    it('...and the allowlist is exactly the rows that DO overrule, both ways', () => {
        // Derived, never typed. A row added to the allowlist that does not
        // actually overrule anything is as wrong as one that overrules
        // silently, so the two sets are compared in both directions.
        const actual = Object.keys(PLAYTHROUGH_ENTITY_OVERLAY)
            .filter((tag) => base(tag)?.kind !== 'manual').sort();
        expect(actual).toEqual(Object.keys(OVERRULES_TRANSCRIPTION).sort());
        for (const [tag, why] of Object.entries(OVERRULES_TRANSCRIPTION)) {
            expect(typeof why, `"${tag}" overrules the transcription with no reason`).toBe('string');
            expect(why.length).toBeGreaterThan(20);
        }
    });

    it('⛓ Karlore is a DOOR, and the row that says so cites the line', () => {
        // `NPCs/Karlore.as:added()` -> `if (Player.hasFire) FP.world.remove(this)`.
        // One overlay row; twenty-five AP regions.
        const row = PLAYTHROUGH_ENTITY_OVERLAY.karlore;
        expect(row.kind).toBe('gated');
        expect(conditionKey(row.condition)).toBe('flag:hasFire');
        expect(row.cite).toMatch(/Karlore\.as/);
        expect(row.why).toMatch(/bounded sweep/i);
        // The transcription still calls every OTHER NPC an unconditional wall,
        // and that is correct — the bounded sweep found no second one.
        for (const npc of ['witch', 'hermit', 'oracle', 'sensei', 'yeti', 'totem', 'rekcahdam']) {
            expect(base(npc).kind).toBe('wall');
            expect(PLAYTHROUGH_ENTITY_OVERLAY[npc]).toBeUndefined();
        }
    });

    it('every overlay row carries its source citation and its reading', () => {
        for (const [tag, row] of Object.entries(PLAYTHROUGH_ENTITY_OVERLAY)) {
            expect(typeof row.cite, `"${tag}" has no cite`).toBe('string');
            expect(row.cite.length, `"${tag}"'s cite is empty`).toBeGreaterThan(0);
            expect(typeof row.why, `"${tag}" has no reading`).toBe('string');
            // ⛓ rules-ap-chest-solid: `directional` is the one-sided Solid (a `probe` side, no condition)
            expect(['open', 'wall', 'gated', 'directional']).toContain(row.kind);
            if (row.kind === 'gated') expect(row.condition).toBeTruthy();
            if (row.kind === 'directional') expect(['N', 'E', 'S', 'W']).toContain(row.probe);
        }
    });

    it('⛓ rules-ap-chest-solid — an AP chest is a Solid entered only by the step north from the cell below it', () => {
        const row = PLAYTHROUGH_ENTITY_OVERLAY.chest;
        expect(row).toMatchObject({ kind: 'directional', probe: 'S', pocketReentry: true });
        expect(row.condition ?? null).toBeNull();
        expect(row.persists ?? false).toBe(false);
        expect(row.cite).toMatch(/APChest\.as:57-58/);
        expect(row.cite).toMatch(/Chest\.as:29-30,62-63/);
    });

    it('the pixel-mask families are DECLARED rather than ruled — they go to the model', () => {
        for (const tag of PIXEL_MASK_TAGS) {
            expect(base(tag), `"${tag}" is not on the map`).toBeTruthy();
            // The transcription either refuses outright (`manual`, the
            // buildings) or approximates with the sprite rect (`wall` —
            // `opentree`, `snowhill`). Both are answers the MASK improves on,
            // and neither is something this module may overrule from a table.
            expect(['manual', 'wall'], `"${tag}"`).toContain(base(tag).kind);
            // ...and the overlay deliberately does NOT rule on them.
            expect(PLAYTHROUGH_ENTITY_OVERLAY[tag]).toBeUndefined();
        }
    });

    it('leaves an entity it has no opinion about exactly as it found it', () => {
        expect(overlayEntitySemantics({ type: 'burnabletree', attrs: {} }, base('burnabletree')))
            .toBeNull();
        expect(overlayEntitySemantics({ type: 'tree', attrs: {} }, base('tree'))).toBeNull();
    });
});

describe('⛔ LAW 1 — a kill-lock is a weapon gate, and it is DURABLE', () => {
    // `Lock.checkEnemies()`: `if (tSet == -1 && totalEnemies() == 0) activate = true`.
    // `Lock.check()`: removed when `tag >= 0 && tSet < 0 && !checkPersistence(tag)`.
    it.each(['lock', 'wandlock', 'grasslock'])('%s with tSet -1 gates on a weapon', (tag) => {
        const ruled = overlayEntitySemantics(lock(tag, -1), base(tag));
        expect(ruled.kind).toBe('gated');
        expect(conditionKey(ruled.condition)).toBe(conditionKey(A_WEAPON));
        expect(ruled.why).toMatch(/DURABLE/);
    });
});

describe('⛔ LAW 2 — a GROUPED lock never becomes a rules row', () => {
    // Its `turnOff()` writes persistence and its `check()` reads persistence
    // only while `tSet < 0`, so the write is INERT: a row that treated a
    // grouped lock as a durable opening would claim a door stays open across a
    // visit when the game rebuilds it shut.
    it.each([0, 1, 2, 5])('a lock in group %i is choreography, not a gate', (tset) => {
        const ruled = overlayEntitySemantics(lock('lock', tset), base('lock'));
        expect(ruled.kind).toBe('open');
        expect(ruled.condition).toBeUndefined();
        expect(ruled.why).toMatch(/INERT/);
    });

    it('...and the ruling is stated in terms of the group, not the tag', () => {
        const a = overlayEntitySemantics(lock('lock', 2, '9'), base('lock'));
        const b = overlayEntitySemantics(lock('lock', 2, '10'), base('lock'));
        expect(a.kind).toBe(b.kind);
    });
});

describe('⛔ THE BRIEF WAS WRONG ABOUT WandLock, and the test says so', () => {
    // The slice-4 brief asked for `wandlock -> wand SHOT`. `WandLock.as` extends
    // `Lock` and overrides only the sprite, and `WandShot.checkEntity` handles
    // `Enemy` and `MagicalLock` and nothing else. A future edit that "restores"
    // the wand requirement has to delete this test first.
    it('a wandlock is ruled exactly as a lock of the same group', () => {
        for (const tset of [-1, 0, 3]) {
            expect(overlayEntitySemantics(lock('wandlock', tset), base('wandlock')).kind)
                .toBe(overlayEntitySemantics(lock('lock', tset), base('lock')).kind);
        }
    });

    // ⛓ R4b (rules-totem-gate-as3 finding (3)): the ONE wand row is a boss BODY, not a lock — the BossTotem is
    //   `onlyHitBy = "Wand"` (`BossTotem.as:262`), so the crossing past it costs the Wand.
    it('and no overlay row anywhere gates on the wand for a LOCK (the BossTotem body is the one wand row)', () => {
        const wandish = Object.entries(PLAYTHROUGH_ENTITY_OVERLAY)
            .filter(([, r]) => JSON.stringify(r.condition ?? null).includes('Wand'));
        expect(wandish.map(([tag]) => tag)).toEqual(['bosstotem']);
        expect(PLAYTHROUGH_ENTITY_OVERLAY.bosstotem.condition).toEqual({ all: [{ flag: 'hasTotemPartsAll' }, { flag: 'hasWand' }] });
        expect(PLAYTHROUGH_ENTITY_OVERLAY.bosstotem.cite).toMatch(/onlyHitBy = "Wand"/);
        expect(WANDLOCK_IS_A_LOCK.cite).toMatch(/WandShot/);
    });

    it('the wand still belongs to the MAGICAL lock, which the transcription owns', () => {
        expect(base('magicallock').kind).toBe('gated');
        expect(conditionKey(base('magicallock').condition)).toMatch(/hasWand/);
        expect(PLAYTHROUGH_ENTITY_OVERLAY.magicallock).toBeUndefined();
    });
});

describe('the trap rooms, and the L40 ruling', () => {
    // ⛓ R4b (rules-boss-locations): the list is EMPTY since L69 was lifted (the Lights kill is a location);
    //   the law still holds over it, vacuously, and the next never-enter row is held to it.
    it('every never-enter level carries the citation that makes it one', () => {
        expect(NEVER_ENTER_LEVELS).toEqual([]);
        for (const level of NEVER_ENTER_LEVELS) {
            expect(typeof NEVER_ENTER_CITE[level], `L${level} has no citation`).toBe('string');
        }
        // Derived, never typed: the citation table and the level list agree.
        expect(Object.keys(NEVER_ENTER_CITE).map(Number).sort((a, b) => a - b))
            .toEqual([...NEVER_ENTER_LEVELS].sort((a, b) => a - b));
    });

    it('L40\'s hand ruling is STRICTLY STRONGER than the general rule', () => {
        // The general rule for the east half's door (a grouped wandlock) is
        // `open`. The ruling adds fire AND a weapon — so it can only ever
        // remove reachability, never add it, which is the only shape a hand
        // ruling is allowed to take here.
        const general = overlayEntitySemantics(lock('wandlock', 2, '10'), base('wandlock'));
        expect(general.kind).toBe('open');
        expect(L40_EAST_RULE.condition.all).toBeTruthy();
        expect(L40_EAST_RULE.condition.all.length).toBe(2);
        expect(L40_EAST_RULE.cite).toMatch(/probe-seedling-r7-l40-holder/);
        expect(L40_EAST_RULE.tile).toEqual([32, 30]);
    });
});

// ⛓ tile-base-walls — the stationary BASES of the LavaChain and the BombPusher are walls, as BeamTower's and Pulser's are.
describe('the hazard bases are walls, and L40\'s west room is priced round the pusher', () => {
    it('each base is a WALL whose reason cites the source lines that make it a Solid', () => {
        expect(PLAYTHROUGH_ENTITY_OVERLAY.lavachain).toMatchObject({ kind: 'wall', cite: expect.stringMatching(/^Puzzlements\/LavaChain\.as:44-45/) });
        expect(PLAYTHROUGH_ENTITY_OVERLAY.bombpusher).toMatchObject({ kind: 'wall', cite: expect.stringMatching(/^Enemies\/BombPusher\.as:28-31/) });
    });
    it('L40: flag 7 alone no longer opens r4c4; the way is flag 7, a broken rock, the button\'s flag 1', () => {
        // mutant: `bombpusher: OPEN` again merges r8c12 and r8c10 back, and r0c53 <-> r4c4 is `flag 1 OR flag 7`
        const { regions } = JSON.parse(readFileSync(fileURLToPath(new URL('../../presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
        const R = regions['1'];
        const items = (from, to) => [...new Set([...JSON.stringify(R[from].exits.find((e) => e.connected_region === to)?.access_rule ?? null)
            .matchAll(/"item_name":"([^"]+)"/g)].map((m) => m[1]))].sort();
        const [F1, F7] = ['L40 flag 1: wandlock@176,80 cleared', 'L40 flag 7: wandlock@208,128 cleared'];
        for (const [a, b, want] of [['r0c53', 'r4c4', [F1]], ['r0c53', 'r8c12', [F7]], ['r8c12', 'r8c10', ['Ghost Spear', 'Progressive Sword']]]) {
            expect(items(`level_40__${a}`, `level_40__${b}`), `${a} -> ${b}`).toEqual(want);
            expect(items(`level_40__${b}`, `level_40__${a}`), `${b} -> ${a}`).toEqual(want);
        }
        expect(R.level_40__r8c10.locations.map((l) => l.name)).toContain(F1);
    });
});

describe('the refutation log — the mechanism, built before it is needed', () => {
    // ⛓ SWIM T4's entry: the analyzer SAW this wall and paid it in both directions.
    it('carries the L30 one-sided bosslock refutation, well-formed and cited to the probe line', () => {
        const entry = REFUTATION_LOG.find((r) => /bosslock@64,32 in L30/.test(r.row));
        expect(entry, 'the L30 entry').toBeDefined();
        expect(isRefutation(entry)).toBe(true);
        expect(entry.row).toMatch(/two-way Has\(Green Key\)/);
        expect(entry.observed).toMatch(/ONE-PIXEL ROW BELOW/);
        expect(entry.observed).toMatch(/arrives from the NORTH/);
        expect(entry.cite).toMatch(/Puzzlements\/BossLock\.as:58-90/);
        expect(entry.cite).toMatch(/seedling-swim-t3\.md/);
        // ⛔ THE REFUTED ROW MUST NOT STILL BE SHIPPING: in the committed atlas the lock is
        // ENTERED south -> north only. ⛓ RULES (A): the north pocket's row back exists, but
        // only through the OPENED lock — it needs the south side reached, which the key
        // alone (the refuted row) did not.
        const atlas = JSON.parse(readFileSync(fileURLToPath(
            new URL('./atlases/seedling-playthrough.json', import.meta.url)), 'utf8'));
        const l30 = atlas.regions.find((r) => r.region_id === 'level_30').subgraph.internal_exits;
        const across = l30.filter((x) => [x.from, x.to].includes('r0c4'));
        expect(across).toEqual([
            { from: 'r0c4', to: 'r2c10', bidirectional: false, source: 'analyzer',
                access_rule: { rule: 'And', children: [
                    { rule: 'CanReachRegion', args: { region_name: 'level_30__r2c10' } },
                    { rule: 'Has', args: { item_name: 'Green Key' } },
                ] } },
            { from: 'r2c10', to: 'r0c4', bidirectional: false, source: 'analyzer',
                access_rule: { rule: 'Has', args: { item_name: 'Green Key' } } },
        ]);
    });

    // ⛓ R7 slice 5 gave it its first entry: §13.5's level_76 Dark Suit row put
    // the Dark Suit behind ITSELF, and AP's fill is what said so.
    it('carries the level_76 igneous refutation, well-formed', () => {
        for (const entry of REFUTATION_LOG) expect(isRefutation(entry)).toBe(true);
        expect(REFUTATION_LOG[0].row).toMatch(/level_76/);
        expect(REFUTATION_LOG[0].observed).toMatch(/prerequisite for itself/);
        // The refuted row must not still be shipping: the tile is ruled OPEN.
        expect(overlayTileSemantics(IGNEOUS_IS_FREE.tileType).kind).toBe('open');
    });

    // ⛓ R7 slice 6's entry, and it is the OTHER sign. Entry 1 was a row too
    // strict — an item behind itself — and AP REFUSED, loudly. This one was a
    // rule too permissive, and nothing refused at all: the generation stayed
    // green and only the sphere order was wrong about the game.
    it('carries the L20 grouped-lock refutation, and the row it refutes is GONE', () => {
        const entry = REFUTATION_LOG.find((r) => /lock@32,80/.test(r.row));
        expect(entry, 'the L20 entry').toBeDefined();
        expect(isRefutation(entry)).toBe(true);
        expect(entry.observed).toMatch(/THROUGH A WALL/);
        // ⛔ THE REFUTED ROW MUST NOT STILL BE SHIPPING, asserted through the
        // ruling function rather than by reading the exception table — a test
        // that read the table would pass even if `lockRuling` never consulted
        // it, which is exactly how the first cut of this fix would have looked.
        // ⛓ tile-rules-automation-r-a4: still GATED (the refuted OPEN is gone), now on exactly its group's press, which
        // the ruling reads off the group census (a gadget level 20 holding the one latching ButtonRoom, tag 4).
        const L20 = { type: 'lock', x: 32, y: 80, attrs: { tset: '0', tag: '1' } };
        const groupOpeners = buildGroupOpeners({ levels: [{ level: 20, entities: [L20,
            { type: 'buttonroom', x: 192, y: 16, attrs: { tset: '0', tag: '4', room: '-1' } }] }] });
        const ruled = overlayEntitySemantics(L20, {}, { level: 20, groupOpeners });
        expect(ruled.kind).toBe('gated');
        expect(conditionKey(ruled.condition)).toBe(conditionKey({ event: 'L20 flag 4: lock@32,80 cleared' }));
        // …and the general rule is UNCHANGED for every other grouped lock.
        const other = overlayEntitySemantics(
            { type: 'lock', x: 32, y: 80, attrs: { tset: '0', tag: '1' } },
            {}, { level: 15 });
        expect(other.kind).toBe('open');
    });

    it('but its SHAPE is asserted, so the mechanism cannot rot while it waits', () => {
        const good = Object.fromEntries(REFUTATION_FIELDS.map((f) => [f, 'x']));
        expect(isRefutation(good)).toBe(true);
        for (const f of REFUTATION_FIELDS) {
            expect(isRefutation({ ...good, [f]: '' }), `an empty "${f}" must not pass`).toBe(false);
            const missing = { ...good };
            delete missing[f];
            expect(isRefutation(missing), `a missing "${f}" must not pass`).toBe(false);
        }
        expect(isRefutation(null)).toBe(false);
    });
});

describe('the overlay-only condition vocabulary', () => {
    it('resolves the seal count and the totem set, and refuses everything else', () => {
        expect(resolveOverlayCondition({ seals: 16 }))
            .toEqual({ rule: 'Has', args: { item_name: 'Seal', count: 16 } });
        expect(resolveOverlayCondition({ flag: 'hasTotemPartsAll' }))
            .toEqual({ rule: 'Has', args: { item_name: 'Totem Shard', count: 5 } });
        // A plain engine flag is the TRANSCRIPTION's to resolve, not ours.
        expect(resolveOverlayCondition({ flag: 'hasFire' })).toBeNull();
        expect(resolveOverlayCondition(null)).toBeNull();
    });
});

// ── R7 slice 5: the three gates a TERRAIN analysis can never see ────────────

describe('the LavaTrap lift', () => {
    const MAP = JSON.parse(readFileSync(
        fileURLToPath(new URL('./atlases/seedling-map.json', import.meta.url)), 'utf8',
    ));
    const level = (id) => MAP.levels.find((l) => l.level === id);

    it('reels the player onto the trap tile from 32 px, gated on the Dark Suit', () => {
        expect(LAVATRAP_PULL.chompRange).toBe(32);
        expect(LAVATRAP_PULL.condition).toEqual({ flag: 'hasDarkSuit' });
        expect(LAVATRAP_PULL.cite).toMatch(/LavaTrap\.as/);
        expect(LAVATRAP_PULL.cite).toMatch(/Player\.as:718/);
    });

    it('reaches exactly two tiles, measured centre to centre', () => {
        const [pull] = lavaTrapPulls({
            width: 9, height: 9, entities: [{ type: 'lavatrap', x: 64, y: 64 }],
        }, 16, { solid: null });
        expect(pull.tile).toEqual([4, 4]);
        const has = (x, y) => pull.from.some((t) => t[0] === x && t[1] === y);
        expect(has(4, 2)).toBe(true);   // straight up: exactly 32 px
        expect(has(4, 1)).toBe(false);  // 48 px
        expect(has(6, 6)).toBe(false);  // diagonal 45 px
        expect(has(5, 5)).toBe(true);   // diagonal 22 px
        expect(has(4, 4)).toBe(false);  // the trap's own tile is not a source
    });

    it('is what crosses L108, and each of the three hops is exactly one pull', () => {
        const pulls = playthroughLavaTrapPulls(level(108));
        expect(pulls.map((p) => p.tile)).toEqual([[8, 5], [8, 8], [8, 11]]);
        const reaches = (i, tile) => pulls[i].from.some((t) => t[0] === tile[0] && t[1] === tile[1]);
        expect(reaches(0, [8, 3])).toBe(true);
        expect(reaches(1, [8, 6])).toBe(true);
        expect(reaches(2, [8, 9])).toBe(true);
    });

    it('finds every lavatrap in the map and no other trap family', () => {
        const total = MAP.levels.reduce((n, l) => n + playthroughLavaTrapPulls(l).length, 0);
        const placed = MAP.levels
            .reduce((n, l) => n + l.entities.filter((e) => e.type === 'lavatrap').length, 0);
        expect(total).toBe(placed);
        expect(placed).toBe(9);
        // A darktrap is a different class and must not be swept in with them.
        expect(lavaTrapPulls({ width: 5, height: 5, entities: [{ type: 'darktrap', x: 0, y: 0 }] }, 16, { solid: null }))
            .toEqual([]);
    });

    // ⛓ ONE step into two discs (session tile-primitives-sphere-order-10, ⚖ 2026-10-30 "First range entered"): the trap whose
    // disc the walk from centre to centre enters FIRST takes the step; the other `yields` it. `probe-seedling-l78-pull-order.mjs`
    // drove L78's on the game: reeled onto (9,6).
    it('L78: each step into two discs from outside both goes to the disc the walk enters first', () => {
        const pulls = playthroughLavaTrapPulls(level(78));
        // ⛓ tile-pixel-pull-disc: per pixel the discs reach their tiles' near edges, so main's race step (8,4) → (8,5) (y 75.1
        //   vs 79.9, game-witnessed by probe-seedling-l78-pull-order.mjs) is now INSIDE all three discs, and the races sit one
        //   step further out, decided by the same first-range-entered rule: (6,5) yields (8,3) → (8,4), (9,3) yields
        //   (11,5) → (10,5), and (9,6) yields the lava step (7,8) → (7,7) (a step only the Dark Suit walks).
        expect(pulls.map((p) => [p.tile, p.yields])).toEqual([
            [[9, 3], [{ from: [11, 5], to: [10, 5] }]], [[6, 5], [{ from: [8, 3], to: [8, 4] }]], [[9, 6], [{ from: [7, 8], to: [7, 7] }]],
        ]);
    });

    it('no other level has a step into two discs from outside both (L77, L80, L108)', () => {
        for (const id of [77, 80, 108]) expect(playthroughLavaTrapPulls(level(id)).flatMap((p) => p.yields), `L${id}`).toEqual([]);
    });

    it('the first disc ENTERED wins; a tie yields nothing (the engine refuses it)', () => {
        const at = (x, y) => ({ type: 'lavatrap', x: x * 16, y: y * 16 });
        // traps (1,3) and (3,3) mirror each other about the step (2,1) → (2,2): a tie
        expect(lavaTrapPulls({ width: 5, height: 6, entities: [at(1, 3), at(3, 3)] }, 16, { solid: null }).flatMap((p) => p.yields)).toEqual([]);
        // traps (0,2) and (3,3) both take (2,1) from (2,0) (⛓ tile-pixel-pull-disc: per pixel (2,1)'s near edge is in both
        // discs, so the race is the step INTO it), and the walk down enters (3,3)'s range first, so (0,2) yields
        const pulls = lavaTrapPulls({ width: 5, height: 6, entities: [at(0, 2), at(3, 3)] }, 16, { solid: null });
        const ins = (p, c) => p.from.some((t) => t[0] === c[0] && t[1] === c[1]);
        expect(pulls.map((p) => [ins(p, [2, 1]), ins(p, [2, 0])])).toEqual([[true, false], [true, false]]);
        // (and the mirror step (1,5) → (1,4), which (3,3) yields)
        expect(pulls.map((p) => p.yields)).toEqual([[{ from: [2, 0], to: [2, 1] }], [{ from: [1, 5], to: [1, 4] }]]);
    });
});

describe('location guards — the gate that is not a door', () => {
    it('gates the Wand on the totem, the Dark Sword on the Wand, and Fire on a weapon', () => {
        expect(locationGuard('wand@L43').condition)
            .toEqual({ all: [{ flag: 'hasTotemPartsAll' }, A_WEAPON] });
        expect(locationGuard('darksword@L12').condition).toEqual({ flag: 'hasWand' });
        expect(locationGuard('fire@L32').condition).toEqual(A_WEAPON);
        expect(locationGuard('sword@L10')).toBeNull();
    });

    it('cites source for every row and never ships one without a reason', () => {
        for (const [id, guard] of Object.entries(LOCATION_GUARDS)) {
            expect(typeof guard.cite, id).toBe('string');
            expect(guard.cite.length, id).toBeGreaterThan(20);
            expect(typeof guard.why, id).toBe('string');
            expect(guard.condition, id).toBeTruthy();
        }
    });
});

describe('the charged doors and the completion condition', () => {
    it('charges the D7 entrance and BOTH LavaBoss arena doors by hand', () => {
        expect(CHARGED_DOORS.map((d) => `${d.level}/${d.exitId}`)).toEqual([
            '12/out_teleporter_32_848',
            '82/out_teleporter_144_0',
            '96/out_teleporter_32_64',
        ]);
    });

    // ⛓ RULES location-crossing — the FinalDoor's two hand rows retired: the door is a `solidBody`, and the
    // generator's general sealed-door charge carries its seals (`seedlingPlaythroughLocationCrossing.test.js`
    // holds the two exit rules byte-identical).
    it('the FinalDoor is a solidBody gated on all sixteen seals, and no hand row charges it twice', () => {
        expect(PLAYTHROUGH_ENTITY_OVERLAY.finaldoor.condition).toEqual({ seals: 16 });
        expect(PLAYTHROUGH_ENTITY_OVERLAY.finaldoor.solidBody).toMatch(/FinalDoor\.as:25-26/);
        expect(CHARGED_DOORS.filter((d) => d.level === 113)).toEqual([]);
    });

    // ⛓ RULES (B) — L82 is wired (⚖ "Lift; gate both ways"), and the logic never
    // sends a player into the LavaBoss arena unable to leave it.
    it('L82 is no longer never-enter; its arena is gated BOTH ways on the Dark Suit and a weapon', () => {
        expect(NEVER_ENTER_LEVELS).not.toContain(LAVABOSS_ARENA.level);
        // ⛓ RULES game-truth-gaps: L57 lifted too (⚖ the user, 2026-10-06), the row below; ⛓ R4b: and L69.
        expect(NEVER_ENTER_LEVELS).toEqual([]);
        expect(LAVABOSS_ARENA.condition).toEqual({ all: [{ flag: 'hasDarkSuit' }, A_WEAPON] });
        for (const door of CHARGED_DOORS.filter((d) => d.condition === LAVABOSS_ARENA.condition)) {
            expect(door.cite).toMatch(/LavaBoss\.as:53,143-165/);
        }
        // …and in the COMMITTED rules, both directions carry it; the way in by
        // L71's pit is free because its source is already behind the Dark Suit.
        const rules = JSON.parse(readFileSync(fileURLToPath(new URL(
            '../../presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
        const exitsOf = (name) => rules.regions['1'][name].exits;
        const gate = {
            rule: 'And',
            children: [
                { rule: 'Has', args: { item_name: 'Dark Suit' } },
                { rule: 'Or', children: [
                    { rule: 'Has', args: { item_name: 'Progressive Sword' } },
                    { rule: 'Has', args: { item_name: 'Ghost Spear' } },
                ] },
            ],
        };
        expect(exitsOf('level_82')).toEqual([{ name: 'level_82 -> level_96', connected_region: 'level_96', access_rule: gate }]);
        expect(exitsOf('level_96').find((e) => e.connected_region === 'level_82').access_rule).toEqual(gate);
        expect(exitsOf('level_71__r14c12').find((e) => e.connected_region === 'level_82').access_rule).toEqual({ rule: 'True_' });
        expect(JSON.stringify(exitsOf('level_71__r0c6').find((e) => e.connected_region === 'level_71__r14c12').access_rule))
            .toContain('Dark Suit');
    });

    // ⛓ RULES game-truth-gaps — L57 is wired (⚖ "lift L57 like L82"): its exit is the death-spawned mouth
    // (the manifest's `tentacle_beast_mouth`), and every connection into or out of it costs the kill.
    // rules-no-wand-kills (PROTOTYPE, variant A; ⚖ the maintainer 2026-12-16): the kill is the sword or the spear, never the wand.
    it('L57 is no longer never-enter; its arena is gated BOTH ways on the tentacle kill (sword or spear; no wand kill)', () => {
        expect(NEVER_ENTER_LEVELS).not.toContain(TENTACLE_ARENA.level);
        expect(TENTACLE_ARENA.condition).toEqual({ any: [{ flag: 'hasSword' }, { flag: 'hasSpear' }] });
        expect(DEATH_EXIT_ARENAS.map((a) => [a.level, a.namedRoom]))
            .toEqual([[57, 'tentacle_beast_mouth'], [69, 'light_boss_exit']]);
        const rules = JSON.parse(readFileSync(fileURLToPath(new URL(
            '../../presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
        const kill = { rule: 'Or', children: ['Progressive Sword', 'Ghost Spear']
            .map((item_name) => ({ rule: 'Has', args: { item_name } })) };
        const has = (rule) => JSON.stringify(rule).includes(JSON.stringify(kill));
        const R = rules.regions['1'];
        const into = Object.entries(R).flatMap(([from, r]) => r.exits.filter((e) => e.connected_region === 'level_57')
            .map((e) => ({ from, ...e })));
        expect(into.map((e) => e.from).sort()).toEqual(['level_56', 'level_58__r4c1', 'level_58__r6c5']);
        for (const e of into) expect(has(e.access_rule), e.name).toBe(true);
        expect(R.level_57.exits.map((e) => e.connected_region)).toEqual(['level_58__r4c1']);
        // ⛓ ⚖ game truth first: the mouth's landing in L58 drowns an item-less arrival too, so the R2 gate adds Swim
        expect(R.level_57.exits[0].access_rule).toEqual({ rule: 'And', children: [kill, { rule: 'Has', args: { item_name: 'Progressive Swim' } }] });
    });

    // ⛓ R4b (rules-boss-locations) — L69 is wired like L57 (⚖ 2026-10-19 "All 7 bosses"): its exit is the
    //   teleporter the last flier's death creates (the manifest's `light_boss_exit`, to L36), its way in L70's pit,
    //   and both cost the flier kill.
    it('L69 is no longer never-enter; its arena is gated BOTH ways on the flier kill (sword or spear; no wand kill)', () => {
        expect(NEVER_ENTER_LEVELS).not.toContain(LIGHTS_ARENA.level);
        expect(LIGHTS_ARENA.condition).toEqual({ any: [{ flag: 'hasSword' }, { flag: 'hasSpear' }] });
        const rules = JSON.parse(readFileSync(fileURLToPath(new URL(
            '../../presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
        const kill = { rule: 'Or', children: ['Progressive Sword', 'Ghost Spear']
            .map((item_name) => ({ rule: 'Has', args: { item_name } })) };
        const R = rules.regions['1'];
        const into = Object.entries(R).flatMap(([from, r]) => r.exits.filter((e) => e.connected_region === 'level_69')
            .map((e) => ({ from, ...e })));
        expect(into.map((e) => [e.from, e.access_rule])).toEqual([['level_70', kill]]);
        expect(R.level_69.exits.map((e) => [e.connected_region, e.access_rule])).toEqual([['level_36', kill]]);
        expect(R.level_69.locations.map((l) => [l.name, l.access_rule])).toEqual([['Level 069 - Lights', kill]]);
    });

    // ⛓ R4b — every boss row's kill is a LOCATION GUARD, read off the overlay's own rulings.
    it('guards the seven boss kills, each with its fight\'s condition', () => {
        const bosses = ['owl@L112', 'shieldspire@L19', 'times@L32', 'tentacledbeast@L57', 'totem@L43',
            'lights@L69', 'kingoffire@L82'];
        for (const id of bosses) {
            expect(locationGuard(id)?.cite, id).toBeTruthy();
            expect(locationGuard(id)?.why, id).toBeTruthy();
        }
        expect(locationGuard('totem@L43').condition).toEqual({ all: [{ flag: 'hasTotemPartsAll' }, { flag: 'hasWand' }] });
        expect(locationGuard('shieldspire@L19').condition).toEqual(PLAYTHROUGH_ENTITY_OVERLAY.shieldboss.condition);
        expect(locationGuard('owl@L112').condition).toEqual(PLAYTHROUGH_ENTITY_OVERLAY.finalboss.condition);
        expect(locationGuard('times@L32').condition).toEqual(locationGuard('fire@L32').condition);
        expect(locationGuard('tentacledbeast@L57').condition).toBe(TENTACLE_ARENA.condition);
        expect(locationGuard('lights@L69').condition).toBe(LIGHTS_ARENA.condition);
        expect(locationGuard('kingoffire@L82').condition).toBe(A_WEAPON);
        // ⛔ the WAND's own location keeps its condition: a Wand behind the Wand would self-lock vanilla placement
        expect(JSON.stringify(locationGuard('wand@L43').condition)).not.toContain('hasWand');
    });

    it('states the goal as the BLOODLESS seed and names the other ending a non-goal', () => {
        expect(COMPLETION.goal).toMatch(/bloodless/);
        expect(COMPLETION.witness).toMatch(/menu_state 2/);
        expect(COMPLETION.excludedBranch).toMatch(/Watcher\.as/);
        // ⛓ RULES watcher-event: the Watcher's talk is CARRIED (an event), no longer implied
        expect(COMPLETION.implied).toEqual([]);
        expect(COMPLETION.carried.join(' ')).toMatch(/Watcher.*flag:L114:0/);
        expect(CROSS_ROOM_PREREQUISITES.map((p) => `${p.gated}${p.gatedReads ? `(${p.gatedReads})` : ''} <- ${p.writer} ${p.verb} `
            + `{${p.flag.namedRoom ?? p.flag.room},${p.flag.tag}}`))
            .toEqual(['finaldoor <- watcher talk {watcher_text,0}', 'teleporter(ownTag) <- yeti talk {writer,1}']);
    });
});

// ⛓ tile-rules-automation-r-a5 (⚖ the maintainer 2026-11-11 "A now, C after A lands (Recommended)") — a grouped lock whose group's ONLY
// in-level opener is one in-room latching press costs that press, read off the group census, never listed. R-A4's keyed row
// for L20 is retired: the rule gives it the same condition. (R-A4's pins, re-stated for the general rule.)
describe('R-A5: a grouped lock whose only opener is one in-room press costs that press, derived', () => {
    const L20 = { type: 'lock', x: 32, y: 80, attrs: { tset: '0', tag: '1' } };
    const press = (x, y, tag, tset = '0') => ({ type: 'buttonroom', x, y, attrs: { tset, tag: String(tag), room: '-1' } });
    const ctxFor = (entities, lockFirst = [L20]) => ({ level: 20, groupOpeners: buildGroupOpeners({ levels: [{ level: 20, entities: [...lockFirst, ...entities] }] }) });
    const map = () => JSON.parse(readFileSync(fileURLToPath(new URL('./atlases/seedling-map.json', import.meta.url)), 'utf8'));

    it('no keyed table: the rule is data-driven (R-A4\'s GROUPED_LOCK_EXCEPTIONS is gone), with its provenance', () => {
        expect(OVERLAY.GROUPED_LOCK_EXCEPTIONS).toBeUndefined();
        expect(IN_ROOM_PRESS_LOCK.cite).toContain('ButtonRoom.as');
        expect(IN_ROOM_PRESS_LOCK.why).toContain('only');
    });
    it('on the delivered map: L20\'s lock@32,80 is GATED on L20 flag 4 (the ButtonRoom\'s tag), which resolves to Has(that event)', () => {
        const m = map();
        const entity = m.levels.find((l) => l.level === 20).entities.find((e) => e.type === 'lock' && e.x === 32 && e.y === 80);
        const ruled = overlayEntitySemantics(entity, base('lock'), { level: 20, groupOpeners: buildGroupOpeners(m) });
        expect(ruled.kind).toBe('gated');
        expect(ruled.condition).toEqual({ event: 'L20 flag 4: lock@32,80 cleared' });
        expect(resolveOverlayCondition(ruled.condition)).toEqual({ rule: 'Has', args: { item_name: 'L20 flag 4: lock@32,80 cleared' } });
    });
    it('on the delivered map: L40\'s six wand locks, each GATED on ITS press\'s ONE event, named after the group\'s first lock', () => {
        const m = map();
        const ctx = { level: 40, groupOpeners: buildGroupOpeners(m) };
        const ruled = m.levels.find((l) => l.level === 40).entities.filter((e) => e.type === 'wandlock')
            .map((e) => [`${e.x},${e.y}`, overlayEntitySemantics(e, base('wandlock'), ctx)])
            .filter(([, r]) => r?.kind === 'gated' && r.condition?.event).map(([at, r]) => [at, r.condition.event]).sort();
        expect(ruled).toEqual([
            ['176,208', 'L40 flag 1: wandlock@176,80 cleared'],
            ['176,80', 'L40 flag 1: wandlock@176,80 cleared'],
            ['208,128', 'L40 flag 7: wandlock@208,128 cleared'],
            ['208,144', 'L40 flag 7: wandlock@208,128 cleared'],
            ['208,160', 'L40 flag 7: wandlock@208,128 cleared'],
            ['480,560', 'L40 flag 12: wandlock@480,560 cleared'],
        ]);
    });
    it('a press with several locks: EVERY lock names the ONE event the press mints (its first lock in map order), never itself', () => {
        const A = { type: 'lock', x: 16, y: 16, attrs: { tset: '0', tag: '5' } };
        const B = { type: 'wandlock', x: 48, y: 16, attrs: { tset: '0', tag: '6' } };
        const ctx = ctxFor([press(192, 16, 4)], [A, B]);
        const names = [A, B].map((e) => overlayEntitySemantics(e, base(e.type), ctx).condition.event);
        expect(names).toEqual(['L20 flag 4: lock@16,16 cleared', 'L20 flag 4: lock@16,16 cleared']);
        // MUTANT (the predict arm's first spelling): naming the ruled lock gives B an event no press mints.
        expect(names[1]).not.toBe('L20 flag 4: wandlock@48,16 cleared');
        // the order is the MAP's: B first, B names itself
        const flipped = ctxFor([press(192, 16, 4)], [B, A]);
        expect(overlayEntitySemantics(A, base('lock'), flipped).condition.event).toBe('L20 flag 4: wandlock@48,16 cleared');
    });
    it('the tag is the PRESS\'s, not the lock\'s: a gadget press with tag 9 names flag 9', () => {
        expect(overlayEntitySemantics(L20, base('lock'), ctxFor([press(192, 16, 9)])).condition)
            .toEqual({ event: 'L20 flag 9: lock@32,80 cleared' });
    });
    it('does NOT apply (today\'s ruling stands) where the group is not one in-room press: no census, two presses, a holding Button, a rope', () => {
        expect(overlayEntitySemantics(L20, base('lock'), { level: 20 }).kind).toBe('open');
        expect(overlayEntitySemantics(L20, base('lock'), ctxFor([press(192, 16, 4), press(208, 16, 5)])).kind).toBe('open');
        expect(overlayEntitySemantics(L20, base('lock'), ctxFor([press(192, 16, 4), { type: 'button', x: 64, y: 64, attrs: { tset: '0' } }])).kind)
            .toBe('open');
        expect(overlayEntitySemantics(L20, base('lock'), ctxFor([{ type: 'rope', x: 64, y: 64, attrs: { tset: '0', tag: '2' } }])).kind).toBe('open');
        expect(inRoomPressOf(undefined)).toBeNull();
    });
    it('a RockLock IS publish-opened (it extends Activators and fades on `activate`, RockLock.as:40-46,56-66): the rule applies', () => {
        const rock = { type: 'rocklock', x: 32, y: 80, attrs: { tset: '0', tag: '1' } };
        expect(OVERLAY.isPublishOpenedLock('rocklock')).toBe(true);
        expect(overlayEntitySemantics(rock, base('rocklock'), ctxFor([press(192, 16, 4)], [rock])).condition)
            .toEqual({ event: 'L20 flag 4: rocklock@32,80 cleared' });
    });
});
