/**
 * ⛓ hammer-owl (⚖ the maintainer 2027-01-01, option A) — THE OWL (L112) IS FOUGHT BY A PREPARED PLAN.
 *
 * Every solve is asked as the JS runtime's build (`JS_RUNTIME_MODEL_CAPABILITIES`, `bossdraws` included) from L111's
 * arrival, with the page's own fork. The recipes' source tapes are the ones the game judged
 * (`fidelityP4hWitness.test.js`).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withContactFidelity } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { JS_RUNTIME_MODEL_CAPABILITIES, P4G_CAPABILITIES } from './modelBuild.js';
import { OWL_RECIPES, OWL_WEAPONS, owlRecipeKeys, owlRecipeOf } from './owlRecipes.js';
import { SolverRefusal, solveSegment } from './solverBot.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = atlasLevelSource();
const tapeOf = (weapon) => JSON.parse(readFileSync(join(HERE, `fixtures/p4h-owl-plans/det-owl-${weapon}-A.json`), 'utf8'));
const EXIT = { kind: 'reach-exit', exit: { x: 112, y: 0 } };
const KILL = { kind: 'clear-tag', tag: { level: 112, tag: 0 }, at: { x: 64, y: 96 }, obstacle: 'finalboss@64,96' };

function solve(items, goals, { seed = 1, idle = 1, equips = [], capabilities = JS_RUNTIME_MODEL_CAPABILITIES } = {}) {
    const tape = { ...tapeOf('sword'), inputs: [], tick_count: 0, equips,
        grants: items.length ? [{ level: 112, items }] : [], rng: { seed, split: true } };
    const staging = stagingFromTape(parseTape(JSON.stringify(tape)));
    const make = () => createRunForStaging(staging, SRC, { capabilities, scratchPersistence: true });
    // The staged weapon is granted on the first tick, so every solve starts after `idle` >= 1 of them.
    const arrived = () => {
        const r = make();
        for (let i = 0; i < idle; i += 1) r.advance(new Set());
        return r;
    };
    const run = arrived();
    const prefix = Array.from({ length: idle }, () => new Set());
    let out = null;
    let refusal = null;
    try {
        out = solveSegment({ run, goals, name: 'owl', boot: staging.boot, prefix, forkRun: make });
    } catch (e) {
        if (!(e instanceof SolverRefusal)) throw e;
        refusal = e.message;
    }
    return { run, out, refusal, hits: run.ledger('playerHits').length, verbs: (out?.records ?? []).map((r) => r.verb),
        cleared: run.ledger('earnedClears').map((c) => `${c.level}:${c.tag}`) };
}

describe('the recipes are the witnessed tapes\' own keys', () => {
    it.each(Object.keys(OWL_RECIPES))('%s: every tick up to the walk out', (weapon) => {
        const tape = parseTape(JSON.stringify(tapeOf(weapon)));
        const keys = owlRecipeKeys(OWL_RECIPES[weapon]);
        expect(keys.length).toBeLessThan(tape.tick_count);
        expect(keys.map((k) => [...k].sort())).toEqual(keys.map((_, t) => [...heldKeysAt(tape, t)].sort()));
    });
});

describe('the solver fights him on the JS runtime\'s build', () => {
    it.each([
        ['the Sword', ['sword'], 'sword', 'sword'],
        ['the Ghost Spear alone', ['spear'], 'spear', 'spear'],
        ['the Ghost Sword without a Shield', ['sword', 'spear', 'ghostsword'], 'ghostsword', 'ghostsword'],
        ...[['Shield', ['shield'], 'shield'], ['Dark Shield', ['shield', 'darkshield'], 'darkshield']].flatMap(([name, held, plan]) => [
            [`the Sword and the ${name}`, ['sword', ...held], 'sword', plan],
            [`the Ghost Spear and the ${name}`, ['spear', ...held], 'spear', plan],
            [`the Ghost Sword and the ${name}`, ['sword', 'spear', 'ghostsword', ...held], 'ghostsword', plan],
        ]),
        ['the Ghost Sword, with both shields, the suit, the feather, the wands and Fire',
            ['sword', 'darksword', 'spear', 'ghostsword', 'shield', 'darkshield', 'darksuit', 'feather', 'wand', 'fire'],
            'ghostsword', 'darkshield'],
    ])('%s: no hit, both flags, and the walk leaves into L113', (_, items, weapon, recipe) => {
        const r = solve(items, [EXIT]);
        expect(r.refusal).toBe(null);
        expect(r.run.level).toBe(113);
        expect(r.hits).toBe(0);
        expect(r.cleared).toEqual(expect.arrayContaining(['112:0', '112:1']));
        const rec = r.out.records.find((x) => x.verb === 'owl');
        expect(rec.target).toBe('finalboss@64,96');
        expect([rec.weapon, rec.recipe]).toEqual([weapon, recipe]);
    }, 120000);

    it.each([['the Sword', ['sword']], ['with the Shield', ['sword', 'shield']], ['with the Dark Shield', ['sword', 'shield', 'darkshield']]])(
        'another seed and a late start are the same fight: %s', (_, items) => {
            const r = solve(items, [EXIT], { seed: 99, idle: 40 });
            expect([r.refusal, r.run.level, r.hits]).toEqual([null, 113, 0]);
        }, 120000);

    it('the Shield does the pushing: his rows are the Shield\'s, and each of the three lava hits follows one', () => {
        for (const items of [['sword', 'shield'], ['sword', 'shield', 'darkshield']]) {
            const r = solve(items, [EXIT]);
            const pushed = r.run.ledger('shieldBumps').filter((b) => b.family === 'owl' && b.shoved).map((b) => b.t);
            const lava = r.run.finalBossLava.map((l) => l.t);
            expect(r.run.finalBossShoves.filter((h) => h.landed)).toEqual([]);
            expect(lava).toHaveLength(3);
            lava.forEach((t, i) => expect(pushed.some((p) => p < t && p > (lava[i - 1] ?? 0))).toBe(true));
        }
    }, 120000);

    it('the plan is the Shield\'s where one is held, whatever the weapon', () => {
        for (const weapon of OWL_WEAPONS) {
            expect([owlRecipeOf(weapon, {}), owlRecipeOf(weapon, { hasShield: true }), owlRecipeOf(weapon, { hasShield: true, hasDarkShield: true })])
                .toEqual([weapon, 'shield', 'darkshield']);
        }
    });

    it('with the push switched off the weapon\'s plan is played, as before', () => withContactFidelity({ owlShieldBump: false }, () => {
        const r = solve(['sword', 'shield'], [EXIT]);
        expect([r.refusal, r.run.level, r.hits, r.out.records.find((x) => x.verb === 'owl').recipe]).toEqual([null, 113, 0, 'sword']);
    }), 120000);

    it('his own report as the goal (the page\'s location)', () => {
        const r = solve(['sword'], [KILL]);
        expect([r.refusal, r.hits]).toEqual([null, 0]);
        expect(r.cleared).toContain('112:0');
    }, 120000);
});

describe('it refuses before the first key', () => {
    it('with neither weapon', () => {
        const r = solve(['shield', 'wand'], [EXIT]);
        expect(r.refusal).toMatch(/need a sword or the Ghost Spear/);
        expect(r.run.ticksCompleted).toBe(1);
    }, 120000);
    it('where the trial takes a hit (p4g\'s seeded rocks): nothing is played on the run', () => {
        const r = solve(['sword'], [EXIT], { capabilities: [...P4G_CAPABILITIES, 'apchest'] });
        expect(r.refusal).toMatch(/does not win here without a hit/);
        expect([r.run.ticksCompleted, r.hits]).toEqual([1, 0]);
    }, 120000);
    it('OFF: the old refusal, by the door\'s gate', () => withContactFidelity({ owlBossFight: false }, () => {
        expect(solve(['sword'], [EXIT]).refusal).toMatch(/ENCOUNTER-GATE \(rocklock@112,16\)/);
    }), 120000);
});
