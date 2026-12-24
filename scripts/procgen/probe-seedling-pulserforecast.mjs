#!/usr/bin/env node
/**
 * probe-seedling-pulserforecast — ⛓ SEEDLING FIDELITY PULSERFORECAST: DOES A PULSER WHOSE BUTTON THE PLAYER HAS LEFT
 * FIRE AGAIN, AND WHERE DOES THE SPINNER GO? ON THE GAME, TICK BY TICK.
 *
 * L40's `pulser@592,576` pulses only while `button@816,400` is down. The tape is the solver's own plan for Boss Key 2
 * from L43, cut at t3800: the player stands on the button from t3214 to t3253 and one ring goes out, from t3216. A forecast that
 * keeps the button down for all its rows (`pulserForecastPulse` as first built) adds further rings, one of which
 * reaches `spinner@880,848` at t3696; the stepped run has none.
 *
 * Every run is a FRESH page (headless logic-only) on the delivered playthrough set (`l25Sets(...).delivered`: the chest
 * at (880,816) is an apitem, which p4g's spinners pass through and p4h's do not, so the page is p4g). The page keeps the
 * first `botMobiles()` reading of each tick; the player's position is the game's own drained stream. The model replays
 * the same tape on the same set as p4g and is compared at every tick.
 *
 * Run (a dev server at the repo root):
 *   node scripts/procgen/probe-seedling-pulserforecast.mjs [--host=http://localhost:8000] [--page=seedling_bot_ap_p4g]
 *        [--runs=2] [--record] [--wait-for-box=<sec>]
 *   --record   rewrite `fixtures/pulserforecast-witness/l40-button.json` from t3150 on, only when every run agrees.
 * Prints `PASS:`/`FAIL:` rows and `ALL CHECKS PASSED` / `N CHECK(S) FAILED`. Takes the box lock (kind `browser`).
 */

