/**
 * SPHERE-ORDER-9 (session tile-primitives-sphere-order-9, ⚖ 2026-10-29 "Forced pull, rules' disc"): L80's LavaTraps on the smallest
 * compiles that have them. A LavaTrap's tongue reels the player onto its own tile across lava or a pit within 32 px, released with the
 * Dark Suit (`LavaTrap.as:22,56-90`); the rules producer prices each one as a one-way Dark Suit lift (`applyLavaTrapPulls` over
 * `lavaTrapPulls`). Its rows are walked by the world's `pulls`, so L80 is one level world — where its two crossings out of r8c1 no longer
 * share one exit cell (main walled r8c1 → r6c4 there). L78's three traps have two whose discs one step enters at once: the trap whose
 * disc the walk enters first takes it (session tile-primitives-sphere-order-10, below).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPlaythroughMaze } from '../../../../scripts/procgen/make-seedling-playthrough-maze.mjs';
import { PLAYTHROUGH_MAP, playthroughAnalyzerOptions, playthroughHandRuledGridFor, playthroughLavaTrapPulls } from '../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { seedlingLevelEntities } from '../../flashPanel/seedlingAtlasAnalysis.js';
import { deserializeMazeWorld, pullAfterMove } from '../mazeRoomEngine.js';
import { chainedPull } from '../../procgenPipeline/regionAtlasMazeProjection.js';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import { EXPLAINED_PROBLEMS } from '../../../../scripts/procgen/probe-seedling-derived-rules.mjs';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };

const ATLAS = JSON.parse(readFileSync(new URL('../../flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
const SUIT = { rule: 'Has', args: { item_name: 'Dark Suit' } };
const levelOf = (n) => (PLAYTHROUGH_MAP.levels ?? PLAYTHROUGH_MAP).find((l) => l.level === n);
const payloadOf = (rules, level) => Object.values(rules.preset_sidecars['1'])
    .find((s) => s.playable_payload?.atlas_region === level && s.playable_payload.shared_world)?.playable_payload;

describe('the analysis rows: the rules producer\'s own discs', () => {
    it('L80\'s two LavaTraps are `pull` rows carrying `lavaTrapPulls` and the Dark Suit', () => {
        const level = levelOf(80);
        const rows = seedlingLevelEntities(level, playthroughAnalyzerOptions.resolveCondition, { grid: playthroughHandRuledGridFor(level), lavaPulls: playthroughLavaTrapPulls(level) })
            .filter((r) => r.kind === 'pull');
        // entity order (the map's), the producer's sorted row-major
        expect(rows.map((r) => r.tiles[0])).toEqual([[2, 14], [5, 6]]);
        expect(rows.map((r) => ({ tiles: r.tiles, from: r.from, rule: r.rule })).reverse()).toEqual(
            playthroughLavaTrapPulls(level).map((p) => ({ tiles: [p.tile], from: p.from, rule: SUIT })));
    });
});

/**
 * The cut carries L79 too: r16c1 is L80's member L79's stairs land in, and only a member an AP crossing enters from outside is
 * priced from its own arrival. Without L79 (the preset at sphere 8.5) r16c1, r12c3 and r8c4 are entered from no root, so the
 * pulls are not exercised there — the whole-game run and this cut are where they are.
 */
