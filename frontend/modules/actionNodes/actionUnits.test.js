/**
 * AN-UNITS-1 (⚖ the maintainer 2026-12-07, "Real time: h and min"): a clocked world prints an amount of its pool as clock
 * time — "30 min", "+1 h", "You would wait 1 h 30 min" — through ONE printer, `formatPoolTime`.
 *
 * Four pins:
 *   (1) every committed ActionNodes world prints, byte for byte, what it printed before the printer existed. The
 *       texts are gathered by `fixtures/unitStrings.js` (cards, refusals, wait labels, click plans, the live bot, the
 *       runtime's amounts and clock line, the Resources panel's "+N" and the queue row's "of N" through the registry's
 *       pool hook); `fixtures/units-before.strings.json` is that same collector run on the slice's base (03813d65f1).
 *       Noon Bell and Closing Film (60 minutes a unit) are the hosted cases; The Last Tide (30 minutes a unit)
 *       was enrolled by AN-REGIONS-2, recorded with this printer as it was first hosted, and Count at Ten (30 minutes
 *       a unit) by AN-COUNTTEN-1, the same way; example-village and omsi-first-town (no clock, no pool) are the mana
 *       worlds.
 *   (2) a world counted in half hours (`fixtures/regions-toy`, minutesPerUnit 30) prints "30 min", "1 h", "1 h 30 min".
 *   (3) the printer itself: no unit → the bare number; a unit with no clock → "<n> <unit>"; zero, a fraction, a negative.
 *   (4) AN-PROGRESS-1: the queue row's "Progress: <done> of <total>" (`queueProgressText`, the printer loopUI calls)
 *       prints both numbers as time in a world whose pool names a unit, and the bare count in a mana world. (1)'s
 *       recording holds only the "of N" half, so it did not move.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectUnitStrings, loadedWorldPool } from './fixtures/unitStrings.js';
import { queueProgressText } from '../resourceChannels/poolName.js';
import { committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { formatPoolTime, formatMana, unitAmountOf, poolAmountOf, loopStartState, whyNot } from './actionModel.js';
import { routeOfPlan } from './actionLoopBot.js';
import { runtimeModelOf } from './actionNodesRuntime.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { WAIT_ACTION } from '../shared/procgen/loopCustomActions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const BEFORE = JSON.parse(readFileSync(join(HERE, 'fixtures/units-before.strings.json'), 'utf8'));
const P = '1';

describe('(1) every committed world prints exactly what it printed before', () => {
    const presets = committedActionPresets().sort((a, b) => a.graph.localeCompare(b.graph));

    it('the recording covers every committed world, and is not vacuous', () => {
        expect(Object.keys(BEFORE)).toEqual(presets.map((r) => r.graph));
        const all = Object.values(BEFORE).flatMap((r) => Object.values(r));
        // The hosted 60-minute cases' amounts in hours, their waits, and the mana worlds' "N mana".
        for (const graph of ['noon-bell.json', 'closing-film.json']) {
            const texts = Object.values(BEFORE[`frontend/modules/actionNodes/graphs/${graph}`]);
            expect(texts.filter((t) => /\d h\b/.test(t)).length, graph).toBeGreaterThan(50);
            expect(texts.some((t) => /^click: waits \d+ h \(opens \d\d:\d\d\), then \d+ h$/.test(t)), graph).toBe(true);
            expect(texts.some((t) => /^Wait \d+ h/.test(t)), graph).toBe(true);
            expect(texts.some((t) => /^\+\d+ h$/.test(t)), `${graph}: the Resources panel's +N`).toBe(true);
            expect(texts.some((t) => /^of \d+ h$/.test(t)), `${graph}: the queue row's of N`).toBe(true);
        }
        expect(all.some((t) => /^\+\d+ mana$/.test(t))).toBe(true);
        // Minutes appear only where a unit is not a whole hour (The Last Tide's half hours, enrolled by AN-REGIONS-2):
        // a world counted in hours, or with no clock, never prints "min"; a sub-hour world does.
        const minutesPerUnit = (graph) => JSON.parse(readFileSync(join(REPO, graph), 'utf8')).clock?.minutesPerUnit;
        const subHour = (graph) => minutesPerUnit(graph) !== undefined && minutesPerUnit(graph) % 60 !== 0;
        for (const [graph, texts] of Object.entries(BEFORE)) {
            expect(Object.values(texts).some((t) => / min\b/.test(t)), graph).toBe(subHour(graph));
        }
    });

    it.each(presets.map((r) => [r.graph.split('/').pop(), r]))('%s: every amount text byte-identical', (_name, r) => {
        expect(collectUnitStrings(join(REPO, r.out))).toEqual(BEFORE[r.graph]);
    });
});

describe('(2) a world counted in half hours prints clock time', () => {
    const S = collectUnitStrings(join(HERE, 'fixtures/regions-toy.rules.json'));

    it('the runtime\'s amount, the Resources panel and the queue row: "30 min", "1 h", "1 h 30 min"', () => {
        expect([S['amount.1'], S['amount.2'], S['amount.3'], S['amount.0']]).toEqual(['30 min', '1 h', '1 h 30 min', '0 h']);
        expect([S['clockLine.1'], S['clockLine.3']]).toEqual(['30 min', '1 h 30 min']);
        expect([S['gives.1'], S['gives.2'], S['gives.3']]).toEqual(['+30 min', '+1 h', '+1 h 30 min']);
        expect([S['queue.1'], S['queue.2'], S['queue.3']]).toEqual(['of 30 min', 'of 1 h', 'of 1 h 30 min']);
    });

    it('the card, the exit node\'s card, the click, the refusal and the wait a click queues', () => {
        // AN-EXITS-1: no card says a way; an exit node's card is its label and its cost
        expect(Object.keys(S).some((k) => k.endsWith('.travel'))).toBe(false);
        expect([S['exit.6.go_town_quay.mana'], S['exit.6.go_quay_yard.mana'], S['exit.6.go_town_yard.mana']]).toEqual(['30 min', '1 h', '1 h 30 min']);
        expect(S['card.6.ferry.click']).toBe('click: waits 1 h (opens 13:30), then 30 min');
        // the refusal where the ferry is, at 1 with 1 unit left: it needs the wait (2) and the act (1), so short by 2 units
        const TOY = JSON.parse(readFileSync(join(HERE, 'fixtures/regions-toy.json'), 'utf8'));
        const rules = compileActionGraph(TOY).rules;
        const m = runtimeModelOf(rules.action_nodes[P], Object.fromEntries(Object.entries(rules.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload])));
        const atQuay = { ...loopStartState(m), at: m.regionIx.get('quay'), clock: 1, mana: 1 };
        expect(whyNot(m, atQuay, m.nodeIx.get('ferry'))?.text).toBe('short by 1 h (waits 1 h, opens 13:30)');
        expect(S['whyNot.1.ferry']).toBe('The quay is not where you are.');
        expect([S['wait.ferry.1'], S['wait.ferry.2'], S['wait.ferry.3']])
            .toEqual(['Wait 30 min (opens 13:30)', 'Wait 1 h (opens 13:30)', 'Wait 1 h 30 min (opens 13:30)']);
    });

    it('the bot\'s wait label', () => {
        const TOY = JSON.parse(readFileSync(join(HERE, 'fixtures/regions-toy.json'), 'utf8'));
        const rules = compileActionGraph(TOY).rules;
        const m = runtimeModelOf(rules.action_nodes[P], Object.fromEntries(Object.entries(rules.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload])));
        const solo = routeOfPlan(m, loopStartState(m), ['ferry'], null, { startRegion: 'Menu', unit: 'h' });
        expect(solo.find((e) => e.actionName === WAIT_ACTION).params.label).toBe('Wait 1 h (opens 13:30)'); // after the 1 move
        // no unit given → the bare number, as before
        const bare = routeOfPlan(m, loopStartState(m), ['ferry'], null, { startRegion: 'Menu' });
        expect(bare.find((e) => e.actionName === WAIT_ACTION).params.label).toBe('Wait 2 (opens 13:30)');
    });
});

describe('(3) the printer', () => {
    const HALF = { unit: 'h', minutesPerUnit: 30 };
    it('clock time: whole hours, minutes under an hour, both; zero; a fraction rounds to the minute; a negative', () => {
        expect([1, 2, 3, 4, 5].map((n) => formatPoolTime(n, HALF))).toEqual(['30 min', '1 h', '1 h 30 min', '2 h', '2 h 30 min']);
        expect(formatPoolTime(0, HALF)).toBe('0 h');
        expect(formatPoolTime(0.1, HALF)).toBe('3 min');
        expect(formatPoolTime(1 / 7, { unit: 'h', minutesPerUnit: 60 })).toBe('9 min'); // 8.57 rounds UP
        expect(formatPoolTime(-3, HALF)).toBe('-1 h 30 min');
        expect(formatPoolTime(-1, HALF)).toBe('-30 min');
        expect(formatPoolTime(1.5, { unit: 'h', minutesPerUnit: 60 })).toBe('1 h 30 min');
    });
    it('at 60 minutes a unit, a whole amount is the old "<n> h"', () => {
        for (let n = -3; n <= 24; n++) expect(formatPoolTime(n, { unit: 'h', minutesPerUnit: 60 })).toBe(`${formatMana(n)} h`);
    });
    it('no clock, or no unit: the old forms', () => {
        for (const n of [0, 1, 2.5, 7, -2]) {
            expect(formatPoolTime(n, { unit: 'h' })).toBe(`${formatMana(n)} h`);
            expect(formatPoolTime(n, { minutesPerUnit: 30 })).toBe(formatMana(n));
            expect(formatPoolTime(n)).toBe(formatMana(n));
        }
    });
    it('a model: a clock with no pool (harbour-morning) and no clock at all keep "2" / "2 mana"', () => {
        const clockOnly = { clock: { start: '09:00', minutesPerUnit: 30 }, pool: null };
        const plain = { clock: null, pool: null };
        for (const m of [clockOnly, plain]) {
            expect(unitAmountOf(m, 2)).toBe('2');
            expect(poolAmountOf(m, 2)).toBe('2 mana');
        }
        expect(poolAmountOf({ clock: { start: '12:00', minutesPerUnit: 30 }, pool: { name: 'Time', unit: 'h' } }, 3)).toBe('1 h 30 min');
    });
});

describe('(4) AN-PROGRESS-1: the queue row\'s "Progress:" reads both numbers as time (⚖ the maintainer 2026-12-07, "Both as time")', () => {
    // The row's own printer (loopUI calls it with the action's raw amounts done and cost), on each world's real pool hook.
    const progressOf = (rulesFile, pairs) => {
        const pool = loadedWorldPool(rulesFile);
        return pairs.map(([soFar, cost]) => queueProgressText(soFar, cost, pool));
    };
    const presetOf = (graph) => join(REPO, committedActionPresets().find((r) => r.graph.endsWith(`/${graph}`)).out);

    // AN-FRACPROGRESS-1 (⚖ the maintainer 2026-12-09, "Every Loops world, no switch"; "Every minute"; "'0 min' on all clock
    // worlds"): the done amount floors to the MINUTE in a clocked world (was a whole unit: "30 min" for 1.9 of 2 half
    // hours, "1 h" for 1.5 of 2 hours), to a TENTH in a mana world (was the whole count), and nothing done reads "0 min".
    it('a world counted in half hours: "Progress: 57 min of 1 h" (the done amount floors to the minute)', () => {
        expect(progressOf(join(HERE, 'fixtures/regions-toy.rules.json'), [[1, 2], [1.9, 2], [0, 3], [3, 3]]))
            .toEqual(['Progress: 30 min of 1 h', 'Progress: 57 min of 1 h', 'Progress: 0 min of 1 h 30 min', 'Progress: 1 h 30 min of 1 h 30 min']);
    });

    it('an hour case: "Progress: 1 h of 2 h" (was "Progress: 1 of 2 h"); 1.5 of 2 → "1 h 30 min of 2 h"', () => {
        expect(progressOf(presetOf('noon-bell.json'), [[1, 2], [1.5, 2], [2, 3]]))
            .toEqual(['Progress: 1 h of 2 h', 'Progress: 1 h 30 min of 2 h', 'Progress: 2 h of 3 h']);
    });

    it('a mana world: the bare count, to the tenth', () => {
        const pool = loadedWorldPool(presetOf('example-village.json')); // omsi-first-town, the other mana world, adds 7 s for the same pool
        expect(pool.unit).toBe('');
        expect([[1, 2], [1.5, 2], [0, 7], [2.99, 3.25]].map(([a, c]) => queueProgressText(a, c, pool)))
            .toEqual(['Progress: 1 of 2 mana', 'Progress: 1.5 of 2 mana', 'Progress: 0 of 7 mana', 'Progress: 2.9 of 3.3 mana']);
    });
});
