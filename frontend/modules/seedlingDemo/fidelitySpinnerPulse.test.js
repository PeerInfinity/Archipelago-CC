/**
 * ⛓ SEEDLING FIDELITY SPINNERPULSE (wave 72) — `spinner@224,112`'s death by `pulser@64,96`'s pulses on the committed
 * tape `r5-shaft-control`, pinned against the GAME's per-tick spinner stream on BOTH level sets.
 *
 * Wave 69 recorded the game's kill at t1643 and the model's at t1397 OFF / t1207 with `pulserDeadFrameUpdate` ON, and
 * handed over "the spinner's pulse-kill path" as 246 ticks off. Measured here (p4g, a fresh page per run; the two game
 * sets are `fixtures/spinnerpulse-witness/`, and the report and the rest of its evidence are in Archipelago-CC-history at
 * `CC/docs/cloud-reports/seedling-fidelity-spinnerpulse*`): **the pulse-kill path has no gap.** The 246
 * ticks are a SET mismatch:
 * - the game witness mounts `l25Sets().vanilla`, whose records carry `SEEDLING_SET_PATCHES` — edit 6,
 *   `l39-fallrock-removed`: L39 has NO `fallrock@144,624`, so the rope pull drops no rock and freezes nothing;
 * - `runTape` replays the committed tape on the atlas, where the rock IS placed: the pull drops it, a 197-frame span,
 *   and `publishRopeGroup` steps the group's Pulsers through it (197 mod 51 = 44 frames of phase).
 * On the same set the model OFF is exact at every tick (position, `hits`, `hitsTimer`), in both sets
 * (`d1/game-rockless-set.json.gz`, `d1/game-rock-set.json.gz`; `set-with-rock.mjs` puts the one patched entity back).
 *
 * ⛓ PULSERSPAN (the ON branch's fix; ⚖ the maintainer 2026-12-22): with `pulserDeadFrameUpdate` ON the rope rock's span
 * was stepped TWICE — `publishRopeGroup`'s own pre-step (both arms) and `dropRock`'s queue (ON) — so ON was 7 ticks late
 * on every pulse after the pull and the kill landed at 1207 against the game's 1396. The queue now leaves out the pulled
 * group; a Pulser outside it still runs through the span in the game (`Pulser.as:51-83` has no freeze test) and is
 * queued. No committed room holds one beside a rope's rock, so the last rows stage it.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withContactFidelity } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, runTape, stagingFromTape } from './tapeRunner.js';
import { l25Sets } from './fidelityL25ApItem.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const W72 = 'frontend/modules/seedlingDemo/fixtures/spinnerpulse-witness';
const PULSE = 'pulserDeadFrameUpdate';
const ID = 'spinner@224,112';
const TAPE = JSON.parse(readFileSync(join(HERE, 'fixtures/tapes/r5-shaft-control.json'), 'utf8'));
const game = (f) => JSON.parse(gunzipSync(readFileSync(join(ROOT, W72, f))).toString('utf8')).whole.samples;
const GAME = { rockless: game('game-rockless-set.json.gz'), rock: game('game-rock-set.json.gz') };
const SOURCES = { rock: atlasLevelSource(), rockless: l25Sets(ROOT).vanillaSource };

/** The model's row per tape tick (after t advances): the spinner's body, or null once it is out of the list. */
function modelRows(source, over = {}) {
    return withContactFidelity({ [PULSE]: false, ...over }, () => {
        const run = createRunForStaging(stagingFromTape(TAPE), source);
        const rows = [null];
        for (let t = 0; t < TAPE.tick_count; t += 1) {
            run.advance(heldKeysAt(TAPE, t));
            rows.push((run.spinnerBodies ?? []).find((s) => s.id === ID) ?? null);
        }
        return { rows, writes: run.spinnerWrites.map((w) => [w.t, w.flag.tag]), deadPulserFrames: run.deadPulserFrames,
            firstPulse: run.pulserHits[0]?.t ?? null };
    });
}
/**
 * The game's hit ticks of the body, read off ITS stream alone: tracked by nearest neighbour from `start` (the
 * spawn's first row), a hit is a tick whose `hits` differs from the tracked row's before it.
 */
