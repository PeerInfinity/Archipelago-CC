/**
 * ⛓ SEEDLING FIDELITY PULSERFORECAST: a spinner forecast that carries the room's pulsers is REUSED one tick on
 * (`pulserForecastPulse`, OFF; `levelRun.shiftedSpinnerForecast`, clause 5) only when every pulser is what the last
 * forecast expected, else it is cut fresh.
 *
 * The property, on every tick of each room: the rows a run answers with reuse are the rows a twin answers when each of
 * its forecasts is cut fresh (`PULSER_FORECAST_REUSE.recut`, which only tests set). The rooms: a pulser the player's
 * button arms and disarms, one a resting block keeps armed, one a ButtonRoom latched, L39's own, and a player who steps
 * on the button and straight off. Skipping clause 5 turns the last one red: the ring is missing from the reused rows.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { withContactFidelity } from './contactFidelity.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { PULSER_FORECAST_REUSE } from './levelRun.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { PRESS_KILL_COST_COUNTS } from './pressKillCost.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const fixture = (...at) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', ...at), 'utf8'));
const L40 = fixture('pulserforecast-witness', 'l40-button.json').tape;
const L39 = fixture('l39shaft-witness', 'l39shaft-solver-step66.json').tape;
const SOURCE = l25Sets(join(import.meta.dirname, '..', '..', '..')).deliveredSource;
const REC = SOURCE(40);
const find = (type, x) => REC.entities.find((e) => e.type === type && (x === undefined || e.x === x));
const BUTTON = find('button', 816);
/** L40 with one spinner at `at` beside the pulser, no block in the ring's reach, and `extra`. */
const staged = (at, extra = [], drop = () => false) => (n) => (n !== 40 ? SOURCE(n) : { ...REC, entities: [
    ...REC.entities.filter((e) => e.type !== 'spinner' && !(/^pushable/.test(e.type) && e.x === 576) && !drop(e)),
    { ...find('spinner'), ...at }, ...extra] });
const tapeAt = (x, y) => ({ ...L40, tick_count: 60, equips: [], inputs: [], persistence: [], boot: { level: 40, x, y } });
const runOf = (tape, source) => createRunForStaging(stagingFromTape(parseTape(JSON.stringify(tape))), source, { capabilities: P4G_CAPABILITIES });
const tapeKeys = (tape) => { const t = parseTape(JSON.stringify(tape)); return (i) => heldKeysAt(t, i); };
const still = () => [];

afterEach(() => { PULSER_FORECAST_REUSE.recut = false; });

/** `run`'s forecast of `n` rows, the hook set to `recut`, and how it was cut: `{rows, shifted, cut}`. */
function ask(run, n, recut) {
    PULSER_FORECAST_REUSE.recut = recut;
    const before = { ...PRESS_KILL_COST_COUNTS };
    try {
        const rows = run.spinnerForecast(n).map((r) => r.map((b) => [b.x, b.y, b.right, b.bottom]));
        return { rows, shifted: PRESS_KILL_COST_COUNTS.forecastShifted - before.forecastShifted,
            cut: PRESS_KILL_COST_COUNTS.forecastCut - before.forecastCut };
    } finally { PULSER_FORECAST_REUSE.recut = false; }
}

/** Two runs of one tape, asked on every tick of `[from, to)`: one reuses, one cuts fresh. The first tick that differs, and the tallies. */
function compare({ tape, source, keys, from = 0, to, horizon, over = {} }) {
    return withContactFidelity({ pulserForecastPulse: true, ...over }, () => {
        const [reuse, fresh] = [runOf(tape, source), runOf(tape, source)];
        const out = { differs: null, shifted: 0, recut: [], freshShifted: 0 };
        for (let t = 0; t < to; t += 1) {
            if (t >= from) {
                const n = horizon + (t % 3) * 25; // longer than the rows in hand on some ticks: the reused forecast is extended
                const a = ask(reuse, n, false);
                const b = ask(fresh, n, true);
                expect(b.rows).toHaveLength(n);
                if (out.differs === null && JSON.stringify(a.rows) !== JSON.stringify(b.rows)) out.differs = t;
                out.shifted += a.shifted;
                out.freshShifted += b.shifted;
                if (a.cut > 0) out.recut.push(t);
            }
            const held = new Set(keys(t));
            reuse.advance(held);
            fresh.advance(new Set(held));
        }
        out.rings = (reuse.ledger('pulserHits') ?? []).map((h) => h.t);
        return out;
    });
}

