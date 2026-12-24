/**
 * ⛓ SEEDLING FIDELITY PULSERFORECAST: `pulserForecastPulse` (OFF) and a pulser that pulses only while its button is down.
 *
 * L40's `pulser@592,576` is armed by `button@816,400` alone. The solver's Boss Key 2 plan from L43 stands on the button
 * for a while and one ring goes out. The key's first build kept the press for every forecast row, so a forecast cut
 * during the press held a second ring that never comes. The press now counts only for the rows it has already decided (a
 * player who steps on and straight off still gets the ring); a latched group, or a block resting on the button, stays
 * armed for all of them.
 *
 * The game's side is `fixtures/pulserforecast-witness/l40-button.json` (`probe-seedling-pulserforecast.mjs --record`):
 * p4g, on the delivered playthrough set. Named limit: a player who STAYS on the button gets later rings, which the
 * forecast misses.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { withContactFidelity } from './contactFidelity.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { rectsOverlap } from './levelWorld.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const FIX = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'pulserforecast-witness', 'l40-button.json'), 'utf8'));
const TAPE = parseTape(JSON.stringify(FIX.tape));
const SOURCE = l25Sets(join(import.meta.dirname, '..', '..', '..')).deliveredSource;
const ID = 'spinner@880,848';
const ROOM = 40;
const under = (pulserForecastPulse, fn) => withContactFidelity({ pulserForecastPulse }, fn);
const newRun = (source = SOURCE) => createRunForStaging(stagingFromTape(TAPE), source, { capabilities: P4G_CAPABILITIES });
/** The ring's first tick (the player steps on two ticks earlier), a cut inside the press, the tick a phantom ring was forecast for. */
const RING = 3216;
const CUT = 3225;
const PHANTOM = 3696;
const spinnersOf = (run) => run.entities('spinnerBodies').filter((b) => !b.destroy).map((b) => [b.x, b.y].join()).sort();

/** One replay of the tape: the rows by tick, the rings, and the forecasts cut inside the press (a run per arm). */
const replay = {};
beforeAll(() => {
    const [run, on, off] = [newRun(), newRun(), newRun()];
    const rows = new Map();
    for (let t = 0; t < TAPE.tick_count; t += 1) {
        const keys = new Set(heldKeysAt(TAPE, t));
        run.advance(keys);
        rows.set(t + 1, { player: [run.level, run.state.x, run.state.y], spinners: spinnersOf(run) });
        if (t < CUT) for (const twin of [on, off]) twin.advance(keys);
        if (t === CUT - 1) {
            const cut = (twin) => twin.spinnerForecast(TAPE.tick_count - CUT).map((r) => r.map((b) => [b.x, b.y]));
            replay.on = under(true, () => cut(on));
            replay.off = under(false, () => cut(off));
            replay.index = run.entities('spinnerBodies').findIndex((b) => b.id === ID);
        }
    }
    Object.assign(replay, { rows, rings: (run.ledger('pulserHits') ?? []).map((h) => h.t), hits: run.playerHits.length });
}, 120000);

describe('fidelity PULSERFORECAST — the game: the button is left, and no further ring comes', () => {
    it('the recording is the model\'s run: the player at every tick, every spinner at every sampled tick, no hit', () => {
        expect(FIX.page).toBe('seedling_bot_ap_p4g');
        expect(FIX.runs).toBeGreaterThan(1);
        const late = FIX.samples.filter((s) => s.t >= PHANTOM);
        expect(late.length).toBeGreaterThan(0); // the ticks a second ring would have moved the spinner in
        const stream = FIX.stream.filter(([t]) => t <= TAPE.tick_count);
        expect(stream.map(([, ...at]) => at)).toEqual(stream.map(([t]) => replay.rows.get(t).player));
        expect(FIX.samples.map((s) => [s.t, s.spinners.map((p) => p.join()).sort()]))
            .toEqual(FIX.samples.map((s) => [s.t, replay.rows.get(s.t).spinners]));
        expect([FIX.hits, replay.hits]).toEqual([0, 0]);
    });

    it('one ring goes out, at the press, and it is over long before the tick the phantom ring was forecast for', () => {
        expect(replay.rings[0]).toBe(RING);
        expect(replay.rings.at(-1)).toBeLessThan(CUT + 60);
    });
});