function gameHitTicks(samples, start) {
    let prev = start;
    let hits = 0;
    const out = [];
    for (const s of samples) {
        if (s.level !== 39 || s.sp.length === 0 || prev === null) continue;
        const g = s.sp.reduce((a, b) => (Math.hypot(a.x - prev.x, a.y - prev.y) <= Math.hypot(b.x - prev.x, b.y - prev.y) ? a : b));
        if (Math.hypot(g.x - prev.x, g.y - prev.y) > 12) { prev = null; continue; }
        if (g.hits !== hits) out.push(s.tick);
        hits = g.hits;
        prev = g;
    }
    return out;
}
const gameLedgerTick = (samples) => samples.find((s) => s.cleared.includes('39:4'))?.tick ?? null;
/** Every tick where the model's body (x, y, hits, hitsTimer) is not one of the game's Spinner rows at that tick. */
function mismatches(samples, rows) {
    const out = [];
    for (const s of samples) {
        const m = rows[s.tick];
        if (m === undefined || m === null || m.destroy) continue;
        if (!s.sp.some((g) => g.x === m.x && g.y === m.y && g.hits === m.hits && g.ht === m.hitsTimer)) out.push(s.tick);
    }
    return out;
}

describe('SPINNERPULSE — r5-shaft-control, the model OFF against the game, on the set the game ran', () => {
    for (const set of ['rockless', 'rock']) {
        it(`${set}: the spinner's every live tick (position, hits, hitsTimer) is the game's, OFF`, () => {
            const m = modelRows(SOURCES[set]);
            expect([set, mismatches(GAME[set], m.rows)]).toEqual([set, []]);
        });
    }
    it('the hit ticks and the kill: the model OFF lands the game\'s three pulse hits on each set', () => {
        const hits = (set) => {
            const m = modelRows(SOURCES[set]);
            return m.rows.map((r, t) => (t > 0 && r && m.rows[t - 1] && r.hits !== m.rows[t - 1].hits ? t : null)).filter((t) => t !== null);
        };
        expect([hits('rockless'), hits('rock')]).toEqual([[1068, 1109, 1632], [1068, 1116, 1385]]);
        // the game's own: the same ticks, read off its stream (the body tracked from the spawn's first row)
        const spawn = modelRows(SOURCES.rock).rows[1];
        expect([gameHitTicks(GAME.rockless, spawn), gameHitTicks(GAME.rock, spawn)]).toEqual([[1068, 1109, 1632], [1068, 1116, 1385]]);
    });
    it('the removal: the game\'s ledger holds (39,4) at the sample the body leaves; the model stamps the write one later', () => {
        // `spinnerWrites`' `t` is `ticksCompleted + 1` at the step that finds `removed` (and FENCEPOST's
        // `spinnerRemoveRead` keeps that stamp), so it reads one past the game's sample on both sets.
        const at = (set, over) => modelRows(SOURCES[set], over).writes;
        expect([gameLedgerTick(GAME.rockless), at('rockless'), gameLedgerTick(GAME.rock), at('rock')])
            .toEqual([1643, [[1644, 4]], 1396, [[1397, 4]]]);
        // and with `spinnerRemoveRead` ON the body is out of the list at the game's sample
        const rr = modelRows(SOURCES.rockless, { spinnerRemoveRead: true }).rows;
        const off = modelRows(SOURCES.rockless).rows;
        expect([rr[1642] !== null, rr[1643], off[1643] !== null]).toEqual([true, null, true]);
    });
});

describe('SPINNERPULSE — the four arms of the kill tick, and one span counted once', () => {
    it('kill write: [rock OFF, rock pulserDeadFrameUpdate ON, rockless OFF, rockless ON]; the game: 1396 and 1643', () => {
        const w = (set, on) => modelRows(SOURCES[set], { [PULSE]: on }).writes;
        expect([w('rock', false), w('rock', true), w('rockless', false), w('rockless', true)])
            .toEqual([[[1397, 4]], [[1397, 4]], [[1644, 4]], [[1644, 4]]]);
    });
    it('the span once: ON queues nothing for the group the pull already stepped, and its first pulse is OFF\'s', () => {
        const off = modelRows(SOURCES.rock);
        const on = modelRows(SOURCES.rock, { [PULSE]: true });
        const none = modelRows(SOURCES.rockless);
        // the Pulser's first pulse hit: no span (rockless, the game's 191 by its 51-frame phase), the span once
        // (both arms, the game's rock set)
        expect([none.firstPulse, off.firstPulse, on.firstPulse]).toEqual([191, 198, 198]);
        expect([off.deadPulserFrames, on.deadPulserFrames]).toEqual([[], []]);
    });
    it('runTape (the committed-tape replay) is the atlas arm: its write is the rock set\'s', () => {
        expect(runTape(TAPE, { levelSource: SOURCES.rock }).spinnerWrites.map((w) => [w.t, w.flag.tag])).toEqual([[1397, 4]]);
    });
});