describe('fidelity PULSERFORECAST: reused rows are the rows cut fresh, on every tick', () => {
    it.each([['the shipped order', {}], ['responders stepped after their readers', { responderStepAfterReaders: true }],
        ['the publish lag', { pulserPublishLag: true }]])(
        'a player who steps on the button and straight off: the press is recut, and its ring is in the rows (%s)', (_, over) => {
            const got = compare({ tape: tapeAt(BUTTON.x + 16, BUTTON.y), source: staged({ x: 576, y: 592 }), to: 140, horizon: 120, over,
                keys: (t) => (t < 12 ? ['left'] : t < 60 ? ['right'] : []) });
            expect(got.differs).toBe(null);
            expect(got.rings.length).toBeGreaterThan(0);
            expect(got.recut.length).toBeGreaterThan(1); // the first ask, and the ticks the press changed
            expect(got.shifted).toBeGreaterThan(100);
            expect(got.freshShifted).toBe(0); // the hook does force the recompute
        }, 60000);

    it('a block resting on the button: the pulser fires again and again, and the rows are still reused', () => {
        const got = compare({ tape: tapeAt(320, 592), to: 260, horizon: 200, keys: still,
            source: staged({ x: 608, y: 592 }, [{ ...find('pushableblock'), x: BUTTON.x, y: BUTTON.y }]) });
        expect(got.differs).toBe(null);
        expect(new Set(got.rings).size).toBeGreaterThan(10);
        expect(got.shifted).toBeGreaterThan(200);
        expect(got.freshShifted).toBe(0);
    }, 60000);

    it('a group a ButtonRoom latched: recut at the latch, reused after it, though the player has left', () => {
        const got = compare({ tape: tapeAt(BUTTON.x + 16, BUTTON.y), to: 260, horizon: 200, keys: (t) => (t < 12 ? ['left'] : t < 60 ? ['right'] : []),
            source: staged({ x: 608, y: 592 }, [{ ...find('buttonroom', 160), x: BUTTON.x, y: BUTTON.y,
                attrs: { ...find('buttonroom', 160).attrs, tset: '4' } }], (e) => e === BUTTON) });
        expect(got.differs).toBe(null);
        expect(got.rings.at(-1)).toBeGreaterThan(200); // long after the player left: the latch
        expect(got.recut.length).toBeGreaterThan(1);
        expect(got.shifted).toBeGreaterThan(200);
    }, 60000);

    it('L40\'s own room, the recorded tape across its press (t3200-t3280)', () => {
        const got = compare({ tape: L40, source: SOURCE, from: 3200, to: 3280, horizon: 200, keys: tapeKeys(L40) });
        expect(got.differs).toBe(null);
        expect(got.rings).toContain(3216);
        expect(got.recut.length).toBeGreaterThan(1);
        expect(got.shifted).toBeGreaterThan(0);
    }, 120000);

    it('L39\'s own room, the recorded tape', () => {
        const got = compare({ tape: L39, source: SOURCE, from: 1200, to: 1420, horizon: 200, keys: tapeKeys(L39) });
        expect(got.differs).toBe(null);
        expect(got.rings.some((t) => t > 1200)).toBe(true);
        expect(got.shifted).toBeGreaterThan(100);
    }, 120000);
});

describe('fidelity PULSERFORECAST: the switch OFF', () => {
    it('OFF, a forecast is reused as before, the hook changes nothing, and no memo crosses the switch', () => {
        const source = staged({ x: 608, y: 592 }, [{ ...find('pushableblock'), x: BUTTON.x, y: BUTTON.y }]);
        const runs = [0, 1, 2, 3].map(() => runOf(tapeAt(320, 592), source));
        const under = (on, fn) => withContactFidelity({ pulserForecastPulse: on }, fn);
        let shifted = 0;
        for (let t = 0; t < 80; t += 1) {
            const off = under(false, () => ask(runs[0], 200, false));
            const hook = under(false, () => ask(runs[1], 200, true));
            expect(hook).toEqual(off);
            shifted += off.shifted;
            // a run whose switch flips on every tick never answers from the other arm's forecast
            const on = t % 2 === 0;
            const flips = under(on, () => ask(runs[2], 200, false));
            expect(flips.shifted).toBe(0);
            expect(flips.rows).toEqual(on ? under(true, () => ask(runs[3], 200, true)).rows : off.rows);
            for (const run of runs) under(false, () => run.advance(new Set()));
        }
        expect(shifted).toBeGreaterThan(70);
    }, 60000);
});
