/**
 * seedlingDemo/hammerDyingWait.test — ⛓⛓ SEEDLING HAMMER-PHASE DYING-WAIT (`DYING_BODY_WAIT`, OFF): the Bot stands still
 * until a dying body is gone before it takes a pickup without text. ⚖ The maintainer 2026-12-31 ("I also want to do the
 * repair"), to: "The Bot would wait until the dying enemy is gone."
 *
 * The workload (`fixtures/hammer-dying-wait/puncher-at-totem-part.json`): Level 40 of the original map, driven by the
 * Bot's own keys through the fight with the puncher beside a Totem Part. The solve starts from there and is asked for the
 * Totem Part alone, once from the killing blow (the die animation runs, `dying`) and once from the fade (`destroy`).
 */
import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import { CHASERS, deathTicks } from './chasers.js';
import { withContactFidelity } from './contactFidelity.js';
import { removalTicksAfterHit } from './enemyDamage.js';
import { atlasLevelSource } from './levelSource.js';
import {
    DYING_BODY_WAIT, DYING_BODY_WAIT_COUNTS, DYING_BODY_WAIT_DEFAULT, SolverRefusal, ceremonyBesideLiveBody,
    dyingBodyWaitCap, solveSegment, withDyingBodyWait,
} from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { withStrategySwitch } from './strategySwitch.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';

const FIX = JSON.parse(readFileSync(new URL('./fixtures/hammer-dying-wait/puncher-at-totem-part.json', import.meta.url), 'utf8'));
const ALL_KEYS = FIX.keys.flatMap(([held, n]) => Array.from({ length: n }, () => new Set(held ? held.split('+') : [])));
const levelSource = atlasLevelSource();
const staging = solveStaging(stagingFromTape(parseTape(JSON.stringify(FIX.boot))));
const fresh = () => createRunForStaging(staging, levelSource);
const dead = (c) => c.dying || c.destroy;
const deadIds = (run) => run.entities('chasers').filter(dead).map((c) => c.id);

/** The body still dying at the prefix's end, and the ticks after which it was first dying (`blow`) and first fading (`fade`). */
const at = {};
beforeAll(() => {
    const run = fresh();
    const seen = new Map();
    ALL_KEYS.forEach((held, t) => {
        run.advance(held);
        for (const c of run.entities('chasers').filter(dead)) {
            const row = seen.get(c.id) ?? seen.set(c.id, {}).get(c.id);
            if (c.destroy) row.fade ??= t + 1; else row.blow ??= t + 1;
        }
    });
    const [id] = deadIds(run);
    Object.assign(at, { id, ...seen.get(id) });
}, 60_000);

/** The Totem Part asked for after `ticks` of the prefix: the plan past the prefix, driven on a fresh run, or the refusal. */
function solve({ ticks, on, fork = true, wrap = (r) => r, ...opts }) {
    Object.assign(DYING_BODY_WAIT_COUNTS, { asked: 0, kept: [], refused: [] });
    return withDyingBodyWait(on, () => {
        const prefix = ALL_KEYS.slice(0, ticks);
        const run = fresh();
        for (const held of prefix) run.advance(held);
        const counts = () => structuredClone(DYING_BODY_WAIT_COUNTS);
        try {
            const out = solveSegment({ run: wrap(run), goals: [FIX.goal], name: 'dying-wait', boot: staging.boot, prefix,
                dashMode: 'all', ...(fork ? { forkRun: fresh } : {}), ...opts });
            const plan = out.perTick.slice(ticks);
            const played = fresh();
            for (const held of prefix) played.advance(held);
            const hits = played.playerHits.length;
            const pickups = played.ceremonyStarts.length;
            const present = []; // is the body still in the room, after each tick of the plan?
            for (const held of plan) {
                played.advance(new Set(held));
                present.push(played.entities('chasers').some((c) => c.id === at.id));
            }
            return { solved: true, plan, present, hits: played.playerHits.length - hits, deaths: played.playerDeaths.length,
                pickups: played.ceremonyStarts.slice(pickups).map((c) => c.tag), rows: out.trace ?? [], ...counts() };
        } catch (e) {
            if (!(e instanceof SolverRefusal)) throw e;
            return { solved: false, message: e.message, spent: (e.perTick?.length ?? ticks) - ticks, ...counts() };
        }
    });
}