/**
 * The staged room: L39 with a second Pulser in a group of its own, latched from the boot by a ButtonRoom under the
 * player and out of reach of everything the tape touches. The same tape cuts the rope.
 */
const OTHER = { group: '9', at: { x: 288, y: 16 }, id: 'pulser@288,16' };
const GROUP_ID = 'pulser@64,96';
function stagedRun(set, on) {
    const cell = (v) => Math.floor(v / 16) * 16;
    const source = (n) => {
        const rec = SOURCES[set](n);
        if (n !== TAPE.boot.level) return rec;
        return { ...rec, entities: [...rec.entities,
            { type: 'buttonroom', x: cell(TAPE.boot.x), y: cell(TAPE.boot.y), attrs: { tset: OTHER.group, tag: '30', flip: '0', room: '-1' } },
            { type: 'pulser', ...OTHER.at, attrs: { tset: OTHER.group } }] };
    };
    return withContactFidelity({ [PULSE]: on }, () => {
        const run = createRunForStaging(stagingFromTape(TAPE), source, { scratchPersistence: true });
        for (let t = 0; t < TAPE.tick_count; t += 1) run.advance(heldKeysAt(TAPE, t));
        return { pull: run.ropePulls[0].t, frames: run.rockFalls.map((r) => r.deadFrames), dead: run.deadPulserFrames,
            hits: (id) => run.pulserHits.filter((h) => h.id === id).map((h) => h.t) };
    });
}
/** How many dead frames (mod the Pulser's own cycle) `rock`'s hits are ahead of `rockless`'s after the pull. */
function phaseShift(rock, rockless, from, to) {
    const starts = (hits) => hits.filter((t, i) => t > from && t <= to && hits[i - 1] !== t - 1);
    const a = starts(rock);
    const b = starts(rockless);
    const cycle = b[1] - b[0];
    const shifts = new Set(a.map((t) => (((b[0] - t) % cycle) + cycle) % cycle));
    return { cycle, shifts: [...shifts] };
}

describe('PULSERSPAN — a rope rock\'s span runs every Pulser of the room through it once', () => {
    it('ON: the pulled group\'s Pulser and one outside it are both one span ahead of the rockless room', () => {
        const rock = stagedRun('rock', true);
        const none = stagedRun('rockless', true);
        expect([rock.pull === none.pull, rock.frames.length, none.frames]).toEqual([true, 1, []]);
        const span = rock.frames[0];
        for (const id of [GROUP_ID, OTHER.id]) {
            const { cycle, shifts } = phaseShift(rock.hits(id), none.hits(id), rock.pull + 1, TAPE.tick_count);
            expect([id, shifts]).toEqual([id, [span % cycle]]);
            // the row can tell once from never and from twice
            expect(new Set([0, span % cycle, (2 * span) % cycle]).size).toBe(3);
        }
        expect(rock.dead.map((q) => [q.why, q.frames])).toEqual([['a rope\'s rock', span]]);
        // the queue ran the outside Pulser alone: one changed Pulser per frame at the most
        expect(rock.dead[0].changed).toBeLessThanOrEqual(span);
    });
    it('OFF: the pull steps its own group alone; the one outside keeps the rockless phase', () => {
        const rock = stagedRun('rock', false);
        const none = stagedRun('rockless', false);
        const shift = (id) => phaseShift(rock.hits(id), none.hits(id), rock.pull + 1, TAPE.tick_count);
        const g = shift(GROUP_ID);
        expect([g.shifts, shift(OTHER.id).shifts, rock.dead]).toEqual([[rock.frames[0] % g.cycle], [0], []]);
    });
});
