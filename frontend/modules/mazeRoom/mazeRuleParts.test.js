/**
 * lab-and-or-args (⚖ the maintainer 2026-12-24, option A) — an And or Or with its parts under `args` is the same rule to
 * the maze lab as one with them under `children`: when it is committed, and in every export. Through the real set
 * adapter, `rulesJsonOf`, a world's bindings and `compileRegionAtlas`.
 *
 * ⛓ EVERY CLAIM NAMES ITS MUTANT.
 */
import { describe, expect, it } from 'vitest';

import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { emptyWorld } from '../procgenCore/worldDocument.js';
import { worldRecord } from '../procgenCore/worldSetAdapter.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { MAZE_CONDITION_DEPS, deriveExportAtlasOf, emptyMazeOverlay, mazeGridFor, rulesJsonOf } from './mazeAtlasDerivation.js';
import { handRuleShapeErrors, handRuleStampKey, savedStartsOf, stampHandRules } from './mazeHandRule.js';
import { HAND_RULE_FIXTURES, oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { FULL_CHECK_OPTIONS, handRuleDraftAt, roomVerdictOf, withHandRule } from './mazeHandRuleTool.js';
import { handRuleVerdictsOf } from './mazeHandRuleWorker.js';
import { armOf, membersContextOf } from './mazeLibraryMembers.js';
import { partsAsChildren } from './mazeRuleParts.js';
import { createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { worldAllMazeRulesJson } from './mazeSetLab.js';

const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const [P, B, C] = ['P', 'B', 'C'].map(has);
const ch = (rule, ...children) => ({ rule, children });
const ar = (rule, ...rules) => ({ rule, args: { rules } });
const json = JSON.stringify;
const rulesSchema = loadRulesSchema();

/** A small generator with a fixed start, so a red run can be run again. */
function randomFrom(seed) {
    let s = seed;
    return (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
}
const ITEMS = ['P', 'B', 'C', 'D'];
const randomRule = (rnd, depth) => (depth === 0 || rnd(4) === 0 ? has(ITEMS[rnd(ITEMS.length)])
    : ch(rnd(2) ? 'And' : 'Or', ...Array.from({ length: 1 + rnd(3) }, () => randomRule(rnd, depth - 1))));
/** The same rule, about half of its And and Or nodes with their parts under `args`. */
const respelt = (rnd, rule) => {
    if (!rule.children) return rule;
    const parts = rule.children.map((c) => respelt(rnd, c));
    return rnd(2) ? ar(rule.rule, ...parts) : ch(rule.rule, ...parts);
};

describe('partsAsChildren', () => {
    /** ⛔ MUTANT: the parts are moved without looking into them. */
    it('moves the parts at any depth, also under other rule kinds', () => {
        expect(partsAsChildren(ch('Or', P, ar('Or', B, ar('And', C, P))))).toEqual(ch('Or', P, ch('Or', B, ch('And', C, P))));
        expect(partsAsChildren({ rule: 'AtLeast', count: 1, children: [ar('Or', B, C)] })).toEqual({ rule: 'AtLeast', count: 1, children: [ch('Or', B, C)] });
        expect(partsAsChildren({ rule: 'Not', args: { condition: ar('Or', B) } })).toEqual({ rule: 'Not', args: { condition: ch('Or', B) } });
    });
    /** ⛔ MUTANT: `children` win. */
    it('`args.rules` wins where a rule has both, as in the evaluator; whatever else it holds stays', () => {
        const both = { rule: 'Or', args: { rules: [B], note: 1 }, children: [C], options: [] };
        expect(partsAsChildren(both)).toEqual({ rule: 'Or', args: { note: 1 }, children: [B], options: [] });
        for (const held of ['B', 'C']) {
            expect(evaluateRuleAgainstInventory(partsAsChildren(both), new Set([held]))).toBe(evaluateRuleAgainstInventory(both, new Set([held])));
        }
    });
    /** ⛔ MUTANT: a copy is always made. */
    it('gives back the same object when nothing changes, and changes only the way to what does', () => {
        const [plain, other] = [{ a: [ch('Or', P, B), null, 3] }, { rule: 'AtLeast', args: { rules: [P, B], count: 1 } }];
        expect(partsAsChildren(plain)).toBe(plain);
        expect(partsAsChildren(other)).toBe(other);
        const mixed = { plain, rule: ar('Or', B) };
        const before = json(mixed);
        expect(partsAsChildren(mixed).plain).toBe(plain);
        expect(json(mixed)).toBe(before);
    });
    it('random rules mean what they meant', () => {
        const rnd = randomFrom(7);
        for (let n = 0; n < 200; n += 1) {
            const rule = randomRule(rnd, 3);
            const typed = respelt(rnd, rule);
            expect(partsAsChildren(typed)).toEqual(rule);
            const held = new Set(ITEMS.filter(() => rnd(2)));
            expect(evaluateRuleAgainstInventory(typed, held)).toBe(evaluateRuleAgainstInventory(rule, held));
        }
    });
});

const CORRIDOR = {
    width: 3, height: 3, tiles: [1, 1, 1, 0, 0, 0, 1, 1, 1], entrance: { x: 0, y: 1 },
    exits: [{ exit_id: 'out', x: 2, y: 1, side: 'E' }], obstacles: [], items: [], obstacleLib: {},
};
/** `W i . e . E`: exit west, the item, floor, the entrance, floor, exit east. */
const ROOM = {
    width: 6, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 3, y: 1 },
    exits: [{ exit_id: 'west', x: 0, y: 1, side: 'W' }, { exit_id: 'east', x: 5, y: 1, side: 'E' }],
    obstacles: [], items: [{ x: 1, y: 1, id: 'i' }], obstacleLib: {},
};
/** The room behind a rule lock on its way west. */
const locked = (clear_rule) => ({ ...ROOM, obstacles: [{ x: 2, y: 1, id: 'k' }], obstacleLib: { k: { id: 'k', name: 'k', clear_set_type: 'rule', clear_rule } } });
/** The room as the first of a set, each exit linked to a corridor of its own; its item marked `loc0`. */
function setOf(room, rules = {}) {
    const one = (id, payload) => oneRoomLibrary(id, payload).entries[0];
    return {
        library: stampLibraryIdentity({ ...oneRoomLibrary('r', room), entries: [one('r', room), ...room.exits.map((_, i) => one(`n${i}`, CORRIDOR))] }),
        overlay: {
            ...emptyMazeOverlay(), start: 0,
            rooms: { 0: { locations: [{ item: 0, name: 'loc0', vanilla_item: 'Y' }], rules } },
            links: room.exits.map((x, i) => ({ from: [i + 1, 'out'], to: [0, x.exit_id], one_way: false })),
        },
    };
}
const ctx = membersContextOf({ atlasSchema: loadAtlasSchema(), rulesSchema });
/** What the set exports by each of the three doors, the names that hash its bytes left out. */
function filesOf(set) {
    const { library, overlay } = set;
    const record = worldRecord(emptyWorld([{ id: 'mz', kind: 'region-library', overlay, substrate: 'maze', doc_id: library.library_id }]), { mz: library });
    const { session, deps, parts, bindings } = armOf(record, ctx);
    const mazeProjection = { ...MAZE_CONDITION_DEPS, gridFor: (r) => mazeGridFor(library.entries[r.map_ref].payload, { room: r.region_id }) };
    const pick = ({ rules, report }) => json([rules.regions, rules.preset_sidecars, report.maze_notes]);
    return {
        set: pick(rulesJsonOf({ record: () => set }, {}, { compileRegionAtlas })),
        world: pick(bindings.adapterFns.rulesJsonOf(session, deps, { compileRegionAtlas })),
        'all-maze': pick(worldAllMazeRulesJson(session, deps, { parts, compileRegionAtlas, gameName: 'w', mazeProjection })),
    };
}
const setFile = (set) => rulesJsonOf({ record: () => set }, {}, { compileRegionAtlas });
const west = (set) => setFile(set).rules.regions['1'].r.exits.map((e) => e.access_rule).find((r) => r !== undefined && r.rule !== 'True_');

describe('a loaded set exports the same rules in both spellings', () => {
    /** ⛔ MUTANTS: `derivationViewOf` without the rewrite; `deriveAtlasOf` that doesn't read through it (the world and the all-maze file). */
    it('And or Or, on the exit or on the check before it, whole or inside a bigger rule: set, world and all-maze', () => {
        let seen = 0;
        for (const kind of ['And', 'Or']) {
            for (const parts of [[B, C], [P, B]]) {
                for (const [typed, plain] of [
                    [ar(kind, ...parts), ch(kind, ...parts)],
                    [ch('Or', P, ar(kind, ...parts)), ch('Or', P, ch(kind, ...parts))],
                    [ar('And', P, ar(kind, ...parts)), ch('And', P, ch(kind, ...parts))],
                ]) {
                    for (const [exit, check] of [[(r) => r, () => P], [() => P, (r) => r]]) {
                        const at = (r) => setOf(ROOM, { 'exit:west': exit(r), 'loc:loc0': check(r) });
                        expect(filesOf(at(typed)), json(typed)).toEqual(filesOf(at(plain)));
                        seen += 1;
                    }
                }
            }
        }
        expect(seen).toBeGreaterThan(0);
    });

    /** The exit the maintainer was shown. ⛔ MUTANT: the parts are moved without looking into them. */
    it('"Lamp, or (Rope or Bow)" behind a check that needs Lamp: Rope alone does not open it', () => {
        const [Lamp, Rope, Bow] = ['Lamp', 'Rope', 'Bow'].map(has);
        const rule = west(setOf(ROOM, { 'exit:west': ch('Or', Lamp, ar('Or', Rope, Bow)), 'loc:loc0': Lamp }));
        expect(evaluateRuleAgainstInventory(rule, new Set(['Rope']))).toBe(false);
        expect(evaluateRuleAgainstInventory(rule, new Set(['Lamp']))).toBe(true);
        expect(json(rule)).not.toContain('"rules"');
    });

    it('random rules on an exit, a check and a lock, half of them respelt at random depths', () => {
        const rnd = randomFrom(11);
        for (let n = 0; n < 60; n += 1) {
            const [exit, check, lock] = [0, 1, 2].map(() => randomRule(rnd, 3));
            const at = (f) => setOf(locked(f(lock)), { 'exit:west': f(exit), 'loc:loc0': f(check) });
            const file = (set) => { const { rules, report } = setFile(set); return json([rules.regions, rules.preset_sidecars, report.maze_notes]); };
            expect(file(at((r) => respelt(rnd, r))), `rule ${n}`).toBe(file(at((r) => r)));
        }
    });
});

/** The always-armed trap room; no rule that can hold is safe there. */
const trap = (rule) => { const p = structuredClone(HAND_RULE_FIXTURES.trap_shield_looser.payload); p.hand_rules[0].rule = rule; return p; };
const recordOf = (payload) => ({ library: oneRoomLibrary('t', payload), overlay: emptyMazeOverlay() });
const verdictOf = (payload, options = {}) => deriveExportAtlasOf(recordOf(payload), {}, options).derivation.handRules
    .map(({ verdict, source }) => [verdict, source]);
const [WRONG, RIGHT] = [ar, ch].map((f) => f('Or', has('Lamp'), has('Rope')));

describe('a hand rule in a loaded room', () => {
    /** ⛔ MUTANT: `derivationViewOf` rewrites the overlay's rules and not the rooms'. */
    it('is judged as with `children`, and carried so into the file', () => {
        expect(verdictOf(trap(WRONG))).toEqual([['looser', 'export']]);
        expect(verdictOf(trap(ch('Or', { rule: 'False_' }, ar('Or', has('Lamp')))))).toEqual([['looser', 'export']]);
        expect(json(deriveExportAtlasOf(recordOf(trap(WRONG))).atlas.regions)).toBe(json(deriveExportAtlasOf(recordOf(trap(RIGHT))).atlas.regions));
    });

    /** What main's Full check saved for it. ⛔ MUTANT: the rewrite comes after the saved verdict is looked up. */
    it('a wrong "verified" a Full check saved does not count any more', () => {
        const payload = trap(WRONG);
        const saved = stampHandRules(payload, { verdict: 'verified', detail: 'x', starts: savedStartsOf({ starts: [payload.entrance], unknown: null }) });
        expect(saved.hand_rules[0].checked.key).toBe(handRuleStampKey(payload));
        expect(verdictOf(saved)).toEqual([['looser', 'export']]);
        // …while a right one saved for the same room still does: the row above is about the spelling
        const right = trap({ rule: 'False_' });
        expect(verdictOf(stampHandRules(right, { verdict: 'verified', detail: 'x', starts: savedStartsOf({ starts: [right.entrance], unknown: null }) })))
            .toEqual([['verified', 'stamp']]);
    });

    /** As `mazeLabView.fullCheck` saves it (the in-app row presses the button). */
    it('a Full check of it counts at the next export, saved into the room as the export reads it', () => {
        const payload = trap(WRONG);
        const verdict = roomVerdictOf(handRuleVerdictsOf(recordOf(payload), FULL_CHECK_OPTIONS), 0);
        expect(verdict.verdict).toBe('looser');
        expect(verdictOf(stampHandRules(partsAsChildren(payload), verdict))).toEqual([['looser', 'stamp']]);
        expect(verdictOf(stampHandRules(payload, verdict))).toEqual([['looser', 'export']]);
    });

    it('a rule kind a hand rule may not use is refused under `args` too, in the same words', () => {
        const refusal = (f) => deriveExportAtlasOf(recordOf(trap(f('And', { rule: 'Compare' })))).derivation.refused?.message;
        expect(refusal(ar)).toContain('uses Compare; a hand rule may only use');
        expect(refusal(ar)).toBe(refusal(ch));
    });
});

describe('a rule committed in the lab', () => {
    /** ⛔ MUTANT: `setAccessRule` stores what was typed. */
    it('the rule box: the set holds `children`, and the same text again is no second edit', () => {
        const op = { op: 'set-access-rule', room: 0, target: 'exit:west', rule: ch('Or', P, ar('Or', B, C)) };
        const session = createSetSession(createMazeSetAdapter({ rulesSchema }), setOf(ROOM));
        expect(session.apply(op).ok).toBe(true);
        expect(session.record().overlay.rooms[0].rules).toEqual({ 'exit:west': ch('Or', P, ch('Or', B, C)) });
        const once = session.ops().length;
        session.apply(op);
        expect(session.ops().length).toBe(once);
    });

    /** ⛔ MUTANT: `withHandRule` stores what was typed: the kind hidden in it is not seen. */
    it('the hand rule form: the room holds `children`, and a hidden rule kind is refused at Save', () => {
        const save = (rule) => withHandRule(trap(P), { ...trap(P).hand_rules[0], rule });
        expect(save(WRONG).hand_rules[0].rule).toEqual(RIGHT);
        expect(handRuleShapeErrors(save(WRONG))).toEqual([]);
        expect(handRuleShapeErrors(save(ar('And', { rule: 'Compare' })))).toEqual(handRuleShapeErrors(save(ch('And', { rule: 'Compare' }))));
        expect(handRuleShapeErrors(save(ar('And', { rule: 'Compare' }))).join()).toContain('uses Compare');
    });

    /** ⛔ MUTANT: `handRuleDraftAt` hands over the rule as loaded: the form shows an Or with nothing in it. */
    it('the hand rule form opens a loaded rule with its parts under `children`', () => {
        const { x, y } = trap(WRONG).hand_rules[0].at;
        expect(handRuleDraftAt(trap(WRONG), x, y)).toMatchObject({ isNew: false, draft: { rule: RIGHT } });
    });
});
