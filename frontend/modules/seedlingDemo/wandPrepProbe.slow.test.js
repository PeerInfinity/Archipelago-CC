/**
 * PREPARATION ONLY, never landed: the wand-shot group's before/after numbers for survey step 195 (L74) and the L63
 * spear-gate witness, printed as `WANDPROBE {json}` lines in the slow tier's log. Each solve's keys are replayed on a
 * fresh run for the hits. It asserts nothing about the values.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import { levelSourceFromAtlas } from './atlasSource.js';
import { withRewindCarryDropKill } from './bulbPlacement.js';
import { withBulbShove } from './bulbShove.js';
import { withContactFidelity } from './contactFidelity.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { liveOf, replayTape, solveFromTape } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { patchedMapDocument } from './seedlingSetPatches.js';
import { installSolveProgress } from './solveProgress.js';
import { withSpearPressGateWait } from './spearPressGateWait.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';
import { twoPassSolve } from './twoPassSolve.js';
import { withWalkBladeArm } from './walkBladeArm.js';
import { withWandChaserWindow, withWandWindowEquip } from './wandChaserWindow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const KEYS = ['wandShotEnemyBodies', 'wandShotKill', 'wandKillBlastBodies', 'wandShotChaserHit', 'wandShotChaserKill',
    'itemPressHeldBySlash'];
const ALL = [...KEYS, 'WINDOW', 'EQUIP'];
/** Run `fn` with every switch of the group ON but the ones in `off`. */
const arm = (off, fn) => withContactFidelity(Object.fromEntries(KEYS.map((k) => [k, !off.includes(k)])),
    () => withWandChaserWindow(!off.includes('WINDOW'), () => withWandWindowEquip(!off.includes('EQUIP'), fn)));
const ARMS = [['all ON', []], ['all OFF', ALL], ...ALL.map((k) => [`${k} OFF`, [k]])];
const say = (o) => console.log(`WANDPROBE ${JSON.stringify(o)}`);

/** `fn` with the solver's own work meter read at each `done`. */
async function metered(fn) {
    const work = {};
    const uninstall = installSolveProgress((site, peek) => {
        if (site !== 'done') return;
        for (const [k, v] of Object.entries(peek()?.budget?.work ?? {})) if (Number.isFinite(v)) work[k] = (work[k] ?? 0) + v;
    });
    let r;
    try { r = await fn(); } finally { uninstall(); }
    return { ...r, work };
}

const MAP = levelSourceFromAtlas(patchedMapDocument(JSON.parse(readFileSync(
    join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'))));
const BOOT = readFileSync(join(HERE, 'fixtures', 'bulb-shove', 'survey-step-195-boot.json'), 'utf8');
const GOALS = [{ kind: 'collect-placement', placement: { x: 48, y: 32 } }, { kind: 'reach-exit', exit: { x: 16, y: 144 } }];

async function step195({ source = MAP, items = null } = {}) {
    const staging = solveStaging(stagingFromTape(parseTape(BOOT)));
    if (items) staging.seam = { ...staging.seam, items: { ...staging.seam.items, ...items } };
    const makeRun = (persistence) => createRunForStaging({ ...staging, persistence }, source);
    let out; let persistence = staging.persistence; let refused = null;
    try {
        const s = await twoPassSolve({ makeRun, goals: GOALS, name: 'wandprobe-195', boot: staging.boot,
            persistence, log: () => {} });
        out = s.out; persistence = s.persistence;
    } catch (e) { refused = String(e.message).slice(0, 300); out = e; }
    const run = makeRun(persistence);
    const at = new Map((out.equips ?? []).map((e) => [e.t, e.slot]));
    (out.perTick ?? []).forEach((held, t) => { if (at.has(t)) run.equipNow(at.get(t)); run.advance(held); });
    return { refused, ticks: out.perTick?.length ?? null, hits: run.playerHits.length, deaths: run.playerDeaths.length,
        level: run.level, equips: [...at], wandHits: (run.wandChaserHits ?? []).length,
        kills: run.chaserKills.map((k) => [k.t, k.id, k.by]) };
}

function spear63() {
    const tape = parseTape(JSON.parse(readFileSync(join(HERE, 'fixtures', 'tapes', 'r8-solve-11.json'), 'utf8')));
    const staging = solveStaging(stagingFromTape(tape));
    staging.boot = { level: 63, x: 144, y: 104 };
    staging.persistence = (staging.persistence ?? []).filter((r) => r.at === undefined);
    staging.seam = { ...staging.seam, items: { ...(staging.seam?.items ?? {}), hasSpear: true, hasWand: true } };
    const levelSource = atlasLevelSource();
    const perTick = [new Set(['primary'])];
    const equips = new Map([[0, 1]]);
    const opts = { staging, perTick, levelSource, equips, scratchPersistence: true };
    const run = replayTape(opts);
    let plan;
    try {
        plan = solveFromTape({ ...opts, live: liveOf(run), solverGoal: { kind: 'reach-exit', exit: { x: 0, y: 96 } } });
    } catch (e) { return { refused: String(e.message).slice(0, 400), ticks: e.perTick?.length ?? null }; }
    const all = new Map([...equips, ...[...(plan.equipsAt ?? [])].map(([i, s]) => [i + perTick.length, s])]);
    const fresh = replayTape({ ...opts, perTick: [...perTick, ...plan.solution.map((s) => new Set(s))], equips: all });
    return { refused: null, ticks: plan.solution.length, verbs: plan.verbs, modelHits: plan.modelHits,
        hits: fresh.playerHits?.length ?? fresh.ledger('playerHits').length, level: fresh.level };
}

it('step 195, each switch of the group', async () => {
    const delivered = l25Sets(join(HERE, '..', '..', '..')).deliveredSource;
    const CASES = [['vanilla map', {}], ['delivered set', { source: delivered }],
        ['no shield', { items: { hasShield: false, hasDarkShield: false } }]];
    for (const [what, opts] of CASES) {
        for (const [name, off] of (what === 'vanilla map' ? ARMS : ARMS.filter(([n]) => /all|WINDOW/.test(n)))) {
            for (const shove of (what === 'vanilla map' && name !== 'all ON' ? [false] : [false, true])) {
                const r = await arm(off, () => withRewindCarryDropKill(false, () => withBulbShove(shove, () => metered(() => step195(opts)))));
                say({ probe: 'step195', what, arm: name, shove, ...r });
            }
        }
    }
    expect(true).toBe(true);
}, 1800000);

it('the L63 spear-gate witness, each switch of the group', async () => {
    for (const blade of [false, true]) {
        for (const [name, off] of ARMS) {
            for (const wait of (name === 'all ON' || name === 'all OFF' ? [false, true] : [true])) {
                const r = await arm(off, () => withWalkBladeArm(blade, () => withSpearPressGateWait(wait,
                    () => metered(async () => spear63()))));
                say({ probe: 'spear63', arm: name, blade, wait, ...r });
            }
        }
    }
    expect(true).toBe(true);
}, 1800000);