describe('hammer-phase DYING-WAIT — the switch', () => {
    it('ships OFF, read from its env name, which the solver-env channel carries; the wrapper restores', () => {
        expect(DYING_BODY_WAIT_DEFAULT).toBe(false);
        expect(DYING_BODY_WAIT.enabled).toBe(globalThis.process?.env?.SEEDLING_DYING_BODY_WAIT === '1');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_DYING_BODY_WAIT');
        const was = DYING_BODY_WAIT.enabled;
        expect(withDyingBodyWait(true, () => DYING_BODY_WAIT.enabled)).toBe(true);
        expect(withDyingBodyWait(false, () => DYING_BODY_WAIT.enabled)).toBe(false);
        expect(DYING_BODY_WAIT.enabled).toBe(was);
    });
});

describe('hammer-phase DYING-WAIT — what is waited for, and for how long', () => {
    const run = (...chasers) => ({ entities: () => chasers });
    const body = (tag, state) => ({ id: `${tag}@1`, tag, dying: false, destroy: false, ...state });
    const source = (tag, dying = true) => ({ kind: 'chaser', id: `${tag}@1`, ...(dying ? { dying: true } : {}) });
    const removalOf = (tag) => {
        try { return removalTicksAfterHit(CHASERS[tag].as3 ?? null, deathTicks(tag)); } catch { return undefined; }
    };

    it('the cap covers the body\'s whole removal (animation and fade) in either state, the longest body\'s for several', () => {
        const puncher = dyingBodyWaitCap(run(body('puncher', { dying: true })), [source('puncher')]);
        expect(puncher).toBeGreaterThan(removalTicksAfterHit('Puncher', deathTicks('puncher')));
        expect(dyingBodyWaitCap(run(body('puncher', { dying: true, destroy: true })), [source('puncher')])).toBe(puncher);
        const soldier = dyingBodyWaitCap(run(body('bobsoldier', { destroy: true })), [source('bobsoldier')]);
        expect(soldier).toBeGreaterThan(0);
        expect(soldier).toBeLessThan(puncher); // no die animation: the fade alone
        const both = [source('bobsoldier'), source('puncher')];
        for (const sources of [both, both.toReversed()]) {
            expect(dyingBodyWaitCap(run(body('bobsoldier', { destroy: true }), body('puncher', { dying: true })), sources)).toBe(puncher);
        }
    });

    it('not asked: no source, a source that is not a dying body\'s, a body alive in the run now, a body already gone', () => {
        const dying = run(body('puncher', { dying: true }), body('bob', {}));
        expect(dyingBodyWaitCap(dying, [])).toBeNull();
        expect(dyingBodyWaitCap(dying, [source('puncher'), source('bob', false)])).toBeNull();
        expect(dyingBodyWaitCap(dying, [source('puncher'), source('bob')])).toBeNull();
        // one other danger among them is enough, whatever state its body is in
        expect(dyingBodyWaitCap(run(body('puncher', { dying: true }), body('bob', { dying: true })),
            [source('puncher'), source('bob', false)])).toBeNull();
        expect(dyingBodyWaitCap(run(body('puncher', { dying: true, removed: true })), [source('puncher')])).toBeNull();
        expect(dyingBodyWaitCap(run(), [source('puncher')])).toBeNull();
    });

    it('a class whose removal nobody has read is "not asked", never an error; every class it knows has a cap', () => {
        expect(() => removalTicksAfterHit(null)).toThrow();
        expect(dyingBodyWaitCap(run(body('nosuchbody', { dying: true })), [source('nosuchbody')])).toBeNull();
        for (const tag of Object.keys(CHASERS)) {
            const cap = dyingBodyWaitCap(run(body(tag, { dying: true })), [source(tag)]);
            const removal = removalOf(tag);
            if (Number.isInteger(cap)) expect(cap).toBeGreaterThan(removal ?? 0);
            else expect(cap).toBeNull();
        }
    });

    it('the walk\'s price marks a dying body\'s source and not an i-framed live one\'s', () => withContactFidelity({ ceremonyShove: false }, () => {
        const sample = (b) => ({ x: 0, y: 0, tick: 0, chasers: [{ id: 'puncher@1', tag: 'puncher', x: 500, y: 500, ...b }] });
        const marks = (b) => ceremonyBesideLiveBody({ world: { pickups: [] }, entities: () => [] }, sample(b)).sources
            .map((s) => s.dying);
        expect(marks({ dying: true })).toEqual([true]);
        expect(marks({ destroy: true, hitsTimer: 5 })).toEqual([true]);
        expect(marks({ dyingAt: 3 })).toEqual([true]);
        expect(marks({ hitsTimer: 5 })).toEqual([undefined]);
    }));
});

