/**
 * fidelity ARROWLAG — a game recording (`scripts/procgen/probe-seedling-arrow-lag.mjs`) against the model, tick by tick:
 * the player, the blocks, every arrow and every chaser. The recordings are `fixtures/arrowlag-witness/`.
 */
import { withContactFidelity } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { P4G_CAPABILITIES, P4H_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

export const ARROWLAG_KEY = 'arrowTrapBlockLag';
const BUILDS = { seedling_bot_ap_p4g: P4G_CAPABILITIES, seedling_bot_ap_p4h: P4H_CAPABILITIES };
const text = (xs) => xs.map((p) => p.join(',')).sort().join(' ');
const near = (a, b) => a.length === b.length && a.every((p, i) => p.every((v, j) => Math.abs(v - b[i][j]) < 1e-6));
const byPlace = (a, b) => a[0] - b[0] || a[1] - b[1];

/** The model's walk of a recording's tape on the recording's own build: `onTick(run)` after every tick. */
export function walkRecording(rec, on, onTick, levelSource = atlasLevelSource()) {
    const capabilities = BUILDS[rec.page];
    if (!capabilities) throw new Error(`fidelityArrowLag: no model build for page ${rec.page}`);
    const tape = parseTape(JSON.stringify(rec.tape));
    return withContactFidelity({ [ARROWLAG_KEY]: on }, () => {
        const run = createRunForStaging(stagingFromTape(tape), levelSource, { capabilities });
        for (let t = 0; t < tape.tick_count; t += 1) {
            run.advance(heldKeysAt(tape, t));
            onTick?.(run);
        }
        return run;
    });
}

/** What the game showed at one tick, in the shape `modelRow` gives. */
const gameRow = (r) => {
    const of = (re) => r.mobiles.filter((m) => re.test(m.cls)).map((m) => [m.x, m.y]).sort(byPlace);
    return { player: of(/^Player$/), blocks: of(/^PushableBlock/), arrows: of(/^Arrow$/), bobs: of(/^Bob/) };
};
const modelRow = (run) => ({
    player: [[run.state.x, run.state.y]],
    blocks: [...run.entities('pushables').values()].filter((b) => !b.removed).map((b) => [b.rect.x, b.rect.y]).sort(byPlace),
    arrows: run.arrowsInFlight.map((a) => [a.x, a.y]).sort(byPlace),
    bobs: run.entities('chasers').filter((c) => !c.removed && /^bob/.test(c.id)).map((c) => [c.x, c.y]).sort(byPlace),
});

/** `{compared, differ: {player, blocks, arrows, bobs}}`: per family the ticks on which model and game part. */
export function compareRecording(rec, on) {
    const game = new Map(rec.rows.map((r) => [r.t, r]));
    const differ = { player: [], blocks: [], arrows: [], bobs: [] };
    let compared = 0;
    const examples = {};
    const run = walkRecording(rec, on, (at) => {
        const row = game.get(at.ticksCompleted);
        if (!row || row.level !== at.level) return;
        compared += 1;
        const [g, m] = [gameRow(row), modelRow(at)];
        for (const k of Object.keys(differ)) {
            if (near(g[k], m[k])) continue;
            differ[k].push(row.t);
            examples[k] ??= `t${row.t} game ${text(g[k])} model ${text(m[k])}`;
        }
    });
    return { compared, differ, examples, volleys: run.arrowVolleys.map((v) => v.t), hits: run.playerHits.length };
}
