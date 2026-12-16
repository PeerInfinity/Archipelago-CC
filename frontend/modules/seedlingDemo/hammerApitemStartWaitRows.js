/**
 * seedlingDemo/hammerApitemStartWaitRows — the witness of hammer-phase L40 TOTEM's rows
 * (`hammerApitemStartWait.train.test.js`). Test support only: nothing in the app imports it.
 *   - `solveCapturedL1()`: the page worker's own request (re-measure-14's whole-game walk L1 32:12, the 2560 held retry,
 *     `fixtures/apitem-start-wait/`) solved with `solveAnytime` over the committed atlas and the capture's own L40 record;
 *     for a plan, its keys replayed on a FRESH run (`{hits, deaths, crossed}`).
 *   - `solveCapturedL71Chest()`: the same for sweep 46139991641's L72 → L71 Chest 2560 request (the bound's witness,
 *     `hammerApitemStartWaitBound.train.test.js`).
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

/** A plan's keys replayed on a fresh run of `staging`, its equips re-made at their ticks: `{hits, deaths, crossed}`. */
function freshReplay(tape, levelSource, plan) {
    const run = replayTape({ staging: tape.staging, perTick: tape.perTick ?? [], levelSource,
        scratchPersistence: tape.scratchPersistence ?? false, equips: tape.equips ?? null,
        capabilities: tape.capabilities ?? null });
    let crossed = null;
    for (const [i, held] of plan.solution.entries()) {
        const slot = plan.equipsAt?.get(i);
        if (slot !== undefined) run.equipNow(slot);
        const out = run.advance(held);
        if (out?.transition && crossed === null) crossed = { t: run.ticksCompleted, to: out.transition.to_level };
    }
    return { hits: run.playerHits.map((h) => `t${h.t} ${h.source}:${h.id}`), deaths: run.playerDeaths.length, crossed,
        end: { level: run.level, x: run.state.x, y: run.state.y } };
}

/**
 * The captured L1 32:12 request, solved as the worker does: `{ok, work, answer, passes, message}` and, for a plan, the
 * fresh replay. `answer` is the replay script's hash (the message, or the keys).
 */
export function solveCapturedL1() {
    return solveCaptured('L1-32-12.request.json');
}

/**
 * The bound's witness (slice `seedling-hammer-apitem-wait-cap`): sweep 46139991641's L72 → L71 Chest request i=1 (the
 * 2560 held retry, `fixtures/apitem-start-wait/L72-L71-chest.request.json.gz`), solved as `solveCapturedL1` does.
 */
export function solveCapturedL71Chest() {
    return solveCaptured('L72-L71-chest.request.json.gz');
}

/** A `fixtures/apitem-start-wait/` capture (`.gz`: gzipped), solved as the worker does. */
function solveCaptured(file) {
    const raw = readFileSync(new URL(`./fixtures/apitem-start-wait/${file}`, import.meta.url));
    const fx = JSON.parse((file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8'));
    const { passes = ANYTIME_PASSES, ...tape } = restoreRequest(fx.request);
    if ((tape.perTick ?? []).length !== 0) throw new Error(`the ${file} capture has no prefix; its plan's equips index from 0`);
    const base = atlasLevelSource();
    const own = new Map(fx.levels.map(([level, record]) => [level, restoreRequest(record)]));
    const levelSource = (level) => own.get(level) ?? base(level);
    const answer = solveAnytime({ ...tape, levelSource }, { passes });
    const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
    const head = { ok: answer.ok, work: answer.work, answer: sha(text),
        passes: (answer.passes ?? []).map(({ ms, ...p }) => p) };
    if (!answer.ok) return { ...head, message: text };
    return { ...head, ticks: answer.plan.solution.length, modelHits: answer.plan.modelHits ?? null,
        ...freshReplay(tape, levelSource, answer.plan) };
}