describe('hammer-phase DYING-WAIT — the Totem Part beside the dying puncher', () => {
    it('the workload holds both states of the dying body, and the player unhurt', () => {
        expect(at.blow).toBeLessThan(at.fade);
        const run = fresh();
        for (const held of ALL_KEYS.slice(0, at.blow)) run.advance(held);
        expect(deadIds(run)).toEqual([at.id]);
        expect(run.playerHits.length).toBe(0);
    }, 60_000);

    it.each(['blow', 'fade'])('from the %s — OFF: refused for the dying body, the arm unnamed; ON: still until the body '
        + 'is gone and not a tick longer, then the pickup, hitless', (state) => {
        const off = solve({ ticks: at[state], on: false });
        expect([off.solved, off.asked, off.kept, off.refused]).toEqual([false, 0, [], []]);
        expect(off.message).toContain(`would start while ${at.id} is DYING`);
        expect(off.message).not.toContain('DYING_BODY_WAIT');

        const on = solve({ ticks: at[state], on: true });
        expect([on.solved, on.hits, on.deaths, on.pickups]).toEqual([true, 0, 0, ['totempart']]);
        expect([on.asked, on.kept.length, on.refused]).toEqual([1, 1, []]);
        const { ticks, cap, others } = on.kept[0];
        expect(others).toEqual([]);
        expect(ticks).toBeGreaterThan(0);
        expect(ticks).toBeLessThanOrEqual(cap);
        expect(on.plan.slice(0, ticks).every((held) => [...held].length === 0)).toBe(true);
        expect(on.present[ticks - 1]).toBe(false);
        expect(on.present[ticks - 2]).toBe(true);
    }, 120_000);

    it('ON, a deadline inside the wait: rewound to the start tick, and the refusal says so', () => {
        const ticks = at.fade;
        // trips the third time the arm itself asks: two still ticks are spent by then
        let asks = 0;
        const shouldStop = () => new Error().stack.includes('dyingBodyWait') && (asks += 1) > 2;
        const r = solve({ ticks, on: true, shouldStop, fineCheckpoints: true });
        expect(r.solved).toBe(false);
        expect(r.kept).toEqual([]);
        expect(r.refused.length).toBe(1);
        expect(r.refused[0].why).toMatch(/deadline .* after 2 still tick\(s\)/);
        expect(r.message).toContain('The dying-body wait (DYING_BODY_WAIT): deadline');
        expect(r.spent).toBe(0);
    }, 120_000);

    it('ON, the wait is hit, or the body never leaves (the cap): rewound to the start tick, and the refusal says so', () => {
        const ticks = at.fade;
        // the live run alone is made to say so; the rewind's own run is a plain one
        const answering = (family, name, answer) => (run) => Object.create(run, {
            [family]: { value: (what) => (what === name ? answer(run) : run[family](what)) } });
        const hit = solve({ ticks, on: true, wrap: answering('ledger', 'playerHits',
            (run) => [...run.ledger('playerHits'), ...(run.ticksCompleted >= ticks + 3 ? [{ t: ticks + 3 }] : [])]) });
        expect(hit.message).toContain('The dying-body wait (DYING_BODY_WAIT): the still wait is hit or leaves the level at tick 3');
        let body = null;
        const stays = solve({ ticks, on: true, wrap: (run) => {
            body = run.entities('chasers').find((c) => c.id === at.id);
            return answering('entities', 'chasers', (r) => [...r.entities('chasers').filter((c) => c.id !== at.id), body])(run);
        } });
        expect(stays.message).toMatch(/The dying-body wait \(DYING_BODY_WAIT\): \d+ still tick\(s\), none re-probes clean/);
        expect(stays.refused[0].why).toContain(`${stays.refused[0].cap} still tick(s)`);
        for (const r of [hit, stays]) expect([r.solved, r.asked, r.kept, r.spent]).toEqual([false, 1, [], 0]);
    }, 120_000);

    it('ON where the arm is not asked (no fork to rewind with; TIME switched off): OFF\'s refusal, word for word', () => {
        const same = (opts) => {
            const off = solve({ ticks: at.fade, on: false, ...opts });
            const on = solve({ ticks: at.fade, on: true, ...opts });
            expect([on.solved, on.asked]).toEqual([false, 0]);
            // a switched-off rung's own tail counts how often its gate was asked, and ON asks it once more
            const words = (r) => r.message.split(' ⊘ DISABLED')[0];
            expect(words(on)).toBe(words(off));
        };
        same({ fork: false });
        withStrategySwitch(true, () => same({ disable: ['time'] }));
    }, 120_000);
});