describe('L80 in the maze (L71 + L79 + L80)', () => {
    const RULES = JSON.parse(buildPlaythroughMaze({ levels: ['level_71', 'level_79', 'level_80'] }).text);
    const pp = payloadOf(RULES, 'level_80');

    it('is ONE level world whose pulls are the producer\'s discs on its floor, gated on the Dark Suit', () => {
        expect(pp, 'L80 is a level world').toBeDefined();
        expect(pp.pulls.map((p) => [p.x, p.y])).toEqual([[2, 14], [5, 6]]);
        for (const p of pp.pulls) {
            const disc = playthroughLavaTrapPulls(levelOf(80)).find((q) => q.tile[0] === p.x && q.tile[1] === p.y).from;
            expect(p.from.map((c) => [c.x, c.y]).every(([x, y]) => disc.some(([dx, dy]) => dx === x && dy === y))).toBe(true);
            expect(pp.obstacleLib[p.gate]).toMatchObject({ kind: 'pull', clear_set_type: 'rule', clear_rule: SUIT });
        }
        expect(pp.pulls[0].from).toContainEqual({ x: 2, y: 16 }); // r16c1's way up, 32 px below the trap
        expect(() => deserializeMazeWorld(pp)).not.toThrow();
    });

    // ⛓ rules-k-pursuit-resume: rule K re-cuts L80 (its lavarunners' leash cuts are gated at the kill-lock arm), so the
    //   sub-regions re-key (r6c4 -> r6c5, r12c3 -> r12c4/r13c3, the trap (2,14)'s own tile r14c2) and every row that crosses a
    //   leash pays the arm beside the suit. The lift is still priced by the pull: r16c1 -> r14c2 holding the Dark Suit alone.
    // ⛓ tile-t-every-trap (⚖ the maintainer 2026-12-05 "Build: gate every trap"): rule T gates L80's discs, so the far teleporter
    //   landing's sub-region re-keys r16c1 -> r17c2 ((1,16) and (2,16) are gated now) and r8c4 and r13c3 dissolve. Every line
    //   is the same under the new name.
    // ⛓ tile-weapon-effect: K's LavaRunner cuts hold no Wand, so [Dark Suit, Wand] leaves every line that crosses one.
    it('certifies clean (main: r16c1 → r12c3, r8c1 → r6c4 and r8c4 → r6c4 "not priced")', () => {
        const regions = Object.keys(RULES.preset_sidecars['1']).filter((n) => n.startsWith('level_80'));
        const out = certifyPlaythroughMaze(RULES, HELPERS, { native: true, atlas: ATLAS, regions });
        expect(out.problems).toEqual([]);
        expect(out.accepted).toEqual([]);
        // the lift is priced by the pull: r16c1 reaches all of L80 holding the Dark Suit
        expect(out.lines).toEqual(expect.arrayContaining([
            'level_80__r17c2>level_80__r14c2=[["Dark Suit"]]',
            'level_80__r17c2>level_80__r6c5=[["Dark Suit","Ghost Spear"],["Dark Suit","Progressive Sword"],["Dark Suit","Progressive Shield","Progressive Shield"]]',
            // ⛓ rules-ap-chest-solid: the chest's own one-tile sub-region r8c1 is gone (its cell is a one-sided crossing now); the
            //   chest is bound beside its open side, r6c5, at the same price
            'level_80__r6c5@Level 080 - Chest<level_80__r17c2=[["Dark Suit","Ghost Spear"],["Dark Suit","Progressive Sword"],["Dark Suit","Progressive Shield","Progressive Shield"]]',
        ]));
    });

    it('the scripted tile definition agrees with the native engine on every line (the pulls walked by both)', () => {
        const regions = Object.keys(RULES.preset_sidecars['1']).filter((n) => n.startsWith('level_80'));
        const native = certifyPlaythroughMaze(RULES, HELPERS, { native: true, atlas: ATLAS, regions });
        const scripted = certifyPlaythroughMaze(RULES, HELPERS, { native: false, atlas: ATLAS, regions });
        expect(scripted.problems).toEqual([]);
        expect([...scripted.lines].sort()).toEqual([...native.lines].sort());
    });

    it('mutant control: a broken `pulled` helper makes the scripted arm disagree with the native one', () => {
        const regions = Object.keys(RULES.preset_sidecars['1']).filter((n) => n.startsWith('level_80'));
        const native = certifyPlaythroughMaze(RULES, HELPERS, { native: true, atlas: ATLAS, regions });
        const broken = { ...HELPERS, pulled: { ...HELPERS.pulled, body: { type: 'constant', value: false } } };
        // ⛓ rules-k-pursuit-resume: with K's re-cut the broken arm's first witness steps where the native engine refuses the
        //   move, and the certifier's native replay stops on it (`step` -> null) — the mutant is still caught, by a throw
        //   instead of a disagreeing row (main: 'r16c1 → r12c3 holding [Dark Suit]: derived false'). The native lines are the
        //   real helpers' (non-empty).
        // ⛓ rules-k-exempt-fix: K charges the step off L80's trap tile (5,6), so the broken arm's witnesses no longer step
        //   where the native engine refuses: it runs, and it is caught by DISAGREEING (the lift r16c1 -> r6c5 / r0c2 / r8c1
        //   prices [] where the native engine prices the Dark Suit and the arm) and by its own witness replay (a broken pull
        //   replays the r0c2 -> r6c5 witness to (7,6), not the trap tile (5,6)).
        // ⛓ tile-pixel-pull-disc (re-merged onto k-exempt): the pixel disc re-cuts L80's discs, so the r0c2 -> r6c5 witness is
        //   another walk and the broken pull replays it to (6,6), not (7,6). Still caught both ways: 9 lines disagree (every
        //   r16c1 row prices []), and the witness replay fails.
        expect(native.lines.length).toBeGreaterThan(0);
        const out = certifyPlaythroughMaze(RULES, broken, { native: false, atlas: ATLAS, regions });
        expect([...out.lines].sort()).not.toEqual([...native.lines].sort());
        expect(out.lines).toContain('level_80__r17c2>level_80__r6c5=[]');
        expect(native.lines.some((l) => l.startsWith('level_80__r17c2>level_80__r6c5=[["Dark Suit"'))).toBe(true);
        expect(out.problems.some((p) => /level_80__r0c2 → level_80__r6c5: witness .* replays to 6,6, not 5,6/.test(p))).toBe(true);
    });

    it('mutant control: with the pulls stripped from the world the lifts are not priced again', () => {
        const copy = structuredClone(RULES);
        delete payloadOf(copy, 'level_80').pulls;
        const regions = Object.keys(copy.preset_sidecars['1']).filter((n) => n.startsWith('level_80'));
        const out = certifyPlaythroughMaze(copy, HELPERS, { native: true, atlas: ATLAS, regions });
        // ⛓ rules-k-pursuit-resume: 6 -> 9 — K's re-cut gives r16c1 three more members past the pull (r9c5, r13c3, r14c2);
        //   the cheapest set the atlas grants is now the suit with the arm, so every row reads holding the full set.
        // ⛓ tile-maze-obstacle-memory: the full set also names L80's remembered chest; the same six rows.
        expect(out.problems).toContain('level_80__r17c2 → level_80__r14c2 holding [Dark Suit,Ghost Spear,L80 chest 1,8 open,Progressive Shield,Progressive Sword]: derived false, atlas true');
        // ⛓ rules-ap-chest-solid: 9 -> 8 — r16c1's member r8c1 (the chest's own one-tile sub-region) is gone.
        // ⛓ tile-t-every-trap: 8 -> 6 — r17c2's (was r16c1) members r8c4 and r13c3 dissolve into rule T's gated discs.
        // ⛓ rules-checker-fixes F3: the walk-in rows of this mutant world are counted apart; the six are unchanged.
        expect(out.problems.filter((p) => !p.includes('(walk-in from '))).toHaveLength(6);
    });
});