describe('fidelity PULSERFORECAST — the forecast (`pulserForecastPulse` ON)', () => {
    it('a forecast cut while the player is on the button holds no second ring: the spinner\'s rows are the OFF rows', () => {
        const rowsOf = (forecast) => forecast.map((r) => r[replay.index]);
        expect(rowsOf(replay.on).length).toBe(TAPE.tick_count - CUT);
        expect(rowsOf(replay.on)).toEqual(rowsOf(replay.off));
    });

    it('CONTROL: a block resting on the button keeps the pulser armed, so the ON forecast holds the kill the run makes', () => {
        const rec = SOURCE(ROOM);
        const block = rec.entities.find((e) => e.type === 'pushableblock');
        const spinner = rec.entities.find((e) => e.type === 'spinner');
        const button = rec.entities.find((e) => e.type === 'button' && e.x === 816);
        const staged = { ...rec, entities: [...rec.entities.filter((e) => e.type !== 'spinner' && !(/^pushable/.test(e.type) && e.x === 576)),
            { ...spinner, x: 608, y: 592 }, { ...block, x: button.x, y: button.y }] };
        const at = () => {
            const run = newRun((n) => (n === ROOM ? staged : SOURCE(n)));
            for (let i = 0; i < 5; i += 1) run.advance(new Set());
            return run;
        };
        const text = (rects) => rects.map((b) => [b.x, b.y].join()).join(' ');
        const forecast = (on) => under(on, () => at().spinnerForecast(400).map(text));
        const run = at();
        const stepped = [];
        for (let i = 0; i < 400; i += 1) {
            run.advance(new Set());
            stepped.push(text(run.entities('spinnerBodies').map((b) => b.rect)));
        }
        expect(stepped[0]).not.toBe('');
        expect(stepped.at(-1)).toBe(''); // the pulser killed it
        expect(forecast(true)).toEqual(stepped);
        expect(forecast(false)).not.toEqual(stepped);
    });

    it.each([['the shipped order', {}], ['responders stepped after their readers', { responderStepAfterReaders: true }]])(
        'a forecast cut on the tick the player steps on holds the ring, though the player leaves at once (%s)', (_, over) => {
            const rec = SOURCE(ROOM);
            const spinner = rec.entities.find((e) => e.type === 'spinner');
            const button = rec.entities.find((e) => e.type === 'button' && e.x === 816);
            const onButton = (run) => rectsOverlap(playerBoxAt(run.state.x, run.state.y),
                run.world.pressers.find((q) => q.x === button.x && q.y === button.y).rect);
            // booted a tile right of the button: onto it, straight off again, then standing
            const boot = parseTape(JSON.stringify({ ...FIX.tape, tick_count: 60, equips: [], inputs: [],
                boot: { level: ROOM, x: button.x + 16, y: button.y } }));
            const staged = { ...rec, entities: [...rec.entities.filter((e) => e.type !== 'spinner' && !(/^pushable/.test(e.type) && e.x === 576)),
                { ...spinner, x: 576, y: 592 }] };
            const at = () => createRunForStaging(stagingFromTape(boot), (n) => (n === ROOM ? staged : SOURCE(n)), { capabilities: P4G_CAPABILITIES });
            const rects = (list) => list.map((b) => [b.x, b.y].join()).join(' ');
            withContactFidelity(over, () => {
                const run = at();
                const keys = [];
                const stepped = [];
                let on = null;
                let left = null;
                for (let t = 0; t < 160; t += 1) {
                    keys.push(new Set(on === null ? ['left'] : (t < 60 ? ['right'] : [])));
                    run.advance(keys[t]);
                    stepped.push(rects(run.entities('spinnerBodies').map((b) => b.rect)));
                    if (on === null && onButton(run)) on = t + 1;
                    else if (on !== null && left === null && !onButton(run)) left = t + 1;
                }
                const rings = run.ledger('pulserHits').map((h) => h.t);
                expect(rings[0]).toBeGreaterThan(on); // the ring is still to come at the cut
                expect(left - on).toBeLessThan(5);
                const forecast = (pulses) => withContactFidelity({ ...over, pulserForecastPulse: pulses }, () => {
                    const twin = at();
                    for (let t = 0; t < on; t += 1) twin.advance(keys[t]);
                    return twin.spinnerForecast(stepped.length - on).map(rects);
                });
                expect(forecast(true)).toEqual(stepped.slice(on));
                expect(forecast(false)).not.toEqual(stepped.slice(on)); // the ring does reach the spinner
            });
        });
});