import { chromium } from 'playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg, flag } from './reference/lib.mjs';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');
const FIXTURE = join(MODULE, 'fixtures', 'pulserforecast-witness', 'l40-button.json');
/** The first tick the fixture keeps: before the press, so the one real ring is in it. */
const KEEP_FROM = 3150;

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door); the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const PAGE = arg('page', 'seedling_bot_ap_p4g');
    const RUNS = Number(arg('runs', '2'));
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    const M = (p) => import(join(MODULE, p));
    const { parseTape, gameVisibleTape, heldKeysAt } = await M('tapeFormat.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const { l25Sets } = await M('fidelityL25ApItem.js');
    const { P4G_CAPABILITIES } = await M('modelBuild.js');
    const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
    const sets = l25Sets(REPO);
    const w = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    const tape = parseTape(JSON.stringify(w.tape));
    let failed = 0;
    const check = (label, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed += 1;
    };
    const run = createRunForStaging(stagingFromTape(tape), sets.deliveredSource, { capabilities: P4G_CAPABILITIES });
    const model = new Map();
    for (let t = 0; t < tape.tick_count; t += 1) {
        run.advance(new Set(heldKeysAt(tape, t)));
        model.set(t + 1, { player: [run.level, run.state.x, run.state.y],
            spinners: (run.entities('spinnerBodies') ?? []).filter((b) => !b.destroy).map((b) => [b.x, b.y]) });
    }
    const rings = (run.ledger('pulserHits') ?? []).map((h) => h.t);
    console.log(`MODEL ${tape.tick_count} ticks, ring t${rings[0]}..t${rings.at(-1)}, player hits ${run.playerHits.length}`);

    takeBoxLockOrExit({ name: 'probe-seedling-pulserforecast.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async (set, tape) => {
        const page = await browser.newPage();
        const errors = [];
        // The logic-only channel loses the GPU device on purpose; that one rejection is the page saying so.
        page.on('pageerror', (e) => { if (!/external Instance reference no longer exists/.test(e.message)) errors.push(e.message); });
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => !!window.__runtimeReady, null, T);
            await page.click('#btn-start');
            await page.waitForFunction(() => !!window.__swfBridge?.game?.botStatus, null, T);
            await assertLogicOnlyChannel(page);
            const call = (n, a) => page.evaluate(([name, x]) => String(x === null ? window.__swfBridge.game[name]()
                : window.__swfBridge.game[name](x)), [n, a ?? null]);
            let answer;
            for (const c of planLevelSetChunks(set).chunks) answer = await call('botLoadLevels', JSON.stringify(c));
            if (answer !== 'ok') throw new Error(`botLoadLevels: ${answer}`);
            const mounted = JSON.parse(await call('botLevelSet')).active;
            const loaded = await call('botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            // One reading per animation frame, inside the page: the game ticks at most once per frame, so no tick is missed
            // while the page is not throttled (a gap is reported, never filled).
            await page.evaluate(() => {
                const g = window.__swfBridge.game;
                const rows = window.__pfRows = [];
                let last = -1;
                const read = () => {
                    const m = JSON.parse(g.botMobiles());
                    if (Number.isInteger(m.tick) && m.tick !== last) {
                        last = m.tick;
                        rows.push([m]);
                    }
                    requestAnimationFrame(read);
                };
                requestAnimationFrame(read);
            });
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => JSON.parse(window.__swfBridge.game.botStatus()).finished === true, null,
                { timeout: 600000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            const drained = JSON.parse(await call('botDrain'));
            const rows = await page.evaluate(() => window.__pfRows);
            if (status.error || errors.length) throw new Error(`game: ${status.error || errors[0]}`);
            const samples = rows.filter(([m]) => m.tick > 0 && m.tick <= tape.tick_count).map(([m]) => ({ t: m.tick,
                spinners: m.mobiles.filter((r) => /Spinner$/.test(r.cls) && !r.destroy).map((r) => [r.x, r.y]) }));
            return { mounted, hits: status.hits,
                stream: drained.ticks.map((o) => [o.t, o.level, o.x, o.y]), samples };
        } finally {
            await page.close();
        }
    };
    try {
        const runs = [];
        for (let i = 0; i < RUNS; i += 1) runs.push(await play(sets.delivered, tape));
        const sorted = (rows) => rows.map((r) => r.join()).sort().join(' ');
        for (const [i, r] of runs.entries()) {
            check(`#${i}: the game ran on the delivered set`, r.mounted === sets.delivered.set_id, r.mounted);
            const player = r.stream.filter(([t]) => t > 0 && t <= tape.tick_count);
            const badP = player.filter(([t, ...at]) => at.join() !== model.get(t).player.join());
            check(`#${i}: the player is the model's at every tick`, player.length === tape.tick_count && badP.length === 0,
                `${player.length} ticks, ${badP.length} differ${badP.length ? `, first ${badP[0].join()} model ${model.get(badP[0][0]).player.join()}` : ''}`);
            const badS = r.samples.filter((s) => sorted(s.spinners) !== sorted(model.get(s.t).spinners));
            check(`#${i}: every spinner is the model's at every sampled tick`, r.samples.length > 0 && badS.length === 0,
                `${r.samples.length} sampled, ${r.samples.filter((s) => s.t >= 3690).length} from t3690, ${badS.length} differ${badS.length
                    ? `, first t${badS[0].t} game ${sorted(badS[0].spinners)} model ${sorted(model.get(badS[0].t).spinners)}` : ''}`);
            check(`#${i}: no hit`, r.hits === 0, `${r.hits}`);
        }
        const same = runs.every((r) => JSON.stringify(r.stream) === JSON.stringify(runs[0].stream));
        const byT = new Map(runs[0].samples.map((s) => [s.t, JSON.stringify(s)]));
        const bad = runs.slice(1).flatMap((r) => r.samples.filter((s) => byT.has(s.t) && byT.get(s.t) !== JSON.stringify(s)));
        check(`${RUNS} run(s) agree on every position and every spinner sampled in both`, same && bad.length === 0);
        if (flag('record') && same && bad.length === 0) {
            const all = new Map();
            for (const r of runs) for (const s of r.samples) if (s.t >= KEEP_FROM) all.set(s.t, s);
            writeFileSync(FIXTURE, `${JSON.stringify({ name: w.name, page: PAGE, set_id: sets.delivered.set_id, runs: RUNS,
                recordedBy: 'scripts/procgen/probe-seedling-pulserforecast.mjs --record', hits: runs[0].hits, tape: w.tape,
                stream: runs[0].stream.filter(([t]) => t >= KEEP_FROM),
                samples: [...all.values()].sort((a, b) => a.t - b.t) })}\n`);
            console.log('recorded fixtures/pulserforecast-witness/l40-button.json');
        }
    } catch (e) {
        check('the wasm runs', false, String(e.message).split('\n')[0]);
    } finally {
        await browser.close();
    }
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}