describe('chained pulls are refused by name, and no level of the whole game has one', () => {
    it('`chainedPull` names a trap standing in another\'s disc', () => {
        expect(chainedPull([{ x: 5, y: 1, from: [{ x: 3, y: 1 }] }, { x: 3, y: 1, from: [{ x: 2, y: 1 }] }]))
            .toBe('trap at (3,1) lies in the disc of trap at (5,1): chained pulls are not modelled');
        expect(chainedPull([{ x: 5, y: 1, from: [{ x: 4, y: 1 }] }, { x: 1, y: 1, from: [{ x: 2, y: 1 }] }])).toBeNull();
    });
    it('L77, L78, L80, L108: no trap lies in another\'s disc (L108\'s are 48 px apart, the disc 32)', () => {
        for (const n of [77, 78, 80, 108]) {
            const rows = playthroughLavaTrapPulls(levelOf(n)).map((p) => ({ x: p.tile[0], y: p.tile[1], from: p.from.map(([x, y]) => ({ x, y })) }));
            expect(chainedPull(rows), `L${n}`).toBeNull();
        }
    });
});

/**
 * L78 (session tile-primitives-sphere-order-10, ⚖ 2026-10-30 "First range entered"): its traps (6,5) and (9,6) both take the step
 * (8,4) → (8,5) from outside both discs. The walk enters (9,6)'s first and the game reels the player onto it
 * (`probe-seedling-l78-pull-order.mjs`), so (6,5) YIELDS that step (the producer's `yields`) and L78 is one level world with all
 * three pulls. Main dropped them by name (`pull_ambiguous_dropped`).
 * ⛓ tile-pixel-pull-disc: per pixel the discs reach their tiles' near edges, so (8,4) lies inside all three discs and the
 * races sit one step further out, by the same first-range-entered rule: (6,5) yields (8,3) → (8,4) to (9,6), (9,3) yields
 * (11,5) → (10,5) to (9,6), and (9,6) yields the lava step (7,8) → (7,7) to (6,5).
 */
