// Write staged tapes for (a) the full pass alone, hit-avoid off (must equal the survey's walk), (b) the ladder with
// HIT_AVOID_PLAN_PASS ON (the hitless plan). Each tape is replayed in the JS model and its hit ledger recorded.
import { writeFileSync } from 'node:fs';
export default async function ({ J, staging, goals, levelSource, step }) {
    const { buildStagedTape } = await import('file://' + process.cwd() + '/frontend/modules/seedlingDemo/botDriverV1.js');
    const dir = process.env.EXP_TAPE_DIR;
    const out = {};
    const tapeOf = (plan, name) => buildStagedTape({
        staging: { ...staging, equips: [...(staging.equips ?? []), ...[...plan.equipsAt].map(([t, slot]) => ({ t, slot }))] },
        perTick: plan.solution, name });
    const arms = {
        fullOnly: () => J.withHitAvoidPass(false, () => J.solveAnytime(req(), { passes: [J.ANYTIME_PASSES[1]] })),
        ladderOn: () => J.withHitAvoidPlanPass(true, () => J.solveAnytime(req())),
    };
    function req() {
        const sh = J.replayTape({ staging, perTick: [], levelSource });
        return { staging, perTick: [], live: J.liveOf(sh), levelSource, solverGoal: { kind: 'sequence', goals }, name: 'exp' };
    }
    for (const [k, f] of Object.entries(arms)) {
        const a = f();
        if (!a.ok) { out[k] = { ok: false }; continue; }
        const tape = tapeOf(a.plan, `step152-${k}`);
        writeFileSync(`${dir}/step152-${k}.json`, JSON.stringify(tape, null, 1));
        const run = J.replayTape({ staging: { ...staging, equips: tape.equips }, perTick: a.plan.solution, levelSource });
        out[k] = { ok: true, pass: a.plan.pass, delay: a.plan.hitAvoidDelay ?? null, ticks: a.plan.solution.length,
            modelHits: a.plan.modelHits, equips: tape.equips,
            replayHits: run.ledger('playerHits').map((h) => ({ t: h.t, source: h.source, id: h.id })), endLevel: run.level };
        console.error('EXP', k, JSON.stringify(out[k]));
    }
    return out;
}