describe('L78: the step into two discs goes to the disc entered first', () => {
    const RULES = JSON.parse(buildPlaythroughMaze({ levels: ['level_77', 'level_78', 'level_79'] }).text);
    const pp = payloadOf(RULES, 'level_78');
    const regions = Object.keys(RULES.preset_sidecars['1']).filter((n) => n.startsWith('level_78'));

    it('is ONE level world with its three pulls; (6,5) yields (8,3) → (8,4), (9,3) (11,5) → (10,5), (9,6) the lava step (7,8) → (7,7)', () => {
        expect(pp, 'L78 is a level world').toBeDefined();
        expect(pp.pulls.map((p) => [p.x, p.y, p.yields ?? null])).toEqual([
            [6, 5, [{ from: { x: 8, y: 3 }, to: { x: 8, y: 4 } }]], [9, 3, [{ from: { x: 11, y: 5 }, to: { x: 10, y: 5 } }]],
            [9, 6, [{ from: { x: 7, y: 8 }, to: { x: 7, y: 7 } }]],
        ]);
        const world = deserializeMazeWorld(pp);
        const suit = new Set(['Dark Suit']);
        // holding the Dark Suit, the step down from (8,3) is reeled onto (9,6), whose range the walk enters first
        expect(pullAfterMove(world, { x: 8, y: 3 }, { x: 8, y: 4 }, suit)).toEqual({ x: 9, y: 6 });
        expect(pullAfterMove(world, { x: 8, y: 3 }, { x: 8, y: 4 }, new Set())).toBeNull();
        expect(pullAfterMove(world, { x: 11, y: 5 }, { x: 10, y: 5 }, suit)).toEqual({ x: 9, y: 6 });
        // the mirror, on the lava the suit walks: (7,8) → (7,7) enters (6,5)'s range first
        expect(pullAfterMove(world, { x: 7, y: 8 }, { x: 7, y: 7 }, suit)).toEqual({ x: 6, y: 5 });
    });

    it('certifies clean, natively and scripted alike; the crossing is priced as the atlas prices it', () => {
        const native = certifyPlaythroughMaze(RULES, HELPERS, { native: true, atlas: ATLAS, regions });
        // ⛓ tile-k-arm-prime (⚖ the maintainer 2026-12-06 "Name them, keep going (Recommended)"): Rule K's ARM' drops the Wand on the
        //   two-body pinch rows into r8c8 (a per-ROW term), while the tiles keep K's per-cell Wand: exactly this one problem,
        //   and it must stay an EXPLAINED one (the derived-rules probe's EXPLAINED_PROBLEMS), never an unchecked one.
        // tile-dead-prune: that one problem was 'level_78__r0c16 → level_78__r8c8 holding [Wand]: derived true, atlas false';
        //   r8c8 was a dead sub-region (pruned), so the row and its EXPLAINED_PROBLEMS entry left together: L78 certifies with
        //   no problem at all, and no explanation names an L78 row.
        expect(native.problems).toEqual([]);
        expect(EXPLAINED_PROBLEMS.filter((x) => x.label.startsWith('level_78__'))).toEqual([]);
        expect(native.accepted).toEqual([]);
        // ⛓ rules-lavatrap-neck (rule T): (6,5)'s disc seals the L77 <-> L79 neck and only the Spear kills it from outside its
        //   reach, so the Sword arm leaves the crossing both ways (was [["Dark Suit"],["Ghost Spear"],["Progressive Sword"]]).
        // ⛓ rules-k-pursuit-resume (rule K + (b)): the neck also crosses the lavarunners' leash cuts, so the suit pays the
        //   kill-lock arm beside T's gate (was [["Dark Suit"],["Ghost Spear"]]); the Spear pays both. And with the line-cut
        //   pull disc the one-cell r6c11 derives from r0c16 without the suit (the pull-disc nit, resolved).
        // ⛓ tile-weapon-effect: the LavaRunners' arm has no Wand, so [Dark Suit, Wand] leaves both neck rows.
        // tile-dead-prune: the r0c16 -> r6c11 row (the pull-disc nit) left with r6c11, a dead sub-region (pruned); L78 keeps
        //   r0c2 / r0c16 / r4c2, and the neck rows above are unchanged.
        expect([...regions].sort()).toEqual(['level_78__r0c16', 'level_78__r0c2', 'level_78__r4c2']);
        expect(native.lines).toEqual(expect.arrayContaining([
            'level_78__r0c2>level_78__r0c16=[["Ghost Spear"],["Dark Suit","Progressive Sword"],["Dark Suit","Progressive Shield","Progressive Shield"]]',
            'level_78__r0c16>level_78__r0c2=[["Ghost Spear"],["Dark Suit","Progressive Sword"],["Dark Suit","Progressive Shield","Progressive Shield"]]',
        ]));
        const scripted = certifyPlaythroughMaze(RULES, HELPERS, { native: false, atlas: ATLAS, regions });
        expect(scripted.problems).toEqual([]);
        expect([...scripted.lines].sort()).toEqual([...native.lines].sort());
    });

    it('mutant control: without the yield the step is unsettled again and the pulls are dropped by name', () => {
        const notes = (buildPlaythroughMaze({ levels: ['level_78'] }).report.maze_notes ?? [])
            .filter((n) => n.region_id === 'level_78' && /^pull_/.test(n.kind));
        expect(notes).toEqual([]);
        const world = structuredClone(pp);
        delete world.pulls.find((p) => p.x === 6 && p.y === 5).yields;
        expect(() => deserializeMazeWorld(world)).toThrow(/traps at \(6,5\) and \(9,6\) both grab a step from 8,3 into 8,4/);
    });
});
